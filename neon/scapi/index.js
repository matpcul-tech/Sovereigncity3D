// Sovereign City 3D backend on a Neon Function.
// Holds the database connection on the server (DATABASE_URL is injected by Neon).
// The browser only talks to this public HTTPS/WebSocket URL and never sees a credential.
import pg from 'pg';
import { upgradeWebSocket } from '@neon/functions';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
pool.on('error', (e) => console.error('[sc] pool error', e && e.message));

const ALLOWED_ORIGINS = [
  'https://matpcul-tech.github.io',
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
];
function corsHeaders(req) {
  const origin = req.headers.get('origin') || '';
  const ok = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function json(req, body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...corsHeaders(req) } });
}

// Tables and columns the game may touch. Anything else is rejected.
const TABLES = {
  towns: ['id', 'code', 'name', 'created_at', 'daily_challenge'],
  plots: ['id', 'town_id', 'plot_index', 'founder_name', 'biz_name', 'industry', 'talent', 'created_at'],
  saves: ['id', 'town_code', 'founder_name', 'data', 'updated_at'],
  fame: ['id', 'town_id', 'founder_name', 'biz_name', 'industry', 'day_achieved', 'created_at'],
};
const CONFLICTS = { saves: ['town_code', 'founder_name'], plots: ['town_id', 'plot_index'], towns: ['code'] };
const ident = (s) => '"' + s + '"';

class Bad extends Error {}
function checkTable(t) { if (!TABLES[t]) throw new Bad('unknown table'); return t; }
function checkCol(t, c) { if (!TABLES[t].includes(c)) throw new Bad('unknown column ' + String(c).slice(0, 40)); return c; }
function selectList(t, sel) {
  if (!sel || sel.trim() === '*') return '*';
  return sel.split(',').map((c) => ident(checkCol(t, c.trim()))).join(', ');
}
function whereClause(t, filters, params) {
  if (!filters || !filters.length) return '';
  const parts = filters.map((f) => {
    if (!f || f.op !== 'eq') throw new Bad('unsupported filter');
    params.push(f.value);
    return ident(checkCol(t, f.col)) + ' = $' + params.length;
  });
  return ' WHERE ' + parts.join(' AND ');
}
function cleanRow(t, row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Bad('bad row');
  const out = {};
  for (const k of Object.keys(row)) { checkCol(t, k); out[k] = row[k]; }
  if (!Object.keys(out).length) throw new Bad('empty row');
  return out;
}
function val(t, c, v) { return c === 'data' ? JSON.stringify(v) : v; }
function cast(t, c) { return c === 'data' ? '::jsonb' : ''; }

async function runQuery(q) {
  const t = checkTable(q.table);
  const params = [];
  if (q.action === 'select') {
    let sql = 'SELECT ' + selectList(t, q.select) + ' FROM public.' + ident(t) + whereClause(t, q.filters, params);
    if (q.order) {
      sql += ' ORDER BY ' + ident(checkCol(t, q.order.col)) + (q.order.ascending === false ? ' DESC' : ' ASC');
    }
    if (q.limit != null) {
      const n = Math.max(1, Math.min(500, parseInt(q.limit, 10) || 1));
      sql += ' LIMIT ' + n;
    }
    const r = await pool.query(sql, params);
    return r.rows;
  }
  const ret = ' RETURNING ' + selectList(t, q.select || '*');
  if (q.action === 'insert') {
    const rows = (Array.isArray(q.values) ? q.values : [q.values]).map((r) => cleanRow(t, r));
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const tuples = rows.map((r) => '(' + cols.map((c) => {
      if (!(c in r)) return 'DEFAULT';
      params.push(val(t, c, r[c]));
      return '$' + params.length + cast(t, c);
    }).join(', ') + ')');
    const sql = 'INSERT INTO public.' + ident(t) + ' (' + cols.map(ident).join(', ') + ') VALUES ' + tuples.join(', ') + ret;
    const r = await pool.query(sql, params);
    return r.rows;
  }
  if (q.action === 'upsert') {
    const rows = (Array.isArray(q.values) ? q.values : [q.values]).map((r) => cleanRow(t, r));
    const conflict = String(q.onConflict || '').split(',').map((c) => c.trim()).filter(Boolean);
    const allowed = CONFLICTS[t] || [];
    if (!conflict.length || conflict.length !== allowed.length || !conflict.every((c) => allowed.includes(c))) throw new Bad('unsupported conflict target');
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const tuples = rows.map((r) => '(' + cols.map((c) => {
      if (!(c in r)) return 'DEFAULT';
      params.push(val(t, c, r[c]));
      return '$' + params.length + cast(t, c);
    }).join(', ') + ')');
    const updates = cols.filter((c) => !conflict.includes(c)).map((c) => ident(c) + ' = EXCLUDED.' + ident(c));
    const sql = 'INSERT INTO public.' + ident(t) + ' (' + cols.map(ident).join(', ') + ') VALUES ' + tuples.join(', ') +
      ' ON CONFLICT (' + conflict.map(ident).join(', ') + ') ' + (updates.length ? 'DO UPDATE SET ' + updates.join(', ') : 'DO NOTHING') + ret;
    const r = await pool.query(sql, params);
    return r.rows;
  }
  if (q.action === 'update') {
    const row = cleanRow(t, q.values);
    const sets = Object.keys(row).map((c) => { params.push(val(t, c, row[c])); return ident(c) + ' = $' + params.length + cast(t, c); });
    if (!q.filters || !q.filters.length) throw new Bad('update needs a filter');
    const sql = 'UPDATE public.' + ident(t) + ' SET ' + sets.join(', ') + whereClause(t, q.filters, params) + ret;
    const r = await pool.query(sql, params);
    return r.rows;
  }
  throw new Bad('unsupported action');
}

