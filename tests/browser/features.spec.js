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

test('the outline is not rebuilt while an item is dragged', async ({ context }) => {
  const p = await H.open(context);
  await p.evaluate(() => {
    const S = LB.store;
    S.set([LB.make('rect', { x: 0, y: 0, w: 100, h: 60, text: 'Alpha' }), LB.make('rect', { x: 300, y: 0, w: 100, h: 60, text: 'Beta' })]);
    S.commit();
  });
  await p.locator('#outline-btn').click();
  await expect(p.locator('#outline .outline-pick')).toHaveCount(2);
  const changes = await p.evaluate(async () => {
    const S = LB.store, id = S.els[0].id;
    let n = 0;
    const seen = new MutationObserver((list) => { n += list.filter((m) => m.type === 'childList').length; });
    seen.observe(document.querySelector('.outline-list'), { childList: true });
    for (let i = 1; i <= 30; i++) { S.patch([id], { x: i * 4 }); await new Promise((r) => setTimeout(r, 5)); }
    S.commit();
    await new Promise((r) => setTimeout(r, 500));
    seen.disconnect();
    return n;
  });
  expect(changes).toBe(0);
  // It still follows real changes.
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Renamed' }); S.commit(); });
  await expect(p.locator('#outline')).toContainText('Renamed');
  H.clean(p);
});

test('the style panel and the minimap never cover each other', async ({ context }) => {
  const p = await H.open(context);
  await H.box(p, 300, 220);
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Hello' }); S.commit(); S.select([S.els[0].id]); });
  await p.locator('#minimap-btn').click();
  for (const [width, height, scale] of [[1280, 760, 1], [1280, 620, 1], [1280, 760, 1.3], [390, 760, 1]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate((z) => document.documentElement.style.setProperty('--ui-zoom', z), scale);
    await expect(p.locator('#inspector')).toBeVisible();
    await expect(p.locator('#minimap')).toBeVisible();
    const a = await p.locator('#inspector').boundingBox(), b = await p.locator('#minimap').boundingBox();
    const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    expect(apart, `${width}x${height} at ${scale}: ${JSON.stringify([a, b])}`).toBe(true);
    expect(a.height).toBeGreaterThan(100);
  }
  H.clean(p);
});

test('outline buttons reorder slides and items and keep the keyboard in place', async ({ context }) => {
  const p = await H.open(context);
  await p.evaluate(() => {
    const S = LB.store, rect = (x, text) => LB.make('rect', { x, y: 500, w: 100, h: 60, text });
    const frame = (x, order, text) => LB.make('frame', { x, y: 0, w: 300, h: 200, order, text });
    S.set([rect(0, 'Alpha'), frame(0, 1, 'Intro'), frame(400, 2, 'Middle'), frame(800, 3, 'End'), rect(300, 'Beta')]);
    S.commit();
  });
  await p.locator('#outline-btn').click();
  const names = p.locator('#outline .outline-pick .ml'), focused = () => p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent);
  await expect(names).toHaveText(['Intro', 'Middle', 'End', 'Beta', 'Alpha']);

  await p.getByRole('button', { name: 'Show slide later: Intro' }).focus();
  await p.keyboard.press('Enter');
  await expect(names).toHaveText(['Middle', 'Intro', 'End', 'Beta', 'Alpha']);
  expect(await p.evaluate(() => LB.frames().map((f) => f.text))).toEqual(['Middle', 'Intro', 'End']);
  expect(await focused()).toBe('Show slide later: Intro');

  // Frames between two items do not swallow the move. At the end of the list the row takes the focus.
  await p.getByRole('button', { name: 'Send backward: Beta' }).focus();
  await p.keyboard.press('Enter');
  await expect(names).toHaveText(['Middle', 'Intro', 'End', 'Alpha', 'Beta']);
  expect(await focused()).toBe('Beta');

  await p.getByRole('button', { name: 'Lock: Alpha', exact: true }).focus();
  await p.keyboard.press('Enter');
  await expect(p.getByRole('button', { name: 'Unlock: Alpha' })).toBeFocused();
  H.clean(p);
});

test('Find reads long text to its end, and a board name or tag gives one row', async ({ context }) => {
  const p = await H.open(context);
  await p.evaluate(async () => {
    const S = LB.store, rect = (x, text) => LB.make('rect', { x, y: 0, w: 200, h: 100, text }), long = 'Plain words that go on for a while. '.repeat(5);
    S.set([rect(0, long + 'The zebra is here.')]);
    S.commit();
    const items = [rect(0, long + 'A walrus hides.'), rect(300, 'Second'), rect(600, 'Third')];
    await LB.db.put('boards', { id: 'other-board-1', name: 'Quarterly', tags: ['finance'], updated: Date.now() - 5000, count: 3, doc: { app: 'loftboard', format: 1, name: 'Quarterly', grid: 'dots', view: { x: 0, y: 0, z: 1 }, items } });
    LB.palette('find');
  });
  const find = p.getByRole('combobox', { name: 'Find' }), rows = p.getByRole('option');
  await find.fill('zebra');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('zebra is here');
  await find.fill('walrus');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('walrus');
  for (const q of ['quarterly', 'finance']) {
    await find.fill(q);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Open board: Quarterly');
  }
  await rows.click();
  await expect(p.locator('#board-name')).toHaveValue('Quarterly');
  H.clean(p);
});
