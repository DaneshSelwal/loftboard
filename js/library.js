/* Loftboard library: icons for diagrams, ready-made templates, and your own saved pieces. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, h = LB.h, L = LB.lateCommands;

  // ---- icon set, drawn for Loftboard on a 24 x 24 grid ----
  const P = (LB.PICTOS = {
    user: ['User', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c.4-4.300 3.700-6.500 8-6.500s7.600 2.200 8 6.500'], team: ['Team', 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c.3-3.800 2.900-5.600 6.500-5.600s6.200 1.800 6.500 5.600M16 4.800a3.400 3.400 0 0 1 0 6.400M17.500 14.700c2.400.5 3.800 2.300 4 5.300'],
    server: ['Server', 'M4 4h16v6.500H4zM4 13.500h16V20H4zM7.500 7.200h.1M7.500 16.700h.1M11 7.200h5M11 16.700h5'], laptop: ['Laptop', 'M5 5h14v10.500H5zM2.500 19h19l-1.500-3.500H4z'], phone: ['Phone', 'M8.500 2.500h7A1.500 1.500 0 0 1 17 4v16a1.500 1.500 0 0 1-1.500 1.500h-7A1.500 1.500 0 0 1 7 20V4a1.500 1.500 0 0 1 1.500-1.500ZM10.800 18.700h2.400'],
    browser: ['Web page', 'M3 5h18v14H3zM3 9h18M5.800 7h.1M8.300 7h.1M7 12.500h6M7 15.500h9'], globe: ['Internet', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.300 9.500h17.400M3.300 14.500h17.400M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18'], api: ['API', 'M8 5c-3 0-2 5-4.500 7C6 14 5 19 8 19M16 5c3 0 2 5 4.500 7C18 14 19 19 16 19M9.500 12h.1M12 12h.1M14.500 12h.1'],
    lock: ['Lock', 'M5 11h14v9.500H5zM8 11V7.500a4 4 0 0 1 8 0V11M12 14.800v2'], key: ['Key', 'M8 16a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM12.500 11.500H21V15M17.500 11.500V14'], shield: ['Security', 'M12 3 4.500 6v5.500c0 4.500 3 7.800 7.500 9.500 4.500-1.700 7.500-5 7.500-9.500V6zM8.800 12l2.200 2.200 4.300-4.500'],
    mail: ['Email', 'M3 5.500h18v13H3zM3.500 6.500 12 13l8.500-6.500'], chat: ['Chat', 'M4 4.500h16v11.500h-8.500L7 20v-4H4zM8 8.700h8M8 11.900h5'], bell: ['Alert', 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500c1 .9 3 .9 4 0'],
    gear: ['Settings', 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400ZM12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M5.500 18.500l2.100-2.100M16.400 7.600l2.100-2.100'], tool: ['Tools', 'M14.500 6.500a4.500 4.500 0 0 1 5.800-3l-3 3 .5 2.200 2.200.5 1.200-1.200a4.500 4.500 0 0 1-6.200 4.300L7.500 20a2.500 2.500 0 0 1-3.500-3.500l7.700-7.500a4.500 4.500 0 0 1 2.800-2.500Z'], chip: ['Chip', 'M6.500 6.500h11v11h-11zM10 10h4v4h-4zM9 3v3.500M15 3v3.500M9 17.500V21M15 17.500V21M3 9h3.500M3 15h3.500M17.500 9H21M17.500 15H21'],
    file: ['File', 'M6 3h8l4.500 4.500V21H6zM14 3v4.500h4.500M9 12.500h6M9 16h6'], folder: ['Folder', 'M3 6h6.500l2 2.500H21V19H3z'], box: ['Package', 'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10'],
    cart: ['Shop', 'M3 4h2.500l2.300 11h10l2-7.500H6.300M9 20a1 1 0 1 0 0-.1M16.500 20a1 1 0 1 0 0-.1'], card: ['Payment', 'M3 5.500h18v13H3zM3 9.500h18M6.500 15h4'], money: ['Money', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15 8.800c-.7-1-1.800-1.300-3-1.300-1.700 0-3 .8-3 2.200 0 3.200 6 1.400 6 4.600 0 1.400-1.300 2.200-3 2.200-1.300 0-2.500-.4-3.200-1.500M12 6v12'],
    chart: ['Chart', 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6'], trend: ['Growth', 'M3 17l6-6 4 4 8-8M15.500 7H21v5.500'], pie: ['Share', 'M11 4a8.500 8.500 0 1 0 9 9h-9zM14.500 3.500a7 7 0 0 1 6 6h-6z'], target: ['Goal', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM12 12h.1'],
    clock: ['Time', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5.200l3.500 2'], calendar: ['Date', 'M4 5.500h16V20H4zM4 10h16M8 3v4M16 3v4M8 14h.1M12 14h.1M16 14h.1'], flag: ['Milestone', 'M5.500 21V3.500M5.500 4.500H18l-2.500 4 2.500 4H5.500'], pin: ['Place', 'M12 21.500c-4.500-5-6.800-8.500-6.800-11.700a6.800 6.800 0 0 1 13.600 0c0 3.200-2.300 6.700-6.800 11.700ZM12 12.300a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z'],
    bulb: ['Idea', 'M9 17.500c0-2-3-3.500-3-7.300a6 6 0 0 1 12 0c0 3.800-3 5.300-3 7.300zM9.500 20.500h5'], check: ['Done', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM7.800 12.300l2.900 2.900 5.600-6'], cross: ['Not allowed', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.500 8.500l7 7M15.500 8.500l-7 7'], warning: ['Warning', 'M12 3.500 2.500 20h19zM12 10v4.500M12 17.200v.1'], question: ['Question', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.300 9.500a2.700 2.700 0 1 1 4 2.300c-.9.5-1.300 1-1.300 2M12 16.800v.1'],
    heart: ['Like', 'M12 20.500C6 16 3 12.700 3 9a4.700 4.700 0 0 1 9-2 4.700 4.700 0 0 1 9 2c0 3.700-3 7-9 11.500Z'], book: ['Learn', 'M12 6.500C10 4.700 6.500 4.300 3 5v14c3.500-.7 7-.3 9 1.500 2-1.800 5.500-2.200 9-1.500V5c-3.500-.7-7-.3-9 1.500ZM12 6.500v14'], magnifier: ['Search', 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.300 15.300 21 21'], camera: ['Camera', 'M3 7.500h4.500L9.200 5h5.600l1.700 2.500H21V19H3zM12 16.500a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400Z'],
    home: ['Home', 'M3.500 11.500 12 4l8.500 7.500M6 9.500V20h12V9.500M10 20v-5.500h4V20'], office: ['Office', 'M5 21V3.500h9V21M14 9h5.500v12M3 21h18M8 7.500h.1M11 7.500h.1M8 11.500h.1M11 11.500h.1M8 15.500h.1M11 15.500h.1M16.800 13h.1M16.800 17h.1'], factory: ['Factory', 'M3 20.500V10l5.500 3.500V10l5.500 3.500V4h4l1.500 16.500zM7 17h.1M11 17h.1M15 17h.1'], truck: ['Delivery', 'M2.500 6h11.500v10.500H2.500zM14 10h4l3.500 3.500v3H14M7 19a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400ZM17.500 19a1.700 1.700 0 1 0 0-3.400 1.700 1.700 0 0 0 0 3.400Z'],
    bolt: ['Power', 'M13.500 2.500 5 13.500h6L10 21.500l9-11.500h-6.200z'], sun: ['Sun', 'M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400'], water: ['Water', 'M12 3c4.300 5.300 6.500 8.700 6.500 11.700a6.500 6.500 0 0 1-13 0C5.500 11.700 7.700 8.300 12 3Z'], tree: ['Nature', 'M12 21.500v-5M12 3 6.500 10H9l-4 6.500h14L15 10h2.500z'],
    plug: ['Plug', 'M8.500 3v5M15.500 3v5M5.500 8h13v3.500a6.500 6.500 0 0 1-13 0zM12 18v3.500'], battery: ['Battery', 'M3 7.500h15.500v9H3zM21 10.500v3M6.500 10.500v3M10 10.500v3M13.500 10.500v3'], wifi: ['Wireless', 'M2.500 9.500c5.500-5 13.500-5 19 0M5.800 13c3.700-3.200 8.700-3.200 12.400 0M9 16.300c1.800-1.500 4.200-1.500 6 0M12 19.500v.1'], robot: ['Robot', 'M5 8.500h14v11H5zM12 8.500V5M12 4.500v.1M9 13v.1M15 13v.1M9.500 16.500h5M2.500 12v4M21.500 12v4'],
  });
  LB.SHAPES.icon = { name: 'Icon', size: [64, 64], solid: true, noGrow: true, path: (w, t) => [['M', 0, 0], ['L', w, 0], ['L', w, t], ['L', 0, t], ['Z']], text: (w, t) => ({ x: -w * 0.8, y: t + 4, w: w * 2.6, h: 24 }) };
  LB.BUILDERS.icon = (el, rnd, out) => {
    const p = P[el.icon] || P.question;
    if (el.fill !== 'none') out.push({ k: 'path', d: LB.toD(LB.roundPath([[-8, -8], [el.w + 8, -8], [el.w + 8, el.h + 8], [-8, el.h + 8]], 14)), fill: [el.fill, 'fill'] });
    out.push({ k: 'path', d: p[1], k2: el.w / 24, stroke: [el.stroke, 'line'], width: Math.max(1.4, (el.w / 24) * (0.8 + el.strokeWidth * 0.35)) });
  };
  LB.FIT.icon = (el) => el;
  S.cleaners.icon = (el, raw) => { el.icon = P[raw.icon] ? raw.icon : 'question'; el.keepRatio = true; el.vAlign = 'top'; return el; };
  LB.addIcon = (name, p) => {
    p = p || R.toWorld(R.w / 2, R.h / 2);
    const el = LB.make('icon', { icon: name, x: p[0] - 32, y: p[1] - 32, w: 64, h: 64, keepRatio: true, fontSize: 16, align: 'center', vAlign: 'top' });
    S.set(S.els.concat([el]), [el.id]); S.commit(); S.setTool('select');
  };
  const pictoSvg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${P[k][1]}"/></svg>`;
  LB.iconPicker = () => {
    const from = document.getElementById('insert').getBoundingClientRect();
    LB.ui.openPop(h('div', { class: 'menu pop' }, h('div', { class: 'icon-grid', role: 'group', 'aria-label': 'Icons' }, Object.keys(P).map((k) => { const b = h('button', { 'data-tip': P[k][0], 'aria-label': P[k][0], onclick: () => { LB.ui.closeMenu(); LB.addIcon(k); } }); b.innerHTML = pictoSvg(k); return b; }))), from.right + 12, from.top - 240);
  };

  // ---- templates ----
  const mk = (type, x, y, w, t, text, more) => LB.make(type, { x, y, w, h: t, angle: 0, text: text || '', fill: 'none', stroke: 'ink', strokeWidth: 2, strokeStyle: 'solid', opacity: 100, align: 'center', vAlign: 'middle', fontSize: 18, corner: 'round', fillStyle: 'solid', ...more });
  const txt = (x, y, text, size, more) => LB.fitText(mk('text', x, y, 10, 10, text, { fontSize: size, align: 'left', ...more }));
  const ln = (x, y, dx, dy, more) => LB.make('line', { x, y, points: [[0, 0], [dx, dy]], startHead: 'none', endHead: 'none', route: 'straight', stroke: 'ink', strokeWidth: 2, strokeStyle: 'solid', opacity: 100, ...more });
  const flow = (src, dir, kinds, st) => { const g = LB.parseDiagram(src); g.nodes.forEach((n) => { const k = (kinds || {})[n.text]; n.style = { stroke: k || 'blue', fill: k || 'blue' }; }); return LB.drawDiagram(g, dir, st); };
  const HUE = ['blue', 'green', 'orange', 'violet', 'teal', 'pink'];
  LB.TEMPLATES = [
    ['Flowchart', 'Steps and decisions', () => flow('(Start) -> Get the request\nGet the request -> Is it complete?\nIs it complete? -> Do the work: yes\nIs it complete? -> Ask for details: no\nAsk for details -> Get the request\nDo the work -> Check the result\nCheck the result -> (Finish)', 'down', { Start: 'green', Finish: 'green', 'Is it complete?': 'gold', 'Ask for details': 'red' })],
    ['Mind map', 'Ideas around one subject', () => LB.mindFrom(LB.parseOutline('Main idea\n  People\n    Who is it for\n    Who helps\n  Plan\n    First step\n    Next step\n  Money\n    Costs\n    Income\n  Risks\n    What could fail'), [0, 0])],
    ['Timeline', 'Events in order', () => { const out = [ln(0, 100, 1000, 0, { strokeWidth: 4, stroke: 'grey', endHead: 'arrow' })]; ['Start', 'Plan ready', 'First version', 'Test', 'Launch'].forEach((t, i) => { const x = 80 + i * 200, up = i % 2 === 0; out.push(ln(x, 100, 0, up ? -40 : 40, { stroke: HUE[i], strokeWidth: 2 }), mk('ellipse', x - 11, 89, 22, 22, '', { fill: HUE[i], stroke: HUE[i], sketch: 0 }), mk('rect', x - 75, up ? 0 : 140, 150, 60, t, { fill: HUE[i], stroke: HUE[i] })); }); return out; }],
    ['Org chart', 'Who reports to whom', () => flow('Director -> Design lead\nDirector -> Engineering lead\nDirector -> Operations lead\nDesign lead -> Designer\nEngineering lead -> Developer\nEngineering lead -> Tester\nOperations lead -> Support', 'down', { Director: 'violet', 'Design lead': 'teal', 'Engineering lead': 'teal', 'Operations lead': 'teal' })],
    ['System design', 'Parts of a software system', () => flow('Phone app -> Gateway\nWebsite -> Gateway\nGateway -> Sign-in service\nGateway -> Orders service\nSign-in service -> [(Users)]\nOrders service -> [(Orders)]\nOrders service --> Email service: events', 'right', { 'Phone app': 'orange', Website: 'orange', Gateway: 'violet', Users: 'green', Orders: 'green' })],
    ['Comparison', 'Options side by side', () => [LB.FIT.table(mk('table', 0, 0, 760, 220, '', { cells: [['', 'Option A', 'Option B', 'Option C'], ['Cost', '', '', ''], ['Time', '', '', ''], ['Risk', '', '', ''], ['Best for', '', '', '']], cols: [1, 1.3, 1.3, 1.3], header: true, align: 'left', stroke: 'teal' }))]],
    ['Gantt plan', 'Tasks over weeks', () => { const out = []; for (let i = 0; i < 8; i++) out.push(txt(214 + i * 90, 0, 'Week ' + (i + 1), 15, { stroke: 'grey' }), ln(200 + i * 90, 28, 0, 290, { stroke: 'grey', strokeWidth: 1, strokeStyle: 'dotted', sketch: 0 })); [['Research', 0, 2], ['Design', 1, 2.5], ['Build', 3, 3], ['Test', 5, 2], ['Launch', 7, 0.9]].forEach(([t, a, n], i) => out.push(txt(0, 48 + i * 54, t, 18), mk('rect', 204 + a * 90, 42 + i * 54, n * 90 - 8, 36, '', { fill: HUE[i], stroke: HUE[i], sketch: 0 }))); return out; }],
    ['Kanban', 'Work in progress', () => ['To do', 'Doing', 'Done'].flatMap((t, i) => [mk('rect', i * 250, 0, 230, 440, '', { stroke: 'grey', fill: 'grey', sketch: 0 }), txt(i * 250 + 18, 14, t, 22, { bold: true })].concat([0, 1].slice(0, i === 1 ? 1 : 2).map((k) => mk('sticky', i * 250 + 40, 64 + k * 180, 150, 150, 'Task', { fill: ['gold', 'blue', 'green'][i], stroke: 'none', sketch: 0 }))))],
    ['SWOT', 'Strengths and risks', () => [['Strengths', 'green'], ['Weaknesses', 'red'], ['Opportunities', 'blue'], ['Threats', 'orange']].flatMap(([t, c], i) => { const x = (i % 2) * 340, y = Math.floor(i / 2) * 230; return [mk('rect', x, y, 320, 210, '', { fill: c, stroke: c }), txt(x + 18, y + 14, t, 22, { stroke: c, bold: true })]; })],
    ['Database tables', 'Tables and how they join', () => { const t = (x, y, name, rows, c) => LB.FIT.table(mk('table', x, y, 220, 40, '', { cells: [[name]].concat(rows.map((r) => [r])), cols: [1], header: true, align: 'left', stroke: c, fontSize: 16 })); const a = t(0, 0, 'Customers', ['id', 'name', 'email'], 'blue'), b = t(380, 0, 'Orders', ['id', 'customer id', 'date'], 'green'), c = t(380, 240, 'Order lines', ['id', 'order id', 'product', 'quantity'], 'orange'); const j = (p, q, k, m) => LB.make('line', { x: p.x, y: p.y, route: 'elbow', startHead: 'one', endHead: 'many', stroke: 'ink', from: { id: p.id, ...k }, to: { id: q.id, ...m } }); return LB.route([j(a, b, { ax: 1, ay: 0.5 }, { ax: 0, ay: 0.5 }), j(b, c, { ax: 0.5, ay: 1 }, { ax: 0.5, ay: 0 }), a, b, c]); }],
  ];
  const picOf = (els, size) => { const b = F.box(els, 8); return F.toCanvas(els, { pad: 8, theme: S.theme, scale: Math.min((size * 2) / b.w, (size * 1.2) / b.h, 2) }); };
  LB.picOf = picOf;
  const place = (els) => { const m = F.insert(els, R.toWorld(R.w / 2, R.h / 2)), b = LB.joinBoxes(m.map((e) => LB.paintBounds(S.get(e.id)))); if (!LB.boxInside(b, R.visible())) R.glide(R.fitBox(b, 110)); };

  // ---- your own pieces ----
  let pieces = [];
  const PKEY = 'loftboard.pieces';
  LB.on('ready', async () => { try { pieces = (LB.db.ok ? await LB.db.get('extras', 'pieces') : JSON.parse(localStorage.getItem(PKEY) || '[]')) || []; } catch (e) { pieces = []; } });
  const keep = () => (LB.db.ok ? LB.db.put('extras', pieces, 'pieces') : Promise.resolve(localStorage.setItem(PKEY, JSON.stringify(pieces)))).catch(() => LB.emit('toast', { text: 'The piece could not be saved.', bad: true }));
  LB.keepPiece = () => {
    const ids = LB.withChildren([...S.sel]), els = S.els.filter((e) => ids.has(e.id)), name = (els.find((e) => e.text && e.type !== 'line') || { text: '' }).text.split('\n')[0].slice(0, 40) || 'Piece ' + (pieces.length + 1);
    pieces.push({ id: LB.uid(), name, items: els, assets: S.assetsFor(els) }); keep();
    LB.emit('toast', { text: 'Saved as a piece', action: { label: 'See pieces', run: () => LB.templatesDialog('mine') } });
  };
  LB.templatesDialog = (tab) => {
    LB.editor.close();
    let d, now = tab || 'ready';
    const body = h('div');
    const card = (name, sub, pic, run) => h('button', { class: 'card', onclick: run }, h('span', { class: 'pic' }, pic), h('span', {}, name), sub && h('small', {}, sub));
    const draw = () => body.replaceChildren(h('div', { style: 'max-width:300px;margin-bottom:16px' }, LB.ui.segments('Show', [['ready', 'Templates'], ['mine', 'My pieces']], now, (v) => { now = v; draw(); })),
      now === 'ready' ? h('div', { class: 'cards' }, LB.TEMPLATES.map(([n, s, f]) => { const els = f(); return card(n, s, picOf(els, 170), () => { d.close(); place(f()); }); }))
        : pieces.length ? h('div', { class: 'cards' }, pieces.map((p) => { S.takeAssets(p.assets); const els = S.cleanAll(p.items); return h('div', {}, card(p.name, '', els.length ? picOf(els, 170) : '', () => { d.close(); place(els); }), h('button', { class: 'btn slim', style: 'margin-top:6px', onclick: () => { const i = pieces.indexOf(p); pieces.splice(i, 1); keep(); draw(); LB.emit('toast', { text: 'Piece removed', action: { label: 'Undo', run: () => { pieces.splice(i, 0, p); keep(); } } }); } }, 'Remove')); }))
          : h('p', { class: 'note' }, 'Nothing saved yet. Select something on the board, right-click it and choose "Save as a piece".'));
    draw();
    d = LB.ui.dialog('Templates and pieces', body, 'wide');
  };
  L.push(['templates', 'Templates and pieces', () => LB.templatesDialog(), { keys: ['shift+p'], icon: 'templates', group: 'Diagram' }],
    ['keep-piece', 'Save as a piece', LB.keepPiece, { icon: 'save', group: 'Diagram', when: () => S.sel.size > 0 }],
    ['icons', 'Icons', LB.iconPicker, { keys: ['shift+i'], icon: 'icons', group: 'Tools' }]);
})();
