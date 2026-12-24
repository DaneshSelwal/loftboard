/* Loftboard automatic layout: layered flowcharts and trees. Written for this project, no libraries. */
(function () {
  'use strict';
  const LB = window.LB;

  /** Move wanted positions as little as possible so that neighbours keep their distance (pool adjacent violators). */
  function settle(want, gap) {
    const off = [0];
    for (let i = 1; i < want.length; i++) off.push(off[i - 1] + gap[i - 1]);
    const pools = [];
    want.forEach((w, i) => {
      let p = { sum: w - off[i], n: 1 };
      while (pools.length && pools[pools.length - 1].sum / pools[pools.length - 1].n > p.sum / p.n) { const q = pools.pop(); p = { sum: p.sum + q.sum, n: p.n + q.n }; }
      pools.push(p);
    });
    const out = [];
    for (const p of pools) for (let i = 0; i < p.n; i++) out.push(p.sum / p.n + off[out.length]);
    return out;
  }

  /** nodes: [{ id, w, h }], edges: [{ a, b }]. Returns a Map of id -> [centre x, centre y], and which edges run backwards. */
  LB.layered = (nodes, edges, dir, o) => {
    o = { rank: 70, node: 44, ...o };
    const flip = dir === 'right', ix = new Map(nodes.map((n, i) => [n.id, i])), N = nodes.map((n) => ({ w: flip ? n.h : n.w, h: flip ? n.w : n.h }));
    const E = edges.map((e, k) => ({ k, a: ix.get(e.a), b: ix.get(e.b) })).filter((e) => e.a != null && e.b != null && e.a !== e.b);
    const out = nodes.map(() => []), back = new Set();
    E.forEach((e) => out[e.a].push(e));
    // 1. Turn around edges that would close a loop.
    const state = nodes.map(() => 0), indeg = nodes.map(() => 0);
    E.forEach((e) => indeg[e.b]++);
    const visit = (s) => {
      const stack = [[s, 0]]; state[s] = 1;
      while (stack.length) {
        const t = stack[stack.length - 1], e = out[t[0]][t[1]++];
        if (!e) { state[t[0]] = 2; stack.pop(); } else if (state[e.b] === 1) back.add(e.k); else if (!state[e.b]) { state[e.b] = 1; stack.push([e.b, 0]); }
      }
    };
    nodes.forEach((_, i) => { if (!indeg[i] && !state[i]) visit(i); });
    nodes.forEach((_, i) => { if (!state[i]) visit(i); });
    const D = E.map((e) => (back.has(e.k) ? { a: e.b, b: e.a } : { a: e.a, b: e.b }));
    // 2. Rows: each item sits below everything that leads to it.
    const rank = nodes.map(() => 0), next = nodes.map(() => []), left = nodes.map(() => 0);
    D.forEach((e) => { next[e.a].push(e.b); left[e.b]++; });
    const queue = nodes.map((_, i) => i).filter((i) => !left[i]), order = [];
    while (queue.length) { const i = queue.shift(); order.push(i); for (const j of next[i]) { rank[j] = Math.max(rank[j], rank[i] + 1); if (!--left[j]) queue.push(j); } }
    for (const i of order.slice().reverse()) if (next[i].length) rank[i] = Math.max(rank[i], Math.min(...next[i].map((j) => rank[j])) - 1);
    // 3. Long edges get a small placeholder in every row they pass.
    const R = rank.slice(), W = N.map((n) => n.w), links = [], first = new Map();
    D.forEach((e, q) => {
      let a = e.a; const from = links.length;
      for (let r = rank[e.a] + 1; r < rank[e.b]; r++) { W.push(16); R.push(r); links.push([a, W.length - 1]); a = W.length - 1; }
      links.push([a, e.b]); first.set(E[q].k, links[from][1]);
    });
    const rows = [], up = W.map(() => []), down = W.map(() => []);
    links.forEach(([a, b]) => { down[a].push(b); up[b].push(a); });
    const put = new Set(), place = (i) => { if (put.has(i)) return; put.add(i); (rows[R[i]] = rows[R[i]] || []).push(i); down[i].forEach(place); };
    order.concat(nodes.map((_, i) => i)).forEach(place);
    for (let r = 0; r < rows.length; r++) rows[r] = rows[r] || [];
    // 4. Order each row to cross as few lines as possible.
    const pos = []; const index = () => rows.forEach((row) => row.forEach((v, i) => { pos[v] = i; })); index();
    const crossings = () => {
      let c = 0;
      for (let r = 0; r + 1 < rows.length; r++) {
        const es = rows[r].flatMap((a) => down[a].map((b) => [pos[a], pos[b]]));
        for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) c++;
      }
      return c;
    };
    let best = rows.map((r) => r.slice()), low = crossings();
    for (let s = 0; s < 14 && low; s++) {
      const list = s % 2 ? rows.slice().reverse() : rows, side = s % 2 ? down : up;
      for (const row of list) {
        const key = new Map(row.map((v) => [v, side[v].length ? side[v].reduce((t, u) => t + pos[u], 0) / side[v].length : pos[v]]));
        row.sort((a, b) => key.get(a) - key.get(b) || pos[a] - pos[b]); row.forEach((v, i) => { pos[v] = i; });
      }
      const c = crossings();
      if (c < low) { low = c; best = rows.map((r) => r.slice()); }
    }
    best.forEach((r, i) => { rows[i] = r; }); index();
    // 5. Line items up with their neighbours, keeping gaps.
    const x = W.map(() => 0);
    const gapsOf = (row) => row.slice(1).map((v, i) => (W[row[i]] + W[v]) / 2 + o.node);
    for (const row of rows) { const s = settle(row.map(() => 0), gapsOf(row)); row.forEach((v, i) => { x[v] = s[i]; }); }
    for (let s = 0; s < 40; s++) {
      const list = s % 2 ? rows.slice().reverse() : rows;
      for (const row of list) {
        const want = row.map((v) => { const near = s > 30 ? up[v].concat(down[v]) : s % 2 ? down[v] : up[v]; return near.length ? near.reduce((t, u) => t + x[u], 0) / near.length : x[v]; });
        settle(want, gapsOf(row)).forEach((p, i) => { x[row[i]] = p; });
      }
    }
    // Straighten small kinks where there is room.
    for (const row of rows) row.forEach((v, i) => {
      if (up[v].length !== 1 || down[up[v][0]].length !== 1) return;
      const t = x[up[v][0]], ok = (u, s) => u == null || (t - x[u]) * s >= (W[u] + W[v]) / 2 + o.node * 0.5;
      if (Math.abs(t - x[v]) < 40 && ok(row[i - 1], 1) && ok(row[i + 1], -1)) x[v] = t;
    });
    let y = 0; const res = new Map();
    rows.forEach((row) => {
      const h = Math.max(0, ...row.filter((v) => v < N.length).map((v) => N[v].h));
      row.forEach((v) => { if (v < N.length) res.set(nodes[v].id, flip ? [y + h / 2, x[v]] : [x[v], y + h / 2]); });
      y += h + o.rank;
    });
    // Where each line heads first, sideways, compared with the item it leaves.
    const lean = new Map(E.map((e) => [e.k, x[first.get(e.k)] - x[e.a]]));
    return { at: res, back, lean };
  };

  /** Tree with children to one side. kids(id) -> ids, size(id) -> { w, h }. side: 1 right, -1 left. Returns Map id -> top-left. */
  LB.treeSide = (root, kids, size, side, at, o) => {
    o = { gapX: 56, gapY: 16, ...o };
    const out = new Map(), tall = new Map();
    const need = (id) => { const k = kids(id), h = size(id).h, t = k.reduce((s, c) => s + need(c), 0) + Math.max(0, k.length - 1) * o.gapY; tall.set(id, Math.max(h, t)); return tall.get(id); };
    const put = (id, edge, mid) => {
      const s = size(id); out.set(id, [side > 0 ? edge : edge - s.w, mid - s.h / 2]);
      const k = kids(id), all = k.reduce((t, c) => t + tall.get(c), 0) + Math.max(0, k.length - 1) * o.gapY;
      let y = mid - all / 2;
      for (const c of k) { put(c, edge + side * (s.w + o.gapX), y + tall.get(c) / 2); y += tall.get(c) + o.gapY; }
    };
    const list = kids(root).slice(); list.forEach(need);
    const total = list.reduce((t, c) => t + tall.get(c), 0) + Math.max(0, list.length - 1) * o.gapY, r = size(root);
    let y = at[1] - total / 2;
    for (const c of list) { put(c, at[0] + side * (r.w / 2 + o.gapX), y + tall.get(c) / 2); y += tall.get(c) + o.gapY; }
    return out;
  };
})();
