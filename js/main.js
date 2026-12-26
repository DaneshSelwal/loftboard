/* Loftboard start-up. */
(async function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  S.loadPrefs();
  R.init(); LB.input.init(); LB.ui.init();
  let doc = null;
  try { doc = await S.disk.load(); } catch (e) { if (!S.boardId) S.boardId = LB.uid(); }
  if (doc) { try { S.fromDoc(doc); if (S.disk.inDb) S.wasSaved(); } catch (e) { LB.emit('toast', { text: 'The last board could not be read, so this is an empty one.', bad: true }); } }
  S.ready = true;
  const fromLink = async () => {
    const hash = location.hash, bad = (text) => LB.emit('toast', { text, bad: true });
    if (!/^#(board|join|room|look)=/.test(hash)) return;
    history.replaceState(null, '', location.pathname + location.search); // keys do not stay in the address bar or the history
    if (hash.startsWith('#join=')) return LB.live.dialog(hash.slice(6));
    if (hash.startsWith('#board=')) {
      // A view link opens as a new board, so it never replaces your own work.
      try { await LB.files.openDoc(await LB.files.readLink(hash)); } catch (e) { bad('This link is damaged or incomplete, so the board could not be opened.'); }
      return;
    }
    const share = LB.live.readRoomLink(hash);
    if (!share) return bad('This link is incomplete. Copy the whole link and try again.');
    try { await LB.live.joinRoom(share); } catch (e) { bad(e.message); }
  };
  addEventListener('hashchange', fromLink);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  LB.emit('ready'); LB.emit('sel');
  await fromLink();
})();
