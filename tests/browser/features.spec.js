const { test, expect } = require('@playwright/test');
const H = require('./help');

test('boards can be searched and tagged, tags persist across reload, and Find jumps across boards', async ({ context }) => {
  const p = await H.open(context);

  // Board 1: Auth Plan
  await p.evaluate(() => LB.boards.rename(LB.store.boardId, 'Auth Plan'));
  await H.box(p, 260, 220);
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'OAuth PKCE flow' }); S.commit(); return S.saveNow(); });
  await H.saved(p);

  // Board 2: Billing Notes
  await p.evaluate(() => LB.boards.create({ name: 'Billing Notes' }));
  await H.box(p, 260, 220);
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Stripe webhook retry' }); S.commit(); return S.saveNow(); });
  await H.saved(p);

  // Tag Auth Plan in Boards dialog
  await p.getByRole('button', { name: 'Boards' }).click();
  const authCard = p.locator('.board-card', { hasText: 'Auth Plan' });
  await authCard.getByRole('button', { name: 'Tags' }).click();
  await p.getByLabel('Board tags').fill('security, backend');
  await p.getByLabel('Board tags').press('Enter');
  await expect(p.locator('.tag-bar').getByRole('button', { name: 'security' })).toBeVisible();
  await expect(authCard.locator('.board-tags')).toContainText('backend');
  await p.keyboard.press('Escape');

  // Reload and confirm tags persist across saves/reloads
  await p.reload();
  await H.ready(p);
  await p.getByRole('button', { name: 'Boards' }).click();
  await expect(p.locator('.tag-bar').getByRole('button', { name: 'security' })).toBeVisible();

  // Filter by tag and search by inside text
  await p.locator('.tag-bar').getByRole('button', { name: 'security' }).click();
  await expect(p.locator('.board-card', { hasText: 'Auth Plan' })).toBeVisible();
  await expect(p.locator('.board-card', { hasText: 'Billing Notes' })).toHaveCount(0);

  await p.locator('.tag-bar').getByRole('button', { name: 'All' }).click();
  await p.getByLabel('Search boards').fill('webhook');
  await expect(p.locator('.board-card', { hasText: 'Billing Notes' })).toContainText('Match: Stripe webhook retry');
  await expect(p.locator('.board-card', { hasText: 'Auth Plan' })).toHaveCount(0);

  // Open Auth Plan, then use Find across boards to jump straight to Billing Notes
  await p.getByLabel('Search boards').fill('');
  await p.locator('.board-card', { hasText: 'Auth Plan' }).locator('.card').click();
  await expect(p.locator('#board-name')).toHaveValue('Auth Plan');

  await p.evaluate(() => LB.palette('find'));
  await p.getByRole('combobox', { name: 'Find' }).fill('webhook');
  const hit = p.getByRole('option', { name: /Stripe webhook retry/ });
  await expect(hit).toBeVisible();
  await expect(hit).toContainText('In: Billing Notes');
  await hit.click();

  await expect(p.locator('#board-name')).toHaveValue('Billing Notes');
  await expect.poll(() => p.evaluate(() => LB.store.selected()[0]?.text)).toBe('Stripe webhook retry');
  H.clean(p);
});

