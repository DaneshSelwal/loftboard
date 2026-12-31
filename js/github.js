/* Loftboard GitHub: open boards from a GitHub repo and save .loft + .svg back in one commit. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, F = LB.files, D = LB.db, h = LB.h, L = LB.lateCommands;
  const API = 'https://api.github.com';
  const STORAGE_KEY = 'loftboard.github';
  const say = (text, more) => LB.emit('toast', { text, ...more });
  const enc = encodeURIComponent;
  const encoder = new TextEncoder(), decoder = new TextDecoder();

  const G = (LB.github = {
    state: 'off', // off, saved, dirty, saving, conflict, retry, auth
    error: '',
    link: null,
    conflict: null,
    tree: null,
    AUTOSAVE_MS: 3 * 60 * 1000,
    RETRY_MS: 15 * 1000,
  });

  // Token stays inside this closure and is never copied to docs, exports, logs, or IndexedDB.
  let activeToken = '';
  let conn = null; // { owner, repo, branch, remember, isPublic, autosave, lastFolder }
  let autosaveTimer = 0, retryTimer = 0, retryTries = 0, lastCommitAt = 0, recallGen = 0, linkBoardId = null;
  let saveQueue = Promise.resolve(), recallPromise = Promise.resolve();
  let fpCache = { els: null, name: '', grid: '', hash: '' };

  // ---- encoding, paths, scrubbing ----
  G.toB64 = (str) => {
    const bytes = encoder.encode(String(str));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  G.fromB64 = (b64) => {
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return decoder.decode(bytes);
  };
  G.encodePath = (p) => String(p).split('/').filter(Boolean).map(enc).join('/');
  G.svgPathOf = (loftPath) => String(loftPath).replace(/\.loft$/i, '') + '.svg';
  const validateSegments = (parts) => {
    for (const seg of parts) {
      if (!seg || seg === '.' || seg === '..' || /[\u0000-\u001f\u007f\\]/.test(seg)) {
        throw new Error('Folder and file names cannot be empty or contain "..".');
      }
    }
  };
  G.normalizePath = (raw) => {
    const clean = String(raw || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!clean) throw new Error('Enter a file name.');
    const parts = clean.split('/').filter(Boolean);
    validateSegments(parts);
    let out = parts.join('/');
    if (!/\.loft$/i.test(out)) out += '.loft';
    return out;
  };
  G.cleanPath = (folder, name) => {
    const f = String(folder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const n = String(name || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!n) throw new Error('Enter a file name.');
    const fParts = f ? f.split('/').filter(Boolean) : [];
    const nParts = n.split('/').filter(Boolean);
    validateSegments(fParts);
    validateSegments(nParts);
    let full = [...fParts, ...nParts].join('/');
    if (!/\.loft$/i.test(full)) full += '.loft';
    return full;
  };
  G.scrub = (text, extra) => {
    let s = String(text || '');
    for (const tok of [activeToken, extra]) {
      if (typeof tok === 'string' && tok.length >= 4) {
        s = s.split(tok).join('[hidden]');
        const e = enc(tok);
        if (e !== tok) s = s.split(e).join('[hidden]');
      }
    }
    return s;
  };

  // ---- fingerprint (ignores S.view so panning/zooming never marks dirty) ----
  G.fingerprint = () => {
    if (fpCache.els === S.els && fpCache.name === S.name && fpCache.grid === S.grid && fpCache.assets === S.assets.size) {
      return fpCache.hash;
    }
    const str = JSON.stringify({ name: S.name, grid: S.grid, items: S.els, assets: S.assetsFor(S.els) });
    let h1 = 0x811c9dc5, h2 = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + (i & 255); h2 = Math.imul(h2, 0x85ebca6b);
    }
    const hash = str.length.toString(36) + ':' + (h1 >>> 0).toString(36) + ':' + (h2 >>> 0).toString(36);
    fpCache = { els: S.els, name: S.name, grid: S.grid, assets: S.assets.size, hash };
    return hash;
  };

  // ---- connection storage (tab-only by default) ----
  const saveConn = () => {
    try {
      if (!conn || !activeToken) {
        sessionStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      const payload = JSON.stringify({ ...conn, token: activeToken });
      if (conn.remember) {
        localStorage.setItem(STORAGE_KEY, payload);
        sessionStorage.removeItem(STORAGE_KEY);
      } else {
        sessionStorage.setItem(STORAGE_KEY, payload);
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) { /* storage disabled */ }
  };
  const loadConn = () => {
    try {
      for (const [store, remember] of [[sessionStorage, false], [localStorage, true]]) {
        const raw = store.getItem(STORAGE_KEY);
        if (!raw) continue;
        const p = JSON.parse(raw);
        if (p && typeof p.token === 'string' && p.token && typeof p.owner === 'string' && typeof p.repo === 'string') {
          activeToken = p.token;
          conn = {
            owner: p.owner,
            repo: p.repo,
            branch: p.branch || 'main',
            remember: !!remember,
            isPublic: !!p.isPublic,
            autosave: !!p.autosave,
            lastFolder: typeof p.lastFolder === 'string' ? p.lastFolder : '',
          };
          return;
        }
      }
    } catch (e) { /* ignore damaged storage */ }
  };
  loadConn();

  G.isConnected = () => !!(conn && activeToken);
  G.info = () => (conn && activeToken ? { connected: true, ...conn } : { connected: false });
  const isLinkedToConn = () => !!(conn && G.link && linkBoardId === S.boardId && G.link.owner === conn.owner && G.link.repo === conn.repo && G.link.branch === conn.branch && G.link.path);
  G.isDirty = () => {
    if (!G.link) return false;
    if (G.link.pendingSave || !G.link.savedFingerprint) return true;
    return G.fingerprint() !== G.link.savedFingerprint;
  };

  // ---- GitHub REST API wrapper ----
  const niceWait = (ms) => {
    const sec = Math.max(1, Math.ceil(ms / 1000));
    if (sec < 60) return sec + ' second' + (sec === 1 ? '' : 's');
    const min = Math.ceil(sec / 60);
    return min + ' minute' + (min === 1 ? '' : 's');
  };
  const makeErr = (props) => Object.assign(new Error(props.message), props);
  const api = async (path, opts, tokenOverride) => {
    const tok = tokenOverride != null ? tokenOverride : activeToken;
    if (!tok) throw makeErr({ kind: 'auth', message: 'Not connected to GitHub.' });
    const url = API + path;
    const u = new URL(url);
    if (u.origin !== API) throw new Error('Blocked request outside api.github.com');
    if (url.includes(tok)) throw new Error('Blocked token in URL');

    const headers = {
      Authorization: 'Bearer ' + tok,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const init = {
      method: (opts && opts.method) || 'GET',
      headers,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    };
    if (opts && opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }

    let res;
    try {
      res = await fetch(url, init);
    } catch (e) {
      throw makeErr({ kind: 'offline', message: 'Cannot reach GitHub right now. Your board is saved in this browser and will try again when online.' });
    }

    let data = {};
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (e) { data = { message: text }; } }
    if (res.ok) return data;

    const msg = G.scrub((data && data.message) || res.statusText || '', tok);
    if (res.status === 401) {
      if (/expired/i.test(msg)) {
        throw makeErr({ kind: 'expired', status: 401, message: 'This token has expired. Make a new fine-grained token on GitHub and connect again.' });
      }
      throw makeErr({ kind: 'auth', status: 401, message: 'This token was rejected (wrong or expired). Check that you pasted the full token, or make a new one.' });
    }
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (res.status === 429 || (res.status === 403 && (remaining === '0' || /rate limit/i.test(msg)))) {
      const ra = parseInt(res.headers.get('retry-after') || '', 10);
      const reset = parseInt(res.headers.get('x-ratelimit-reset') || '', 10);
      let ms = 60000;
      if (Number.isFinite(ra) && ra > 0) ms = ra * 1000;
      else if (Number.isFinite(reset) && reset > 0) ms = Math.max(1000, reset * 1000 - Date.now());
      ms = Math.max(1000, ms);
      throw makeErr({ kind: 'ratelimit', status: res.status, retryAfterMs: ms, message: 'GitHub rate limit reached. Loftboard will try again in ' + niceWait(ms) + '.' });
    }
    if (res.status === 403) {
      throw makeErr({ kind: 'readonly', status: 403, message: 'This token is read-only or lacks permission for this repository. Give it Contents: Read and write permission.' });
    }
    if (res.status === 404) throw makeErr({ kind: 'notfound', status: 404, message: msg || 'Not found on GitHub.' });
    if (res.status === 409) throw makeErr({ kind: 'conflict_api', status: 409, message: msg || 'Conflict on GitHub.' });
    if (res.status === 422) throw makeErr({ kind: 'unprocessable', status: 422, message: msg || 'GitHub rejected this update.' });
    if (res.status >= 500) throw makeErr({ kind: 'server', status: res.status, message: 'GitHub had a temporary error (' + res.status + '). Loftboard will try again.' });
    throw makeErr({ kind: 'error', status: res.status, message: msg || 'GitHub error (' + res.status + ').' });
  };

  // ---- state updates & link persistence ----
  const emitState = () => { LB.emit('github'); LB.emit('saving'); };
  const refreshLinkState = () => {
    if (!G.link) { G.state = 'off'; return; }
    if (G.state === 'saving' || G.state === 'conflict' || G.state === 'auth' || G.state === 'retry') return;
    if (G.link.pendingSave) { G.state = G.isConnected() ? 'retry' : 'auth'; return; }
    G.state = G.isDirty() ? 'dirty' : 'saved';
  };
  const putLink = async (id, link) => {
    if (!D.ok || !id) return;
    if (link) await D.put('extras', link, 'gh:' + id);
    else await D.del('extras', 'gh:' + id);
  };
  const recall = () => {
    const gen = ++recallGen;
    clearTimeout(autosaveTimer);
    clearTimeout(retryTimer);
    G.link = null;
    linkBoardId = null;
    G.conflict = null;
    G.error = '';
    G.state = 'off';
    const id = S.boardId;
    recallPromise = (async () => {
      if (D.ok && id) {
        const rec = await D.get('extras', 'gh:' + id).catch(() => null);
        if (gen !== recallGen || id !== S.boardId) return;
        if (rec && rec.path) {
          G.link = rec;
          linkBoardId = id;
        }
      }
      if (gen !== recallGen || id !== S.boardId) return;
      if (G.link && G.link.pendingSave) {
        if (G.isConnected()) {
          G.state = 'retry';
          scheduleRetry();
        } else {
          G.state = 'auth';
        }
      } else {
        refreshLinkState();
      }
      emitState();
    })();
    return recallPromise;
  };
  LB.on('doc', recall);
  LB.on('ready', recall);

  // ---- connect & disconnect ----
  G.connect = async ({ owner, repo, branch, token, remember }) => {
    owner = String(owner || '').trim();
    repo = String(repo || '').trim();
    branch = String(branch || '').trim();
    token = String(token || '').trim();
    if (!owner || !repo || /[/\\\s]|\.\./.test(owner) || /[/\\\s]|\.\./.test(repo)) {
      throw makeErr({ kind: 'input', message: 'Enter a valid GitHub owner and repository name.' });
    }
    if (!token || /\s/.test(token)) {
      throw makeErr({ kind: 'input', message: 'Paste your fine-grained GitHub access token (with no spaces).' });
    }
    let repoData;
    try {
      repoData = await api(`/repos/${enc(owner)}/${enc(repo)}`, null, token);
    } catch (e) {
      if (e.kind === 'notfound') {
        throw makeErr({ kind: 'notfound', status: 404, message: `Repository ${owner}/${repo} was not found, or this token does not have access to it.` });
      }
      throw e;
    }
    if (repoData.permissions && repoData.permissions.push === false) {
      throw makeErr({ kind: 'readonly', status: 403, message: 'This token is read-only. Give it Contents: Read and write permission to save boards.' });
    }
    const targetBranch = branch || repoData.default_branch || 'main';
    try {
      await api(`/repos/${enc(owner)}/${enc(repo)}/git/ref/heads/${G.encodePath(targetBranch)}`, null, token);
    } catch (e) {
      if (e.kind === 'notfound') {
        throw makeErr({ kind: 'notfound', status: 404, message: `Branch "${targetBranch}" was not found in ${owner}/${repo}.` });
      }
      if (e.kind === 'conflict_api') {
        throw makeErr({ kind: 'empty_repo', status: 409, message: 'This repository has no commits yet. Add an initial file on GitHub first.' });
      }
      throw e;
    }
    // Probe write permission (covers fine-grained tokens with Contents: Read-only).
    try {
      await api(`/repos/${enc(owner)}/${enc(repo)}/git/blobs`, { method: 'POST', body: { content: '', encoding: 'utf-8' } }, token);
    } catch (e) {
      if (e.kind === 'readonly') {
        throw makeErr({ kind: 'readonly', status: 403, message: 'This token is read-only. Give it Contents: Read and write permission to save boards.' });
      }
      throw e;
    }

    activeToken = token;
    conn = {
      owner,
      repo,
      branch: targetBranch,
      remember: !!remember,
      isPublic: repoData.private === false,
      autosave: false,
      lastFolder: '',
    };
    G.tree = null;
    G.error = '';
    saveConn();
    if (G.link && linkBoardId === S.boardId && G.link.pendingSave) {
      G.state = 'retry';
      scheduleRetry();
    } else {
      refreshLinkState();
    }
    emitState();
    if (conn.isPublic) {
      say(`Connected, but ${owner}/${repo} is a public repository. Anyone can see boards saved there.`, { bad: true });
    }
    return G.info();
  };

  G.disconnect = () => {
    clearTimeout(autosaveTimer);
    clearTimeout(retryTimer);
    activeToken = '';
    conn = null;
    retryTries = 0;
    G.tree = null;
    G.error = '';
    G.conflict = null;
    G.state = G.link ? 'dirty' : 'off';
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* ignore */ }
    emitState();
    say('Disconnected from GitHub. Your token was removed from this browser.');
  };

  G.setAutosave = (on) => {
    if (!conn) return;
    conn.autosave = !!on;
    saveConn();
    clearTimeout(autosaveTimer);
    if (conn.autosave && G.isDirty()) scheduleAutosave();
    emitState();
  };

  // ---- browse & read ----
  G.listTree = async (force) => {
    if (!G.isConnected()) throw makeErr({ kind: 'auth', message: 'Connect to GitHub first.' });
    if (G.tree && !force) return G.tree;
    const base = `/repos/${enc(conn.owner)}/${enc(conn.repo)}`;
    const ref = await api(`${base}/git/ref/heads/${G.encodePath(conn.branch)}`);
    const commitSha = ref.object.sha;
    const commit = await api(`${base}/git/commits/${enc(commitSha)}`);
    const tree = await api(`${base}/git/trees/${enc(commit.tree.sha)}?recursive=1`);
    G.tree = { commitSha, truncated: !!tree.truncated, entries: Array.isArray(tree.tree) ? tree.tree : [] };
    return G.tree;
  };

  G.listDir = async (dirPath) => {
    if (!G.isConnected()) throw makeErr({ kind: 'auth', message: 'Connect to GitHub first.' });
    const base = `/repos/${enc(conn.owner)}/${enc(conn.repo)}/contents`;
    const suffix = dirPath ? '/' + G.encodePath(dirPath) : '';
    const data = await api(`${base}${suffix}?ref=${enc(conn.branch)}`);
    return Array.isArray(data) ? data : [data];
  };

  G.readFileAt = async (path, ref) => {
    const base = `/repos/${enc(conn.owner)}/${enc(conn.repo)}`;
    const data = await api(`${base}/contents/${G.encodePath(path)}?ref=${enc(ref)}`);
    let text;
    if (data.encoding === 'base64' && typeof data.content === 'string') {
      text = G.fromB64(data.content);
    } else if (data.sha) {
      const blob = await api(`${base}/git/blobs/${enc(data.sha)}`);
      text = G.fromB64(blob.content);
    } else {
      throw new Error('Could not read ' + path + ' from GitHub.');
    }
    return { text, sha: data.sha };
  };

  const parseBoardText = (path, text) => {
    const stem = path.split('/').pop().replace(/\.[^.]+$/, '');
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new Error(path + ' is damaged and cannot be read.'); }
    if (/\.excalidraw$/i.test(path)) {
      if (!raw || !Array.isArray(raw.elements)) throw new Error(path + ' is not a valid .excalidraw file.');
      const doc = F.fromExcalidraw(raw);
      doc.name = stem;
      return { doc, isExcalidraw: true };
    }
    if (!raw || raw.app !== 'loftboard' || !Array.isArray(raw.items)) {
      throw new Error(path + ' is not a Loftboard file.');
    }
    if (!raw.name) raw.name = stem;
    return { doc: raw, isExcalidraw: false };
  };

  G.openFromGitHub = async (path, opts) => {
    if (!G.isConnected()) throw makeErr({ kind: 'auth', message: 'Connect to GitHub first.' });
    const base = `/repos/${enc(conn.owner)}/${enc(conn.repo)}`;
    const ref = await api(`${base}/git/ref/heads/${G.encodePath(conn.branch)}`);
    const commitSha = ref.object.sha;
    const file = await G.readFileAt(path, commitSha);
    const { doc, isExcalidraw } = parseBoardText(path, file.text);
    const ok = LB.boards ? await LB.boards.create(doc) : (S.fromDoc(doc), true);
    if (!ok) return false;
    if (S.els.length && LB.view) LB.view.fit();
    await S.saveNow();

    if (!(opts && opts.asCopy)) {
      recallGen++;
      const loftPath = isExcalidraw ? path.replace(/\.excalidraw$/i, '.loft') : path;
      const link = {
        owner: conn.owner,
        repo: conn.repo,
        branch: conn.branch,
        path: loftPath,
        svgPath: G.svgPathOf(loftPath),
        blobSha: isExcalidraw ? null : file.sha,
        commitSha,
        savedFingerprint: isExcalidraw ? '' : G.fingerprint(),
        lastSavedAt: isExcalidraw ? 0 : Date.now(),
        pendingSave: false,
        sourcePath: isExcalidraw ? path : null,
      };
      await putLink(S.boardId, link);
      G.link = link;
      linkBoardId = S.boardId;
      G.conflict = null;
      G.error = '';
      G.state = isExcalidraw ? 'dirty' : 'saved';
      const dir = loftPath.includes('/') ? loftPath.slice(0, loftPath.lastIndexOf('/')) : '';
      if (dir) { conn.lastFolder = dir; saveConn(); }
      emitState();
    }
    say('Opened ' + path);
    return true;
  };

  // ---- save (one commit for .loft + .svg, never force push, never overwrite) ----
  const emptySvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60" width="100" height="60"><rect width="100" height="60" fill="${LB.BG[S.theme] || '#ffffff'}"/></svg>`;

  const doSave = async (opts) => {
    opts = opts || {};
    const boardId = opts.boardId || S.boardId;
    const gen = opts.gen != null ? opts.gen : recallGen;
    const stillSameBoard = () => !!boardId && S.boardId === boardId && recallGen === gen;

    if (!stillSameBoard()) return { ok: false, reason: 'switched' };
    if (!G.isConnected()) return { ok: false, reason: 'disconnected' };
    await recallPromise;
    if (!stillSameBoard()) return { ok: false, reason: 'switched' };
    if (!G.isConnected()) return { ok: false, reason: 'disconnected' };
    await S.saveNow();
    if (!stillSameBoard()) return { ok: false, reason: 'switched' };
    if (!G.isConnected()) return { ok: false, reason: 'disconnected' };
    if (D.ok) await D.loadAssets(S.els).catch(() => {});
    if (!stillSameBoard()) return { ok: false, reason: 'switched' };
    if (!G.isConnected()) return { ok: false, reason: 'disconnected' };

    const activeConn = { ...conn };
    const link = linkBoardId === boardId ? G.link : null;
    const targetPath = opts.path ? G.normalizePath(opts.path) : (link && link.path) || '';
    if (!targetPath) return { ok: false, reason: 'need-path' };
    const svgPath = G.svgPathOf(targetPath);
    const isExistingLink = !!(link && !opts.forceNewPath && link.path === targetPath && link.owner === activeConn.owner && link.repo === activeConn.repo && link.branch === activeConn.branch && link.blobSha);

    const fp = G.fingerprint();
    if (isExistingLink && link.savedFingerprint && fp === link.savedFingerprint) {
      if (link.pendingSave) {
        const cleanLink = { ...link, pendingSave: false };
        await putLink(boardId, cleanLink);
        if (S.boardId === boardId) G.link = cleanLink;
      }
      if (S.boardId === boardId) {
        G.error = '';
        G.state = 'saved';
        emitState();
      }
      if (!opts.isAuto) say('No changes to save to GitHub.');
      return { ok: true, unchanged: true };
    }

    const loftText = F.fileText();
    const svgText = S.els.length ? F.toSVG(S.els, { theme: S.theme, bg: true, pad: 20 }) : emptySvg();
    const commitMsg = (opts.message || '').trim() || ((isExistingLink ? 'Update ' : 'Add ') + targetPath.replace(/\.loft$/i, ''));

    if (activeToken.length >= 4 && (loftText.includes(activeToken) || svgText.includes(activeToken) || commitMsg.includes(activeToken))) {
      const err = makeErr({ kind: 'leak', message: 'Your GitHub token appears in this board or commit message, so nothing was committed.' });
      G.error = err.message;
      say(err.message, { bad: true });
      return { ok: false, reason: 'leak', error: err };
    }

    G.state = 'saving';
    G.error = '';
    emitState();

    const base = `/repos/${enc(activeConn.owner)}/${enc(activeConn.repo)}`;
    let loftBlobSha = null, svgBlobSha = null;

    try {
      let headCommitSha = null, newCommitSha = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const ref = await api(`${base}/git/ref/heads/${G.encodePath(activeConn.branch)}`);
        headCommitSha = ref.object.sha;
        const headCommit = await api(`${base}/git/commits/${enc(headCommitSha)}`);
        const baseTreeSha = headCommit.tree.sha;

        if (isExistingLink) {
          if (headCommitSha !== link.commitSha) {
            let remote = null;
            try {
              remote = await api(`${base}/contents/${G.encodePath(targetPath)}?ref=${enc(headCommitSha)}`);
            } catch (e) {
              if (e.kind !== 'notfound') throw e;
            }
            if (!remote) {
              const conflict = { owner: activeConn.owner, repo: activeConn.repo, branch: activeConn.branch, path: targetPath, reason: 'deleted' };
              throw makeErr({ kind: 'conflict', conflict, message: targetPath + ' was removed on GitHub since you opened it.' });
            }
            if (remote.sha !== link.blobSha) {
              const conflict = { owner: activeConn.owner, repo: activeConn.repo, branch: activeConn.branch, path: targetPath, reason: 'changed', remoteSha: remote.sha };
              throw makeErr({ kind: 'conflict', conflict, message: targetPath + ' changed on GitHub since you opened it.' });
            }
          }
        } else {
          let existing = null;
          try {
            existing = await api(`${base}/contents/${G.encodePath(targetPath)}?ref=${enc(headCommitSha)}`);
          } catch (e) {
            if (e.kind !== 'notfound') throw e;
          }
          if (existing) {
            const conflict = { owner: activeConn.owner, repo: activeConn.repo, branch: activeConn.branch, path: targetPath, reason: 'exists', remoteSha: existing.sha };
            throw makeErr({ kind: 'conflict', conflict, message: targetPath + ' already exists on GitHub.' });
          }
          let existingSvg = null;
          try {
            existingSvg = await api(`${base}/contents/${G.encodePath(svgPath)}?ref=${enc(headCommitSha)}`);
          } catch (e) {
            if (e.kind !== 'notfound') throw e;
          }
          if (existingSvg) {
            const conflict = { owner: activeConn.owner, repo: activeConn.repo, branch: activeConn.branch, path: targetPath, svgPath, reason: 'svg_exists', remoteSha: existingSvg.sha };
            throw makeErr({ kind: 'conflict', conflict, message: svgPath + ' already exists on GitHub.' });
          }
        }

        if (!loftBlobSha) {
          loftBlobSha = (await api(`${base}/git/blobs`, { method: 'POST', body: { content: G.toB64(loftText), encoding: 'base64' } })).sha;
          svgBlobSha = (await api(`${base}/git/blobs`, { method: 'POST', body: { content: G.toB64(svgText), encoding: 'base64' } })).sha;
        }

        const newTree = await api(`${base}/git/trees`, {
          method: 'POST',
          body: {
            base_tree: baseTreeSha,
            tree: [
              { path: targetPath, mode: '100644', type: 'blob', sha: loftBlobSha },
              { path: svgPath, mode: '100644', type: 'blob', sha: svgBlobSha },
            ],
          },
        });
        const newCommit = await api(`${base}/git/commits`, {
          method: 'POST',
          body: { message: commitMsg, tree: newTree.sha, parents: [headCommitSha] },
        });
        newCommitSha = newCommit.sha;

        try {
          await api(`${base}/git/refs/heads/${G.encodePath(activeConn.branch)}`, {
            method: 'PATCH',
            body: { sha: newCommitSha, force: false },
          });
          break;
        } catch (e) {
          if (e.kind === 'unprocessable' && attempt === 0) continue;
          if (e.kind === 'unprocessable') {
            const conflict = { owner: activeConn.owner, repo: activeConn.repo, branch: activeConn.branch, path: targetPath, reason: 'changed' };
            throw makeErr({ kind: 'conflict', conflict, message: targetPath + ' changed on GitHub while saving.' });
          }
          throw e;
        }
      }

      const nextLink = {
        owner: activeConn.owner,
        repo: activeConn.repo,
        branch: activeConn.branch,
        path: targetPath,
        svgPath,
        blobSha: loftBlobSha,
        svgSha: svgBlobSha,
        commitSha: newCommitSha,
        savedFingerprint: fp,
        lastSavedAt: Date.now(),
        pendingSave: false,
        sourcePath: null,
      };
      await putLink(boardId, nextLink);
      lastCommitAt = Date.now();
      G.tree = null;
      const dir = targetPath.includes('/') ? targetPath.slice(0, targetPath.lastIndexOf('/')) : '';
      if (conn && conn.owner === activeConn.owner && conn.repo === activeConn.repo && conn.branch === activeConn.branch) {
        conn.lastFolder = dir;
        saveConn();
      }

      if (S.boardId === boardId) {
        retryTries = 0;
        clearTimeout(retryTimer);
        G.link = nextLink;
        linkBoardId = boardId;
        G.conflict = null;
        G.error = '';
        G.state = G.fingerprint() === fp ? 'saved' : 'dirty';
      }
      emitState();
      if (!opts.isAuto) say(`Saved ${targetPath} and ${svgPath} to GitHub`);
      return { ok: true, commitSha: newCommitSha, path: targetPath, svgPath };
    } catch (err) {
      if (err.kind === 'conflict') {
        if (S.boardId === boardId) {
          clearTimeout(retryTimer);
          G.conflict = err.conflict;
          G.error = err.message;
          G.state = 'conflict';
          emitState();
          if (!opts.isAuto) G.conflictDialog(err.conflict);
          else say(`${targetPath} changed on GitHub. Nothing was overwritten.`, { bad: true, action: { label: 'See choices', run: () => G.conflictDialog(err.conflict) } });
        } else {
          emitState();
        }
        return { ok: false, reason: 'conflict', conflict: err.conflict };
      }

      const pendingLink = {
        ...(link && link.owner === activeConn.owner && link.repo === activeConn.repo && link.branch === activeConn.branch
          ? link
          : { owner: activeConn.owner, repo: activeConn.repo, branch: activeConn.branch, path: targetPath, svgPath }),
        pendingSave: true,
        pendingPath: targetPath,
        pendingMessage: commitMsg,
      };
      await putLink(boardId, pendingLink);
      if (S.boardId === boardId) {
        G.link = pendingLink;
        linkBoardId = boardId;
        G.error = err.message;
      }

      if (err.kind === 'expired' || err.kind === 'auth' || err.kind === 'readonly') {
        if (S.boardId === boardId) {
          clearTimeout(retryTimer);
          G.state = 'auth';
          say(err.message, { bad: true, action: { label: 'GitHub', run: () => G.dialog('connect') } });
        }
        emitState();
        return { ok: false, reason: err.kind, error: err };
      }

      if (S.boardId === boardId) {
        G.state = 'retry';
        const waitMs = err.kind === 'ratelimit' ? err.retryAfterMs : Math.min(5 * 60 * 1000, G.RETRY_MS * 2 ** retryTries++);
        scheduleRetry(waitMs);
        say(err.message, { bad: true });
      }
      emitState();
      return { ok: false, reason: err.kind || 'error', error: err };
    }
  };

  G.save = (opts) => {
    const req = { ...(opts || {}) };
    if (!req.boardId) req.boardId = S.boardId;
    if (req.gen == null) req.gen = recallGen;
    saveQueue = saveQueue.then(() => doSave(req), () => doSave(req));
    return saveQueue;
  };

  // ---- autosave & retry ----
  const scheduleRetry = (waitMs) => {
    clearTimeout(retryTimer);
    if (!G.isConnected() || !G.link || linkBoardId !== S.boardId || !G.link.pendingSave) return;
    const expectedBoardId = S.boardId;
    const expectedGen = recallGen;
    const retryPath = G.link.pendingPath || G.link.path;
    const retryMsg = G.link.pendingMessage;
    const ms = Math.max(200, waitMs != null ? waitMs : G.RETRY_MS);
    retryTimer = setTimeout(() => {
      if (!G.isConnected() || S.boardId !== expectedBoardId || recallGen !== expectedGen || !G.link || linkBoardId !== expectedBoardId || !G.link.pendingSave) return;
      G.save({ boardId: expectedBoardId, gen: expectedGen, path: retryPath, message: retryMsg, isAuto: true });
    }, ms);
  };
  const scheduleAutosave = () => {
    clearTimeout(autosaveTimer);
    if (!G.isConnected() || !conn.autosave || !isLinkedToConn() || !G.isDirty()) return;
    if (['saving', 'conflict', 'auth'].includes(G.state)) return;
    const expectedBoardId = S.boardId;
    const expectedGen = recallGen;
    const minPause = Math.min(4000, G.AUTOSAVE_MS);
    const delay = Math.max(minPause, lastCommitAt + G.AUTOSAVE_MS - Date.now());
    autosaveTimer = setTimeout(() => {
      if (!G.isConnected() || !conn.autosave || S.boardId !== expectedBoardId || recallGen !== expectedGen || linkBoardId !== expectedBoardId || !isLinkedToConn() || !G.isDirty()) return;
      G.save({ boardId: expectedBoardId, gen: expectedGen, isAuto: true });
    }, delay);
  };

  const markDirty = () => {
    if (!G.link || linkBoardId !== S.boardId) return;
    if (G.state === 'saved') {
      G.state = 'dirty';
      LB.emit('saving');
    }
  };
  LB.on('els', markDirty);
  LB.on('name', markDirty);
  LB.on('saved', () => {
    if (!G.link || linkBoardId !== S.boardId) return;
    if (!['saving', 'conflict', 'auth', 'retry'].includes(G.state)) {
      const next = G.isDirty() ? 'dirty' : 'saved';
      if (G.state !== next) { G.state = next; LB.emit('saving'); }
    }
    if (G.isConnected() && conn.autosave && isLinkedToConn() && G.isDirty()) scheduleAutosave();
  });
  addEventListener('online', () => {
    if (G.isConnected() && G.link && linkBoardId === S.boardId && G.link.pendingSave && G.state === 'retry') {
      clearTimeout(retryTimer);
      G.save({ boardId: S.boardId, gen: recallGen, path: G.link.pendingPath || G.link.path, message: G.link.pendingMessage, isAuto: true });
    }
  });

  // ---- history ----
  G.listCommits = async (path) => {
    if (!G.isConnected()) throw makeErr({ kind: 'auth', message: 'Connect to GitHub first.' });
    const p = path || (G.link && G.link.path);
    if (!p) return [];
    const base = `/repos/${enc(conn.owner)}/${enc(conn.repo)}`;
    const list = await api(`${base}/commits?path=${enc(p)}&sha=${enc(conn.branch)}&per_page=30`);
    return (Array.isArray(list) ? list : []).map((c) => ({
      sha: c.sha,
      shortSha: String(c.sha || '').slice(0, 7),
      message: (c.commit && c.commit.message) || 'Commit',
      author: (c.commit && c.commit.author && c.commit.author.name) || (c.author && c.author.login) || '',
      date: (c.commit && c.commit.author && c.commit.author.date) || '',
    }));
  };

  G.openCommitAsCopy = async (path, commitSha) => {
    if (!G.isConnected()) throw makeErr({ kind: 'auth', message: 'Connect to GitHub first.' });
    const file = await G.readFileAt(path, commitSha);
    const { doc } = parseBoardText(path, file.text);
    const stem = path.split('/').pop().replace(/\.[^.]+$/, '');
    doc.name = (doc.name || stem) + ' (' + String(commitSha).slice(0, 7) + ')';
    const ok = LB.boards ? await LB.boards.create(doc) : (S.fromDoc(doc), true);
    if (ok && S.els.length && LB.view) LB.view.fit();
    say('Opened ' + String(commitSha).slice(0, 7) + ' as a copy');
    return ok;
  };

  // ---- conflict resolution ----
  const suggestCopyPath = (path) => {
    const clean = String(path || 'board.loft').replace(/\.loft$/i, '');
    return clean + '-copy.loft';
  };
  G.conflictDialog = (conflict) => {
    if (!conflict || !LB.ui) return;
    LB.editor.close();
    const reasonText = conflict.reason === 'svg_exists'
      ? `${conflict.svgPath || G.svgPathOf(conflict.path)} already exists on GitHub. Nothing was overwritten.`
      : conflict.reason === 'exists'
        ? `${conflict.path} already exists on GitHub. Nothing was overwritten.`
        : conflict.reason === 'deleted'
          ? `${conflict.path} was removed on GitHub since you opened it. Nothing was overwritten.`
          : `${conflict.path} changed on GitHub since you opened it. Nothing was overwritten.`;
    const nameInput = h('input', { type: 'text', value: suggestCopyPath(conflict.path), 'aria-label': 'New file path' });
    const errBox = h('p', { class: 'gh-err', role: 'alert', hidden: true });
    const keepBtn = h('button', {
      class: 'btn main',
      onclick: async () => {
        errBox.hidden = true;
        keepBtn.disabled = true;
        try {
          const newPath = G.normalizePath(nameInput.value);
          const res = await G.save({ path: newPath, forceNewPath: true });
          if (res.ok || res.reason === 'conflict' || res.reason === 'switched') d.close();
          else if (res.error) { errBox.textContent = res.error.message; errBox.hidden = false; }
        } catch (e) {
          errBox.textContent = e.message;
          errBox.hidden = false;
        } finally {
          keepBtn.disabled = false;
        }
      },
    }, 'Keep both (save under new name)');
    const theirsBtn = h('button', {
      class: 'btn',
      onclick: async () => {
        errBox.hidden = true;
        theirsBtn.disabled = true;
        try {
          const oldId = S.boardId, oldLink = G.link;
          await S.saveNow();
          if (LB.boards) await LB.boards.keepVersion('Before opening GitHub copy').catch(() => {});
          if (oldId && oldLink && oldLink.pendingSave) {
            await putLink(oldId, { ...oldLink, pendingSave: false });
          }
          await G.openFromGitHub(conflict.path);
          d.close();
        } catch (e) {
          errBox.textContent = e.message;
          errBox.hidden = false;
        } finally {
          theirsBtn.disabled = false;
        }
      },
    }, 'Open theirs');
    const body = h('div', { class: 'fields' },
      h('p', {}, reasonText),
      h('label', { class: 'field' }, h('span', {}, 'Save my copy as'), nameInput),
      errBox,
      h('div', { class: 'stack' },
        keepBtn,
        conflict.reason !== 'deleted' && conflict.reason !== 'svg_exists' ? theirsBtn : '',
        h('button', { class: 'btn', onclick: () => d.close() }, 'Cancel')));
    const d = LB.ui.dialog('GitHub conflict', body);
  };

  // ---- main dialog ----
  const formatWhen = (iso) => {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; }
  };

  G.dialog = (initialTab) => {
    if (!LB.ui) return;
    LB.editor.close();
    const body = h('div', { class: 'fields' });
    const d = LB.ui.dialog('GitHub', body, G.isConnected() ? 'wide' : '');
    let tab = initialTab || (isLinkedToConn() ? 'save' : 'browse');
    let dir = (conn && conn.lastFolder) || '';
    let filterText = '';
    let treeCache = G.tree;
    let commitsCache = null;

    const drawConnect = () => {
      const ownerIn = h('input', { type: 'text', name: 'owner', placeholder: 'e.g. DaneshSelwal', value: (conn && conn.owner) || '', autocomplete: 'username' });
      const repoIn = h('input', { type: 'text', name: 'repo', placeholder: 'e.g. learning', value: (conn && conn.repo) || '' });
      const branchIn = h('input', { type: 'text', name: 'branch', placeholder: 'main', value: (conn && conn.branch) || 'main' });
      const tokenIn = h('input', { type: 'password', name: 'token', placeholder: 'github_pat_...', autocomplete: 'off' });
      const remIn = h('input', { type: 'checkbox', checked: !!(conn && conn.remember) });
      const errBox = h('p', { class: 'gh-err', role: 'alert', hidden: !G.error }, G.error || '');
      const submit = h('button', { class: 'btn main', type: 'submit' }, 'Connect GitHub');
      const form = h('form', {
        class: 'fields',
        onsubmit: async (e) => {
          e.preventDefault();
          errBox.hidden = true;
          submit.disabled = true;
          submit.textContent = 'Checking';
          try {
            await G.connect({ owner: ownerIn.value, repo: repoIn.value, branch: branchIn.value, token: tokenIn.value, remember: remIn.checked });
            tokenIn.value = '';
            tab = initialTab && initialTab !== 'connect' ? initialTab : (isLinkedToConn() ? 'save' : 'browse');
            draw();
          } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
            submit.disabled = false;
            submit.textContent = 'Connect GitHub';
          }
        },
      },
      h('details', { class: 'gh-steps' },
        h('summary', {}, 'How to make a fine-grained token'),
        h('ol', {},
          h('li', {}, 'On GitHub, open Settings → Developer settings → Personal access tokens → Fine-grained tokens.'),
          h('li', {}, 'Choose an expiration date (for example 30 or 90 days).'),
          h('li', {}, 'Under Repository access, choose Only select repositories and pick your board repo.'),
          h('li', {}, 'Under Repository permissions, set Contents to Read and write, then generate and paste the token below.'))),
      h('label', { class: 'field' }, h('span', {}, 'Owner'), ownerIn),
      h('label', { class: 'field' }, h('span', {}, 'Repository'), repoIn),
      h('label', { class: 'field' }, h('span', {}, 'Branch'), branchIn),
      h('label', { class: 'field' }, h('span', {}, 'Fine-grained access token'), tokenIn),
      h('label', { class: 'check' }, remIn, 'Remember on this computer'),
      h('p', { class: 'note' }, 'By default, your token is kept only until this tab closes. Do not remember it on a shared computer. Other pages on daneshselwal.github.io share the same browser storage.'),
      errBox,
      submit);
      body.replaceChildren(form);
    };

    const drawBrowse = (out) => {
      const searchIn = h('input', { type: 'text', placeholder: 'Filter folders or boards', value: filterText, 'aria-label': 'Filter folders or boards' });
      searchIn.addEventListener('input', () => { filterText = searchIn.value; renderList(); });
      const refreshBtn = h('button', {
        class: 'btn slim',
        onclick: async () => {
          refreshBtn.disabled = true;
          try { treeCache = await G.listTree(true); } catch (e) { say(e.message, { bad: true }); }
          if (d.open) draw();
        },
      }, 'Refresh');
      const listBox = h('div', { class: 'gh-list' });
      const crumbs = h('div', { class: 'gh-bar' });

      const renderList = () => {
        const parts = dir ? dir.split('/') : [];
        crumbs.replaceChildren(
          h('button', { class: 'gh-crumb', onclick: () => { dir = ''; renderList(); } }, conn.repo),
          ...parts.map((p, idx) => h('span', {}, ' / ', h('button', { class: 'gh-crumb', onclick: () => { dir = parts.slice(0, idx + 1).join('/'); renderList(); } }, p))),
          dir ? h('button', { class: 'btn slim', style: 'margin-left:auto', onclick: () => { dir = parts.slice(0, -1).join('/'); renderList(); } }, 'Up') : '');

        if (!treeCache) {
          listBox.replaceChildren(h('p', { class: 'note' }, 'Loading files from GitHub...'));
          return;
        }
        const q = filterText.trim().toLowerCase();
        if (treeCache.truncated && !q) {
          listBox.replaceChildren(h('p', { class: 'note' }, 'Loading folder...'));
          G.listDir(dir).then((items) => {
            if (!d.open || tab !== 'browse') return;
            const svgSet = new Set(items.filter((x) => x.type === 'file' && /\.svg$/i.test(x.name)).map((x) => x.path));
            const fRows = items.filter((x) => x.type === 'dir').sort((a, b) => a.name.localeCompare(b.name)).map((x) =>
              h('button', { class: 'gh-row', onclick: () => { dir = x.path; renderList(); } },
                h('span', { class: 'mi', icon: 'open' }), h('span', { class: 'ml' }, x.name), h('small', { class: 'gh-meta' }, 'Folder')));
            const bRows = items.filter((x) => x.type === 'file' && /\.(loft|excalidraw)$/i.test(x.name)).sort((a, b) => a.name.localeCompare(b.name)).map((x) => {
              const isOpen = isLinkedToConn() && G.link.path === x.path;
              return h('button', {
                class: 'gh-row',
                onclick: async () => { try { if ((await G.openFromGitHub(x.path)) && d.open) d.close(); } catch (e) { say(e.message, { bad: true }); } },
              }, h('span', { class: 'mi', icon: 'boards' }), h('span', { class: 'ml' }, x.name),
                svgSet.has(G.svgPathOf(x.path)) ? h('span', { class: 'gh-badge' }, '+ .svg') : '',
                isOpen ? h('span', { class: 'gh-badge' }, 'Open') : '');
            });
            const rows = fRows.concat(bRows);
            listBox.replaceChildren(...(rows.length ? rows : [h('p', { class: 'note' }, 'No .loft or .excalidraw boards in this folder.')]));
          }).catch((e) => { if (d.open && tab === 'browse') listBox.replaceChildren(h('p', { class: 'gh-err' }, e.message)); });
          return;
        }
        const entries = treeCache.entries;
        const svgSet = new Set(entries.filter((e) => e.type === 'blob' && /\.svg$/i.test(e.path)).map((e) => e.path));
        const folders = new Map();
        const files = [];
        const prefix = dir ? dir + '/' : '';

        if (q) {
          for (const e of entries) {
            if (e.type === 'blob' && /\.(loft|excalidraw)$/i.test(e.path) && e.path.toLowerCase().includes(q)) {
              files.push({ path: e.path, name: e.path, hasSvg: svgSet.has(G.svgPathOf(e.path)) });
            }
          }
        } else {
          for (const e of entries) {
            if (!e.path.startsWith(prefix)) continue;
            const rest = e.path.slice(prefix.length);
            if (!rest) continue;
            const slash = rest.indexOf('/');
            if (slash >= 0) {
              const name = rest.slice(0, slash);
              const full = prefix + name;
              if (!folders.has(full)) folders.set(full, 0);
              if (e.type === 'blob' && /\.(loft|excalidraw)$/i.test(e.path)) folders.set(full, folders.get(full) + 1);
            } else if (e.type === 'blob' && /\.(loft|excalidraw)$/i.test(rest)) {
              files.push({ path: e.path, name: rest, hasSvg: svgSet.has(G.svgPathOf(e.path)) });
            }
          }
        }

        const fRows = [...folders.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([full, count]) => {
          const label = full.split('/').pop();
          return h('button', { class: 'gh-row', onclick: () => { dir = full; renderList(); } },
            h('span', { class: 'mi', icon: 'open' }),
            h('span', { class: 'ml' }, label),
            h('small', { class: 'gh-meta' }, count ? count + ' board' + (count === 1 ? '' : 's') : 'Folder'));
        });
        const bRows = files.sort((a, b) => a.name.localeCompare(b.name)).map((f) => {
          const isOpen = isLinkedToConn() && G.link.path === f.path;
          return h('button', {
            class: 'gh-row',
            onclick: async () => {
              try {
                const opened = await G.openFromGitHub(f.path);
                if (opened && d.open) d.close();
              } catch (e) { say(e.message, { bad: true }); }
            },
          },
          h('span', { class: 'mi', icon: 'boards' }),
          h('span', { class: 'ml' }, f.name),
          f.hasSvg ? h('span', { class: 'gh-badge' }, '+ .svg') : '',
          isOpen ? h('span', { class: 'gh-badge' }, 'Open') : '');
        });
        const rows = fRows.concat(bRows);
        listBox.replaceChildren(...(rows.length ? rows : [h('p', { class: 'note' }, q ? 'No matching boards found.' : 'No .loft or .excalidraw boards in this folder.')]));
      };

      out.push(h('div', { class: 'gh-bar' }, searchIn, refreshBtn), crumbs, listBox);
      renderList();
      if (!treeCache) {
        G.listTree().then((t) => { treeCache = t; if (d.open && tab === 'browse') renderList(); }).catch((e) => {
          if (d.open && tab === 'browse') listBox.replaceChildren(h('p', { class: 'gh-err' }, e.message));
        });
      }
    };

    const drawSave = (out) => {
      const linked = isLinkedToConn();
      const curPath = linked ? G.link.path : '';
      const defFolder = curPath && curPath.includes('/') ? curPath.slice(0, curPath.lastIndexOf('/')) : (conn.lastFolder || '');
      const defName = curPath ? curPath.split('/').pop() : ((S.name || 'board').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'board') + '.loft';
      const folderSet = new Set((treeCache ? treeCache.entries : []).filter((e) => e.type === 'tree').map((e) => e.path));
      const folderList = h('datalist', { id: 'gh-folders' }, [...folderSet].sort().map((p) => h('option', { value: p })));
      const folderIn = h('input', { type: 'text', list: 'gh-folders', placeholder: 'e.g. lesson-1/boards', value: defFolder });
      const nameIn = h('input', { type: 'text', placeholder: 'board.loft', value: defName });
      const msgIn = h('input', { type: 'text', placeholder: linked ? 'Update ' + curPath.replace(/\.loft$/i, '') : 'Add board' });
      const preview = h('p', { class: 'note' });
      const errBox = h('p', { class: 'gh-err', role: 'alert', hidden: !G.error }, G.error || '');

      const updatePreview = () => {
        try {
          const p = G.cleanPath(folderIn.value, nameIn.value);
          preview.textContent = 'Saves ' + p + ' and ' + G.svgPathOf(p) + ' in one commit.';
        } catch (e) {
          preview.textContent = e.message;
        }
      };
      folderIn.addEventListener('input', updatePreview);
      nameIn.addEventListener('input', updatePreview);
      updatePreview();

      if (G.state === 'conflict' && G.conflict) {
        out.push(h('div', { class: 'gh-warn' },
          h('strong', {}, G.error || (G.conflict.path + ' changed on GitHub.')),
          ' Nothing was overwritten.',
          h('div', { style: 'margin-top:8px' }, h('button', { class: 'btn slim', onclick: () => G.conflictDialog(G.conflict) }, 'See choices'))));
      }

      const saveBtn = h('button', {
        class: 'btn main',
        onclick: async () => {
          errBox.hidden = true;
          saveBtn.disabled = true;
          try {
            const p = G.cleanPath(folderIn.value, nameIn.value);
            const forceNewPath = !!(linked && p !== G.link.path);
            const res = await G.save({ path: p, message: msgIn.value, forceNewPath });
            if ((res.ok || res.reason === 'conflict' || res.reason === 'switched') && d.open) d.close();
            else if (res.error) { errBox.textContent = res.error.message; errBox.hidden = false; }
          } catch (e) {
            errBox.textContent = e.message;
            errBox.hidden = false;
          } finally {
            if (d.open) saveBtn.disabled = false;
          }
        },
      }, 'Save to GitHub');

      out.push(
        folderList,
        linked ? h('p', { class: 'note' }, 'Linked to ' + curPath + (G.isDirty() ? ' (unsaved changes)' : ' (up to date)')) : h('p', { class: 'note' }, 'Choose a folder and file name for this board.'),
        h('label', { class: 'field' }, h('span', {}, 'Folder in repo'), folderIn),
        h('label', { class: 'field' }, h('span', {}, 'File name (.loft)'), nameIn),
        h('label', { class: 'field' }, h('span', {}, 'Commit message (optional)'), msgIn),
        preview,
        errBox,
        saveBtn);
    };

    const drawHistory = (out) => {
      if (!isLinkedToConn()) {
        out.push(h('p', { class: 'note' }, 'Open or save a board to GitHub first to see its earlier commits.'));
        return;
      }
      const box = h('div', { class: 'gh-list' });
      out.push(h('p', { class: 'note' }, 'Earlier commits for ' + G.link.path + '. Opening one makes a new copy.'), box);
      const renderCommits = (list) => {
        box.replaceChildren(...(list.length ? list.map((c) => h('div', { class: 'gh-row' },
          h('div', { class: 'ml' },
            h('div', {}, c.message),
            h('small', { class: 'gh-meta' }, [c.shortSha, c.author, formatWhen(c.date)].filter(Boolean).join(' · '))),
          h('button', {
            class: 'btn slim',
            onclick: async () => {
              try {
                const ok = await G.openCommitAsCopy(G.link.path, c.sha);
                if (ok && d.open) d.close();
              } catch (e) { say(e.message, { bad: true }); }
            },
          }, 'Open as copy'))) : [h('p', { class: 'note' }, 'No commits found for this file yet.')]));
      };
      if (commitsCache) { renderCommits(commitsCache); return; }
      box.replaceChildren(h('p', { class: 'note' }, 'Loading history...'));
      G.listCommits(G.link.path).then((list) => {
        commitsCache = list;
        if (d.open && tab === 'history') renderCommits(list);
      }).catch((e) => {
        if (d.open && tab === 'history') box.replaceChildren(h('p', { class: 'gh-err' }, e.message));
      });
    };

    const drawSettings = (out) => {
      const autoCheck = h('input', {
        type: 'checkbox',
        checked: !!conn.autosave,
        onchange: () => G.setAutosave(autoCheck.checked),
      });
      out.push(
        h('p', { class: 'note' }, `Connected to ${conn.owner}/${conn.repo} (branch ${conn.branch}).`),
        h('p', { class: 'note' }, conn.remember ? 'Your token is remembered in this browser.' : 'Your token is kept only until this tab closes.'),
        h('label', { class: 'check' }, autoCheck, 'Autosave changes to GitHub'),
        h('p', { class: 'note' }, 'At most one commit every 3 minutes, only after changes. Browser autosave always comes first.'),
        h('div', { class: 'row', style: 'margin-top:8px' },
          h('button', { class: 'btn', onclick: () => { G.disconnect(); d.close(); } }, 'Disconnect'),
          h('button', { class: 'btn', onclick: () => { tab = 'connect'; draw(); } }, 'Change token')));
    };

    const draw = () => {
      const showConnect = !G.isConnected() || tab === 'connect';
      d.classList.toggle('wide', !showConnect);
      if (showConnect) return drawConnect();
      const out = [
        h('div', { class: 'gh-bar' },
          h('strong', {}, `${conn.owner}/${conn.repo} (${conn.branch})`),
          h('div', { style: 'margin-left:auto' },
            LB.ui.segments('GitHub', [['browse', 'Browse'], ['save', 'Save'], ['history', 'History'], ['settings', 'Settings']], tab, (v) => { tab = v; commitsCache = null; draw(); }))),
      ];
      if (conn.isPublic) {
        out.push(h('div', { class: 'gh-warn' }, `Warning: ${conn.owner}/${conn.repo} is a public repository. Anyone can see boards saved here.`));
      }
      if (tab === 'browse') drawBrowse(out);
      else if (tab === 'save') drawSave(out);
      else if (tab === 'history') drawHistory(out);
      else drawSettings(out);
      body.replaceChildren(...out);
    };
    draw();
  };

  G.saveInteractive = () => {
    if (!G.isConnected()) return G.dialog('connect');
    if (G.state === 'conflict' && G.conflict) return G.conflictDialog(G.conflict);
    if (isLinkedToConn()) return G.save({});
    return G.dialog('save');
  };

  L.push(
    ['github', 'GitHub', () => G.dialog(), { icon: 'branch', group: 'File' }],
    ['github-save', 'Save to GitHub', () => G.saveInteractive(), { keys: ['mod+shift+s'], icon: 'branch', group: 'File' }],
    ['github-open', 'Open from GitHub', () => G.dialog('browse'), { icon: 'open', group: 'File' }],
    ['github-history', 'GitHub history', () => G.dialog('history'), { icon: 'clock', group: 'File', when: () => G.isConnected() && !!G.link }]);
})();
