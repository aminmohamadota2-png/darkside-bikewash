'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { db } = require('./db');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const SESSION_DAYS = 7;

if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) {
  console.warn('⚠️  ADMIN_PASSWORD tidak ditetapkan (min 8 aksara). Halaman admin dimatikan.');
}

// ───────────────────────── Masa ─────────────────────────
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const HOURS = {};
for (const [d, h] of Object.entries(config.hours)) HOURS[d] = h ? [toMin(h[0]), toMin(h[1])] : null;
const SERVICES = new Map(config.services.map((s) => [s.id, s]));
const STATUSES = ['pending', 'confirmed', 'completed', 'no_show', 'cancelled'];

const nowLocalAbs = () => Math.floor(Date.now() / 60000) + config.timezoneOffsetMinutes;
const todayDay = () => Math.floor(nowLocalAbs() / 1440);
const dayToDate = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const weekday = (n) => new Date(n * 86400000).getUTCDay();
const fmt = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function dateToDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return dayToDate(t / 86400000) === s ? t / 86400000 : null;
}
function parseTime(s) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(s || ''));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}

// ───────────────────────── Jadual ─────────────────────────
const qBlocked = db.prepare('SELECT 1 FROM blocked_dates WHERE date = ?');
const qOverlap = db.prepare(`SELECT start_abs, end_abs FROM bookings
  WHERE status IN ('pending','confirmed') AND start_abs < ? AND end_abs > ? AND id != ?`);

function openHours(day) {
  const h = HOURS[weekday(day)];
  if (!h || qBlocked.get(dayToDate(day))) return null;
  return h;
}

function spanFor(service, day, startMin) {
  if (service.days) {
    const last = day + service.days - 1;
    const close = (HOURS[weekday(last)] || HOURS[weekday(day)])[1];
    return [day * 1440 + startMin, last * 1440 + close];
  }
  return [day * 1440 + startMin, day * 1440 + startMin + service.duration];
}

