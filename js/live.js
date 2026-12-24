/* Loftboard live editing. Each item carries a clock; the newest change to an item wins on every screen.
   People connect directly, browser to browser, with an invite and a reply. There is no server. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, D = LB.db, h = LB.h, L = LB.lateCommands;
  const V = (LB.live = { me: LB.uid(), peers: new Map(), room: null, role: null, readOnly: false });
  const say = (text, more) => LB.emit('toast', { text, ...more });
  const COLORS = ['#0A7C82', '#B8386F', '#1F5FBF', '#C2631A', '#6F4BB8', '#2E7D4F', '#BF3A2B'];

  // ---- the merge: clock, writer and order for every item ----
  let clock = 0, meta = new Map(), known = new Map(), info = { t: 0, c: '' };
  V.reset = (saved) => {
    clock = (saved && saved.clock) || 0; meta = new Map((saved && saved.meta) || []); info = (saved && saved.info) || { t: 0, c: '' };
    S.els.forEach((e, i) => { if (!meta.has(e.id)) meta.set(e.id, { t: 0, c: '', o: i }); });
    known = new Map(S.els.map((e) => [e.id, e]));
  };
  /** Note every change made here since the last call, and return it as a list of operations. */
  V.collect = () => {
    const ops = [], here = new Set(); let prev = null, t = 0; const tick = () => t || (t = ++clock);
    S.els.forEach((e, i) => {
      here.add(e.id);
      const m = meta.get(e.id); let o = m && !m.d ? m.o : null;
      if (o == null || (prev != null && o <= prev)) {
        let next = null;
        for (let j = i + 1; j < S.els.length && next == null; j++) { const n = meta.get(S.els[j].id); if (n && !n.d && (prev == null || n.o > prev)) next = n.o; }
        // A little randomness keeps two people from ever picking the same place.
        const r = Math.random();
        o = prev == null ? (next == null ? r : next - 1 - r * 0.5) : next == null ? prev + 1 + r * 0.5 : prev + (next - prev) * (0.4 + r * 0.2);
      }
      if (known.get(e.id) !== e || !m || m.d || m.o !== o) { const n = { t: tick(), c: V.me, o }; meta.set(e.id, n); ops.push([e.id, e, n.t, n.c, o]); }
      prev = o;
    });
    for (const id of known.keys()) if (!here.has(id)) { const n = { t: tick(), c: V.me, o: 0, d: 1 }; meta.set(id, n); ops.push([id, null, n.t, n.c, 0]); }
    known = new Map(S.els.map((e) => [e.id, e]));
    return ops;
  };
  /** Take in somebody else's changes. Returns how many were newer than what is here. */
  V.merge = (ops) => {
    const take = new Map();
    for (const op of Array.isArray(ops) ? ops : []) {
      if (!Array.isArray(op) || !S.okId(op[0]) || !Number.isFinite(op[2]) || typeof op[3] !== 'string' || !Number.isFinite(op[4])) continue;
      const [id, raw, t, c, o] = op, m = meta.get(id);
      clock = Math.max(clock, t);
      // Somebody who may only look always follows the owner's copy.
      if (m && !V.readOnly && (m.t > t || (m.t === t && m.c >= c))) continue;
      if (V.readOnly && m && m.t === t && m.c === c && m.o === o && !m.d === !!S.get(id)) continue;
      const el = raw === null ? null : S.clean({ ...raw, id });
      if (raw !== null && !el) continue;
      meta.set(id, { t, c, o, ...(el ? {} : { d: 1 }) }); take.set(id, el);
    }
    if (!take.size) return 0;
    const patch = (els) => {
      const left = new Map(take), out = [];
      for (const e of els) { if (left.has(e.id)) { const n = left.get(e.id); left.delete(e.id); if (n) out.push(n); } else out.push(e); }
      for (const n of left.values()) if (n) out.push(n);
      const at = (e) => { const m = meta.get(e.id); return m ? m.o : 1e9; };
      return out.sort((a, b) => at(a) - at(b) || (a.id < b.id ? -1 : 1));
    };
    S.takeRemote(patch);
    known = new Map(S.els.map((e) => [e.id, e]));
    return take.size;
  };
  const everything = () => { if (V.readOnly) return []; V.collect(); return [...meta].map(([id, m]) => [id, m.d ? null : S.get(id) || null, m.t, m.c, m.o]).filter((x) => x[1] || meta.get(x[0]).d); };

  // ---- sending and receiving ----
  const links = new Set(); // { send(obj), id, view, rtc }
  const sendAll = (msg, except) => { for (const l of links) if (l !== except && l.ready) l.send(msg); };
  const pictures = (l, ops) => { l.had = l.had || new Set(); for (const op of ops) { const s = op[1] && op[1].src; if (s && !l.had.has(s) && S.assets.has(s)) { l.had.add(s); l.send({ k: 'pic', id: s, url: S.assets.get(s) }); } } };
  let timer = 0, waiting = [];
  const flush = () => {
    timer = 0;
    if (!links.size) return;
    if (V.readOnly) {
      if (S.els.some((e) => known.get(e.id) !== e) || S.els.length !== known.size) { S.revertTo([...known.values()]); say('You are only looking at this board. Ask the owner for an invite that allows editing.'); }
      return;
    }
    const ops = V.collect();
    if (ops.length) for (const l of links) if (l.ready) { pictures(l, ops); l.send({ k: 'ops', ops }); }
  };
  LB.on('els', () => { if (links.size && !timer) timer = setTimeout(flush, 50); });
  const drain = () => {
    if (!waiting.length || LB.input.busy()) return;
    if (!V.readOnly) flush();
    const ops = waiting; waiting = []; V.merge(ops);
  };
  setInterval(drain, 40); // picks up what had to wait for a drag to finish
  function receive(l, m) {
    if (!m || typeof m !== 'object') return;
    if (m.k === 'hello') {
      const id = S.okId(m.id); if (!id || id === V.me) return;
      l.id = id;
      if (l.rtc) { V.peers.set(id, { id, name: String(m.name || 'Guest').slice(0, 40), color: COLORS[parseInt(id.slice(0, 4), 36) % COLORS.length], link: l, at: null }); people(); }
      if (!l.ready) { l.ready = true; hello(l); }
      const all = everything(); pictures(l, all);
      l.send({ k: 'state', ops: all, name: S.name, grid: S.grid, info });
    } else if (m.k === 'state' || m.k === 'ops') {
      if (l.view) return; // somebody who may only look cannot change anything
      if (m.k === 'state' && V.readOnly && Array.isArray(m.ops)) { const has = new Set(m.ops.map((o) => o && o[0])); for (const e of S.els) if (!has.has(e.id)) waiting.push([e.id, null, 0, '', 0]); }
      if (Array.isArray(m.ops)) { for (const op of m.ops) waiting.push(op); drain(); }
      if (m.info) setInfo(m);
      if (V.role === 'host' && l.rtc) sendAll({ k: 'ops', ops: m.ops }, l);
    } else if (m.k === 'info') { if (l.view) return; setInfo(m); if (V.role === 'host') sendAll(m, l); }
    else if (m.k === 'pic') { if (l.view) return; S.takeAssets({ [m.id]: m.url }); (l.had = l.had || new Set()).add(m.id); if (V.role === 'host') sendAll(m, l); R.redraw(); }
    else if (m.k === 'cur') {
      const id = S.okId(m.id); if (!id || id === V.me) return;
      const p = V.peers.get(id) || { id, link: l, color: COLORS[parseInt(id.slice(0, 4), 36) % COLORS.length] }, fresh = !V.peers.has(id);
      p.name = String(m.name || 'Guest').slice(0, 40); p.at = Array.isArray(m.at) && m.at.every(Number.isFinite) ? m.at : null; p.seen = Date.now();
      V.peers.set(id, p); if (fresh) people(); R.redrawTop();
      if (V.role === 'host') sendAll(m, l);
    } else if (m.k === 'bye') { V.peers.delete(m.id); people(); if (V.role === 'host') sendAll(m, l); }
  }
  function setInfo(m) {
    const i = m.info; if (!i || !(i.t > info.t || (i.t === info.t && i.c > info.c))) return;
    info = { t: i.t, c: String(i.c) }; clock = Math.max(clock, i.t);
    if (typeof m.name === 'string' && m.name.trim()) { S.name = m.name.slice(0, 120); quiet = true; LB.emit('name'); quiet = false; }
    if (['dots', 'lines', 'none'].includes(m.grid)) { S.grid = m.grid; R.redraw(); }
  }
  let quiet = false;
  LB.on('name', () => { if (quiet || !links.size || V.readOnly) return; info = { t: ++clock, c: V.me }; sendAll({ k: 'info', name: S.name, grid: S.grid, info }); });
  const hello = (l) => l.send({ k: 'hello', id: V.me, name: V.name() });
  V.name = () => S.who || 'Guest';

  // ---- the same board open in two tabs of this browser ----
  let tabs = null;
  function joinTabs() {
    if (tabs) { links.delete(tabs); tabs.ch.close(); tabs = null; }
    if (!window.BroadcastChannel || !S.boardId) return;
    let ch; try { ch = new BroadcastChannel('loftboard:' + S.boardId); } catch (e) { return; } // not offered for this page
    const l = { ch, ready: false, send: (m) => { try { ch.postMessage({ from: V.me, m: JSON.stringify(m) }); } catch (e) { /* closed */ } } };
    ch.onmessage = (e) => {
      const d = e.data; if (!d || d.from === V.me) return;
      const m = JSON.parse(d.m); if (m.k === 'cur') return;
      links.add(l);
      if (m.k === 'hello' && l.ready) { const all = everything(); l.had = null; pictures(l, all); l.send({ k: 'state', ops: all, name: S.name, grid: S.grid, info }); } else receive(l, m);
    };
    tabs = l; hello(l);
  }
  LB.on('doc', async () => {
    if (V.keepMeta) return;
    V.reset(null);
    if (V.role) V.leave();
    const id = S.boardId;
    if (D.ok && id) { const saved = await D.get('extras', 'sync:' + id).catch(() => null); if (saved && id === S.boardId) { V.reset(saved); V.room = saved.room; } else V.room = null; }
    if (S.ready) joinTabs();
  });
  LB.on('ready', () => { if (!known.size) V.reset(null); joinTabs(); });
  LB.on('saved', () => { if (D.ok && V.room) { if (!V.readOnly) V.collect(); D.put('extras', { room: V.room, clock, info, meta: [...meta] }, 'sync:' + S.boardId).catch(() => {}); } });

  // ---- direct connections ----
  const enc = new TextEncoder(), dec = new TextDecoder(), PART = 60000;
  const zip = async (o) => { const b = new Uint8Array(await new Response(new Blob([enc.encode(JSON.stringify(o))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unzip = async (s) => {
    const m = /(?:#join=)?([\w-]{40,})\s*$/.exec(String(s).trim()); if (!m) throw new Error('That does not look like a Loftboard code. Copy the whole code and try again.');
    try { return JSON.parse(await new Response(new Blob([Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()); } catch (e) { throw new Error('This code is incomplete or damaged. Copy the whole code and try again.'); }
  };
  const gathered = (pc) => new Promise((ok) => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 4000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
  function wire(pc, ch, view) {
    const l = { pc, rtc: true, view, ready: false }, parts = new Map(), queue = [];
    const pump = () => { while (queue.length && ch.readyState === 'open' && ch.bufferedAmount < 2e6) ch.send(queue.shift()); };
    ch.bufferedAmountLowThreshold = 5e5; ch.addEventListener('bufferedamountlow', pump);
    l.send = (m) => { const s = JSON.stringify(m); if (s.length <= PART) queue.push(s); else { const id = LB.uid(), n = Math.ceil(s.length / PART); for (let i = 0; i < n; i++) queue.push(JSON.stringify({ k: 'part', id, i, n, s: s.slice(i * PART, (i + 1) * PART) })); } pump(); };
    ch.addEventListener('message', (e) => {
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m && m.k === 'part') { if (!(m.n > 0 && m.n < 2000)) return; const p = parts.get(m.id) || []; p[m.i] = m.s; parts.set(m.id, p); if (p.filter((x) => x != null).length === m.n) { parts.delete(m.id); try { receive(l, JSON.parse(p.join(''))); } catch (x) { /* skip a broken message */ } } } else receive(l, m);
    });
    const up = () => { links.add(l); hello(l); say('Connected'); setTimeout(() => LB.emit('live'), 300); };
    if (ch.readyState === 'open') up(); else ch.addEventListener('open', up);
    const down = () => {
      if (!links.delete(l) && !l.id) return;
      for (const [id, p] of V.peers) if (p.link === l) { V.peers.delete(id); if (V.role === 'host') sendAll({ k: 'bye', id }); }
      if (V.role === 'guest') { V.role = null; V.readOnly = false; say('The connection was lost. Your changes are safe here. Ask for a new invite to join again.', { bad: true }); } else if (V.role === 'host' && l.id) say('Somebody left the board.');
      l.id = null; people(); LB.emit('live');
    };
    ch.addEventListener('close', down);
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') down(); });
    l.close = () => { try { ch.close(); pc.close(); } catch (e) { /* already closed */ } };
    return l;
  }
  /** Host: make an invite for one person. Returns { code, answer(reply) }. */
  V.invite = async (view) => {
    if (V.role === 'guest') throw new Error('Only the person who started the session can invite others.');
    V.room = V.room || LB.uid(); V.role = 'host';
    const pc = new RTCPeerConnection({ iceServers: [] }), ch = pc.createDataChannel('board'); wire(pc, ch, view);
    await pc.setLocalDescription(await pc.createOffer()); await gathered(pc); S.saveSoon();
    return { code: await zip({ a: 'loft-invite', sdp: pc.localDescription.sdp, room: V.room, name: S.name, by: V.name(), view: !!view }), answer: async (reply) => { const r = await unzip(reply); if (r.a !== 'loft-reply') throw new Error('Paste the reply code that the other person sent you, not the invite.'); await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp }); } };
  };
  /** Guest: accept an invite. Opens the shared board and returns the reply code to send back. */
  V.accept = async (code) => {
    const o = await unzip(code); if (o.a !== 'loft-invite' || !S.okId(o.room)) throw new Error('This is not an invite code.');
    if (V.role) V.leave();
    // Joining the same session again opens the copy kept here, so work done while apart is merged.
    let mine = null;
    if (D.ok) for (const k of await D.keys('extras')) if (String(k).startsWith('sync:')) { const s = await D.get('extras', k); if (s.room === o.room) { const id = k.slice(5), b = await D.get('boards', id); if (b && !b.binned) mine = id; } }
    if (mine && mine !== S.boardId) { await LB.boards.open(mine); await new Promise((ok) => setTimeout(ok, 120)); } else if (!mine) { await LB.boards.create({ name: typeof o.name === 'string' ? o.name : 'Shared board' }); await new Promise((ok) => setTimeout(ok, 120)); }
    if (mine && o.view && LB.boards) await LB.boards.keepVersion('Before joining to look').catch(() => {});
    V.room = o.room; V.role = 'guest'; V.readOnly = !!o.view;
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.addEventListener('datachannel', (e) => wire(pc, e.channel, false));
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
    return { reply: await zip({ a: 'loft-reply', sdp: pc.localDescription.sdp }), by: String(o.by || 'the owner').slice(0, 40), view: !!o.view };
  };
  V.leave = () => { V.role = null; V.readOnly = false; for (const l of [...links]) if (l.rtc) { links.delete(l); l.id = null; l.close(); } V.peers.clear(); people(); LB.emit('live'); };
  V.connected = () => [...links].some((l) => l.rtc && l.ready);

  // ---- people: names, pointers and badges ----
  let sent = 0;
  LB.input.onHover = (e) => { if (!V.connected()) return; const now = performance.now(); if (now - sent < 45) return; sent = now; sendAll({ k: 'cur', id: V.me, name: V.name(), at: R.toWorld(e.clientX, e.clientY) }); };
  addEventListener('pointermove', (e) => { if (e.buttons && V.connected()) LB.input.onHover(e); });
  R.overlays.push((ctx) => {
    for (const p of V.peers.values()) {
      if (!p.at || Date.now() - p.seen > 20000) continue;
      const [x, y] = R.toScreen(p.at);
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = p.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4.5, 15); ctx.lineTo(8, 9); ctx.lineTo(14.500, 7.500); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.font = '600 12px "Avenir Next","Segoe UI",sans-serif'; const w = ctx.measureText(p.name).width;
      ctx.beginPath(); ctx.roundRect(12, 14, w + 14, 20, 6); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(p.name, 19, 24.500); ctx.restore();
    }
  });
  function people() {
    const box = document.getElementById('people'); if (!box) return;
    box.replaceChildren(...[...V.peers.values()].slice(0, 6).map((p) => h('span', { class: 'who', style: 'background:' + p.color, 'data-tip': p.name, 'aria-label': p.name }, p.name.trim().slice(0, 1).toUpperCase())));
    R.redrawTop();
  }

  // ---- dialog ----
  const nameField = () => { const i = h('input', { type: 'text', maxlength: 40, value: S.who || '', placeholder: 'So others know who you are' }); i.addEventListener('input', () => { S.who = i.value.trim(); S.savePrefs(); }); return h('label', { class: 'field' }, h('span', {}, 'Your name'), i); };
  const codeBox = (label, value) => h('label', { class: 'field' }, h('span', {}, label), h('textarea', { class: 'code-input short', spellcheck: 'false', readonly: value != null, value: value || '', onfocus: (e) => { if (value != null) e.target.select(); } }));
  const copy = (text, what) => h('button', { class: 'btn main', onclick: () => navigator.clipboard.writeText(text).then(() => say(what + ' copied'), () => say('Copying was blocked. Select the code and copy it yourself.', { bad: true })) }, 'Copy ' + what.toLowerCase());
  V.dialog = (code) => {
    LB.editor.close();
    let tab = code || V.role === 'guest' ? 'join' : 'invite', view = false;
    const body = h('div', { class: 'fields' }), d = LB.ui.dialog('Work together', body), note = (t) => h('p', { class: 'note' }, t), fail = (e) => say(e.message, { bad: true });
    const draw = () => {
      if (V.role === 'guest' && V.connected()) return body.replaceChildren(note(V.readOnly ? 'You are looking at this board live.' : 'You are editing this board together.'), h('button', { class: 'btn', onclick: () => { V.leave(); d.close(); say('You left. A copy of the board stays here.'); } }, 'Leave'));
      const top = LB.ui.segments('What to do', [['invite', 'Invite somebody'], ['join', 'Join with a code']], tab, (v) => { tab = v; draw(); });
      const who = V.peers.size ? h('div', {}, note('Here now: ' + [...V.peers.values()].map((p) => p.name).join(', ')), h('button', { class: 'btn slim', style: 'margin-top:8px', onclick: () => { V.leave(); draw(); } }, 'End for everybody')) : '';
      if (tab === 'invite') {
        const go = h('button', { class: 'btn main', onclick: async () => {
          go.disabled = true; go.textContent = 'Making the invite';
          try {
            const inv = await V.invite(view), reply = codeBox('2. Paste the reply they send back');
            body.replaceChildren(note('Each invite is for one person. Send it in any chat you both use.'), codeBox('1. Send this invite', inv.code), copy(inv.code, 'Invite'), reply, h('button', { class: 'btn', onclick: async () => { try { await inv.answer(reply.querySelector('textarea').value); say('Connecting'); setTimeout(() => { if (!V.connected()) say('Not connected yet. Both computers need to be on the same network.', { bad: true }); }, 12000); } catch (e) { fail(e); } } }, 'Connect'));
          } catch (e) { fail(e); draw(); }
        } }, 'Make an invite');
        body.replaceChildren(top, who, nameField(), h('div', { class: 'field' }, h('span', {}, 'They can'), LB.ui.segments('They can', [[false, 'Edit'], [true, 'Only look']], view, (v) => { view = v; draw(); })), go, note('You connect directly to each other, with nothing in between, and the connection is encrypted. For now both computers need to be on the same network.'));
      } else {
        const box = codeBox('Paste the invite you were sent'); if (code) box.querySelector('textarea').value = code;
        body.replaceChildren(top, nameField(), box, h('button', { class: 'btn main', onclick: async () => {
          try { const r = await V.accept(box.querySelector('textarea').value); body.replaceChildren(note('Send this reply back to ' + r.by + '. The board appears here as soon as they paste it.'), codeBox('Your reply', r.reply), copy(r.reply, 'Reply')); } catch (e) { fail(e); }
        } }, 'Get my reply'));
      }
    };
    draw();
    LB.on('live', () => { if (d.open && V.connected()) { d.close(); say(V.readOnly ? 'Connected. You are only looking.' : 'Connected. You are working together.'); } });
  };
  L.push(['together', 'Work together', () => V.dialog(), { icon: 'people', group: 'File' }]);
})();
