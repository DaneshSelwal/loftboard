/* Loftboard storage: boards and pictures live in the browser's own database (IndexedDB). */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store;
  const D = (LB.db = { ok: false });
  let db = null;
  const wrap = (r) => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  /** A write only counts once the whole transaction is on disk. A full disk can still refuse it at the very end. */
  const finished = (tx) => new Promise((yes, no) => { tx.oncomplete = () => yes(); tx.onabort = tx.onerror = () => no(tx.error || new Error('The browser stopped the save.')); });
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
  const write = async (name, run) => { const tx = db.transaction(name, 'readwrite'), end = finished(tx), r = run(tx.objectStore(name)); await end; return r.result; };
  D.put = (name, value, key) => write(name, (s) => (key === undefined ? s.put(value) : s.put(value, key)));
  D.del = (name, key) => write(name, (s) => s.delete(key));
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
  const LAST = 'loftboard.last', QUICK = 'loftboard.quick.', TAB = LB.uid();
  let kept = { id: null, map: new Map() }; // the items that are certainly in the database
  const keep = (id, els) => { kept = { id, map: new Map(els.map((e) => [e.id, e])) }; };
  const quickKey = (id) => QUICK + id + '.' + TAB;

  /* The quick copy: a small note of what changed since the last full save. It is written at once, in one step,
     so a stroke is safe even when the tab closes before the database is done. Each tab has its own. */
  D.quickOf = (rec, els, sync, before, known) => {
    const changed = els.filter((e) => before.get(e.id) !== e), ids = new Set(changed.map((e) => e.id)), assets = {};
    for (const e of changed) if (e.src && !known.has(e.src) && S.assets.has(e.src)) assets[e.src] = S.assets.get(e.src);
    return { v: 2, id: rec.id, updated: rec.updated, name: rec.name, grid: rec.doc.grid, view: rec.doc.view, order: els.map((e) => e.id), changed, assets, sync: sync && { ...sync, meta: sync.meta.filter(([id, m]) => ids.has(id) || m.d) } };
  };
  /** Put a quick copy on top of a saved board. */
  D.applyQuick = (rec, q) => {
    const now = new Map(((rec && rec.doc && rec.doc.items) || []).map((e) => [e.id, e])); for (const e of q.changed) now.set(e.id, e);
    const items = q.order.map((id) => now.get(id)).filter(Boolean);
    return { ...(rec || {}), id: q.id, name: q.name, updated: q.updated, count: items.length, doc: { app: 'loftboard', format: 1, name: q.name, grid: q.grid, view: q.view, items } };
  };
  const readQuick = (key) => { try { const q = JSON.parse(localStorage.getItem(key)); return q && q.v === 2 && S.okId(q.id) && Array.isArray(q.order) && Array.isArray(q.changed) ? q : null; } catch (e) { return null; } };
  const quickKeys = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(QUICK)); } catch (e) { return []; } };
  /** Bring quick copies left by closed tabs into the database. */
  D.recover = async () => {
    const all = quickKeys().map((k) => [k, readQuick(k)]).sort((a, b) => (a[1] ? a[1].updated : 0) - (b[1] ? b[1].updated : 0));
    for (const [k, q] of all) {
      if (q) {
        const rec = await D.get('boards', q.id);
        if (!rec || q.updated > rec.updated) {
          const old = q.sync && (await D.get('extras', 'sync:' + q.id)), sync = q.sync && { ...q.sync, meta: [...new Map([...((old && old.room === q.sync.room && old.meta) || []), ...q.sync.meta])] };
          for (const id in q.assets || {}) if (S.okId(id) && OK.test(q.assets[id])) await D.put('assets', q.assets[id], id);
          await D.put('boards', D.applyQuick(rec, q)); if (sync) await D.put('extras', sync, 'sync:' + q.id);
        }
      }
      localStorage.removeItem(k);
    }
  };
  const writeBoard = async (job) => {
    const tx = db.transaction(['boards', 'assets', 'extras'], 'readwrite'), end = finished(tx), pics = tx.objectStore('assets'), here = [];
    // Another tab may have cleared a picture that an undo brought back, so ask every time.
    for (const id of new Set(job.els.map((e) => e.src).filter(Boolean))) { const r = pics.getKey(id); r.onsuccess = () => { if (r.result !== undefined) here.push(id); else if (S.assets.has(id)) { pics.put(S.assets.get(id), id); here.push(id); } }; }
    tx.objectStore('boards').put(job.rec); if (job.sync) tx.objectStore('extras').put(job.sync, 'sync:' + job.rec.id);
    await end; here.forEach((id) => stored.add(id));
  };

  /** The board that was just opened is already in the database, so quick copies can stay small. */
  S.wasSaved = () => { if (D.ok && S.boardId) keep(S.boardId, S.els); };
  S.syncState = () => null; // live.js adds what is needed to merge again after being apart
  S.disk = {
    /** Note the board as it is now, and write the quick copy. Nothing here waits. */
    take() {
      if (!S.boardId) return null;
      const els = S.els, sync = S.syncState(), rec = { id: S.boardId, name: S.name, updated: Date.now(), count: els.length, doc: S.toDoc() }, job = { rec, els, sync, quick: false };
      try {
        const t = JSON.stringify(D.quickOf(rec, els, sync, kept.id === rec.id ? kept.map : new Map(), stored));
        localStorage.setItem(quickKey(rec.id), t); localStorage.setItem(LAST, JSON.stringify({ id: rec.id })); job.quick = true;
      } catch (e) {
        try { localStorage.removeItem(quickKey(rec.id)); localStorage.setItem(LAST, JSON.stringify({ id: rec.id })); } catch (x) { /* storage is off */ }
      }
      return job;
    },
    async write(job) {
      if (!D.ok) { if (job.quick) return; throw new Error('full'); }
      const old = await D.get('boards', job.rec.id);
      if (old && Array.isArray(old.tags) && old.tags.length) job.rec.tags = old.tags;
      if (job.rec.id === S.boardId && job.els === S.els && LB.boards) job.rec.thumb = LB.boards.thumb(); else if (old) job.rec.thumb = old.thumb;
      try { await writeBoard(job); } catch (e) { if (e.name !== 'InvalidStateError') throw e; await D.open(); await writeBoard(job); }
      if (job.rec.id === S.boardId) keep(job.rec.id, job.els);
      const q = readQuick(quickKey(job.rec.id)); if (q && q.updated <= job.rec.updated) localStorage.removeItem(quickKey(job.rec.id));
    },
    async load() {
      let last = null;
      try { last = JSON.parse(localStorage.getItem(LAST) || 'null'); } catch (e) { /* damaged copy, use the database */ }
      try { await D.open(); } catch (e) { D.ok = false; }
      if (D.ok) await D.recover().catch(() => {});
      let rec = D.ok && last && last.id ? await D.get('boards', last.id) : null;
      if (last && last.doc && (!rec || last.updated > rec.updated)) rec = last; // written by an earlier version of Loftboard
      if (!D.ok && last) for (const k of quickKeys()) { const q = readQuick(k); if (q && q.id === last.id && (!rec || q.updated > rec.updated)) { rec = D.applyQuick(null, q); S.takeAssets(q.assets); } }
      if (!rec) {
        // First run after stage 1 and 2 kept one board in localStorage.
        const old = localStorage.getItem('loftboard.board');
        if (old) { rec = { id: LB.uid(), doc: JSON.parse(old) }; }
      }
      this.inDb = !!rec && D.ok && !(last && rec === last) && !!rec.updated;
      S.boardId = rec && S.okId(rec.id) ? rec.id : LB.uid();
      if (!rec || !rec.doc) return null;
      if (D.ok) await D.loadAssets(rec.doc.items || []);
      return rec.doc;
    },
  };
})();
