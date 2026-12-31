/* Loftboard rooms: one link, several people. Every message is encrypted here, in the browser.
   The relay only sees sealed messages, who sent which one, and how big it is. The key never reaches it.

   An editing link holds one secret. From it come a pass that allows writing (the relay checks it) and the key.
   A looking link holds the room and the key but not the pass, so the relay refuses changes from it. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, V = LB.live;
  const say = (text, more) => LB.emit('toast', { text, ...more });
  const base = () => String(LB.RELAY || '').trim().replace(/\/health\/?$/i, '').replace(/\/+$/, '');
  V.canShare = () => /^http/.test(location.protocol) && /^https?:\/\//.test(base()) && !!(window.crypto && crypto.subtle);

  // ---- keys and links ----
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const draw = async (raw, what) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('loftboard ' + what) }, await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']), 256));
  /** share: { w } for editing, or { r, k } for looking. */
  const open = (V.roomKeys = async (share) => {
    let room = share.r, k, pass = null;
    if (share.w) { const raw = un64(share.w); pass = b64(await draw(raw, 'write')); k = await draw(raw, 'read'); room = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(pass)))); } else k = un64(share.k);
    return { room, pass, k: b64(k), key: await crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  });
  V.readRoomLink = (text) => {
    const w = /#room=([\w-]{43})$/.exec(text), l = /#look=([\w-]{43})\.([\w-]{43})$/.exec(text);
    return w ? { w: w[1] } : l ? { r: l[1], k: l[2] } : null;
  };
  const page = () => location.href.split('#')[0];
  V.editLink = () => page() + '#room=' + V.shared.w;
  V.lookLink = () => page() + '#look=' + (V.shared.w ? run.room + '.' + run.k : V.shared.r + '.' + V.shared.k);

  // ---- sealing messages ----
  /* On the wire: kind (1 byte: 1 board, 2 presence), person (2 bytes), 12 random bytes, then the sealed part.
     Inside: packed or not (1 byte), message number (4), part (2), parts (2), data. */
  const PART = 90000, HEAD = 9, MOST = 1500;
  const squash = async (u, how) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(how)).arrayBuffer());
  let count = 0;
  V.seal = async (key, msg, kind, me, to) => {
    let data = enc.encode(JSON.stringify(msg)), packed = 0;
    if (data.length > 1500 && window.CompressionStream) { data = await squash(data, new CompressionStream('deflate-raw')); packed = 1; }
    const n = Math.max(1, Math.ceil(data.length / PART)), id = ++count >>> 0, out = [];
    if (n > MOST) throw new Error('too big');
    for (let i = 0; i < n; i++) {
      const bit = data.subarray(i * PART, (i + 1) * PART), plain = new Uint8Array(HEAD + bit.length), v = new DataView(plain.buffer);
      plain[0] = packed; v.setUint32(1, id); v.setUint16(5, i); v.setUint16(7, n); plain.set(bit, HEAD);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new Uint8Array([kind, me >> 8, me & 255]) }, key, plain));
      const f = new Uint8Array(15 + sealed.length); f[0] = kind; f[1] = to >> 8; f[2] = to & 255; f.set(iv, 3); f.set(sealed, 15); out.push(f);
    }
    return out;
  };
  /** Open one frame. parts keeps the pieces of long messages. Returns the message once it is whole. */
  V.unseal = async (key, f, parts) => {
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.subarray(3, 15), additionalData: f.subarray(0, 3) }, key, f.subarray(15)));
    const v = new DataView(plain.buffer), id = v.getUint32(1), i = v.getUint16(5), n = v.getUint16(7);
    if (!n || n > MOST || i >= n) return null;
    let data = plain.subarray(HEAD);
    if (n > 1) {
      const p = parts.get(id) || { n, got: 0, list: [] }; if (p.n !== n || p.list[i]) return null;
      p.list[i] = data; p.got++; parts.set(id, p); if (p.got < n) return null;
      parts.delete(id); data = new Uint8Array(await new Blob(p.list).arrayBuffer());
    }
    return JSON.parse(dec.decode(plain[0] ? await squash(data, new DecompressionStream('deflate-raw')) : data));
  };

  // ---- the connection ----
  let run = null; // the room this board is in, also while the connection is down
  const emit = () => LB.emit('live');
  const writers = (s) => [...s.far.values()].filter((l) => !l.view).sort((a, b) => a.n - b.n);
  V.status = () => (!run ? '' : run.note || (!run.up ? (run.tries > 0 || run.was ? 'Reconnecting' : 'Connecting') : ''));

  function connect(s) {
    if (run !== s) return;
    clearTimeout(s.retry); s.retry = 0;
    let ws; try { ws = new WebSocket(base().replace(/^http/, 'ws') + '/v1/room/' + s.room, ['loftboard.v1', ...(s.pass ? ['pass.' + s.pass] : [])]); } catch (e) { return again(s); }
    const c = (s.c = { ws, me: 0, inn: Promise.resolve(), out: Promise.resolve(), queue: [], room: 0, bytes: 0, at: performance.now(), heard: Date.now(), timer: 0 });
    c.msgs = 150; c.bytes = 4e6; // how much may go at once; the relay allows a little more than this
    ws.binaryType = 'arraybuffer';
    const live = () => run === s && s.c === c;
    const slow = setTimeout(() => ws.close(), 12000);
    ws.onmessage = (e) => { c.heard = Date.now(); if (e.data === 'pong') return; c.inn = c.inn.then(() => (live() ? take(s, c, e.data) : null)).catch(() => {}); };
    ws.onclose = (e) => {
      clearTimeout(slow); clearInterval(c.beat); clearTimeout(c.timer);
      if (!live()) return;
      s.c = null; const was = s.up; s.up = false; V.wide = null;
      for (const l of s.far.values()) { V.links.delete(l); V.lose(l); } s.far.clear(); clearTimeout(s.wait); s.elder = null;
      if (e.code === 4003) { if (s.note !== FULL) say('This room is full. Loftboard keeps trying.', { bad: true }); s.note = FULL; } else if (s.note === FULL || s.note === ALONE) s.note = '';
      if (was) s.lostAt = Date.now();
      again(s); emit();
    };
    c.beat = setInterval(() => { if (ws.readyState !== 1) return; if (c.asked && c.heard < c.asked) return ws.close(); c.asked = Date.now(); ws.send('ping'); }, 25000);
    c.open = () => clearTimeout(slow);
  }
  const FULL = 'This room is full', ALONE = 'Waiting for somebody who has the board';
  function again(s) {
    if (run !== s || s.retry) return;
    s.tries++; if (s.tries === 3 && !s.was) say('The link service cannot be reached yet. Loftboard keeps trying, and you can go on working.', { bad: true });
    const wait = s.note === FULL ? 30000 : Math.min(20000, 400 * 2 ** Math.min(s.tries - 1, 6));
    s.retry = setTimeout(() => connect(s), wait * (0.6 + Math.random() * 0.4));
  }
  const nudge = () => { const s = run; if (!s) return; if (s.retry) { s.tries = Math.min(s.tries, 1); connect(s); } else if (s.c && s.c.ws.readyState === 1 && Date.now() - s.c.heard > 30000) { s.c.asked = Date.now(); const c = s.c; c.ws.send('ping'); setTimeout(() => { if (s.c === c && c.heard < c.asked) c.ws.close(); }, 4000); } };
  addEventListener('online', nudge); document.addEventListener('visibilitychange', () => { if (!document.hidden) nudge(); });

  /** Send at a pace the relay accepts. */
  function pump(c) {
    clearTimeout(c.timer); c.timer = 0;
    const now = performance.now(), dt = (now - c.at) / 1000; c.at = now;
    c.msgs = Math.min(150, c.msgs + dt * 25); c.bytes = Math.min(4e6, c.bytes + dt * 1e6);
    while (c.queue.length && c.ws.readyState === 1 && c.msgs >= 1 && c.bytes >= c.queue[0].length && c.ws.bufferedAmount < 2e6) { const f = c.queue.shift(); c.msgs--; c.bytes -= f.length; c.ws.send(f); }
    if (c.queue.length && c.ws.readyState === 1) c.timer = setTimeout(() => pump(c), 60);
  }
  const PRESENCE = new Set(['hello', 'cur', 'ask', 'want']);
  function post(s, msg, to) {
    const c = s.c; if (!c || !c.me || !s.far.size) return;
    const kind = PRESENCE.has(msg.k) ? 2 : 1; if (kind === 1 && !s.pass) return;
    if (msg.k === 'cur' && c.queue.length) return; // pointers never hold up the board
    c.out = c.out.then(async () => { const list = await V.seal(s.key, msg, kind, c.me, to); if (s.c !== c) return; c.queue.push(...list); pump(c); }).catch(() => {});
  }
  const person = (s, n, writes) => {
    const l = { far: true, n, ready: true, view: !writes, parts: new Map(), send: (m) => post(s, m, n) };
    s.far.set(n, l); V.links.add(l); return l;
  };

  /** Get up to date from one person who may edit: the one who has been here longest. */
  function sync(s, skip) {
    clearTimeout(s.wait);
    const list = writers(s); s.elder = list.find((l) => l.n > (skip || 0)) || list[0] || null; s.synced = !s.elder && !V.readOnly;
    if (!s.elder) { s.note = V.readOnly || !S.els.length ? ALONE : ''; if (s.note && !s.told) { s.told = true; say('Nobody else who has this board is here yet. It appears as soon as somebody opens it.'); } return emit(); }
    const l = s.elder; if (V.readOnly) V.forget();
    l.send(V.readOnly ? { k: 'ask' } : { k: 'ask', have: V.digest() }); l.heard = Date.now();
    const look = () => { if (run !== s || s.synced || s.elder !== l) return; if (Date.now() - l.heard > 8000) sync(s, l.n); else s.wait = setTimeout(look, 2000); };
    s.wait = setTimeout(look, 8000);
  }
  async function take(s, c, data) {
    if (typeof data === 'string') {
      const m = JSON.parse(data);
      if (m.k === 'welcome') {
        c.open(); c.me = m.you; s.up = true; s.note = ''; s.tries = 0;
        for (const [n, writes] of m.people) person(s, n, writes);
        V.wide = { had: new Set(), send: (x) => post(s, x, 0) };
        post(s, { k: 'hello', id: V.me, name: V.name() }, 0);
        if (s.was) say('Connected again'); s.was = true;
        sync(s); emit();
      } else if (m.k === 'join') { const l = person(s, m.p, m.w); l.send({ k: 'hello', id: V.me, name: V.name(), re: 1 }); if (m.w && !s.elder && (V.readOnly || !S.els.length)) sync(s); }
      else if (m.k === 'left') { const l = s.far.get(m.p); if (!l) return; s.far.delete(m.p); V.links.delete(l); V.lose(l); if (s.elder === l) { if (!s.synced) sync(s); else s.elder = writers(s)[0] || null; } emit(); }
      return;
    }
    const f = new Uint8Array(data), l = s.far.get((f[1] << 8) | f[2]); if (!l || f.length < 40) return;
    l.heard = Date.now();
    let m; try { m = await V.unseal(s.key, f, l.parts); } catch (e) { return; } // not sealed with this key, or damaged
    if (!m || typeof m !== 'object' || run !== s) return;
    if (f[0] === 2) {
      if (m.k === 'hello') { const id = S.okId(m.id); if (!id || id === V.me) return; l.id = id; V.meet(l, m); emit(); }
      else if (m.k === 'cur') V.receive(l, m);
      else if (m.k === 'ask' && !V.readOnly) V.later(() => {
        if (run !== s) return; V.flush();
        const ops = V.newerThan(m.have); V.pictures(l, ops);
        l.send(V.state(ops, m.have ? { have: V.digest() } : {}));
      });
      else if (m.k === 'want' && !V.readOnly && Array.isArray(m.ids)) for (const id of m.ids.slice(0, 200)) if (S.assets.has(id)) l.send({ k: 'pic', id, url: S.assets.get(id) });
      return;
    }
    if (l.view) return;
    if (['ops', 'state', 'info', 'pic'].includes(m.k)) V.receive(l, m);
    if (m.k === 'state') {
      s.synced = true; s.note = ''; clearTimeout(s.wait);
      // Now send the others what only this side has.
      V.later(() => { if (run !== s || !m.have || !V.wide) return; const ops = V.newerThan(m.have); if (ops.length) { V.pictures(V.wide, ops); V.wide.send({ k: 'ops', ops }); } V.wide.send(V.infoNow()); });
      if (S.els.length && !s.fitted && s.fresh) { s.fitted = true; LB.view.fit(); }
      emit();
    }
  }
  // Ask again for pictures that did not arrive.
  let turn = 0;
  setInterval(() => {
    const s = run; if (!s || !s.synced || !s.far.size) return;
    const ids = [...new Set(S.els.map((e) => e.src).filter((x) => x && !S.assets.has(x)))]; if (!ids.length) { s.miss = 0; return; }
    if (++s.miss < 2) return; const list = writers(s); if (list.length) list[turn++ % list.length].send({ k: 'want', ids });
  }, 5000);

  // ---- starting, joining, stopping ----
  let starting = 0;
  async function begin(share, fresh) {
    V.stopRoom(true); const mine = ++starting, id = S.boardId, keys = await open(share);
    if (mine !== starting || id !== S.boardId) return; // something else was opened meanwhile
    const s = (run = { ...keys, far: new Map(), tries: 0, up: false, note: '', miss: 0, fresh });
    V.shared = { ...share, on: true }; V.room = s.room; V.role = 'room'; V.readOnly = !share.w;
    connect(s); emit(); S.touched();
    LB.view.redraw();
  }
  V.stopRoom = (keep) => {
    const s = run; run = null; starting++; if (!s) return;
    if (!keep && V.shared) { V.shared = { ...V.shared, on: false }; S.touched(); }
    clearTimeout(s.retry); clearTimeout(s.wait); V.wide = null;
    for (const l of s.far.values()) V.links.delete(l);
    if (s.c) { clearInterval(s.c.beat); s.c.ws.close(1000); }
  };
  V.relayUp = async () => { try { const r = await fetch(base() + '/health', { signal: AbortSignal.timeout(6000), cache: 'no-store' }); return r.ok && (await r.json()).app === 'loftboard-relay'; } catch (e) { return false; } };
  V.share = async () => {
    if (V.role) throw new Error('End the direct session first, then share a link.');
    if (V.shared && V.shared.w === undefined && V.shared.on) return;
    V.room = null; V.stampInfo();
    await begin({ w: b64(crypto.getRandomValues(new Uint8Array(32))) });
  };
  V.joinRoom = async (share) => {
    if (!V.canShare()) throw new Error('Live links are not switched on in this copy of Loftboard. Ask for a direct invite instead.');
    await V.loaded;
    const k = await open(share), mine = await V.openShared(k.room, 'Shared board');
    if (mine && V.shared && V.shared.w) share = { w: V.shared.w }; // a link for looking never takes editing away from somebody who has it
    if (run && run.room === k.room) return;
    if (mine && !share.w && LB.boards) await LB.boards.keepVersion('Before joining to look').catch(() => {});
    await begin(share, !mine);
  };
  /** Go back into the room when a shared board is opened again. */
  V.resume = () => { if (!run && !V.role && V.shared && V.shared.on && V.canShare()) begin({ ...V.shared }).catch(() => {}); };
  V.inRoom = () => run;
})();
