const { test, expect } = require('@playwright/test');
const H = require('./help');
const reopen = async (ctx) => H.open(ctx);

test('closing the tab right after a stroke keeps it', async ({ context }) => {
  const a = await H.open(context); await H.box(a, 300, 200); await H.saved(a);
  for (let i = 2; i < 6; i++) { const p = i === 2 ? a : (await reopen(context)); await H.stroke(p, 300, 200 + i * 60); expect(await H.count(p)).toBe(i); await p.close({ runBeforeUnload: true }); }
  const z = await reopen(context); expect(await H.count(z)).toBe(5); H.clean(z);
});
test('reloading right after a stroke keeps it', async ({ context }) => {
  const p = await H.open(context); await H.stroke(p, 300, 300); await p.reload(); await H.ready(p); expect(await H.count(p)).toBe(1); H.clean(p);
});
test('text that is still being typed is kept', async ({ context }) => {
  const p = await H.open(context); await H.box(p, 300, 200); await p.mouse.dblclick(345, 230); await p.keyboard.type('Hello there'); await p.reload(); await H.ready(p);
  expect(await p.evaluate(() => LB.store.els[0].text)).toBe('Hello there');
});
test('the same board in two tabs: both tabs keep their work', async ({ context }) => {
  const a = await H.open(context); await H.box(a, 250, 200); await H.saved(a); const b = await H.open(context); await H.same([a, b], 1);
  await a.bringToFront(); await H.stroke(a, 300, 400); await b.bringToFront(); await H.stroke(b, 600, 400); await H.same([a, b], 3);
  await H.stroke(b, 600, 500); await b.close({ runBeforeUnload: true }); await a.bringToFront(); await H.stroke(a, 300, 500); await a.close({ runBeforeUnload: true });
  const z = await reopen(context); expect(await H.count(z)).toBe(5); H.clean(a, b, z);
});
test('two tabs on different boards, both closed right after a stroke', async ({ context }) => {
  const a = await H.open(context); await H.box(a, 250, 200); await H.saved(a); const first = await a.evaluate(() => LB.store.boardId);
  const b = await H.open(context); await b.evaluate(() => LB.boards.create()); await H.box(b, 250, 200); await H.saved(b);
  await a.bringToFront(); await H.stroke(a, 300, 400); await a.close({ runBeforeUnload: true }); await H.stroke(b, 300, 400); await H.stroke(b, 300, 500); await b.close({ runBeforeUnload: true });
  const z = await reopen(context); expect(await H.count(z)).toBe(3); await z.evaluate((id) => LB.boards.open(id), first); expect(await H.count(z)).toBe(2); H.clean(z);
});
test('a long drag is saved along the way', async ({ context }) => {
  const p = await H.open(context); await H.box(p, 300, 200); await H.saved(p); const before = await p.evaluate(async () => (await LB.db.get('boards', LB.store.boardId)).updated);
  await p.mouse.move(301, 230); await p.mouse.down(); for (let i = 0; i < 40; i++) { await p.mouse.move(320 + i * 5, 240); await p.waitForTimeout(80); }
  const during = await p.evaluate(async () => (await LB.db.get('boards', LB.store.boardId)).updated); await p.mouse.up(); expect(during).toBeGreaterThan(before);
});
test('a picture survives closing the tab right away', async ({ context }) => {
  const p = await H.open(context);
  await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 900; c.height = 700; const x = c.getContext('2d'); for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${i * 7},80%,50%)`; x.fillRect((i * 37) % 900, (i * 53) % 700, 60, 60); } const b = await new Promise((r) => c.toBlob(r)); await LB.addPictures([new File([b], 'a.png', { type: 'image/png' })]); });
  await expect.poll(() => H.count(p)).toBe(1); await p.close({ runBeforeUnload: true });
  const z = await reopen(context); expect(await z.evaluate(() => { const e = LB.store.els[0]; return e.type + ' ' + LB.store.assets.has(e.src); })).toBe('image true'); H.clean(z);
});
test('boards from earlier versions still open', async ({ context }) => {
  const p = await H.open(context); await H.box(p, 300, 200); await H.saved(p);
  // The quick copy as version 0.1 wrote it: one record with the whole board, newer than the database.
  await p.evaluate(async () => { const r = await LB.db.get('boards', LB.store.boardId), it = r.doc.items[0]; window.OLD = JSON.stringify({ id: r.id, name: 'From before', updated: Date.now() + 5000, count: 2, doc: { ...r.doc, name: 'From before', items: [it, { ...it, id: 'older1', x: it.x + 200 }] } }); addEventListener('pagehide', () => localStorage.setItem('loftboard.last', window.OLD)); });
  await p.reload(); await H.ready(p); expect(await p.evaluate(() => [LB.store.els.length, LB.store.name])).toEqual([2, 'From before']); H.clean(p);
});
test('a full disk is said plainly, and saving starts again when there is room', async ({ context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test shrink the disk');
  // The limit is set before the app opens, because Chromium remembers the free space for a while.
  const first = await context.newPage(), c = await context.newCDPSession(first); await c.send('Storage.overrideQuotaForOrigin', { origin: 'http://127.0.0.1:8417', quotaSize: 1.5e6 });
  const p = await H.open(context); await H.box(p, 300, 200); await H.saved(p);
  await p.evaluate(() => { const s = LB.store, e = s.els[0]; s.set(s.els.concat(Array.from({ length: 4000 }, (x, i) => ({ ...e, id: 'n' + i, x: i * 3, text: 'word '.repeat(60) + i })))); s.commit(); });
  await expect(p.locator('#save-sign')).toHaveText('Not saved'); await expect(p.locator('.toast')).toContainText('no room left'); await expect(p.locator('.toast button')).toHaveText('Save to file');
  await c.send('Storage.overrideQuotaForOrigin', { origin: 'http://127.0.0.1:8417' }); await expect(p.locator('#save-sign')).toHaveText('Saved', { timeout: 30000 });
  await p.reload(); await H.ready(p); expect(await H.count(p)).toBe(4001);
});
test('a file on the computer is kept up to date, and never overwritten blindly', async ({ context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can write to a file by itself');
  const p = await H.open(context); await H.box(p, 300, 200);
  // The system's own file window cannot be used in a test, so a real file handle from the browser's private folder stands in.
  await p.evaluate(() => { window.showSaveFilePicker = async () => (await navigator.storage.getDirectory()).getFileHandle('mine.loft', { create: true }); });
  const read = () => p.evaluate(async () => { const t = await (await (await (await navigator.storage.getDirectory()).getFileHandle('mine.loft')).getFile()).text(); try { return JSON.parse(t).items.length; } catch (e) { return t; } });
  await p.locator('#save-sign').click(); await p.getByRole('button', { name: 'Choose a file' }).click(); await expect(p.getByText('also goes to mine.loft')).toBeVisible(); expect(await read()).toBe(1);
  await p.keyboard.press('Escape'); await H.stroke(p, 300, 400); await expect.poll(read).toBe(2);
  await p.reload(); await H.ready(p); await H.stroke(p, 300, 500); await expect.poll(read).toBe(3);
  await p.evaluate(async () => { const w = await (await (await navigator.storage.getDirectory()).getFileHandle('mine.loft')).createWritable(); await w.write('changed elsewhere'); await w.close(); });
  await H.stroke(p, 300, 600); await expect(p.locator('#save-sign')).toHaveText('File paused'); expect(await read()).toBe('changed elsewhere'); H.clean(p);
});
