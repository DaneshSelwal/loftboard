/* Loftboard navigation: interactive minimap and board outline panel. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, h = LB.h, L = LB.lateCommands;
  const N = (LB.nav = { outlineOpen: false });
  const W = 204, H = 136;

  const textOf = (e) => (LB.itemText ? LB.itemText(e) : !e ? '' : e.type === 'table' ? (Array.isArray(e.cells) ? e.cells.flat().filter(Boolean).join(', ') : '') : e.text || '');
  const TYPE_NAMES = {
    rect: 'Rectangle', ellipse: 'Ellipse', diamond: 'Diamond', pill: 'Start / End', data: 'Data',
    database: 'Database', document: 'Document', process: 'Subprocess', hexagon: 'Hexagon',
    triangle: 'Triangle', cloud: 'Cloud', person: 'Person', star: 'Star',
    sticky: 'Sticky note', callout: 'Callout', badge: 'Step badge', table: 'Table',
    code: 'Code', image: 'Picture', line: 'Line', draw: 'Drawing', text: 'Text',
    frame: 'Frame', comment: 'Comment',
  };
  const itemIcon = (e) => {
    if (e.type === 'line') return (e.endHead && e.endHead !== 'none') || (e.startHead && e.startHead !== 'none') ? 'arrow' : 'line';
    if (e.type === 'draw') return e.marker ? 'marker' : 'pen';
    if (['frame', 'sticky', 'callout', 'badge', 'table', 'code', 'image', 'comment', 'text'].includes(e.type)) return e.type;
    if (e.type === 'rect' || e.type === 'ellipse' || e.type === 'diamond') return e.type;
    return LB.SHAPES && LB.SHAPES[e.type] ? 'rect' : 'more';
  };
  const itemLabel = (e, fallbackIndex) => {
    const t = textOf(e).replace(/\s+/g, ' ').trim();
    if (t) return t.slice(0, 80);
    if (e.type === 'frame') return 'Frame ' + (e.order || fallbackIndex || 1);
    if (e.type === 'line') return (e.endHead && e.endHead !== 'none') || (e.startHead && e.startHead !== 'none') ? 'Arrow' : 'Line';
    return TYPE_NAMES[e.type] || 'Item';
  };

  /** World box shown inside the minimap, covering all items and the visible viewport. */
  N.mapBox = (els, vis) => {
    const boxes = (els || []).map(LB.bounds);
    if (vis && vis.w > 0 && vis.h > 0) boxes.push(vis);
    const raw = boxes.length ? LB.joinBoxes(boxes) : { x: 0, y: 0, w: 1000, h: 650 };
    const pad = Math.max(120, Math.max(raw.w, raw.h) * 0.08);
    let x = raw.x - pad, y = raw.y - pad, w = raw.w + 2 * pad, h2 = raw.h + 2 * pad;
    if (w < 1000) { x -= (1000 - w) / 2; w = 1000; }
    if (h2 < 650) { y -= (650 - h2) / 2; h2 = 650; }
    return { x, y, w, h: h2 };
  };

  const slideOrder = (els) => els.filter((e) => e.type === 'frame').sort((a, b) => (a.order || 0) - (b.order || 0) || a.y - b.y || a.x - b.x);
  /** Ordered entries for the outline panel: frames first, then items topmost-first. top and bottom: the ends of each part. */
  N.outlineItems = (els) => {
    const list = Array.isArray(els) ? els : [];
    const frames = slideOrder(list);
    const rest = list.filter((e) => e.type !== 'frame');
    const out = frames.map((f, idx) => {
      const fb = LB.bounds(f);
      let count = 0;
      for (const e of rest) if (LB.boxInside(LB.bounds(e), fb)) count++;
      return { id: f.id, kind: 'frame', label: itemLabel(f, idx + 1), icon: 'frame', locked: !!f.locked, group: f.group || null, order: f.order || idx + 1, count, top: idx === 0, bottom: idx === frames.length - 1 };
    });
    for (let i = rest.length - 1; i >= 0; i--) {
      const e = rest[i];
      out.push({ id: e.id, kind: e.type, label: itemLabel(e), icon: itemIcon(e), locked: !!e.locked, group: e.group || null, order: null, count: 0, top: i === rest.length - 1, bottom: i === 0 });
    }
    return out;
  };

  let mapBoxEl = null, mapCanvas = null, mapCtx = null, mapQueued = false, lastMap = null, dragMap = null;
  let outlineEl = null, filterIn = null, listEl = null, countEl = null, filterText = '';
  let rows = new Map(), marked = new Set(), shownNow = '', outlineTimer = 0, outlineSince = 0;

  const syncButtons = () => {
    const mb = document.getElementById('minimap-btn');
    if (mb) mb.setAttribute('aria-pressed', String(!!S.minimap));
    const ob = document.getElementById('outline-btn');
    if (ob) ob.setAttribute('aria-pressed', String(N.outlineOpen));
    document.body.classList.toggle('with-minimap', !!S.minimap); // the style panel leaves room for it
  };

  const computeTransform = (box) => {
    const scale = Math.min((W - 12) / box.w, (H - 12) / box.h);
    return { box, scale, ox: (W - box.w * scale) / 2, oy: (H - box.h * scale) / 2 };
  };

  const drawMinimap = () => {
    mapQueued = false;
    if (!mapBoxEl || !S.minimap || !mapCtx) return;
    const dpr = window.devicePixelRatio || 1;
    if (mapCanvas.width !== Math.round(W * dpr) || mapCanvas.height !== Math.round(H * dpr)) {
      mapCanvas.width = Math.round(W * dpr);
      mapCanvas.height = Math.round(H * dpr);
    }
    const vis = R.visible();
    const t = dragMap || computeTransform(N.mapBox(S.els, vis));
    lastMap = t;
    const ctx = mapCtx, dark = S.theme === 'dark';
    const sx = (wx) => t.ox + (wx - t.box.x) * t.scale;
    const sy = (wy) => t.oy + (wy - t.box.y) * t.scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = LB.BG[S.theme] || (dark ? '#172423' : '#F9FBFA');
    ctx.fillRect(0, 0, W, H);

    const mark = dark ? '#4FC3D9' : '#0A6E8A';
    const defStroke = dark ? '#9DADAD' : '#5B6B6C';
    const els = S.els;
    const step = els.length > 2500 ? Math.ceil(els.length / 2500) : 1;
    for (let i = 0; i < els.length; i += step) {
      const e = els[i];
      const sel = S.sel.has(e.id);
      if (e.type === 'frame') {
        ctx.strokeStyle = sel ? mark : (dark ? '#4F6C6A' : '#9EB0AE');
        ctx.lineWidth = sel ? 1.5 : 1;
        ctx.strokeRect(sx(e.x), sy(e.y), Math.max(2, e.w * t.scale), Math.max(2, e.h * t.scale));
        continue;
      }
      if (e.type === 'line' || e.type === 'draw') {
        const pts = LB.absPoints(e);
        if (pts.length < 2) continue;
        ctx.strokeStyle = sel ? mark : (LB.color(e.stroke, 'line', S.theme) || defStroke);
        ctx.lineWidth = sel ? 1.4 : 1;
        ctx.beginPath();
        ctx.moveTo(sx(pts[0][0]), sy(pts[0][1]));
        const pStep = pts.length > 16 ? Math.ceil(pts.length / 16) : 1;
        for (let j = pStep; j < pts.length; j += pStep) ctx.lineTo(sx(pts[j][0]), sy(pts[j][1]));
        ctx.lineTo(sx(pts[pts.length - 1][0]), sy(pts[pts.length - 1][1]));
        ctx.stroke();
        continue;
      }
      const b = LB.bounds(e);
      const rw = Math.max(2, b.w * t.scale), rh = Math.max(2, b.h * t.scale);
      const rx = sx(b.x), ry = sy(b.y);
      const fill = e.fill && e.fill !== 'none' ? LB.color(e.fill, 'fill', S.theme) : null;
      ctx.fillStyle = fill || (dark ? '#2B4240' : '#DCE6E4');
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = sel ? mark : (LB.color(e.stroke, 'line', S.theme) || defStroke);
      ctx.lineWidth = sel ? 1.5 : 0.8;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    const vx = sx(vis.x), vy = sy(vis.y), vw = Math.max(8, vis.w * t.scale), vh = Math.max(8, vis.h * t.scale);
    ctx.fillStyle = dark ? 'rgba(79,195,217,.14)' : 'rgba(10,110,138,.10)';
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeStyle = mark;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vw, vh);
  };

  const askMinimap = () => {
    if (!S.minimap || !mapBoxEl || mapQueued) return;
    mapQueued = true;
    requestAnimationFrame(drawMinimap);
  };

  const panToClient = (ev) => {
    const t = dragMap || lastMap || computeTransform(N.mapBox(S.els, R.visible()));
    const r = mapCanvas.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const wx = t.box.x + (mx - t.ox) / t.scale;
    const wy = t.box.y + (my - t.oy) / t.scale;
    R.stopAnim();
    R.setView({ z: S.view.z, x: R.w / 2 - wx * S.view.z, y: R.h / 2 - wy * S.view.z });
  };

  N.toggleMinimap = (force) => {
    S.minimap = force == null ? !S.minimap : !!force;
    S.savePrefs();
    if (mapBoxEl) mapBoxEl.hidden = !S.minimap;
    syncButtons();
    if (S.minimap) askMinimap();
  };

  /** Move a row one place in the outline: up is 1, down is -1. Frames change their place as slides, items their place front to back. */
  const moveOrder = (id, dir) => {
    const el = S.get(id);
    if (!el) return;
    if (el.type === 'frame') {
      const list = slideOrder(S.els), i = list.indexOf(el), j = i - dir;
      if (!list[j]) return;
      [list[i], list[j]] = [list[j], list[i]];
      const place = new Map(list.map((f, k) => [f.id, k + 1]));
      S.patch([...place.keys()], (f) => (f.order === place.get(f.id) ? f : { ...f, order: place.get(f.id) }));
    } else {
      const next = S.els.slice(), i = next.indexOf(el);
      let j = i + dir;
      while (next[j] && next[j].type === 'frame') j += dir; // frames have their own part of the list
      if (!next[j]) return;
      next.splice(i, 1);
      next.splice(j, 0, el);
      S.set(next);
    }
    S.commit();
    drawOutline();
  };

  const toggleLock = (id) => {
    const el = S.get(id);
    if (!el) return;
    S.patch([id], (x) => {
      if (x.locked) { const o = { ...x }; delete o.locked; return o; }
      return { ...x, locked: true };
    });
    S.commit();
    drawOutline();
  };

  const focusItem = (id) => {
    const el = S.get(id);
    if (!el) return;
    S.setTool('select');
    S.select(el.locked ? [el.id] : LB.expand([el.id]));
    R.glide(R.fitBox(LB.bounds(el), Math.min(R.w, R.h) * 0.25, Math.max(1, Math.min(S.view.z, 1.8))));
  };

  /** Show which rows are selected, touching only the rows that changed. */
  const markRows = () => {
    if (!outlineEl || !N.outlineOpen) return;
    const mark = (id, on) => {
      const row = rows.get(id);
      if (!row) return;
      row.classList.toggle('on', on);
      if (on) row.firstChild.setAttribute('aria-current', 'true'); else row.firstChild.removeAttribute('aria-current');
    };
    for (const id of marked) if (!S.sel.has(id)) mark(id, false);
    for (const id of S.sel) if (!marked.has(id)) mark(id, true);
    marked = new Set(S.sel);
  };

  const outlineRow = (it) => {
    const frame = it.kind === 'frame';
    const act = (name, label, icon, run, more) => h('button', { class: 'plain', 'data-act': name, 'aria-label': label + ': ' + it.label, 'data-tip': label, icon, onclick: run, ...more });
    return h('div', { class: 'outline-row' + (it.locked ? ' locked' : ''), 'data-id': it.id },
      h('button', { class: 'outline-pick', 'data-act': 'pick', onclick: () => focusItem(it.id) },
        h('span', { class: 'mi', icon: it.icon }),
        h('span', { class: 'ml' }, it.label),
        frame ? h('small', { class: 'gh-meta' }, String(it.count)) : ''),
      h('div', { class: 'outline-acts' },
        act('up', frame ? 'Show slide earlier' : 'Bring forward', 'up', () => moveOrder(it.id, 1), { disabled: it.top }),
        act('down', frame ? 'Show slide later' : 'Send backward', 'down', () => moveOrder(it.id, -1), { disabled: it.bottom }),
        act('lock', it.locked ? 'Unlock' : 'Lock', it.locked ? 'lock' : 'unlock', () => toggleLock(it.id), { 'aria-pressed': String(it.locked) })));
  };

  const drawOutline = () => {
    clearTimeout(outlineTimer); outlineTimer = 0; outlineSince = 0;
    if (!outlineEl || !N.outlineOpen) return;
    const items = N.outlineItems(S.els);
    countEl.textContent = String(S.els.length);
    const q = filterText.trim().toLowerCase();
    const shown = q ? items.filter((it) => it.label.toLowerCase().includes(q) || it.kind.toLowerCase().includes(q)) : items;
    const key = JSON.stringify([!S.els.length, shown]);
    if (key !== shownNow) {
      shownNow = key;
      const held = listEl.contains(document.activeElement) ? document.activeElement : null, heldRow = held && held.closest('.outline-row'), top = listEl.scrollTop;
      rows = new Map(shown.map((it) => [it.id, outlineRow(it)]));
      marked = new Set();
      listEl.replaceChildren(...(shown.length ? rows.values() : [h('p', { class: 'note' }, S.els.length ? 'No matching items.' : 'This board is empty.')]));
      listEl.scrollTop = top;
      const row = heldRow && rows.get(heldRow.dataset.id);
      if (row) {
        // Keep the keyboard where it was. A button that is now switched off hands over to its row.
        const same = row.querySelector('[data-act="' + held.dataset.act + '"]');
        (same && !same.disabled ? same : row.firstChild).focus();
      }
    }
    markRows();
  };

  /** Wait for a pause, so a drag does not redraw the list at every step. Never wait more than a second. */
  const askOutline = () => {
    if (!N.outlineOpen) return;
    const now = Date.now();
    outlineSince = outlineSince || now;
    clearTimeout(outlineTimer);
    outlineTimer = setTimeout(drawOutline, Math.max(0, Math.min(120, outlineSince + 1000 - now)));
  };

  N.toggleOutline = (force) => {
    N.outlineOpen = force == null ? !N.outlineOpen : !!force;
    if (outlineEl) outlineEl.hidden = !N.outlineOpen;
    syncButtons();
    if (N.outlineOpen) drawOutline();
  };

  N.init = () => {
    if (mapBoxEl) return;
    mapCanvas = h('canvas', { width: W, height: H, 'aria-label': 'Board minimap' });
    mapCanvas.style.width = W + 'px';
    mapCanvas.style.height = H + 'px';
    mapCtx = mapCanvas.getContext('2d');
    mapBoxEl = h('div', { id: 'minimap', hidden: !S.minimap }, mapCanvas);
    mapCanvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragMap = computeTransform(N.mapBox(S.els, R.visible()));
      try { mapCanvas.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      panToClient(e);
    });
    mapCanvas.addEventListener('pointermove', (e) => { if (dragMap) panToClient(e); });
    const stopDrag = () => { if (!dragMap) return; dragMap = null; askMinimap(); };
    mapCanvas.addEventListener('pointerup', stopDrag);
    mapCanvas.addEventListener('pointercancel', stopDrag);
    document.body.append(mapBoxEl);

    countEl = h('span', { class: 'gh-badge' }, '0');
    filterIn = h('input', { type: 'text', placeholder: 'Filter items...', 'aria-label': 'Filter outline' });
    filterIn.addEventListener('input', () => { filterText = filterIn.value; drawOutline(); });
    listEl = h('div', { class: 'outline-list' });
    outlineEl = h('aside', { id: 'outline', class: 'outline', 'aria-label': 'Board outline', hidden: true },
      h('header', { class: 'outline-head' },
        h('strong', {}, 'Outline'),
        countEl,
        h('button', { class: 'plain', 'aria-label': 'Close outline', icon: 'close', onclick: () => N.toggleOutline(false) })),
      filterIn,
      listEl);
    document.body.append(outlineEl);

    LB.on('els', () => { askMinimap(); askOutline(); });
    LB.on('sel', () => { askMinimap(); markRows(); });
    LB.on('doc', () => { askMinimap(); drawOutline(); });
    LB.on('view', askMinimap);
    LB.on('theme', askMinimap);
    syncButtons();
    if (S.minimap) askMinimap();
  };

  L.push(
    ['outline', 'Board outline', () => N.toggleOutline(), { keys: ['shift+o'], icon: 'outline', group: 'View' }],
    ['minimap', 'Minimap', () => N.toggleMinimap(), { keys: ['alt+m'], icon: 'minimap', group: 'View' }]);
})();
