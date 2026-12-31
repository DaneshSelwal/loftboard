/* Loftboard boards: many boards, a bin, and earlier versions of each board. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, D = LB.db, h = LB.h, L = LB.lateCommands;
  const B = (LB.boards = {});
  const say = (text, more) => LB.emit('toast', { text, ...more });
  const needDb = () => { if (D.ok) return true; say('This browser is not letting Loftboard keep several boards. Use Save to file instead.', { bad: true }); return false; };

  B.thumb = () => {
    if (!S.els.length) return '';
    try { const b = F.box(S.els, 20); return F.toCanvas(S.els, { pad: 20, theme: 'light', bg: true, scale: Math.min(360 / b.w, 220 / b.h, 1) }).toDataURL('image/webp', 0.8); } catch (e) { return ''; }
  };
  const docOf = (rec) => ({ app: 'loftboard', format: 1, ...rec.doc });
  const show = async (rec) => {
    await D.loadAssets((rec.doc && rec.doc.items) || []);
    S.boardId = rec.id; S.fromDoc(docOf(rec)); S.wasSaved(); S.setTool('select');
  };
  /** Never leave a board that is not saved anywhere. */
  const safe = async () => { if (await S.saveNow()) return true; say('This board is not saved yet, so it stays open. Keep it in a file first.', { bad: true, action: { label: 'Save to file', run: () => LB.run('save') } }); return false; };
  B.open = async (id) => {
    if (id === S.boardId) return;
    LB.editor.close(); if (!(await safe())) return;
    const rec = await D.get('boards', id);
    if (!rec) return say('That board is gone.', { bad: true });
    await show(rec); await S.saveNow();
  };
  /** Start a board. The one that was open is saved first and stays in the list. */
  B.create = async (doc) => {
    LB.editor.close(); if (!(await safe())) return false;
    if (D.ok && !S.els.length && S.boardId) { await D.del('boards', S.boardId); await D.del('extras', 'sync:' + S.boardId); }
    S.boardId = LB.uid();
    S.fromDoc({ app: 'loftboard', items: [], grid: S.grid, ...(doc || {}) });
    S.setTool('select'); await S.saveNow(); return true;
  };
  B.rename = async (id, name) => {
    name = name.trim().slice(0, 120); if (!name) return;
    if (id === S.boardId) { S.name = name; LB.emit('name'); return S.saveNow(); }
    const r = await D.get('boards', id); await D.put('boards', { ...r, name, doc: { ...r.doc, name } });
  };
  B.copy = async (id) => { if (id === S.boardId) await S.saveNow(); const r = await D.get('boards', id), name = r.name + ' copy'; await D.put('boards', { ...r, id: LB.uid(), name, updated: Date.now(), doc: { ...r.doc, name } }); };
  B.bin = async (id) => {
    if (id === S.boardId) await S.saveNow();
    const r = await D.get('boards', id); await D.put('boards', { ...r, binned: Date.now() });
    if (id === S.boardId) {
      const next = (await D.all('boards')).filter((x) => !x.binned).sort((a, b) => b.updated - a.updated)[0];
      S.boardId = null;
      if (next) { await show(next); await S.saveNow(); } else { S.boardId = LB.uid(); S.fromDoc({ app: 'loftboard', items: [] }); await S.saveNow(); }
    }
  };
  B.restore = async (id) => { const r = await D.get('boards', id); delete r.binned; await D.put('boards', r); };
  B.remove = async (id) => { for (const v of await D.versionsOf(id)) await D.del('versions', v.key); await D.del('boards', id); await D.del('extras', 'sync:' + id); await D.del('extras', 'file:' + id); await D.del('extras', 'gh:' + id); await B.sweep(); };
  /** Forget pictures that no board, version or saved piece uses any more. */
  B.sweep = async () => {
    const used = new Set([...S.assets.keys()]);
    for (const r of (await D.all('boards')).concat(await D.all('versions'))) for (const e of (r.doc && r.doc.items) || []) if (e.src) used.add(e.src);
    for (const k of await D.keys('assets')) if (!used.has(k)) await D.del('assets', k);
  };

  // ---- earlier versions ----
  const GAP = 10 * 60 * 1000, KEEP = 40;
  let lastAt = 0, lastEls = null, lastId = null;
  B.keepVersion = async (label) => {
    if (!D.ok || !S.els.length) return false;
    const id = S.boardId; lastAt = Date.now(); lastEls = S.els; lastId = id;
    await D.saveAssets(S.els);
    await D.put('versions', { board: id, at: Date.now(), label: label || '', count: S.els.length, thumb: B.thumb(), doc: S.toDoc() });
    const all = await D.versionsOf(id);
    for (const v of all.filter((x) => !x.label).slice(0, Math.max(0, all.length - KEEP))) await D.del('versions', v.key);
    return true;
  };
  LB.on('doc', () => { lastAt = Date.now(); lastEls = S.els; lastId = S.boardId; });
  LB.on('saved', () => { if (S.boardId === lastId && S.els !== lastEls && Date.now() - lastAt > GAP) B.keepVersion().catch(() => {}); });
  const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  B.versionsDialog = async () => {
    if (!needDb()) return;
    LB.editor.close();
    const list = (await D.versionsOf(S.boardId)).reverse(), body = h('div');
    const d = LB.ui.dialog('Earlier versions', body, 'wide');
    body.append(h('p', { class: 'note', style: 'margin-bottom:14px' }, 'A version is kept every ten minutes while you work. Going back to one keeps today\'s board as a version too.'),
      h('button', { class: 'btn', style: 'margin-bottom:16px', onclick: async () => { d.close(); say((await B.keepVersion('Saved by you')) ? 'Version saved' : 'The board is empty, so there is nothing to save.'); } }, 'Save a version now'),
      list.length ? h('div', { class: 'cards' }, list.map((v) => h('button', { class: 'card', onclick: async () => {
        d.close(); await B.keepVersion('Before going back'); await D.loadAssets(v.doc.items);
        S.set(S.cleanAll(v.doc.items), []); S.commit(); R.fit(); say('Went back to ' + when(v.at), { action: { label: 'Undo', run: () => S.undo() } });
      } }, h('span', { class: 'pic' }, v.thumb && h('img', { src: v.thumb, alt: '' })), h('span', {}, when(v.at)), h('small', {}, (v.label ? v.label + ', ' : '') + v.count + ' items')))) : h('p', { class: 'note' }, 'No versions of this board yet.'));
  };

  // ---- the list ----
  B.dialog = async (tab) => {
    if (!needDb()) return;
    LB.editor.close(); await S.saveNow();
    let now = tab || 'boards';
    const body = h('div'), d = LB.ui.dialog('Boards', body, 'wide');
    const draw = async () => {
      const all = (await D.all('boards')).sort((a, b) => (b.binned || b.updated) - (a.binned || a.updated)), list = all.filter((r) => !!r.binned === (now === 'bin')), act = (label, run) => h('button', { class: 'btn slim', onclick: async () => { await run(); await draw(); } }, label);
      const card = (r) => {
        const title = h('span', {}, r.name), box = h('div', { class: 'board-card' + (r.id === S.boardId ? ' open' : '') });
        const rename = () => {
          const i = h('input', { type: 'text', 'aria-label': 'Board name', value: r.name, maxlength: 120 }); let done = false;
          const end = async (ok) => { if (done) return; done = true; if (ok) await B.rename(r.id, i.value); draw(); };
          i.addEventListener('keydown', (e) => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } });
          i.addEventListener('blur', () => end(true)); box.querySelector('.card').after(i); i.focus(); i.select();
        };
        box.append(h('button', { class: 'card', disabled: now === 'bin', onclick: async () => { d.close(); await B.open(r.id); } }, h('span', { class: 'pic' }, r.thumb ? h('img', { src: r.thumb, alt: '' }) : h('small', {}, 'Empty')), title, h('small', {}, (r.id === S.boardId ? 'Open now, ' : '') + (r.count || 0) + ' items, ' + when(r.binned || r.updated))),
          h('div', { class: 'row' }, ...(now === 'bin' ? [act('Put back', () => B.restore(r.id)), act('Delete for good', async () => { if (await LB.ui.ask('Delete "' + r.name + '" for good?', 'The board and its earlier versions cannot be brought back.', 'Delete for good')) await B.remove(r.id); })] : [h('button', { class: 'btn slim', onclick: rename }, 'Rename'), act('Copy', () => B.copy(r.id)), act('Delete', async () => { await B.bin(r.id); say('Moved to the bin', { action: { label: 'Undo', run: async () => { await B.restore(r.id); if (d.open) draw(); } } }); })])));
        return box;
      };
      body.replaceChildren(h('div', { class: 'row', style: 'margin-bottom:18px;justify-content:space-between' }, h('div', { style: 'width:230px' }, LB.ui.segments('Show', [['boards', 'Boards'], ['bin', 'Bin']], now, (v) => { now = v; draw(); })), h('button', { class: 'btn main', onclick: async () => { d.close(); await B.create(); } }, 'New board')),
        list.length ? h('div', { class: 'cards wide' }, list.map(card)) : h('p', { class: 'note' }, now === 'bin' ? 'The bin is empty.' : 'No boards yet.'));
    };
    await draw();
  };
  F.beforeOpen = async () => {}; // files open as their own board
  F.openDoc = async (doc) => { if (!doc || doc.app !== 'loftboard' || !Array.isArray(doc.items)) throw new Error('This is not a Loftboard file.'); await B.create(doc); if (S.els.length) R.fit(); };
  L.push(['boards', 'Boards', () => B.dialog(), { keys: ['mod+b'], icon: 'boards', group: 'File' }],
    ['versions', 'Earlier versions', () => B.versionsDialog(), { icon: 'clock', group: 'File' }]);
  LB.paletteExtras.push(() => (B.names || []).filter((r) => r.id !== S.boardId).map((r) => ({ label: 'Open board: ' + r.name, icon: 'boards', hint: 'Board', run: () => B.open(r.id) })));
  LB.on('saved', async () => { if (D.ok) B.names = (await D.all('boards')).filter((r) => !r.binned).map((r) => ({ id: r.id, name: r.name })); });
})();
