/* Loftboard start-up. */
(async function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  S.loadPrefs();
  R.init(); LB.input.init(); LB.ui.init();
  let doc = null;
  try { doc = await S.disk.load(); } catch (e) { if (!S.boardId) S.boardId = LB.uid(); }
  if (doc) { try { S.fromDoc(doc); } catch (e) { LB.emit('toast', { text: 'The last board could not be read, so this is an empty one.', bad: true }); } }
  S.ready = true;
  // A view link opens as a new board, so it never replaces your own work.
  if (location.hash.startsWith('#board=')) {
    try { const shared = await LB.files.readLink(location.hash); location.hash = ''; await LB.files.openDoc(shared); }
    catch (e) { LB.emit('toast', { text: 'This link is damaged or incomplete, so the board could not be opened.', bad: true }); }
  }
  if (location.hash.startsWith('#join=')) { const code = location.hash.slice(6); location.hash = ''; LB.live.dialog(code); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  LB.emit('ready'); LB.emit('sel');
})();
