/* Loftboard relay: passes sealed messages between the people in a room.
   It cannot read them, keeps no board, writes nothing to storage and logs nothing.

   Room name = SHA-256 of the writing pass, so the relay can check a pass without ever storing one.
   Frame from a browser: kind (1 byte: 1 board, 2 presence), to (2 bytes, 0 = everybody), sealed data.
   Frame to a browser:   the same, with "from" in place of "to". */
import { DurableObject } from 'cloudflare:workers';

const number = (v, d) => (Number(v) > 0 ? Number(v) : d);
/** The limits. Each can be changed with a variable of the same name in wrangler.jsonc. */
const limits = (env) => ({
  people: number(env.MAX_PEOPLE, 12), // in one room
  message: number(env.MAX_MESSAGE, 128 * 1024), // bytes in one frame
  presence: number(env.MAX_PRESENCE, 4 * 1024), // bytes in one frame from somebody who may only look
  rate: number(env.MESSAGES_PER_SECOND, 40), burst: number(env.MESSAGES_BURST, 300),
  bytes: number(env.BYTES_PER_SECOND, 1.5e6), bytesBurst: number(env.BYTES_BURST, 8e6),
  joins: number(env.JOINS_PER_MINUTE, 40), // from one address
});

const hash = async (text) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* Joins per address, kept in memory only. Each Cloudflare machine counts for itself, so this slows a flood down
   but is not exact. The free plan's daily limit is the final stop: it costs nothing, the relay just rests until midnight UTC. */
const joins = new Map();
function tooMany(ip, most) {
  const now = Date.now(); if (joins.size > 5000) joins.clear();
  const j = joins.get(ip); if (!j || now - j.at > 60000) { joins.set(ip, { at: now, n: 1 }); return false; }
  return ++j.n > most;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean).includes(origin);
    if (url.pathname === '/health') return Response.json({ app: 'loftboard-relay', v: 1 }, { headers: { 'Cache-Control': 'no-store', Vary: 'Origin', ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}) } });
    const m = /^\/v1\/room\/([\w-]{43})$/.exec(url.pathname);
    if (!m) return new Response('Not found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!allowed) return new Response('This site may not use this relay', { status: 403 });
    if (tooMany(request.headers.get('CF-Connecting-IP') || '', limits(env).joins)) return new Response('Too many tries', { status: 429 });
    const said = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim());
    if (!said.includes('loftboard.v1')) return new Response('Unknown version', { status: 400 });
    const pass = said.find((s) => s.startsWith('pass.'));
    if (pass && (await hash(pass.slice(5))) !== m[1]) return new Response('Wrong pass', { status: 403 });
    const inner = new Request('https://room/', { headers: { Upgrade: 'websocket', 'X-Write': pass ? '1' : '0' } });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(inner);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.max = limits(env); this.pace = new Map(); // refilled buckets; forgetting them while asleep does no harm
    // Answered by Cloudflare itself, so a quiet room can sleep.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  others(ws) { return this.ctx.getWebSockets().filter((s) => s !== ws).map((s) => [s, s.deserializeAttachment()]).filter(([, a]) => a && !a.gone); }

  async fetch(request) {
    const pair = new WebSocketPair(), [client, server] = Object.values(pair), here = this.others(null);
    const reply = () => new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'loftboard.v1' } });
    if (here.length >= this.max.people) { server.accept(); server.close(4003, 'full'); return reply(); }
    const n = here.reduce((most, [, a]) => Math.max(most, a.n), 0) + 1, w = request.headers.get('X-Write') === '1';
    if (n > 65000) { server.accept(); server.close(4000, 'try again'); return reply(); }
    this.ctx.acceptWebSocket(server); server.serializeAttachment({ n, w });
    server.send(JSON.stringify({ k: 'welcome', you: n, people: here.map(([, a]) => [a.n, a.w]) }));
    for (const [s] of here) this.pass(s, JSON.stringify({ k: 'join', p: n, w }));
    return reply();
  }

  pass(s, data) { try { s.send(data); } catch (e) { /* this one is already gone */ } }

  /** False when somebody sends faster than allowed. */
  within(n, size) {
    const m = this.max, now = Date.now(), b = this.pace.get(n) || { c: m.burst, b: m.bytesBurst, at: now }, dt = (now - b.at) / 1000;
    b.c = Math.min(m.burst, b.c + dt * m.rate) - 1; b.b = Math.min(m.bytesBurst, b.b + dt * m.bytes) - size; b.at = now; this.pace.set(n, b);
    return b.c >= 0 && b.b >= 0;
  }

  webSocketMessage(ws, data) {
    const me = ws.deserializeAttachment(); if (!me || me.gone) return;
    if (typeof data === 'string') return this.end(ws, 4002, 'not understood');
    if (data.byteLength > this.max.message || (!me.w && data.byteLength > this.max.presence)) return this.end(ws, 4009, 'too big');
    if (!this.within(me.n, data.byteLength)) return this.end(ws, 4008, 'too fast');
    const f = new Uint8Array(data); if (f.length < 40 || (f[0] !== 1 && f[0] !== 2)) return this.end(ws, 4002, 'not understood');
    if (f[0] === 1 && !me.w) return; // somebody who may only look cannot change the board
    const to = (f[1] << 8) | f[2]; f[1] = me.n >> 8; f[2] = me.n & 255;
    for (const [s, a] of this.others(ws)) if (!to || a.n === to) this.pass(s, f);
  }

  end(ws, code, why) { this.leave(ws); try { ws.close(code, why); } catch (e) { /* already closed */ } }
  leave(ws) {
    const me = ws.deserializeAttachment(); if (!me || me.gone) return;
    ws.serializeAttachment({ ...me, gone: true }); this.pace.delete(me.n);
    for (const [s] of this.others(ws)) this.pass(s, JSON.stringify({ k: 'left', p: me.n }));
  }
  webSocketClose(ws, code) { this.end(ws, code >= 1000 && code < 5000 && ![1005, 1006, 1015].includes(code) ? code : 1000, ''); }
  webSocketError(ws) { this.end(ws, 1011, ''); }
}
