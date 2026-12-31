const { test, expect } = require('@playwright/test');
const H = require('./help');

test.use({ serviceWorkers: 'block' });

const TOKEN = 'github_pat_fake_test_token_987654321';
const RO_TOKEN = 'github_pat_fake_readonly_111111111';
const RO_FINE_TOKEN = 'github_pat_fake_ro_fine_444444444';
const EXPIRED_TOKEN = 'github_pat_fake_expired_222222222';
const WRONG_TOKEN = 'github_pat_fake_wrong_333333333';

function makeDoc(name, text) {
  return JSON.stringify({
    app: 'loftboard',
    format: 1,
    name,
    grid: 'dots',
    view: { x: 0, y: 0, z: 1 },
    items: [{
      id: 'b1', type: 'rect', x: 80, y: 80, w: 140, h: 70, seed: 1,
      stroke: 'ink', fill: 'none', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid',
      sketch: 1, corner: 'round', opacity: 100, font: 'hand', fontSize: 20,
      align: 'center', vAlign: 'middle', text,
    }],
  });
}

function makeExcalidraw(text) {
  return JSON.stringify({
    type: 'excalidraw',
    version: 2,
    elements: [
      { id: 'r1', type: 'rectangle', x: 50, y: 50, width: 160, height: 80, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, boundElements: [{ id: 't1', type: 'text' }] },
      { id: 't1', type: 'text', x: 60, y: 70, width: 140, height: 30, text, fontSize: 20, fontFamily: 1, textAlign: 'center', verticalAlign: 'middle', containerId: 'r1', strokeColor: '#1e1e1e' },
    ],
  });
}

