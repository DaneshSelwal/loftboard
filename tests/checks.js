/* Checks that run in the browser: open tests/index.html. S.ready stays off, so nothing is ever saved. */
(async function () {
  'use strict';
  const LB = window.LB, S = LB.store, F = LB.files, list = document.getElementById('out');
  let bad = 0, n = 0;
  LB.view.init();
  const is = (a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error('got ' + x + ', wanted ' + y); };
  const yes = (v, why) => { if (!v) throw new Error(why || 'was not true'); };
  const check = async (name, f) => { n++; const li = document.createElement('li'); try { S.fromDoc({ app: 'loftboard', items: [] }); await f(); li.className = 'ok'; li.textContent = name; } catch (e) { bad++; li.className = 'no'; li.textContent = name + ': ' + e.message; } list.append(li); };
  const box = (x, y, more) => LB.make('rect', { x, y, w: 100, h: 60, ...more });
  const off = (l) => { const p = LB.absPoints(l); return Math.max(LB.polyDist(p[0], LB.outline(S.get(l.from.id)), true), LB.polyDist(p[p.length - 1], LB.outline(S.get(l.to.id)), true)); };

  await check('Undo and redo return to the exact same items', () => { const a = box(0, 0); S.set([a]); S.commit(); const one = S.els; S.patch([a.id], { x: 50 }); S.commit(); const two = S.els; S.undo(); yes(S.els === one); S.redo(); yes(S.els === two); S.undo(); S.undo(); is(S.els.length, 0); });
  for (const route of ['straight', 'curve', 'elbow']) await check('A ' + route + ' arrow stays attached when its shape moves, turns and grows', () => { const a = box(0, 0), b = box(300, 200), l = LB.make('line', { route, from: { id: a.id }, to: { id: b.id } }); S.set([a, b, l]); for (const c of [(e) => LB.moved(e, 90, -40), (e) => LB.rotated(e, LB.center(e), 0.6), (e) => LB.resized(e, 180, 140, 1, 1)]) { S.patch([b.id], c); yes(off(S.get(l.id)) < 6, 'gap ' + off(S.get(l.id))); } });
  await check('Resizing a turned shape keeps the opposite corner still', () => { const a = box(10, 10, { angle: 0.7 }), b = LB.resized(a, 180, 90, 1, 1); yes(LB.dist(LB.corners(a)[0], LB.corners(b)[0]) < 1e-6); });
  await check('Deleting a shape frees its arrows', () => { const a = box(0, 0), b = box(300, 0), l = LB.make('line', { from: { id: a.id }, to: { id: b.id } }); S.set([a, b, l]); S.set(S.els.filter((e) => e.id !== b.id)); yes(S.get(l.id).from && !S.get(l.id).to); });
  await check('Copies keep their own connections and groups', () => { const a = box(0, 0, { group: 'g' }), b = box(300, 0, { group: 'g' }), l = LB.make('line', { from: { id: a.id }, to: { id: b.id } }), c = S.cloneEls([a, b, l], 5, 5); is([c[2].from.id, c[2].to.id], [c[0].id, c[1].id]); yes(c[0].group === c[1].group && c[0].group !== 'g'); });
  await check('Long words wrap and never run past the edge', () => { const t = LB.layoutText('Averyveryverylongwordwithoutanyspaces and more', 'clean', 20, 90); yes(t.lines.length > 3 && t.w <= 90.5); });
  await check('Files from outside are cleaned', () => { const e = S.clean({ type: 'rect', x: 'no', w: -5, h: 1e99, stroke: 'url(javascript:1)', link: 'javascript:alert(1)', text: 5 }); is([e.x, e.w, e.stroke, e.text, e.link], [0, 1, 'ink', '', undefined]); is(S.clean({ type: 'script' }), null); is(S.clean({ type: 'image', src: '../x' }), null); });
  await check('Text in an SVG is always escaped', () => { const s = F.toSVG([box(0, 0, { text: '<script>&"' })], { theme: 'light' }); yes(!s.includes('<script>') && !new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('parsererror')); });
  await check('A diagram written as text has the right shapes and arrows', () => { const g = LB.parseDiagram('(Start) -> Ready?\nReady? -> Go: yes\nReady? --> Wait: no\nWait -> Ready?\n[(Store)] -- Go'); is(g.nodes.map((x) => x.id), ['Start', 'Ready?', 'Go', 'Wait', 'Store']); is(g.edges.map((e) => e.text), ['', 'yes', 'no', '', '']); is(g.edges.map((e) => e.heads), [1, 1, 1, 1, 0]); yes(g.edges[2].dashed); });
  await check('A Mermaid flowchart is read', () => { const g = LB.parseDiagram('flowchart LR\nA[One] -->|go| B{Two?}\nB -- no --> C((Three))\nstyle A fill:#fff'); is(g.dir, 'right'); is(g.nodes.map((x) => x.text + ':' + x.type), ['One:rect', 'Two?:diamond', 'Three:ellipse']); is(g.edges.map((e) => e.text), ['go', 'no']); is(g.skipped, 1); });
  await check('Automatic layout never overlaps shapes', () => { const nodes = [], edges = []; const r = LB.rng(7); for (let i = 0; i < 40; i++) { nodes.push({ id: 'n' + i, w: 80 + r() * 120, h: 40 + r() * 60 }); if (i) edges.push({ a: 'n' + Math.floor(r() * i), b: 'n' + i }); if (i > 3 && r() > 0.6) edges.push({ a: 'n' + i, b: 'n' + Math.floor(r() * 40) }); } for (const dir of ['down', 'right']) { const p = LB.layered(nodes, edges, dir), b = nodes.map((x) => { const c = p.at.get(x.id); return { x: c[0] - x.w / 2, y: c[1] - x.h / 2, w: x.w, h: x.h }; }); for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) yes(!LB.boxesTouch(b[i], b[j]), nodes[i].id + ' and ' + nodes[j].id + ' overlap going ' + dir); } });
  await check('An outline becomes a mind map', () => { const e = LB.mindFrom(LB.parseOutline('Trip\n  Food\n    Water\n  Clothes'), [0, 0]), t = e.filter((x) => x.mind); is(t.map((x) => x.text), ['Trip', 'Food', 'Water', 'Clothes']); is(e.filter((x) => x.branch).length, 3); });
  await check('PNG files can carry a board and give it back', async () => { const els = [box(0, 0, { text: 'Hé 你好' })], b = await new Promise((r) => F.toCanvas(els, { theme: 'light' }).toBlob(r)), p = await F.wrapPng(b, els); is(JSON.parse(F.readPng(new Uint8Array(await p.arrayBuffer()))).items[0].text, 'Hé 你好'); });
  await check('View links give the board back', async () => { const l = await F.makeLink([box(0, 0, { text: 'Hello' })]); is((await F.readLink(l.slice(l.indexOf('#')))).items[0].text, 'Hello'); });
  await check('Everything the library offers can be drawn and saved', () => { for (const [name, , f] of LB.TEMPLATES) { const e = f(); yes(e.length && S.cleanAll(JSON.parse(JSON.stringify(e))).length === e.length, name); F.toCanvas(e, { theme: 'dark', scale: 0.3 }); } });
  await check('Merging: the newest change wins, whichever order it arrives in', () => {
    const a = box(0, 0), run = (ops) => { S.fromDoc({ app: 'loftboard', items: [] }); LB.live.reset(null); for (const o of ops) LB.live.merge([o]); return S.els.map((e) => [e.id, e.x]); };
    const p = [a.id, { ...a, x: 1 }, 1, 'aa', 1], q = [a.id, { ...a, x: 2 }, 2, 'bb', 1], r = [a.id, { ...a, x: 3 }, 2, 'cc', 1]; is(run([p, q, r]), [[a.id, 3]]); is(run([r, p, q]), [[a.id, 3]]); is(run([q, r, p]), [[a.id, 3]]); is(run([[a.id, null, 5, 'aa', 0], q]), []);
  });
  await check('Undo never takes back somebody else\'s work', () => { LB.live.reset(null); const mine = box(0, 0); S.set([mine]); S.commit(); LB.live.collect(); const theirs = box(300, 0, { text: 'theirs' }); LB.live.merge([[theirs.id, theirs, 99, 'zz', 5]]); S.undo(); is(S.els.map((e) => e.text), ['theirs']); S.redo(); is(S.els.length, 2); });

  await check('A quick copy puts the last changes back on top of the saved board', () => {
    const a = box(0, 0), b = box(200, 0), c = box(400, 0), D = LB.db, rec = { id: 'b1', name: 'Old', updated: 1, doc: { items: [a, b] } };
    const b2 = { ...b, x: 250 }, els = [c, b2], q = JSON.parse(JSON.stringify(D.quickOf({ id: 'b1', name: 'New', updated: 2, doc: { grid: 'dots', view: { x: 0, y: 0, z: 1 } } }, els, null, new Map([[a.id, a], [b.id, b]]), new Set())));
    is(q.changed.map((e) => e.id), [c.id, b.id]); const out = D.applyQuick(rec, q); is(out.doc.items.map((e) => [e.id, e.x]), [[c.id, 400], [b.id, 250]]); is([out.name, out.count], ['New', 2]);
  });
  await check('Messages to the room come back whole, and only with the right key', async () => {
    const V = LB.live, w = 'A'.repeat(43), one = await V.roomKeys({ w }), look = await V.roomKeys({ r: one.room, k: one.k }), other = await V.roomKeys({ w: 'B'.repeat(42) + 'A' });
    yes(one.pass && !look.pass && look.room === one.room && other.room !== one.room);
    let big = ''; const r = LB.rng(3); while (big.length < 400000) big += r().toString(36).slice(2); const msg = { k: 'ops', big, small: 'Hé' };
    const frames = await V.seal(one.key, msg, 1, 7, 0); yes(frames.length > 2 && frames.every((f) => f.length < 128 * 1024)); const parts = new Map(); let got = null;
    for (const f of frames) { f[1] = 0; f[2] = 7; got = (await V.unseal(look.key, f, parts)) || got; } yes(got && got.big === big && got.small === 'Hé');
    let failed = 0; for (const [key, f] of [[other.key, frames[0]], [one.key, Object.assign(frames[0].slice(), { 0: 2 })]]) await V.unseal(key, f, new Map()).catch(() => failed++); is(failed, 2);
  });
  await check('Links for looking carry no way to edit', async () => { const V = LB.live, w = 'A'.repeat(43); is(V.readRoomLink('https://x.y/#room=' + w), { w }); is(V.readRoomLink('https://x.y/#look=' + w + '.' + w), { r: w, k: w }); is(V.readRoomLink('#room=short'), null); });
  await check('GitHub paths are cleaned and always pair .loft with .svg', () => {
    const G = LB.github;
    is(G.cleanPath('lesson-1/boards/', 'flow'), 'lesson-1/boards/flow.loft');
    is(G.cleanPath('', 'flow.loft'), 'flow.loft');
    is(G.svgPathOf('lesson-1/boards/flow.loft'), 'lesson-1/boards/flow.svg');
    let badPath = 0;
    for (const [f, n] of [['../x', 'a'], ['lesson', '..'], ['lesson', '']]) { try { G.cleanPath(f, n); } catch (e) { badPath++; } }
    is(badPath, 3);
  });
  await check('GitHub base64 keeps Unicode text intact', () => {
    const G = LB.github, txt = 'Hé 你好 🎉\nline 2';
    is(G.fromB64(G.toB64(txt)), txt);
  });
  await check('GitHub token is scrubbed from errors and never enters board files or exports', async () => {
    const G = LB.github, tok = 'github_pat_secret_123456';
    const scrubbed = G.scrub('Failed with ' + tok + ' and ' + encodeURIComponent(tok), tok);
    yes(!scrubbed.includes(tok) && scrubbed.includes('[hidden]'));
    const a = box(0, 0, { text: 'Board' }); S.set([a]);
    yes(!F.fileText().includes(tok) && !F.toSVG(S.els, { theme: 'light' }).includes(tok));
  });
  await check('Minimap bounds and outline list frames and items cleanly', () => {
    const f = LB.make('frame', { x: 0, y: 0, w: 300, h: 200, order: 1, text: 'Slide 1' });
    const a = box(40, 40, { text: 'Inside' }), b = box(500, 400, { text: 'Outside' });
    const mb = LB.nav.mapBox([f, a, b], { x: 0, y: 0, w: 100, h: 100 });
    yes(mb.w >= 1000 && mb.h >= 650 && mb.x < 0 && mb.y < 0);
    const items = LB.nav.outlineItems([a, f, b]);
    is(items.map((x) => [x.kind, x.label, x.count]), [['frame', 'Slide 1', 1], ['rect', 'Outside', 0], ['rect', 'Inside', 0]]);
  });
  await check('Auto SVG includes light and dark styles and parses cleanly', () => {
    const s = F.toSVG([box(0, 0, { text: 'Hello', fill: 'blue' })], { theme: 'auto', bg: true });
    yes(s.includes('@media (prefers-color-scheme:dark)') && s.includes('--lb-bg:') && s.includes('var(--lb-'));
    yes(!new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('parsererror'));
  });
  await check('Mermaid export round-trips shapes and arrows back through the parser', () => {
    const a = box(0, 0, { text: 'Login' }), b = LB.make('diamond', { x: 0, y: 180, w: 120, h: 80, text: 'Valid?' });
    const c = LB.make('database', { x: 0, y: 360, w: 120, h: 80, text: 'Users' });
    const l1 = LB.make('line', { from: { id: a.id }, to: { id: b.id }, startHead: 'none', endHead: 'arrow' });
    const l2 = LB.make('line', { from: { id: b.id }, to: { id: c.id }, startHead: 'none', endHead: 'arrow', strokeStyle: 'dashed', text: 'yes' });
    const m = LB.toMermaid([a, b, c, l1, l2]);
    const g = LB.parseDiagram(m);
    is(g.nodes.map((x) => x.text + ':' + x.type), ['Login:rect', 'Valid?:diamond', 'Users:database']);
    is(g.edges.map((e) => [e.text, e.dashed, e.heads]), [['', false, 1], ['yes', true, 1]]);
  });
  await check('Mermaid export keeps the way every arrow points', () => {
    const a = box(0, 0, { text: 'One' }), b = box(0, 200, { text: 'Two' });
    const read = (more) => { const g = LB.parseDiagram(LB.toMermaid([a, b, LB.make('line', { from: { id: a.id }, to: { id: b.id }, ...more })])), name = (id) => g.nodes.find((n) => n.id === id).text; return g.edges.map((e) => [name(e.a), name(e.b), e.dashed, e.heads]); };
    is(read({ startHead: 'arrow', endHead: 'none' }), [['Two', 'One', false, 1]]);
    is(read({ startHead: 'arrow', endHead: 'none', strokeStyle: 'dashed' }), [['Two', 'One', true, 1]]);
    is(read({ startHead: 'none', endHead: 'arrow' }), [['One', 'Two', false, 1]]);
    is(read({ startHead: 'arrow', endHead: 'arrow', strokeStyle: 'dashed' }), [['One', 'Two', true, 2]]);
    is(read({ startHead: 'none', endHead: 'none', strokeStyle: 'dotted' }), [['One', 'Two', true, 0]]);
  });
  await check('Mermaid export keeps the text of a table', () => {
    const t = LB.make('table', { x: 0, y: 0, w: 300, h: 80, cells: [['Plan', 'Price'], ['Free', '']], cols: [1, 1] });
    is(LB.parseDiagram(LB.toMermaid([t])).nodes.map((n) => n.text), ['Plan, Price\nFree']);
  });

  document.getElementById('sum').textContent = bad ? bad + ' of ' + n + ' checks failed' : 'All ' + n + ' checks passed';
  document.title = (bad ? 'Failed: ' + bad : 'Passed') + ' - Loftboard checks';
})();