// ---------------- realtime hub ----------------
const clients = new Set(); // { socket, subs: Map(subId -> {channel, bindings}), presence: Map(subId -> {channel, key, meta}) }
const seenEvents = new Map(); // event id -> time, to drop our own NOTIFY echoes
let listenReady = null;

function send(c, msg) { try { c.socket.send(JSON.stringify(msg)); } catch (e) {} }

function deliverChange(p) {
  const type = p.op;
  for (const c of clients) {
    for (const [subId, sub] of c.subs) {
      for (const b of sub.bindings) {
        if (b.type !== 'postgres_changes') continue;
        if (b.table !== p.t) continue;
        if (b.event && b.event !== '*' && b.event !== type) continue;
        if (b.filter) {
          const m = /^([a-z_]+)=eq\.(.*)$/.exec(b.filter);
          if (!m) continue;
          const row = p.new || p.old || {};
          if (String(row[m[1]]) !== m[2]) continue;
        }
        send(c, { sub: subId, kind: 'postgres_changes', payload: { schema: 'public', table: p.t, eventType: type, new: p.new || {}, old: p.old || {} } });
      }
    }
  }
}
function deliverBus(m) {
  for (const c of clients) {
    for (const [subId, sub] of c.subs) {
      if (sub.channel !== m.channel) continue;
      if (m.kind === 'broadcast') {
        if (m.from === c.id && !sub.broadcastSelf) continue;
        for (const b of sub.bindings) if (b.type === 'broadcast' && (!b.event || b.event === '*' || b.event === m.event)) {
          send(c, { sub: subId, kind: 'broadcast', payload: { type: 'broadcast', event: m.event, payload: m.payload } });
        }
      } else if (m.kind === 'presence') {
        if (m.from === c.id && m.event !== 'sync') continue;
        for (const b of sub.bindings) if (b.type === 'presence' && (!b.event || b.event === '*' || b.event === m.event)) {
          send(c, { sub: subId, kind: 'presence', payload: m.event === 'join' ? { event: 'join', key: m.key, newPresences: [m.meta || {}] } : { event: 'leave', key: m.key, leftPresences: [m.meta || {}] } });
        }
      }
    }
  }
}

async function publish(m) {
  m.id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  seenEvents.set(m.id, Date.now());
  deliverBus(m);
  try { await pool.query('SELECT pg_notify($1, $2)', ['sc_bus', JSON.stringify(m)]); } catch (e) { console.error('[sc] notify', e.message); }
}

async function ensureListener() {
  if (listenReady) return listenReady;
  listenReady = (async () => {
    const conn = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
    const connect = async () => {
      const cl = new pg.Client({ connectionString: conn });
      cl.on('notification', (n) => {
        try {
          const p = JSON.parse(n.payload);
          if (n.channel === 'sc_changes') deliverChange(p);
          else if (n.channel === 'sc_bus') {
            if (seenEvents.has(p.id)) return;
            deliverBus(p);
          }
        } catch (e) {}
      });
      const retry = () => { try { cl.end(); } catch (e) {} setTimeout(() => connect().catch(() => {}), 2000); };
      cl.on('error', retry);
      cl.on('end', () => {});
      await cl.connect();
      await cl.query('LISTEN sc_changes');
      await cl.query('LISTEN sc_bus');
      return cl;
    };
    await connect();
  })().catch((e) => { listenReady = null; console.error('[sc] listen failed', e.message); });
  return listenReady;
}

async function presenceList(channel) {
  const r = await pool.query("SELECT key, meta FROM public.sc_presence WHERE channel = $1 AND seen_at > now() - interval '90 seconds'", [channel]);
  return r.rows;
}
async function presenceLeave(channel, key) {
  const r = await pool.query('DELETE FROM public.sc_presence WHERE channel = $1 AND key = $2 RETURNING meta', [channel, key]);
  if (r.rowCount) await publish({ kind: 'presence', event: 'leave', channel, key, meta: r.rows[0].meta });
}

