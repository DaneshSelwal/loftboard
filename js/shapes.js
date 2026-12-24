/* Loftboard shapes: colours, fonts, text layout, hand-drawn lines, ink and the shape builder.
   build(el) turns an item into plain drawing steps used by the screen, PNG and SVG alike. */
(function () {
  'use strict';
  const LB = window.LB;

  // ---- colours: [line, fill] for light, then for dark ----
  LB.PALETTE = {
    ink: ['#1B2B2D', '#D5DEDD', '#E6EDEB', '#3A4B4C'],
    grey: ['#6B7A7B', '#E6EBEA', '#9DADAD', '#2C393A'],
    red: ['#BF3A2B', '#F9D8D2', '#F08A7C', '#5A2A25'],
    orange: ['#C2631A', '#FBE0C4', '#EFA25F', '#573617'],
    gold: ['#9A7400', '#FBEBB0', '#E7C34D', '#4E4113'],
    green: ['#2E7D4F', '#CFECD8', '#74CB95', '#1F4A32'],
    teal: ['#0A7C82', '#C7EAE9', '#5CC8CB', '#134648'],
    blue: ['#1F5FBF', '#D2E3FA', '#85B3F5', '#203F6E'],
    violet: ['#6F4BB8', '#E3DAF7', '#B59BEE', '#402F66'],
    pink: ['#B8386F', '#FAD6E4', '#F08DB5', '#57233A'],
  };
  LB.BG = { light: '#F9FBFA', dark: '#172423' };
  LB.color = (c, role, theme) => {
    if (!c || c === 'none') return null;
    if (c === 'paper') return theme === 'dark' ? (role === 'fill' ? '#1E302F' : '#12201F') : '#FFFFFF';
    if (role === 'marker') { const m = LB.PALETTE[c]; return c === 'gold' ? (theme === 'dark' ? '#8A741B' : '#FFE45C') : m ? m[theme === 'dark' ? 2 : 0] : c; }
    const p = LB.PALETTE[c];
    if (!p) return c;
    return p[(theme === 'dark' ? 2 : 0) + (role === 'fill' ? 1 : 0)];
  };

  // ---- fonts ----
  LB.FONTS = {
    hand: { name: 'Hand', css: '"Chalkboard SE","Segoe Print","Comic Neue","Comic Sans MS",cursive' },
    clean: { name: 'Clean', css: '"Avenir Next","Segoe UI","Helvetica Neue",Arial,sans-serif' },
    serif: { name: 'Serif', css: '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif' },
    mono: { name: 'Code', css: 'Menlo,Consolas,"DejaVu Sans Mono",monospace' },
  };
  LB.LINE = 1.3;
  LB.fontCss = (family, size, bold) => (bold ? '600 ' : '') + size + 'px ' + (LB.FONTS[family] || LB.FONTS.clean).css;
  const mctx = document.createElement('canvas').getContext('2d');
  LB.measure = (s, family, size, bold) => {
    mctx.font = LB.fontCss(family, size, bold);
    return mctx.measureText(s).width;
  };
  LB.baseline = (family, size, bold) => {
    mctx.font = LB.fontCss(family, size, bold);
    const m = mctx.measureText('Hg');
    const a = m.fontBoundingBoxAscent || size * 0.9, d = m.fontBoundingBoxDescent || size * 0.25;
    return (size * LB.LINE - (a + d)) / 2 + a;
  };
  /** Break text into lines, wrapping at maxW when given. */
  LB.layoutText = (text, family, size, maxW, bold) => {
    const lines = [];
    const width = (s) => LB.measure(s, family, size, bold);
    for (const para of String(text).split('\n')) {
      if (!maxW || width(para) <= maxW) { lines.push(para); continue; }
      let line = '';
      for (let word of para.split(/(?<=\s)/)) {
        if (width((line + word).trimEnd()) <= maxW) { line += word; continue; }
        if (line) { lines.push(line.trimEnd()); line = ''; }
        while (width(word.trimEnd()) > maxW && word.length > 1) {
          let n = 1;
          while (n < word.length && width(word.slice(0, n + 1)) <= maxW) n++;
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        line = word;
      }
      lines.push(line.trimEnd());
    }
    let w = 0;
    for (const l of lines) w = Math.max(w, width(l));
    return { lines, w, lh: size * LB.LINE, h: lines.length * size * LB.LINE };
  };

  // ---- shape outlines ----
  const rr = (el) => (el.corner === 'round' ? Math.min(18, Math.min(el.w, el.h) * 0.24) : 0);
  const inset = (l, t, r, b) => (w, h) => ({ x: w * l, y: h * t, w: w * (1 - l - r), h: h * (1 - t - b) });
  const pad = (w, h) => ({ x: Math.min(10, w * 0.1), y: Math.min(8, h * 0.1), w: w - 2 * Math.min(10, w * 0.1), h: h - 2 * Math.min(8, h * 0.1) });
  LB.SHAPES = {
    rect: { name: 'Rectangle', size: [160, 90], path: (w, h, el) => LB.roundPath([[0, 0], [w, 0], [w, h], [0, h]], rr(el)), text: pad },
    ellipse: { name: 'Ellipse', size: [150, 100], path: (w, h) => LB.ellipsePath(w / 2, h / 2, w / 2, h / 2), text: inset(0.147, 0.147, 0.147, 0.147) },
    diamond: { name: 'Diamond', size: [170, 120], path: (w, h, el) => LB.roundPath([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]], rr(el) * 0.8), text: inset(0.22, 0.22, 0.22, 0.22) },
  };
  const arcTop = (w, y, e) => [['C', 0, y - e * 1.333, w, y - e * 1.333, w, y]];
  /** Bumpy cloud: arcs pushed out from an ellipse, then stretched to fill the box. */
  function cloud(w, h) {
    const n = 9, pts = [], raw = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI - 1.2, k = i % n % 2 ? 1 : 0.93; pts.push([Math.cos(a) * k, Math.sin(a) * k * 0.92]); }
    pts[n] = pts[0];
    raw.push(['M', ...pts[0]]);
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1], m = LB.lerp(a, b, 0.5), l = Math.hypot(...m), out = 0.52;
      const ox = (m[0] / l) * out, oy = (m[1] / l) * out;
      raw.push(['C', a[0] + ox, a[1] + oy, b[0] + ox, b[1] + oy, b[0], b[1]]);
    }
    const box = LB.boxOf(LB.flatten(raw, 0.05)[0].pts), fx = (x) => ((x - box.x) / box.w) * w, fy = (y) => ((y - box.y) / box.h) * h;
    return raw.map((c) => [c[0], ...c.slice(1).map((v, i) => (i % 2 ? fy(v) : fx(v)))]).concat([['Z']]);
  }
  const star = (w, h) => { const p = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1, a = (i * Math.PI) / 5 - Math.PI / 2; p.push([w / 2 + Math.cos(a) * r * w * 0.5257, h * 0.5528 + Math.sin(a) * r * h * 0.5528]); } return p; };
  const lid = (h) => Math.min(h * 0.16, 18);
  Object.assign(LB.SHAPES, {
    pill: { name: 'Start or end', size: [150, 60], path: (w, h) => { const r = Math.min(w, h) / 2; return LB.roundPath([[0, 0], [w, 0], [w, h], [0, h]], r); }, text: inset(0.1, 0.08, 0.1, 0.08) },
    data: { name: 'Data', size: [170, 80], corners: true, path: (w, h, el) => { const k = Math.min(w * 0.25, h * 0.35); return LB.roundPath([[k, 0], [w, 0], [w - k, h], [0, h]], rr(el) * 0.5); }, text: inset(0.16, 0.08, 0.16, 0.08) },
    database: { name: 'Database', size: [120, 110], path: (w, h) => { const e = lid(h); return [['M', 0, e], ...arcTop(w, e, e), ['L', w, h - e], ['C', w, h - e + e * 1.333, 0, h - e + e * 1.333, 0, h - e], ['Z']]; },
      extra: (w, h) => { const e = lid(h); return [['M', 0, e], ['C', 0, e + e * 1.333, w, e + e * 1.333, w, e]]; }, text: (w, h) => { const e = lid(h); return { x: 8, y: e * 2, w: w - 16, h: h - e * 2.6 }; } },
    document: { name: 'Document', size: [150, 100], path: (w, h) => { const a = Math.min(h * 0.14, 16); return [['M', 0, 0], ['L', w, 0], ['L', w, h - a], ['C', w * 0.7, h - a * 3, w * 0.36, h + a * 1.5, 0, h - a * 0.4], ['Z']]; }, text: inset(0.07, 0.06, 0.07, 0.24) },
    process: { name: 'Sub-process', size: [170, 80], path: (w, h) => LB.roundPath([[0, 0], [w, 0], [w, h], [0, h]], 0), extra: (w, h) => { const k = Math.min(14, w * 0.12); return [['M', k, 0], ['L', k, h], ['M', w - k, 0], ['L', w - k, h]]; }, text: inset(0.14, 0.08, 0.14, 0.08) },
    hexagon: { name: 'Hexagon', size: [160, 90], corners: true, path: (w, h, el) => { const k = Math.min(w * 0.25, h * 0.4); return LB.roundPath([[k, 0], [w - k, 0], [w, h / 2], [w - k, h], [k, h], [0, h / 2]], rr(el) * 0.5); }, text: inset(0.15, 0.08, 0.15, 0.08) },
    triangle: { name: 'Triangle', size: [140, 120], corners: true, path: (w, h, el) => LB.roundPath([[w / 2, 0], [w, h], [0, h]], rr(el) * 0.6), text: inset(0.25, 0.48, 0.25, 0.06) },
    cloud: { name: 'Cloud', size: [180, 115], path: cloud, text: inset(0.17, 0.2, 0.17, 0.2) },
    person: { name: 'Person', size: [84, 118], path: (w, h) => { const f = h * 0.76, r = Math.min(w * 0.27, f * 0.25), t = r * 2 + f * 0.06; return [['M', w * 0.08, f], ['C', w * 0.08, t + (f - t) * 0.2, w * 0.22, t, w / 2, t], ['C', w * 0.78, t, w * 0.92, t + (f - t) * 0.2, w * 0.92, f], ['Z'], ...LB.ellipsePath(w / 2, r, r, r)]; },
      outline: (w, h) => [[0, 0], [w, 0], [w, h], [0, h]], solid: true, text: (w, h) => ({ x: -w * 0.35, y: h * 0.78, w: w * 1.7, h: h * 0.22 }) },
    star: { name: 'Star', size: [130, 125], corners: true, path: (w, h, el) => LB.roundPath(star(w, h), rr(el) * 0.35), text: inset(0.28, 0.36, 0.28, 0.26) },
  });
  /** Shapes offered in the shape picker, in order. */
  LB.SHAPE_LIST = ['rect', 'ellipse', 'diamond', 'pill', 'data', 'database', 'document', 'process', 'hexagon', 'triangle', 'cloud', 'person', 'star'];
  LB.shapeIcon = (type) => {
    const d = LB.SHAPES[type], [sw, sh] = d.size, k = Math.min(17 / sw, 14 / sh), w = sw * k, h = sh * k, el = { w, h, corner: 'round', type };
    const g = LB.toD(d.path(w, h, el).concat(d.extra ? d.extra(w, h, el) : []));
    return `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(${(20 - w) / 2} ${(20 - h) / 2})" d="${g}"/></svg>`;
  };
  LB.isShape = (el) => !!LB.SHAPES[el.type];
  LB.isLinear = (el) => el.type === 'line';
  LB.hasPoints = (el) => el.type === 'line' || el.type === 'draw';

  // ---- hand-drawn lines ----
  /** Redraw a path the way a hand would: ends drift a little and straight lines bow slightly. */
  function handDrawn(cmds, level, rnd) {
    if (!level) return cmds;
    const out = [], amp = level === 1 ? 0.9 : 1.7;
    const j = (k) => (rnd() - 0.5) * 2 * k;
    for (let pass = 0; pass < level; pass++) {
      let at = [0, 0], start = [0, 0], real = [0, 0], realStart = [0, 0], off = [0, 0];
      const line = (x, y) => {
        const len = Math.hypot(x - real[0], y - real[1]);
        if (len < 0.5) return;
        const k = amp * Math.min(1, len / 50);
        off = [j(k), j(k)];
        const e = [x + off[0], y + off[1]];
        const nx = -(y - real[1]) / len, ny = (x - real[0]) / len;
        const bow = j(Math.min(3.2, len / 110) * amp);
        const p = LB.lerp(at, e, 0.3 + rnd() * 0.15), q = LB.lerp(at, e, 0.6 + rnd() * 0.15);
        out.push(['C', p[0] + nx * bow, p[1] + ny * bow, q[0] + nx * bow * 0.7, q[1] + ny * bow * 0.7, e[0], e[1]]);
        at = e; real = [x, y];
      };
      for (const c of cmds) {
        if (c[0] === 'M') {
          off = [j(amp * 0.7), j(amp * 0.7)];
          at = [c[1] + off[0], c[2] + off[1]]; start = at; real = [c[1], c[2]]; realStart = real;
          out.push(['M', at[0], at[1]]);
        } else if (c[0] === 'L') line(c[1], c[2]);
        else if (c[0] === 'C') {
          const len = Math.hypot(c[5] - real[0], c[6] - real[1]), k = amp * Math.min(1.4, len / 45);
          const nxt = [j(k), j(k)];
          at = [c[5] + nxt[0], c[6] + nxt[1]];
          out.push(['C', c[1] + off[0], c[2] + off[1], c[3] + nxt[0], c[4] + nxt[1], at[0], at[1]]);
          real = [c[5], c[6]]; off = nxt;
        } else if (c[0] === 'Z') {
          if (Math.hypot(realStart[0] - real[0], realStart[1] - real[1]) > 0.5) line(realStart[0], realStart[1]);
          else if (level === 1) out.push(['L', start[0], start[1]]);
        }
      }
    }
    return out;
  }

  /** Straight pattern lines clipped to an outline. */
  function hatch(polys, angle, gap, rnd, rough) {
    const turned = polys.map((pl) => pl.map((p) => LB.rot(p[0], p[1], -angle)));
    const box = LB.boxOf(turned.flat()), out = [];
    for (let y = box.y + gap * 0.6; y < box.y + box.h; y += gap) {
      const xs = [];
      for (const pl of turned) {
        for (let i = 0, k = pl.length - 1; i < pl.length; k = i++) {
          const a = pl[k], b = pl[i];
          if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const k = rough * 1.1, a = LB.rot(xs[i], y + (rnd() - 0.5) * k * 2, angle), b = LB.rot(xs[i + 1], y + (rnd() - 0.5) * k * 2, angle);
        out.push(['M', a[0], a[1]], ['L', b[0], b[1]]);
      }
    }
    return out;
  }

  function fillPrims(el, cmds, rnd, out) {
    if (!el.fill || el.fill === 'none') return;
    if (el.fillStyle === 'solid' || !el.fillStyle) {
      out.push({ k: 'path', d: LB.toD(cmds), fill: [el.fill, 'fill'] });
      return;
    }
    const polys = LB.flatten(cmds).filter((s) => s.pts.length > 2).map((s) => s.pts);
    if (!polys.length) return;
    const gap = 7 + el.strokeWidth, lines = hatch(polys, -0.72, gap, rnd, el.sketch);
    if (el.fillStyle === 'cross') lines.push(...hatch(polys, 0.85, gap, rnd, el.sketch));
    if (lines.length) out.push({ k: 'path', d: LB.toD(lines), stroke: [el.fill, 'line'], width: Math.max(1, el.strokeWidth * 0.5), alpha: 0.6 });
  }

  const dashOf = (el) => {
    const w = el.strokeWidth;
    return el.strokeStyle === 'dashed' ? [6 + w * 2, 5 + w * 1.5] : el.strokeStyle === 'dotted' ? [0.1, w * 2 + 2] : null;
  };
  const strokePrim = (el, cmds, noDash) => ({ k: 'path', d: LB.toD(cmds), stroke: [el.stroke, 'line'], width: el.strokeWidth, dash: noDash ? null : dashOf(el) });

  // ---- ink: a pen stroke whose width follows pressure or speed ----
  function ink(raw, size, hasPressure) {
    const pts = [];
    for (const p of raw) {
      const last = pts[pts.length - 1];
      if (!last) { pts.push([p[0], p[1], p[2]]); continue; }
      const q = [last[0] + (p[0] - last[0]) * 0.62, last[1] + (p[1] - last[1]) * 0.62, p[2]];
      if (LB.dist(last, q) > 0.6) pts.push(q);
    }
    const tail = raw[raw.length - 1];
    if (pts.length > 1 && LB.dist(tail, pts[pts.length - 1]) > 0.6) pts.push(tail);
    if (pts.length < 2) return LB.ellipsePath(pts[0][0], pts[0][1], size * 0.55, size * 0.55);

    const n = pts.length, left = [], right = [];
    let flow = 0.6, run = 0, total = 0;
    for (let i = 1; i < n; i++) total += LB.dist(pts[i - 1], pts[i]);
    const dir = (i) => Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
    let a0 = dir(0), endR = 0, endA = 0;
    for (let i = 0; i < n; i++) {
      const step = i ? LB.dist(pts[i - 1], pts[i]) : 0;
      run += step;
      const target = hasPressure ? (pts[i][2] == null ? 0.5 : pts[i][2]) : 1 - Math.min(1, step / (size * 5));
      flow += (target - flow) * 0.3;
      const edge = Math.min(1, 0.45 + Math.min(run, total - run) / (size * 3));
      const r = Math.max(0.35, (size / 2) * (0.6 + flow * 0.7) * edge);
      const a1 = i < n - 1 ? dir(i) : a0;
      let turn = a1 - a0;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      const put = (a) => {
        const nx = -Math.sin(a) * r, ny = Math.cos(a) * r;
        left.push([pts[i][0] + nx, pts[i][1] + ny]);
        right.push([pts[i][0] - nx, pts[i][1] - ny]);
      };
      if (Math.abs(turn) > 1.2) for (let s = 0; s <= 6; s++) put(a0 + (turn * s) / 6);
      else put(a0 + turn / 2);
      a0 = a1; endR = r; endA = a1;
    }
    const cap = (c, a, r) => {
      const o = [];
      for (let s = 1; s < 6; s++) { const t = a + Math.PI / 2 - (Math.PI * s) / 6; o.push([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r]); }
      return o;
    };
    const first = LB.dist(left[0], right[0]) / 2;
    const ring = left.concat(cap(pts[n - 1], endA, endR), right.reverse(), cap(pts[0], dir(0) + Math.PI, first));
    const m = (i) => LB.lerp(ring[i], ring[(i + 1) % ring.length], 0.5), s0 = m(0), out = [['M', s0[0], s0[1]]];
    for (let i = 1; i <= ring.length; i++) {
      const c = ring[i % ring.length], e = m(i % ring.length);
      out.push(['Q', c[0], c[1], e[0], e[1]]);
    }
    out.push(['Z']);
    return out;
  }

  // ---- lines and arrowheads ----
  LB.linePath = (el) => {
    const p = el.points;
    if (el.ctrl && p.length === 2) return [['M', p[0][0], p[0][1]], ['C', ...el.ctrl[0], ...el.ctrl[1], p[1][0], p[1][1]]];
    if (el.route === 'curve') return LB.smoothPath(p);
    return LB.roundPath(p, el.corner === 'round' ? (el.route === 'elbow' ? 12 : 10) : 0, true);
  };
  const lineCache = new WeakMap();
  LB.lineFlat = (el) => {
    let v = lineCache.get(el);
    if (!v) { v = LB.flatten(LB.linePath(el), 6)[0].pts; lineCache.set(el, v); }
    return v;
  };
  function headDir(pts, atEnd) {
    const list = atEnd ? pts.slice().reverse() : pts, tip = list[0];
    const q = list.find((p) => LB.dist(p, tip) > 7) || list[list.length - 1];
    return Math.atan2(tip[1] - q[1], tip[0] - q[0]);
  }
  LB.HEADS = { none: 'None', arrow: 'Arrow', triangle: 'Solid arrow', dot: 'Dot', bar: 'Bar', diamond: 'Diamond', one: 'Exactly one', many: 'Many' };
  function headPrims(el, kind, tip, a, rnd, out) {
    if (!kind || kind === 'none') return;
    const s = 8 + el.strokeWidth * 2.6;
    const at = (x, y) => { const r = LB.rot(x, y, a); return [tip[0] + r[0], tip[1] + r[1]]; };
    const poly = (pts) => LB.roundPath(pts, 0);
    const open = (...segs) => segs.flatMap(([p, q]) => [['M', ...p], ['L', ...q]]);
    const solid = (c) => out.push({ k: 'path', d: LB.toD(c), fill: [el.stroke, 'line'], stroke: [el.stroke, 'line'], width: 1 });
    const lines = (c) => out.push(strokePrim(el, handDrawn(c, el.sketch ? 1 : 0, rnd), true));
    if (kind === 'arrow') lines([['M', ...at(-s, -s * 0.52)], ['L', ...tip], ['L', ...at(-s, s * 0.52)]]);
    else if (kind === 'triangle') solid(poly([tip, at(-s, -s * 0.46), at(-s, s * 0.46)]));
    else if (kind === 'dot') { const c = at(0, 0); solid(LB.ellipsePath(c[0], c[1], s * 0.33, s * 0.33)); }
    else if (kind === 'bar') lines(open([at(0, -s * 0.55), at(0, s * 0.55)]));
    else if (kind === 'diamond') solid(poly([tip, at(-s * 0.6, -s * 0.38), at(-s * 1.2, 0), at(-s * 0.6, s * 0.38)]));
    else if (kind === 'one') lines(open([at(-s * 0.5, -s * 0.5), at(-s * 0.5, s * 0.5)], [at(-s * 0.85, -s * 0.5), at(-s * 0.85, s * 0.5)]));
    else if (kind === 'many') lines(open([at(-s, 0), at(0, -s * 0.55)], [at(-s, 0), at(0, s * 0.55)]));
  }

  /** Remove the part of a polyline that lies under a label box. */
  function cutOut(cmds, box) {
    const out = [];
    const inBox = (p) => p[0] > box.x && p[0] < box.x + box.w && p[1] > box.y && p[1] < box.y + box.h;
    for (const sub of LB.flatten(cmds, 4)) {
      let pen = false;
      for (let i = 1; i < sub.pts.length; i++) {
        const a = sub.pts[i - 1], b = sub.pts[i], n = Math.max(1, Math.ceil(LB.dist(a, b) / 3));
        for (let s = 0; s < n; s++) {
          const p = LB.lerp(a, b, s / n), q = LB.lerp(a, b, (s + 1) / n);
          if (inBox(p) || inBox(q)) { pen = false; continue; }
          if (!pen) out.push(['M', ...p]);
          out.push(['L', ...q]); pen = true;
        }
      }
    }
    return out;
  }
  LB.lineMid = (el) => {
    const pts = LB.lineFlat(el);
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += LB.dist(pts[i - 1], pts[i]);
    let want = total * (el.labelAt == null ? 0.5 : el.labelAt);
    for (let i = 1; i < pts.length; i++) {
      const d = LB.dist(pts[i - 1], pts[i]);
      if (want <= d && d) return LB.lerp(pts[i - 1], pts[i], want / d);
      want -= d;
    }
    return pts[pts.length - 1];
  };
  /** Label box of a line, in the line's own coordinates. */
  LB.lineLabelBox = (el) => {
    const t = LB.layoutText(el.text || ' ', el.font, el.fontSize, 220, el.bold), m = LB.lineMid(el);
    return { x: m[0] - t.w / 2 - 5, y: m[1] - t.h / 2 - 1, w: t.w + 10, h: t.h + 2, t };
  };

  // ---- text ----
  /** Area inside an item where its text goes, in the item's own coordinates. */
  LB.AREA = {}; // own text areas for special items
  LB.OWN_TEXT = new Set(); // items that draw their own text
  LB.FIT = {}; // own sizing for special items
  LB.HIT = {}; // own hit tests for special items
  LB.textArea = (el) => {
    if (LB.AREA[el.type]) return LB.AREA[el.type](el);
    if (el.type === 'text') return { x: 0, y: 0, w: el.w, h: el.h };
    const s = LB.SHAPES[el.type];
    return s && s.text ? s.text(el.w, el.h, el) : null;
  };
  LB.inkOf = (el) => el.textColor || (LB.SHAPES[el.type] ? 'ink' : el.stroke);
  const textColor = (el) => [LB.inkOf(el), 'line'];
  function textPrim(el, area, t) {
    const free = el.type === 'text', va = free ? 'top' : el.vAlign || 'middle';
    const y = area.y + (va === 'top' ? 0 : va === 'bottom' ? area.h - t.h : (area.h - t.h) / 2);
    const base = LB.baseline(el.font, el.fontSize, el.bold);
    const x = el.align === 'left' ? area.x : el.align === 'right' ? area.x + area.w : area.x + area.w / 2;
    return { k: 'text', font: el.font, size: el.fontSize, bold: el.bold, align: el.align, fill: textColor(el), x, lines: t.lines.map((s, i) => ({ s, y: y + base + i * t.lh })) };
  }

  // ---- builder ----
  LB.BUILDERS = {
    draw(el, rnd, out) {
      const p = el.points;
      if (el.fill && el.fill !== 'none' && p.length > 8 && LB.dist(p[0], p[p.length - 1]) < 24) {
        fillPrims(el, p.map((q, i) => [i ? 'L' : 'M', q[0], q[1]]).concat([['Z']]), rnd, out);
      }
      out.push({ k: 'path', d: LB.toD(ink(p, el.strokeWidth * 1.9, el.pressure)), fill: [el.stroke, 'line'] });
    },
    line(el, rnd, out) {
      const flat = LB.lineFlat(el), n = el.points.length;
      const clean = LB.linePath(el);
      if (n > 2 && el.fill && el.fill !== 'none' && LB.dist(el.points[0], el.points[n - 1]) < 1) fillPrims(el, clean.concat([['Z']]), rnd, out);
      let cmds = handDrawn(clean, el.sketch, rnd);
      if (el.text && !LB.isEditing(el.id)) {
        const b = LB.lineLabelBox(el);
        cmds = cutOut(cmds, b);
        if (cmds.length) out.push(strokePrim(el, cmds));
        out.push(textPrim({ ...el, align: 'center', vAlign: 'middle' }, b, b.t));
      } else if (LB.isEditing(el.id)) out.push(strokePrim(el, cutOut(cmds, LB.lineLabelBox(el))));
      else out.push(strokePrim(el, cmds));
      headPrims(el, el.startHead, flat[0], headDir(flat, false), rnd, out);
      headPrims(el, el.endHead, flat[flat.length - 1], headDir(flat, true), rnd, out);
    },
    text() {},
  };
  LB.isEditing = () => false; // replaced by the text editor

  const cache = new WeakMap();
  LB.build = (el) => {
    let out = cache.get(el);
    if (out) return out;
    out = [];
    const rnd = LB.rng(el.seed || 1), def = LB.SHAPES[el.type];
    if (LB.BUILDERS[el.type]) LB.BUILDERS[el.type](el, rnd, out);
    else if (def) {
      const cmds = def.path(el.w, el.h, el);
      fillPrims(el, cmds, rnd, out);
      if (el.stroke !== 'none') {
        out.push(strokePrim(el, handDrawn(cmds, el.sketch, rnd)));
        if (def.extra) out.push(strokePrim(el, handDrawn(def.extra(el.w, el.h, el), Math.min(1, el.sketch), rnd)));
      }
    }
    if (el.text && !LB.isLinear(el) && !LB.isEditing(el.id) && !LB.OWN_TEXT.has(el.type)) {
      const a = LB.textArea(el);
      if (a) out.push(textPrim(el, a, LB.layoutText(el.text, el.font, el.fontSize, el.type === 'text' && el.autoW !== false ? 0 : a.w, el.bold)));
    }
    cache.set(el, out);
    return out;
  };
  LB.dropCache = (el) => { if (el) cache.delete(el); };
  LB.handDrawn = handDrawn;
  LB.fillPrims = fillPrims;
  LB.strokePrim = strokePrim;
  LB.textPrim = textPrim;
  LB.ink = ink;

  // ---- drawing on a canvas ----
  const scalePath = (d, k) => { const q = new Path2D(); q.addPath(new Path2D(d), new DOMMatrix([k, 0, 0, k, 0, 0])); return q; };
  LB.paint = (ctx, el, theme, alpha) => {
    const prims = LB.build(el), op = ((el.opacity == null ? 100 : el.opacity) / 100) * (alpha == null ? 1 : alpha);
    ctx.save();
    if (LB.hasPoints(el)) ctx.translate(el.x, el.y);
    else {
      ctx.translate(el.x + el.w / 2, el.y + el.h / 2);
      if (el.angle) ctx.rotate(el.angle);
      ctx.translate(-el.w / 2, -el.h / 2);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const p of prims) {
      ctx.globalAlpha = op * (p.alpha == null ? 1 : p.alpha);
      if (p.k === 'path') {
        const path = p.p2d || (p.p2d = p.k2 ? scalePath(p.d, p.k2) : new Path2D(p.d));
        const f = p.fill && LB.color(p.fill[0], p.fill[1], theme), s = p.stroke && LB.color(p.stroke[0], p.stroke[1], theme);
        if (f) { ctx.fillStyle = f; ctx.fill(path); }
        if (s) { ctx.strokeStyle = s; ctx.lineWidth = p.width; ctx.setLineDash(p.dash || []); ctx.stroke(path); }
      } else if (p.k === 'text') {
        if (p.size * (ctx.getTransform().a || 1) < 2.5 && !el.angle) { // too small to read: draw it as grey lines
          ctx.fillStyle = LB.color(p.fill[0], p.fill[1], theme) || '#000'; ctx.globalAlpha = op * 0.35;
          for (const l of p.lines) { const w = l.s.length * p.size * 0.45, x = l.x == null ? p.x : l.x; ctx.fillRect(x - (p.align === 'center' ? w / 2 : p.align === 'right' ? w : 0), l.y - p.size * 0.5, w, p.size * 0.45); }
          continue;
        }
        ctx.fillStyle = LB.color(p.fill[0], p.fill[1], theme) || '#000';
        ctx.font = LB.fontCss(p.font, p.size, p.bold);
        ctx.textAlign = p.align; ctx.textBaseline = 'alphabetic';
        for (const l of p.lines) ctx.fillText(l.s, l.x == null ? p.x : l.x, l.y);
      } else if (p.k === 'image') LB.paintImage(ctx, p);
    }
    ctx.restore();
  };

  // ---- geometry of items ----
  LB.center = (el) => { const b = LB.localBox(el); return [b.x + b.w / 2, b.y + b.h / 2]; };
  const boxCache = new WeakMap();
  /** Box before rotation. */
  LB.localBox = (el) => {
    if (!LB.hasPoints(el)) return { x: el.x, y: el.y, w: el.w, h: el.h };
    let b = boxCache.get(el);
    if (!b) {
      const r = LB.boxOf(el.type === 'line' ? LB.lineFlat(el) : el.points);
      b = { x: r.x + el.x, y: r.y + el.y, w: r.w, h: r.h };
      boxCache.set(el, b);
    }
    return b;
  };
  LB.corners = (el) => {
    const b = LB.localBox(el), c = [b.x + b.w / 2, b.y + b.h / 2], a = LB.hasPoints(el) ? 0 : el.angle || 0;
    return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map((p) => LB.rotAbout(p, c, a));
  };
  LB.bounds = (el) => (el.angle && !LB.hasPoints(el) ? LB.boxOf(LB.corners(el)) : LB.localBox(el));
  /** Bounds plus everything that sticks out: line width, arrowheads, labels. */
  LB.paintBounds = (el) => {
    const b = LB.bounds(el), m = (el.strokeWidth || 0) * 2 + (el.type === 'line' ? 14 : 5);
    if (el.type === 'frame') return { x: b.x - 2, y: b.y - 30, w: b.w + 4, h: b.h + 32 };
    let r = { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m };
    if (el.text && (el.type === 'icon' || el.type === 'person') && !el.angle) {
      const a = LB.textArea(el), t = LB.layoutText(el.text, el.font, el.fontSize, a.w, el.bold);
      r = LB.joinBoxes([r, { x: el.x + a.x + (a.w - t.w) / 2, y: el.y + a.y, w: t.w, h: t.h }]);
    }
    if (el.type === 'line' && el.text) {
      const l = LB.lineLabelBox(el);
      r = LB.joinBoxes([r, { x: l.x + el.x, y: l.y + el.y, w: l.w, h: l.h }]);
    }
    return r;
  };
  const outlineCache = new WeakMap();
  /** Outline of a box-type item as world points. */
  LB.outline = (el) => {
    let o = outlineCache.get(el);
    if (o) return o;
    const def = LB.SHAPES[el.type];
    if (!def) o = LB.corners(el);
    else {
      const c = [el.x + el.w / 2, el.y + el.h / 2];
      o = (def.outline ? def.outline(el.w, el.h, el) : LB.flatten(def.path(el.w, el.h, el), 6)[0].pts).map((p) => LB.rotAbout([p[0] + el.x, p[1] + el.y], c, el.angle || 0));
    }
    outlineCache.set(el, o);
    return o;
  };
  /** 2 = clearly on the item, 1 = inside an empty shape, 0 = miss. */
  LB.hit = (el, p, tol) => {
    const b = LB.paintBounds(el);
    if (p[0] < b.x - tol || p[1] < b.y - tol || p[0] > b.x + b.w + tol || p[1] > b.y + b.h + tol) return 0;
    if (LB.HIT[el.type]) return LB.HIT[el.type](el, p, tol);
    if (LB.hasPoints(el)) {
      const q = [p[0] - el.x, p[1] - el.y];
      if (el.type === 'line' && el.text) {
        const l = LB.lineLabelBox(el);
        if (q[0] >= l.x && q[0] <= l.x + l.w && q[1] >= l.y && q[1] <= l.y + l.h) return 2;
      }
      return LB.polyDist(q, el.type === 'line' ? LB.lineFlat(el) : el.points) <= tol + el.strokeWidth ? 2 : 0;
    }
    const o = LB.outline(el);
    if (LB.inPoly(p, o)) {
      if (!LB.SHAPES[el.type] || (el.fill && el.fill !== 'none') || LB.SHAPES[el.type].solid) return 2;
      if (el.text) {
        const a = LB.textArea(el), t = LB.layoutText(el.text, el.font, el.fontSize, a.w, el.bold), c = LB.center(el);
        const q = LB.rotAbout(p, c, -(el.angle || 0));
        if (Math.abs(q[0] - c[0]) < t.w / 2 + 6 && Math.abs(q[1] - c[1]) < t.h / 2 + 6) return 2;
      }
      return LB.polyDist(p, o, true) <= tol + el.strokeWidth ? 2 : 1;
    }
    return LB.polyDist(p, o, true) <= tol + (el.strokeWidth || 0) / 2 ? 2 : 0;
  };

  // ---- changing items (each returns a new item) ----
  /** New size with one side or corner held still. hx/hy: 1 keeps left/top, -1 keeps right/bottom, 0 keeps the centre. */
  LB.resized = (el, w, h, hx, hy) => {
    const c = [el.x + el.w / 2, el.y + el.h / 2];
    const d = LB.rot((hx * (w - el.w)) / 2, (hy * (h - el.h)) / 2, el.angle || 0);
    return { ...el, w, h, x: c[0] + d[0] - w / 2, y: c[1] + d[1] - h / 2 };
  };
  LB.moved = (el, dx, dy) => ({ ...el, x: el.x + dx, y: el.y + dy });
  /** Keep a line's or stroke's x,y at its first point after its points change. */
  LB.withPoints = (el, abs) => {
    const o = abs[0];
    return { ...el, x: o[0], y: o[1], points: abs.map((p) => [p[0] - o[0], p[1] - o[1], ...p.slice(2)]) };
  };
  LB.absPoints = (el) => el.points.map((p) => [p[0] + el.x, p[1] + el.y, ...p.slice(2)]);
  LB.rotated = (el, c, a) => {
    if (LB.hasPoints(el)) return { ...LB.withPoints(el, LB.absPoints(el).map((p) => [...LB.rotAbout(p, c, a), ...p.slice(2)])), ctrl: undefined };
    const m = LB.rotAbout([el.x + el.w / 2, el.y + el.h / 2], c, a);
    let ang = ((el.angle || 0) + a) % (2 * Math.PI);
    if (Math.abs(ang) < 1e-4) ang = 0;
    return { ...el, x: m[0] - el.w / 2, y: m[1] - el.h / 2, angle: ang };
  };
  LB.scaled = (el, o, sx, sy) => {
    const f = (p) => [o[0] + (p[0] - o[0]) * sx, o[1] + (p[1] - o[1]) * sy];
    if (LB.hasPoints(el)) return { ...LB.withPoints(el, LB.absPoints(el).map((p) => [...f(p), ...p.slice(2)])), ctrl: undefined };
    const c = f([el.x + el.w / 2, el.y + el.h / 2]), w = el.w * sx, h = el.h * sy, out = { ...el, w, h, x: c[0] - w / 2, y: c[1] - h / 2 };
    if (el.fontSize) out.fontSize = Math.max(4, Math.round(el.fontSize * Math.min(sx, sy) * 10) / 10);
    return out;
  };
  /** Make the box fit its text: free text hugs it, shapes only ever grow taller. */
  LB.fitText = (el) => {
    if (LB.FIT[el.type]) return LB.FIT[el.type](el);
    if (el.type === 'text') {
      const auto = el.autoW !== false, t = LB.layoutText(el.text || ' ', el.font, el.fontSize, auto ? 0 : el.w, el.bold);
      const w = auto ? Math.max(8, Math.ceil(t.w) + 2) : el.w;
      return LB.resized(el, w, t.h, el.align === 'right' ? -1 : el.align === 'center' ? 0 : 1, 1);
    }
    if (!LB.isShape(el) || !el.text) return el;
    let h = el.h;
    for (let i = 0; i < 60; i++) {
      const a = LB.textArea({ ...el, h }), t = LB.layoutText(el.text, el.font, el.fontSize, a.w, el.bold);
      if (t.h <= a.h + 0.5) break;
      h += Math.max(4, t.h - a.h);
    }
    return h === el.h ? el : LB.resized(el, el.w, h, 0, 1);
  };
})();
