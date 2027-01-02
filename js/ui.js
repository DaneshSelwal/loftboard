/* Loftboard interface: commands and shortcuts, toolbar, style panel, menus, dialogs, messages. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, h = LB.h;
  const UI = (LB.ui = {});
  const $ = (id) => document.getElementById(id);

  // ---- commands: one list feeds menus, shortcuts, help and command search ----
  const C = (LB.commands = {});
  /** Add a command. o: { keys, icon, when, group, hide } */
  LB.command = (id, label, run, o) => { C[id] = { id, label, run, ...(o || {}) }; };
  LB.run = (id) => { const c = C[id]; if (c && (!c.when || c.when())) c.run(); };
  const some = () => S.sel.size > 0;
  const patchSel = (change) => { S.patch([...S.sel], change); S.commit(); };

  const reorder = (mode) => () => {
    const ids = new Set(LB.withChildren ? LB.withChildren([...S.sel]) : S.sel), els = S.els, on = els.filter((e) => ids.has(e.id)), off = els.filter((e) => !ids.has(e.id));
    let out;
    if (mode === 'front') out = off.concat(on);
    else if (mode === 'back') out = on.concat(off);
    else {
      const dir = mode === 'up' ? 1 : -1, list = els.slice(), order = list.map((e, i) => i);
      if (dir > 0) order.reverse();
      for (const i of order) { const j = i + dir; if (list[j] && ids.has(list[i].id) && !ids.has(list[j].id)) [list[i], list[j]] = [list[j], list[i]]; }
      out = list;
    }
    S.set(out); S.commit();
  };
  const nudge = (dx, dy) => () => {
    const ids = new Set(LB.withChildren ? LB.withChildren([...S.sel]) : S.sel);
    S.patch(S.selected().some((e) => e.locked) ? [] : ids, (e) => LB.moved(e, dx, dy)); S.commit();
  };

  for (const [id, label, key] of [['select', 'Select', 'v'], ['hand', 'Move around', 'h'], ['rect', 'Rectangle', 'r'], ['ellipse', 'Ellipse', 'o'], ['diamond', 'Diamond', 'd'],
    ['arrow', 'Arrow', 'a'], ['line', 'Line', 'l'], ['pen', 'Pen', 'p'], ['text', 'Text', 't'], ['eraser', 'Eraser', 'e']]) {
    LB.command('tool-' + id, label, () => S.setTool(id), { keys: [key], icon: id, group: 'Tools' });
  }
  LB.command('keep-tool', 'Keep using the same tool', () => { S.lock = !S.lock; S.savePrefs(); LB.emit('tool'); }, { keys: ['q'], icon: 'keep', group: 'Tools' });
  LB.command('undo', 'Undo', () => S.undo(), { keys: ['mod+z'], icon: 'undo', group: 'Edit', when: () => S.canUndo() || true });
  LB.command('redo', 'Redo', () => S.redo(), { keys: ['mod+shift+z', 'mod+y'], icon: 'redo', group: 'Edit' });
  LB.command('cut', 'Cut', () => F.cut(), { show: 'mod+x', group: 'Edit', when: some });
  LB.command('copy', 'Copy', () => F.copy(), { show: 'mod+c', icon: 'copy', group: 'Edit', when: some });
  LB.command('paste', 'Paste', () => F.pasteInner(UI.menuAt), { show: 'mod+v', group: 'Edit' });
  LB.command('duplicate', 'Duplicate', () => {
    const ids = new Set(LB.withChildren ? LB.withChildren([...S.sel]) : S.sel);
    F.insert(S.els.filter((e) => ids.has(e.id)).map((e) => LB.moved(e, 20, 20)), null, true);
  }, { keys: ['mod+d'], icon: 'copy', group: 'Edit', when: some });
  LB.command('delete', 'Delete', () => {
    // Deleting a frame keeps what is inside it.
    const only = S.selected().every((e) => e.type === 'frame'), ids = only ? S.sel : new Set([...S.sel].concat(S.els.filter((e) => e.type === 'line' && e.from && e.to && S.sel.has(e.from.id) && S.sel.has(e.to.id)).map((e) => e.id), [...S.sel].filter((id) => S.get(id).mind).flatMap((id) => LB.mindTree(id))));
    S.set(S.els.filter((e) => !ids.has(e.id) || e.locked), []); S.commit();
  }, { keys: ['delete', 'backspace'], icon: 'trash', group: 'Edit', when: some });
  LB.command('select-all', 'Select everything', () => { S.setTool('select'); S.select(S.els.filter((e) => !e.locked).map((e) => e.id)); }, { keys: ['mod+a'], group: 'Edit' });
  LB.command('edit-text', 'Edit text', () => LB.editor.open([...S.sel][0]), { keys: ['enter'], icon: 'text', group: 'Edit', when: () => S.sel.size === 1 && LB.canEdit(S.selected()[0]) });
  LB.command('copy-style', 'Copy style', () => {
    const e = S.selected()[0], st = {};
    for (const k of Object.keys(S.DEFAULT_STYLE).concat('textColor', 'bold')) if (e[k] !== undefined) st[k] = e[k];
    UI.styleClip = st; LB.emit('toast', { text: 'Style copied' });
  }, { keys: ['mod+alt+c'], icon: 'style', group: 'Edit', when: some });
  LB.command('paste-style', 'Paste style', () => patchSel((e) => {
    const out = { ...e }; for (const k in UI.styleClip) if (k in e || k === 'textColor' || k === 'bold') out[k] = UI.styleClip[k];
    return LB.fitText(out);
  }), { keys: ['mod+alt+v'], group: 'Edit', when: () => some() && !!UI.styleClip });
  LB.command('front', 'Bring to front', reorder('front'), { keys: ['mod+shift+]', 'mod+shift+}'], icon: 'front', group: 'Arrange', when: some });
  LB.command('forward', 'Bring forward', reorder('up'), { keys: ['mod+]'], icon: 'up', group: 'Arrange', when: some });
  LB.command('backward', 'Send backward', reorder('down'), { keys: ['mod+['], icon: 'down', group: 'Arrange', when: some });
  LB.command('send-back', 'Send to back', reorder('back'), { keys: ['mod+shift+[', 'mod+shift+{'], icon: 'back', group: 'Arrange', when: some });
  for (const [k, x, y] of [['arrowleft', -1, 0], ['arrowright', 1, 0], ['arrowup', 0, -1], ['arrowdown', 0, 1]]) {
    LB.command('nudge-' + k, 'Nudge', nudge(x, y), { keys: [k], when: some, hide: true });
    LB.command('push-' + k, 'Nudge far', nudge(x * 20, y * 20), { keys: ['shift+' + k], when: some, hide: true });
  }
  for (const c of LB.lateCommands || []) LB.command(...c);
  LB.command('zoom-in', 'Zoom in', () => R.zoomBy(1.25), { keys: ['mod+=', 'mod++', 'mod+shift++'], icon: 'plus', group: 'View' });
  LB.command('zoom-out', 'Zoom out', () => R.zoomBy(0.8), { keys: ['mod+-'], icon: 'minus', group: 'View' });
  LB.command('zoom-100', 'Zoom to 100%', () => R.zoomAt(1, R.w / 2, R.h / 2, true), { keys: ['mod+0'], group: 'View' });
  LB.command('fit', 'Show the whole board', () => R.fit(), { keys: ['shift+1', 'shift+!'], icon: 'fit', group: 'View' });
  LB.command('fit-selection', 'Zoom to selection', () => R.fit(S.selected()), { keys: ['shift+2', 'shift+@'], group: 'View', when: some });
  LB.command('theme', 'Switch light or dark', () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; LB.emit('theme'); }, { keys: ['shift+d'], icon: 'moon', group: 'View' });
  LB.command('grid', 'Change background', () => { S.grid = { dots: 'lines', lines: 'none', none: 'dots' }[S.grid]; LB.emit('doc-look'); R.redraw(); S.saveSoon(); }, { keys: ['shift+g'], icon: 'grid', group: 'View' });
  LB.command('new', 'New board', () => LB.boards.create(), { icon: 'new', group: 'File' });
  LB.command('open', 'Open file', () => F.open(), { keys: ['mod+o'], icon: 'open', group: 'File' });
  LB.command('save', 'Save to file', () => F.save(), { keys: ['mod+s'], icon: 'save', group: 'File' });
  LB.command('export', 'Export', () => UI.exportDialog(), { keys: ['mod+shift+e'], icon: 'export', group: 'File' });
  LB.command('sample', 'Open the sample board', async () => { await LB.boards.create(LB.sample()); R.fit(); }, { icon: 'open', group: 'File' });
  LB.command('help', 'Shortcuts and tips', () => UI.helpDialog(), { keys: ['?', 'shift+?', 'shift+/'], icon: 'help', group: 'View' });
  // ---- shortcuts ----
  const NICE = LB.isMac ? { mod: '⌘', shift: '⇧', alt: '⌥', enter: '↩', delete: '⌫', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', tab: '⇥' } : { mod: 'Ctrl', shift: 'Shift', alt: 'Alt', enter: 'Enter', delete: 'Del', tab: 'Tab' };
  UI.nice = (k) => k.split(/\+(?=.)/).map((p) => NICE[p] || (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join(LB.isMac ? '' : '+');
  UI.keyOf = (c) => (c.show || (c.keys && c.keys[0]) ? UI.nice(c.show || c.keys[0]) : '');
  const keyName = (e) => {
    let k = e.key.toLowerCase();
    if (e.altKey && /^Key[A-Z]$/.test(e.code)) k = e.code[3].toLowerCase();
    if (k === ' ') k = 'space';
    return (e.metaKey || e.ctrlKey ? 'mod+' : '') + (e.shiftKey ? 'shift+' : '') + (e.altKey ? 'alt+' : '') + k;
  };
  UI.keyHooks = LB.keyFirst; // features may take a key first by returning true
  function onKey(e) {
    if (e.isComposing || (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))) return;
    if (document.querySelector('dialog[open]')) return;
    const onButton = document.activeElement && document.activeElement.closest('button,[role=menuitem]');
    for (const f of UI.keyHooks) if (f(e)) { e.preventDefault(); return; }
    if (e.key === ' ' && !onButton) { e.preventDefault(); if (!LB.input.space) { LB.input.space = true; R.canvas.style.cursor = 'grab'; } return; }
    if (e.key === 'Escape') {
      if (UI.closeMenu()) return;
      if (LB.input.stop()) return;
      if (S.tool !== 'select') S.setTool('select'); else S.select([]);
      return;
    }
    if (e.key === 'Enter' && LB.input.busy()) { LB.input.stop(); return; }
    if ((e.key === 'Enter' || e.key.startsWith('Arrow')) && onButton) return;
    const k = keyName(e);
    for (const id in C) {
      const c = C[id];
      if (!c.keys || !c.keys.includes(k)) continue;
      if (c.when && !c.when()) { if (k.startsWith('mod+')) e.preventDefault(); continue; }
      if (e.repeat && k.length === 1) return;
      e.preventDefault(); UI.closeMenu(); c.run(); return;
    }
  }
  addEventListener('keydown', onKey);
  addEventListener('keyup', (e) => { if (e.key === ' ') { LB.input.space = false; R.canvas.style.cursor = S.tool === 'select' ? 'default' : 'crosshair'; } });

  // ---- messages ----
  LB.on('toast', ({ text, bad, action }) => {
    const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: bad ? 'alert' : 'status' }, text, action && h('button', { onclick: () => { t.remove(); action.run(); } }, action.label));
    $('toasts').replaceChildren(t);
    setTimeout(() => t.remove(), bad || action ? 7000 : 2600);
  });

  // ---- menus ----
  let menu = null, menuFrom = null;
  UI.closeMenu = () => {
    if (!menu) return false;
    menu.remove(); menu = null;
    if (menuFrom) { menuFrom.setAttribute('aria-expanded', 'false'); if (menuFrom.isConnected && document.activeElement === document.body) menuFrom.focus(); menuFrom = null; }
    return true;
  };
  /** Open a menu. Rows are command ids, '-' for a divider, or { label, run, icon }. */
  UI.openMenu = (rows, x, y, from) => {
    const again = menuFrom === from && from;
    UI.closeMenu();
    if (again) return;
    let last = '-';
    const items = rows.filter((r) => { const c = C[r]; if (c && c.when && !c.when()) return false; if (r === '-' && last === '-') return false; last = r; return true; });
    if (items[items.length - 1] === '-') items.pop();
    UI.openPop(h('div', { class: 'menu', role: 'menu' }, items.map((r) => {
      if (r === '-') return h('hr');
      const c = C[r] || r;
      return h('button', { role: 'menuitem', onclick: () => { UI.closeMenu(); c.run(); } }, h('span', { class: 'mi', icon: c.icon || '' }), h('span', { class: 'ml' }, c.label), h('kbd', {}, C[r] ? UI.keyOf(c) : c.hint || ''));
    })), x, y, from);
  };
  /** Float any element near a point until something else is pressed. */
  UI.openPop = (el, x, y, from) => {
    UI.closeMenu();
    menu = el;
    document.body.append(menu);
    menuFrom = from || null;
    if (from) from.setAttribute('aria-expanded', 'true');
    const b = menu.getBoundingClientRect();
    menu.style.left = LB.clamp(x, 8, Math.max(8, innerWidth - b.width - 8)) + 'px';
    menu.style.top = LB.clamp(y, 8, Math.max(8, innerHeight - b.height - 8)) + 'px';
    menu.addEventListener('keydown', (e) => {
      const all = [...menu.querySelectorAll('button')], i = all.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') all[(i + 1) % all.length].focus();
      else if (e.key === 'ArrowUp') all[(i - 1 + all.length) % all.length].focus();
      else if (e.key === 'Tab') UI.closeMenu();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    const first = menu.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  };
  addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target) && !(menuFrom && menuFrom.contains(e.target))) UI.closeMenu(); }, true);
  UI.MAIN = ['boards', 'new', 'open', 'save', 'github-save', 'github', 'export', 'versions', 'saving', 'together', '-', 'templates', 'text-diagram', 'mind-map', 'search', 'find', '-', 'outline', 'minimap', 'grid', 'snap-grid', 'theme', 'ui-size', '-', 'sample', 'help'];
  UI.CONTEXT = ['edit-text', '-', 'cut', 'copy', 'paste', 'duplicate', '-', 'copy-style', 'paste-style', '-', 'front', 'forward', 'backward', 'send-back', '-', 'group', 'ungroup', 'join', 'tidy', 'frame-selection', 'keep-piece', 'lock', 'unlock', '-', 'delete'];
  UI.CONTEXT_EMPTY = ['paste', 'select-all', '-', 'fit', 'grid', 'theme', '-', 'export'];

  // ---- dialogs ----
  UI.dialog = (title, body, cls) => {
    const d = h('dialog', { class: cls || '', 'aria-label': title }, h('header', {}, h('h2', {}, title), h('button', { class: 'plain', 'aria-label': 'Close', icon: 'close', onclick: () => d.close() })), body);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('pointerdown', (e) => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal();
    return d;
  };
  UI.ask = (title, text, yes) => new Promise((done) => {
    let ok = false;
    const d = UI.dialog(title, h('div', {}, h('p', {}, text), h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'btn main', onclick: () => { ok = true; d.close(); } }, yes))), 'small');
    d.addEventListener('close', () => done(ok));
  });
  UI.segments = (label, options, value, set) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, options.map(([v, text, icon]) =>
    h('button', { 'aria-pressed': String(v === value), 'data-k': label + v, 'data-tip': icon ? text : null, 'aria-label': icon ? text : null, icon, onclick: () => set(v) }, icon ? null : text)));

  UI.exportExtras = LB.exportButtons; // extra buttons: (getItems, getOptions) -> element
  UI.exportDialog = () => {
    LB.editor.close();
    if (!S.els.length) return LB.emit('toast', { text: 'Draw something first, then export it.' });
    const frames = LB.frames ? LB.frames() : [];
    const selFrame = S.sel.size === 1 && S.selected()[0].type === 'frame' ? S.selected()[0].id : (frames[0] && frames[0].id) || null;
    const st = { scale: 2, bg: true, theme: S.theme, scope: 'all', frameId: selFrame, keep: false };
    const pic = h('div', { class: 'preview' }), form = h('div', { class: 'fields' });
    const curFrame = () => frames.find((f) => f.id === st.frameId) || frames[0] || null;
    const els = () => {
      if (st.scope === 'sel') {
        const ids = new Set(LB.withChildren ? LB.withChildren([...S.sel]) : S.sel);
        if (ids.size) return S.els.filter((e) => ids.has(e.id));
      }
      if (st.scope === 'frame') {
        const f = curFrame();
        if (f) {
          const fb = LB.bounds(f);
          return S.els.filter((e) => e.type !== 'frame' && LB.boxesTouch(LB.paintBounds(e), fb));
        }
      }
      return S.els;
    };
    const boxOf = () => {
      if (st.scope === 'frame') { const f = curFrame(); if (f) return LB.bounds(f); }
      return null;
    };
    const rasterOpts = () => ({ ...st, theme: st.theme === 'auto' ? S.theme : st.theme, box: boxOf() });
    const svgOpts = () => ({ ...st, box: boxOf() });
    const field = (name, ctl) => h('div', { class: 'field' }, h('span', {}, name), ctl);
    const draw = () => {
      const list = els(), b = boxOf() || F.box(list), ro = rasterOpts();
      const c = F.toCanvas(list, { ...ro, scale: Math.min(2, 900 / Math.max(b.w, b.h)) });
      pic.replaceChildren(c); pic.classList.toggle('clear', !st.bg);
      const upd = (k) => (v) => { st[k] = v; draw(); };
      const scopes = [['all', 'Whole board']];
      if (S.sel.size) scopes.push(['sel', 'Selection']);
      if (frames.length) scopes.push(['frame', 'Frame']);
      const framePick = st.scope === 'frame' && frames.length ? h('select', {
        'aria-label': 'Frame to export',
        onchange: (e) => { st.frameId = e.target.value; draw(); },
      }, frames.map((f, i) => h('option', { value: f.id, selected: f.id === (curFrame() && curFrame().id) }, (i + 1) + '. ' + (f.text || 'Frame ' + (f.order || i + 1))))) : '';
      form.replaceChildren(
        scopes.length > 1 ? field('What', UI.segments('What', scopes, st.scope, upd('scope'))) : '',
        framePick,
        field('Background', UI.segments('Background', [[true, 'Paper'], [false, 'See-through']], st.bg, upd('bg'))),
        field('Colours', UI.segments('Colours', [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']], st.theme, upd('theme'))),
        st.theme === 'auto' ? h('p', { class: 'note' }, 'Auto SVG adapts to light and dark mode.') : '',
        field('PNG size', UI.segments('PNG size', [[1, '1×'], [2, '2×'], [4, '4×']], st.scale, upd('scale'))),
        h('p', { class: 'note' }, `${Math.round(b.w * st.scale)} × ${Math.round(b.h * st.scale)} pixels`),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.keep, onchange: (e) => { st.keep = e.target.checked; } }), 'PNG and SVG can be opened again for editing'),
        h('div', { class: 'stack two-up' },
          h('button', { class: 'btn main', onclick: () => F.exportPNG(els(), rasterOpts()) }, 'Download PNG'),
          h('button', { class: 'btn', onclick: () => F.exportSVG(els(), svgOpts()) }, 'Download SVG'),
          h('button', { class: 'btn', onclick: () => F.copySVG(els(), svgOpts()) }, 'Copy SVG'),
          h('button', { class: 'btn', onclick: () => F.copyPNG(els(), rasterOpts()) }, 'Copy picture'),
          UI.exportExtras.map((f) => f(els, ro))));
    };
    draw();
    UI.dialog('Export', h('div', { class: 'export' }, pic, form), 'wide');
  };
  UI.TIPS = [['Pan', 'Scroll, or hold Space and drag'], ['Zoom', (LB.isMac ? '⌘' : 'Ctrl') + ' and scroll, or pinch'], ['Add text to a shape', 'Double-click it'],
    ['Straight lines, squares, steps of 15°', 'Hold Shift'], ['Copy while dragging', 'Hold ' + (LB.isMac ? '⌥' : 'Alt')], ['Line with corners', 'Click each corner, then Enter'], ['Bend a line', 'Drag its middle dot'], ['Attach an arrow', 'Drop its end on a shape, or on one of the dots'], ['Add the next step', 'Click a round button beside a shape'], ['Without a mouse', 'Pick a shape tool, press Enter. Use . and , to move between items'], ['Move without snapping', 'Hold ' + (LB.isMac ? '⌘' : 'Ctrl')]];
  UI.helpDialog = () => {
    const groups = {};
    for (const id in C) { const c = C[id]; if (!c.hide && UI.keyOf(c)) (groups[c.group || 'Other'] = groups[c.group || 'Other'] || []).push([c.label, UI.keyOf(c)]); }
    const list = (t, rows, kbd) => h('section', {}, h('h3', {}, t), h('dl', {}, rows.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, kbd ? h('kbd', {}, b) : b)))));
    UI.dialog('Shortcuts and tips', h('div', { class: 'help' }, list('With the mouse', UI.TIPS), Object.keys(groups).map((g) => list(g, groups[g], true))), 'wide');
  };

  // ---- toolbar ----
  UI.RAIL = [['select', 'hand'], ['rect', 'ellipse', 'diamond'], ['arrow', 'line'], ['pen', 'marker', 'eraser'], ['text', 'sticky']];
  UI.INSERT = ['text-diagram', 'mind-map', 'templates', 'icons', '-', 'tool-callout', 'tool-badge', 'add-table', 'add-code', 'add-picture', '-', 'tool-comment', 'tool-frame', 'tool-laser', 'tool-spotlight'];
  UI.railExtras = []; // functions returning extra buttons
  const basic = (t) => t === 'rect' || t === 'ellipse' || t === 'diamond';
  UI.shapeGrid = (label, value, set) => h('div', { class: 'shapes', role: 'group', 'aria-label': label }, LB.SHAPE_LIST.map((t) => {
    const b = h('button', { 'data-tip': LB.SHAPES[t].name, 'aria-label': LB.SHAPES[t].name, 'data-k': label + t, 'aria-pressed': String(t === value), onclick: () => set(t) });
    b.innerHTML = LB.shapeIcon(t);
    return b;
  }));
  let lastShape = 'database';
  const moreShapes = () => {
    const b = h('button', { id: 'more-shapes', 'data-tip': 'More shapes  S', 'aria-label': 'More shapes', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: () => {
      if (b.getAttribute('aria-expanded') === 'true') return UI.closeMenu();
      const r = b.getBoundingClientRect();
      UI.openPop(h('div', { class: 'menu pop' }, UI.shapeGrid('Shapes', S.tool, (t) => { UI.closeMenu(); S.setTool(t); })), r.right + 12, r.top - 60, b);
    } });
    return b;
  };
  LB.command('more-shapes', 'More shapes', () => $('more-shapes').click(), { keys: ['s'], group: 'Tools' });
  const tipFor = (c) => { const k = UI.keyOf(c); return c.label + (k ? '  ' + k : ''); };
  UI.button = (id, o) => h('button', { class: (o && o.class) || 'plain', 'data-tip': tipFor(C[id]), 'aria-label': C[id].label, icon: C[id].icon, onclick: () => LB.run(id) });
  function rail() {
    const box = $('rail');
    box.replaceChildren(...UI.RAIL.flatMap((g, i) => [i ? h('hr') : '', ...g.map((t) => {
      const c = C['tool-' + t];
      return h('button', { 'data-tool': t, 'data-tip': tipFor(c), 'aria-label': c.label, icon: c.icon, onclick: () => c.run() });
    }), i === 1 ? moreShapes() : '']), ...UI.railExtras.map((f) => f()), h('hr'), h('button', { id: 'keep', 'data-tip': tipFor(C['keep-tool']), 'aria-label': C['keep-tool'].label, icon: 'keep', onclick: () => LB.run('keep-tool') }));
    railState();
  }
  function railState() {
    for (const b of $('rail').querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === S.tool));
    const m = $('more-shapes');
    if (m) {
      const extra = LB.SHAPES[S.tool] && !basic(S.tool) && LB.SHAPE_LIST.includes(S.tool);
      if (extra) lastShape = S.tool;
      m.innerHTML = LB.shapeIcon(lastShape) + '<i></i>'; m.setAttribute('aria-pressed', String(!!extra));
    }
    const ins = $('insert');
    if (ins) { const on = UI.INSERT.includes('tool-' + S.tool); ins.setAttribute('aria-pressed', String(on)); ins.innerHTML = LB.icon(on ? S.tool : 'plus'); }
    const k = $('keep'); if (k) k.setAttribute('aria-pressed', String(S.lock));
    LB.emit('rail');
  }
  UI.railExtras.push(() => { const b = h('button', { id: 'insert', 'data-tip': 'More to add', 'aria-label': 'More to add', 'aria-haspopup': 'menu', 'aria-expanded': 'false', icon: 'plus', onclick: () => { const r = b.getBoundingClientRect(); UI.openMenu(UI.INSERT, r.right + 12, r.top - 330, b); } }); return b; });
  UI.topLeft = [() => h('button', { class: 'plain', 'data-tip': tipFor(C.boards), 'aria-label': 'Boards', icon: 'boards', onclick: () => LB.run('boards') }), () => h('button', { id: 'github-btn', class: 'plain', 'data-tip': tipFor(C.github), 'aria-label': 'GitHub', icon: 'branch', onclick: () => LB.run('github') })]; UI.topRight = [() => h('div', { id: 'people' }), () => (LB.live.canShare() ? h('button', { class: 'btn', id: 'share', onclick: () => LB.run('together') }, 'Share') : UI.button('together'))];
  function bars() {
    const main = h('button', { class: 'brand', 'aria-label': 'Main menu', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => { const b = main.getBoundingClientRect(); UI.openMenu(UI.MAIN, b.left, b.bottom + 6, main); } });
    main.innerHTML = LB.LOGO + '<span>Loftboard</span>' + LB.icon('menu');
    const name = h('input', { id: 'board-name', 'aria-label': 'Board name', maxlength: 120, value: S.name, spellcheck: 'false' });
    const size = () => { name.style.width = LB.clamp(name.value.length + 2, 8, 34) + 'ch'; };
    name.addEventListener('input', () => { size(); });
    name.addEventListener('change', () => { S.name = name.value.trim() || 'Untitled board'; name.value = S.name; size(); LB.emit('name'); S.saveSoon(); });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); });
    LB.on('doc', () => { name.value = S.name; size(); document.title = S.name + ' - Loftboard'; });
    LB.on('name', () => { name.value = S.name; size(); document.title = S.name + ' - Loftboard'; });
    size();
    $('top-left').replaceChildren(main, ...UI.topLeft.map((f) => f()), name, LB.saving.button());
    const theme = UI.button('theme');
    LB.on('theme', () => { theme.innerHTML = LB.icon(S.theme === 'dark' ? 'sun' : 'moon'); });
    $('top-right').replaceChildren(...UI.topRight.map((f) => f()), theme, UI.button('help'), h('button', { class: 'btn with-icon', 'data-tip': tipFor(C.present), onclick: () => LB.run('present') }, h('span', { icon: 'play' }), 'Present'), h('button', { class: 'btn main', onclick: () => LB.run('export') }, 'Export'));
    const un = UI.button('undo'), re = UI.button('redo');
    const hist = () => { un.disabled = !S.canUndo(); re.disabled = !S.canRedo(); };
    LB.on('commit', hist); hist();
    $('history').replaceChildren(un, re);
    const pct = h('button', { class: 'plain pct', 'data-tip': 'Zoom to 100%', onclick: () => LB.run('zoom-100') });
    const zoom = () => { const t = Math.round(S.view.z * 100) + '%'; if (pct.textContent !== t) pct.textContent = t; };
    LB.on('view', zoom); LB.on('doc', zoom); zoom();
    const outBtn = Object.assign(UI.button('outline'), { id: 'outline-btn' });
    const mapBtn = Object.assign(UI.button('minimap'), { id: 'minimap-btn' });
    $('zoom').replaceChildren(outBtn, mapBtn, UI.button('zoom-out'), pct, UI.button('zoom-in'), UI.button('fit'));
  }

  // ---- style panel ----
  let busy = false, drawn = '';
  const HAS_STYLE = { arrow: 1, line: 1, pen: 1, text: 1, marker: 1 };
  UI.toolStyled = (t) => !!HAS_STYLE[t] || LB.SHAPE_LIST.includes(t) || t === 'callout';
  const targets = () => S.selected().filter((e) => !e.locked);
  /** Change the style of the selection, and of whatever is drawn next. */
  UI.apply = (patch, live) => {
    const ids = targets().map((e) => e.id), keys = Object.keys(patch);
    if (ids.length) {
      S.patch(ids, (e) => {
        const out = { ...e };
        for (const k of keys) if (UI.fits(e, k)) out[k] = patch[k];
        if (out.type === 'line' && 'route' in patch) { delete out.ctrl; if (e.route === 'elbow' && patch.route !== 'elbow') out.points = [e.points[0], e.points[e.points.length - 1]]; }
        return LB.fitText(out);
      });
      if (!live) S.commit();
    }
    const keep = {};
    for (const k of keys) if (k in S.DEFAULT_STYLE && !(ids.length && k === 'align' && targets().every((e) => e.type === 'text'))) keep[k] = patch[k];
    S.setStyle(keep);
  };
  UI.fits = (e, k) => {
    if (k === 'startHead' || k === 'endHead' || k === 'route') return e.type === 'line';
    if (k === 'fill' || k === 'fillStyle') return e.type !== 'text';
    return true;
  };
  const kind = (e) => (e.type === 'line' ? 'line' : e.type === 'draw' ? 'pen' : e.type === 'text' ? 'text' : LB.SHAPES[e.type] && e.type !== 'badge' ? 'shape' : e.type);
  const toolKind = () => (S.tool === 'arrow' || S.tool === 'line' ? 'line' : S.tool === 'pen' || S.tool === 'marker' ? 'pen' : S.tool === 'text' ? 'text' : 'shape');
  const swatches = (label, value, set, role, none) => {
    const dark = S.theme === 'dark', list = (none ? ['none'] : []).concat(Object.keys(LB.PALETTE));
    const custom = value && value[0] === '#';
    const pick = h('input', { type: 'color', 'aria-label': label + ', your own colour', value: custom ? value.slice(0, 7) : '#3388aa' });
    pick.addEventListener('input', () => { busy = true; set(pick.value, true); });
    pick.addEventListener('change', () => { busy = false; set(pick.value); panel(true); });
    return h('div', { class: 'swatches', role: 'group', 'aria-label': label },
      list.map((c) => h('button', { class: c === 'none' ? 'sw none' : 'sw', 'data-k': label + c, 'aria-pressed': String(c === value), 'aria-label': c === 'none' ? 'No ' + label.toLowerCase() : c[0].toUpperCase() + c.slice(1), title: c === 'none' ? 'None' : c[0].toUpperCase() + c.slice(1), style: c === 'none' ? '' : `--c:${LB.color(c, role, dark ? 'dark' : 'light')};--e:${LB.color(c, 'line', dark ? 'dark' : 'light')}`, onclick: () => set(c) })),
      h('label', { class: 'sw own', title: 'Your own colour', 'aria-pressed': String(custom), style: custom ? `--c:${value}` : '' }, pick));
  };
  const slider = (label, value, min, max, step, unit, key) => {
    const out = h('output', {}, value + unit), i = h('input', { type: 'range', min, max, step, value, 'aria-label': label, 'data-k': label });
    i.addEventListener('input', () => { busy = true; out.textContent = i.value + unit; UI.apply({ [key]: +i.value }, true); });
    i.addEventListener('change', () => { busy = false; UI.apply({ [key]: +i.value }); });
    return h('div', { class: 'slider' }, i, out);
  };
  const sec = (label, ...c) => h('section', {}, h('h3', {}, label), c);
  UI.sections = LB.panelSections; // extra sections: (kinds, selected, get, apply) -> element or null
  function panel(force) {
    const box = $('inspector');
    if (busy && !force) return;
    const els = targets(), show = els.length || (S.tool !== 'select' && UI.toolStyled(S.tool)) || (!els.length && S.sel.size);
    if (!show || R.presenting || (els.length && els.every((e) => e.type === 'comment'))) { box.hidden = true; drawn = ''; return; }
    const src = els.length ? els : [LB.make(LB.SHAPES[S.tool] ? S.tool : { pen: 'draw', marker: 'draw', arrow: 'line' }[S.tool] || (S.tool === 'select' ? 'rect' : LB.SHAPES[S.tool] || S.tool === 'text' || S.tool === 'line' ? S.tool : 'rect'), S.tool === 'arrow' ? { startHead: S.style.startHead, endHead: S.style.endHead } : {})];
    const get = (k) => { const v = src.map((e) => e[k]).filter((x) => x !== undefined); return v.every((x) => x === v[0]) ? v[0] : null; };
    const kinds = new Set(els.length ? els.map(kind) : [toolKind()]), has = (...k) => k.some((x) => kinds.has(x));
    const sig = JSON.stringify([S.theme, [...kinds], S.tool, [...S.sel], els.map((e) => ({ ...e, x: 0, y: 0, w: 0, h: 0, points: 0, seed: 0, tail: 0, cells: 0, text: !!e.text, from: 0, to: 0, ctrl: 0, src: 0 }))].concat(els.length ? [] : [S.style]));
    if (sig === drawn && !force) return;
    drawn = sig;
    const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null, scroll = box.scrollTop;
    const seg = (label, key, opts) => UI.segments(label, opts, get(key), (v) => UI.apply({ [key]: v }));
    const locked = S.sel.size && !els.length, boxy = has('shape'), drawnKinds = has('shape', 'line', 'pen', 'table'), wordy = src.some((e) => e.type === 'text' || e.text) || kinds.has('text') || kinds.has('table');
    const shapes = els.filter((e) => LB.SHAPE_LIST.includes(e.type)), n = S.sel.size > 1 ? LB.units().length : 0;
    const out = locked ? [h('p', { class: 'note' }, 'This is locked.'), h('button', { class: 'btn', style: 'margin:10px 0 14px', onclick: () => LB.run('unlock') }, 'Unlock')] : [
      n > 1 && sec('Line up', h('div', { class: 'acts top' }, ['align-left', 'align-center', 'align-right', 'align-top', 'align-middle', 'align-bottom', 'spread-h', 'spread-v'].filter((id) => C[id].when()).map((id) => UI.button(id)))),
      shapes.length > 0 && shapes.length === els.length && h('details', { class: 'swap', open: UI.swapOpen, ontoggle: (e) => { UI.swapOpen = e.target.open; } }, h('summary', {}, 'Change shape'), UI.shapeGrid('Shape', get('type'), (t) => { S.patch(shapes.map((e) => e.id), (e) => LB.fitText({ ...e, type: t })); S.commit(); })),
      (drawnKinds || has('text', 'badge')) && sec(has('text', 'badge') && kinds.size === 1 ? 'Colour' : 'Line colour', swatches('Line colour', get('stroke'), (v, live) => UI.apply({ stroke: v }, live), 'line')),
      (boxy || has('table') || (has('pen', 'line') && get('fill') && get('fill') !== 'none')) && sec('Fill', swatches('Fill', get('fill'), (v, live) => UI.apply({ fill: v }, live), 'fill', true),
        get('fill') !== 'none' && seg('Fill pattern', 'fillStyle', [['solid', 'Solid', 'fsolid'], ['hatch', 'Lines', 'fhatch'], ['cross', 'Crossed lines', 'fcross']])),
      drawnKinds && sec('Line', seg('Thickness', 'strokeWidth', [[1, 'Thin', 'w1'], [2, 'Medium', 'w2'], [4, 'Thick', 'w4'], [8, 'Extra thick', 'w8']]),
        has('shape', 'line', 'table') && seg('Line style', 'strokeStyle', [['solid', 'Solid', 'solid'], ['dashed', 'Dashed', 'dashed'], ['dotted', 'Dotted', 'dotted']])),
      has('shape', 'line', 'table') && sec('Drawn', seg('Drawn', 'sketch', [[0, 'Crisp', 'crisp'], [1, 'Relaxed', 'relaxed'], [2, 'Sketchy', 'rough']]),
        src.some((e) => ['rect', 'diamond', 'line', 'table', 'image'].includes(e.type) || (LB.SHAPES[e.type] && LB.SHAPES[e.type].corners)) && seg('Corners', 'corner', [['sharp', 'Sharp corners', 'sharp'], ['round', 'Round corners', 'round']])),
      has('line') && sec('Path', seg('Path', 'route', [['straight', 'Straight', 'straight'], ['curve', 'Curved', 'curve'], ...(LB.bindAt ? [['elbow', 'Right angles', 'elbow']] : [])])),
      has('line') && sec('Ends', h('div', { class: 'ends' }, ['startHead', 'endHead'].map((k) => {
        const s = h('select', { 'aria-label': k === 'startHead' ? 'Start of line' : 'End of line', 'data-k': k }, Object.entries(LB.HEADS).map(([v, n]) => h('option', { value: v }, n)));
        s.value = get(k) || 'none'; s.addEventListener('change', () => UI.apply({ [k]: s.value }));
        return s;
      }))),
      wordy && !has('code', 'frame', 'badge') && sec('Text', h('div', { class: 'ends' }, (() => {
        const s = h('select', { 'aria-label': 'Font', 'data-k': 'font' }, Object.entries(LB.FONTS).map(([v, f]) => h('option', { value: v }, f.name)));
        s.value = get('font'); s.addEventListener('change', () => UI.apply({ font: s.value }));
        return s;
      })(), h('button', { class: 'plain', 'data-k': 'bold', 'aria-pressed': String(!!get('bold')), 'aria-label': 'Bold', 'data-tip': 'Bold', icon: 'bold', onclick: () => UI.apply({ bold: !get('bold') }) })),
        seg('Text size', 'fontSize', [[14, 'S'], [20, 'M'], [28, 'L'], [44, 'XL']]),
        !(has('line') && kinds.size === 1) && seg('Align', 'align', [['left', 'Left', 'left'], ['center', 'Centre', 'center'], ['right', 'Right', 'right']]),
        boxy && seg('Text position', 'vAlign', [['top', 'Top', 'vtop'], ['middle', 'Middle', 'vmiddle'], ['bottom', 'Bottom', 'vbottom']]),
        boxy && h('details', {}, h('summary', {}, 'Text colour'), swatches('Text colour', get('textColor') || 'ink', (v, live) => UI.apply({ textColor: v }, live), 'line'))),
      ...UI.sections.map((f) => f(kinds, els, get, sec)),
      sec('Opacity', slider('Opacity', get('opacity') == null ? 100 : get('opacity'), 10, 100, 5, '%', 'opacity')),
    ];
    if (S.sel.size) out.push(h('div', { class: 'acts' }, UI.ACTS.filter((id) => !C[id].when || C[id].when()).map((id) => UI.button(id))));
    box.replaceChildren(...out.filter(Boolean));
    box.hidden = false; box.scrollTop = scroll;
    if (focus) { const f = [...box.querySelectorAll('[data-k]')].find((x) => x.dataset.k === focus); if (f) f.focus({ preventScroll: true }); }
  }
  UI.ACTS = ['duplicate', 'group', 'ungroup', 'lock', 'send-back', 'front', 'delete'];
  UI.refresh = () => panel(true);

  // ---- tooltips ----
  let tip = null, tipT = 0;
  const hideTip = () => { clearTimeout(tipT); if (tip) { tip.remove(); tip = null; } };
  function showTip(b) {
    hideTip();
    tipT = setTimeout(() => {
      if (!b.isConnected) return;
      tip = h('div', { class: 'tip' }, b.dataset.tip); document.body.append(tip);
      const r = b.getBoundingClientRect(), t = tip.getBoundingClientRect(), side = b.closest('#rail') && innerWidth > 700;
      let x = side ? r.right + 10 : r.left + r.width / 2 - t.width / 2, y = side ? r.top + r.height / 2 - t.height / 2 : r.top > 80 ? r.top - t.height - 8 : r.bottom + 8;
      tip.style.left = LB.clamp(x, 6, innerWidth - t.width - 6) + 'px'; tip.style.top = y + 'px';
    }, 350);
  }
  document.addEventListener('pointerover', (e) => { const b = e.pointerType === 'mouse' && e.target instanceof Element && e.target.closest('[data-tip]'); b ? showTip(b) : hideTip(); });
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('focusin', (e) => { const b = e.target.closest('[data-tip]'); if (b && b.matches(':focus-visible')) showTip(b); else hideTip(); });

  // ---- empty board ----
  function welcome() { $('welcome').hidden = S.els.length > 0 || S.tool !== 'select' || !!R.presenting; }

  UI.init = () => {
    bars(); rail(); panel();
    if (LB.nav) LB.nav.init();
    const applyTheme = () => { document.documentElement.dataset.theme = S.theme; panel(true); };
    LB.on('theme', applyTheme); LB.emit('theme');
    let queued = false;
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; panel(); welcome(); }); } };
    LB.on('sel', later); LB.on('els', later); LB.on('style', later);
    LB.on('tool', () => { railState(); later(); });
    $('inspector').addEventListener('mousedown', (e) => { if (LB.editor.id && !e.target.closest('input,select')) e.preventDefault(); });
    $('sample-btn').addEventListener('click', () => LB.run('sample'));
    R.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (LB.input.busy() || R.presenting) return;
      LB.editor.close();
      const p = R.toWorld(e.clientX, e.clientY), hit = LB.pick(p, { locked: true });
      UI.menuAt = p;
      if (hit && !S.sel.has(hit.el.id)) S.select(LB.expand([hit.el.id]));
      if (!hit) S.select([]);
      UI.openMenu(hit ? UI.CONTEXT : UI.CONTEXT_EMPTY, e.clientX, e.clientY);
    });
    welcome();
  };
  UI.rebuildRail = rail;
})();
