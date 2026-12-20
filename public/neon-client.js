/* Sovereign City 3D: Neon backend client.
   Drop-in replacement for the small part of supabase-js the game uses
   (from().select/insert/upsert/update, channel presence, broadcast and
   postgres_changes). It talks to the Sovereign City Neon Function, which
   holds the database connection on the server. No database credential,
   connection string or API key is shipped to the browser. */
(function () {
  'use strict';

  function Query(base, table) {
    this.base = base; this.table = table;
    this.q = { table: table, action: 'select' };
    this.filters = [];
    this.wantRows = false;
  }
  Query.prototype.select = function (cols) {
    if (this.q.action === 'select') this.q.select = cols || '*';
    else { this.q.select = cols || '*'; this.wantRows = true; }
    return this;
  };
  Query.prototype.eq = function (col, value) { this.filters.push({ col: col, op: 'eq', value: value }); return this; };
  Query.prototype.order = function (col, opts) { this.q.order = { col: col, ascending: !opts || opts.ascending !== false }; return this; };
  Query.prototype.limit = function (n) { this.q.limit = n; return this; };
  Query.prototype.insert = function (values) { this.q.action = 'insert'; this.q.values = values; return this; };
  Query.prototype.upsert = function (values, opts) { this.q.action = 'upsert'; this.q.values = values; this.q.onConflict = opts && opts.onConflict; return this; };
  Query.prototype.update = function (values) { this.q.action = 'update'; this.q.values = values; return this; };
  Query.prototype.single = function () { this.q.single = true; return this; };
  Query.prototype.maybeSingle = function () { this.q.maybeSingle = true; return this; };
  Query.prototype._run = function () {
    var body = Object.assign({}, this.q, { filters: this.filters });
    if (body.action !== 'select') body.returning = this.wantRows;
    return fetch(this.base + '/query', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return { data: null, error: { message: 'HTTP ' + r.status } }; });
    }).then(function (j) {
      return { data: j.data === undefined ? null : j.data, error: j.error || null };
    }).catch(function (e) {
      return { data: null, error: { message: String(e && e.message || e) } };
    });
  };
  Query.prototype.then = function (res, rej) { return this._run().then(res, rej); };
  Query.prototype.catch = function (rej) { return this._run().catch(rej); };

  // One shared WebSocket per page, multiplexed across channels.
  function Socket(base) {
    this.url = base.replace(/^http/, 'ws') + '/ws';
    this.ws = null; this.channels = {}; this.queue = []; this.tries = 0;
    this.ping = null;
  }
  Socket.prototype.connect = function () {
    var self = this;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    var ws;
    try { ws = new WebSocket(this.url); } catch (e) { return; }
    this.ws = ws;
    ws.onopen = function () {
      self.tries = 0;
      // resubscribe everything (first connect or reconnect)
      Object.keys(self.channels).forEach(function (id) { self.sendRaw(self.channels[id].subscribeMsg()); });
      var q = self.queue; self.queue = [];
      q.forEach(function (m) { self.sendRaw(m); });
      if (self.ping) clearInterval(self.ping);
      self.ping = setInterval(function () { self.sendRaw({ op: 'ping' }); }, 25000);
    };
    ws.onmessage = function (ev) {
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      var ch = m.sub && self.channels[m.sub];
      if (ch) ch.dispatch(m);
    };
    ws.onclose = function () {
      if (self.ping) { clearInterval(self.ping); self.ping = null; }
      if (!Object.keys(self.channels).length) return;
      self.tries++;
      setTimeout(function () { self.connect(); }, Math.min(15000, 1000 * self.tries));
    };
    ws.onerror = function () {};
  };
  Socket.prototype.sendRaw = function (m) {
    if (this.ws && this.ws.readyState === 1) { try { this.ws.send(JSON.stringify(m)); } catch (e) {} }
    else { if (m.op !== 'ping') this.queue.push(m); this.connect(); }
  };

  var seq = 0;
  function Channel(sock, name, opts) {
    this.sock = sock; this.name = name; this.id = 's' + (++seq);
    this.key = opts && opts.config && opts.config.presence && opts.config.presence.key;
    this.bindings = []; this.statusCb = null; this.subscribed = false; this.pendingTrack = null;
  }
  Channel.prototype.on = function (type, filter, cb) {
    filter = filter || {};
    this.bindings.push({ type: type, event: filter.event, table: filter.table, filter: filter.filter, cb: cb });
    return this;
  };
  Channel.prototype.subscribeMsg = function () {
    return { op: 'subscribe', sub: this.id, channel: this.name,
      bindings: this.bindings.map(function (b) { return { type: b.type, event: b.event, table: b.table, filter: b.filter }; }) };
  };
  Channel.prototype.subscribe = function (cb) {
    this.statusCb = cb || null;
    this.sock.channels[this.id] = this;
    this.sock.sendRaw(this.subscribeMsg());
    this.sock.connect();
    return this;
  };
  Channel.prototype.dispatch = function (m) {
    var self = this;
    if (m.kind === 'status') {
      this.subscribed = m.status === 'SUBSCRIBED';
      if (this.pendingTrack) { var t = this.pendingTrack; this.pendingTrack = null; this.track(t); }
      if (this.statusCb) { try { this.statusCb(m.status); } catch (e) {} }
      return;
    }
    this.bindings.forEach(function (b) {
      if (b.type !== m.kind) return;
      var p = m.payload || {};
      if (b.type === 'postgres_changes') {
        if (b.event && b.event !== '*' && b.event !== p.eventType) return;
      } else if (b.event && b.event !== '*' && b.event !== p.event) return;
      try { b.cb(p); } catch (e) { console.warn('[SC] realtime handler', e); }
    });
  };
  Channel.prototype.track = function (meta) {
    if (!this.subscribed) { this.pendingTrack = meta; return Promise.resolve('ok'); }
    this.sock.sendRaw({ op: 'track', sub: this.id, key: this.key, meta: meta || {} });
    return Promise.resolve('ok');
  };
  Channel.prototype.send = function (msg) {
    this.sock.sendRaw({ op: 'broadcast', sub: this.id, event: msg && msg.event, payload: (msg && msg.payload) || {} });
    return Promise.resolve('ok');
  };
  Channel.prototype.unsubscribe = function () {
    delete this.sock.channels[this.id];
    this.sock.sendRaw({ op: 'unsubscribe', sub: this.id });
    return Promise.resolve('ok');
  };

  function createClient(url) {
    var base = String(url || '').replace(/\/+$/, '');
    var sock = new Socket(base);
    var channels = [];
    return {
      from: function (table) { return new Query(base, table); },
      channel: function (name, opts) { var c = new Channel(sock, name, opts); channels.push(c); return c; },
      removeChannel: function (ch) {
        if (!ch) return Promise.resolve('ok');
        channels = channels.filter(function (c) { return c !== ch; });
        return ch.unsubscribe();
      }
    };
  }

  window.supabase = { createClient: createClient };
})();
