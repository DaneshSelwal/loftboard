/* Loftboard files: open, save, export to PNG and SVG, and the clipboard. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  const F = (LB.files = {});
  const say = (text, bad) => LB.emit('toast', { text, bad });
  const safeName = () => (S.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'board').slice(0, 80);

  F.download = (blob, name) => {
    const url = URL.createObjectURL(blob), a = LB.h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  // ---- save and open ----
  let handle = null;
  LB.on('doc', () => { handle = null; });
  F.fileText = () => JSON.stringify({ ...S.toDoc(), assets: S.assetsFor(S.els) });
  F.askWhere = () => showSaveFilePicker({ suggestedName: safeName() + '.loft', types: [{ description: 'Loftboard file', accept: { 'application/json': ['.loft'] } }] });
  F.save = async (asNew) => {
    const blob = new Blob([F.fileText()], { type: 'application/json' }), A = LB.saving;
    if (A && A.file && A.state === 'ok' && !asNew) { await A.again(); if (A.state === 'ok') return say('Saved to ' + A.file.handle.name); }
    if (window.showSaveFilePicker) {
      try {
        if (!handle || asNew) handle = await F.askWhere();
        const w = await handle.createWritable();
        await w.write(blob); await w.close();
        const h = handle; return LB.emit('toast', { text: 'Saved to ' + h.name, action: A && A.canFile() && !A.file ? { label: 'Keep it up to date', run: () => A.follow(h) } : undefined });
      } catch (e) {
        if (e.name === 'AbortError') return;
        handle = null; // fall back to a normal download
      }
    }
    F.download(blob, safeName() + '.loft');
    say('Saved to your downloads');
  };
  F.pick = (accept, many) => new Promise((done) => {
    const i = LB.h('input', { type: 'file', accept, multiple: many });
    i.addEventListener('change', () => done([...i.files]));
    i.addEventListener('cancel', () => done([]));
    i.click();
  });
  F.importers = []; // each: (file, text) -> true when it handled the file
  F.openFile = async (file) => {
    try {
      const text = await file.text();
      for (const f of F.importers) if (await f(file, text)) return;
      await F.openDoc(JSON.parse(text));
      say('Opened ' + file.name);
    } catch (e) {
      say(e instanceof SyntaxError ? file.name + ' is not a Loftboard file, or it is damaged.' : e.message, true);
    }
  };
  F.open = async () => { const [f] = await F.pick('.loft,.json,application/json' + (F.moreTypes || '')); if (f) F.openFile(f); };

  // ---- export ----
  F.box = (els, pad) => {
    const b = LB.joinBoxes(els.map(LB.paintBounds));
    pad = pad == null ? 20 : pad;
    return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
  };
  F.toCanvas = (els, o) => {
    const b = o.box || F.box(els, o.pad), max = 12000;
    const k = Math.min(o.scale || 2, max / b.w, max / b.h);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.w * k)); c.height = Math.max(1, Math.round(b.h * k));
    const ctx = c.getContext('2d');
    if (o.bg) { ctx.fillStyle = LB.BG[o.theme]; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.scale(k, k); ctx.translate(-b.x, -b.y);
    for (const el of els) LB.paint(ctx, el, o.theme);
    return c;
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  F.esc = esc;
  const r2 = (n) => Math.round(n * 100) / 100;
  F.toSVG = (els, o) => {
    const b = o.box || F.box(els, o.pad), out = [], auto = o.theme === 'auto', vars = new Map();
    const col = (c, role) => {
      if (!auto) return LB.color(c, role, o.theme);
      const l = LB.color(c, role, 'light'), d = LB.color(c, role, 'dark');
      if (!l && !d) return null;
      if (l === d) return l;
      const name = '--lb-' + (String(c) + '-' + role).replace(/[^a-z0-9_-]/gi, '');
      if (!vars.has(name)) vars.set(name, [l || 'none', d || 'none']);
      return `var(${name})`;
    };
    for (const el of els) {
      const cx = el.w / 2, cy = el.h / 2, t = LB.hasPoints(el) ? `translate(${r2(el.x)} ${r2(el.y)})` : `translate(${r2(el.x)} ${r2(el.y)})` + (el.angle ? ` rotate(${r2((el.angle * 180) / Math.PI)} ${r2(cx)} ${r2(cy)})` : '');
      const parts = LB.build(el).map((p) => {
        const al = p.alpha != null && p.alpha !== 1 ? ` opacity="${p.alpha}"` : '';
        if (p.k === 'path') {
          const f = p.fill && col(p.fill[0], p.fill[1]), s = p.stroke && col(p.stroke[0], p.stroke[1]);
          return `<path${p.k2 ? ` transform="scale(${p.k2})"` : ''} d="${p.d}" fill="${esc(f || 'none')}"` + (s ? ` stroke="${esc(s)}" stroke-width="${r2(p.width / (p.k2 || 1))}"` + (p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : '') : '') + al + '/>';
        }
        if (p.k === 'text') {
          const anchor = { left: 'start', center: 'middle', right: 'end' }[p.align];
          const lines = p.lines.filter((l) => l.s).map((l) => `<text x="${r2(l.x == null ? p.x : l.x)}" y="${r2(l.y)}" xml:space="preserve">${esc(l.s)}</text>`).join('');
          return `<g font-family="${esc(LB.FONTS[p.font].css)}" font-size="${p.size}"${p.bold ? ' font-weight="600"' : ''} fill="${esc(col(p.fill[0], p.fill[1]) || '#000')}" text-anchor="${anchor}"${al}>${lines}</g>`;
        }
        if (p.k === 'image' && LB.svgImage) return LB.svgImage(p, esc);
        return '';
      }).join('');
      const g = `<g transform="${t}"${el.opacity != null && el.opacity < 100 ? ` opacity="${el.opacity / 100}"` : ''} stroke-linecap="round" stroke-linejoin="round">${parts}</g>`;
      out.push(el.link && /^https?:/i.test(el.link) ? `<a href="${esc(el.link)}" target="_blank">${g}</a>` : g);
    }
    let bgFill = '';
    if (o.bg) {
      if (auto) { vars.set('--lb-bg', [LB.BG.light, LB.BG.dark]); bgFill = 'var(--lb-bg)'; }
      else bgFill = LB.BG[o.theme];
    }
    const bg = o.bg ? `<rect x="${r2(b.x)}" y="${r2(b.y)}" width="${r2(b.w)}" height="${r2(b.h)}" fill="${bgFill}"/>` : '';
    const style = auto && vars.size ? `<style>:root{${[...vars].map(([k, [l]]) => `${k}:${l}`).join(';')}}@media (prefers-color-scheme:dark){:root{${[...vars].map(([k, [, d]]) => `${k}:${d}`).join(';')}}}</style>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r2(b.x)} ${r2(b.y)} ${r2(b.w)} ${r2(b.h)}" width="${r2(b.w)}" height="${r2(b.h)}">${o.meta || ''}${style}${bg}${out.join('')}</svg>`;
  };
  const toBlob = (c) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture is too big to make. Try a smaller size.'))), 'image/png'));
  F.wrapPng = async (blob) => blob;
  F.exportPNG = async (els, o) => { try { if (LB.picturesReady) await LB.picturesReady(els); let b = await toBlob(F.toCanvas(els, o)); if (o.keep) b = await F.wrapPng(b, els); F.download(b, safeName() + '.png'); say('PNG saved to your downloads'); } catch (e) { say(e.message, true); } };
  F.exportSVG = (els, o) => { F.download(new Blob([F.toSVG(els, { ...o, meta: o.keep ? F.svgMeta(els) : '' })], { type: 'image/svg+xml' }), safeName() + '.svg'); say('SVG saved to your downloads'); };
  F.copySVG = async (els, o) => {
    try {
      await navigator.clipboard.writeText(F.toSVG(els, { ...o, meta: o.keep ? F.svgMeta(els) : '' }));
      say('SVG copied');
    } catch (e) { say('The browser blocked copying the SVG. Use Download SVG instead.', true); }
  };
  F.copyPNG = async (els, o) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(F.toCanvas(els, o)) })]);
      say('Picture copied');
    } catch (e) { say('The browser blocked copying the picture. Use Download PNG instead.', true); }
  };

  // ---- clipboard ----
  let inner = null;
  const pack = () => {
    const ids = new Set(LB.withChildren ? LB.withChildren([...S.sel]) : S.sel), els = S.els.filter((e) => ids.has(e.id));
    return els.length ? { json: JSON.stringify({ app: 'loftboard', items: els, assets: S.assetsFor(els) }), text: els.map((e) => e.text).filter(Boolean).join('\n') } : null;
  };
  const inField = (e) => e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]');
  F.insert = (els, at, keepPlace) => {
    if (!els.length) return [];
    let dx = 0, dy = 0;
    if (!keepPlace) {
      const b = LB.joinBoxes(els.map(LB.bounds)), p = at || (LB.input.last ? R.toWorld(...LB.input.last) : R.toWorld(R.w / 2, R.h / 2));
      dx = p[0] - (b.x + b.w / 2); dy = p[1] - (b.y + b.h / 2);
    }
    const copies = S.cloneEls(els, dx, dy);
    S.set(S.els.concat(copies), copies.map((c) => c.id));
    S.commit(); S.setTool('select');
    return copies;
  };
  F.pasteText = (text, at) => {
    const p = at || (LB.input.last ? R.toWorld(...LB.input.last) : R.toWorld(R.w / 2, R.h / 2));
    let el = LB.make('text', { text: text.replace(/\r/g, '').slice(0, 20000) });
    if (LB.layoutText(el.text, el.font, el.fontSize).w > 520) el = { ...el, w: 520, autoW: false };
    el = LB.fitText(el);
    el.x = p[0] - el.w / 2; el.y = p[1] - el.h / 2;
    S.set(S.els.concat([el]), [el.id]); S.commit(); S.setTool('select');
  };
  F.copy = () => document.execCommand('copy');
  F.cut = () => document.execCommand('cut');
  F.pasteInner = (at) => { if (inner) F.insert(S.cleanAll(JSON.parse(inner).items), at); else say('Nothing copied yet. Use ' + (LB.isMac ? 'Cmd' : 'Ctrl') + '+V to paste from other apps.'); };
  const onCopy = (cut) => (e) => {
    if (inField(e) || String(getSelection())) return;
    const p = pack();
    if (!p) return;
    e.preventDefault();
    inner = p.json;
    e.clipboardData.setData('text/plain', p.text);
    e.clipboardData.setData('text/html', `<span data-loftboard="${encodeURIComponent(p.json)}">${esc(p.text)}</span>`);
    if (cut) LB.run('delete');
  };
  document.addEventListener('copy', onCopy(false));
  document.addEventListener('cut', onCopy(true));
  F.pasters = []; // each: (clipboardData) -> true when it handled the paste
  document.addEventListener('paste', (e) => {
    if (inField(e) || document.querySelector('dialog[open]')) return;
    const d = e.clipboardData, m = /data-loftboard="([^"]+)"/.exec(d.getData('text/html'));
    e.preventDefault();
    if (m) {
      try { const data = JSON.parse(decodeURIComponent(m[1])); S.takeAssets(data.assets); const els = S.cleanAll(data.items); if (els.length) { F.insert(els); return; } } catch (x) { /* treat it as plain text */ }
    }
    for (const f of F.pasters) if (f(d)) return;
    const t = d.getData('text/plain');
    if (t.trim()) F.pasteText(t);
  });
  F.droppers = [];
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    const files = [...(e.dataTransfer.files || [])], at = R.toWorld(e.clientX, e.clientY);
    for (const f of F.droppers) if (f(e, files, at)) return;
    if (files.length) F.openFile(files[0]);
  });
})();
