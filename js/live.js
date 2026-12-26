/* Loftboard live editing. Each item carries a clock; the newest change to an item wins on every screen.
   Three ways carry the changes: other tabs of this browser, direct connections (invite and reply),
   and a room on the relay (one link, see room.js). All of them use the same merge. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, D = LB.db, h = LB.h, L = LB.lateCommands;
  const V = (LB.live = { me: LB.uid(), peers: new Map(), room: null, role: null, readOnly: false });
  const say = (text, more) => LB.emit('toast', { text, ...more });
  const COLORS = ['#0A7C82', '#B8386F', '#1F5FBF', '#C2631A', '#6F4BB8', '#2E7D4F', '#BF3A2B'];

  // ---- the merge: clock, writer and order for every item ----
  let clock = 0, meta = new Map(), known = new Map(), info = { t: 0, c: '' }, outbox = [], waiting = [], after = [];
  V.reset = (saved) => {
    clock = (saved && saved.clock) || 0; meta = new Map((saved && saved.meta) || []); info = (saved && saved.info) || { t: 0, c: '' };
    S.els.forEach((e, i) => { if (!meta.has(e.id)) meta.set(e.id, { t: 0, c: '', o: i }); });
    known = new Map(S.els.map((e) => [e.id, e])); outbox = []; waiting = []; after = [];
  };
  /** Somebody who may only look follows the others: whatever is here counts as older than anything they send. */
  V.forget = () => { for (const [id, m] of meta) meta.set(id, { ...m, t: -1, c: '' }); info = { t: -1, c: '' }; known = new Map(S.els.map((e) => [e.id, e])); };
  /** Item id, clock and writer of everything here, so another person can send only what is missing. */
  V.digest = () => { V.note(); return [...meta].map(([id, m]) => [id, m.t, m.c]); };
  V.newerThan = (have) => { const h = new Map((Array.isArray(have) ? have : []).map((x) => [x[0], x])); return everything().filter((o) => { const x = h.get(o[0]); return !x || o[2] > x[1] || (o[2] === x[1] && o[3] > x[2]); }); };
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
  /** Take in somebody else's changes. Returns the ones that were newer than what is here. */
  V.merge = (ops) => {
    const take = new Map(), took = [];
    for (const op of Array.isArray(ops) ? ops : []) {
      if (!Array.isArray(op) || !S.okId(op[0]) || !Number.isFinite(op[2]) || typeof op[3] !== 'string' || !Number.isFinite(op[4])) continue;
      const [id, raw, t, c, o] = op, m = meta.get(id);
      clock = Math.max(clock, t);
      if (m && (m.t > t || (m.t === t && m.c >= c))) continue;
      const el = raw === null ? null : S.clean({ ...raw, id });
      if (raw !== null && !el) continue;
      meta.set(id, { t, c, o, ...(el ? {} : { d: 1 }) }); take.set(id, el); took.push([id, el, t, c, o]);
    }
    if (!took.length) return took;
    const patch = (els) => {
      const left = new Map(take), out = [];
      for (const e of els) { if (left.has(e.id)) { const n = left.get(e.id); left.delete(e.id); if (n) out.push(n); } else out.push(e); }
      for (const n of left.values()) if (n) out.push(n);
      const at = (e) => { const m = meta.get(e.id); return m ? m.o : 1e9; };
      return out.sort((a, b) => at(a) - at(b) || (a.id < b.id ? -1 : 1));
    };
    S.takeRemote(patch);
    known = new Map(S.els.map((e) => [e.id, e]));
    return took;
  };
  const everything = () => { if (V.readOnly) return []; V.note(); return [...meta].map(([id, m]) => [id, m.d ? null : S.get(id) || null, m.t, m.c, m.o]).filter((x) => x[1] || meta.get(x[0]).d); };

  // ---- sending and receiving ----
  /* A link is { send(message), ready, id, view } and one of: rtc (a direct connection), ch (another tab) or
     far (one person in the room). V.wide sends one message to the whole room at once. */
  const links = (V.links = new Set());
  V.wide = null;
  const active = () => links.size > 0 || !!V.wide;
  const sendAll = (msg, except) => { for (const l of links) if (l !== except && !l.far && l.ready) l.send(msg); if (V.wide && !(except && except.far)) V.wide.send(msg); };
  const pictures = (V.pictures = (l, ops) => { l.had = l.had || new Set(); for (const op of ops) { const s = op[1] && op[1].src; if (s && !l.had.has(s) && S.assets.has(s)) { l.had.add(s); l.send({ k: 'pic', id: s, url: S.assets.get(s) }); } } });
  let timer = 0;
  /** Write down what changed here. It is sent a moment later. */
  V.note = () => { if (V.readOnly) return; const ops = V.collect(); if (active()) { outbox.push(...ops); if (ops.length && !timer) timer = setTimeout(flush, 50); } };
  const flush = (V.flush = () => {
    clearTimeout(timer); timer = 0;
    if (V.readOnly) {
      if (S.els.some((e) => known.get(e.id) !== e) || S.els.length !== known.size) { S.revertTo([...known.values()]); say('You are only looking at this board. Ask the owner for a link or invite that allows editing.'); }
      return;
    }
    if (!active()) return;
    V.note(); clearTimeout(timer); timer = 0;
    const ops = outbox; outbox = [];
    if (!ops.length) return;
    for (const l of links) if (l.ready && !l.far) { pictures(l, ops); l.send({ k: 'ops', ops }); }
    if (V.wide) { pictures(V.wide, ops); V.wide.send({ k: 'ops', ops }); }
  });
  LB.on('els', () => { if ((active() || V.readOnly) && !timer) timer = setTimeout(flush, 50); });
  LB.on('leaving', () => { if (!V.readOnly) flush(); });
  /** Hand changes that arrived one way on to the people who are reached another way. */
  const passOn = (from) => [...links].filter((l) => l !== from && l.ready && !l.far && (from.ch || l.ch || V.role === 'host'));
  const toRoom = (from, via) => (V.wide && !from.far && !V.readOnly && via !== V.room ? V.wide : null);
  const drain = (V.drain = () => {
    if (LB.input.busy()) return;
    if (waiting.length) {
      flush();
      const list = waiting, groups = []; waiting = [];
      for (const w of list) { const g = groups[groups.length - 1]; if (g && g.l === w.l && g.via === w.via) g.ops.push(...w.ops); else groups.push({ ...w, ops: [...w.ops] }); }
      for (const g of groups) {
        const took = V.merge(g.ops); if (!took.length) continue;
        for (const l of passOn(g.l)) { pictures(l, took); l.send({ k: 'ops', ops: took, via: g.l.far ? V.room : g.via }); }
        const w = toRoom(g.l, g.via); if (w) { pictures(w, took); w.send({ k: 'ops', ops: took }); }
      }
    }
    while (after.length && !waiting.length) after.shift()();
  });
  setInterval(drain, 40); // picks up what had to wait for a drag to finish
  /** Run something once every change received so far is on the board. */
  V.later = (f) => { after.push(f); drain(); };
  V.state = (ops, more) => ({ k: 'state', ops, name: S.name, grid: S.grid, info, ...more });
  V.infoNow = () => ({ k: 'info', name: S.name, grid: S.grid, info });
  V.meet = (l, m) => { const id = l.id; V.peers.set(id, { ...(V.peers.get(id) || { at: null }), id, name: String(m.name || 'Guest').slice(0, 40), color: COLORS[parseInt(id.slice(0, 4), 36) % COLORS.length], link: l }); people(); };
  V.lose = (l) => { for (const [id, p] of V.peers) if (p.link === l) { V.peers.delete(id); if (V.role === 'host') sendAll({ k: 'bye', id }, l); } people(); };
  const receive = (V.receive = (l, m) => {
    if (!m || typeof m !== 'object') return;
    if (l.ch && V.readOnly && m.k !== 'hello') return; // another tab may hold its own edits of this copy
    if (m.k === 'hello') {
      const id = S.okId(m.id); if (!id || id === V.me) return;
      l.id = id;
      if (l.rtc) { if (V.readOnly) V.forget(); V.meet(l, m); }
      if (!l.ready) { l.ready = true; hello(l); }
      const all = everything(); pictures(l, all);
      l.send(V.state(all));
    } else if (m.k === 'state' || m.k === 'ops') {
      if (l.view || !Array.isArray(m.ops)) return; // somebody who may only look cannot change anything
      const ops = m.ops.slice();
      if (m.k === 'state' && V.readOnly) { const has = new Set(ops.map((o) => o && o[0])); for (const e of S.els) { const n = meta.get(e.id); if (!has.has(e.id) && n && n.t < 0) ops.push([e.id, null, 0, '', 0]); } }
      if (ops.length) { waiting.push({ l, ops, via: typeof m.via === 'string' ? m.via : undefined }); drain(); }
      if (m.info && setInfo(m)) spread(l, m);
    } else if (m.k === 'info') { if (!l.view && setInfo(m)) spread(l, m); }
    else if (m.k === 'pic') {
      if (l.view || !S.okId(m.id)) return;
      const fresh = !S.assets.has(m.id); S.takeAssets({ [m.id]: m.url }); (l.had = l.had || new Set()).add(m.id); if (l.far && V.wide) V.wide.had.add(m.id);
      if (!fresh || !S.assets.has(m.id)) return;
      for (const x of passOn(l)) { x.had = x.had || new Set(); if (!x.had.has(m.id)) { x.had.add(m.id); x.send({ ...m, via: l.far ? V.room : m.via }); } }
      const w = toRoom(l, m.via); if (w && !w.had.has(m.id)) { w.had.add(m.id); w.send(m); }
      R.redraw(); S.saveSoon();
    } else if (m.k === 'cur') {
      const id = S.okId(m.id); if (!id || id === V.me) return;
      const p = V.peers.get(id) || { id, link: l, color: COLORS[parseInt(id.slice(0, 4), 36) % COLORS.length] }, fresh = !V.peers.has(id);
      p.name = String(m.name || 'Guest').slice(0, 40); p.at = Array.isArray(m.at) && m.at.length === 2 && m.at.every(Number.isFinite) ? m.at : null; p.seen = Date.now();
      V.peers.set(id, p); if (fresh) people(); R.redrawTop();
      if (V.role === 'host') sendAll(m, l);
    } else if (m.k === 'bye' && l.rtc) { V.peers.delete(m.id); people(); if (V.role === 'host') sendAll(m, l); }
  });
  const spread = (l, m) => { const i = { k: 'info', name: S.name, grid: S.grid, info, via: l.far ? V.room : m.via }; for (const x of passOn(l)) x.send(i); const w = toRoom(l, m.via); if (w) w.send(i); };
  function setInfo(m) {
    const i = m.info; if (!i || !(i.t > info.t || (i.t === info.t && i.c > info.c))) return false;
    info = { t: i.t, c: String(i.c) }; clock = Math.max(clock, i.t);
    if (typeof m.name === 'string' && m.name.trim()) { S.name = m.name.slice(0, 120); quiet = true; LB.emit('name'); quiet = false; }
    if (['dots', 'lines', 'none'].includes(m.grid)) { S.grid = m.grid; R.redraw(); }
    return true;
  }
  let quiet = false;
  LB.on('name', () => { if (quiet || !active() || V.readOnly) return; V.stampInfo(); sendAll({ k: 'info', name: S.name, grid: S.grid, info }); });
  V.stampInfo = () => { info = { t: ++clock, c: V.me }; };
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
      if (m.k === 'hello' && l.ready) { const all = everything(); l.had = null; pictures(l, all); l.send(V.state(all)); } else receive(l, m);
    };
    tabs = l; hello(l);
  }
  V.loaded = Promise.resolve();
  LB.on('doc', () => {
    V.reset(null); if (V.role) V.leave(true);
    V.room = V.shared = null;
    V.loaded = (async () => {
      const id = S.boardId;
      if (D.ok && id) { const saved = await D.get('extras', 'sync:' + id).catch(() => null); if (saved && id === S.boardId) { V.reset(saved); V.room = saved.room; V.shared = saved.share || null; } }
      if (S.ready && id === S.boardId) { joinTabs(); if (V.resume) V.resume(); }
    })();
  });
  LB.on('ready', async () => { await V.loaded; if (!known.size) V.reset(null); if (!tabs) joinTabs(); if (V.resume) V.resume(); });
  // Saved together with the board, so the two can never disagree.
  S.syncState = () => { if (!V.room) return null; V.note(); return { room: V.room, share: V.shared, clock, info, meta: [...meta] }; };

  // ---- direct connections ----
  const enc = new TextEncoder(), dec = new TextDecoder(), PART = 60000;
  const zip = async (o) => { const b = new Uint8Array(await new Response(new Blob([enc.encode(JSON.stringify(o))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unzip = async (s) => {
    const m = /(?:#join=)?([\w-]{40,})\s*$/.exec(String(s).trim()); if (!m) throw new Error('That does not look like a Loftboard code. Copy the whole code and try again.');
    try { return JSON.parse(await new Response(new Blob([Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()); } catch (e) { throw new Error('This code is incomplete or damaged. Copy the whole code and try again.'); }
  };
  const gathered = (pc) => new Promise((ok) => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 4000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });
  /* A public STUN server tells a browser which address it has from outside, so two home networks can find each other.
     It sees that address and nothing of the board. */
  const ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] };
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
      V.lose(l);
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
    if (V.role === 'room') throw new Error('This board is already shared with a link. Send that link instead.');
    V.room = V.room || LB.uid(); V.role = 'host';
    const pc = new RTCPeerConnection(ICE), ch = pc.createDataChannel('board'); wire(pc, ch, view);
    await pc.setLocalDescription(await pc.createOffer()); await gathered(pc); S.saveSoon();
    return { code: await zip({ a: 'loft-invite', sdp: pc.localDescription.sdp, room: V.room, name: S.name, by: V.name(), view: !!view }), answer: async (reply) => { const r = await unzip(reply); if (r.a !== 'loft-reply') throw new Error('Paste the reply code that the other person sent you, not the invite.'); await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp }); } };
  };
  /** Open the copy of a shared board kept here, or start a new board for it. */
  V.openShared = async (room, name) => {
    let mine = null;
    if (D.ok) for (const k of await D.keys('extras')) if (String(k).startsWith('sync:')) { const s = await D.get('extras', k); if (s && s.room === room) { const id = k.slice(5), b = await D.get('boards', id); if (b && !b.binned) mine = id; } }
    if (mine && mine !== S.boardId) await LB.boards.open(mine);
    else if (!mine) { if (!(await LB.boards.create({ name }))) throw new Error('The board that is open could not be saved, so the shared board was not opened.'); }
    if (mine && mine !== S.boardId) throw new Error('The board that is open could not be saved, so the shared board was not opened.');
    await V.loaded; return mine;
  };
  /** Guest: accept an invite. Opens the shared board and returns the reply code to send back. */
  V.accept = async (code) => {
    const o = await unzip(code); if (o.a !== 'loft-invite' || !S.okId(o.room)) throw new Error('This is not an invite code.');
    if (V.role) V.leave();
    // Joining the same session again opens the copy kept here, so work done while apart is merged.
    const mine = await V.openShared(o.room, typeof o.name === 'string' ? o.name : 'Shared board');
    if (mine && o.view && LB.boards) await LB.boards.keepVersion('Before joining to look').catch(() => {});
    V.room = o.room; V.role = 'guest'; V.readOnly = !!o.view;
    const pc = new RTCPeerConnection(ICE);
    pc.addEventListener('datachannel', (e) => wire(pc, e.channel, false));
    await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
    return { reply: await zip({ a: 'loft-reply', sdp: pc.localDescription.sdp }), by: String(o.by || 'the owner').slice(0, 40), view: !!o.view };
  };
  /** Stop working together. keep: only the connection ends, for example while another board is open. */
  V.leave = (keep) => { if (V.stopRoom) V.stopRoom(keep); V.role = null; V.readOnly = false; for (const l of [...links]) if (l.rtc) { links.delete(l); l.id = null; l.close(); } V.peers.clear(); people(); LB.emit('live'); };
  V.status = () => '';
  V.connected = () => [...links].some((l) => (l.rtc || l.far) && l.ready);

  // ---- people: names, pointers and badges ----
  let sent = 0;
  LB.input.onHover = (e) => { if (!V.connected()) return; const now = performance.now(); if (now - sent < (V.wide ? 100 : 45)) return; sent = now; sendAll({ k: 'cur', id: V.me, name: V.name(), at: R.toWorld(e.clientX, e.clientY) }); };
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
  const people = (V.people = () => {
    const box = document.getElementById('people'); if (!box) return;
    box.replaceChildren(V.role === 'room' && V.status() ? h('span', { class: 'net', role: 'status' }, V.status()) : '', ...[...V.peers.values()].slice(0, 6).map((p) => h('span', { class: 'who', style: 'background:' + p.color, 'data-tip': p.name, 'aria-label': p.name }, p.name.trim().slice(0, 1).toUpperCase())));
    R.redrawTop();
  });
  LB.on('live', () => people());

  // ---- dialog ----
  const nameField = () => { const i = h('input', { type: 'text', maxlength: 40, value: S.who || '', placeholder: 'So others know who you are' }); i.addEventListener('input', () => { S.who = i.value.trim(); S.savePrefs(); }); return h('label', { class: 'field' }, h('span', {}, 'Your name'), i); };
  const codeBox = (label, value) => h('label', { class: 'field' }, h('span', {}, label), h('textarea', { class: 'code-input short', spellcheck: 'false', readonly: value != null, value: value || '', onfocus: (e) => { if (value != null) e.target.select(); } }));
  const copy = (text, what) => h('button', { class: 'btn main', onclick: () => navigator.clipboard.writeText(text).then(() => say(what + ' copied'), () => say('Copying was blocked. Select the code and copy it yourself.', { bad: true })) }, 'Copy ' + what.toLowerCase());
  const STUN = 'To find a way between two networks, both browsers ask a public STUN server (Cloudflare or Google). It sees your IP address, never the board. The invite and the reply also carry your IP address, so only send them to people you trust.';
  const PATH = 'Works on one network and between most home networks. Some strict ones, often at work, at school or on mobile data, will still fail.';
  V.dialog = (code) => {
    LB.editor.close();
    const link = !!(V.canShare && V.canShare());
    let tab = code || V.role === 'guest' ? 'join' : V.role === 'host' || !link ? 'invite' : 'link', view = false, up = null;
    const body = h('div', { class: 'fields' }), d = LB.ui.dialog(link ? 'Share' : 'Work together', body), note = (t) => h('p', { class: 'note' }, t), fail = (e) => say(e.message, { bad: true });
    const here = () => (V.peers.size ? note('Here now: ' + [...V.peers.values()].map((p) => p.name).join(', ')) : '');
    const canThey = () => h('div', { class: 'field' }, h('span', {}, 'They can'), LB.ui.segments('They can', [[false, 'Edit'], [true, 'Only look']], view, (v) => { view = v; draw(); }));
    const top = () => LB.ui.segments('What to do', [...(link ? [['link', 'Share a link']] : []), ['invite', link ? 'Direct invite' : 'Invite somebody'], ['join', 'Join with a code']], tab, (v) => { tab = v; draw(); });
    const drawLink = () => {
      if (V.role === 'room') {
        const url = V.readOnly || view ? V.lookLink() : V.editLink();
        return body.replaceChildren(V.status() ? note(V.status() + '. Your changes are kept and will be merged.') : here(), nameField(), V.readOnly ? note('You are only looking at this board.') : canThey(), codeBox('Send this link', url), copy(url, 'Link'),
          note('Anyone with the link can open the board while somebody who has it is online. The board is not stored online.'),
          h('button', { class: 'btn', onclick: () => { V.leave(); d.close(); say('You stopped sharing. Your copy of the board stays here.'); } }, V.readOnly ? 'Leave' : 'Stop sharing'),
          V.readOnly ? '' : note('After you stop, the old link no longer reaches you. People who already have a copy keep it. Sharing again makes a new link.'));
      }
      const go = h('button', { class: 'btn main', onclick: async () => { go.disabled = true; try { await V.share(); } catch (e) { fail(e); } draw(); } }, 'Make the link');
      if (up === false) return body.replaceChildren(top(), note('The link service cannot be reached right now. A direct invite still works.'), h('button', { class: 'btn', onclick: () => { up = null; draw(); } }, 'Try again'));
      if (up === null) { up = 'asking'; V.relayUp().then((ok) => { up = ok; if (d.open && tab === 'link' && V.role !== 'room') draw(); }); }
      go.disabled = up !== true;
      body.replaceChildren(top(), nameField(), note('Send one link. Whoever opens it is on this board with you, and several people can join.'), go,
        note('Everything is encrypted in your browser. The key is only in the link, after the #, so the relay that passes the messages on cannot read the board. The relay runs on Cloudflare, which sees IP addresses and when messages are sent.'));
    };
    const draw = () => {
      if (tab === 'link' || V.role === 'room') return drawLink();
      if (V.role === 'guest' && V.connected()) return body.replaceChildren(note(V.readOnly ? 'You are looking at this board live.' : 'You are editing this board together.'), h('button', { class: 'btn', onclick: () => { V.leave(); d.close(); say('You left. A copy of the board stays here.'); } }, 'Leave'));
      const who = V.peers.size ? h('div', {}, here(), h('button', { class: 'btn slim', style: 'margin-top:8px', onclick: () => { V.leave(); draw(); } }, 'End for everybody')) : '';
      if (tab === 'invite') {
        const go = h('button', { class: 'btn main', onclick: async () => {
          go.disabled = true; go.textContent = 'Making the invite';
          try {
            const inv = await V.invite(view), reply = codeBox('2. Paste the reply they send back');
            body.replaceChildren(note('Each invite is for one person. Send it in any chat you both use.'), codeBox('1. Send this invite', inv.code), copy(inv.code, 'Invite'), reply, h('button', { class: 'btn', onclick: async () => { try { await inv.answer(reply.querySelector('textarea').value); say('Connecting'); setTimeout(() => { if (!V.connected()) say('Not connected. One of the two networks may block direct connections. Try being on the same network' + (link ? ', or share a link instead.' : '.'), { bad: true }); }, 15000); } catch (e) { fail(e); } } }, 'Connect'));
          } catch (e) { fail(e); draw(); }
        } }, 'Make an invite');
        body.replaceChildren(top(), who, nameField(), canThey(), go, note('You connect directly to each other and the connection is encrypted. ' + PATH), note(STUN));
      } else {
        const box = codeBox('Paste the invite you were sent'); if (code) box.querySelector('textarea').value = code;
        body.replaceChildren(top(), nameField(), box, h('button', { class: 'btn main', onclick: async () => {
          try { const r = await V.accept(box.querySelector('textarea').value); body.replaceChildren(note('Send this reply back to ' + r.by + '. The board appears here as soon as they paste it.'), codeBox('Your reply', r.reply), copy(r.reply, 'Reply')); } catch (e) { fail(e); }
        } }, 'Get my reply'), note(PATH), note(STUN));
      }
    };
    draw();
    LB.on('live', () => { if (!d.open) return; if (V.role === 'room') { if (!body.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') drawLink(); return; } if (V.connected()) { d.close(); say(V.readOnly ? 'Connected. You are only looking.' : 'Connected. You are working together.'); } });
  };
  L.push(['together', 'Work together', () => V.dialog(), { icon: 'people', group: 'File' }]);
})();
