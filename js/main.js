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
  LB.emit('ready'); LB.emit('sel');
})();