function createFakeGitHub(opts = {}) {
  const owner = opts.owner || 'TestUser';
  const repo = opts.repo || 'boards-repo';
  const branch = opts.branch || 'main';
  let seq = 1;
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const refs = new Map();

  const putBlob = (text) => {
    const sha = 'blob_' + (seq++);
    blobs.set(sha, text);
    return sha;
  };
  const putTree = (map) => {
    const sha = 'tree_' + (seq++);
    trees.set(sha, new Map(map));
    return sha;
  };
  const putCommit = (treeSha, parents, message, authorName) => {
    const sha = 'commit_' + String(seq++).padStart(4, '0');
    commits.set(sha, { sha, treeSha, parents, message, author: authorName || owner, date: '2026-12-30T10:00:00Z' });
    return sha;
  };

  // Seed initial commit
  const initFiles = new Map();
  const initialMap = opts.files || {
    'lesson-1/boards/intro.loft': makeDoc('Intro', 'Start here'),
    'lesson-1/boards/intro.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  };
  for (const [p, content] of Object.entries(initialMap)) initFiles.set(p, putBlob(content));
  const c1 = putCommit(putTree(initFiles), [], 'Initial boards');
  refs.set(branch, c1);

  const state = {
    owner,
    repo,
    branch,
    isPublic: !!opts.isPublic,
    tokenExpired: false,
    offline: false,
    rateLimitLeft: 0,
    rateLimitStatus: 429,
    holdBlob: null,
    onBlobHeld: null,
    requests: [],
    commitsCreated: [],
    refUpdates: [],
    remoteCommit(filesPatch, message = 'Remote edit') {
      const head = refs.get(branch);
      const baseTree = trees.get(commits.get(head).treeSha);
      const next = new Map(baseTree);
      for (const [p, content] of Object.entries(filesPatch)) {
        if (content === null) next.delete(p);
        else next.set(p, putBlob(content));
      }
      const nextSha = putCommit(putTree(next), [head], message, 'OtherPerson');
      refs.set(branch, nextSha);
      return nextSha;
    },
    getHeadFiles() {
      const head = refs.get(branch);
      const map = trees.get(commits.get(head).treeSha);
      const out = {};
      for (const [p, sha] of map.entries()) out[p] = blobs.get(sha);
      return out;
    },
    async attach(ctx) {
      await ctx.route('https://api.github.com/**', async (route) => {
        const req = route.request();
        const url = new URL(req.url());

        if (state.offline) return route.abort('failed');
        if (req.method() === 'OPTIONS') {
          return route.fulfill({
            status: 204,
            headers: {
              'access-control-allow-origin': '*',
              'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
              'access-control-allow-headers': 'Authorization, Accept, Content-Type, X-GitHub-Api-Version',
              'access-control-max-age': '600',
            },
          });
        }
        const headers = await req.allHeaders();
        state.requests.push({ method: req.method(), url: req.url(), headers });

        const json = (status, body, extraHeaders = {}) => route.fulfill({
          status,
          headers: {
            'content-type': 'application/json',
            'access-control-allow-origin': '*',
            'access-control-expose-headers': 'retry-after, x-ratelimit-remaining, x-ratelimit-reset',
            ...extraHeaders,
          },
          body: JSON.stringify(body),
        });

        if (state.rateLimitLeft > 0) {
          state.rateLimitLeft--;
          return json(state.rateLimitStatus, { message: 'API rate limit exceeded' }, {
            'retry-after': '1',
            'x-ratelimit-remaining': '0',
          });
        }

        const auth = headers['authorization'] || '';
        const tok = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!tok || tok === WRONG_TOKEN) return json(401, { message: 'Bad credentials' });
        if (tok === EXPIRED_TOKEN || (tok === TOKEN && state.tokenExpired)) return json(401, { message: 'Token expired' });
        if (tok !== TOKEN && tok !== RO_TOKEN && tok !== RO_FINE_TOKEN) return json(401, { message: 'Bad credentials' });
        const readOnly = tok === RO_TOKEN || tok === RO_FINE_TOKEN;

        const path = url.pathname;
        const prefix = `/repos/${owner}/${repo}`;
        if (!path.startsWith(prefix)) return json(404, { message: 'Not Found' });
        const sub = path.slice(prefix.length);

        if (req.method() === 'GET' && sub === '') {
          return json(200, {
            id: 1,
            name: repo,
            full_name: `${owner}/${repo}`,
            private: !state.isPublic,
            default_branch: branch,
            permissions: { pull: true, push: tok !== RO_TOKEN },
          });
        }

        if (req.method() === 'GET' && sub.startsWith('/git/ref/heads/')) {
          const b = decodeURIComponent(sub.slice('/git/ref/heads/'.length));
          if (!refs.has(b)) return json(404, { message: 'Reference does not exist' });
          return json(200, { ref: 'refs/heads/' + b, object: { sha: refs.get(b) } });
        }

        if (req.method() === 'GET' && sub.startsWith('/git/commits/')) {
          const sha = decodeURIComponent(sub.slice('/git/commits/'.length));
          const c = commits.get(sha);
          if (!c) return json(404, { message: 'Not Found' });
          return json(200, { sha: c.sha, tree: { sha: c.treeSha }, message: c.message });
        }

        if (req.method() === 'GET' && sub.startsWith('/git/trees/')) {
          const sha = decodeURIComponent(sub.slice('/git/trees/'.length));
          const map = trees.get(sha);
          if (!map) return json(404, { message: 'Not Found' });
          const dirSet = new Set();
          const entries = [];
          for (const [p, bSha] of map.entries()) {
            const parts = p.split('/');
            for (let i = 1; i < parts.length; i++) dirSet.add(parts.slice(0, i).join('/'));
            entries.push({ path: p, mode: '100644', type: 'blob', sha: bSha });
          }
          for (const d of [...dirSet].sort()) entries.push({ path: d, mode: '040000', type: 'tree', sha: 'dir_' + d });
          return json(200, { sha, truncated: false, tree: entries });
        }

        if (req.method() === 'GET' && sub.startsWith('/contents/')) {
          const filePath = decodeURIComponent(sub.slice('/contents/'.length));
          const refParam = url.searchParams.get('ref') || branch;
          const commitSha = refs.get(refParam) || refParam;
          const c = commits.get(commitSha);
          if (!c) return json(404, { message: 'Not Found' });
          const map = trees.get(c.treeSha);
          const bSha = map.get(filePath);
          if (!bSha) return json(404, { message: 'Not Found' });
          const content = Buffer.from(blobs.get(bSha), 'utf8').toString('base64');
          return json(200, {
            name: filePath.split('/').pop(),
            path: filePath,
            sha: bSha,
            encoding: 'base64',
            content,
          });
        }

        if (req.method() === 'GET' && sub.startsWith('/git/blobs/')) {
          const sha = decodeURIComponent(sub.slice('/git/blobs/'.length));
          if (!blobs.has(sha)) return json(404, { message: 'Not Found' });
          return json(200, { sha, encoding: 'base64', content: Buffer.from(blobs.get(sha), 'utf8').toString('base64') });
        }

        if (req.method() === 'GET' && sub === '/commits') {
          const target = url.searchParams.get('path');
          const sha = url.searchParams.get('sha') || branch;
          let cur = refs.get(sha) || sha;
          const out = [];
          while (cur && commits.has(cur)) {
            const c = commits.get(cur);
            const curTree = trees.get(c.treeSha);
            const pSha = c.parents[0];
            const prevTree = pSha && commits.has(pSha) ? trees.get(commits.get(pSha).treeSha) : new Map();
            if (!target || curTree.get(target) !== prevTree.get(target)) {
              out.push({ sha: c.sha, commit: { message: c.message, author: { name: c.author, date: c.date } } });
            }
            cur = pSha;
          }
          return json(200, out);
        }

        if (readOnly && req.method() !== 'GET') {
          return json(403, { message: 'Resource not accessible by personal access token' });
        }

        const body = req.postDataJSON();
        if (req.method() === 'POST' && sub === '/git/blobs') {
          if (state.holdBlob) {
            const gate = state.holdBlob;
            state.holdBlob = null;
            if (state.onBlobHeld) { const cb = state.onBlobHeld; state.onBlobHeld = null; cb(); }
            await gate;
          }
          const raw = body.encoding === 'base64' ? Buffer.from(body.content, 'base64').toString('utf8') : String(body.content || '');
          const sha = putBlob(raw);
          return json(201, { sha });
        }

        if (req.method() === 'POST' && sub === '/git/trees') {
          const baseMap = body.base_tree ? trees.get(body.base_tree) : new Map();
          const next = new Map(baseMap);
          for (const item of body.tree || []) next.set(item.path, item.sha);
          const sha = putTree(next);
          return json(201, { sha });
        }

        if (req.method() === 'POST' && sub === '/git/commits') {
          const sha = putCommit(body.tree, body.parents || [], body.message, owner);
          const curTree = trees.get(body.tree);
          const pTree = body.parents && body.parents[0] ? trees.get(commits.get(body.parents[0]).treeSha) : new Map();
          const changed = [];
          for (const [p, bSha] of curTree.entries()) if (pTree.get(p) !== bSha) changed.push(p);
          state.commitsCreated.push({ sha, message: body.message, changed, parents: body.parents });
          return json(201, { sha });
        }

        if (req.method() === 'PATCH' && sub.startsWith('/git/refs/heads/')) {
          const b = decodeURIComponent(sub.slice('/git/refs/heads/'.length));
          const c = commits.get(body.sha);
          state.refUpdates.push({ branch: b, sha: body.sha, force: !!body.force });
          if (!c) return json(422, { message: 'Commit not found' });
          if (!body.force && c.parents[0] !== refs.get(b)) return json(422, { message: 'Update is not a fast forward' });
          refs.set(b, body.sha);
          return json(200, { ref: 'refs/heads/' + b, object: { sha: body.sha } });
        }

        return json(404, { message: 'Unhandled route ' + req.method() + ' ' + sub });
      });
    },
  };
  return state;
}

