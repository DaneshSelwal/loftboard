/* Loftboard explaining tools: sticky notes, callouts, step badges, highlighter, laser, pictures, tables, code, frames, links. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, h = LB.h;
  const L = (LB.lateCommands = LB.lateCommands || []);
  LB.NEW = LB.NEW || {};
  const at = (e) => LB.pointAt(e);
  const centre = () => R.toWorld(R.w / 2, R.h / 2);
  const add = (el, under) => { S.set(under ? [el].concat(S.els) : S.els.concat([el]), [el.id]); S.commit(); S.setTool('select'); return el; };

  // ---- sticky note, callout, step badge ----
  LB.SHAPES.sticky = {
    name: 'Sticky note', size: [150, 150], solid: true, path: (w, h) => { const k = Math.min(20, w * 0.15, h * 0.15); return [['M', 0, 0], ['L', w, 0], ['L', w, h - k], ['L', w - k, h], ['L', 0, h], ['Z']]; },
    text: (w, h) => ({ x: 12, y: 10, w: w - 24, h: h - 24 }),
  };
  LB.NEW.sticky = () => ({ fill: S.style.fill !== 'none' ? S.style.fill : 'gold', fillStyle: 'solid', stroke: 'none', sketch: 0, strokeWidth: 1 });
  LB.BUILDERS.sticky = (el, rnd, out) => {
    const p = LB.SHAPES.sticky.path(el.w, el.h), k = Math.min(20, el.w * 0.15, el.h * 0.15), f = el.fill === 'none' ? 'gold' : el.fill;
    out.push({ k: 'path', d: LB.toD(p.map((c) => (c.length > 1 ? [c[0], c[1] + 2, c[2] + 4] : c))), fill: ['#0d2b2d', 'fill'], alpha: 0.13 });
    LB.fillPrims({ ...el, fill: f }, p, rnd, out);
    out.push({ k: 'path', d: LB.toD([['M', el.w, el.h - k], ['L', el.w - k, el.h - k], ['L', el.w - k, el.h], ['Z']]), fill: [f, 'line'], alpha: 0.35 });
    if (el.stroke !== 'none') out.push(LB.strokePrim(el, LB.handDrawn(p, el.sketch, rnd)));
  };
  const tailOf = (el) => el.tail || [0.18, 1.35];
  LB.SHAPES.callout = {
    name: 'Callout', size: [190, 80], corners: true, text: (w, h) => ({ x: 12, y: 8, w: w - 24, h: h - 16 }),
    path: (w, h, el) => {
      const t = [tailOf(el)[0] * w, tailOf(el)[1] * h], r = el.corner === 'round' ? Math.min(16, w / 4, h / 4) : 0;
      if (t[0] > 0 && t[0] < w && t[1] > 0 && t[1] < h) return LB.roundPath([[0, 0], [w, 0], [w, h], [0, h]], r);
      const c = [[0, 0], [w, 0], [w, h], [0, h]], d = [-t[1], t[0] - w, t[1] - h, -t[0]], s = d.indexOf(Math.max(...d)), a = c[s], b = c[(s + 1) % 4], len = LB.dist(a, b);
      const half = Math.min(13, len * 0.16), v = s % 2 ? (s === 1 ? t[1] : h - t[1]) : s === 0 ? t[0] : w - t[0], m = LB.clamp(v, r + half + 2, Math.max(r + half + 2, len - r - half - 2));
      const pts = [];
      for (let i = 0; i < 4; i++) { pts.push(c[i]); if (i === s) pts.push(LB.lerp(a, b, (m - half) / len), t, LB.lerp(a, b, (m + half) / len)); }
      // Round only the four box corners; the tail stays pointed.
      const out = [], n = pts.length;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        if (!r || !c.includes(p)) { out.push([out.length ? 'L' : 'M', ...p]); continue; }
        const q = pts[(i + n - 1) % n], u = pts[(i + 1) % n], e1 = LB.lerp(p, q, r / LB.dist(p, q)), e2 = LB.lerp(p, u, r / LB.dist(p, u)), k1 = LB.lerp(e1, p, 0.55), k2 = LB.lerp(e2, p, 0.55);
        out.push([out.length ? 'L' : 'M', ...e1], ['C', ...k1, ...k2, ...e2]);
      }
      return out.concat([['Z']]);
    },
  };
  LB.NEW.callout = () => ({ tail: [0.18, 1.35], fill: S.style.fill });
  LB.SHAPES.badge = { name: 'Step number', size: [44, 44], solid: true, stay: true, noGrow: true, path: (w, h) => LB.ellipsePath(w / 2, h / 2, w / 2, h / 2), text: (w, h) => ({ x: 0, y: 0, w, h }) };
  LB.NEW.badge = () => {
    const n = S.els.filter((e) => e.type === 'badge').map((e) => parseInt(e.text, 10)).filter(Number.isFinite);
    return { text: String((n.length ? Math.max(...n) : 0) + 1), keepRatio: true, font: 'clean', fontSize: 21, bold: true, stroke: S.style.stroke === 'ink' ? 'teal' : S.style.stroke, textColor: 'paper', align: 'center', vAlign: 'middle' };
  };
  LB.BUILDERS.badge = (el, rnd, out) => { out.push({ k: 'path', d: LB.toD(LB.SHAPES.badge.path(el.w, el.h)), fill: [el.stroke, 'line'] }); };
  LB.FIT.badge = (el) => ({ ...el, fontSize: Math.max(8, Math.round(Math.min(el.w, el.h) * (el.text.length > 2 ? 0.36 : 0.48))) });
  S.cleaners.callout = (el, raw) => { if (Array.isArray(raw.tail) && raw.tail.length === 2 && raw.tail.every(Number.isFinite)) el.tail = raw.tail.map((v) => LB.clamp(v, -20, 20)); return el; };

  R.extraHandles.callout = (el) => { const t = tailOf(el), p = LB.rotAbout([el.x + el.w * t[0], el.y + el.h * t[1]], LB.center(el), el.angle || 0); return [{ id: 'tail', p }]; };
  LB.HANDLE_DRAG.tail = () => {
    const start = S.els, el = S.selected()[0];
    return {
      move(ev) { const q = LB.rotAbout(at(ev), LB.center(el), -(el.angle || 0)); S.patch([el.id], { tail: [(q[0] - el.x) / el.w, (q[1] - el.y) / el.h] }); },
      up() { S.commit(); }, cancel() { S.set(start); },
    };
  };

  // ---- highlighter and laser ----
  LB.TOOLS.marker = (e) => LB.penTool(e, { marker: true, stroke: S.style.stroke === 'ink' || S.style.stroke === 'grey' ? 'gold' : S.style.stroke, strokeWidth: Math.max(2, S.style.strokeWidth) * 5 + 4, fill: 'none' });
  const pen = LB.BUILDERS.draw;
  LB.BUILDERS.draw = (el, rnd, out) => {
    if (!el.marker) return pen(el, rnd, out);
    const p = el.points.length > 1 ? el.points : [el.points[0], [el.points[0][0] + 0.1, el.points[0][1]]];
    out.push({ k: 'path', d: LB.toD(LB.smoothPath(p)), stroke: [el.stroke, 'marker'], width: el.strokeWidth, alpha: 0.5 });
  };
  const trails = [];
  LB.TOOLS.laser = (e) => {
    const t = [{ p: at(e), t: performance.now() }];
    trails.push(t); R.redrawTop();
    return { move(ev) { t.push({ p: at(ev), t: performance.now() }); R.redrawTop(); }, up() {}, cancel() {} };
  };
  R.overlays.push((ctx) => {
    if (!trails.length) return;
    const now = performance.now(), life = 1100;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#E5383B';
    for (const t of trails) {
      while (t.length && now - t[0].t > life) t.shift();
      for (let i = 1; i < t.length; i++) {
        const k = 1 - (now - t[i].t) / life, a = R.toScreen(t[i - 1].p), b = R.toScreen(t[i].p);
        ctx.globalAlpha = Math.max(0, k); ctx.lineWidth = 1.5 + 5 * k; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    for (let i = trails.length - 1; i >= 0; i--) if (!trails[i].length) trails.splice(i, 1);
    if (trails.length) requestAnimationFrame(R.redrawTop);
  });

  // ---- spotlight: dim everything but one area ----
  R.spot = null;
  LB.TOOLS.spotlight = (e) => {
    const a = at(e);
    R.spot = null; R.redrawTop();
    return { move(ev) { R.spot = LB.boxOf([a, at(ev)]); R.redrawTop(); }, up() { if (R.spot && (R.spot.w * S.view.z < 8 || R.spot.h * S.view.z < 8)) R.spot = null; R.redrawTop(); }, cancel() { R.spot = null; R.redrawTop(); } };
  };
  LB.on('tool', () => { if (R.spot && S.tool !== 'spotlight') { R.spot = null; R.redrawTop(); } });
  R.overlays.push((ctx) => {
    if (!R.spot) return;
    const p = R.toScreen([R.spot.x, R.spot.y]), z = S.view.z;
    ctx.save(); ctx.fillStyle = 'rgb(8 26 28 / .72)'; ctx.beginPath(); ctx.rect(0, 0, R.w, R.h); ctx.roundRect(p[0], p[1], R.spot.w * z, R.spot.h * z, 12); ctx.fill('evenodd'); ctx.restore();
  });

  // ---- pictures ----
  const pics = new Map();
  const picture = (id) => {
    let p = pics.get(id);
    if (!p && S.assets.has(id)) {
      const img = new Image();
      p = { img, ready: false };
      p.done = new Promise((ok) => { img.onload = () => { p.ready = true; ok(); R.redraw(); }; img.onerror = () => { p.bad = true; ok(); R.redraw(); }; });
      img.src = S.assets.get(id); pics.set(id, p);
    }
    return p;
  };
  LB.picturesReady = (els) => Promise.all(els.filter((e) => e.src).map((e) => { const p = picture(e.src); return p && p.done; }));
  LB.BUILDERS.image = (el, rnd, out) => { out.push({ k: 'image', src: el.src, w: el.w, h: el.h, r: el.corner === 'round' ? Math.min(12, el.w / 8, el.h / 8) : 0 }); };
  LB.paintImage = (ctx, p) => {
    const pic = picture(p.src);
    ctx.save(); ctx.beginPath(); ctx.roundRect(0, 0, p.w, p.h, p.r);
    if (pic && pic.ready) { ctx.clip(); ctx.drawImage(pic.img, 0, 0, p.w, p.h); }
    else { ctx.fillStyle = '#8aa3a155'; ctx.fill(); if (!pic || pic.bad) { ctx.fillStyle = '#5b6b6c'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Picture missing', p.w / 2, p.h / 2); } }
    ctx.restore();
  };
  let clipN = 0;
  LB.svgImage = (p, esc) => {
    const u = S.assets.get(p.src); if (!u) return '';
    const id = 'c' + ++clipN;
    return `<clipPath id="${id}"><rect width="${p.w}" height="${p.h}" rx="${p.r}"/></clipPath><image href="${esc(u)}" width="${p.w}" height="${p.h}" preserveAspectRatio="none" clip-path="url(#${id})"/>`;
  };
  S.cleaners.image = (el, raw) => { if (!S.okId(raw.src)) return null; el.src = raw.src; el.keepRatio = true; el.fill = 'none'; return el; };
  const toURL = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  /** Add picture files. Very large photos are made smaller so boards stay quick. */
  LB.addPictures = async (files, p) => {
    p = p || centre();
    const made = [];
    for (const f of files) {
      try {
        let url = await toURL(f);
        const img = new Image(); img.src = url; await img.decode();
        let w = img.naturalWidth || 400, t = img.naturalHeight || 300;
        const big = Math.max(w, t);
        if (f.type !== 'image/svg+xml' && (big > 2200 || f.size > 1.5e6)) {
          const k = Math.min(1, 2200 / big), c = document.createElement('canvas');
          c.width = Math.round(w * k); c.height = Math.round(t * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const small = c.toDataURL('image/webp', 0.88); if (small.length < url.length) url = small;
        }
        const k = Math.min(1, 480 / Math.max(w, t)); w *= k; t *= k;
        const el = LB.make('image', { w, h: t, angle: 0, src: S.addAsset(url), keepRatio: true, fill: 'none', corner: 'sharp', x: p[0] - w / 2 + made.length * 28, y: p[1] - t / 2 + made.length * 28 });
        made.push(el);
      } catch (e) { LB.emit('toast', { text: f.name + ' could not be opened as a picture.', bad: true }); }
    }
    if (made.length) { S.set(S.els.concat(made), made.map((e) => e.id)); S.commit(); S.setTool('select'); }
  };
  const isPic = (f) => /^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(f.type);
  F.pasters.push((d) => { const f = [...d.files].filter(isPic); if (!f.length) return false; LB.addPictures(f, LB.input.last && R.toWorld(...LB.input.last)); return true; });
  F.droppers.push((e, files, p) => { const f = files.filter(isPic); if (!f.length) return false; LB.addPictures(f, p); return true; });

  // ---- tables ----
  const PADX = 10, PADY = 7;
  LB.tableLayout = (el) => {
    const sum = el.cols.reduce((a, b) => a + b, 0), xs = [0], ys = [0];
    for (const c of el.cols) xs.push(xs[xs.length - 1] + (c / sum) * el.w);
    const need = el.cells.map((row, r) => Math.max(...row.map((t, c) => LB.layoutText(t || ' ', el.font, el.fontSize, Math.max(8, xs[c + 1] - xs[c] - 2 * PADX), el.bold || (el.header && r === 0)).h)) + 2 * PADY);
    const total = need.reduce((a, b) => a + b, 0), extra = Math.max(0, el.h - total) / need.length;
    for (const n of need) ys.push(ys[ys.length - 1] + n + extra);
    return { xs, ys, min: total };
  };
  LB.cellArea = (el, s) => { const { xs, ys } = LB.tableLayout(el); return { x: xs[s.c] + PADX, y: ys[s.r] + PADY, w: xs[s.c + 1] - xs[s.c] - 2 * PADX, h: ys[s.r + 1] - ys[s.r] - 2 * PADY }; };
  LB.cellAt = (el, p) => {
    const q = LB.rotAbout(p, LB.center(el), -(el.angle || 0)), { xs, ys } = LB.tableLayout(el), f = (list, v) => LB.clamp(list.findIndex((x, i) => i && v < x) - 1, 0, list.length - 2);
    return { c: q[0] - el.x >= el.w ? xs.length - 2 : f(xs, q[0] - el.x), r: q[1] - el.y >= el.h ? ys.length - 2 : f(ys, q[1] - el.y) };
  };
  LB.BUILDERS.table = (el, rnd, out) => {
    const { xs, ys } = LB.tableLayout(el), w = el.w, t = ys[ys.length - 1], r = el.corner === 'round' ? Math.min(12, ys[1] / 2.5) : 0, box = LB.roundPath([[0, 0], [w, 0], [w, t], [0, t]], r);
    LB.fillPrims(el, box, rnd, out);
    if (el.header) {
      const y = ys[1], k = 0.5523 * r;
      const top = r ? [['M', 0, y], ['L', 0, r], ['C', 0, r - k, r - k, 0, r, 0], ['L', w - r, 0], ['C', w - r + k, 0, w, r - k, w, r], ['L', w, y], ['Z']] : [['M', 0, 0], ['L', w, 0], ['L', w, y], ['L', 0, y], ['Z']];
      out.push({ k: 'path', d: LB.toD(top), fill: [el.stroke, 'fill'] });
    }
    const lines = [];
    for (let i = 1; i < xs.length - 1; i++) lines.push(['M', xs[i], 0], ['L', xs[i], t]);
    for (let i = 1; i < ys.length - 1; i++) lines.push(['M', 0, ys[i]], ['L', w, ys[i]]);
    out.push(LB.strokePrim(el, LB.handDrawn(box, el.sketch, rnd)));
    if (lines.length) out.push(LB.strokePrim({ ...el, strokeWidth: Math.max(1, el.strokeWidth * 0.6) }, LB.handDrawn(lines, Math.min(1, el.sketch), rnd)));
    const slot = LB.isEditing(el.id) && LB.editor.slot;
    el.cells.forEach((row, i) => row.forEach((s, c) => {
      if (!s || (slot && slot.r === i && slot.c === c)) return;
      const a = LB.cellArea(el, { r: i, c }), bold = el.bold || (el.header && i === 0);
      out.push(LB.textPrim({ ...el, bold, textColor: el.textColor || 'ink' }, a, LB.layoutText(s, el.font, el.fontSize, a.w, bold)));
    }));
  };
  LB.FIT.table = (el) => { const m = LB.tableLayout(el).min; return m > el.h + 0.5 ? LB.resized(el, el.w, m, 0, 1) : el; };
  S.cleaners.table = (el, raw) => {
    if (!Array.isArray(raw.cells) || !raw.cells.length || !Array.isArray(raw.cells[0]) || !raw.cells[0].length) return null;
    const n = Math.min(raw.cells[0].length, 40);
    el.cells = raw.cells.slice(0, 300).map((r) => Array.from({ length: n }, (_, i) => (Array.isArray(r) && typeof r[i] === 'string' ? r[i].slice(0, 5000) : '')));
    el.cols = Array.from({ length: n }, (_, i) => (Array.isArray(raw.cols) ? S.num(raw.cols[i], 1, 0.01, 1e5) : 1));
    el.header = !!raw.header; el.text = '';
    return LB.FIT.table(el);
  };
  R.extraHandles.table = (el) => { const { xs } = LB.tableLayout(el); return xs.slice(1, -1).map((x, i) => ({ id: 'col', i, p: LB.rotAbout([el.x + x, el.y - 6 / S.view.z], LB.center(el), el.angle || 0) })); };
  LB.HANDLE_DRAG.col = (e, k) => {
    const start = S.els, el = S.selected()[0], a = at(e), { xs } = LB.tableLayout(el), w = xs.slice(1).map((x, i) => x - xs[i]);
    return {
      move(ev) {
        const b = at(ev), d = LB.clamp(LB.rot(b[0] - a[0], b[1] - a[1], -(el.angle || 0))[0], 30 - w[k.i], w[k.i + 1] - 30), cols = w.slice();
        cols[k.i] += d; cols[k.i + 1] -= d;
        S.patch([el.id], () => LB.FIT.table({ ...el, cols }));
      },
      up() { S.commit(); }, cancel() { S.set(start); },
    };
  };
  LB.newTable = (rows, p, more) => {
    p = p || centre();
    const n = rows[0].length, el = LB.make('table', { w: Math.min(900, 140 * n), h: 38 * rows.length, angle: 0, cells: rows, cols: Array(n).fill(1), header: true, fontSize: Math.min(S.style.fontSize, 20), align: 'left', vAlign: 'middle', stroke: S.style.stroke, corner: 'round', ...more });
    const f = LB.FIT.table(el);
    return add({ ...f, x: p[0] - f.w / 2, y: p[1] - f.h / 2 });
  };
  const editTable = (how) => () => {
    S.patch([...S.sel], (el) => {
      if (el.type !== 'table') return el;
      let cells = el.cells, cols = el.cols, w = el.w, t = el.h;
      if (how === 'row+') { cells = cells.concat([cols.map(() => '')]); t += LB.tableLayout(el).ys[1]; }
      if (how === 'row-' && cells.length > 1) { const y = LB.tableLayout(el).ys; t -= y[y.length - 1] - y[y.length - 2]; cells = cells.slice(0, -1); }
      if (how === 'col+') { const avg = cols.reduce((a, b) => a + b, 0) / cols.length; cells = cells.map((r) => r.concat([''])); cols = cols.concat([avg]); w += el.w / el.cols.length; }
      if (how === 'col-' && cols.length > 1) { w -= (cols[cols.length - 1] / cols.reduce((a, b) => a + b, 0)) * w; cells = cells.map((r) => r.slice(0, -1)); cols = cols.slice(0, -1); }
      if (how === 'header') return { ...el, header: !el.header };
      return LB.FIT.table(LB.resized({ ...el, cells, cols }, w, Math.max(10, t), 1, 1));
    });
    S.commit();
  };
  // Pasting cells copied from a spreadsheet makes a table.
  F.pasters.push((d) => {
    const t = d.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '');
    if (!t.includes('\t')) return false;
    const rows = t.split('\n').slice(0, 300).map((r) => r.split('\t').slice(0, 40)), n = Math.max(...rows.map((r) => r.length));
    LB.newTable(rows.map((r) => r.concat(Array(n - r.length).fill(''))), LB.input.last && R.toWorld(...LB.input.last));
    return true;
  });

  // ---- code blocks ----
  const WORDS = new Set(('abstract and as async await begin bool boolean break case catch char class const continue def default del delete do double elif else elseif end enum except export extends extern false False final finally float fn for foreach from func function global go if impl implements import in include instanceof int interface is lambda let long loop match mod module mut namespace new nil None not null of or package pass private protected public pub raise return select self short static string struct super switch then this throw throws trait true True try type typedef typeof undefined union unless until use using var void when where while with yield ' +
    'SELECT FROM WHERE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER HAVING LIMIT INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP INDEX AND OR NOT NULL AS DISTINCT').split(' '));
  const CODE = { base: '#DCE8E5', word: '#F2C45A', str: '#93D9AA', num: '#93C9F2', note: '#86A19E', call: '#EFB0CB' };
  const TOKEN = /(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|(?:^|(?<=\s))#(?![0-9a-fA-F]{3,8}\b)[^\n]*|--\s[^\n]*|<!--[\s\S]*?(?:-->|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\.|[^`\\])*`?)|(\b\d[\w.]*\b)|([A-Za-z_$][\w$]*)/gm;
  LB.colourCode = (text) => {
    const out = []; let last = 0;
    for (const m of text.matchAll(TOKEN)) {
      const kind = m[1] ? 'note' : m[2] ? 'str' : m[3] ? 'num' : WORDS.has(m[4]) ? 'word' : /^\s*\(/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 4)) ? 'call' : null;
      if (!kind) continue;
      if (m.index > last) out.push([text.slice(last, m.index), 'base']);
      out.push([m[0], kind]); last = m.index + m[0].length;
    }
    if (last < text.length) out.push([text.slice(last), 'base']);
    return out;
  };
  const detab = (t) => t.replace(/\t/g, '  ');
  LB.AREA.code = (el) => ({ x: 16, y: 13, w: el.w - 32, h: el.h - 26 });
  LB.BUILDERS.code = (el, rnd, out) => {
    out.push({ k: 'path', d: LB.toD(LB.roundPath([[0, 0], [el.w, 0], [el.w, el.h], [0, el.h]], 10)), fill: ['#17302F', 'fill'], stroke: ['#2F5452', 'line'], width: 1 });
    if (LB.isEditing(el.id)) return;
    const base = LB.baseline('mono', el.fontSize), lh = el.fontSize * LB.LINE, by = {};
    let x = 16, y = 13 + base;
    for (const [s, kind] of LB.colourCode(detab(el.text || ' '))) {
      s.split('\n').forEach((part, i) => {
        if (i) { x = 16; y += lh; }
        if (part.trim()) (by[kind] = by[kind] || []).push({ s: part, x, y });
        x += LB.measure(part, 'mono', el.fontSize);
      });
    }
    for (const k in by) out.push({ k: 'text', font: 'mono', size: el.fontSize, align: 'left', fill: [CODE[k], 'line'], x: 0, lines: by[k] });
  };
  LB.OWN_TEXT.add('code'); LB.OWN_TEXT.add('table');
  LB.FIT.code = (el) => { const t = LB.layoutText(detab(el.text || ' '), 'mono', el.fontSize); return LB.resized({ ...el, font: 'mono' }, Math.max(140, Math.ceil(t.w) + 33), t.h + 26, 1, 1); };
  S.cleaners.code = (el) => { el.font = 'mono'; el.align = 'left'; el.textColor = CODE.base; return el; };
  LB.newCode = (text, p) => { p = p || centre(); let el = LB.FIT.code(LB.make('code', { w: 200, h: 60, angle: 0, text, font: 'mono', fontSize: 16, align: 'left', vAlign: 'top', textColor: CODE.base, fill: 'none' })); return add({ ...el, x: p[0] - el.w / 2, y: p[1] - el.h / 2 }); };
  LB.onResize = (el, out, hx, hy) => {
    if (el.type === 'code') { const size = LB.clamp(Math.round(el.fontSize * Math.max(out.w / el.w, out.h / el.h) * 10) / 10, 6, 120), f = LB.FIT.code({ ...el, fontSize: size }); return LB.resized({ ...el, fontSize: size }, f.w, f.h, hx, hy); }
    if (el.type === 'badge') return LB.FIT.badge(out);
    return out;
  };

  // ---- frames: named areas that double as slides ----
  LB.frames = () => S.els.filter((e) => e.type === 'frame').sort((a, b) => a.order - b.order);
  LB.AREA.frame = (el) => ({ x: 2, y: -27, w: Math.max(el.w, 60), h: 24 });
  LB.FIT.frame = (el) => el;
  LB.BUILDERS.frame = (el, rnd, out) => { out.push({ k: 'path', d: LB.toD(LB.roundPath([[0, 0], [el.w, 0], [el.w, el.h], [0, el.h]], 6)), fill: ['paper', 'fill'], stroke: ['grey', 'line'], width: 1 }); };
  LB.HIT.frame = (el, p, tol) => {
    const q = [p[0] - el.x, p[1] - el.y], t = LB.measure(el.text, el.font, el.fontSize, el.bold) + 8;
    if (q[0] >= 0 && q[0] <= t && q[1] >= -28 && q[1] <= 0) return 2;
    if (q[0] < -tol || q[1] < -tol || q[0] > el.w + tol || q[1] > el.h + tol) return 0;
    return Math.min(Math.abs(q[0]), Math.abs(q[1]), Math.abs(el.w - q[0]), Math.abs(el.h - q[1])) <= tol ? 2 : 1;
  };
  LB.framed = (f) => S.els.filter((e) => e.id !== f.id && e.type !== 'frame' && LB.boxInside(LB.bounds(e), LB.bounds(f)));
  LB.childrenOf = (set) => { for (const id of [...set]) { const f = S.get(id); if (f && f.type === 'frame') for (const e of LB.framed(f)) set.add(e.id); } };
  S.cleaners.frame = (el, raw) => { el.order = S.num(raw.order, 0); el.noBind = el.noRotate = true; el.angle = 0; el.align = 'left'; return el; };
  LB.TOOLS.frame = (e) => {
    const start = S.els, a = at(e), n = LB.frames().length + 1;
    const el = LB.make('frame', { angle: 0, noBind: true, noRotate: true, order: Math.max(0, ...LB.frames().map((f) => f.order)) + 1, text: 'Frame ' + n, font: 'clean', fontSize: 16, bold: true, align: 'left', stroke: 'grey', fill: 'none', opacity: 100 });
    const put = (b) => S.set([{ ...el, ...b }].concat(start), [el.id]);
    let on = false;
    return {
      move(ev) { const b = LB.boxOf([a, at(ev)]); if (b.w * S.view.z < 12) return; on = true; if (ev.shiftKey) b.h = (b.w * 9) / 16; put(b); },
      up() {
        if (!on) {
          // A click frames the selection if there is one, or makes a 16:9 slide.
          put({ x: a[0] - 480, y: a[1] - 270, w: 960, h: 540 });
        }
        S.commit(); S.setTool('select');
      },
      cancel() { S.set(start, []); },
    };
  };
  const moveFrame = (d) => () => {
    const list = LB.frames(), i = list.findIndex((f) => S.sel.has(f.id)), j = i + d;
    if (!list[j]) return;
    [list[i], list[j]] = [list[j], list[i]];
    S.patch(list.map((f) => f.id), (f) => ({ ...f, order: list.findIndex((x) => x.id === f.id) + 1 })); S.commit();
  };

  // ---- links ----
  LB.okLink = (v) => (typeof v !== 'string' ? null : /^frame:[\w-]{1,64}$/.test(v) || /^(https?:\/\/|mailto:)\S+$/i.test(v) ? v.slice(0, 2000) : null);
  LB.follow = (link) => {
    if (!LB.okLink(link)) return;
    if (link.startsWith('frame:')) {
      const f = S.get(link.slice(6));
      if (!f) return LB.emit('toast', { text: 'The frame this links to is gone.', bad: true });
      if (R.presenting) LB.present.to(f.id); else R.glide(R.fitBox(LB.bounds(f), 60, 4));
    } else window.open(link, '_blank', 'noopener,noreferrer');
  };
  const linkSpot = (el) => { const b = LB.bounds(el), p = R.toScreen([b.x + b.w, b.y]); return [p[0] - 4, p[1] + 4]; };
  R.overlays.push((ctx) => {
    if (R.presenting) return;
    const seen = R.visible();
    for (const el of S.els) {
      if (!el.link || !LB.boxesTouch(LB.bounds(el), seen)) continue;
      const [x, y] = linkSpot(el);
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = S.theme === 'dark' ? '#4FC3D9' : '#0A6E8A'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill();
      ctx.strokeStyle = S.theme === 'dark' ? '#172423' : '#fff'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-3, 3); ctx.lineTo(3, -3); ctx.moveTo(-1, -3); ctx.lineTo(3, -3); ctx.lineTo(3, 1); ctx.stroke(); ctx.restore();
    }
  });
  LB.input.filter = (e) => {
    if (S.tool !== 'select' || e.shiftKey) return false;
    const el = S.els.find((x) => x.link && Math.hypot(linkSpot(x)[0] - e.clientX, linkSpot(x)[1] - e.clientY) < 11);
    if (!el) return false;
    LB.follow(el.link); return true;
  };

  // ---- table and code editing details ----
  LB.onDouble = (hit, p) => {
    if (!hit || hit.el.type !== 'table' || hit.el.locked) return false;
    S.select([hit.el.id]); LB.editor.open(hit.el.id, false, LB.cellAt(hit.el, p)); return true;
  };
  LB.editor.keyHooks.push((e, el, box) => {
    if (e.key !== 'Tab') return false;
    if (el.type === 'code') { box.setRangeText('  ', box.selectionStart, box.selectionEnd, 'end'); box.dispatchEvent(new Event('input')); return true; }
    if (el.type !== 'table') return false;
    let { r, c } = LB.editor.slot; const n = el.cols.length;
    c += e.shiftKey ? -1 : 1;
    if (c >= n) { c = 0; r++; } if (c < 0) { c = n - 1; r--; }
    if (r < 0) return true;
    LB.editor.close();
    if (r >= el.cells.length) editTable('row+')();
    LB.editor.open(el.id, false, { r, c }); return true;
  });

  const sel1 = (t) => () => S.sel.size === 1 && S.selected()[0].type === t;
  L.push(['tool-sticky', 'Sticky note', () => S.setTool('sticky'), { keys: ['n'], icon: 'sticky', group: 'Tools' }],
    ['tool-marker', 'Highlighter', () => S.setTool('marker'), { keys: ['m'], icon: 'marker', group: 'Tools' }],
    ['tool-callout', 'Callout', () => S.setTool('callout'), { keys: ['c'], icon: 'callout', group: 'Tools' }],
    ['tool-badge', 'Step number', () => S.setTool('badge'), { keys: ['b'], icon: 'badge', group: 'Tools' }],
    ['tool-frame', 'Frame or slide', () => S.setTool('frame'), { keys: ['f'], icon: 'frame', group: 'Tools' }],
    ['add-picture', 'Picture', async () => { const f = await F.pick('image/png,image/jpeg,image/webp,image/gif,image/svg+xml', true); if (f.length) LB.addPictures(f); }, { keys: ['i'], icon: 'image', group: 'Tools' }],
    ['add-table', 'Table', () => { const el = LB.newTable([['Name', 'Value', 'Note'], ['', '', ''], ['', '', '']]); LB.editor.open(el.id, false, { r: 0, c: 0 }); }, { keys: ['shift+t'], icon: 'table', group: 'Tools' }],
    ['add-code', 'Code block', () => { const el = LB.newCode('function hello(name) {\n  return "Hello " + name;\n}'); LB.editor.open(el.id); }, { keys: ['shift+c'], icon: 'code', group: 'Tools' }],
    ['tool-laser', 'Laser pointer', () => S.setTool('laser'), { keys: ['k'], icon: 'laser', group: 'Tools' }],
    ['tool-spotlight', 'Spotlight', () => S.setTool('spotlight'), { keys: ['shift+l'], icon: 'spotlight', group: 'Tools' }],
    ['frame-selection', 'Put a frame around this', () => {
      const b = LB.joinBoxes(S.selected().map(LB.paintBounds)), n = LB.frames().length + 1;
      add(LB.make('frame', { x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 80, angle: 0, noBind: true, noRotate: true, order: n, text: 'Frame ' + n, font: 'clean', fontSize: 16, bold: true, align: 'left', stroke: 'grey', fill: 'none', opacity: 100 }), true);
    }, { keys: ['shift+f'], icon: 'frame', group: 'Arrange', when: () => S.sel.size > 0 && !S.selected().some((e) => e.type === 'frame') }],
    ['frame-earlier', 'Show this slide earlier', moveFrame(-1), { icon: 'up', group: 'Slides', when: sel1('frame') }],
    ['frame-later', 'Show this slide later', moveFrame(1), { icon: 'down', group: 'Slides', when: sel1('frame') }],
    ...[['row+', 'Add row'], ['row-', 'Remove last row'], ['col+', 'Add column'], ['col-', 'Remove last column'], ['header', 'Header row on or off']].map(([k, n]) => ['table-' + k, n, editTable(k), { group: 'Table', when: () => S.selected().some((e) => e.type === 'table') }]));

  // ---- style panel extras ----
  LB.panelSections.push((kinds, els, get, sec) => els.length && kinds.size === 1 && kinds.has('table') && sec('Table', h('div', { class: 'pair' }, [['row+', '+ Row'], ['row-', '− Row'], ['col+', '+ Column'], ['col-', '− Column']].map(([k, t]) => h('button', { class: 'btn slim', 'data-k': k, onclick: editTable(k) }, t))), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!get('header'), onchange: editTable('header') }), 'Header row')));
  LB.panelSections.push((kinds, els, get, sec) => {
    if (els.length !== 1 || els[0].type !== 'frame') return null;
    const list = LB.frames(), i = list.findIndex((f) => f.id === els[0].id);
    return sec('Slide ' + (i + 1) + ' of ' + list.length, h('div', { class: 'pair' }, h('button', { class: 'btn slim', disabled: i === 0, 'data-k': 'fe', onclick: moveFrame(-1) }, 'Earlier'), h('button', { class: 'btn slim', disabled: i === list.length - 1, 'data-k': 'fl', onclick: moveFrame(1) }, 'Later')), h('button', { class: 'btn', onclick: () => LB.present.start(els[0].id) }, 'Present from here'));
  });
  LB.panelSections.push((kinds, els, get, sec) => {
    if (els.length !== 1 || els[0].type === 'frame') return null;
    const el = els[0], frames = LB.frames(), set = (v) => { S.patch([el.id], (e) => { const o = { ...e }; if (v) o.link = v; else delete o.link; return o; }); S.commit(); };
    const url = h('input', { type: 'url', placeholder: 'https://', 'aria-label': 'Link address', 'data-k': 'link', value: el.link && !el.link.startsWith('frame:') ? el.link : '' });
    url.addEventListener('change', () => {
      let v = url.value.trim();
      if (v && !/^[a-z]+:/i.test(v)) v = 'https://' + v;
      if (v && !LB.okLink(v)) return LB.emit('toast', { text: 'Links must start with https://, http:// or mailto:', bad: true });
      set(v);
    });
    url.addEventListener('keydown', (e) => { if (e.key === 'Enter') url.blur(); });
    const pick = frames.length ? h('select', { 'aria-label': 'Link to a frame', 'data-k': 'linkf' }, h('option', { value: '' }, 'Or go to a frame'), frames.map((f) => h('option', { value: 'frame:' + f.id }, f.text))) : null;
    if (pick) { pick.value = el.link && el.link.startsWith('frame:') ? el.link : ''; pick.addEventListener('change', () => set(pick.value)); }
    return h('details', { class: 'swap', open: !!el.link }, h('summary', {}, 'Link'), h('div', { class: 'stack' }, url, pick));
  });
})();
