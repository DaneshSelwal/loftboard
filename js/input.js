/* Loftboard input: mouse, touch and pen, every drawing tool, and the text editor. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  const I = (LB.input = { last: null, space: false });
  LB.HANDLE_DRAG = {}; // drags for special handles
  const pointers = new Map();
  let action = null, pinch = null, lastTap = { t: 0, p: [0, 0] };

  const TOL = () => 7 / S.view.z;
  const pt = (e) => R.toWorld(e.clientX, e.clientY);

  /** Topmost item at a point. A clear hit wins; otherwise the smallest empty shape around the point. */
  LB.pick = (p, opt) => {
    opt = opt || {};
    let weak = null, area = Infinity;
    for (let i = S.els.length - 1; i >= 0; i--) {
      const el = S.els[i];
      if (el.locked && !opt.locked) continue;
      if (opt.filter && !opt.filter(el)) continue;
      const h = LB.hit(el, p, TOL());
      if (h === 2) {
        if (weak && LB.boxInside(LB.bounds(weak), LB.bounds(el))) return { el: weak, strong: false };
        return { el, strong: true };
      }
      if (h === 1 && el.w * el.h < area) { weak = el; area = el.w * el.h; }
    }
    return weak ? { el: weak, strong: false } : null;
  };
  /** Grow a list of ids to whole groups. */
  LB.expand = (ids) => {
    const set = new Set(ids), groups = new Set();
    for (const id of set) { const e = S.get(id); if (e && e.group) groups.add(e.group); }
    if (groups.size) for (const e of S.els) if (groups.has(e.group)) set.add(e.id);
    return [...set];
  };

  /** A new item in the current style. */
  LB.make = (type, more) => {
    const s = S.style, el = {
      id: LB.uid(), type, x: 0, y: 0, seed: LB.newSeed(), stroke: s.stroke, fill: s.fill, fillStyle: s.fillStyle, strokeWidth: s.strokeWidth,
      strokeStyle: s.strokeStyle, sketch: s.sketch, corner: s.corner, opacity: s.opacity, font: s.font, fontSize: s.fontSize, align: s.align, vAlign: s.vAlign, text: '',
    };
    if (LB.SHAPES[type]) { el.w = 1; el.h = 1; el.angle = 0; }
    if (type === 'line') Object.assign(el, { points: [[0, 0], [0, 0]], startHead: 'none', endHead: 'none', route: s.route });
    if (type === 'draw') { el.points = []; el.strokeStyle = 'solid'; }
    if (type === 'text') Object.assign(el, { w: 8, h: s.fontSize * LB.LINE, angle: 0, align: 'left', fill: 'none' });
    return Object.assign(el, more);
  };
  const doneTool = () => { if (!S.lock) S.setTool('select'); };

  // ---- actions: each has move, up and cancel ----
  function pan(e) {
    let x = e.clientX, y = e.clientY;
    R.stopAnim();
    document.body.classList.add('panning');
    const stop = () => document.body.classList.remove('panning');
    return {
      move(ev) { R.setView({ ...S.view, x: S.view.x + ev.clientX - x, y: S.view.y + ev.clientY - y }); x = ev.clientX; y = ev.clientY; },
      up: stop, cancel: stop,
    };
  }
  function marquee(e, weak) {
    const a = pt(e), keep = e.shiftKey ? [...S.sel] : [];
    let moved = false;
    return {
      move(ev) {
        const b = pt(ev);
        if (!moved && LB.dist(a, b) * S.view.z < 4) return;
        moved = true;
        const box = LB.boxOf([a, b]);
        R.marquee = box;
        S.select(LB.expand(keep.concat(S.els.filter((el) => !el.locked && LB.boxInside(LB.bounds(el), box)).map((el) => el.id))));
      },
      up() {
        R.marquee = null;
        if (!moved) {
          if (weak) toggle(weak.id, e.shiftKey);
          else if (!e.shiftKey) S.select([]);
        }
        R.redrawTop();
      },
      cancel() { R.marquee = null; R.redrawTop(); },
    };
  }
  function toggle(id, add) {
    const ids = LB.expand([id]);
    if (!add) return S.select(ids);
    const s = new Set(S.sel), had = s.has(id);
    ids.forEach((i) => (had ? s.delete(i) : s.add(i)));
    S.select(s);
  }
  function move(e, hit) {
    const a = pt(e), wasSel = S.sel.has(hit.id);
    if (e.shiftKey) { toggle(hit.id, true); if (!S.sel.has(hit.id)) return null; }
    else if (!wasSel) toggle(hit.id, false);
    const start = S.els, startSel = [...S.sel];
    let orig = start, ids = LB.withChildren ? LB.withChildren(startSel) : new Set(startSel), moved = false, snap = null;
    return {
      move(ev) {
        const b = pt(ev);
        if (!moved) {
          if (LB.dist(a, b) * S.view.z < 4) return;
          moved = true;
          document.body.classList.add('moving');
          if (ev.altKey) {
            const copies = S.cloneEls(start.filter((x) => ids.has(x.id)), 0, 0);
            orig = start.concat(copies);
            const n = startSel.length === ids.size ? copies.map((c) => c.id) : copies.filter((c, i) => startSel.includes(start.filter((x) => ids.has(x.id))[i].id)).map((c) => c.id);
            ids = new Set(copies.map((c) => c.id));
            S.set(orig, n);
          }
          if (LB.snapper) snap = LB.snapper(orig.filter((x) => ids.has(x.id)), orig, ids);
        }
        let dx = b[0] - a[0], dy = b[1] - a[1];
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (snap) [dx, dy] = snap(dx, dy, ev);
        S.set(orig.map((x) => (ids.has(x.id) ? LB.moved(x, dx, dy) : x)));
        if (LB.onDragMove) LB.onDragMove(ids, b);
      },
      up(ev) {
        document.body.classList.remove('moving');
        R.guides = []; R.redrawTop();
        if (moved) { if (LB.onDragEnd) LB.onDragEnd(ids, pt(ev)); S.commit(); }
        else if (wasSel && !e.shiftKey && S.sel.size > LB.expand([hit.id]).length) toggle(hit.id, false);
      },
      cancel() { document.body.classList.remove('moving'); R.guides = []; S.set(start, startSel); },
    };
  }
  function resize(e, h) {
    const start = S.els, f = R.frameBox(), a = pt(e), els = S.selected();
    return {
      move(ev) {
        const b = pt(ev), d = LB.rot(b[0] - a[0], b[1] - a[1], -f.angle), k = ev.altKey ? 2 : 1;
        if (f.el && !LB.hasPoints(f.el)) {
          const el = f.el;
          let w = Math.max(el.type === 'text' ? 12 : 10, el.w + h.hx * d[0] * k), t = Math.max(10, el.h + h.hy * d[1] * k), out;
          const hx = ev.altKey ? 0 : h.hx, hy = ev.altKey ? 0 : h.hy;
          if (!ev.altKey && !el.angle && LB.snapSize) [w, t] = LB.snapSize(el, h, w, t, ev);
          if (el.type === 'text') {
            if (h.hy) {
              const s = Math.max(6 / el.fontSize, Math.max(w / el.w, t / el.h)), size = Math.round(el.fontSize * s * 10) / 10;
              out = LB.resized({ ...el, fontSize: size }, el.w * s, el.h * s, hx, hy);
              if (el.autoW !== false) { const lt = LB.layoutText(el.text, el.font, size, 0, el.bold); out = LB.resized({ ...el, fontSize: size }, Math.ceil(lt.w) + 2, lt.h, hx, hy); }
            } else {
              const lt = LB.layoutText(el.text, el.font, el.fontSize, w, el.bold);
              out = { ...LB.resized(el, w, lt.h, hx, 1), autoW: false };
            }
          } else {
            if (ev.shiftKey !== !!el.keepRatio && h.hx && h.hy) { const s = Math.max(w / el.w, t / el.h); w = el.w * s; t = el.h * s; }
            out = LB.resized(el, w, t, hx, hy);
            if (LB.onResize) out = LB.onResize(el, out, hx, hy);
          }
          S.patch([el.id], () => out);
          return;
        }
        const w = Math.max(f.w, 1), t = Math.max(f.h, 1);
        let sx = h.hx ? Math.max(0.02, (w + h.hx * d[0] * k) / w) : 1, sy = h.hy ? Math.max(0.02, (t + h.hy * d[1] * k) / t) : 1;
        if (!f.el || ev.shiftKey) { const s = h.hx && h.hy ? Math.max(sx, sy) : 1; if (h.hx && h.hy) sx = sy = s; }
        const o = ev.altKey ? [f.x + f.w / 2, f.y + f.h / 2] : [h.hx > 0 ? f.x : f.x + f.w, h.hy > 0 ? f.y : f.y + f.h];
        const ids = new Set(els.map((x) => x.id));
        S.set(start.map((x) => (ids.has(x.id) ? LB.scaled(x, o, sx, sy) : x)));
      },
      up() {
        R.guides = [];
        S.patch([...S.sel], (el) => LB.fitText(el));
        S.commit();
      },
      cancel() { R.guides = []; S.set(start); },
    };
  }
  function rotate(e) {
    const start = S.els, f = R.frameBox(), c = [f.x + f.w / 2, f.y + f.h / 2], a = pt(e), ids = new Set(S.sel);
    const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
    return {
      move(ev) {
        const b = pt(ev);
        let d = Math.atan2(b[1] - c[1], b[0] - c[0]) - a0;
        const now = f.angle + d, step = Math.PI / 12, near = Math.round(now / (Math.PI / 2)) * (Math.PI / 2);
        if (ev.shiftKey) d = Math.round(now / step) * step - f.angle;
        else if (Math.abs(now - near) < 0.05) d = near - f.angle;
        S.set(start.map((x) => (ids.has(x.id) && !x.noRotate ? LB.rotated(x, c, d) : x)));
      },
      up() { S.commit(); }, cancel() { S.set(start); },
    };
  }
  const snapAngle = (from, p) => {
    const step = Math.PI / 12, a = Math.round(Math.atan2(p[1] - from[1], p[0] - from[0]) / step) * step, d = LB.dist(from, p);
    return [from[0] + Math.cos(a) * d, from[1] + Math.sin(a) * d];
  };
  function dragPoint(e, h) {
    const start = S.els, el = S.selected()[0];
    let pts = LB.absPoints(el), i = h.i;
    if (h.id === 'mid') pts.splice(i, 0, pt(e));
    let moved = false;
    return {
      move(ev) {
        moved = true;
        let p = pt(ev);
        const next = pts.slice(), end = i === 0 ? 'from' : i === pts.length - 1 ? 'to' : null;
        if (ev.shiftKey) p = snapAngle(pts[i ? i - 1 : 1], p);
        let bind;
        if (end && LB.bindAt) { bind = LB.bindAt(p, el, ev); R.dropOn = bind ? bind.id : null; }
        next[i] = p;
        let out = { ...LB.withPoints(el, next), ctrl: undefined };
        if (end) { if (bind) out[end] = bind; else delete out[end]; }
        S.patch([el.id], () => out);
      },
      up() {
        R.dropOn = null;
        // Dropping a middle point back on the straight line removes it.
        const cur = S.get(el.id);
        if (moved && cur.points.length > 2 && i > 0 && i < cur.points.length - 1 && LB.segDist(cur.points[i], cur.points[i - 1], cur.points[i + 1]) < TOL()) {
          S.patch([el.id], (x) => ({ ...x, points: x.points.filter((_, k) => k !== i) }));
        }
        S.commit(); R.redrawTop();
      },
      cancel() { R.dropOn = null; S.set(start); },
    };
  }
  function drawShape(e, type) {
    const start = S.els, a = LB.snapPoint ? LB.snapPoint(pt(e), e) : pt(e), el = LB.make(type, LB.NEW && LB.NEW[type] ? LB.NEW[type]() : {});
    let on = false;
    return {
      move(ev) {
        let b = LB.snapPoint ? LB.snapPoint(pt(ev), ev) : pt(ev);
        if (!on && LB.dist(a, b) * S.view.z < 5) return;
        on = true;
        let w = b[0] - a[0], h = b[1] - a[1];
        if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = m * (Math.sign(w) || 1); h = m * (Math.sign(h) || 1); }
        const box = ev.altKey ? { x: a[0] - Math.abs(w), y: a[1] - Math.abs(h), w: 2 * Math.abs(w), h: 2 * Math.abs(h) } : LB.boxOf([a, [a[0] + w, a[1] + h]]);
        box.w = Math.max(box.w, 4); box.h = Math.max(box.h, 4);
        S.set(start.concat([{ ...el, ...box }]), [el.id]);
      },
      up() {
        if (!on) {
          const [w, h] = LB.SHAPES[type].size;
          S.set(start.concat([{ ...el, x: a[0] - w / 2, y: a[1] - h / 2, w, h }]), [el.id]);
        }
        if (LB.afterMake) LB.afterMake(el.id);
        S.commit(); if (!LB.SHAPES[type].stay) doneTool();
        if (type === 'sticky' || type === 'callout') LB.editor.open(el.id);
      },
      cancel() { S.set(start, []); },
    };
  }
  /** Drag for a two-point line. Click, click, click for a line with corners. */
  function drawLine(e, arrow, port) {
    const start = S.els, bind = (p, el, ev) => (LB.bindAt ? LB.bindAt(p, el, ev) : null);
    const el = LB.make('line', port ? { startHead: 'none', endHead: S.style.endHead === 'none' ? 'arrow' : S.style.endHead, route: S.style.route === 'straight' ? 'elbow' : S.style.route } : arrow ? { startHead: S.style.startHead, endHead: S.style.endHead } : { route: S.style.route === 'elbow' ? 'straight' : S.style.route });
    const from = port || (arrow ? bind(pt(e), el, e) : null);
    let fixed = [pt(e)], multi = false, x0 = e.clientX, y0 = e.clientY, shown = false;
    let hit = null;
    const show = (tip, ev, last) => {
      const prev = fixed[fixed.length - 1];
      if (ev && ev.shiftKey) tip = snapAngle(prev, tip);
      const pts = tip ? fixed.concat([tip]) : fixed;
      if (pts.length < 2) return;
      const out = LB.withPoints(el, pts); let to = arrow && tip && ev ? bind(tip, el, ev) : last;
      if (to && from && to.id === from.id && pts.length < 3) to = null;
      hit = to;
      if (from) out.from = from;
      if (to) out.to = to;
      R.dropOn = to ? to.id : from && !shown ? from.id : null;
      shown = true;
      S.set(start.concat([out]), [el.id]);
      return to;
    };
    const finish = () => {
      R.dropOn = null; action = null;
      if (fixed.length < 2) S.set(start, []); else S.commit();
      doneTool(); R.redrawTop();
    };
    return {
      get multi() { return multi; },
      move(ev) {
        if (!multi && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        show(pt(ev), ev);
      },
      up(ev) {
        if (multi) return;
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) { multi = true; action = this; LB.emit('tool'); return; }
        fixed.push(pt(ev)); R.dropOn = null;
        if (port && !hit && LB.dropNew) LB.dropNew(el.id, pt(ev));
        S.commit(); doneTool(); R.redrawTop();
        if (port && !hit && S.sel.size === 1 && LB.canEdit(S.selected()[0])) LB.editor.open([...S.sel][0]);
      },
      down(ev) {
        let p = pt(ev);
        const prev = fixed[fixed.length - 1];
        if (LB.dist(p, prev) * S.view.z < 8) { show(null, null, S.get(el.id) && S.get(el.id).to); return finish(); }
        if (ev.shiftKey) p = snapAngle(prev, p);
        const to = show(p, ev);
        fixed.push(p);
        if (to) finish();
      },
      finish() { show(null); finish(); },
      cancel() { R.dropOn = null; S.set(start, []); },
    };
  }
  /** A press on one of the round buttons beside a shape: click adds the next step, drag pulls out an arrow. */
  function growOrPull(e, spot) {
    const id = [...S.sel][0], b = { n: [0.5, 0], e: [1, 0.5], s: [0.5, 1], w: [0, 0.5] }[spot.side];
    let pull = null;
    return {
      move(ev) {
        if (!pull && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 6) pull = drawLine(e, true, { id, ax: b[0], ay: b[1] });
        if (pull) pull.move(ev);
      },
      up(ev) { if (pull) pull.up(ev); else LB.grow(id, spot.side); },
      cancel() { if (pull) pull.cancel(); },
    };
  }
  const growAt = (e) => { const g = R.growSpots ? R.growSpots().find((s) => Math.hypot(s.x - e.clientX, s.y - e.clientY) < (e.pointerType === 'touch' ? 18 : 12)) : null; return g || null; };
  function pen(e, more) {
    const start = S.els, real = e.pointerType === 'pen', pts = [], o = pt(e);
    const el = LB.make('draw', { x: o[0], y: o[1], pressure: real, ...more });
    const add = (ev) => {
      const list = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [];
      for (const q of list.length ? list : [ev]) { const p = pt(q); pts.push(real ? [p[0] - o[0], p[1] - o[1], q.pressure] : [p[0] - o[0], p[1] - o[1]]); }
      if (e.shiftKey && pts.length > 1) pts.splice(1, pts.length - 2);
      S.set(start.concat([{ ...el, points: pts }]));
    };
    pts.push(real ? [0, 0, e.pressure] : [0, 0]);
    S.set(start.concat([{ ...el, points: pts }]), []);
    return {
      move: add,
      up() { S.patch([el.id], (x) => ({ ...x, points: LB.thin(pts, 0.35 / S.view.z) })); S.commit(); },
      cancel() { S.set(start); },
    };
  }
  /** Drop points that add nothing to a stroke's shape. */
  LB.thin = (pts, tol) => pts.filter((p, i) => i === 0 || i === pts.length - 1 || LB.segDist(p, pts[i - 1], pts[i + 1]) > tol * 0.15 || LB.dist(p, pts[i - 1]) > 4);
  function erase(e) {
    let prev = pt(e);
    const sweep = (ev) => {
      const p = pt(ev), n = Math.max(1, Math.ceil(LB.dist(prev, p) / TOL()));
      for (let i = 1; i <= n; i++) {
        const h = LB.pick(LB.lerp(prev, p, i / n), { filter: (x) => !R.fade.has(x.id) });
        if (h && h.strong) LB.expand([h.el.id]).forEach((id) => R.fade.add(id));
      }
      prev = p; R.redraw();
    };
    sweep(e);
    return {
      move: sweep,
      up() { const gone = R.fade; R.fade = new Set(); if (gone.size) { S.set(S.els.filter((x) => !gone.has(x.id)), []); S.commit(); } R.redraw(); },
      cancel() { R.fade = new Set(); R.redraw(); },
    };
  }
  function placeText(e) {
    return { move() {}, cancel() {}, up(ev) { newText(pt(ev)); doneTool(); } };
  }
  function newText(p) {
    const el = LB.make('text');
    el.x = p[0]; el.y = p[1] - el.h / 2;
    S.set(S.els.concat([el]), [el.id]);
    LB.editor.open(el.id, true);
  }

  const handleAt = (e) => {
    const r = e.pointerType === 'touch' ? 20 : 10;
    let best = null, bd = r;
    for (const h of R.handles()) { const d = Math.hypot(h.x - e.clientX, h.y - e.clientY) + (h.id === 'mid' ? 3 : 0); if (d < bd) { bd = d; best = h; } }
    return best;
  };

  /** Extra tools add themselves here: name -> function(event) returning an action. */
  LB.TOOLS = {
    hand: pan, pen, eraser: erase, text: placeText,
    arrow: (e) => drawLine(e, true), line: (e) => drawLine(e, false),
    select(e) {
      const h = handleAt(e);
      if (h) return LB.HANDLE_DRAG[h.id] ? LB.HANDLE_DRAG[h.id](e, h) : h.id === 'size' ? resize(e, h) : h.id === 'rotate' ? rotate(e) : dragPoint(e, h);
      const g = growAt(e);
      if (g) return growOrPull(e, g);
      const hit = LB.pick(pt(e));
      if (hit && (hit.strong || S.sel.has(hit.el.id))) return move(e, hit.el);
      // Drag anywhere inside a multi-selection to move it.
      const f = R.frameBox(), p = pt(e);
      if (f && S.sel.size > 1 && !e.shiftKey && LB.boxInside({ x: p[0], y: p[1], w: 0, h: 0 }, f)) return move(e, S.selected()[0]);
      return marquee(e, hit && hit.el);
    },
  };
  LB.pan = pan; LB.penTool = pen; LB.pointAt = pt;

  function down(e) {
    if (LB.editor.id) LB.editor.close();
    LB.emit('press');
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    I.last = [e.clientX, e.clientY];
    if (e.pointerType === 'touch' && pointers.size === 2) {
      if (action) { action.cancel(); action = null; }
      const [a, b] = [...pointers.values()];
      pinch = { d: LB.dist(a, b), c: LB.lerp(a, b, 0.5), v: S.view };
      return;
    }
    if (pinch || pointers.size > 1) return;
    try { R.canvas.setPointerCapture(e.pointerId); } catch (x) { /* pointer already gone */ }
    if (action && action.multi) { if (e.button === 0) action.down(e); return; }
    if (e.button === 1 || (e.button === 0 && (I.space || S.tool === 'hand'))) { action = pan(e); return; }
    if (e.button !== 0) return;
    if (I.filter && I.filter(e)) return;
    action = LB.SHAPES[S.tool] ? drawShape(e, S.tool) : LB.TOOLS[S.tool] ? LB.TOOLS[S.tool](e) : null;
  }
  function moveEv(e) {
    I.last = [e.clientX, e.clientY];
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch) {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()], c = LB.lerp(a, b, 0.5), v = pinch.v, z = LB.clamp((v.z * LB.dist(a, b)) / pinch.d, 0.1, 8);
      R.setView({ z, x: c[0] - ((pinch.c[0] - v.x) / v.z) * z, y: c[1] - ((pinch.c[1] - v.y) / v.z) * z });
      return;
    }
    if (action) action.move(e); else hover(e);
  }
  function up(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pinch) { if (!pointers.size) pinch = null; return; }
    if (!action) return;
    const a = action;
    if (a.multi) return;
    action = null;
    a.up(e);
    const now = performance.now(), p = [e.clientX, e.clientY];
    if (e.button === 0 && now - lastTap.t < 380 && LB.dist(p, lastTap.p) < 6) { lastTap.t = 0; twice(e); }
    else lastTap = { t: now, p };
  }
  function cancel(e) { pointers.delete(e.pointerId); if (!pointers.size) pinch = null; if (action && !action.multi) { action.cancel(); action = null; } }
  I.busy = () => !!action;
  I.stop = () => {
    if (!action) return false;
    const a = action;
    if (a.multi) { a.finish(); } else { action = null; a.cancel(); }
    return true;
  };
  function hover(e) {
    let c = '';
    const hot = S.tool === 'select' ? growAt(e) : null;
    if ((hot && hot.side) !== R.hotGrow) { R.hotGrow = hot && hot.side; R.redrawTop(); }
    if (I.space || S.tool === 'hand') c = 'grab';
    else if (S.tool === 'select') {
      const h = handleAt(e);
      if (h) {
        if (h.id === 'size') {
          const deg = (Math.atan2(h.hy, h.hx) + R.frameBox().angle) * (180 / Math.PI), k = ((Math.round(deg / 45) % 4) + 4) % 4;
          c = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][k];
        } else c = h.id === 'rotate' ? 'alias' : 'pointer';
      } else if (hot) c = 'pointer'; else { const hit = LB.pick(pt(e)); c = hit && (hit.strong || S.sel.has(hit.el.id)) ? 'move' : 'default'; }
    } else if (S.tool === 'text') c = 'text';
    else c = 'crosshair';
    if (S.tool === 'arrow' && LB.bindAt) {
      const b = LB.bindAt(pt(e), null, e), id = b ? b.id : null;
      if (R.dropOn !== id) { R.dropOn = id; R.redrawTop(); }
    }
    R.canvas.style.cursor = c;
    if (I.onHover) I.onHover(e);
  }
  function twice(e) {
    if (S.tool !== 'select') return;
    const p = pt(e), hit = LB.pick(p);
    if (LB.onDouble && LB.onDouble(hit, p, e)) return;
    if (!hit) return newText(p);
    S.select([hit.el.id]);
    if (LB.canEdit(hit.el)) LB.editor.open(hit.el.id);
  }
  LB.canEdit = (el) => !el.locked && (el.type === 'text' || el.type === 'line' || el.type === 'code' || el.type === 'table' || el.type === 'frame' || !!(LB.SHAPES[el.type] && LB.SHAPES[el.type].text));

  function wheel(e) {
    e.preventDefault();
    R.stopAnim();
    const unit = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) R.zoomAt(S.view.z * Math.exp(-LB.clamp(e.deltaY * unit, -60, 60) * 0.009), e.clientX, e.clientY);
    else {
      const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
      R.setView({ ...S.view, x: S.view.x - dx * unit, y: S.view.y - dy * unit });
    }
  }
  I.init = () => {
    const c = R.canvas;
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', moveEv);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', cancel);
    c.addEventListener('wheel', wheel, { passive: false });
    c.addEventListener('mousedown', (e) => e.preventDefault());
    addEventListener('blur', () => { I.space = false; });
    for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault());
    LB.on('tool', () => {
      if (action && action.multi && S.tool !== 'arrow' && S.tool !== 'line') { action.cancel(); action = null; }
      R.dropOn = null; c.style.cursor = S.tool === 'hand' ? 'grab' : S.tool === 'select' ? 'default' : S.tool === 'text' ? 'text' : 'crosshair';
    });
  };

  // ---- text editor: a real text box laid exactly over the item ----
  const E = (LB.editor = { id: null, slot: null, keyHooks: [] });
  let box = null, fresh = false, before = null;
  LB.isEditing = (id) => (id ? E.id === id : !!E.id);
  S.holdCommit = () => !!E.id;
  // A table is edited one cell at a time, so text is read and written through a slot.
  const read = (el) => (E.slot ? el.cells[E.slot.r][E.slot.c] : el.text);
  const write = (el, t) => (E.slot ? { ...el, cells: el.cells.map((r, i) => (i === E.slot.r ? r.map((c, j) => (j === E.slot.c ? t : c)) : r)) } : { ...el, text: t });
  E.open = (id, isNew, slot) => {
    if (E.id) E.close();
    const el = S.get(id);
    if (!el) return;
    E.id = id; E.slot = el.type === 'table' ? slot || { r: 0, c: 0 } : null; fresh = !!isNew; before = read(el);
    box = LB.h('textarea', { class: 'text-editor', spellcheck: 'false', 'aria-label': 'Text', rows: 1, value: before });
    box.addEventListener('input', () => {
      S.patch([id], (x) => {
        const y = write(x, box.value);
        return y.type === 'line' ? y : LB.fitText(y);
      });
      place();
    });
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); E.close(); }
      else for (const f of E.keyHooks) if (f(e, S.get(id), box)) { e.preventDefault(); break; }
    });
    box.addEventListener('blur', () => setTimeout(() => { if (box && document.activeElement !== box && !(document.activeElement && document.activeElement.closest('.inspector'))) E.close(); }, 0));
    document.getElementById('editor-layer').append(box);
    LB.dropCache(el); R.redraw(); place();
    box.focus({ preventScroll: true }); box.select();
    LB.emit('sel');
  };
  function place() {
    const el = S.get(E.id);
    if (!el || !box) return;
    const z = S.view.z, css = box.style;
    let area, origin, angle = 0, align = el.align;
    const free = el.type === 'text' || el.type === 'code', auto = (free && el.autoW !== false) || el.type === 'frame', bold = el.bold || (E.slot && el.header && E.slot.r === 0), text = read(el);
    if (el.type === 'line') { const b = LB.lineLabelBox(el); area = { x: b.x + 5, y: b.y + 1, w: b.w - 10, h: b.h - 2 }; origin = [el.x, el.y]; align = 'center'; }
    else { area = E.slot ? LB.cellArea(el, E.slot) : LB.textArea(el); origin = [el.x, el.y]; angle = el.angle || 0; }
    const t = LB.layoutText(text || ' ', el.font, el.fontSize, auto ? 0 : el.type === 'line' ? 220 : area.w, bold);
    const w = Math.max(auto || el.type === 'line' ? t.w + el.fontSize * 0.6 : area.w, 8), va = free ? 'top' : el.vAlign;
    let x = area.x, y = area.y + (va === 'top' ? 0 : va === 'bottom' ? area.h - t.h : (area.h - t.h) / 2);
    if (auto || el.type === 'line') x += align === 'center' ? (area.w - w) / 2 : align === 'right' ? area.w - w : 0;
    const c = free || el.type !== 'line' ? [el.x + el.w / 2, el.y + el.h / 2] : null;
    let p = [origin[0] + x, origin[1] + y];
    if (c) p = LB.rotAbout(p, c, angle);
    const s = R.toScreen(p);
    css.font = LB.fontCss(el.font, el.fontSize, bold);
    css.lineHeight = el.fontSize * LB.LINE + 'px';
    css.width = w + 'px'; css.height = t.h + 2 + 'px'; css.textAlign = align;
    css.whiteSpace = auto ? 'pre' : 'pre-wrap';
    css.color = LB.color(E.slot ? el.textColor || 'ink' : LB.inkOf(el), 'line', S.theme) || LB.color('ink', 'line', S.theme);
    css.transform = `translate(${s[0]}px,${s[1]}px) rotate(${angle}rad) scale(${z})`;
  }
  E.close = () => {
    if (!E.id) return;
    const id = E.id, el = S.get(id), b = box, now = el ? read(el) : '';
    b.remove(); box = null;
    if (el) {
      const text = el.type === 'text' || el.type === 'code' ? now.replace(/\s+$/, '') : now.trim(), slot = E.slot;
      E.id = null;
      if (el.type === 'text' && !text) {
        if (fresh) S.revert(); else { S.set(S.els.filter((x) => x.id !== id), []); S.commit(); }
      } else if (text === before && !fresh) { LB.dropCache(el); S.commit(); }
      else {
        S.patch([id], (x) => (x.type === 'line' ? { ...x, text } : LB.fitText(slot ? { ...write(x, text) } : { ...x, text })));
        S.commit();
      }
    }
    E.id = null; E.slot = null;
    LB.emit('sel'); R.redraw();
  };
  LB.on('frame', place);
})();
