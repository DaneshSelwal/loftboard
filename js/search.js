/* Loftboard search: run any command by name, and find words on the board. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, h = LB.h, L = LB.lateCommands;
  const textOf = (LB.itemText = (e) => (!e ? '' : e.type === 'table' ? (Array.isArray(e.cells) ? e.cells.flat().filter(Boolean).join(', ') : '') : e.text || ''));
  const found = (e) => ({ label: textOf(e).replace(/\s+/g, ' ').slice(0, 90), full: textOf(e).replace(/\s+/g, ' ').trim(), icon: e.type === 'frame' ? 'frame' : 'find', hint: e.type === 'frame' ? 'Frame' : 'On the board', run: () => { S.setTool('select'); S.select([e.id]); const b = LB.bounds(e); R.glide(R.fitBox(b, Math.min(R.w, R.h) * 0.3, Math.max(1, Math.min(S.view.z, 2)))); } });
  /** Lower is better. Whole words and early matches come first; letters in order still count. */
  const score = (text, q) => {
    const t = text.toLowerCase(), i = t.indexOf(q);
    if (i === 0) return 0; if (i > 0) return t[i - 1] === ' ' ? 1 : 2;
    const words = q.split(/\s+/); if (words.length > 1 && words.every((w) => t.includes(w))) return 3;
    let k = 0; for (const c of t) if (c === q[k]) k++;
    return k === q.length && q.length > 2 ? 5 : null;
  };
  /** Long text is searched to its end. A match past the part shown brings the words around it into the row. */
  const match = (r, q) => {
    const s = score(r.search || r.label, q);
    if (!r.full || r.full.length <= 90 || (s != null && s <= 3)) return { r, s };
    const deep = score(r.full, q);
    if (deep == null || deep > 3) return { r, s };
    const at = Math.max(0, r.full.toLowerCase().indexOf(deep === 3 ? q.split(/\s+/)[0] : q) - 30);
    return { r: { ...r, label: (at ? '…' : '') + r.full.slice(at, at + 90) }, s: deep };
  };
  LB.paletteExtras = []; // functions returning more rows
  const styleRows = () => {
    const set = (label, patch) => ({ label, icon: 'style', hint: 'Style', run: () => LB.ui.apply(patch) }), cap = (s) => s[0].toUpperCase() + s.slice(1), out = [];
    for (const c of Object.keys(LB.PALETTE)) out.push(set('Line colour: ' + c, { stroke: c }), set('Fill: ' + c, { fill: c }), set('Text colour: ' + c, { textColor: c }));
    out.push(set('Fill: none', { fill: 'none' }), set('Fill pattern: solid', { fillStyle: 'solid' }), set('Fill pattern: lines', { fillStyle: 'hatch' }), set('Fill pattern: crossed lines', { fillStyle: 'cross' }));
    for (const [v, n] of [[1, 'thin'], [2, 'medium'], [4, 'thick'], [8, 'extra thick']]) out.push(set('Line thickness: ' + n, { strokeWidth: v }));
    for (const v of ['solid', 'dashed', 'dotted']) out.push(set('Line style: ' + v, { strokeStyle: v }));
    for (const [v, n] of [[0, 'crisp'], [1, 'relaxed'], [2, 'sketchy']]) out.push(set('Drawn: ' + n, { sketch: v }));
    for (const v of ['sharp', 'round']) out.push(set('Corners: ' + v, { corner: v }));
    for (const [v, n] of [['straight', 'straight'], ['curve', 'curved'], ['elbow', 'right angles']]) out.push(set('Arrow path: ' + n, { route: v }));
    for (const k in LB.HEADS) out.push(set('Start of line: ' + LB.HEADS[k].toLowerCase(), { startHead: k }), set('End of line: ' + LB.HEADS[k].toLowerCase(), { endHead: k }));
    for (const k in LB.FONTS) out.push(set('Font: ' + LB.FONTS[k].name.toLowerCase(), { font: k }));
    for (const [v, n] of [[14, 'small'], [20, 'medium'], [28, 'large'], [44, 'extra large']]) out.push(set('Text size: ' + n, { fontSize: v }));
    out.push(set('Text: bold', { bold: true }), set('Text: not bold', { bold: false }));
    for (const v of ['left', 'center', 'right']) out.push(set('Align text: ' + v.replace('center', 'centre'), { align: v }));
    for (const v of ['top', 'middle', 'bottom']) out.push(set('Text position: ' + v, { vAlign: v }));
    for (const v of [25, 50, 75, 100]) out.push(set('Opacity: ' + v + '%', { opacity: v }));
    for (const t of LB.SHAPE_LIST) out.push({ label: 'Draw: ' + LB.SHAPES[t].name.toLowerCase(), icon: 'rect', hint: 'Shape', run: () => S.setTool(t) });
    for (const t of LB.SHAPE_LIST) if (S.selected().some((e) => LB.SHAPE_LIST.includes(e.type))) out.push({ label: 'Change shape: ' + LB.SHAPES[t].name.toLowerCase(), icon: 'rect', hint: 'Shape', run: () => { S.patch(S.selected().filter((e) => LB.SHAPE_LIST.includes(e.type) && !e.locked).map((e) => e.id), (e) => LB.fitText({ ...e, type: t })); S.commit(); } });
    for (const k in LB.PICTOS) out.push({ label: 'Icon: ' + LB.PICTOS[k][0].toLowerCase(), icon: 'icons', hint: 'Icon', run: () => LB.addIcon(k) });
    return out.map((r) => ({ ...r, label: cap(r.label) }));
  };
  LB.palette = (mode) => {
    LB.editor.close();
    let rows = [], at = 0, otherBoardRows = [];
    const finding = mode === 'find', C = LB.commands;
    const commands = finding ? [] : Object.values(C).filter((c) => c.id !== 'search' && !c.hide && (!c.when || c.when())).map((c) => ({ label: c.label, icon: c.icon, hint: LB.ui.keyOf(c), run: c.run }));
    const more = finding ? [] : styleRows().concat(LB.paletteExtras.flatMap((f) => f())), board = S.els.filter((e) => textOf(e).trim()).map(found);
    const input = h('input', { type: 'text', placeholder: finding ? 'Find words on this board or other boards' : 'What do you want to do?', 'aria-label': finding ? 'Find' : 'Search commands', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', spellcheck: 'false', autocomplete: 'off' }), list = h('div', { class: 'list', id: 'palette-list', role: 'listbox' });
    const mark = () => { [...list.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === at)); if (i === at) { b.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', b.id); } }); };
    const go = (r) => { d.close(); r.run(); };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      if (!q) rows = finding ? board.slice(0, 60) : commands;
      else {
        const pool = finding ? board.concat(otherBoardRows) : commands.concat(more, board, otherBoardRows);
        rows = pool.map((r, i) => {
          const m = match(r, q);
          return { r: m.r, s: m.s == null ? null : m.s + (r.other ? 0.5 : 0), i };
        }).filter((x) => x.s != null && !(finding && x.s > 3.5)).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, 60).map((x) => x.r);
      }
      at = 0;
      list.replaceChildren(...(rows.length ? rows.map((r, i) => h('button', { role: 'option', id: 'pal' + i, tabindex: -1, onclick: () => go(r), onpointermove: () => { if (at !== i) { at = i; mark(); } } }, h('span', { class: 'mi', icon: r.icon || 'more' }), h('span', { class: 'ml' }, r.label), h('small', {}, r.hint || ''))) : [h('p', { class: 'note' }, finding && !board.length && !otherBoardRows.length ? 'There is no text on this board yet.' : 'Nothing matches "' + input.value.trim() + '".')]));
      mark();
    };
    if (LB.db && LB.db.ok && LB.boards) {
      LB.db.all('boards').then((all) => {
        if (!d.open) return;
        const next = [];
        for (const r of all) {
          if (r.binned || r.id === S.boardId) continue;
          // One row for the board itself, so its name or a tag does not list everything on it. Command search already has these.
          if (finding) next.push({ label: 'Open board: ' + r.name, icon: 'boards', hint: Array.isArray(r.tags) && r.tags.length ? r.tags.join(', ') : 'Board', search: r.name + (Array.isArray(r.tags) ? ' ' + r.tags.join(' ') : ''), other: true, run: () => LB.boards.open(r.id) });
          for (const e of (r.doc && r.doc.items) || []) {
            const raw = textOf(e).replace(/\s+/g, ' ').trim();
            if (!raw) continue;
            const label = raw.slice(0, 90);
            next.push({
              label,
              icon: e.type === 'frame' ? 'frame' : 'boards',
              hint: 'In: ' + r.name,
              full: raw,
              other: true,
              run: async () => {
                await LB.boards.open(r.id);
                const hit = S.get(e.id);
                if (hit) {
                  S.setTool('select');
                  S.select([hit.id]);
                  R.glide(R.fitBox(LB.bounds(hit), Math.min(R.w, R.h) * 0.3, Math.max(1, Math.min(S.view.z, 2))));
                }
              },
            });
          }
        }
        otherBoardRows = next;
        if (input.value.trim()) draw();
      }).catch(() => {});
    }
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') at = Math.min(rows.length - 1, at + 1); else if (e.key === 'ArrowUp') at = Math.max(0, at - 1);
      else if (e.key === 'Enter') { e.preventDefault(); if (rows[at]) go(rows[at]); return; } else return;
      e.preventDefault(); mark();
    });
    const d = h('dialog', { class: 'palette', 'aria-label': finding ? 'Find on the board' : 'Search' }, input, list);
    d.addEventListener('close', () => d.remove()); d.addEventListener('pointerdown', (e) => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal(); draw(); input.focus();
  };
  L.push(['search', 'Search commands', () => LB.palette(), { keys: ['mod+k', '/'], icon: 'search', group: 'View' }], ['find', 'Find words on the board', () => LB.palette('find'), { keys: ['mod+f'], icon: 'find', group: 'View' }]);
})();
