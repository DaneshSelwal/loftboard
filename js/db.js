/* Loftboard storage: boards and pictures live in the browser's own database (IndexedDB). */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store;
  const D = (LB.db = { ok: false });
  let db = null;
  const wrap = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  D.open = async () => {
    const r = indexedDB.open('loftboard', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('boards', { keyPath: 'id' });
      r.result.createObjectStore('assets');
      const v = r.result.createObjectStore('versions', { keyPath: 'key', autoIncrement: true });
      v.createIndex('board', 'board');
      r.result.createObjectStore('extras');
    };
    db = await wrap(r);
    db.onversionchange = () => db.close();
    D.ok = true;
  };
  const store = (name, mode) => db.transaction(name, mode || 'readonly').objectStore(name);
  D.get = (name, key) => wrap(store(name).get(key));
  D.put = (name, value, key) => wrap(key === undefined ? store(name, 'readwrite').put(value) : store(name, 'readwrite').put(value, key));
  D.del = (name, key) => wrap(store(name, 'readwrite').delete(key));
  D.all = (name) => wrap(store(name).getAll());
  D.keys = (name) => wrap(store(name).getAllKeys());
  D.versionsOf = (id) => wrap(store('versions').index('board').getAll(id));

  // ---- pictures: kept once by id, so copies and undo steps never repeat the data ----
  S.assets = new Map();
  const stored = new Set();
  const OK = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[a-z0-9+/=]+$/i;
  S.addAsset = (url) => { const id = LB.uid(); S.assets.set(id, url); return id; };
  S.takeAssets = (obj) => { for (const id in obj || {}) if (S.okId(id) && !S.assets.has(id) && typeof obj[id] === 'string' && OK.test(obj[id])) S.assets.set(id, obj[id]); };
  S.assetsFor = (els) => { const o = {}; for (const e of els) if (e.src && S.assets.has(e.src)) o[e.src] = S.assets.get(e.src); return o; };
  D.saveAssets = async (els) => {
    for (const e of els) if (e.src && !stored.has(e.src) && S.assets.has(e.src)) { await D.put('assets', S.assets.get(e.src), e.src); stored.add(e.src); }
  };
  D.loadAssets = async (els) => {
    for (const e of els) if (e.src && !S.assets.has(e.src)) { const u = await D.get('assets', e.src); if (u) { S.assets.set(e.src, u); stored.add(e.src); } }
  };

  // ---- the open board ----
  S.boardId = null;
  const LAST = 'loftboard.last';
  const record = () => ({ id: S.boardId, name: S.name, updated: Date.now(), count: S.els.length, doc: S.toDoc() });
  S.disk = {
    save() {
      const rec = record();
      // A quick copy that is safe even if the tab closes right now.
      if (!S.boardId) return;
      let quick = true;
      try { const t = JSON.stringify(rec); if (t.length < 2e6) localStorage.setItem(LAST, t); else { quick = false; localStorage.setItem(LAST, JSON.stringify({ id: rec.id })); } } catch (e) { quick = false; }
      if (D.ok) return D.saveAssets(S.els).then(() => D.put('boards', { ...rec, thumb: LB.boards ? LB.boards.thumb() : undefined }));
      if (!quick) throw new Error('full');
    },
    async load() {
      let last = null;
      try { last = JSON.parse(localStorage.getItem(LAST) || 'null'); } catch (e) { /* damaged copy, use the database */ }
      try { await D.open(); } catch (e) { D.ok = false; }
      let rec = D.ok && last && last.id ? await D.get('boards', last.id) : null;
      if (last && last.doc && (!rec || last.updated > rec.updated)) rec = last;
      if (!rec) {
        // First run after stage 1 and 2 kept one board in localStorage.
        const old = localStorage.getItem('loftboard.board');
        if (old) { rec = { id: LB.uid(), doc: JSON.parse(old) }; }
      }
      S.boardId = rec && S.okId(rec.id) ? rec.id : LB.uid();
      if (!rec || !rec.doc) return null;
      if (D.ok) await D.loadAssets(rec.doc.items || []);
      return rec.doc;
    },
  };
})();
