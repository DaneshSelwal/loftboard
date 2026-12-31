const { test, expect, chromium, firefox, webkit } = require('@playwright/test');
const H = require('./help');
const kinds = { chromium, firefox, webkit };
let open = [];
/** A separate browser: its own program, storage and wire to the relay. */
async function person(kind, relay = true) {
  const browser = await kinds[kind].launch(), ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:8417', viewport: { width: 1280, height: 760 } }), wire = relay ? await H.wire() : null;
  if (wire) await ctx.addInitScript((u) => { window.LOFTBOARD_RELAY = u; }, wire.url);
  const me = { ctx, wire, browser, open: (hash) => H.open(ctx, hash) }; open.push(me); return me;
}
test.afterEach(async () => { for (const p of open) { await p.browser.close(); if (p.wire) p.wire.close(); } open = []; });
async function share(page) {
  await page.locator('#share').click(); await page.getByRole('button', { name: 'Make the link' }).click(); const f = page.locator('textarea.code-input'); await expect(f).toHaveValue(/#room=/); const edit = await f.inputValue();
  await page.getByRole('button', { name: 'Only look' }).click(); await expect(f).toHaveValue(/#look=/); const look = await f.inputValue(); await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => LB.live.inRoom().up)).toBe(true); return { edit: edit.slice(edit.indexOf('#')), look: look.slice(look.indexOf('#')) };
}
const up = (page, n) => expect.poll(() => page.evaluate(() => LB.live.peers.size), { timeout: 25000 }).toBe(n);

test('one link: two browsers edit together', async () => {
  const A = await person('chromium'), B = await person('firefox'), a = await A.open(); await H.box(a, 250, 200); const l = await share(a), b = await B.open(l.edit);
  await H.same([a, b], 1); await up(a, 1); await up(b, 1); expect(await b.evaluate(() => [location.hash, history.length < 4])).toEqual(['', true]);
  await H.box(b, 700, 250); await H.same([a, b], 2); await a.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'From A', fill: 'blue' }); S.commit(); }); await H.same([a, b], 2);
  // Undo only takes back your own work.
  await b.keyboard.press('Control+z'); await H.same([a, b], 1); expect(JSON.parse(await H.items(b))[0][4]).toBe('From A'); H.clean(a, b);
});
test('three different browsers at the same time, with a picture', async () => {
  const [A, B, C] = [await person('chromium'), await person('firefox'), await person('webkit')], a = await A.open(); await H.box(a, 250, 200); const l = await share(a), b = await B.open(l.edit), c = await C.open(l.edit);
  await H.same([a, b, c], 1); for (const p of [a, b, c]) await up(p, 2);
  await b.evaluate(async () => { const k = document.createElement('canvas'); k.width = k.height = 500; const x = k.getContext('2d'), d = x.createImageData(500, 500); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 255; x.putImageData(d, 0, 0); const f = await new Promise((r) => k.toBlob(r)); await LB.addPictures([new File([f], 'a.png', { type: 'image/png' })]); });
  await H.same([a, b, c], 2); for (const p of [a, c]) await expect.poll(() => p.evaluate(() => LB.store.els.filter((e) => e.src).every((e) => LB.store.assets.has(e.src)))).toBe(true);
  // Everybody works at once, on their own items and on the same one.
  await Promise.all([a, b, c].map((p, who) => p.evaluate(async (w) => { const S = LB.store, id = S.els[0].id; for (let i = 0; i < 25; i++) { S.set(S.els.concat([LB.make('rect', { x: i * 20, y: w * 100, w: 15, h: 15, text: w + '-' + i })])); S.patch([id], { x: w * 1000 + i }); S.commit(); await new Promise((r) => setTimeout(r, 15 + Math.random() * 30)); } }, who)));
  await H.same([a, b, c], 77); H.clean(a, b, c);
});
test('a lost connection comes back by itself and merges', async () => {
  const A = await person('chromium'), B = await person('chromium'), C = await person('chromium'), a = await A.open(); await H.box(a, 250, 200); await H.box(a, 250, 400); const l = await share(a), b = await B.open(l.edit), c = await C.open(l.edit); await H.same([a, b, c], 2);
  B.wire.cut(); await expect(b.locator('.net')).toHaveText('Reconnecting'); await up(a, 1);
  await H.box(b, 600, 200); await b.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'while away' }); S.commit(); });
  await H.box(a, 800, 200); await H.stroke(c, 600, 500); await a.evaluate(() => { const S = LB.store; S.set(S.els.filter((e, i) => i !== 1)); S.commit(); });
  B.wire.mend(); await H.same([a, b, c], 4); await expect(b.locator('.net')).toHaveCount(0); expect(JSON.parse(await H.items(a))[0][4]).toBe('while away');
  // A reload goes back into the room without the link.
  await c.reload(); await H.ready(c); await up(c, 2); await H.box(c, 800, 500); await H.same([a, b, c], 5); H.clean(a, b, c);
});
test('the relay goes away completely and comes back', async () => {
  const A = await person('chromium'), B = await person('chromium'), a = await A.open(); await H.box(a, 250, 200); const l = await share(a), b = await B.open(l.edit); await H.same([a, b], 1);
  A.wire.cut(); B.wire.cut(); await H.box(a, 500, 200); await H.saved(a); await H.box(b, 500, 400); await H.saved(b);
  await a.reload(); await H.ready(a); expect(await H.count(a)).toBe(2); await H.box(a, 700, 200); await a.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'offline' }); S.commit(); }); await H.saved(a);
  A.wire.mend(); B.wire.mend(); await H.same([a, b], 4); expect(JSON.parse(await H.items(b))[0][4]).toBe('offline'); H.clean(a, b);
});
test('with the relay down, Share offers a direct invite and the board still works', async () => {
  const A = await person('chromium'), a = await A.open(); A.wire.cut(); await a.locator('#share').click(); await expect(a.getByText('cannot be reached right now')).toBeVisible(); await a.getByRole('button', { name: 'Direct invite' }).click(); await expect(a.getByRole('button', { name: 'Make an invite' })).toBeVisible();
  await a.keyboard.press('Escape'); await H.box(a, 300, 300); await H.saved(a); H.clean(a);
});
test('only look: sees everything, changes nothing, even with a changed app', async () => {
  const A = await person('chromium'), V = await person('firefox'), a = await A.open(); await H.box(a, 250, 200); const l = await share(a), v = await V.open(l.look); await H.same([a, v], 1);
  await H.box(a, 500, 200); await H.same([a, v], 2); await H.box(v, 700, 400); await expect(v.locator('.toast')).toContainText('only looking'); await H.same([a, v], 2);
  // Somebody who changes the app so that it sends anyway is stopped by the relay.
  const got = await v.evaluate(async () => {
    const s = LB.live.inRoom(), list = await LB.live.seal(s.key, { k: 'ops', ops: [['bad1', { type: 'rect', x: 0, y: 0, w: 50, h: 50 }, 999, 'zz', 9]] }, 1, s.c.me, 0); for (const f of list) s.c.ws.send(f);
    await new Promise((r) => setTimeout(r, 1500)); return s.up; });
  expect(got).toBe(true); await H.same([a, v], 2);
  // The owner leaves, works on, and comes back: the viewer follows.
  A.wire.cut(); await H.box(a, 700, 200); A.wire.mend(); await H.same([a, v], 3); H.clean(a, v);
});
test('the relay and the wire never see the board or the key', async () => {
  const A = await person('chromium'), B = await person('chromium'), a = await A.open(), seen = [], urls = [];
  const watch = (p) => { p.on('websocket', (w) => { urls.push(w.url()); for (const e of ['framesent', 'framereceived']) w.on(e, (f) => seen.push(Buffer.from(f.payload))); }); p.on('request', (r) => urls.push(r.url() + JSON.stringify(r.headers()))); };
  watch(a); await H.box(a, 250, 200); await a.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'TopSecretWords' }); S.commit(); }); const l = await share(a); const b = await B.ctx.newPage(); b.errors = []; watch(b); await b.goto('/index.html' + l.edit); await H.ready(b); await H.same([a, b], 1);
  await H.box(b, 700, 200); await H.same([a, b], 2); const all = Buffer.concat(seen).toString('latin1'), key = l.look.split('.')[1], secret = l.edit.slice(6);
  expect(seen.length).toBeGreaterThan(6); for (const s of ['TopSecretWords', 'rect', '"ops"', key, secret, Buffer.from(key, 'base64url').toString('latin1')]) { expect(all.includes(s)).toBe(false); expect(urls.join(' ').includes(s)).toBe(false); }
});
test('the relay keeps its limits', async () => {
  const A = await person('chromium'), a = await A.open(); await H.box(a, 250, 200); const l = await share(a);
  const r = await a.evaluate(async (look) => {
    const s = LB.live.inRoom(), url = LB.RELAY.replace('http', 'ws') + '/v1/room/' + s.room, end = (ws) => new Promise((r) => { ws.onclose = (e) => r(e.code); }), join = (p, u) => new Promise((ok) => { const ws = new WebSocket(u || url, p); ws.binaryType = 'arraybuffer'; ws.onmessage = () => ok(ws); ws.onclose = (e) => ok(e.code); });
    const pass = ['loftboard.v1', 'pass.' + s.pass], out = {};
    out.wrongPass = await join(['loftboard.v1', 'pass.' + 'x'.repeat(43)]);
    let ws = await join(pass), e = end(ws); ws.send(new Uint8Array(200 * 1024).fill(1)); out.big = await e;
    ws = await join(['loftboard.v1']); e = end(ws); ws.send(new Uint8Array(5000).fill(2)); out.viewerBig = await e;
    ws = await join(pass); e = end(ws); const f = new Uint8Array(100); f[0] = 1; for (let i = 0; i < 900; i++) ws.send(f); out.fast = await e;
    const many = []; for (let i = 0; i < 12; i++) many.push(await join(pass)); out.full = many.map((x) => (typeof x === 'number' ? x : 'in')).join(); for (const x of many) if (x.close) x.close(); return out;
  }, l.look);
  expect(r.wrongPass).toBe(1006); expect(r.big).toBe(4009); expect(r.viewerBig).toBe(4009); expect(r.fast).toBe(4008); expect(r.full).toBe(Array(11).fill('in').concat(4003).join());
  const h = await fetch('http://127.0.0.1:8787/v1/room/' + 'A'.repeat(43)); expect(h.status).toBe(426); const o = await fetch('http://127.0.0.1:8787/health', { headers: { Origin: 'https://elsewhere.example' } }); expect(o.headers.get('access-control-allow-origin')).toBe(null);
  await expect.poll(() => a.evaluate(() => LB.live.inRoom().up)).toBe(true); H.clean(a);
});
test('stopping ends it, and opening another board does too until you return', async () => {
  const A = await person('chromium'), B = await person('chromium'), a = await A.open(); await H.box(a, 250, 200); const l = await share(a), b = await B.open(l.edit); await H.same([a, b], 1); await up(a, 1);
  const id = await a.evaluate(() => LB.store.boardId); await a.evaluate(() => LB.boards.create()); await up(b, 0); await H.box(b, 600, 200); expect(await H.count(a)).toBe(0);
  await a.evaluate((x) => LB.boards.open(x), id); await H.same([a, b], 2); await up(b, 1);
  await a.locator('#share').click(); await a.getByRole('button', { name: 'Stop sharing' }).click(); await up(b, 0); await H.box(b, 600, 400); await a.waitForTimeout(800); expect(await H.count(a)).toBe(2); H.clean(a, b);
});
for (const kind of ['chromium', 'firefox']) test('direct invite and reply still work: chromium with ' + kind, async () => {
  const A = await person('chromium', false), B = await person(kind, false), C = await person('chromium', false), a = await A.open(), b = await B.open(), c = await C.open(); await H.box(a, 250, 200);
  const link = async (p, view) => { const code = await a.evaluate(async (v) => { window.INV = await LB.live.invite(v); return INV.code; }, view), r = await p.evaluate((x) => LB.live.accept(x), code); await a.evaluate((x) => INV.answer(x), r.reply); };
  await link(b, false); await H.same([a, b], 1); await H.box(b, 600, 200); await H.same([a, b], 2); await link(c, true); await H.same([a, b, c], 2);
  await H.box(b, 600, 400); await H.same([a, b, c], 3); await H.box(c, 800, 400); await H.same([a, b, c], 3); H.clean(a, b, c);
});
test('relay address ignores extra spaces, trailing slashes, and /health', async ({ context }) => {
  const wire = await H.wire();
  try {
    await context.addInitScript((u) => { window.LOFTBOARD_RELAY = '  ' + u + '/health/  '; }, wire.url);
    const p = await H.open(context);
    expect(await p.evaluate(() => LB.live.canShare())).toBe(true);
    expect(await p.evaluate(() => LB.live.relayUp())).toBe(true);
    await expect(p.locator('#share')).toBeVisible();
    H.clean(p);
  } finally {
    wire.close();
  }
});
