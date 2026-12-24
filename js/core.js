/* Loftboard core: events, ids, random numbers, geometry and path helpers. */
(function () {
  'use strict';
  const LB = (window.LB = { version: '0.1.0' });

  // ---- events ----
  const subs = {};
  LB.on = (ev, fn) => { (subs[ev] = subs[ev] || []).push(fn); };
  LB.emit = (ev, data) => { (subs[ev] || []).forEach((fn) => fn(data)); };

  // ---- places where features plug in ----
  LB.keyFirst = [];
  LB.panelSections = [];
  LB.lateCommands = [];
  LB.exportButtons = [];

  // ---- ids and random ----
  const ABC = 'abcdefghijklmnopqrstuvwxyz0123456789';
  LB.uid = () => {
    const b = crypto.getRandomValues(new Uint8Array(12));
    let s = '';
    for (const n of b) s += ABC[n % 36];
    return s;
  };
  LB.newSeed = () => (Math.random() * 2 ** 31) | 0;
  /** Repeatable random numbers, so an item wobbles the same way on every redraw. */
  LB.rng = (seed) => {
    let a = seed | 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // ---- maths ----
  LB.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  LB.rot = (x, y, a) => {
    if (!a) return [x, y];
    const c = Math.cos(a), s = Math.sin(a);
    return [x * c - y * s, x * s + y * c];
  };
  LB.rotAbout = (p, c, a) => {
    if (!a) return [p[0], p[1]];
    const r = LB.rot(p[0] - c[0], p[1] - c[1], a);
    return [r[0] + c[0], r[1] + c[1]];
  };
  LB.dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  LB.lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  LB.segNear = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? LB.clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1) : 0;
    return [a[0] + dx * t, a[1] + dy * t];
  };
  LB.segDist = (p, a, b) => LB.dist(p, LB.segNear(p, a, b));
  LB.polyDist = (p, pts, closed) => {
    if (pts.length === 1) return LB.dist(p, pts[0]);
    let d = Infinity;
    for (let i = 1; i < pts.length; i++) d = Math.min(d, LB.segDist(p, pts[i - 1], pts[i]));
    if (closed) d = Math.min(d, LB.segDist(p, pts[pts.length - 1], pts[0]));
    return d;
  };
  LB.inPoly = (p, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if (a[1] > p[1] !== b[1] > p[1] &&
        p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };
  /** Where segment a-b crosses segment c-d, as a 0..1 position along a-b, or null. */
  LB.segCross = (a, b, c, d) => {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
    const k = rx * sy - ry * sx;
    if (Math.abs(k) < 1e-9) return null;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k;
    const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  };
  LB.boxOf = (pts) => {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const p of pts) {
      if (p[0] < x1) x1 = p[0];
      if (p[1] < y1) y1 = p[1];
      if (p[0] > x2) x2 = p[0];
      if (p[1] > y2) y2 = p[1];
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  LB.joinBoxes = (boxes) => {
    if (!boxes.length) return null;
    const pts = [];
    boxes.forEach((b) => pts.push([b.x, b.y], [b.x + b.w, b.y + b.h]));
    return LB.boxOf(pts);
  };
  LB.boxesTouch = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  LB.boxInside = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

  // ---- paths: lists of ['M',x,y] ['L',x,y] ['Q',cx,cy,x,y] ['C',x1,y1,x2,y2,x,y] ['Z'] ----
  const n2 = (v) => Math.round(v * 100) / 100;
  LB.toD = (cmds) => cmds.map((c) => c[0] + c.slice(1).map(n2).join(' ')).join('');

  LB.flatten = (cmds, step) => {
    const out = [];
    let cur = null, at = [0, 0];
    const curve = (fn, len) => {
      const n = LB.clamp(Math.ceil(len / (step || 8)), 4, 40);
      for (let i = 1; i <= n; i++) cur.pts.push(fn(i / n));
    };
    for (const c of cmds) {
      if (c[0] === 'M') { cur = { pts: [[c[1], c[2]]], closed: false }; out.push(cur); at = [c[1], c[2]]; }
      else if (c[0] === 'L') { cur.pts.push([c[1], c[2]]); at = [c[1], c[2]]; }
      else if (c[0] === 'Q') {
        const a = at, b = [c[1], c[2]], d = [c[3], c[4]];
        curve((t) => LB.lerp(LB.lerp(a, b, t), LB.lerp(b, d, t), t), LB.dist(a, b) + LB.dist(b, d));
        at = d;
      } else if (c[0] === 'C') {
        const a = at, b = [c[1], c[2]], d = [c[3], c[4]], e = [c[5], c[6]];
        curve((t) => {
          const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
          return [k0 * a[0] + k1 * b[0] + k2 * d[0] + k3 * e[0], k0 * a[1] + k1 * b[1] + k2 * d[1] + k3 * e[1]];
        }, LB.dist(a, b) + LB.dist(b, d) + LB.dist(d, e));
        at = e;
      } else if (c[0] === 'Z') cur.closed = true;
    }
    return out;
  };

  const K = 0.5523;
  LB.ellipsePath = (cx, cy, rx, ry) => [
    ['M', cx, cy - ry],
    ['C', cx + rx * K, cy - ry, cx + rx, cy - ry * K, cx + rx, cy],
    ['C', cx + rx, cy + ry * K, cx + rx * K, cy + ry, cx, cy + ry],
    ['C', cx - rx * K, cy + ry, cx - rx, cy + ry * K, cx - rx, cy],
    ['C', cx - rx, cy - ry * K, cx - rx * K, cy - ry, cx, cy - ry], ['Z'],
  ];
  /** Polygon (or open polyline) whose corners are rounded by up to r. */
  LB.roundPath = (pts, r, open) => {
    const n = pts.length;
    if (!r || n < 3) return pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]).concat(open ? [] : [['Z']]);
    const out = [];
    const corner = (a, b, c) => {
      const la = LB.dist(a, b), lc = LB.dist(b, c), q = Math.min(r, la / 2, lc / 2);
      const s = la ? LB.lerp(b, a, q / la) : b, e = lc ? LB.lerp(b, c, q / lc) : b;
      out.push([out.length ? 'L' : 'M', s[0], s[1]]);
      const c1 = LB.lerp(s, b, K), c2 = LB.lerp(e, b, K);
      out.push(['C', c1[0], c1[1], c2[0], c2[1], e[0], e[1]]);
    };
    if (open) {
      out.push(['M', pts[0][0], pts[0][1]]);
      for (let i = 1; i < n - 1; i++) corner(pts[i - 1], pts[i], pts[i + 1]);
      out.push(['L', pts[n - 1][0], pts[n - 1][1]]);
    } else {
      for (let i = 0; i < n; i++) corner(pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n]);
      out.push(['Z']);
    }
    return out;
  };
  /** Smooth curve through every point. */
  LB.smoothPath = (pts) => {
    if (pts.length < 3) return pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]);
    const out = [['M', pts[0][0], pts[0][1]]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      out.push(['C', p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]]);
    }
    return out;
  };

  /** Small helper for building page elements. Text is always set as text, never as HTML. */
  LB.h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'icon') el.innerHTML = LB.icon(v);
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  };
  LB.isMac = /Mac|iPhone|iPad/.test(navigator.platform);
})();