test('minimap pans the board and outline selects, filters, reorders, and locks items', async ({ context }) => {
  const p = await H.open(context);

  await p.evaluate(() => {
    const S = LB.store;
    const f = LB.make('frame', { x: 40, y: 40, w: 300, h: 200, order: 1, text: 'Slide 1' });
    const a = LB.make('rect', { x: 80, y: 90, w: 120, h: 60, text: 'Alpha' });
    const b = LB.make('rect', { x: 1100, y: 700, w: 140, h: 70, text: 'Beta' });
    S.set([f, a, b]);
    S.commit();
  });

  // Minimap toggle and drag to pan
  await p.locator('#minimap-btn').click();
  await expect(p.locator('#minimap')).toBeVisible();
  const beforeView = await p.evaluate(() => ({ ...LB.store.view }));
  const box = await p.locator('#minimap canvas').boundingBox();
  await p.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.85, { steps: 4 });
  await p.mouse.up();
  const afterView = await p.evaluate(() => ({ ...LB.store.view }));
  expect(afterView.x).not.toBe(beforeView.x);
  expect(afterView.y).not.toBe(beforeView.y);

  // Outline toggle, filter, jump, lock/unlock, reorder
  await p.locator('#outline-btn').click();
  await expect(p.locator('#outline')).toBeVisible();
  await expect(p.locator('#outline .outline-pick')).toHaveCount(3);

  await p.getByLabel('Filter outline').fill('Beta');
  await expect(p.locator('#outline .outline-pick')).toHaveCount(1);
  await p.locator('#outline .outline-pick', { hasText: 'Beta' }).click();
  expect(await p.evaluate(() => LB.store.selected()[0]?.text)).toBe('Beta');

  await p.getByRole('button', { name: 'Lock: Beta' }).click();
  expect(await p.evaluate(() => LB.store.els.find((e) => e.text === 'Beta')?.locked)).toBe(true);
  await p.getByRole('button', { name: 'Unlock: Beta' }).click();
  expect(await p.evaluate(() => !!LB.store.els.find((e) => e.text === 'Beta')?.locked)).toBe(false);

  await p.getByLabel('Filter outline').fill('');
  const beforeOrder = await p.evaluate(() => LB.store.els.map((e) => e.text));
  await p.getByRole('button', { name: 'Send backward: Beta' }).click();
  const afterOrder = await p.evaluate(() => LB.store.els.map((e) => e.text));
  expect(afterOrder).not.toEqual(beforeOrder);
  expect(afterOrder[1]).toBe('Beta');
  H.clean(p);
});

test('export supports Auto light/dark SVG, Copy SVG, single-frame export, and Mermaid export', async ({ context }) => {
  const p = await H.open(context);

  await p.evaluate(() => {
    const S = LB.store;
    const d = LB.fromText('Login -> Check? -> Home: yes').els;
    const first = d.find((e) => e.text === 'Login');
    const frame = LB.make('frame', { x: first.x - 20, y: first.y - 20, w: first.w + 40, h: first.h + 40, order: 1, text: 'Only Slide' });
    const outside = LB.make('rect', { x: 2200, y: 2200, w: 120, h: 60, text: 'Outside' });
    S.set([frame, ...d, outside]);
    S.commit();
  });

  await p.getByRole('button', { name: 'Export' }).click();
  await p.getByRole('button', { name: 'Auto' }).click();
  await expect(p.getByText('Auto SVG adapts to light and dark mode.')).toBeVisible();

  await p.getByRole('button', { name: 'Frame' }).click();
  await expect(p.getByLabel('Frame to export')).toContainText('Only Slide');
  await expect(p.getByRole('button', { name: 'Copy SVG' })).toBeVisible();
  await expect(p.getByRole('button', { name: 'Copy Mermaid' })).toBeVisible();

  const outputs = await p.evaluate(() => ({
    svg: LB.files.toSVG(LB.store.els, { theme: 'auto', bg: true }),
    mermaid: LB.toMermaid(LB.store.els),
  }));
  expect(outputs.svg).toContain('@media (prefers-color-scheme:dark)');
  expect(outputs.mermaid).toContain('flowchart');
  expect(outputs.mermaid).toContain('Login');
  expect(outputs.mermaid).toContain('Check?');
  expect(outputs.mermaid).toContain('Home');
  expect(outputs.mermaid).toContain('yes');
  H.clean(p);
});

test('old boards without tags open cleanly', async ({ context }) => {
  const p = await H.open(context);

  await p.evaluate(async () => {
    const doc = {
      app: 'loftboard',
      format: 1,
      name: 'Legacy Board',
      grid: 'dots',
      view: { x: 0, y: 0, z: 1 },
      items: [LB.make('rect', { x: 40, y: 40, w: 120, h: 60, text: 'Old item' })],
    };
    await LB.db.put('boards', { id: 'legacy-board-1', name: 'Legacy Board', updated: Date.now() - 5000, count: 1, doc });
  });

  await p.getByRole('button', { name: 'Boards' }).click();
  await p.locator('.board-card', { hasText: 'Legacy Board' }).locator('.card').click();
  await expect(p.locator('#board-name')).toHaveValue('Legacy Board');
  expect(await p.evaluate(() => LB.store.els[0]?.text)).toBe('Old item');
  H.clean(p);
});
