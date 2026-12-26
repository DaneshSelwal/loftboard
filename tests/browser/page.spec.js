const { test, expect } = require('@playwright/test');
const H = require('./help');
test('every check on the checks page passes', async ({ page }) => {
  await page.goto('/tests/index.html'); await expect(page.locator('#sum')).toHaveText(/checks/, { timeout: 40000 });
  const bad = await page.locator('li.no').allTextContents(); expect(bad).toEqual([]); await expect(page.locator('#sum')).toHaveText(/^All \d+ checks passed$/);
});
test('without a relay there is no Share button, and the app works', async ({ context }) => {
  const p = await H.open(context); await expect(p.locator('#share')).toHaveCount(0); await expect(p.getByRole('button', { name: 'Work together' })).toBeVisible();
  await p.getByRole('button', { name: 'Work together' }).click(); await expect(p.getByText('STUN server')).toBeVisible(); await expect(p.getByText('will still fail')).toBeVisible(); await expect(p.getByText('Share a link')).toHaveCount(0);
  await p.keyboard.press('Escape'); await H.box(p, 300, 300); expect(await H.count(p)).toBe(1); await H.saved(p); H.clean(p);
});
test('a room link says so plainly when there is no relay', async ({ context }) => {
  const p = await H.open(context, '#room=' + 'A'.repeat(43)); await expect(p.locator('.toast')).toContainText('not switched on'); expect(await p.evaluate(() => location.hash)).toBe(''); H.clean(p);
});
