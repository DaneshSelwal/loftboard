/* Loftboard text to diagram: a small readable language, simple Mermaid flowcharts, tidy up, and mind maps. */
(function () {
  'use strict';
  const LB = window.LB, S = LB.store, R = LB.view, F = LB.files, h = LB.h, L = LB.lateCommands;

  // ---- reading text ----
  const WRAP = { '[(': 'database', '([': 'pill', '((': 'ellipse', '[[': 'process', '{{': 'hexagon', '[': 'rect', '(': 'pill', '{': 'diamond' };
  const CLOSE = { '[(': ')]', '([': '])', '((': '))', '[[': ']]', '{{': '}}', '[': ']', '(': ')', '{': '}' };
  LB.parseDiagram = (src) => {
    const nodes = new Map(), edges = [];
    let dir = null, mermaid = false, skipped = 0;
    const node = (raw) => {
      let s = raw.trim().replace(/:::[\w-]+$/, ''), id = s, text = s, type = null;
      const m = (mermaid ? /^([\w.-]*)\s*(\[\(|\(\[|\(\(|\[\[|\{\{|\[|\(|\{)([\s\S]*)$/ : /^()(\[\(|\(\[|\(\(|\[\[|\{\{|\[|\(|\{)([\s\S]*)$/).exec(s);
      if (m && m[3].endsWith(CLOSE[m[2]])) { text = m[3].slice(0, -CLOSE[m[2]].length).trim().replace(/^"([\s\S]*)"$/, '$1'); id = m[1] || text; type = WRAP[m[2]]; if (mermaid && m[2] === '(') type = 'rect'; }
      text = text.replace(/<br\s*\/?>/gi, '\n').replace(/\\n/g, '\n');
      if (!id) return null;
      const had = nodes.get(id);
      if (!had) nodes.set(id, { id, text, type }); else if (type) { had.type = type; had.text = text; }
      return id;
    };
    const lines = src.replace(/\r/g, '').split(/\n|;(?=\s|$)/);
    for (let line of lines) {
      line = line.trim();
      if (!line || /^(%%|#|```)/.test(line)) continue;
      const head = /^(?:graph|flowchart)\s*(TD|TB|BT|LR|RL)?\s*$/i.exec(line);
      if (head) { mermaid = true; dir = /LR|RL/i.test(head[1] || '') ? 'right' : 'down'; continue; }
      const d = /^direction\s*:?\s*(down|right|TB|TD|LR)$/i.exec(line);
      if (d) { dir = /right|LR/i.test(d[1]) ? 'right' : 'down'; continue; }
      if (mermaid && /^(subgraph|end|style|classDef|class|click|linkStyle|accTitle|accDescr)\b/i.test(line)) { skipped++; continue; }
      if (mermaid) line = line.replace(/--\s+([^|>-][^|>]*?)\s+-->/g, '-->|$1|').replace(/--\s+([^|>-][^|>]*?)\s+---/g, '---|$1|');
      const parts = line.split(/\s*(<-\.->|<-->|<->|-\.->|-\.-|-->|==>|->|=>|→|---|--)\s*/);
      if (parts.length < 3) { if (parts[0]) node(parts[0]); continue; }
      let last = null, label = null;
      if (!mermaid) { const m = /^(.*\S)\s*:\s+(.+)$/.exec(parts[parts.length - 1]); if (m) { parts[parts.length - 1] = m[1]; label = m[2]; } }
      for (let i = 0; i < parts.length; i += 2) {
        let t = parts[i], tag = null;
        const m = /^\|([^|]*)\|\s*(.*)$/.exec(t); if (m) { tag = m[1].trim().replace(/^"(.*)"$/, '$1'); t = m[2]; }
        const ids = (mermaid ? t.split(/\s+&\s+/) : [t]).map(node).filter(Boolean);
        if (last && ids.length) {
          const a = parts[i - 1];
          for (const p of last) for (const q of ids) edges.push({ a: p, b: q, text: tag || (i === parts.length - 1 && label) || '', dashed: a.includes('.') || (!mermaid && a === '-->'), heads: a.startsWith('<') ? 2 : a === '--' || a === '---' || a === '-.-' ? 0 : 1 });
        }
        if (ids.length) last = ids;
      }
    }
    return { nodes: [...nodes.values()], edges, dir, mermaid, skipped };
  };
  /** Indented lines -> [{ text, depth }]. */
  LB.parseOutline = (src) => {
    const rows = src.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => { const m = /^(\s*)(?:[-*+•]\s+|\d+[.)]\s+)?(.*)$/.exec(l.replace(/\t/g, '    ')); return { pad: m[1].length, text: m[2].trim() }; });
    const stack = [];
    return rows.map((r) => { while (stack.length && stack[stack.length - 1] >= r.pad) stack.pop(); stack.push(r.pad); return { text: r.text, depth: stack.length - 1 }; });
  };

  const crisp = () => ({ strokeStyle: 'solid', opacity: 100, align: 'center', vAlign: 'middle' });
  function boxFor(n, st) {
    const type = n.type || (/\?\s*$/.test(n.text) ? 'diamond' : 'rect'), size = 18, wide = type === 'diamond' ? 1.7 : type === 'ellipse' ? 1.4 : 1;
    const t = LB.layoutText(n.text, st.font, size, 190), el = LB.make(type, { ...crisp(), text: n.text, fontSize: size, w: LB.clamp(t.w * wide + 44, 120, 330), h: 56, ...st, ...(n.style || {}) });
    if (type === 'diamond') el.h = Math.max(90, t.h * 2 + 44); if (type === 'database') el.h = 88; if (type === 'person') { el.w = 84; el.h = 118; }
    return LB.fitText(el);
  }
  const PORTS = { down: [{ ax: 0.5, ay: 1 }, { ax: 0.5, ay: 0 }], right: [{ ax: 1, ay: 0.5 }, { ax: 0, ay: 0.5 }] };
  const LOOP = { down: [{ ax: 1, ay: 0.5 }, { ax: 1, ay: 0.5 }], right: [{ ax: 0.5, ay: 1 }, { ax: 0.5, ay: 1 }] };
  /** Choose the sides each line leaves and enters by. edges: [{ a, b }], isChoice(id): spread the exits of decisions. */
  function sides(edges, dir, pos, isChoice) {
    const out = edges.map((e, k) => (pos.back.has(k) ? LOOP[dir] : PORTS[dir])), by = new Map();
    edges.forEach((e, k) => { if (!pos.back.has(k) && isChoice(e.a)) { if (!by.has(e.a)) by.set(e.a, []); by.get(e.a).push(k); } });
    for (const list of by.values()) {
      if (list.length < 2) continue;
      const used = new Set();
      list.sort((p, q) => Math.abs(pos.lean.get(q)) - Math.abs(pos.lean.get(p)));
      for (const k of list) {
        const d = pos.lean.get(k), s = d < -8 ? 0 : d > 8 ? 1 : 0.5;
        if (s === 0.5 || used.has(s)) continue;
        used.add(s); out[k] = [dir === 'down' ? { ax: s, ay: 0.5 } : { ax: 0.5, ay: s }, PORTS[dir][1]];
      }
    }
    // A line looping back comes in from the top when the side is already an exit.
    edges.forEach((e, k) => { if (pos.back.has(k) && edges.some((f, j) => f.a === e.b && !pos.back.has(j) && (dir === 'down' ? out[j][0].ax : out[j][0].ay) === 1 && out[j][0] !== PORTS[dir][0])) out[k] = [LOOP[dir][0], PORTS[dir][1]]; });
    return out;
  }
  /** Items for a parsed diagram, already laid out. */
  LB.drawDiagram = (g, dir, style) => {
    const st = { stroke: S.style.stroke, fill: S.style.fill, fillStyle: 'solid', sketch: S.style.sketch, font: S.style.font, corner: 'round', ...style };
    const els = new Map(g.nodes.map((n) => [n.id, boxFor(n, st)])), nodes = g.nodes.map((n) => ({ id: n.id, w: els.get(n.id).w, h: els.get(n.id).h }));
    const labelled = g.edges.filter((e) => e.text), widest = labelled.length ? Math.max(...labelled.map((e) => LB.layoutText(e.text, st.font, 15, 220).w)) : 0;
    const pos = LB.layered(nodes, g.edges, dir, { rank: dir === 'right' ? Math.max(80, widest + 56) : labelled.length ? 84 : 62, node: dir === 'right' ? 40 : 50 });
    for (const [id, el] of els) { const c = pos.at.get(id); els.set(id, { ...el, x: c[0] - el.w / 2, y: c[1] - el.h / 2 }); }
    const ports = sides(g.edges, dir, pos, (id) => els.get(id).type === 'diamond');
    const lines = g.edges.map((e, k) => {
      const A = els.get(e.a), B = els.get(e.b);
      if (e.a === e.b) return null;
      const p = ports[k];
      return LB.make('line', { ...crisp(), x: A.x, y: A.y, stroke: st.line || 'ink', sketch: st.sketch, font: st.font, fontSize: 15, corner: 'round', text: e.text, strokeStyle: e.dashed ? 'dashed' : 'solid', startHead: e.heads === 2 ? 'arrow' : 'none', endHead: e.heads ? 'arrow' : 'none', route: 'elbow', from: { id: A.id, ...p[0] }, to: { id: B.id, ...p[1] } });
    }).filter(Boolean);
    return route(lines.concat([...els.values()]));
  };
  /** Run connectors through the same routing used on the board. */
  const route = (els) => { for (const f of S.hooks) els = f(els, []); return els; };
  LB.route = route;

  // ---- tidy up ----
  LB.tidy = () => {
    const scope = S.sel.size > 1 ? new Set(S.sel) : null, inScope = (e) => !scope || scope.has(e.id), shapes = S.els.filter((e) => !LB.hasPoints(e) && !e.locked && !e.mind && inScope(e)), ids = new Set(shapes.map((e) => e.id));
    const lines = S.els.filter((e) => e.type === 'line' && e.from && e.to && ids.has(e.from.id) && ids.has(e.to.id)), used = new Set(lines.flatMap((l) => [l.from.id, l.to.id])), nodes = shapes.filter((e) => used.has(e.id));
    if (nodes.length < 2) return LB.emit('toast', { text: 'Tidy up works on shapes joined by arrows.' });
    let dx = 0, dy = 0;
    for (const l of lines) { const a = LB.center(S.get(l.from.id)), b = LB.center(S.get(l.to.id)); dx += Math.abs(a[0] - b[0]); dy += Math.abs(a[1] - b[1]); }
    const dir = dx > dy ? 'right' : 'down', was = LB.joinBoxes(nodes.map(LB.bounds)), widest = Math.max(0, ...lines.filter((l) => l.text).map((l) => LB.lineLabelBox(l).w));
    const p = LB.layered(nodes.map((n) => { const b = LB.bounds(n); return { id: n.id, w: b.w, h: b.h }; }), lines.map((l) => ({ a: l.from.id, b: l.to.id })), dir, { rank: dir === 'right' ? Math.max(80, widest + 50) : 74 });
    const box = LB.joinBoxes(nodes.map((n) => { const c = p.at.get(n.id), b = LB.bounds(n); return { x: c[0] - b.w / 2, y: c[1] - b.h / 2, w: b.w, h: b.h }; })), ports = sides(lines.map((l) => ({ a: l.from.id, b: l.to.id })), dir, p, (id) => S.get(id).type === 'diamond');
    S.set(S.els.map((e) => {
      const c = p.at.get(e.id);
      if (c) return { ...e, x: c[0] - e.w / 2 - box.x + was.x, y: c[1] - e.h / 2 - box.y + was.y };
      const k = lines.indexOf(e), l = e;
      if (k < 0) return e;
      const q = ports[k];
      return { ...l, route: 'elbow', points: [l.points[0], l.points[l.points.length - 1]], ctrl: undefined, from: { id: l.from.id, ...q[0] }, to: { id: l.to.id, ...q[1] } };
    }));
    S.commit();
    R.glide(R.fitBox(LB.joinBoxes(S.els.filter((e) => ids.has(e.id)).map(LB.paintBounds)), 110));
  };

  // ---- mind maps ----
  const HUES = ['blue', 'green', 'orange', 'violet', 'teal', 'pink', 'gold', 'red'];
  const kidsIn = (els) => { const m = new Map(); for (const e of els) if (e.mind && e.mind.p) { if (!m.has(e.mind.p)) m.set(e.mind.p, []); m.get(e.mind.p).push(e); } return m; };
  LB.mindTree = (id, els) => { const m = kidsIn(els || S.els), out = [], go = (i) => (m.get(i) || []).forEach((k) => { out.push(k.id); go(k.id); }); go(id); return out; };
  const nodeOf = (text, mind, more) => LB.fitText(LB.make('pill', { ...crisp(), text, mind, h: 40, w: 100, fontSize: 18, fill: 'none', ...more }));
  /** Width follows the words, so branches stay compact. */
  const hug = (el) => { const t = LB.layoutText(el.text || 'New idea', el.font, el.fontSize, 240, el.bold); return { ...el, w: Math.max(el.mind.p ? 70 : 130, Math.ceil(t.w) + 40), h: Math.max(el.mind.p ? 38 : 56, t.h + 14) }; };
  const fresh = new Set(), signs = new WeakMap();
  /** What the shape of each mind map depends on. Moving things by hand does not change it. */
  const signOf = (els) => {
    let m = signs.get(els);
    if (m) return m;
    m = new Map();
    for (const root of els) {
      if (!root.mind || root.mind.p) continue;
      const byId = new Map(els.map((e) => [e.id, e])), all = [root.id].concat(LB.mindTree(root.id, els));
      m.set(root.id, { all, text: all.map((id) => { const e = byId.get(id); return [id, e.text, e.font, e.fontSize, !!e.bold, e.mind.p, e.mind.s].join('~'); }).join('|') });
    }
    signs.set(els, m);
    return m;
  };
  S.hooks.push((els, before) => {
    if (!els.some((e) => e.mind || e.branch)) return els;
    const byId = new Map(els.map((e) => [e.id, e]));
    // Branch lines vanish with either end, and an idea whose parent is gone starts its own map.
    if (els.some((e) => (e.branch && (!e.from || !e.to || !byId.has(e.from.id) || !byId.has(e.to.id))) || (e.mind && e.mind.p && !byId.has(e.mind.p)))) {
      els = els.filter((e) => !e.branch || (e.from && e.to && byId.has(e.from.id) && byId.has(e.to.id))).map((e) => (e.mind && e.mind.p && !byId.has(e.mind.p) ? { ...e, mind: { p: null } } : e));
    }
    const kids = kidsIn(els), swap = new Map(), was = signOf(before);
    for (const [rid, sig] of signOf(els)) {
      const old = was.get(rid), root = byId.get(rid);
      if (fresh.has(rid)) fresh.delete(rid); else if (!old || old.text === sig.text) continue;
      for (const id of sig.all) swap.set(id, hug(byId.get(id)));
      const r0 = swap.get(rid), c = [root.x + root.w / 2, root.y + root.h / 2]; swap.set(rid, { ...r0, x: c[0] - r0.w / 2, y: c[1] - r0.h / 2 });
      for (const side of [1, -1]) {
        const list = (id) => (kids.get(id) || []).filter((k) => id !== rid || (k.mind.s || 1) === side).map((k) => k.id);
        for (const [id, p] of LB.treeSide(rid, list, (id) => swap.get(id), side, c)) swap.set(id, { ...swap.get(id), x: p[0], y: p[1], angle: 0 });
      }
    }
    if (!swap.size) return els;
    return els.map((e) => swap.get(e.id) || e);
  });
  // The connector hook must see mind map moves, so run it last.
  S.hooks.push(S.hooks.shift());
  const branch = (a, b, s, stroke) => LB.make('line', { ...crisp(), text: '', branch: true, route: 'curve', startHead: 'none', endHead: 'none', stroke, strokeWidth: 2, sketch: S.style.sketch, from: { id: a, ax: s > 0 ? 1 : 0, ay: 0.5 }, to: { id: b, ax: s > 0 ? 0 : 1, ay: 0.5 } });
  LB.mindFrom = (rows, c) => {
    const els = [], lines = [], stack = [];
    if (rows.filter((r) => !r.depth).length > 1) rows = [{ text: 'Main idea', depth: 0 }].concat(rows.map((r) => ({ ...r, depth: r.depth + 1 })));
    const tops = rows.filter((r) => r.depth === 1).length; let n = 0;
    for (const r of rows) {
      const d = Math.min(r.depth, stack.length); stack.length = d;
      const p = stack[d - 1], root = !p; let s = 1, col = 'ink';
      if (d === 1) { s = n < Math.ceil(tops / 2) ? 1 : -1; col = HUES[n++ % HUES.length]; } else if (p) { s = p.mind.s; col = p.stroke; }
      const el = nodeOf(r.text, root ? { p: null } : { p: p.id, s }, root ? { type: 'rect', stroke: 'ink', fill: 'gold', fontSize: 24, bold: true, corner: 'round' } : { stroke: col, fill: d === 1 ? col : 'none' });
      if (root) { el.x = c[0] - el.w / 2; el.y = c[1] - el.h / 2; }
      els.push(el); if (p) lines.push(branch(p.id, el.id, s, col)); stack.push(el);
    }
    if (els.length) fresh.add(els[0].id);
    return route(lines.concat(els));
  };
  const addMind = (parentId, afterId) => {
    const p = S.get(parentId), kids = S.els.filter((e) => e.mind && e.mind.p === parentId), root = !p.mind.p;
    let s = p.mind.s || 1, col = p.stroke;
    if (root) { const r = kids.filter((k) => k.mind.s !== -1).length, l = kids.length - r; s = afterId ? S.get(afterId).mind.s : r > l ? -1 : 1; const used = new Set(kids.map((k) => k.stroke)); col = HUES.find((c) => !used.has(c)) || HUES[kids.length % HUES.length]; }
    const el = nodeOf('', { p: parentId, s }, { stroke: col, fill: root ? col : 'none', font: p.font, sketch: p.sketch, x: p.x, y: p.y }), els = S.els.slice(), i = afterId ? els.findIndex((e) => e.id === afterId) + 1 : els.length;
    els.splice(i, 0, el);
    S.set([branch(parentId, el.id, s, col)].concat(els), [el.id]); S.commit(); LB.editor.open(el.id);
  };
  const mindSel = () => { const e = S.sel.size === 1 && S.selected()[0]; return e && e.mind && !e.locked ? e : null; };
  const child = LB.childrenOf;
  LB.childrenOf = (set) => { child(set); for (const id of [...set]) { const e = S.get(id); if (e && e.mind) for (const k of LB.mindTree(id)) set.add(k); } };
  LB.keyFirst.push((e) => {
    const m = mindSel();
    if (!m || e.metaKey || e.ctrlKey || e.altKey || R.presenting) return false;
    if (e.key === 'Tab' && !e.shiftKey) { addMind(m.id); return true; }
    if (e.key === 'Enter' && !e.shiftKey) { if (m.mind.p) addMind(m.mind.p, m.id); else addMind(m.id); return true; }
    if (e.key === 'F2') { LB.editor.open(m.id); return true; }
    return false;
  });
  LB.editor.keyHooks.push((e, el) => {
    if (!el.mind) return false;
    if (e.key === 'Enter' && !e.shiftKey) { LB.editor.close(); return true; }
    if (e.key === 'Tab') { LB.editor.close(); addMind(el.id); return true; }
    return false;
  });
  LB.cleanMind = (m) => (m && typeof m === 'object' ? { p: S.okId(m.p), ...(m.p ? { s: m.s === -1 ? -1 : 1 } : {}) } : null);
  LB.newMind = () => {
    const c = R.toWorld(R.w / 2, R.h / 2), els = LB.mindFrom([{ text: 'Main idea', depth: 0 }], c);
    S.set(S.els.concat(els), [els[0].id]); S.commit(); S.setTool('select'); LB.editor.open(els[0].id);
  };

  // ---- the text dialog ----
  const EXAMPLE = 'Open app -> Signed in?\nSigned in? -> Show home: yes\nSigned in? -> Ask password: no\nAsk password -> Correct?\nCorrect? -> Show home: yes\nCorrect? -> Ask password: no';
  LB.fromText = (src, dir) => {
    const g = LB.parseDiagram(src);
    if (!g.edges.length && src.split('\n').filter((l) => l.trim()).length > 1 && !g.mermaid) return { els: LB.mindFrom(LB.parseOutline(src), [0, 0]), mind: true };
    if (!g.nodes.length) return { els: [] };
    return { els: LB.drawDiagram(g, dir || g.dir || 'down'), g, dir: dir || g.dir || 'down' };
  };
  LB.textDialog = (start) => {
    LB.editor.close();
    let dir = null, now = { els: [] }, t = 0;
    const box = h('textarea', { class: 'code-input', spellcheck: 'false', 'aria-label': 'Diagram text', value: start || EXAMPLE }), pic = h('div', { class: 'preview' }), dirs = h('div'), note = h('p', { class: 'note' });
    const draw = () => {
      now = LB.fromText(box.value, dir);
      dirs.replaceChildren(now.mind ? h('p', { class: 'note' }, 'No arrows found, so this becomes a mind map.') : LB.ui.segments('Direction', [['down', 'Top to bottom'], ['right', 'Left to right']], now.dir, (v) => { dir = v; draw(); }));
      note.textContent = now.g && now.g.skipped ? now.g.skipped + ' Mermaid line' + (now.g.skipped > 1 ? 's were' : ' was') + ' skipped (groups and styling are not supported).' : '';
      if (!now.els.length) return pic.replaceChildren(h('p', { class: 'note' }, 'Type something like: Login -> Home'));
      const b = F.box(now.els); pic.replaceChildren(F.toCanvas(now.els, { theme: S.theme, scale: Math.min(2, 1000 / Math.max(b.w, b.h)) }));
    };
    box.addEventListener('input', () => { clearTimeout(t); t = setTimeout(draw, 120); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); insert(); } if (e.key === 'Tab') { e.preventDefault(); box.setRangeText('  ', box.selectionStart, box.selectionEnd, 'end'); } });
    const d = LB.ui.dialog('Text to diagram', h('div', { class: 'two' }, h('div', { class: 'fields' }, box, dirs, note, h('button', { class: 'btn main', onclick: () => insert() }, 'Add to board'),
      h('details', {}, h('summary', {}, 'How to write it'), h('dl', { class: 'syntax' }, [['A -> B', 'arrow'], ['A -> B: yes', 'arrow with a label'], ['A -> B -> C', 'a chain'], ['A --> B', 'dashed arrow'], ['A <-> B', 'both ways'], ['A -- B', 'plain line'], ['Is it ok?', 'a question becomes a diamond'], ['(Start)', 'rounded'], ['[(Orders)]', 'database'], ['{Choice}', 'diamond'], ['indented lines', 'a mind map']].map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))), h('p', { class: 'note' }, 'Simple Mermaid flowcharts work too. Paste them in.'))), pic), 'wide');
    function insert() {
      clearTimeout(t); draw();
      if (!now.els.length) return;
      d.close();
      const made = F.insert(now.els, R.toWorld(R.w / 2, R.h / 2)), b = LB.joinBoxes(made.map((e) => LB.paintBounds(S.get(e.id))));
      if (!LB.boxInside(b, R.visible())) R.glide(R.fitBox(b, 110));
    }
    draw(); box.focus(); box.select();
  };
  F.importers.push(async (file, text) => {
    if (!/\.(mmd|mermaid)$/i.test(file.name) && !/^\s*(graph|flowchart)\s/i.test(text)) return false;
    LB.textDialog(text); return true;
  });
  F.moreTypes = (F.moreTypes || '') + ',.mmd,.mermaid';
  // ---- Mermaid export ----
  LB.toMermaid = (els) => {
    const list = Array.isArray(els) ? els : [];
    const nodes = list.filter((e) => !LB.hasPoints(e) && !['frame', 'comment', 'image'].includes(e.type));
    if (!nodes.length) return '';
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges = list.filter((e) => e.type === 'line' && e.from && e.to && byId.has(e.from.id) && byId.has(e.to.id));
    let dx = 0, dy = 0;
    for (const e of edges) {
      const a = LB.center(byId.get(e.from.id)), b = LB.center(byId.get(e.to.id));
      dx += Math.abs(b[0] - a[0]); dy += Math.abs(b[1] - a[1]);
    }
    const dir = dx > dy ? 'LR' : 'TD';
    const sorted = nodes.slice().sort((a, b) => (dir === 'LR' ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x));
    const ids = new Map(sorted.map((n, i) => [n.id, 'N' + (i + 1)]));
    const seen = new Set();
    const clean = (s, fb) => String(s || '').replace(/"/g, "'").replace(/\r?\n/g, '<br/>').trim() || fb;
    const wrap = (e, label) => {
      const q = `"${label}"`;
      if (e.type === 'diamond') return `{${q}}`;
      if (e.type === 'ellipse') return `((${q}))`;
      if (e.type === 'pill') return `([${q}])`;
      if (e.type === 'database') return `[(${q})]`;
      if (e.type === 'process') return `[[${q}]]`;
      if (e.type === 'hexagon') return `{{${q}}}`;
      return `[${q}]`;
    };
    const words = (e) => (e.type === 'table' ? (e.cells || []).map((row) => row.filter(Boolean).join(', ')).filter(Boolean).join('\n') : e.text);
    const def = (e) => {
      const id = ids.get(e.id);
      if (seen.has(id)) return id;
      seen.add(id);
      return id + wrap(e, clean(words(e), id));
    };
    const lines = ['flowchart ' + dir];
    for (const e of edges) {
      let a = byId.get(e.from.id), b = byId.get(e.to.id);
      const atStart = e.startHead !== 'none', atEnd = e.endHead !== 'none', dashed = e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted';
      if (atStart && !atEnd) [a, b] = [b, a]; // Mermaid arrows always point to the second shape
      const arrow = atStart && atEnd ? (dashed ? '<-.->' : '<-->') : !atStart && !atEnd ? (dashed ? '-.-' : '---') : dashed ? '-.->' : '-->';
      const tag = e.text ? String(e.text).replace(/"/g, "'").replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim() : '';
      lines.push(`  ${def(a)} ${tag ? `${arrow}|"${tag}"|` : arrow} ${def(b)}`);
    }
    for (const n of sorted) if (!seen.has(ids.get(n.id))) lines.push('  ' + def(n));
    return lines.join('\n');
  };
  LB.copyMermaid = async (els) => {
    const text = LB.toMermaid(els || S.els);
    if (!text) return LB.emit('toast', { text: 'No diagram shapes to export as Mermaid.', bad: true });
    try {
      await navigator.clipboard.writeText(text);
      LB.emit('toast', { text: 'Mermaid copied' });
    } catch (e) { LB.emit('toast', { text: 'The browser blocked copying Mermaid.', bad: true }); }
  };
  LB.exportButtons.push((els) => (LB.toMermaid(els()) ? h('button', { class: 'btn', onclick: () => LB.copyMermaid(els()) }, 'Copy Mermaid') : ''));

  L.push(['text-diagram', 'Text to diagram', () => LB.textDialog(), { keys: ['x'], icon: 'textflow', group: 'Diagram' }],
    ['tidy', 'Tidy up the flowchart', LB.tidy, { keys: ['shift+a'], icon: 'tidy', group: 'Diagram', when: () => S.els.some((e) => e.type === 'line' && e.from && e.to) }],
    ['mind-map', 'New mind map', LB.newMind, { keys: ['shift+m'], icon: 'mind', group: 'Diagram' }],
    ['mind-child', 'Add idea below this one', () => addMind(mindSel().id), { show: 'tab', group: 'Diagram', when: () => !!mindSel() }],
    ['mind-sibling', 'Add idea beside this one', () => { const m = mindSel(); addMind(m.mind.p || m.id, m.mind.p ? m.id : null); }, { show: 'enter', group: 'Diagram', when: () => !!mindSel() }],
    ['export-mermaid', 'Copy as Mermaid', () => LB.copyMermaid(S.els), { icon: 'textflow', group: 'File', when: () => !!LB.toMermaid(S.els) }]);
})();
