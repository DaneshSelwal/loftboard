/* Loftboard start-up. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view;
  S.loadPrefs();
  let doc = null;
  try { doc = S.disk.load(); } catch (e) { /* nothing readable saved yet */ }
  R.init(); LB.input.init(); LB.ui.init();
  if (doc) { try { S.fromDoc(doc); } catch (e) { LB.emit('toast', { text: 'The last board could not be read, so this is an empty one.', bad: true }); } }
  LB.emit('sel');
})();
