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

  // ---- tags & the list ----
  B.cleanTags = (raw) => [...new Set(String(raw || '').split(',').map((s) => s.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 30)).filter(Boolean))].slice(0, 12);
  B.setTags = async (id, raw) => {
    if (id === S.boardId) await S.saveNow();
    const r = await D.get('boards', id);
    if (!r) return [];
    const tags = Array.isArray(raw) ? B.cleanTags(raw.join(',')) : B.cleanTags(raw);
    await D.put('boards', { ...r, tags });
    LB.emit('saved');
    return tags;
  };
  B.dialog = async (tab) => {
    if (!needDb()) return;
    LB.editor.close(); await S.saveNow();
    let now = tab || 'boards', query = '', activeTag = '';
    const body = h('div'), d = LB.ui.dialog('Boards', body, 'wide');
    const searchIn = h('input', { type: 'text', class: 'board-search', placeholder: 'Search boards, tags, or text inside...', 'aria-label': 'Search boards' });
    const segBox = h('div', { style: 'width:230px' });
    const tagBar = h('div', { class: 'tag-bar', hidden: true });
    const gridBox = h('div');
    const topBar = h('div', { class: 'row boards-bar', style: 'margin-bottom:14px;justify-content:space-between;align-items:center;flex-wrap:wrap' },
      segBox,
      searchIn,
      h('button', { class: 'btn main', onclick: async () => { d.close(); await B.create(); } }, 'New board'));
    body.replaceChildren(topBar, tagBar, gridBox);
    searchIn.addEventListener('input', () => { query = searchIn.value; draw(); });

    const textOf = (e) => (LB.itemText ? LB.itemText(e) : (e && e.text) || '');
    const draw = async () => {
      segBox.replaceChildren(LB.ui.segments('Show', [['boards', 'Boards'], ['bin', 'Bin']], now, (v) => { now = v; draw(); }));
      const all = (await D.all('boards')).sort((a, b) => (b.binned || b.updated) - (a.binned || a.updated));
      const allTags = [...new Set(all.filter((r) => !r.binned).flatMap((r) => Array.isArray(r.tags) ? r.tags : []))].sort();
      if (activeTag && !allTags.includes(activeTag)) activeTag = '';
      if (now === 'boards' && allTags.length) {
        tagBar.hidden = false;
        const chip = (label, pressed, run) => h('button', { class: 'tag-chip', 'aria-pressed': String(pressed), onclick: run }, label);
        tagBar.replaceChildren(chip('All', !activeTag, () => { activeTag = ''; draw(); }), ...allTags.map((t) => chip(t, activeTag === t, () => { activeTag = activeTag === t ? '' : t; draw(); })));
      } else {
        tagBar.hidden = true;
        tagBar.replaceChildren();
      }
      const q = query.trim().toLowerCase();
      const filtered = [];
      for (const r of all) {
        if (!!r.binned !== (now === 'bin')) continue;
        const tags = Array.isArray(r.tags) ? r.tags : [];
        if (now === 'boards' && activeTag && !tags.includes(activeTag)) continue;
        let matchSnippet = '';
        if (q) {
          const titleMatch = (r.name || '').toLowerCase().includes(q);
          const tagMatch = tags.some((t) => t.toLowerCase().includes(q));
          const itemMatch = ((r.doc && r.doc.items) || []).map((e) => textOf(e).replace(/\s+/g, ' ').trim()).find((t) => t && t.toLowerCase().includes(q));
          if (!titleMatch && !tagMatch && !itemMatch) continue;
          if (!titleMatch && itemMatch) matchSnippet = itemMatch.slice(0, 70);
        }
        filtered.push({ r, tags, matchSnippet });
      }
      const act = (label, run) => h('button', { class: 'btn slim', onclick: async () => { await run(); await draw(); } }, label);
      const card = ({ r, tags, matchSnippet }) => {
        const title = h('span', {}, r.name), box = h('div', { class: 'board-card' + (r.id === S.boardId ? ' open' : '') });
        const editField = (label, value, placeholder, onSave) => {
          const i = h('input', { type: 'text', 'aria-label': label, value, placeholder, maxlength: 240 }); let done = false;
          const end = async (ok) => { if (done) return; done = true; if (ok) await onSave(i.value); draw(); };
          i.addEventListener('keydown', (e) => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } });
          i.addEventListener('blur', () => end(true)); box.querySelector('.card').after(i); i.focus(); i.select();
        };
        const rename = () => editField('Board name', r.name.slice(0, 120), 'Board name', (v) => B.rename(r.id, v));
        const editTags = () => editField('Board tags', tags.join(', '), 'e.g. work, notes', (v) => B.setTags(r.id, v));
        box.append(
          h('button', { class: 'card', disabled: now === 'bin', onclick: async () => { d.close(); await B.open(r.id); } },
            h('span', { class: 'pic' }, r.thumb ? h('img', { src: r.thumb, alt: '' }) : h('small', {}, 'Empty')),
            title,
            h('small', {}, (r.id === S.boardId ? 'Open now, ' : '') + (r.count || 0) + ' items, ' + when(r.binned || r.updated)),
            matchSnippet ? h('small', { class: 'board-match' }, 'Match: ' + matchSnippet) : ''),
          now === 'boards' && tags.length ? h('div', { class: 'board-tags' }, tags.map((t) => h('button', { class: 'tag-chip', 'aria-pressed': String(activeTag === t), onclick: () => { activeTag = activeTag === t ? '' : t; draw(); } }, t))) : '',
          h('div', { class: 'row' }, ...(now === 'bin'
            ? [act('Put back', () => B.restore(r.id)), act('Delete for good', async () => { if (await LB.ui.ask('Delete "' + r.name + '" for good?', 'The board and its earlier versions cannot be brought back.', 'Delete for good')) await B.remove(r.id); })]
            : [h('button', { class: 'btn slim', onclick: rename }, 'Rename'), h('button', { class: 'btn slim', onclick: editTags }, 'Tags'), act('Copy', () => B.copy(r.id)), act('Delete', async () => { await B.bin(r.id); say('Moved to the bin', { action: { label: 'Undo', run: async () => { await B.restore(r.id); if (d.open) draw(); } } }); })])));
        return box;
      };
      gridBox.replaceChildren(filtered.length
        ? h('div', { class: 'cards wide' }, filtered.map(card))
        : h('p', { class: 'note' }, q || activeTag ? 'No matching boards.' : now === 'bin' ? 'The bin is empty.' : 'No boards yet.'));
    };
    await draw();
  };
  F.beforeOpen = async () => {}; // files open as their own board
  F.openDoc = async (doc) => { if (!doc || doc.app !== 'loftboard' || !Array.isArray(doc.items)) throw new Error('This is not a Loftboard file.'); await B.create(doc); if (S.els.length) R.fit(); };
  L.push(['boards', 'Boards', () => B.dialog(), { keys: ['mod+b'], icon: 'boards', group: 'File' }],
    ['versions', 'Earlier versions', () => B.versionsDialog(), { icon: 'clock', group: 'File' }]);
  LB.paletteExtras.push(() => (B.names || []).filter((r) => r.id !== S.boardId).map((r) => ({ label: 'Open board: ' + r.name, icon: 'boards', hint: r.tags && r.tags.length ? r.tags.join(', ') : 'Board', search: 'Open board: ' + r.name + (r.tags && r.tags.length ? ' ' + r.tags.join(' ') : ''), run: () => B.open(r.id) })));
  LB.on('saved', async () => { if (D.ok) B.names = (await D.all('boards')).filter((r) => !r.binned).map((r) => ({ id: r.id, name: r.name, tags: Array.isArray(r.tags) ? r.tags : [] })); });
})();
