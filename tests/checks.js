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

  document.getElementById('sum').textContent = bad ? bad + ' of ' + n + ' checks failed' : 'All ' + n + ' checks passed';
  document.title = (bad ? 'Failed: ' + bad : 'Passed') + ' - Loftboard checks';
})();
