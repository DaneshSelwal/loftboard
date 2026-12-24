/* Loftboard comments: pins with a short conversation. They are part of the board but never of an export. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, h = LB.h, L = LB.lateCommands;
  const SIZE = 30;
  LB.BUILDERS.comment = () => {};
  LB.OWN_TEXT.add('comment');
  LB.FIT.comment = (el) => el;
  LB.AREA.comment = () => null;
  S.showDone = false;
  const shown = (el) => !el.done || S.showDone || S.sel.has(el.id);
  // A pin keeps its size on screen at every zoom.
  LB.HIT.comment = (el, p, tol) => { if (!shown(el)) return 0; const k = 1 / S.view.z; return p[0] >= el.x - tol && p[0] <= el.x + SIZE * k + tol && p[1] <= el.y + tol && p[1] >= el.y - SIZE * k - tol ? 2 : 0; };
  S.cleaners.comment = (el, raw) => {
    el.w = el.h = 1; el.angle = 0; el.noBind = el.noRotate = true; el.done = !!raw.done; el.text = '';
    el.thread = (Array.isArray(raw.thread) ? raw.thread : []).slice(0, 500).filter((m) => m && typeof m.text === 'string').map((m) => ({ by: String(m.by || 'Guest').slice(0, 40), at: S.num(m.at, 0, 0, 1e15), text: m.text.slice(0, 5000) }));
    return el;
  };
  const real = (els) => els.filter((e) => e.type !== 'comment');
  for (const k of ['toCanvas', 'toSVG', 'box']) { const old = F[k]; F[k] = (els, o) => { const r = real(els); return old(r.length || (o && o.box) ? r : [LB.make('rect', { w: 10, h: 10, stroke: 'none', fill: 'none' })], o); }; }
  R.overlays.push((ctx) => {
    if (R.presenting) return;
    for (const el of S.els) {
      if (el.type !== 'comment' || !shown(el)) continue;
      const [x, y] = R.toScreen([el.x, el.y]);
      if (x < -40 || y < 0 || x > R.w + 40 || y > R.h + 40) continue;
      ctx.save(); ctx.translate(x, y); ctx.globalAlpha = el.done ? 0.5 : 1;
      ctx.fillStyle = S.sel.has(el.id) ? '#F0B93A' : '#16383A'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -15); ctx.arc(15, -15, 15, Math.PI, Math.PI / 2, false); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = S.sel.has(el.id) ? '#1C2B16' : '#fff'; ctx.font = '700 13px "Avenir Next","Segoe UI",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(el.done ? '✓' : String(el.thread.length || '…'), 15, -14.500); ctx.restore();
    }
  });
  let box = null, open = null;
  const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const shut = () => { if (!box) return; const id = open; box.remove(); box = null; open = null; const el = S.get(id); if (el && !el.thread.length) { S.set(S.els.filter((e) => e.id !== id), []); S.commit(); } };
  const place = () => { const el = S.get(open); if (!box) return; if (!el) return shut(); const p = R.toScreen([el.x, el.y]), b = box.getBoundingClientRect(); box.style.left = LB.clamp(p[0] + 40, 8, R.w - b.width - 8) + 'px'; box.style.top = LB.clamp(p[1] - 34, 62, R.h - b.height - 8) + 'px'; };
  const fill = () => {
    const el = S.get(open); if (!el || !box) return;
    const list = box.querySelector('.thread'); list.replaceChildren(...el.thread.map((m) => h('div', { class: 'msg' }, h('b', {}, m.by), h('small', {}, when(m.at)), h('p', {}, m.text)))); list.scrollTop = 1e6;
    box.querySelector('.done').textContent = el.done ? 'Reopen' : 'Resolve';
  };
  LB.openComment = (id) => {
    if (open === id) return; shut(); open = id;
    const input = h('textarea', { rows: 2, placeholder: 'Write a comment', 'aria-label': 'Comment' });
    const send = () => { const t = input.value.trim(); if (!t) return; S.patch([open], (e) => ({ ...e, done: false, thread: e.thread.concat([{ by: S.who || 'Me', at: Date.now(), text: t }]) })); S.commit(); input.value = ''; fill(); place(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape') { e.stopPropagation(); shut(); S.select([]); } });
    box = h('div', { class: 'comment-box', role: 'dialog', 'aria-label': 'Comment' }, h('div', { class: 'thread' }), input, h('div', { class: 'row' }, h('button', { class: 'btn main slim', onclick: send }, 'Send'), h('button', { class: 'btn slim done', onclick: () => { const id2 = open, d = !S.get(id2).done; S.patch([id2], { done: d }); S.commit(); if (d) { shut(); S.select([]); LB.emit('toast', { text: 'Resolved', action: { label: 'Undo', run: () => S.undo() } }); } else fill(); } }), h('button', { class: 'btn slim', onclick: () => { const id2 = open; box.remove(); box = null; open = null; S.set(S.els.filter((e) => e.id !== id2), []); S.commit(); } }, 'Delete')));
    document.body.append(box); fill(); place(); input.focus({ preventScroll: true });
  };
  LB.on('frame', place); LB.on('els', fill);
  LB.on('press', () => setTimeout(() => { const one = S.sel.size === 1 && S.selected()[0]; if (!one || one.id !== open) shut(); }, 0));
  addEventListener('pointerup', () => setTimeout(() => { if (S.tool !== 'select' || LB.input.busy() || R.presenting) return; const one = S.sel.size === 1 && S.selected()[0]; if (one && one.type === 'comment') LB.openComment(one.id); }, 0));
  LB.TOOLS.comment = () => ({ move() {}, cancel() {}, up(e) { const p = LB.pointAt(e), el = LB.make('comment', { x: p[0], y: p[1], w: 1, h: 1, angle: 0, noBind: true, noRotate: true, thread: [], done: false, text: '' }); S.set(S.els.concat([el]), [el.id]); S.commit(); S.setTool('select'); LB.openComment(el.id); } });
  L.push(['tool-comment', 'Comment', () => S.setTool('comment'), { keys: ['shift+n'], icon: 'comment', group: 'Tools' }],
    ['show-done', 'Show or hide resolved comments', () => { S.showDone = !S.showDone; R.redrawTop(); LB.emit('toast', { text: S.showDone ? 'Resolved comments are shown' : 'Resolved comments are hidden' }); }, { icon: 'comment', group: 'View', when: () => S.els.some((e) => e.type === 'comment' && e.done) }]);
})();
