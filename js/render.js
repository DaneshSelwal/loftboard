/* Loftboard renderer: a drawing layer, and a separate layer for selection, handles and guides. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store;
  const R = (LB.view = { w: 0, h: 0, fade: new Set(), marquee: null, guides: [], overlays: [], under: [], dropOn: null, extraHandles: {} });
  let base, top, bctx, tctx, dpr = 1, dirty = false, topDirty = false;

  R.init = () => {
    base = document.getElementById('board'); top = document.getElementById('overlay');
    bctx = base.getContext('2d'); tctx = top.getContext('2d');
    R.canvas = top;
    addEventListener('resize', resize);
    resize();
    LB.on('els', R.redraw); LB.on('view', R.redraw); LB.on('theme', R.redraw); LB.on('doc', R.redraw);
    LB.on('sel', R.redrawTop); LB.on('tool', R.redrawTop);
  };
  function resize() {
    dpr = window.devicePixelRatio || 1; R.w = innerWidth; R.h = innerHeight;
    for (const c of [base, top]) {
      c.width = Math.round(R.w * dpr); c.height = Math.round(R.h * dpr);
      c.style.width = R.w + 'px'; c.style.height = R.h + 'px';
    }
    R.redraw();
  }
  const ask = () => requestAnimationFrame(frame);
  R.redraw = () => { if (!dirty && !topDirty) ask(); dirty = topDirty = true; };
  R.redrawTop = () => { if (!dirty && !topDirty) ask(); topDirty = true; };
  function frame() {
    const d = dirty, t = topDirty;
    dirty = topDirty = false;
    if (d) drawBase();
    if (t || d) drawTop();
    LB.emit('frame');
  }

  R.toWorld = (x, y) => [(x - S.view.x) / S.view.z, (y - S.view.y) / S.view.z];
  R.toScreen = (p) => [p[0] * S.view.z + S.view.x, p[1] * S.view.z + S.view.y];
  R.visible = () => { const a = R.toWorld(0, 0); return { x: a[0], y: a[1], w: R.w / S.view.z, h: R.h / S.view.z }; };

  function drawGrid(ctx) {
    if (S.grid === 'none') return;
    const { x, y, z } = S.view;
    let step = 20;
    while (step * z < 14) step *= 5;
    const g = step * z, ox = ((x % g) + g) % g, oy = ((y % g) + g) % g, dark = S.theme === 'dark';
    const strong = (v, o) => Math.round((v - o) / g) % 5 === 0;
    if (S.grid === 'dots') {
      ctx.fillStyle = dark ? '#36504E' : '#C3D0CE';
      const r = LB.clamp(z, 0.8, 1.5);
      ctx.beginPath();
      for (let i = ox; i < R.w; i += g) for (let j = oy; j < R.h; j += g) ctx.rect(i - r / 2, j - r / 2, r, r);
      ctx.fill();
    } else {
      for (const heavy of [false, true]) {
        ctx.strokeStyle = dark ? (heavy ? '#2C4543' : '#1F3230') : heavy ? '#D3DFDD' : '#E8EFED';
        ctx.lineWidth = 1; ctx.beginPath();
        for (let i = ox; i < R.w; i += g) if (strong(i, x) === heavy) { ctx.moveTo(Math.round(i) + 0.5, 0); ctx.lineTo(Math.round(i) + 0.5, R.h); }
        for (let j = oy; j < R.h; j += g) if (strong(j, y) === heavy) { ctx.moveTo(0, Math.round(j) + 0.5); ctx.lineTo(R.w, Math.round(j) + 0.5); }
        ctx.stroke();
      }
    }
  }
  // On a very full board, panning and zooming first move a finished picture of it, then redraw once things settle.
  let snap = null, snapView = null, slow = 0, settle = 0, lastFull = 0, onlyView = false;
  LB.on('els', () => { onlyView = false; }); LB.on('theme', () => { onlyView = false; });
  function quick() {
    if (!onlyView || slow < 11 || !snap || R.presenting || performance.now() - lastFull > 420) return false;
    const a = snapView, b = S.view, k = b.z / a.z;
    if (k > 1.8 || k < 0.55 || Math.abs(b.x - a.x * k) > R.w * 0.5 || Math.abs(b.y - a.y * k) > R.h * 0.5) return false;
    const ctx = bctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = LB.BG[S.theme]; ctx.fillRect(0, 0, base.width, base.height);
    ctx.setTransform(k, 0, 0, k, (b.x - a.x * k) * dpr, (b.y - a.y * k) * dpr); ctx.drawImage(snap, 0, 0);
    clearTimeout(settle); settle = setTimeout(() => { onlyView = false; R.redraw(); }, 110);
    return true;
  }
  function drawBase() {
    if (quick()) return;
    const t0 = performance.now();
    drawAll();
    slow = performance.now() - t0; lastFull = performance.now(); R.drawTime = slow;
    if (slow >= 11) {
      snap = snap || document.createElement('canvas');
      if (snap.width !== base.width || snap.height !== base.height) { snap.width = base.width; snap.height = base.height; }
      const c = snap.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(base, 0, 0); snapView = S.view;
    }
    onlyView = false;
  }
  function drawAll() {
    const ctx = bctx, v = S.view, seen = R.visible();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = LB.BG[S.theme]; ctx.fillRect(0, 0, R.w, R.h);
    if (!R.plain) drawGrid(ctx);
    ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.x, dpr * v.y);
    for (const f of R.under) f(ctx, seen);
    for (const el of S.els) {
      if (R.skip && R.skip(el)) continue;
      if (LB.boxesTouch(LB.paintBounds(el), seen)) LB.paint(ctx, el, S.theme, R.fade.has(el.id) ? 0.25 : 1);
    }
  }

  // ---- selection frame and handles ----
  const MARK = () => (S.theme === 'dark' ? '#4FC3D9' : '#0A6E8A');
  R.frameBox = () => {
    const els = S.selected();
    if (!els.length) return null;
    if (els.length === 1) {
      const el = els[0], b = LB.localBox(el);
      return { ...b, angle: LB.hasPoints(el) ? 0 : el.angle || 0, el };
    }
    return { ...LB.joinBoxes(els.map(LB.bounds)), angle: 0, el: null };
  };
  /** Handles on screen: { id, hx, hy, x, y } plus 'rotate', or 'point' and 'mid' for a line. */
  R.handles = () => {
    if (S.tool !== 'select' || LB.isEditing()) return [];
    const f = R.frameBox();
    if (!f || S.selected().some((e) => e.locked) || (f.el && f.el.type === 'comment')) return [];
    const el = f.el, out = [];
    if (el && el.type === 'line') {
      const pts = LB.absPoints(el);
      pts.forEach((p, i) => { const s = R.toScreen(p); out.push({ id: 'point', i, x: s[0], y: s[1] }); });
      if (el.ctrl) { const m = LB.lineMid({ ...el, labelAt: 0.5 }), s = R.toScreen([m[0] + el.x, m[1] + el.y]); out.push({ id: 'mid', i: 1, x: s[0], y: s[1] }); }
      else if (el.route !== 'elbow') {
        const flat = LB.lineFlat(el);
        for (let i = 1; i < pts.length; i++) {
          let m = LB.lerp(pts[i - 1], pts[i], 0.5);
          if (el.route === 'curve' && pts.length > 2) {
            const local = [m[0] - el.x, m[1] - el.y];
            m = flat.reduce((a, q) => (LB.dist(q, local) < LB.dist(a, local) ? q : a), flat[0]);
            m = [m[0] + el.x, m[1] + el.y];
          }
          const s = R.toScreen(m);
          if (LB.dist(R.toScreen(pts[i - 1]), R.toScreen(pts[i])) > 44) out.push({ id: 'mid', i, x: s[0], y: s[1] });
        }
      }
      return out;
    }
    const c = [f.x + f.w / 2, f.y + f.h / 2], m = 6 / S.view.z;
    const put = (id, hx, hy) => {
      const p = LB.rotAbout([c[0] + hx * (f.w / 2 + m), c[1] + hy * (f.h / 2 + m)], c, f.angle), s = R.toScreen(p);
      out.push({ id, hx, hy, x: s[0], y: s[1] });
    };
    const big = (n) => n * S.view.z > 34, text = el && el.type === 'text';
    if (el && R.extraHandles[el.type]) for (const x of R.extraHandles[el.type](el)) { const s = R.toScreen(x.p); out.push({ ...x, x: s[0], y: s[1] }); }
    for (const [hx, hy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put('size', hx, hy);
    if (el && !el.keepRatio && el.type !== 'code') {
      if (big(f.h) || text) { put('size', 1, 0); put('size', -1, 0); }
      if (big(f.w) && !text) { if (el.type !== 'table') put('size', 0, -1); put('size', 0, 1); }
    }
    if (!(el && el.noRotate)) {
      const k = 17 / S.view.z, s = R.toScreen(LB.rotAbout([f.x + f.w + m + k, f.y - m - k], c, f.angle));
      out.push({ id: 'rotate', x: s[0], y: s[1] });
    }
    return out;
  };
  const traceItem = (ctx, el) => {
    const pts = LB.corners(el).map(R.toScreen);
    ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1])); ctx.closePath(); ctx.stroke();
  };
  function drawTop() {
    const ctx = tctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, R.w, R.h);
    if (R.presenting) { for (const f of R.overlays) f(ctx); return; }
    const mark = MARK();
    ctx.lineWidth = 1.25; ctx.strokeStyle = mark;
    const sel = S.selected(), f = R.frameBox();
    if (sel.length > 1) { ctx.globalAlpha = 0.55; sel.slice(0, 400).forEach((e) => traceItem(ctx, e)); ctx.globalAlpha = 1; }
    if (f && !(f.el && (f.el.type === 'line' || f.el.type === 'comment'))) {
      const m = 6 / S.view.z, c = [f.x + f.w / 2, f.y + f.h / 2];
      const pts = [[f.x - m, f.y - m], [f.x + f.w + m, f.y - m], [f.x + f.w + m, f.y + f.h + m], [f.x - m, f.y + f.h + m]].map((p) => R.toScreen(LB.rotAbout(p, c, f.angle)));
      if (sel.some((e) => e.locked)) ctx.setLineDash([4, 4]);
      ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1])); ctx.closePath(); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (R.dropOn && S.get(R.dropOn)) {
      const o = LB.outline(S.get(R.dropOn)).map(R.toScreen);
      ctx.lineWidth = 3; ctx.globalAlpha = 0.6;
      ctx.beginPath(); o.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1])); ctx.closePath(); ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = 1.25;
    }
    const paper = S.theme === 'dark' ? '#172423' : '#FFFFFF';
    for (const h of R.handles()) {
      ctx.beginPath();
      if (h.id === 'size') ctx.roundRect(h.x - 4.5, h.y - 4.5, 9, 9, 2);
      else ctx.arc(h.x, h.y, h.id === 'mid' ? 3.5 : 5, 0, 7);
      ctx.fillStyle = h.id === 'mid' ? mark : h.id === 'rotate' || h.id === 'tail' || h.id === 'col' ? '#F0B93A' : paper;
      ctx.globalAlpha = h.id === 'mid' ? 0.45 : 1; ctx.fill(); ctx.globalAlpha = 1;
      if (h.id !== 'mid') ctx.stroke();
    }
    if (R.marquee) {
      const a = R.toScreen([R.marquee.x, R.marquee.y]), z = S.view.z;
      ctx.fillStyle = S.theme === 'dark' ? 'rgba(79,195,217,.12)' : 'rgba(10,110,138,.08)';
      ctx.fillRect(a[0], a[1], R.marquee.w * z, R.marquee.h * z); ctx.strokeRect(a[0], a[1], R.marquee.w * z, R.marquee.h * z);
    }
    if (R.guides.length) {
      ctx.strokeStyle = '#D2477F'; ctx.lineWidth = 1; ctx.beginPath();
      for (const g of R.guides) { const a = R.toScreen(g[0]), b = R.toScreen(g[1]); ctx.moveTo(...a); ctx.lineTo(...b); }
      ctx.stroke();
    }
    for (const fn of R.overlays) fn(ctx);
  }

  // ---- moving the view ----
  let anim = 0;
  R.setView = (v) => { S.view = v; if (!dirty) onlyView = true; LB.emit('view'); };
  R.stopAnim = () => { cancelAnimationFrame(anim); anim = 0; };
  R.glide = (to, ms) => {
    R.stopAnim();
    const dur = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden ? 0 : ms || 260, a = S.view, t0 = performance.now();
    if (!dur) return R.setView(to);
    // Move the world point at the screen centre and the zoom together, so the path feels straight.
    const mid = (v) => [(R.w / 2 - v.x) / v.z, (R.h / 2 - v.y) / v.z], ma = mid(a), mb = mid(to);
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = 1 - (1 - t) ** 3;
      if (t >= 1) { anim = 0; return R.setView(to); }
      const z = a.z * (to.z / a.z) ** e, c = LB.lerp(ma, mb, e);
      R.setView({ z, x: R.w / 2 - c[0] * z, y: R.h / 2 - c[1] * z });
      anim = requestAnimationFrame(tick);
    };
    anim = requestAnimationFrame(tick);
  };
  R.zoomAt = (z, sx, sy, smooth) => {
    z = LB.clamp(z, 0.1, 8);
    const p = R.toWorld(sx, sy), v = { z, x: sx - p[0] * z, y: sy - p[1] * z };
    smooth ? R.glide(v, 160) : (R.stopAnim(), R.setView(v));
  };
  R.zoomBy = (k) => R.zoomAt(S.view.z * k, R.w / 2, R.h / 2, true);
  R.fitBox = (b, pad, max) => {
    pad = pad == null ? 90 : pad;
    const z = LB.clamp(Math.min((R.w - 2 * pad) / Math.max(b.w, 1), (R.h - 2 * pad) / Math.max(b.h, 1)), 0.1, max || 1.5);
    return { z, x: R.w / 2 - (b.x + b.w / 2) * z, y: R.h / 2 - (b.y + b.h / 2) * z };
  };
  R.fit = (els) => {
    els = els && els.length ? els : S.els;
    if (!els.length) return R.glide({ x: 0, y: 0, z: 1 });
    R.glide(R.fitBox(LB.joinBoxes(els.map(LB.paintBounds)), R.w < 700 ? 40 : 110));
  };
})();
