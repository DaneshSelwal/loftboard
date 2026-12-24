/* Loftboard without a mouse: move between items, draw, join and resize by keyboard, with spoken descriptions. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, L = LB.lateCommands;
  const live = document.getElementById('spoken');
  const NAMES = { line: 'Arrow or line', draw: 'Pen stroke', text: 'Text', image: 'Picture', table: 'Table', code: 'Code block', frame: 'Frame' };
  LB.describe = (e) => {
    const name = NAMES[e.type] || (LB.SHAPES[e.type] ? LB.SHAPES[e.type].name : 'Item'), text = e.type === 'table' ? e.cells[0].filter(Boolean).join(', ') : e.text, end = (b) => { const o = b && S.get(b.id); return o ? o.text || LB.describe(o) : null; };
    const a = end(e.from), z = end(e.to);
    return name + (text ? ': ' + text.slice(0, 120) : '') + (a || z ? `, from ${a || 'nothing'} to ${z || 'nothing'}` : '') + (e.locked ? ', locked' : '');
  };
  const speak = (t) => { live.textContent = t; };
  LB.speak = speak;
  /** Reading order: top to bottom in rough rows, then left to right. */
  const order = () => S.els.filter((e) => !e.locked).sort((a, b) => { const p = LB.bounds(a), q = LB.bounds(b), d = Math.round(p.y / 60) - Math.round(q.y / 60); return d || p.x - q.x; });
  const step = (d) => () => {
    const list = order(); if (!list.length) return speak('The board is empty');
    const at = list.findIndex((e) => S.sel.has(e.id)), i = at < 0 ? (d > 0 ? 0 : list.length - 1) : (at + d + list.length) % list.length, e = list[i];
    S.setTool('select'); S.select([e.id]); speak(LB.describe(e) + `. ${i + 1} of ${list.length}`);
    const b = LB.bounds(e);
    if (!LB.boxInside(b, R.visible())) R.glide({ ...S.view, x: R.w / 2 - (b.x + b.w / 2) * S.view.z, y: R.h / 2 - (b.y + b.h / 2) * S.view.z });
  };
  const size = (dx, dy) => () => { S.patch(S.selected().filter((e) => !LB.hasPoints(e) && !e.locked).map((e) => e.id), (e) => (e.keepRatio ? LB.scaled(e, [e.x, e.y], 1 + (dx || dy) / 100, 1 + (dx || dy) / 100) : LB.fitText(LB.resized(e, Math.max(10, e.w + dx), Math.max(10, e.h + dy), 1, 1)))); S.commit(); };
  const box = () => S.sel.size > 0;
  LB.join = () => {
    const two = S.selected().filter(LB.canBind); if (two.length !== 2) return;
    // Selection order decides the direction of the arrow.
    const ids = [...S.sel].filter((id) => two.some((e) => e.id === id)), a = S.get(ids[0]), l = LB.link({ id: ids[0] }, { id: ids[1] }, { x: a.x, y: a.y, route: S.style.route });
    S.set(S.els.concat([l])); S.commit(); speak('Joined ' + (a.text || 'item') + ' to ' + (S.get(ids[1]).text || 'item'));
  };
  LB.keyFirst.push((e) => {
    // Enter with a drawing tool puts a normal-sized shape in the middle of the view.
    if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || R.presenting || LB.input.busy() || !LB.SHAPES[S.tool]) return false;
    if (document.activeElement && document.activeElement.closest('button')) document.activeElement.blur();
    const t = S.tool, c = R.toWorld(R.w / 2, R.h / 2), [w, h] = LB.SHAPES[t].size, el = LB.make(t, LB.NEW[t] ? LB.NEW[t]() : {});
    let x = c[0] - w / 2, y = c[1] - h / 2;
    for (let i = 0; i < 30 && S.els.some((o) => o.type !== 'line' && o.type !== 'frame' && LB.boxesTouch(LB.bounds(o), { x, y, w, h })); i++) { x += w + 40; if (i % 4 === 3) { x = c[0] - w / 2; y += h + 40; } }
    S.set(S.els.concat([{ ...el, x, y, w, h }]), [el.id]); S.commit(); S.setTool('select'); speak(LB.SHAPES[t].name + ' added');
    if (LB.canEdit(S.get(el.id))) LB.editor.open(el.id);
    return true;
  });
  L.push(['next-item', 'Select the next item', step(1), { keys: ['.'], group: 'Edit' }], ['prev-item', 'Select the item before', step(-1), { keys: [','], group: 'Edit' }],
    ['also-next', 'Also select the next item', () => { const keep = [...S.sel]; step(1)(); const n = [...S.sel]; S.select(keep.filter((i) => !n.includes(i)).concat(n)); }, { keys: ['shift+>', 'shift+.'], group: 'Edit', when: box }],
    ['join', 'Join two shapes with an arrow', LB.join, { keys: ['j'], icon: 'arrow', group: 'Diagram', when: () => S.selected().filter(LB.canBind).length === 2 }],
    ['wider', 'Make wider', size(10, 0), { keys: ['alt+arrowright'], group: 'Arrange', when: box }], ['narrower', 'Make narrower', size(-10, 0), { keys: ['alt+arrowleft'], group: 'Arrange', when: box }],
    ['taller', 'Make taller', size(0, 10), { keys: ['alt+arrowdown'], group: 'Arrange', when: box }], ['shorter', 'Make shorter', size(0, -10), { keys: ['alt+arrowup'], group: 'Arrange', when: box }],
    ['ui-size', 'Bigger buttons and text', () => { S.uiScale = S.uiScale === 1 ? 1.15 : S.uiScale === 1.15 ? 1.3 : 1; look(); S.savePrefs(); LB.emit('toast', { text: 'App text size: ' + Math.round(S.uiScale * 100) + '%' }); }, { icon: 'text', group: 'View' }]);
  const look = () => document.documentElement.style.setProperty('--ui-zoom', S.uiScale || 1);
  LB.on('ready', look);
})();
