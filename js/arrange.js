/* Loftboard arranging: alignment guides, snap to grid, align, distribute, groups and locking. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  S.snapGrid = false;
  const STEP = 20, grid = (v) => Math.round(v / STEP) * STEP;
  const solids = (els, skip) => { const v = R.visible(); return els.filter((e) => e.type !== 'line' && e.type !== 'draw' && !skip.has(e.id) && LB.boxesTouch(LB.bounds(e), v)).slice(-400).map(LB.bounds); };
  const edges = (b, k) => (k === 'x' ? [b.x, b.x + b.w / 2, b.x + b.w] : [b.y, b.y + b.h / 2, b.y + b.h]);

  /** Prepare snapping for a drag. Returns (dx, dy, event) -> corrected [dx, dy], and draws guides. */
  LB.snapper = (items, all, ids) => {
    const own = items.filter((e) => e.type !== 'line' || items.length === 1);
    const box = LB.joinBoxes((own.length ? own : items).map(LB.bounds)), rest = solids(all, ids);
    return (dx, dy, ev) => {
      R.guides = [];
      if (ev.metaKey || ev.ctrlKey) return [dx, dy];
      const tol = 6 / S.view.z, b = { ...box, x: box.x + dx, y: box.y + dy }, fix = { x: null, y: null };
      for (const k of ['x', 'y']) {
        let best = tol;
        const mine = edges(b, k);
        for (const r of rest) for (const v of edges(r, k)) for (const m of mine) if (Math.abs(v - m) < best) { best = Math.abs(v - m); fix[k] = v - m; }
        // Equal gaps between neighbours in a row or column.
        const s = k === 'x' ? 'w' : 'h', o = k === 'x' ? 'y' : 'x', t = k === 'x' ? 'h' : 'w';
        const row = rest.filter((r) => r[o] < b[o] + b[t] && b[o] < r[o] + r[t]).sort((p, q) => p[k] - q[k]);
        for (let i = 0; i + 1 < row.length; i++) {
          const p = row[i], q = row[i + 1], gap = q[k] - p[k] - p[s];
          if (gap < 2) continue;
          for (const want of [q[k] + q[s] + gap, p[k] - gap - b[s], gap > b[s] ? p[k] + p[s] + (gap - b[s]) / 2 : null]) if (want != null && Math.abs(want - b[k]) < best) { best = Math.abs(want - b[k]); fix[k] = want - b[k]; }
        }
        if (fix[k] == null && S.snapGrid) fix[k] = grid(b[k]) - b[k];
      }
      dx += fix.x || 0; dy += fix.y || 0;
      const n = { ...box, x: box.x + dx, y: box.y + dy };
      if (fix.x != null || fix.y != null) {
        for (const k of ['x', 'y']) {
          if (fix[k] == null) continue;
          for (const v of edges(n, k)) {
            const hits = rest.filter((r) => edges(r, k).some((e) => Math.abs(e - v) < 0.01));
            if (!hits.length) continue;
            const j = LB.joinBoxes(hits.concat([n]));
            R.guides.push(k === 'x' ? [[v, j.y], [v, j.y + j.h]] : [[j.x, v], [j.x + j.w, v]]);
          }
        }
      }
      return [dx, dy];
    };
  };
  LB.snapSize = (el, h, w, t, ev) => {
    R.guides = [];
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return [w, t];
    const tol = 6 / S.view.z, rest = solids(S.els, new Set([el.id]));
    const side = (k, hk, size, pos, len) => {
      if (!hk) return size;
      const at = hk > 0 ? pos + size : pos + len - size;
      let best = tol, to = null;
      for (const r of rest) for (const v of edges(r, k)) if (Math.abs(v - at) < best) { best = Math.abs(v - at); to = v; }
      if (to != null) R.guides.push(k === 'x' ? [[to, el.y - 20], [to, el.y + el.h + 20]] : [[el.x - 20, to], [el.x + el.w + 20, to]]);
      else if (S.snapGrid) to = grid(at);
      return to == null ? size : Math.max(10, hk > 0 ? to - pos : pos + len - to);
    };
    return [side('x', h.hx, w, el.x, el.w), side('y', h.hy, t, el.y, el.h)];
  };
  LB.snapPoint = (p, ev) => (S.snapGrid && !(ev.metaKey || ev.ctrlKey) ? [grid(p[0]), grid(p[1])] : p);

  // ---- align and distribute. A group moves as one piece. ----
  const units = () => {
    const by = new Map();
    for (const e of S.selected()) { if (e.type === 'line' && (e.from || e.to)) continue; const k = e.group || e.id; if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
    return [...by.values()].map((els) => ({ ids: new Set(LB.withChildren(els.map((e) => e.id))), b: LB.joinBoxes(els.map(LB.bounds)) }));
  };
  LB.units = units;
  const shift = (list) => {
    S.set(S.els.map((e) => { const m = list.find((u) => u.ids.has(e.id)); return m && !e.locked ? LB.moved(e, m.dx || 0, m.dy || 0) : e; }));
    S.commit();
  };
  const align = (f) => () => { const u = units(), all = LB.joinBoxes(u.map((x) => x.b)); shift(u.map((x) => ({ ids: x.ids, ...f(x.b, all) }))); };
  const spread = (k, s) => () => {
    const u = units().sort((a, b) => a.b[k] - b.b[k]), first = u[0].b, last = u[u.length - 1].b;
    const gap = (last[k] + last[s] - first[k] - u.reduce((t, x) => t + x.b[s], 0)) / (u.length - 1);
    let at = first[k];
    shift(u.map((x) => { const d = at - x.b[k]; at += x.b[s] + gap; return { ids: x.ids, [k === 'x' ? 'dx' : 'dy']: d }; }));
  };
  const L = (LB.lateCommands = LB.lateCommands || []), many = (n) => () => S.sel.size >= n && units().length >= n;
  L.push(['align-left', 'Align left edges', align((b, a) => ({ dx: a.x - b.x })), { keys: ['alt+a'], icon: 'aleft', group: 'Arrange', when: many(2) }],
    ['align-center', 'Align centres', align((b, a) => ({ dx: a.x + a.w / 2 - b.x - b.w / 2 })), { keys: ['alt+h'], icon: 'acenter', group: 'Arrange', when: many(2) }],
    ['align-right', 'Align right edges', align((b, a) => ({ dx: a.x + a.w - b.x - b.w })), { keys: ['alt+d'], icon: 'aright', group: 'Arrange', when: many(2) }],
    ['align-top', 'Align top edges', align((b, a) => ({ dy: a.y - b.y })), { keys: ['alt+w'], icon: 'atop', group: 'Arrange', when: many(2) }],
    ['align-middle', 'Align middles', align((b, a) => ({ dy: a.y + a.h / 2 - b.y - b.h / 2 })), { keys: ['alt+v'], icon: 'amiddle', group: 'Arrange', when: many(2) }],
    ['align-bottom', 'Align bottom edges', align((b, a) => ({ dy: a.y + a.h - b.y - b.h })), { keys: ['alt+s'], icon: 'abottom', group: 'Arrange', when: many(2) }],
    ['spread-h', 'Space out evenly across', spread('x', 'w'), { icon: 'spreadh', group: 'Arrange', when: many(3) }],
    ['spread-v', 'Space out evenly down', spread('y', 'h'), { icon: 'spreadv', group: 'Arrange', when: many(3) }],
    ['group', 'Group', () => {
      const ids = LB.withChildren([...S.sel]), g = LB.uid();
      S.set(S.els.map((e) => (ids.has(e.id) ? { ...e, group: g } : e)), [...ids]); S.commit();
    }, { keys: ['mod+g'], icon: 'group', group: 'Arrange', when: () => S.sel.size > 1 }],
    ['ungroup', 'Ungroup', () => { S.patch([...S.sel], (e) => { const o = { ...e }; delete o.group; return o; }); S.commit(); }, { keys: ['mod+shift+g'], icon: 'ungroup', group: 'Arrange', when: () => S.selected().some((e) => e.group) }],
    ['lock', 'Lock', () => { S.patch([...S.sel], { locked: true }); S.select([]); S.commit(); LB.emit('toast', { text: 'Locked. Right-click it to unlock.' }); }, { keys: ['mod+shift+l'], icon: 'lock', group: 'Arrange', when: () => S.selected().some((e) => !e.locked) }],
    ['unlock', 'Unlock', () => { S.patch([...S.sel], (e) => { const o = { ...e }; delete o.locked; return o; }); S.commit(); }, { icon: 'unlock', group: 'Arrange', when: () => S.selected().some((e) => e.locked) }],
    ['snap-grid', 'Snap to grid', () => { S.snapGrid = !S.snapGrid; S.savePrefs(); LB.emit('toast', { text: S.snapGrid ? 'Snap to grid is on' : 'Snap to grid is off' }); }, { keys: ['shift+s'], icon: 'grid', group: 'View' }]);
})();