async function connectViaUI(page, fake, token = TOKEN, remember = false) {
  await page.locator('#github-btn').click();
  await page.getByLabel('Owner').fill(fake.owner);
  await page.getByLabel('Repository').fill(fake.repo);
  await page.getByLabel('Branch').fill(fake.branch);
  await page.getByLabel('Fine-grained access token').fill(token);
  if (remember) await page.getByLabel('Remember on this computer').check();
  await page.getByRole('button', { name: 'Connect GitHub' }).click();
}

test('connect validates wrong, expired, read-only tokens, warns on public repos, and respects storage choice', async ({ context }) => {
  const fake = createFakeGitHub({ isPublic: true });
  await fake.attach(context);
  const p = await H.open(context);

  // Wrong token
  await connectViaUI(p, fake, WRONG_TOKEN);
  await expect(p.getByRole('dialog').getByRole('alert')).toContainText('rejected');

  // Expired token
  await p.getByLabel('Fine-grained access token').fill(EXPIRED_TOKEN);
  await p.getByRole('button', { name: 'Connect GitHub' }).click();
  await expect(p.getByRole('dialog').getByRole('alert')).toContainText('has expired');

  // Read-only token (both repo permissions=false and fine-grained write probe 403)
  await p.getByLabel('Fine-grained access token').fill(RO_TOKEN);
  await p.getByRole('button', { name: 'Connect GitHub' }).click();
  await expect(p.getByRole('dialog').getByRole('alert')).toContainText('read-only');

  await p.getByLabel('Fine-grained access token').fill(RO_FINE_TOKEN);
  await p.getByRole('button', { name: 'Connect GitHub' }).click();
  await expect(p.getByRole('dialog').getByRole('alert')).toContainText('read-only');

  // Shared storage warning is shown before remembering
  await expect(p.getByText('daneshselwal.github.io share the same browser storage')).toBeVisible();

  // Valid token + public repo warning + tab-only storage by default
  await p.getByLabel('Fine-grained access token').fill(TOKEN);
  await p.getByRole('button', { name: 'Connect GitHub' }).click();
  await expect(p.locator('.gh-warn')).toContainText('public repository');
  await expect(p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ })).toBeVisible();

  const stored = await p.evaluate(() => ({
    sess: sessionStorage.getItem('loftboard.github'),
    loc: localStorage.getItem('loftboard.github'),
  }));
  expect(stored.sess).toContain(TOKEN);
  expect(stored.loc).toBeNull();
  H.clean(p);
});