function handleSocket(socket) {
  const c = { id: Math.random().toString(36).slice(2), socket, subs: new Map(), presence: new Map() };
  clients.add(c);
  socket.addEventListener('message', async (ev) => {
    let m;
    try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    try {
      if (m.op === 'ping') { 
        for (const p of c.presence.values()) await pool.query('UPDATE public.sc_presence SET seen_at = now() WHERE channel = $1 AND key = $2', [p.channel, p.key]);
        send(c, { kind: 'pong' }); return; 
      }
      if (m.op === 'subscribe') {
        const subId = String(m.sub || '').slice(0, 64);
        const channel = String(m.channel || '').slice(0, 120);
        const bindings = Array.isArray(m.bindings) ? m.bindings.slice(0, 10).map((b) => ({
          type: String(b.type || ''), event: b.event ? String(b.event) : '*', table: b.table ? String(b.table) : undefined, filter: b.filter ? String(b.filter).slice(0, 200) : undefined,
        })) : [];
        c.subs.set(subId, { channel, bindings, broadcastSelf: !!m.broadcastSelf });
        await ensureListener();
        send(c, { sub: subId, kind: 'status', status: 'SUBSCRIBED' });
        return;
      }
      if (m.op === 'track') {
        const sub = c.subs.get(String(m.sub));
        if (!sub) return;
        const key = String(m.key || '').slice(0, 80);
        const meta = m.meta && typeof m.meta === 'object' ? m.meta : {};
        const prev = await pool.query('SELECT 1 FROM public.sc_presence WHERE channel = $1 AND key = $2', [sub.channel, key]);
        await pool.query('INSERT INTO public.sc_presence (channel, key, meta, seen_at) VALUES ($1, $2, $3::jsonb, now()) ON CONFLICT (channel, key) DO UPDATE SET meta = EXCLUDED.meta, seen_at = now()', [sub.channel, key, JSON.stringify(meta)]);
        c.presence.set(String(m.sub), { channel: sub.channel, key });
        if (!prev.rowCount) await publish({ kind: 'presence', event: 'join', channel: sub.channel, key, meta, from: c.id });
        // initial roster sync for this subscriber
        for (const b of sub.bindings) if (b.type === 'presence' && (!b.event || b.event === '*' || b.event === 'sync')) send(c, { sub: String(m.sub), kind: 'presence', payload: { event: 'sync' } });
        return;
      }
      if (m.op === 'broadcast') {
        const sub = c.subs.get(String(m.sub));
        if (!sub) return;
        const payload = JSON.stringify(m.payload || {});
        if (payload.length > 4000) return;
        await publish({ kind: 'broadcast', channel: sub.channel, event: String(m.event || '').slice(0, 60), payload: m.payload || {}, from: c.id });
        return;
      }
      if (m.op === 'unsubscribe') {
        const subId = String(m.sub);
        c.subs.delete(subId);
        const p = c.presence.get(subId);
        if (p) { c.presence.delete(subId); await presenceLeave(p.channel, p.key); }
        return;
      }
    } catch (e) { console.error('[sc] ws', e && e.message); }
  });
  const close = async () => {
    if (!clients.has(c)) return;
    clients.delete(c);
    for (const p of c.presence.values()) { try { await presenceLeave(p.channel, p.key); } catch (e) {} }
    c.presence.clear();
  };
  socket.addEventListener('close', close);
  socket.addEventListener('error', close);
}

// sweep stale presence rows (crashed tabs) and announce them as leaves
let sweeper = null;
function startSweeper() {
  if (sweeper) return;
  sweeper = setInterval(async () => {
    if (!clients.size) return;
    try {
      const r = await pool.query("DELETE FROM public.sc_presence WHERE seen_at < now() - interval '90 seconds' RETURNING channel, key, meta");
      for (const row of r.rows) await publish({ kind: 'presence', event: 'leave', channel: row.channel, key: row.key, meta: row.meta });
      for (const [id, t] of seenEvents) if (Date.now() - t > 60000) seenEvents.delete(id);
    } catch (e) {}
  }, 30000);
}

const handler = {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const { socket, response } = upgradeWebSocket(request);
      socket.addEventListener('open', () => {});
      handleSocket(socket);
      ensureListener();
      startSweeper();
      return response;
    }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) });
    if (url.pathname.endsWith('/health')) {
      try { const r = await pool.query('SELECT count(*)::int AS towns FROM public.towns'); return json(request, { ok: true, towns: r.rows[0].towns }); }
      catch (e) { return json(request, { ok: false, error: e.message }, 500); }
    }
    if (request.method === 'POST' && (url.pathname.endsWith('/query') || url.pathname === '/' )) {
      let q;
      try {
        const text = await request.text();
        if (text.length > 200000) return json(request, { data: null, error: { message: 'payload too large' } }, 413);
        q = JSON.parse(text);
      } catch (e) { return json(request, { data: null, error: { message: 'invalid JSON' } }, 400); }
      try {
        const rows = await runQuery(q || {});
        if (q.single || q.maybeSingle) {
          if (rows.length > 1) return json(request, { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } });
          if (rows.length === 0) {
            if (q.single) return json(request, { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } });
            return json(request, { data: null, error: null });
          }
          return json(request, { data: rows[0], error: null });
        }
        return json(request, { data: q.returning === false ? null : rows, error: null });
      } catch (e) {
        const msg = e instanceof Bad ? e.message : (e && e.message) || 'query failed';
        return json(request, { data: null, error: { message: msg, code: e && e.code } }, e instanceof Bad ? 400 : 200);
      }
    }
    return json(request, { ok: true, service: 'sovereign-city3d' });
  },
};
export default handler;
