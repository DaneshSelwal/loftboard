/* Loftboard connectors: attach line ends to items, route around them, and grow diagrams step by step. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  const SIDES = { n: [0.5, 0, 0, -1], e: [1, 0.5, 1, 0], s: [0.5, 1, 0, 1], w: [0, 0.5, -1, 0] };
  const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
  LB.canBind = (el) => !LB.hasPoints(el) && !el.noBind;

  const boxPoint = (el, ax, ay) => LB.rotAbout([el.x + el.w * ax, el.y + el.h * ay], LB.center(el), el.angle || 0);
  /** Where a ray from the item's centre towards p leaves its outline, plus a small gap. */
  function edge(el, p, gap) {
    const c = LB.center(el), d = LB.dist(c, p) || 1, far = [c[0] + ((p[0] - c[0]) / d) * 1e5, c[1] + ((p[1] - c[1]) / d) * 1e5], o = LB.outline(el);
    let best = null;
    for (let i = 0; i < o.length; i++) {
      const t = LB.segCross(c, far, o[i], o[(i + 1) % o.length]);
      if (t != null && (best == null || t > best)) best = t;
    }
    const q = best == null ? p : LB.lerp(c, far, best), l = LB.dist(c, q) || 1;
    return [q[0] + ((q[0] - c[0]) / l) * gap, q[1] + ((q[1] - c[1]) / l) * gap];
  }
  const sideDir = (el, s) => { const v = LB.rot(SIDES[s][2], SIDES[s][3], el.angle || 0); return Math.abs(v[0]) > Math.abs(v[1]) ? [Math.sign(v[0]), 0] : [0, Math.sign(v[1])]; };
  LB.ports = (el) => Object.keys(SIDES).map((s) => ({ s, ax: SIDES[s][0], ay: SIDES[s][1], p: edge(el, boxPoint(el, SIDES[s][0], SIDES[s][1]), 0) }));
  const portSide = (b) => (b && b.ax != null ? Object.keys(SIDES).find((s) => SIDES[s][0] === b.ax && SIDES[s][1] === b.ay) || null : null);

  /** What a line end at p would attach to: { id } anywhere on an item, or { id, ax, ay } on one of its side points. */
  LB.bindAt = (p, line, ev) => {
    if (ev && (ev.metaKey || ev.ctrlKey)) return null;
    const near = 12 / S.view.z;
    let best = null, area = Infinity;
    for (let i = S.els.length - 1; i >= 0; i--) {
      const el = S.els[i];
      if (!LB.canBind(el) || (line && el.id === line.id)) continue;
      const b = LB.bounds(el);
      if (p[0] < b.x - near || p[1] < b.y - near || p[0] > b.x + b.w + near || p[1] > b.y + b.h + near) continue;
      const o = LB.outline(el);
      if (!LB.inPoly(p, o) && LB.polyDist(p, o, true) > near) continue;
      if (el.w * el.h < area) { best = el; area = el.w * el.h; }
    }
    if (!best) return null;
    let port = null, d = 15 / S.view.z;
    for (const q of LB.ports(best)) { const k = LB.dist(q.p, p); if (k < d) { d = k; port = q; } }
    return port ? { id: best.id, ax: port.ax, ay: port.ay } : { id: best.id };
  };

  // ---- right-angle routes: shortest path with few bends on a small grid around both items ----
  const uniq = (a) => [...new Set(a.map((v) => Math.round(v * 10) / 10))].sort((x, y) => x - y);
  function elbow(s, sd, e, ed, boxes, m, soft) {
    const a = [s[0] + sd[0] * m.s, s[1] + sd[1] * m.s], b = [e[0] + ed[0] * m.e, e[1] + ed[1] * m.e];
    const grow = (r, k) => ({ x: r.x - k, y: r.y - k, w: r.w + 2 * k, h: r.h + 2 * k }), xs = [a[0], b[0], (a[0] + b[0]) / 2], ys = [a[1], b[1], (a[1] + b[1]) / 2];
    for (const r of boxes) { const g = grow(r, m.k); xs.push(g.x, g.x + g.w); ys.push(g.y, g.y + g.h); }
    if (boxes.length === 2) {
      const [p, q] = boxes[0].x < boxes[1].x ? boxes : [boxes[1], boxes[0]], [t, u] = boxes[0].y < boxes[1].y ? boxes : [boxes[1], boxes[0]];
      if (q.x > p.x + p.w) xs.push((p.x + p.w + q.x) / 2);
      if (u.y > t.y + t.h) ys.push((t.y + t.h + u.y) / 2);
    }
    for (const r of soft) { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); }
    const X = uniq(xs), Y = uniq(ys), W = X.length, H = Y.length, solid = boxes.map((r) => grow(r, Math.max(0, m.k - 1)));
    const at = (v, list) => { let k = 0; for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - v) < Math.abs(list[k] - v)) k = i; return k; };
    const clear = (x1, y1, x2, y2) => solid.every((r) => Math.max(x1, x2) <= r.x || Math.min(x1, x2) >= r.x + r.w || Math.max(y1, y2) <= r.y || Math.min(y1, y2) >= r.y + r.h);
    // Other items may be crossed if there is no other way, but it costs a lot.
    const fee = (x1, y1, x2, y2) => { let t = 0; for (const r of soft) if (Math.max(x1, x2) > r.x + 1 && Math.min(x1, x2) < r.x + r.w - 1 && Math.max(y1, y2) > r.y + 1 && Math.min(y1, y2) < r.y + r.h - 1) t += 500; return t; };
    const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], dirOf = (v) => D.findIndex((d) => d[0] === v[0] && d[1] === v[1]);
    const n = W * H * 4, cost = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const id = (i, j, d) => (j * W + i) * 4 + d, si = at(a[0], X), sj = at(a[1], Y), ti = at(b[0], X), tj = at(b[1], Y), outD = dirOf(ed), start = id(si, sj, dirOf(sd));
    cost[start] = 0;
    const heap = [[0, start]];
    const push = (c, v) => { let i = heap.length; heap.push([c, v]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const t = heap[0], l = heap.pop();
      if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } }
      return t[1];
    };
    let goal = -1, goalCost = Infinity;
    while (heap.length) {
      const u = pop();
      if (done[u] || cost[u] >= goalCost) continue;
      done[u] = 1;
      const d = u % 4, c = u >> 2, i = c % W, j = (c / W) | 0;
      if (i === ti && j === tj && d !== outD) { const t = cost[u] + ((d + 2) % 4 === outD ? 0 : 45); if (t < goalCost) { goalCost = t; goal = u; } }
      for (let nd = 0; nd < 4; nd++) {
        if ((nd + 2) % 4 === d) continue;
        const ni = i + D[nd][0], nj = j + D[nd][1];
        if (ni < 0 || nj < 0 || ni >= W || nj >= H || !clear(X[i], Y[j], X[ni], Y[nj])) continue;
        const v = id(ni, nj, nd), t = cost[u] + Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j]) + (nd === d ? 0 : 45) + fee(X[i], Y[j], X[ni], Y[nj]);
        if (t < cost[v]) { cost[v] = t; prev[v] = u; push(t, v); }
      }
    }
    if (goal < 0) return null;
    const mid = [];
    for (let u = goal; u >= 0; u = prev[u]) { const c = u >> 2; mid.push([X[c % W], Y[(c / W) | 0]]); }
    mid.reverse();
    // Snap grid rounding back to the exact line ends.
    const pts = [s, ...mid, e], out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = out[out.length - 1], q = pts[i], r = pts[i + 1];
      if (LB.dist(p, q) < 0.2) continue;
      if ((Math.abs(p[0] - q[0]) < 0.2 && Math.abs(q[0] - r[0]) < 0.2) || (Math.abs(p[1] - q[1]) < 0.2 && Math.abs(q[1] - r[1]) < 0.2)) continue;
      out.push(q);
    }
    out.push(e);
    if (out.length > 2) {
      out[1] = sd[0] ? [out[1][0], s[1]] : [s[0], out[1][1]];
      const z = out.length - 2; out[z] = ed[0] ? [out[z][0], e[1]] : [e[0], out[z][1]];
    }
    return { pts: out, cost: goalCost };
  }
  const axisDir = (a, b) => (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? [Math.sign(b[0] - a[0]) || 1, 0] : [0, Math.sign(b[1] - a[1]) || 1]);
  /** Sides of a that look towards point p, best first. */
  function facing(a, p, other) {
    const c = LB.center(a), dx = p[0] - c[0], dy = p[1] - c[1], h = dx > 0 ? 'e' : 'w', v = dy > 0 ? 's' : 'n';
    const b = LB.bounds(a), o = other ? LB.bounds(other) : { x: p[0], y: p[1], w: 0, h: 0 };
    const gx = Math.max(o.x - b.x - b.w, b.x - o.x - o.w), gy = Math.max(o.y - b.y - b.h, b.y - o.y - o.h);
    return gx >= gy ? [h, v] : [v, h];
  }

  function reroute(line, A, B, all) {
    const abs = LB.absPoints(line), first = abs[0], last = abs[abs.length - 1], gapA = line.startHead === 'many' ? 0 : 4, gapB = line.endHead === 'many' ? 0 : 4;
    const mids = line.route === 'elbow' ? [] : abs.slice(1, -1);
    const refA = A ? (line.from.ax != null ? boxPoint(A, line.from.ax, line.from.ay) : LB.center(A)) : first;
    const refB = B ? (line.to.ax != null ? boxPoint(B, line.to.ax, line.to.ay) : LB.center(B)) : last;
    const sidePt = (el, s, gap) => { const p = edge(el, boxPoint(el, SIDES[s][0], SIDES[s][1]), 0), d = sideDir(el, s); return { p: [p[0] + d[0] * gap, p[1] + d[1] * gap], d }; };
    const finish = (pts, ctrl) => {
      const out = LB.withPoints(line, pts);
      if (ctrl) out.ctrl = ctrl.map((c) => [c[0] - out.x, c[1] - out.y]); else delete out.ctrl;
      return out;
    };
    if (line.route === 'elbow') {
      const sa = A ? (portSide(line.from) ? [portSide(line.from)] : facing(A, refB, B)) : [null], sb = B ? (portSide(line.to) ? [portSide(line.to)] : facing(B, refA, A)) : [null];
      let best = null;
      const boxes = [A, B].filter(Boolean).map(LB.bounds);
      let area = LB.joinBoxes(boxes.concat([LB.boxOf([refA, refB])]));
      area = { x: area.x - 40, y: area.y - 40, w: area.w + 80, h: area.h + 80 };
      const soft = [];
      for (const e of all) {
        if (LB.hasPoints(e) || e === A || e === B || e.noBind || soft.length > 14) continue;
        const b = LB.bounds(e), g = { x: b.x - 12, y: b.y - 12, w: b.w + 24, h: b.h + 24 };
        if (LB.boxesTouch(b, area) && !boxes.some((o) => LB.boxInside(o, b) || LB.boxInside(b, o))) soft.push(g);
      }
      for (const k of [20, 8, 1]) {
        for (const s of sa) for (const t of sb) {
          const p = s ? sidePt(A, s, gapA) : { p: first, d: axisDir(first, refB) }, q = t ? sidePt(B, t, gapB) : { p: last, d: axisDir(last, refA) };
          // Leave each item far enough to clear its whole box, even where its outline is rounded or slanted.
          const stub = (el, o) => { const b = LB.bounds(el), out = o.d[0] ? (o.d[0] > 0 ? b.x + b.w : b.x) : o.d[1] > 0 ? b.y + b.h : b.y; return Math.max(0, (out - (o.d[0] ? o.p[0] : o.p[1])) * (o.d[0] || o.d[1]) + k); };
          const r = elbow(p.p, p.d, q.p, q.d, boxes, { s: s ? stub(A, p) : 0, e: t ? stub(B, q) : 0, k }, soft);
          if (r && (!best || r.cost < best.cost - 1)) best = r;
        }
        if (best) return finish(best.pts);
      }
    }
    if (line.route === 'curve' && !mids.length && (A || B)) {
      const s = A ? sidePt(A, portSide(line.from) || facing(A, refB, B)[0], gapA) : { p: first, d: axisDir(first, refB) }, t = B ? sidePt(B, portSide(line.to) || facing(B, refA, A)[0], gapB) : { p: last, d: axisDir(last, refA) };
      const k = LB.clamp(LB.dist(s.p, t.p) * 0.42, 24, 170);
      return finish([s.p, t.p], [[s.p[0] + s.d[0] * k, s.p[1] + s.d[1] * k], [t.p[0] + t.d[0] * k, t.p[1] + t.d[1] * k]]);
    }
    const aimA = mids[0] || refB, aimB = mids[mids.length - 1] || refA;
    const end = (el, b, ref, aim, gap, free) => (!el ? free : b.ax != null ? edge(el, ref, gap) : LB.inPoly(aim, LB.outline(el)) ? edge(el, aim, gap) : edge(el, aim, gap));
    return finish([end(A, line.from, refA, aimA, gapA, first), ...mids, end(B, line.to, refB, aimB, gapB, last)]);
  }

  // Keep every attached line in step with its items. Runs on each change, touching only what moved.
  const seen = new WeakMap();
  S.hooks.push((els) => {
    let map = null, out = null;
    for (let i = 0; i < els.length; i++) {
      const l = els[i];
      if (l.type !== 'line' || !(l.from || l.to || l.route === 'elbow')) continue;
      map = map || new Map(els.map((e) => [e.id, e]));
      const A = l.from ? map.get(l.from.id) : null, B = l.to ? map.get(l.to.id) : null, was = seen.get(l);
      if (was && was[0] === A && was[1] === B) continue;
      let n = l;
      if ((l.from && !A) || (l.to && !B)) { n = { ...l }; if (!A) delete n.from; if (!B) delete n.to; }
      if (A || B || n.route === 'elbow') n = reroute(n, A, B, els);
      seen.set(n, [A, B]);
      out = out || els.slice(); out[i] = n;
    }
    return out || els;
  });

  /** After items were moved, let right-angle lines find a better way around them. */
  LB.onDragEnd = () => { if (S.els.some((e) => e.route === 'elbow')) S.set(S.els.map((e) => (e.type === 'line' && e.route === 'elbow' && (e.from || e.to) ? { ...e } : e))); };

  /** A set of ids plus everything that belongs with them: connectors whose both ends are inside. */
  LB.withChildren = (ids) => {
    const set = new Set(ids);
    if (LB.childrenOf) LB.childrenOf(set);
    for (const e of S.els) if (e.type === 'line' && e.from && e.to && set.has(e.from.id) && set.has(e.to.id)) set.add(e.id);
    return set;
  };

  // ---- grow: add the next step from a side of a shape ----
  LB.canGrow = (el) => LB.isShape(el) && !el.locked && !el.mind && !LB.SHAPES[el.type].noGrow;
  LB.link = (from, to, more) => LB.make('line', { startHead: 'none', endHead: S.style.endHead === 'none' ? 'arrow' : S.style.endHead, route: 'straight', from, to, ...more });
  LB.grow = (id, side) => {
    const el = S.get(id);
    if (!el) return;
    const [ax, ay, dx, dy] = SIDES[side], b = LB.bounds(el), gx = 90, gy = 70;
    let x = el.x + dx * (b.w + gx), y = el.y + dy * (b.h + gy);
    // Step sideways until the spot is free.
    const taken = (bx) => S.els.some((e) => e.type !== 'line' && e.id !== id && !(e.noBind) && LB.boxesTouch(LB.bounds(e), bx));
    for (let i = 0; i < 40 && taken({ x: x - 8, y: y - 8, w: el.w + 16, h: el.h + 16 }); i++) { if (dx) y += el.h + 40; else x += el.w + 40; }
    const next = { ...el, id: LB.uid(), seed: LB.newSeed(), x, y, angle: 0, text: '' };
    delete next.group; delete next.link;
    const straight = Math.abs(dx ? y - el.y : x - el.x) < 1;
    const o = SIDES[OPP[side]], line = LB.link({ id, ax, ay }, { id: next.id, ax: o[0], ay: o[1] }, { route: straight ? 'straight' : 'elbow', stroke: el.type === 'sticky' ? 'ink' : S.style.stroke });
    line.x = b.x; line.y = b.y;
    S.set(S.els.concat([line, next]), [next.id]);
    S.commit();
    const nb = LB.bounds(next), v = R.visible();
    if (!LB.boxInside(nb, v)) { const c = [nb.x + nb.w / 2, nb.y + nb.h / 2]; R.glide({ ...S.view, x: R.w / 2 - c[0] * S.view.z, y: R.h / 2 - c[1] * S.view.z }); }
    if (LB.canEdit(next)) LB.editor.open(next.id, false);
    return next.id;
  };
  /** An arrow pulled from a shape and dropped on empty board makes the next shape there. */
  LB.dropNew = (lineId, p) => {
    const l = S.get(lineId), src = l && l.from && S.get(l.from.id);
    if (!src || !LB.isShape(src)) return;
    const [dx, dy] = axisDir(LB.center(src), p), side = dx > 0 ? 'w' : dx < 0 ? 'e' : dy > 0 ? 'n' : 's', o = SIDES[side];
    const next = { ...src, id: LB.uid(), seed: LB.newSeed(), angle: 0, text: '', x: p[0] - src.w * o[0], y: p[1] - src.h * o[1] };
    delete next.group; delete next.link;
    S.set(S.els.map((e) => (e.id === lineId ? { ...e, to: { id: next.id, ax: o[0], ay: o[1] } } : e)).concat([next]), [next.id]);
  };
  for (const [k, s, n] of [['arrowright', 'e', 'right'], ['arrowdown', 's', 'below'], ['arrowleft', 'w', 'left'], ['arrowup', 'n', 'above']]) {
    LB.lateCommands = LB.lateCommands || [];
    LB.lateCommands.push(['grow-' + s, 'Add next step ' + n, () => LB.grow([...S.sel][0], s), { keys: ['mod+' + k], group: 'Diagram', when: () => S.sel.size === 1 && LB.canGrow(S.selected()[0]) }]);
  }

  // ---- overlay: side points while attaching, plus buttons for adding steps ----
  R.growSpots = () => {
    if (S.tool !== 'select' || S.sel.size !== 1 || LB.isEditing() || LB.input.busy() || R.presenting) return [];
    const el = S.selected()[0];
    if (!el || !LB.canGrow(el) || Math.min(el.w, el.h) * S.view.z < 30) return [];
    const c = LB.center(el), off = 26 / S.view.z;
    return Object.keys(SIDES).map((s) => {
      const [ax, ay, dx, dy] = SIDES[s], p = LB.rotAbout([el.x + el.w * ax + dx * off, el.y + el.h * ay + dy * off], c, el.angle || 0), q = R.toScreen(p);
      return { side: s, x: q[0], y: q[1], a: Math.atan2(dy, dx) + (el.angle || 0) };
    });
  };
  R.overlays.push((ctx) => {
    const mark = S.theme === 'dark' ? '#4FC3D9' : '#0A6E8A';
    if (R.dropOn && S.get(R.dropOn)) {
      ctx.fillStyle = '#F0B93A'; ctx.strokeStyle = mark; ctx.lineWidth = 1.25;
      for (const q of LB.ports(S.get(R.dropOn))) { const p = R.toScreen(q.p); ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 7); ctx.fill(); ctx.stroke(); }
    }
    for (const g of R.growSpots()) {
      const hot = R.hotGrow === g.side;
      ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.a);
      ctx.globalAlpha = hot ? 1 : 0.55; ctx.fillStyle = hot ? mark : 'transparent'; ctx.strokeStyle = mark; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = hot ? (S.theme === 'dark' ? '#172423' : '#fff') : mark; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.moveTo(0.5, -3); ctx.lineTo(3.5, 0); ctx.lineTo(0.5, 3); ctx.stroke();
      ctx.restore();
    }
  });
})();
