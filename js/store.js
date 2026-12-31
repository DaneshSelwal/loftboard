/* Loftboard store: the board's items, selection, view, undo history and autosave.
   Items are never edited in place. A change always makes a new item and a new list. */
(function () {
  'use strict';
  const LB = window.LB;
  const DEFAULT_STYLE = {
    stroke: 'ink', fill: 'none', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', sketch: 1, corner: 'round',
    opacity: 100, font: 'hand', fontSize: 20, align: 'center', vAlign: 'middle', startHead: 'none', endHead: 'arrow', route: 'straight',
  };
  const S = (LB.store = {
    els: [], sel: new Set(), view: { x: 0, y: 0, z: 1 }, name: 'Untitled board',
    grid: 'dots', theme: 'light', tool: 'select', lock: false, style: { ...DEFAULT_STYLE },
  });
  S.DEFAULT_STYLE = DEFAULT_STYLE;

  let undo = [], redo = [], base = { els: S.els, sel: [] };
  let map = null, mapFor = null;
  S.byId = () => {
    if (mapFor !== S.els) { map = new Map(S.els.map((e) => [e.id, e])); mapFor = S.els; }
    return map;
  };
  S.get = (id) => S.byId().get(id);
  S.selected = () => S.els.filter((e) => S.sel.has(e.id));

  /** Functions that may adjust a new item list, such as keeping connectors attached. */
  S.hooks = [];
  S.set = (els, sel) => {
    const before = S.els;
    if (els !== before) for (const h of S.hooks) els = h(els, before);
    S.els = els;
    if (sel) S.sel = new Set(sel);
    LB.emit('els');
    if (sel) LB.emit('sel');
  };
  S.select = (ids) => { S.sel = new Set(ids); LB.emit('sel'); };
  /** Change the given items. Pass an object to merge, or a function returning the new item. */
  S.patch = (ids, change) => {
    const want = new Set(ids);
    S.set(S.els.map((e) => (want.has(e.id) ? (typeof change === 'function' ? change(e) : { ...e, ...change }) : e)));
  };
  S.holdCommit = () => false; // the text editor sets this while typing
  S.commit = () => {
    if (S.holdCommit() || S.els === base.els) { if (S.els === base.els) base.sel = [...S.sel]; return; }
    undo.push(base);
    if (undo.length > 300) undo.shift();
    redo = [];
    base = { els: S.els, sel: [...S.sel] };
    LB.emit('commit');
  };
  /** Throw away changes made since the last commit. */
  S.revert = () => S.set(base.els, []);
  S.revertTo = (els) => { S.els = els; base = { els, sel: [] }; S.sel = new Set(); LB.emit('els'); LB.emit('sel'); };
  /** Bring in changes from somebody else without making them part of this person's undo. */
  S.takeRemote = (patch) => {
    const settled = S.els === base.els, sel = [...S.sel];
    if (undo.length > 80) undo = undo.slice(-80);
    undo = undo.map((s) => ({ ...s, els: patch(s.els) })); redo = redo.map((s) => ({ ...s, els: patch(s.els) }));
    if (!settled) base = { ...base, els: patch(base.els) };
    S.set(patch(S.els));
    if (settled) base = { ...base, els: S.els };
    if (sel.some((id) => !S.get(id))) S.select(sel.filter((id) => S.get(id)));
  };
  const jump = (from, to) => {
    if (!from.length) return;
    to.push({ els: S.els, sel: [...S.sel] });
    base = from.pop();
    S.els = base.els;
    S.sel = new Set(base.sel.filter((id) => S.get(id)));
    LB.emit('els'); LB.emit('sel'); LB.emit('commit');
  };
  S.undo = () => { S.commit(); jump(undo, redo); };
  S.redo = () => { if (S.els === base.els) jump(redo, undo); };
  S.canUndo = () => undo.length > 0;
  S.canRedo = () => redo.length > 0;
  S.resetHistory = () => { undo = []; redo = []; base = { els: S.els, sel: [] }; };

  S.setTool = (t) => { if (S.tool === t) return; S.tool = t; LB.emit('tool'); };
  S.setStyle = (patch) => { S.style = { ...S.style, ...patch }; LB.emit('style'); };

  // ---- checking items that come from a file or the clipboard ----
  const num = (v, d, lo, hi) => (Number.isFinite(v) ? LB.clamp(v, lo == null ? -1e7 : lo, hi == null ? 1e7 : hi) : d);
  const one = (v, list, d) => (list.includes(v) ? v : d);
  const okColor = (v, d) => (v === 'none' || v === 'paper' || LB.PALETTE[v] || /^#[0-9a-f]{3,8}$/i.test(v || '') ? v : d);
  const okId = (v) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : null);
  S.okId = okId; S.okColor = okColor; S.num = num;
  S.cleaners = {}; // extra checks per item type, added by later features
  S.KEEP = ['bold', 'locked', 'pressure', 'autoW', 'marker', 'keepRatio', 'branch'];
  S.clean = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const D = DEFAULT_STYLE, isBox = !!LB.SHAPES[raw.type] || raw.type === 'text' || !!S.cleaners[raw.type];
    if (!isBox && raw.type !== 'line' && raw.type !== 'draw') return null;
    const el = {
      id: okId(raw.id) || LB.uid(), type: raw.type, x: num(raw.x, 0), y: num(raw.y, 0), seed: num(raw.seed, LB.newSeed(), -(2 ** 31), 2 ** 31),
      stroke: okColor(raw.stroke, D.stroke), fill: okColor(raw.fill, 'none'), fillStyle: one(raw.fillStyle, ['solid', 'hatch', 'cross'], 'solid'),
      strokeWidth: num(raw.strokeWidth, 2, 0.5, 40), strokeStyle: one(raw.strokeStyle, ['solid', 'dashed', 'dotted'], 'solid'),
      sketch: one(raw.sketch, [0, 1, 2], 1), corner: one(raw.corner, ['round', 'sharp'], 'round'), opacity: num(raw.opacity, 100, 5, 100),
      font: LB.FONTS[raw.font] ? raw.font : D.font, fontSize: num(raw.fontSize, 20, 4, 400),
      align: one(raw.align, ['left', 'center', 'right'], 'center'), vAlign: one(raw.vAlign, ['top', 'middle', 'bottom'], 'middle'),
      text: typeof raw.text === 'string' ? raw.text.slice(0, 20000) : '',
    };
    if (raw.textColor) el.textColor = okColor(raw.textColor, undefined);
    if (okId(raw.group)) el.group = raw.group;
    for (const k of S.KEEP) if (typeof raw[k] === 'boolean') el[k] = raw[k];
    if (isBox) { el.w = num(raw.w, 100, 1, 1e6); el.h = num(raw.h, 60, 1, 1e6); el.angle = num(raw.angle, 0, -7, 7); }
    else {
      const pts = (Array.isArray(raw.points) ? raw.points : []).slice(0, 50000).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (!pts.length || (raw.type === 'line' && pts.length < 2)) return null;
      el.points = pts.map((p) => (raw.type === 'draw' && Number.isFinite(p[2]) ? [p[0], p[1], p[2]] : [p[0], p[1]]));
      if (raw.type === 'line') {
        el.startHead = LB.HEADS[raw.startHead] ? raw.startHead : 'none';
        el.endHead = LB.HEADS[raw.endHead] ? raw.endHead : 'none';
        el.route = one(raw.route, ['straight', 'curve', 'elbow'], 'straight');
        for (const k of ['from', 'to']) {
          const b = raw[k];
          if (b && okId(b.id)) { el[k] = { id: b.id }; if (Number.isFinite(b.ax) && Number.isFinite(b.ay)) { el[k].ax = LB.clamp(b.ax, 0, 1); el[k].ay = LB.clamp(b.ay, 0, 1); } }
        }
        if (Number.isFinite(raw.labelAt)) el.labelAt = LB.clamp(raw.labelAt, 0.05, 0.95);
        if (Array.isArray(raw.ctrl) && raw.ctrl.length === 2 && raw.ctrl.flat().length === 4 && raw.ctrl.flat().every(Number.isFinite)) el.ctrl = raw.ctrl;
      }
    }
    if (raw.mind && LB.cleanMind(raw.mind)) el.mind = LB.cleanMind(raw.mind);
    if (raw.link && LB.okLink(raw.link)) el.link = LB.okLink(raw.link);
    return S.cleaners[raw.type] ? S.cleaners[raw.type](el, raw) : el;
  };
  S.cleanAll = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).map(S.clean).filter(Boolean).map((e) => {
      if (seen.has(e.id)) e = { ...e, id: LB.uid() };
      seen.add(e.id);
      return e;
    });
  };
  /** Copies with new ids. Groups and connections inside the copied set are kept. */
  S.cloneEls = (els, dx, dy) => {
    const ids = new Map(els.map((e) => [e.id, LB.uid()])), groups = new Map();
    return els.map((e) => {
      const c = { ...e, id: ids.get(e.id), x: e.x + (dx || 0), y: e.y + (dy || 0) };
      if (e.group) { if (!groups.has(e.group)) groups.set(e.group, LB.uid()); c.group = groups.get(e.group); }
      for (const k of ['from', 'to', 'parent']) {
        const b = e[k];
        if (!b) continue;
        const id = ids.get(b.id || b);
        if (!id) delete c[k]; else c[k] = b.id ? { ...b, id } : id;
      }
      if (e.mind) c.mind = { ...e.mind, p: ids.get(e.mind.p) || null };
      if (e.link && e.link.startsWith('frame:') && ids.has(e.link.slice(6))) c.link = 'frame:' + ids.get(e.link.slice(6));
      return c;
    });
  };

  // ---- saving ----
  S.toDoc = () => ({ app: 'loftboard', format: 1, name: S.name, grid: S.grid, view: S.view, items: S.els });
  S.fromDoc = (doc) => {
    if (!doc || doc.app !== 'loftboard' || !Array.isArray(doc.items)) throw new Error('This is not a Loftboard file.');
    const v = doc.view || {};
    S.name = typeof doc.name === 'string' && doc.name.trim() ? doc.name.slice(0, 120) : 'Untitled board';
    S.grid = ['dots', 'lines', 'none'].includes(doc.grid) ? doc.grid : 'dots';
    S.view = { x: num(v.x, 0), y: num(v.y, 0), z: num(v.z, 1, 0.1, 8) };
    S.sel = new Set();
    S.takeAssets(doc.assets);
    S.set(S.cleanAll(doc.items));
    S.resetHistory();
    LB.emit('doc'); LB.emit('sel'); LB.emit('view'); LB.emit('commit');
  };
  const PREFS = 'loftboard.prefs';
  let timer = 0, since = 0, warned = false, line = Promise.resolve(), queued = 0, changes = 0, done = 0, held = true;
  S.disk = { take: () => null, async write() {}, async load() { return null; } }; // replaced by db.js
  /** 'saved', 'saving' or 'bad'. The sign beside the board name shows it. */
  S.saveState = 'saved';
  const mark = (state) => { if (S.saveState === state) return; S.saveState = state; LB.emit('saving'); };
  /** Save now. Resolves to true when the board is safe: in the database, or at least in the quick copy. */
  S.saveNow = () => {
    clearTimeout(timer); timer = 0; since = 0;
    if (!S.ready) return Promise.resolve(true);
    const n = changes, job = S.disk.take(); // happens at once, so it also works while the tab is closing
    if (!job) return Promise.resolve(true);
    held = job.quick; queued++;
    return (line = line.then(async () => {
      try {
        await S.disk.write(job);
        done = Math.max(done, n); warned = false; if (done === changes) mark('saved');
        LB.emit('saved', job); return true;
      } catch (e) {
        S.saveError = e; mark('bad');
        if (!warned) LB.emit('toast', { text: 'There is no room left to save this board in the browser. Keep it in a file for now.', bad: true, action: { label: 'Save to file', run: () => LB.run('save') } });
        warned = true; if (!timer) timer = setTimeout(S.saveNow, 15000); // there may be room again later
        return job.quick;
      } finally { queued--; }
    }));
  };
  S.saveSoon = () => {
    if (!S.ready) return;
    const now = Date.now(); since = since || now; clearTimeout(timer);
    // Never wait more than two seconds, even while somebody keeps drawing.
    timer = setTimeout(() => (queued ? S.saveSoon() : S.saveNow()), Math.max(0, Math.min(400, since + 2000 - now)) + (queued ? 100 : 0));
  };
  /** The board itself changed, not only the view. */
  S.touched = () => { if (!S.ready) return; changes++; if (S.saveState !== 'bad') mark('saving'); S.saveSoon(); };
  S.savePrefs = () => {
    try { localStorage.setItem(PREFS, JSON.stringify({ theme: S.theme, style: S.style, lock: S.lock, snapGrid: S.snapGrid, minimap: !!S.minimap, uiScale: S.uiScale, who: S.who })); } catch (e) { /* storage is off */ }
  };
  S.loadPrefs = () => {
    let p = {};
    try { p = JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch (e) { /* use defaults */ }
    S.theme = p.theme === 'dark' || p.theme === 'light' ? p.theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const st = p.style || {};
    for (const k in DEFAULT_STYLE) if (typeof st[k] === typeof DEFAULT_STYLE[k]) S.style[k] = st[k];
    S.who = typeof p.who === 'string' ? p.who.slice(0, 40) : '';
    S.lock = !!p.lock; S.snapGrid = !!p.snapGrid; S.minimap = !!p.minimap; S.uiScale = [1, 1.15, 1.3].includes(p.uiScale) ? p.uiScale : 1;
  };
  LB.on('els', S.touched); LB.on('name', S.touched); LB.on('view', S.saveSoon); LB.on('doc', S.saveSoon);
  LB.on('style', S.savePrefs); LB.on('theme', S.savePrefs);
  const leaving = () => { if (S.ready && (timer || done !== changes)) { LB.emit('leaving'); S.saveNow(); } };
  addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); }); // phones may close a hidden tab without a word
  addEventListener('beforeunload', (e) => { if (!S.ready || done === changes) return; leaving(); if (!held) e.preventDefault(); }); // only asks when the last change is truly at risk
})();
