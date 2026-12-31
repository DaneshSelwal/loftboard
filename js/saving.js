/* Loftboard saving you can see: the Saved sign, lasting storage, and a file on this computer that keeps itself up to date. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, D = LB.db, F = LB.files, h = LB.h;
  const A = (LB.saving = { file: null, state: 'off' }); // state: off, ok, writing, ask, changed, bad
  const say = (text, more) => LB.emit('toast', { text, ...more });

  // ---- lasting storage ----
  let asked = false;
  const lasts = async () => { try { return !!(navigator.storage && (await navigator.storage.persisted())); } catch (e) { return false; } };
  /** Ask the browser not to clear the boards when the disk gets full. */
  A.askToKeep = async () => { try { return !!(navigator.storage && navigator.storage.persist && (await navigator.storage.persist())); } catch (e) { return false; } };
  LB.on('saved', async () => { if (asked || !S.els.length) return; asked = true; if (!(await lasts())) A.askToKeep(); });

  // ---- a file that keeps itself up to date ----
  /* The browser gives a handle to one file the person picked. It is remembered per board. If something else changed
     the file since the last write, Loftboard stops and asks, so nobody's work is overwritten. */
  A.canFile = () => !!window.showSaveFilePicker && D.ok;
  let timer = 0, busy = null, wrote = null, wroteName = '';
  const keyOf = (id) => 'file:' + id;
  const set = (state) => { A.state = state; LB.emit('saving'); };
  const allowed = async (handle, ask) => {
    try { const o = { mode: 'readwrite' }; if ((await handle.queryPermission(o)) === 'granted') return true; return ask ? (await handle.requestPermission(o)) === 'granted' : false; } catch (e) { return !handle.queryPermission; }
  };
  const lock = (name, run) => (navigator.locks ? navigator.locks.request(name, run) : run());
  const writeFile = async (force) => {
    const id = S.boardId, f = A.file; if (!f || !id) return;
    if (wrote === S.els && wroteName === S.name && !force) return set('ok');
    if (!(await allowed(f.handle))) return set('ask');
    set('writing');
    try {
      await lock('loftboard-' + keyOf(id), async () => {
        const now = (await D.get('extras', keyOf(id))) || f, els = S.els, name = S.name, text = F.fileText();
        if (S.boardId !== id || A.file !== f) return;
        let there = null; try { there = await f.handle.getFile(); } catch (e) { if (e.name !== 'NotFoundError') throw e; }
        if (!force && there && now.at && (there.lastModified !== now.at || there.size !== now.size)) return set('changed');
        const w = await f.handle.createWritable(); try { await w.write(text); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* already closed */ } throw e; }
        const after = await f.handle.getFile(), rec = { handle: f.handle, at: after.lastModified, size: after.size };
        await D.put('extras', rec, keyOf(id)); if (A.file === f) { A.file = rec; wrote = els; wroteName = name; A.when = Date.now(); set('ok'); }
      });
    } catch (e) { if (A.file && S.boardId === id) set(e.name === 'NotAllowedError' ? 'ask' : 'bad'); }
  };
  const soon = () => { if (!A.file || ['ask', 'changed'].includes(A.state)) return; clearTimeout(timer); timer = setTimeout(() => { busy = (busy || Promise.resolve()).then(() => writeFile()); }, 1500); };
  LB.on('saved', soon);
  const recall = async () => {
    clearTimeout(timer); const id = S.boardId; A.file = null; A.state = 'off'; wrote = null; LB.emit('saving');
    if (!D.ok || !id) return;
    const rec = await D.get('extras', keyOf(id)).catch(() => null);
    if (!rec || !rec.handle || id !== S.boardId) return;
    A.file = rec; set((await allowed(rec.handle)) ? 'ok' : 'ask'); if (A.state === 'ok') soon();
  };
  LB.on('doc', recall); LB.on('ready', recall);
  A.follow = async (handle) => {
    const id = S.boardId, there = await handle.getFile().catch(() => null);
    A.file = { handle, at: there && there.lastModified, size: there && there.size }; await D.put('extras', A.file, keyOf(id)); wrote = null; await writeFile(true); return A.state === 'ok';
  };
  A.pickFile = async () => {
    try { const handle = await F.askWhere(); if (await A.follow(handle)) say('Loftboard now keeps ' + handle.name + ' up to date'); } catch (e) { if (e.name !== 'AbortError') say('That file could not be used. Try another folder.', { bad: true }); }
  };
  A.stop = async () => { const id = S.boardId; clearTimeout(timer); A.file = null; set('off'); await D.del('extras', keyOf(id)); };
  A.again = async () => { if (A.file && (await allowed(A.file.handle, true))) { wrote = null; await writeFile(); } };

  // ---- the sign ----
  const words = () => {
    if (S.saveState === 'bad') return ['Not saved', 'bad'];
    if (S.saveState === 'saving') return ['Saving', ''];
    if (['ask', 'changed', 'bad'].includes(A.state)) return ['File paused', 'bad'];
    const G = LB.github;
    if (G && (G.isConnected() || G.link)) {
      if (G.state === 'saving') return ['Saving to GitHub', ''];
      if (G.link) {
        if (G.state === 'saved' && !G.isDirty()) return ['Saved to GitHub', ''];
        return ['Not saved to GitHub yet', ['conflict', 'auth', 'retry'].includes(G.state) ? 'bad' : ''];
      }
      return ['Saved in this browser', ''];
    }
    return ['Saved', ''];
  };
  A.button = () => {
    const b = h('button', { id: 'save-sign', class: 'plain', 'data-tip': 'Where this board is saved', onclick: () => A.dialog() });
    const show = () => { const [t, c] = words(); if (b.textContent !== t) b.textContent = t; b.classList.toggle('bad', !!c); b.setAttribute('aria-label', t + '. Where this board is saved'); };
    LB.on('saving', show); LB.on('github', show); show(); return b;
  };
  const size = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(0.1, n / 1e6).toFixed(1) + ' MB');
  let activeDraw = null;
  LB.on('github', () => { if (activeDraw) activeDraw(); });
  A.dialog = async () => {
    LB.editor.close();
    const body = h('div', { class: 'fields' }), d = LB.ui.dialog('Saving', body), note = (t) => h('p', { class: 'note' }, t), btn = (t, run, main) => h('button', { class: 'btn' + (main ? ' main' : ''), onclick: async () => { await run(); draw(); } }, t);
    const draw = async () => {
      const keeps = await lasts(); let room = '';
      try { const e = await navigator.storage.estimate(); room = 'All boards together use ' + size(e.usage) + '. '; } catch (e) { /* not told */ }
      const file = [];
      if (!A.canFile()) file.push(note('This browser cannot keep a file up to date by itself. Use Save to file now and then. Chrome and Edge on a computer can do it.'), btn('Save to file', () => LB.run('save')));
      else if (!A.file) file.push(note('Pick a file once and Loftboard writes every change to it. A folder that is backed up is a good place.'), btn('Choose a file', A.pickFile, true));
      else {
        const name = A.file.handle.name;
        if (A.state === 'ask') file.push(note('The browser wants your permission again before Loftboard may write to ' + name + '.'), btn('Keep saving to ' + name, A.again, true));
        else if (A.state === 'changed') file.push(note(name + ' was changed by something else, so Loftboard stopped writing to it. Nothing was overwritten.'), btn('Choose another file', A.pickFile, true), btn('Replace it with this board', () => writeFile(true)));
        else if (A.state === 'bad') file.push(note(name + ' could not be written. The folder may be gone or full.'), btn('Try again', () => writeFile(true), true), btn('Choose another file', A.pickFile));
        else file.push(note('Every change also goes to ' + name + '.'));
        file.push(btn('Stop saving to the file', A.stop));
      }
      const gh = [], G = LB.github;
      if (G) {
        if (!G.isConnected() && !G.link) {
          gh.push(note('Not connected to a GitHub repository. Connect to open and save boards in your repo.'), btn('Connect GitHub', () => { d.close(); G.dialog('connect'); }));
        } else if (G.link) {
          const where = `${G.link.owner}/${G.link.repo}: ${G.link.path}`;
          if (G.state === 'saving') gh.push(note('Saving to ' + where + '...'));
          else if (G.state === 'conflict' && G.conflict) gh.push(note((G.error || (G.conflict.path + ' changed on GitHub.')) + ' Nothing was overwritten.'), btn('See choices', () => { d.close(); G.conflictDialog(G.conflict); }, true));
          else if (G.state === 'auth') gh.push(note(G.error || 'Reconnect GitHub to save this board.'), btn('Connect GitHub', () => { d.close(); G.dialog('connect'); }, true));
          else if (G.state === 'retry') gh.push(note((G.error || 'Not saved to GitHub yet.') + ' Loftboard will try again.'), btn('Save to GitHub now', () => G.save({}), true));
          else if (G.state === 'saved' && !G.isDirty()) gh.push(note('Saved to GitHub at ' + where + '.'), btn('Open GitHub', () => { d.close(); G.dialog(); }));
          else gh.push(note('Not saved to GitHub yet (' + where + ').'), btn('Save to GitHub', () => G.saveInteractive(), true));
        } else {
          const info = G.info();
          gh.push(note(`Connected to ${info.owner}/${info.repo}, but this board is only saved in this browser so far.`), btn('Save to GitHub', () => { d.close(); G.saveInteractive(); }, true));
        }
      }
      if (!d.open) return;
      body.replaceChildren(h('h3', {}, 'In this browser'),
        note(S.saveState === 'bad' ? 'The last change could not be saved. The disk or the browser\'s storage may be full. Loftboard tries again by itself.' : D.ok ? 'Every change is saved by itself, about half a second after you make it.' : 'This browser only allows a small copy of one board. Keep important work in a file.'),
        note(room + (keeps ? 'The browser has agreed to keep your boards when the disk gets full.' : 'The browser may clear your boards if the disk gets very full.') + ' Clearing the site\'s data always removes them.'),
        keeps ? '' : btn('Ask the browser to keep them', async () => { if (!(await A.askToKeep())) say('The browser said no for now. It often agrees after you use Loftboard more, or install it as an app.'); }),
        h('h3', {}, 'In a file on this computer'), ...file,
        ...(gh.length ? [h('h3', {}, 'On GitHub'), ...gh] : []));
    };
    activeDraw = draw;
    d.addEventListener('close', () => { if (activeDraw === draw) activeDraw = null; });
    draw();
  };
  LB.lateCommands.push(['saving', 'Where this board is saved', () => A.dialog(), { icon: 'save', group: 'File' }]);
})();