// Adakah masih ada bay kosong sepanjang [s, e)?
function fits(s, e, excludeId = 0) {
  const rows = qOverlap.all(e, s, excludeId);
  if (rows.length < config.bays) return true;
  const ev = [];
  for (const r of rows) { ev.push([Math.max(r.start_abs, s), 1]); ev.push([Math.min(r.end_abs, e), -1]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let c = 0;
  for (const [, d] of ev) { c += d; if (c >= config.bays) return false; }
  return true;
}

function slotsFor(service, dateStr, { admin = false } = {}) {
  const day = dateToDay(dateStr);
  if (day == null) return [];
  const today = todayDay();
  if (day < today || day > today + (admin ? 365 : config.maxDaysAhead)) return [];
  const h = openHours(day);
  if (!h) return [];
  const starts = [];
  if (service.days) starts.push(h[0]);
  else for (let t = h[0]; t + service.duration <= h[1]; t += config.slotIntervalMinutes) starts.push(t);
  const earliest = admin ? -Infinity : nowLocalAbs() + config.minLeadMinutes;
  const out = [];
  for (const st of starts) {
    const [s, e] = spanFor(service, day, st);
    if (s >= earliest && fits(s, e)) out.push(fmt(st));
  }
  return out;
}

// ───────────────────────── Tempahan ─────────────────────────
function normalisePhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;
  else if (d.startsWith('1')) d = '60' + d;
  return /^60\d{8,11}$/.test(d) ? d : null;
}
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const newRef = () => 'DS-' + crypto.randomBytes(4).toString('base64url').replace(/[-_]/g, 'X').slice(0, 6).toUpperCase();

const qInsert = db.prepare(`INSERT INTO bookings
  (ref, service_id, service_name, price_label, date, start_min, start_abs, end_abs, name, phone, bike, notes, status, source)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

function createBooking(input, { admin = false } = {}) {
  const service = SERVICES.get(input.service);
  if (!service) throw new HttpError(400, 'Please choose a package.');
  const name = clean(input.name, 80);
  if (name.length < 2) throw new HttpError(400, 'Please enter your name.');
  const phone = normalisePhone(input.phone);
  if (!phone) throw new HttpError(400, 'Please enter a valid Malaysian phone number.');
  const bike = clean(input.bike, 80);
  const notes = clean(input.notes, 500);
  const day = dateToDay(input.date);
  const startMin = parseTime(input.time);
  if (day == null || startMin == null) throw new HttpError(400, 'Please choose a date and time.');

  db.exec('BEGIN IMMEDIATE');
  try {
    if (!slotsFor(service, input.date, { admin }).includes(fmt(startMin))) {
      throw new HttpError(409, 'Sorry, that slot was just taken. Please choose another time.');
    }
    const [s, e] = spanFor(service, day, startMin);
    const ref = newRef();
    qInsert.run(ref, service.id, service.name, service.price, input.date, startMin, s, e,
      name, phone, bike, notes, admin ? 'confirmed' : 'pending', admin ? 'admin' : 'online');
    db.exec('COMMIT');
    return { ref, service: service.name, price: service.price, date: input.date, time: fmt(startMin), name, phone, bike };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function bookingView(r) {
  return {
    id: r.id, ref: r.ref, service: r.service_name, serviceId: r.service_id, price: r.price_label,
    date: r.date, time: fmt(r.start_min),
    endDate: dayToDate(Math.floor(r.end_abs / 1440)), endTime: fmt(r.end_abs % 1440),
    name: r.name, phone: r.phone, bike: r.bike, notes: r.notes, adminNote: r.admin_note,
    status: r.status, source: r.source, createdAt: r.created_at,
  };
}

// ───────────────────────── Sesi admin ─────────────────────────
const sessions = new Map(); // token -> expiry
const loginFails = new Map(); // ip -> { n, until }
const bookingHits = new Map(); // ip -> [timestamps]

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isAdmin(req) {
  const t = parseCookies(req).ms_admin;
  const exp = t && sessions.get(t);
  if (!exp || exp < Date.now()) { if (t) sessions.delete(t); return false; }
  return true;
}
function passwordOk(p) {
  if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) return false;
  const a = crypto.createHash('sha256').update(String(p || '')).digest();
  const b = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}
const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-real-ip'] || '').trim()) || req.socket.remoteAddress || '?';
const isHttps = (req) => TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https';

// ───────────────────────── HTTP ─────────────────────────
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  const data = isJson ? JSON.stringify(body) : body;
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      return reject(new HttpError(415, 'Expected JSON.'));
    }
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 16 * 1024) { reject(new HttpError(413, 'Request too large.')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new HttpError(400, 'Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}

const PUBLIC_DIR = path.join(__dirname, 'public');
const STATIC = {
  '/': 'index.html', '/index.html': 'index.html',
  '/admin': 'admin.html', '/admin.html': 'admin.html',
  '/style.css': 'style.css', '/app.js': 'app.js', '/admin.js': 'admin.js', '/favicon.png': 'favicon.png', '/logo.png': 'logo.png',
};
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serveStatic(res, file) {
  const full = path.join(PUBLIC_DIR, file);
  fs.readFile(full, (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, buf, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache' });
  });
}

function publicConfig() {
  const today = todayDay();
  const blocked = db.prepare('SELECT date FROM blocked_dates WHERE date >= ?').all(dayToDate(today)).map((r) => r.date);
  return {
    businessName: config.businessName, whatsapp: config.whatsapp, address: config.address,
    today: dayToDate(today), maxDaysAhead: config.maxDaysAhead,
    closedWeekdays: Object.entries(HOURS).filter(([, h]) => !h).map(([d]) => +d),
    blockedDates: blocked,
    services: config.services.map(({ id, name, price, durationLabel, desc }) => ({ id, name, price, durationLabel, desc })),
  };
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const m = req.method;

  if ((m === 'GET' || m === 'HEAD') && STATIC[p]) return serveStatic(res, STATIC[p]);
  if (m === 'GET' && p === '/health') return send(res, 200, { ok: true });

  // ── API awam ──
  if (m === 'GET' && p === '/api/config') return send(res, 200, publicConfig());

  if (m === 'GET' && p === '/api/slots') {
    const service = SERVICES.get(url.searchParams.get('service'));
    if (!service) throw new HttpError(400, 'Unknown package.');
    return send(res, 200, { slots: slotsFor(service, url.searchParams.get('date')) });
  }

  if (m === 'POST' && p === '/api/bookings') {
    const body = await readJson(req);
    if (body.company) throw new HttpError(400, 'Invalid request.'); // honeypot untuk bot
    const ip = clientIp(req);
    const now = Date.now();
    const hits = (bookingHits.get(ip) || []).filter((t) => now - t < 10 * 60000);
    if (hits.length >= 5) throw new HttpError(429, 'Too many bookings. Please WhatsApp us instead.');
    const result = createBooking(body);
    hits.push(now); bookingHits.set(ip, hits);
    return send(res, 201, result);
  }

  // ── Admin ──
  if (p === '/api/admin/login' && m === 'POST') {
    const ip = clientIp(req);
    const f = loginFails.get(ip);
    if (f && f.n >= 8 && f.until > Date.now()) throw new HttpError(429, 'Terlalu banyak cubaan. Cuba lagi dalam 15 minit.');
    const body = await readJson(req);
    if (!passwordOk(body.password)) {
      const cur = f && f.until > Date.now() ? f : { n: 0 };
      loginFails.set(ip, { n: cur.n + 1, until: Date.now() + 15 * 60000 });
      throw new HttpError(401, ADMIN_PASSWORD ? 'Kata laluan salah.' : 'Admin belum diaktifkan (ADMIN_PASSWORD).');
    }
    loginFails.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + SESSION_DAYS * 86400000);
    const cookie = `ms_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}${isHttps(req) ? '; Secure' : ''}`;
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  }

  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) throw new HttpError(401, 'Sila log masuk.');
    if (m !== 'GET' && !String(req.headers['content-type'] || '').startsWith('application/json')) {
      throw new HttpError(415, 'Expected JSON.');
    }

    if (p === '/api/admin/logout' && m === 'POST') {
      sessions.delete(parseCookies(req).ms_admin);
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'ms_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }

    if (p === '/api/admin/me' && m === 'GET') {
      return send(res, 200, { ok: true, ...publicConfig(), services: config.services });
    }

    if (p === '/api/admin/bookings' && m === 'GET') {
      const from = dateToDay(url.searchParams.get('from')) ?? todayDay();
      const to = dateToDay(url.searchParams.get('to')) ?? from;
      const rows = db.prepare(`SELECT * FROM bookings WHERE start_abs < ? AND end_abs > ? ORDER BY start_abs`)
        .all((to + 1) * 1440, from * 1440);
      return send(res, 200, { bookings: rows.map(bookingView) });
    }

    if (p === '/api/admin/pending' && m === 'GET') {
      const rows = db.prepare(`SELECT * FROM bookings WHERE status = 'pending' AND end_abs > ? ORDER BY start_abs`).all(nowLocalAbs());
      return send(res, 200, { bookings: rows.map(bookingView) });
    }

    if (p === '/api/admin/slots' && m === 'GET') {
      const service = SERVICES.get(url.searchParams.get('service'));
      if (!service) throw new HttpError(400, 'Pakej tidak sah.');
      return send(res, 200, { slots: slotsFor(service, url.searchParams.get('date'), { admin: true }) });
    }

    if (p === '/api/admin/bookings' && m === 'POST') {
      const body = await readJson(req);
      return send(res, 201, createBooking(body, { admin: true }));
    }

    const bm = /^\/api\/admin\/bookings\/(\d+)$/.exec(p);
    if (bm && m === 'PATCH') {
      const id = Number(bm[1]);
      const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
      if (!row) throw new HttpError(404, 'Tempahan tidak dijumpai.');
      const body = await readJson(req);
      const status = body.status ?? row.status;
      if (!STATUSES.includes(status)) throw new HttpError(400, 'Status tidak sah.');
      const reviving = ['pending', 'confirmed'].includes(status) && !['pending', 'confirmed'].includes(row.status);
      if (reviving && !fits(row.start_abs, row.end_abs, id)) {
        throw new HttpError(409, 'Slot ini sudah diambil tempahan lain.');
      }
      const note = body.adminNote !== undefined ? clean(body.adminNote, 500) : row.admin_note;
      db.prepare(`UPDATE bookings SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?`).run(status, note, id);
      return send(res, 200, bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id)));
    }

    if (p === '/api/admin/blocks' && m === 'GET') {
      return send(res, 200, { blocks: db.prepare('SELECT * FROM blocked_dates WHERE date >= ? ORDER BY date').all(dayToDate(todayDay())) });
    }
    if (p === '/api/admin/blocks' && m === 'POST') {
      const body = await readJson(req);
      if (dateToDay(body.date) == null) throw new HttpError(400, 'Tarikh tidak sah.');
      db.prepare('INSERT OR REPLACE INTO blocked_dates (date, reason) VALUES (?, ?)').run(body.date, clean(body.reason, 120));
      return send(res, 201, { ok: true });
    }
    const blk = /^\/api\/admin\/blocks\/(\d{4}-\d{2}-\d{2})$/.exec(p);
    if (blk && m === 'DELETE') {
      db.prepare('DELETE FROM blocked_dates WHERE date = ?').run(blk[1]);
      return send(res, 200, { ok: true });
    }

    if (p === '/api/admin/customers' && m === 'GET') {
      const rows = db.prepare(`
        SELECT phone,
          (SELECT name FROM bookings b2 WHERE b2.phone = b.phone ORDER BY b2.id DESC LIMIT 1) AS name,
          (SELECT bike FROM bookings b3 WHERE b3.phone = b.phone AND b3.bike != '' ORDER BY b3.id DESC LIMIT 1) AS bike,
          SUM(status = 'completed') AS visits,
          COUNT(*) AS total,
          MAX(CASE WHEN status = 'completed' THEN date END) AS last_visit
        FROM bookings b GROUP BY phone ORDER BY MAX(id) DESC LIMIT 1000`).all();
      return send(res, 200, { customers: rows });
    }
  }

  throw new HttpError(404, 'Not found');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    console.error(err);
    send(res, 500, { error: 'Server error. Please try again or WhatsApp us.' });
  });
});

server.listen(PORT, HOST, () => console.log(`DSRG booking berjalan di http://${HOST}:${PORT}`));

// Buang sesi & had kadar yang lapuk setiap jam.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) if (v < now) sessions.delete(k);
  for (const [k, v] of loginFails) if (v.until < now) loginFails.delete(k);
  for (const [k, v] of bookingHits) if (!v.some((t) => now - t < 10 * 60000)) bookingHits.delete(k);
}, 3600000).unref();
