/* Loftboard formats: PDF, pictures that can be opened again, web pages, view links and .excalidraw import. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, h = LB.h;
  const enc = new TextEncoder(), dec = new TextDecoder(), say = (text, bad) => LB.emit('toast', { text, bad });
  const fileName = () => (S.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'board').slice(0, 80);
  const packed = (els) => JSON.stringify({ app: 'loftboard', format: 1, name: S.name, grid: S.grid, items: els, assets: S.assetsFor(els) });
  const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  // ---- PDF: one page per frame, or one page for the whole board ----
  const bytesOf = (url) => unb64(url.slice(url.indexOf(',') + 1));
  F.makePDF = (pages) => {
    const parts = [], at = []; let size = 0;
    const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (n, body) => { at[n] = size; put(n + ' 0 obj\n'); body.forEach(put); put('\nendobj\n'); };
    put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
    obj(2, [`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}] >>`]);
    pages.forEach((p, i) => {
      const n = 3 + i * 3, w = p.w.toFixed(2), t = p.h.toFixed(2), draw = `q ${w} 0 0 ${t} 0 0 cm /I Do Q`;
      obj(n, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${t}] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`]);
      obj(n + 1, [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`]);
      obj(n + 2, [`<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`, p.jpg, '\nendstream']);
    });
    const count = 3 + pages.length * 3, start = size;
    put(`xref\n0 ${count}\n0000000000 65535 f \n` + at.slice(1).map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  };
  F.pdfPages = (els, o) => {
    const frames = LB.frames().filter((f) => els.includes(f)), page = (items, box) => {
      const c = F.toCanvas(items, { theme: o.theme, bg: true, box, scale: Math.min(3, 3600 / Math.max(box.w, box.h)) });
      return { w: box.w * 0.75, h: box.h * 0.75, pw: c.width, ph: c.height, jpg: bytesOf(c.toDataURL('image/jpeg', 0.92)) };
    };
    return frames.length ? frames.map((f) => page(S.els.filter((e) => e.type !== 'frame' && LB.boxesTouch(LB.paintBounds(e), LB.bounds(f))), LB.bounds(f))) : [page(els, o.box || F.box(els, 30))];
  };
  F.exportPDF = async (els, o) => { try { await LB.picturesReady(S.els); F.download(F.makePDF(F.pdfPages(els, o)), fileName() + '.pdf'); say('PDF saved to your downloads'); } catch (e) { say('The PDF could not be made. ' + e.message, true); } };

  // ---- PNG and SVG that remember the board ----
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  F.wrapPng = async (blob, els) => {
    const png = new Uint8Array(await blob.arrayBuffer()), body = enc.encode('iTXtloftboard\0\0\0\0\0' + packed(els)), chunk = new Uint8Array(body.length + 8), v = new DataView(chunk.buffer);
    v.setUint32(0, body.length - 4); chunk.set(body, 4); v.setUint32(body.length + 4, crc(body));
    return new Blob([png.subarray(0, png.length - 12), chunk, png.subarray(png.length - 12)], { type: 'image/png' });
  };
  F.readPng = (b) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 8; i + 12 <= b.length;) { const n = v.getUint32(i), type = dec.decode(b.subarray(i + 4, i + 8)); if (type === 'iTXt' && dec.decode(b.subarray(i + 8, i + 17)) === 'loftboard') return dec.decode(b.subarray(i + 8 + 14, i + 8 + n)); i += n + 12; }
    return null;
  };
  F.svgMeta = (els) => `<metadata id="loftboard">${b64(enc.encode(packed(els)))}</metadata>`;
  F.importers.unshift(async (file) => {
    let text = null;
    if (/\.png$/i.test(file.name) || file.type === 'image/png') { text = F.readPng(new Uint8Array(await file.arrayBuffer())); if (!text) { await LB.addPictures([file]); return true; } }
    else if (/\.svg$/i.test(file.name)) { const m = /<metadata id="loftboard">([^<]+)</.exec(await file.text()); if (!m) { await LB.addPictures([new File([file], file.name, { type: 'image/svg+xml' })]); return true; } text = dec.decode(unb64(m[1])); }
    if (!text) return false;
    await F.openDoc(JSON.parse(text)); say('Opened ' + file.name); return true;
  });
  F.moreTypes += ',.png,.svg,.excalidraw';

  // ---- a web page anyone can open, zoom and pan ----
  F.exportHTML = async (els, o) => {
    await LB.picturesReady(els);
    const svg = F.toSVG(els, { ...o, bg: false }), html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${F.esc(S.name)}</title><style>html,body{margin:0;height:100%;overflow:hidden;background:${LB.BG[o.theme]};touch-action:none}svg{position:absolute;transform-origin:0 0;cursor:grab;user-select:none}</style>${svg}<script>(function(){var s=document.querySelector("svg"),b=s.viewBox.baseVal,W=innerWidth,H=innerHeight,z=Math.min(W/b.width,H/b.height,2)*.94,x=(W-b.width*z)/2,y=(H-b.height*z)/2,d=null;function p(){s.style.transform="translate("+x+"px,"+y+"px) scale("+z+")"}p();addEventListener("wheel",function(e){e.preventDefault();if(e.ctrlKey||e.metaKey){var k=Math.exp(-e.deltaY*.008),n=Math.max(.05,Math.min(12,z*k));x=e.clientX-(e.clientX-x)*n/z;y=e.clientY-(e.clientY-y)*n/z;z=n}else{x-=e.deltaX;y-=e.deltaY}p()},{passive:false});addEventListener("pointerdown",function(e){d=[e.clientX-x,e.clientY-y]});addEventListener("pointermove",function(e){if(d&&e.buttons){x=e.clientX-d[0];y=e.clientY-d[1];p()}})})()</` + 'script></html>';
    F.download(new Blob([html], { type: 'text/html' }), fileName() + '.html'); say('Web page saved to your downloads');
  };

  // ---- view links: the whole board is packed into the part of the address after #, which browsers never send to a server ----
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  F.makeLink = async (els) => {
    const z = await pipe(enc.encode(packed(els)), new CompressionStream('deflate-raw'));
    return location.href.split('#')[0] + '#board=' + b64(z).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  F.readLink = async (hash) => {
    const m = /^#board=([\w-]+)$/.exec(hash); if (!m) return null;
    return JSON.parse(dec.decode(await pipe(unb64(m[1].replace(/-/g, '+').replace(/_/g, '/')), new DecompressionStream('deflate-raw'))));
  };
  F.copyLink = async (els) => {
    try {
      const link = await F.makeLink(els);
      if (link.length > 200000) return say('This board is too big for a link, usually because of pictures. Send a file instead.', true);
      await navigator.clipboard.writeText(link);
      say(/^https:/.test(location.protocol) && location.hostname !== 'localhost' ? 'Link copied. Anyone with it can open a copy of this board.' : 'Link copied. It works on this computer; other people need Loftboard to be online first.');
    } catch (e) { say('The browser blocked copying the link.', true); }
  };

  // ---- .excalidraw files: reads the open JSON format, uses no Excalidraw code ----
  F.fromExcalidraw = (data) => {
    const src = data.elements.filter((e) => e && !e.isDeleted), byId = new Map(src.map((e) => [e.id, e])), files = data.files || {}, asset = {}, out = [];
    const HEAD = { arrow: 'arrow', triangle: 'triangle', triangle_outline: 'triangle', dot: 'dot', circle: 'dot', circle_outline: 'dot', bar: 'bar', diamond: 'diamond', diamond_outline: 'diamond', crowfoot_one: 'one', crowfoot_many: 'many', crowfoot_one_or_many: 'many' };
    const ink = (c) => (!c || c === 'transparent' ? 'none' : /^#(1e1e1e|000000|000)$/i.test(c) ? 'ink' : c), FONT = { 2: 'clean', 3: 'mono', 6: 'clean', 7: 'serif', 8: 'mono' };
    const words = (t) => ({ text: t.originalText || t.text || '', fontSize: t.fontSize, font: FONT[t.fontFamily] || 'hand', align: t.textAlign, vAlign: t.verticalAlign, textColor: ink(t.strokeColor) });
    for (const e of src) {
      const b = { id: S.okId(e.id) || LB.uid(), x: e.x, y: e.y, w: e.width, h: e.height, angle: e.angle || 0, seed: e.seed, stroke: ink(e.strokeColor), fill: ink(e.backgroundColor), fillStyle: { hachure: 'hatch', 'cross-hatch': 'cross', zigzag: 'hatch' }[e.fillStyle] || 'solid', strokeWidth: e.strokeWidth, strokeStyle: e.strokeStyle, sketch: Math.min(2, e.roughness == null ? 1 : e.roughness), corner: e.roundness ? 'round' : 'sharp', opacity: e.opacity, group: e.groupIds && e.groupIds.length ? e.groupIds[e.groupIds.length - 1] : undefined, link: e.link, locked: !!e.locked };
      const label = (e.boundElements || []).map((x) => x.type === 'text' && byId.get(x.id)).find(Boolean);
      if (label) Object.assign(b, words(label));
      if (e.type === 'rectangle') out.push({ ...b, type: 'rect' });
      else if (e.type === 'ellipse' || e.type === 'diamond') out.push({ ...b, type: e.type });
      else if (e.type === 'text') { if (!e.containerId || !byId.has(e.containerId)) out.push({ ...b, ...words(e), type: 'text', textColor: undefined, fill: 'none', autoW: e.autoResize !== false }); }
      else if (e.type === 'freedraw') out.push({ ...b, type: 'draw', points: e.points });
      else if (e.type === 'arrow' || e.type === 'line') out.push({ ...b, type: 'line', points: e.points, route: e.elbowed ? 'elbow' : e.roundness && e.points.length > 2 ? 'curve' : 'straight', startHead: HEAD[e.startArrowhead] || 'none', endHead: HEAD[e.endArrowhead] || 'none', from: e.startBinding && byId.has(e.startBinding.elementId) ? { id: e.startBinding.elementId } : undefined, to: e.endBinding && byId.has(e.endBinding.elementId) ? { id: e.endBinding.elementId } : undefined });
      else if (e.type === 'image' && files[e.fileId]) { const id = LB.uid(); asset[id] = files[e.fileId].dataURL; out.push({ ...b, type: 'image', src: id }); }
      else if (e.type === 'frame' || e.type === 'magicframe') out.unshift({ ...b, type: 'frame', text: e.name || 'Frame', order: out.filter((x) => x.type === 'frame').length + 1, font: 'clean', fontSize: 16, stroke: 'grey', fill: 'none' });
    }
    return { app: 'loftboard', name: 'Imported board', items: out, assets: asset };
  };
  F.importers.push(async (file, text) => {
    if (!/\.excalidraw$/i.test(file.name) && !/"type"\s*:\s*"excalidraw"/.test(text.slice(0, 400))) return false;
    let data; try { data = JSON.parse(text); } catch (e) { throw new Error(file.name + ' is damaged and cannot be read.'); }
    if (!Array.isArray(data.elements)) throw new Error(file.name + ' has no drawing in it.');
    const doc = F.fromExcalidraw(data); doc.name = file.name.replace(/\.[^.]+$/, '');
    await F.openDoc(doc); say('Opened ' + file.name); return true;
  });
  LB.exportButtons.push((els, st) => h('button', { class: 'btn', onclick: () => F.exportPDF(els(), st) }, 'Download PDF'), (els, st) => h('button', { class: 'btn', onclick: () => F.exportHTML(els(), st) }, 'Web page'), (els) => h('button', { class: 'btn', onclick: () => F.copyLink(els()) }, 'Copy link'));
})();
