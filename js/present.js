/* Loftboard presenting: frames become slides, full screen, moved through with the keyboard. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, h = LB.h;
  const P = (LB.present = { i: 0 });
  let list = [], back = null, bar = null, wasTool = 'select';
  const current = () => S.get(list[P.i]) || null;
  const boxOf = (f) => (f ? LB.bounds(f) : LB.joinBoxes(S.els.map(LB.paintBounds)));
  P.start = (id) => {
    if (R.presenting) return;
    LB.editor.close();
    if (!S.els.length) return LB.emit('toast', { text: 'Draw something first, then present it.' });
    list = LB.frames().map((f) => f.id);
    P.i = Math.max(0, list.indexOf(id));
    back = { view: S.view, sel: [...S.sel] }; wasTool = S.tool;
    S.select([]); S.setTool('select');
    R.presenting = true; R.plain = true; R.skip = (el) => el.type === 'frame';
    document.body.classList.add('presenting');
    bar = h('div', { id: 'present-bar', role: 'toolbar', 'aria-label': 'Presenting' });
    document.body.append(bar);
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    show(true); LB.emit('sel');
  };
  P.stop = () => {
    if (!R.presenting) return;
    R.presenting = R.plain = false; R.skip = null; R.spot = null;
    document.body.classList.remove('presenting'); bar.remove(); bar = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    S.setTool(wasTool); R.stopAnim(); R.setView(back.view); S.select(back.sel); R.redraw();
  };
  P.go = (d) => { const n = LB.clamp(P.i + d, 0, Math.max(0, list.length - 1)); if (n !== P.i) { P.i = n; show(); } };
  P.to = (id) => { const i = list.indexOf(id); if (i >= 0) { P.i = i; show(); } };
  const view = () => R.fitBox(boxOf(current()), current() ? Math.min(R.w, R.h) * 0.03 : 50, 8);
  function show(now) {
    R.spot = null;
    now ? (R.stopAnim(), R.setView(view())) : R.glide(view(), 480);
    const btn = (label, icon, run, on) => h('button', { 'aria-label': label, 'data-tip': label, icon, onclick: run, 'aria-pressed': on == null ? null : String(on), disabled: run === null });
    bar.replaceChildren(
      btn('Previous', 'prev', () => P.go(-1)), h('span', {}, list.length ? P.i + 1 + ' / ' + list.length : 'Whole board'), btn('Next', 'next', () => P.go(1)),
      btn('Laser pointer  K', 'laser', () => tool('laser'), S.tool === 'laser'), btn('Pen  P', 'pen', () => tool('pen'), S.tool === 'pen'), btn('Spotlight  L', 'spotlight', () => tool('spotlight'), S.tool === 'spotlight'), btn('Stop  Esc', 'close', P.stop));
  }
  const tool = (t) => { S.setTool(S.tool === t ? 'select' : t); show2(); };
  const show2 = () => { const on = { 'Laser pointer  K': 'laser', 'Pen  P': 'pen', 'Spotlight  L': 'spotlight' }; bar.querySelectorAll('button').forEach((b) => { const t = on[b.dataset.tip]; if (t) b.setAttribute('aria-pressed', String(S.tool === t)); }); };
  addEventListener('resize', () => { if (R.presenting) setTimeout(() => R.presenting && R.setView(view()), 0); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && R.presenting) P.stop(); });

  LB.keyFirst.push((e) => {
    if (!R.presenting || e.metaKey || e.ctrlKey) return false;
    const k = e.key;
    if (k === 'Escape') { if (R.spot) { R.spot = null; R.redrawTop(); } else if (S.tool !== 'select') tool(S.tool); else P.stop(); }
    else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) P.go(1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) P.go(-1);
    else if (k === 'Home') P.go(-1e4); else if (k === 'End') P.go(1e4);
    else if (k === 'k') tool('laser'); else if (k === 'p') tool('pen'); else if (k === 'l') tool('spotlight');
    return true;
  });
  // While presenting, a click follows a link or moves on, and never changes the board.
  const old = LB.input.filter;
  LB.input.filter = (e) => {
    if (!R.presenting) return old ? old(e) : false;
    if (S.tool !== 'select') return false;
    const p = LB.pointAt(e), hit = S.els.slice().reverse().find((el) => el.link && LB.hit(el, p, 6));
    if (hit) LB.follow(hit.link); else P.go(1);
    return true;
  };
  // Everything outside the current slide is covered.
  R.overlays.unshift((ctx) => {
    if (!R.presenting) return;
    const f = current();
    if (!f) return;
    const p = R.toScreen([f.x, f.y]), z = S.view.z;
    ctx.save(); ctx.fillStyle = LB.BG[S.theme]; ctx.beginPath(); ctx.rect(0, 0, R.w, R.h); ctx.rect(p[0], p[1], f.w * z, f.h * z); ctx.fill('evenodd'); ctx.restore();
  });
  R.under.push((ctx) => {
    if (!R.presenting) return;
    const f = current();
    if (f) { ctx.fillStyle = LB.color('paper', 'fill', S.theme); ctx.fillRect(f.x, f.y, f.w, f.h); }
  });
  LB.lateCommands.push(['present', 'Present', () => P.start(S.sel.size === 1 && S.selected()[0].type === 'frame' ? [...S.sel][0] : null), { keys: ['mod+enter'], icon: 'play', group: 'Slides' }]);
})();