test('browse folders, open .loft and .excalidraw, remember file across reload, and escape untrusted GitHub strings', async ({ context }) => {
  const fake = createFakeGitHub({
    files: {
      'lesson-1/boards/intro.loft': makeDoc('Intro', 'Hello GitHub'),
      'lesson-1/boards/intro.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      'lesson-1/boards/sketch.excalidraw': makeExcalidraw('From Excalidraw'),
      'lesson-1/boards/<img src=x onerror="window.__xss=1">.loft': makeDoc('Safe', 'No XSS'),
    },
  });
  fake.remoteCommit({
    'lesson-1/boards/intro.loft': makeDoc('Intro', 'Hello GitHub v2'),
    'lesson-1/boards/intro.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  }, '<script>window.__xss=2</script>');
  await fake.attach(context);
  const p = await H.open(context);

  await connectViaUI(p, fake);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await expect(p.getByText('<img src=x onerror="window.__xss=1">.loft')).toBeVisible();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();

  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');
  expect(await p.evaluate(() => [LB.store.els[0].text, LB.github.link.path, window.__xss])).toEqual(['Hello GitHub v2', 'lesson-1/boards/intro.loft', undefined]);

  // Reload remembers linked repo file (using Remember on this computer or same tab)
  await p.reload();
  await H.ready(p);
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');
  expect(await p.evaluate(() => LB.github.link.path)).toBe('lesson-1/boards/intro.loft');

  // History renders untrusted commit message as text only
  await p.locator('#github-btn').click();
  await p.getByRole('button', { name: 'History' }).click();
  await expect(p.getByText('<script>window.__xss=2</script>')).toBeVisible();
  expect(await p.evaluate(() => window.__xss)).toBeUndefined();

  // Open .excalidraw directly
  await p.getByRole('button', { name: 'Browse' }).click();
  await p.locator('.gh-list').getByRole('button', { name: /sketch\.excalidraw/ }).click();
  await expect.poll(() => p.evaluate(() => LB.store.els.find((e) => e.text)?.text)).toBe('From Excalidraw');
  await expect(p.locator('#save-sign')).toHaveText('Not saved to GitHub yet');
  await expect.poll(() => p.evaluate(() => LB.github.link && LB.github.link.path)).toBe('lesson-1/boards/sketch.loft');
  H.clean(p);
});

test('save commits .loft and .svg in one commit, asks folder and name for new board, and skips unchanged boards', async ({ context }) => {
  const fake = createFakeGitHub();
  await fake.attach(context);
  const p = await H.open(context);

  await connectViaUI(p, fake);
  await p.keyboard.press('Escape');
  await expect(p.locator('#save-sign')).toHaveText('Saved in this browser');

  // Draw on a brand new board -> Save asks for folder and name
  await H.box(p, 260, 220);
  await p.evaluate(() => LB.store.patch([LB.store.els[0].id], { text: 'New Lesson' }));
  await p.evaluate(() => LB.store.commit());

  await p.locator('#save-sign').click();
  await p.getByRole('button', { name: 'Save to GitHub' }).click();
  await p.getByLabel('Folder in repo').fill('lesson-2/boards');
  await p.getByLabel('File name (.loft)').fill('diagram');
  await p.getByLabel('Commit message (optional)').fill('Add lesson 2 diagram');
  await p.getByRole('dialog').getByRole('button', { name: 'Save to GitHub' }).click();

  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');
  expect(fake.commitsCreated.length).toBe(1);
  expect(fake.commitsCreated[0].message).toBe('Add lesson 2 diagram');
  expect(fake.commitsCreated[0].changed.sort()).toEqual(['lesson-2/boards/diagram.loft', 'lesson-2/boards/diagram.svg']);
  expect(fake.refUpdates[0].force).toBe(false);

  const files = fake.getHeadFiles();
  expect(JSON.parse(files['lesson-2/boards/diagram.loft']).items[0].text).toBe('New Lesson');
  expect(files['lesson-2/boards/diagram.svg']).toContain('<svg ');
  expect(files['lesson-2/boards/diagram.svg']).toContain('New');
  expect(files['lesson-2/boards/diagram.svg']).toContain('Lesson');

  // Panning/zooming + Save makes NO commit
  await p.evaluate(() => { LB.view.zoomBy(1.2); LB.emit('view'); });
  await p.evaluate(() => LB.github.save({}));
  expect(fake.commitsCreated.length).toBe(1);

  // Making an edit marks Not saved to GitHub yet, then Save creates 1 commit
  await H.stroke(p, 420, 260);
  await expect(p.locator('#save-sign')).toHaveText('Not saved to GitHub yet');
  await p.evaluate(() => LB.github.save({}));
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');
  expect(fake.commitsCreated.length).toBe(2);
  H.clean(p);
});

test('optional autosave is off at first, comes after browser save, and throttles commits', async ({ context }) => {
  const fake = createFakeGitHub();
  await fake.attach(context);
  const p = await H.open(context);

  await connectViaUI(p, fake);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  // Off by default
  expect(await p.evaluate(() => LB.github.info().autosave)).toBe(false);
  await H.box(p, 320, 220);
  await H.box(p, 460, 220);
  await p.waitForTimeout(800);
  expect(fake.commitsCreated.length).toBe(0);

  // Enable autosave with short test interval
  await p.evaluate(() => { LB.github.AUTOSAVE_MS = 400; });
  await p.locator('#github-btn').click();
  await p.getByRole('button', { name: 'Settings' }).click();
  await p.getByLabel('Autosave changes to GitHub').check();
  await p.keyboard.press('Escape');

  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub', { timeout: 10000 });
  const countAfterFirst = fake.commitsCreated.length;
  expect(countAfterFirst).toBe(1);

  // Two rapid edits collapse into a single commit
  await H.stroke(p, 260, 400);
  await H.stroke(p, 360, 400);
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub', { timeout: 10000 });
  expect(fake.commitsCreated.length).toBe(2);
  H.clean(p);
});

test('conflict never overwrites: keep both and open theirs both work without force push', async ({ context }) => {
  const fake = createFakeGitHub();
  await fake.attach(context);
  const p = await H.open(context);

  await connectViaUI(p, fake);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  // Edit locally AND remotely
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Mine' }); S.commit(); });
  fake.remoteCommit({ 'lesson-1/boards/intro.loft': makeDoc('Intro', 'Theirs') }, 'Remote change');

  await p.evaluate(() => LB.github.saveInteractive());
  await expect(p.getByRole('dialog')).toContainText('changed on GitHub');
  expect(fake.commitsCreated.length).toBe(0);
  expect(fake.refUpdates.every((u) => !u.force)).toBe(true);

  // Keep both under a new name
  await p.getByLabel('New file path').fill('lesson-1/boards/intro-mine.loft');
  await p.getByRole('button', { name: 'Keep both (save under new name)' }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  const afterKeepBoth = fake.getHeadFiles();
  expect(JSON.parse(afterKeepBoth['lesson-1/boards/intro.loft']).items[0].text).toBe('Theirs');
  expect(JSON.parse(afterKeepBoth['lesson-1/boards/intro-mine.loft']).items[0].text).toBe('Mine');
  expect(afterKeepBoth['lesson-1/boards/intro-mine.svg']).toContain('Mine');

  // Trigger another conflict and choose Open theirs
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Mine 2' }); S.commit(); });
  fake.remoteCommit({ 'lesson-1/boards/intro-mine.loft': makeDoc('Intro', 'Theirs 2') }, 'Remote change 2');
  await p.evaluate(() => LB.github.saveInteractive());
  await expect(p.getByRole('dialog')).toContainText('changed on GitHub');
  await p.getByRole('button', { name: 'Open theirs' }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');
  expect(await p.evaluate(() => LB.store.els[0].text)).toBe('Theirs 2');
  H.clean(p);
});

test('history lists earlier commits and opens an old version as an unlinked copy', async ({ context }) => {
  const fake = createFakeGitHub();
  fake.remoteCommit({
    'lesson-1/boards/intro.loft': makeDoc('Intro', 'Version two'),
    'lesson-1/boards/intro.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  }, 'Second revision');
  await fake.attach(context);
  const p = await H.open(context);

  await connectViaUI(p, fake);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  await p.locator('#github-btn').click();
  await p.getByRole('button', { name: 'History' }).click();
  await expect(p.getByText('Second revision')).toBeVisible();
  await expect(p.getByText('Initial boards')).toBeVisible();

  // Open the older initial commit as a copy
  await p.getByRole('button', { name: 'Open as copy' }).nth(1).click();
  await expect.poll(() => p.evaluate(() => LB.store.els[0].text)).toBe('Start here');
  expect(await p.evaluate(() => LB.github.link)).toBeNull();
  await expect(p.locator('#save-sign')).toHaveText('Saved in this browser');
  H.clean(p);
});

test('expired token mid-session, offline then retry, and rate limit all recover cleanly', async ({ context }) => {
  const fake = createFakeGitHub();
  await fake.attach(context);
  const p = await H.open(context);
  await p.evaluate(() => { LB.github.RETRY_MS = 250; });

  await connectViaUI(p, fake);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  // Offline save keeps local work and retries automatically when online
  await H.box(p, 300, 260);
  fake.offline = true;
  await p.evaluate(() => LB.github.save({}));
  await expect(p.locator('#save-sign')).toHaveText('Not saved to GitHub yet');
  await expect(p.locator('.toast')).toContainText('Cannot reach GitHub');

  fake.offline = false;
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub', { timeout: 10000 });
  expect(fake.commitsCreated.length).toBe(1);

  // Rate limit pauses then retries
  await H.box(p, 460, 260);
  fake.rateLimitLeft = 1;
  await p.evaluate(() => LB.github.save({}));
  await expect(p.locator('.toast')).toContainText('rate limit');
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub', { timeout: 10000 });
  expect(fake.commitsCreated.length).toBe(2);

  // Token expires mid-session
  await H.box(p, 600, 260);
  fake.tokenExpired = true;
  await p.evaluate(() => LB.github.save({}));
  await expect(p.locator('.toast')).toContainText('expired');
  await expect(p.locator('#save-sign')).toHaveText('Not saved to GitHub yet');
  H.clean(p);
});

test('disconnect removes token and token never appears in URLs, exports, storage, logs, or cache', async ({ context }) => {
  const fake = createFakeGitHub();
  await fake.attach(context);
  const p = await H.open(context);
  const consoleMsgs = [];
  p.on('console', (m) => consoleMsgs.push(m.text()));

  await connectViaUI(p, fake, TOKEN, true);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  // Verify token only went to api.github.com in Authorization header, never in URL
  expect(fake.requests.length).toBeGreaterThan(3);
  for (const r of fake.requests) {
    expect(r.url.startsWith('https://api.github.com/')).toBe(true);
    expect(r.url.includes(TOKEN)).toBe(false);
    expect(r.headers['authorization']).toBe('Bearer ' + TOKEN);
  }

  // Verify token never enters board files, SVG, view links, IndexedDB, or CacheStorage
  const audit = await p.evaluate(async () => {
    const dumps = [
      LB.files.fileText(),
      LB.files.toSVG(LB.store.els, { theme: 'light', bg: true }),
      await LB.files.makeLink(LB.store.els),
      JSON.stringify(LB.github.info()),
      JSON.stringify(LB.github.link),
    ];
    for (const storeName of ['boards', 'assets', 'versions', 'extras']) {
      dumps.push(JSON.stringify(await LB.db.all(storeName)));
    }
    if ('caches' in window) {
      for (const k of await caches.keys()) {
        const c = await caches.open(k);
        for (const req of await c.keys()) dumps.push(req.url);
      }
    }
    return dumps.join('\n');
  });
  expect(audit.includes(TOKEN)).toBe(false);
  expect(consoleMsgs.join('\n').includes(TOKEN)).toBe(false);
  const swText = await p.evaluate(() => fetch('sw.js').then((r) => r.text()));
  expect(swText).toContain("e.request.headers.has('authorization')");
  expect(swText).toContain('origin !== location.origin');

  // Pre-commit guard refuses to commit if token was pasted onto the board
  await p.evaluate((tok) => {
    const S = LB.store;
    S.set(S.els.concat([LB.make('text', { x: 10, y: 10, text: tok })]));
    S.commit();
  }, TOKEN);
  const res = await p.evaluate(() => LB.github.save({}));
  expect(res.ok).toBe(false);
  expect(res.reason).toBe('leak');
  expect(fake.commitsCreated.length).toBe(0);

  // Disconnect clears token from localStorage, sessionStorage, and memory
  await p.locator('#github-btn').click();
  await p.getByRole('button', { name: 'Settings' }).click();
  await p.getByRole('button', { name: 'Disconnect' }).click();

  const after = await p.evaluate(() => ({
    connected: LB.github.isConnected(),
    sess: sessionStorage.getItem('loftboard.github'),
    loc: localStorage.getItem('loftboard.github'),
  }));
  expect(after.connected).toBe(false);
  expect(after.sess).toBeNull();
  expect(after.loc).toBeNull();
  H.clean(p);
});

test('saving a new board stops and offers another name when only the .svg exists', async ({ context }) => {
  const existingSvg = '<svg xmlns="http://www.w3.org/2000/svg"><text>Keep existing SVG</text></svg>';
  const fake = createFakeGitHub({
    files: {
      'lesson-1/boards/diagram.svg': existingSvg,
    },
  });
  await fake.attach(context);
  const p = await H.open(context);

  await connectViaUI(p, fake);
  await p.keyboard.press('Escape');
  await expect(p.locator('#save-sign')).toHaveText('Saved in this browser');

  await H.box(p, 260, 220);
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Brand New Board' }); S.commit(); });

  await p.locator('#save-sign').click();
  await p.getByRole('button', { name: 'Save to GitHub' }).click();
  await p.getByLabel('Folder in repo').fill('lesson-1/boards');
  await p.getByLabel('File name (.loft)').fill('diagram');
  await p.getByRole('dialog').getByRole('button', { name: 'Save to GitHub' }).click();

  await expect(p.getByRole('dialog')).toContainText('lesson-1/boards/diagram.svg');
  await expect(p.getByRole('dialog')).toContainText('already exists');
  await expect(p.getByRole('button', { name: 'Open theirs' })).toHaveCount(0);
  expect(fake.commitsCreated.length).toBe(0);
  expect(fake.getHeadFiles()['lesson-1/boards/diagram.svg']).toBe(existingSvg);

  await expect(p.getByLabel('New file path')).toHaveValue('lesson-1/boards/diagram-copy.loft');
  await p.getByRole('button', { name: 'Keep both (save under new name)' }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');

  expect(fake.commitsCreated.length).toBe(1);
  const files = fake.getHeadFiles();
  expect(files['lesson-1/boards/diagram.svg']).toBe(existingSvg);
  expect(files['lesson-1/boards/diagram.loft']).toBeUndefined();
  expect(JSON.parse(files['lesson-1/boards/diagram-copy.loft']).items[0].text).toBe('Brand New Board');
  expect(files['lesson-1/boards/diagram-copy.svg']).toContain('Brand');
  H.clean(p);
});

test('switching boards while a save or retry is waiting never writes the new board to the old file', async ({ context }) => {
  const fake = createFakeGitHub();
  await fake.attach(context);
  const p = await H.open(context);
  await p.evaluate(() => { LB.github.RETRY_MS = 150; });

  // Open Board A (intro.loft)
  await connectViaUI(p, fake);
  await p.locator('.gh-list').getByRole('button', { name: /^lesson-1\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /^boards\b/ }).click();
  await p.locator('.gh-list').getByRole('button', { name: /intro\.loft/ }).click();
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub');
  const boardAId = await p.evaluate(() => LB.store.boardId);

  // Part 1: waiting retry while switching to Board B
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Board A offline edit' }); S.commit(); });
  fake.offline = true;
  await p.evaluate(() => LB.github.save({}));
  await expect(p.locator('#save-sign')).toHaveText('Not saved to GitHub yet');

  // Switch to Board B and draw private content
  await p.evaluate(() => LB.boards.create({ name: 'Private B' }));
  await expect(p.locator('#save-sign')).toHaveText('Saved in this browser');
  await H.box(p, 260, 220);
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Board B private' }); S.commit(); });

  // Come back online while on Board B -> must NOT write Board B or fire Board A's retry onto Board B
  fake.offline = false;
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.waitForTimeout(500);
  expect(fake.commitsCreated.length).toBe(0);
  expect(JSON.parse(fake.getHeadFiles()['lesson-1/boards/intro.loft']).items[0].text).toBe('Start here');
  expect(await p.evaluate(() => LB.github.link)).toBeNull();
  await expect(p.locator('#save-sign')).toHaveText('Saved in this browser');

  // Switch back to Board A -> Board A's pending retry completes with Board A's content
  await p.evaluate((id) => LB.boards.open(id), boardAId);
  await expect(p.locator('#save-sign')).toHaveText('Saved to GitHub', { timeout: 10000 });
  expect(fake.commitsCreated.length).toBe(1);
  expect(JSON.parse(fake.getHeadFiles()['lesson-1/boards/intro.loft']).items[0].text).toBe('Board A offline edit');

  // Part 2: switching boards while a save is mid-flight and queued saves are waiting
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Board A v2' }); S.commit(); });
  let releaseBlob;
  fake.holdBlob = new Promise((resolve) => { releaseBlob = resolve; });
  const blobHeld = new Promise((resolve) => { fake.onBlobHeld = resolve; });

  await p.evaluate(() => { window.__s1 = LB.github.save({}); });
  await blobHeld;

  await p.evaluate(() => {
    window.__s2 = LB.github.save({ path: 'lesson-1/boards/intro.loft' });
    window.__s3 = LB.github.save({ path: 'lesson-1/boards/should-not-exist.loft' });
  });

  await p.evaluate(() => LB.boards.create({ name: 'Private B2' }));
  await H.box(p, 300, 260);
  await p.evaluate(() => { const S = LB.store; S.patch([S.els[0].id], { text: 'Board B must not leak' }); S.commit(); });

  releaseBlob();
  const [s1, s2, s3] = await p.evaluate(() => Promise.all([window.__s1, window.__s2, window.__s3]));
  expect(s1.ok).toBe(true);
  expect(s2).toEqual({ ok: false, reason: 'switched' });
  expect(s3).toEqual({ ok: false, reason: 'switched' });

  const finalFiles = fake.getHeadFiles();
  expect(JSON.parse(finalFiles['lesson-1/boards/intro.loft']).items[0].text).toBe('Board A v2');
  expect(finalFiles['lesson-1/boards/should-not-exist.loft']).toBeUndefined();
  expect(await p.evaluate(() => LB.github.link)).toBeNull();
  H.clean(p);
});
