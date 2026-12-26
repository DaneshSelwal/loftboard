const net = require('net');
const { expect } = require('@playwright/test');
const H = (module.exports = {});
/** Open the app and wait until it is ready. Collects page errors. */
H.open = async (ctx, hash) => {
  const page = await ctx.newPage(); page.errors = []; page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.goto('/index.html' + (hash || '')); await H.ready(page); return page;
};
H.ready = (page) => page.waitForFunction(() => window.LB && LB.store.ready && LB.store.boardId);
H.box = async (page, x, y) => { await page.keyboard.press('r'); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y + 60, { steps: 4 }); await page.mouse.up(); await page.keyboard.press('Escape'); };
H.stroke = async (page, x, y) => { await page.keyboard.press('p'); await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i < 12; i++) await page.mouse.move(x + i * 9, y + (i % 3) * 8); await page.mouse.up(); };
H.count = (page) => page.evaluate(() => LB.store.els.length);
/** Everything on the board, in order, in a form two browsers can be compared by. */
H.items = (page) => page.evaluate(() => JSON.stringify(LB.store.els.map((e) => [e.id, e.type, Math.round(e.x), Math.round(e.y), e.text, e.fill, e.src || ''])));
H.same = async (pages, n) => { await expect(async () => { const all = await Promise.all(pages.map(H.items)); for (const a of all) expect(a).toBe(all[0]); if (n != null) expect(JSON.parse(all[0]).length).toBe(n); }).toPass({ timeout: 25000 }); };
H.saved = (page) => expect(page.locator('#save-sign')).toHaveText('Saved');
H.clean = (...pages) => { for (const p of pages) expect(p.errors).toEqual([]); };
/** A wire between one browser and the relay that a test can cut. */
H.wire = () => new Promise((ok) => {
  const open = new Set(); let on = true;
  const s = net.createServer((a) => { if (!on) return a.destroy(); const b = net.connect(8787, '127.0.0.1'); for (const x of [a, b]) { open.add(x); x.on('error', () => {}); x.on('close', () => { open.delete(x); a.destroy(); b.destroy(); }); } a.pipe(b); b.pipe(a); });
  s.listen(0, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + s.address().port, cut() { on = false; for (const x of open) x.destroy(); }, mend() { on = true; }, close() { on = false; for (const x of open) x.destroy(); s.close(); } }));
});
