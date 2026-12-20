'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { db, DATA_DIR } = require('./db');
const auth = require('./auth');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const ADMIN_SESSION_DAYS = 7;
const ADMIN_COOKIE = 'dsrg_admin';
// Alamat halaman admin. Tukar kepada laluan rahsia, cth. ADMIN_PATH=/urus-dsrg-8k2
const ADMIN_PATH = ('/' + String(process.env.ADMIN_PATH || '/admin').replace(/^\/+|\/+$/g, '')).replace(/[^\w/-]/g, '');

// ───────────────────────── Setup kali pertama ─────────────────────────
const SETUP_FILE = path.join(DATA_DIR, 'SETUP-CODE.txt');
let setupCode = null;
function refreshSetup() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;
  if (count > 0) {
    setupCode = null;
    fs.rmSync(SETUP_FILE, { force: true });
    return;
  }
  if (!setupCode) {
    setupCode = (process.env.SETUP_CODE || crypto.randomBytes(4).toString('hex')).trim();
    fs.writeFileSync(SETUP_FILE, setupCode + '\n', { mode: 0o600 });
    console.log('═══════════════════════════════════════════════════');
    console.log(`  KOD SETUP ADMIN: ${setupCode}`);
    console.log(`  Buka ${ADMIN_PATH} dan masukkan kod ini untuk cipta akaun owner.`);
    console.log(`  (Kod juga disimpan di ${SETUP_FILE})`);
    console.log('═══════════════════════════════════════════════════');
  }
}
refreshSetup();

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

// ───────────────────────── Pengesahan input ─────────────────────────
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function normalisePhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;
  else if (d.startsWith('1')) d = '60' + d;
  return /^60\d{8,11}$/.test(d) ? d : null;
}
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const newRef = () => 'DS-' + crypto.randomBytes(4).toString('base64url').replace(/[-_]/g, 'X').slice(0, 6).toUpperCase();

function checkNewPassword(pw, lang = 'en') {
  const s = String(pw || '');
  if (s.length < 8) throw new HttpError(400, lang === 'ms' ? 'Kata laluan mesti sekurang-kurangnya 8 aksara.' : 'Password must be at least 8 characters.');
  if (s.length > 200) throw new HttpError(400, 'Password too long.');
  return s;
}

// ───────────────────────── Tempahan ─────────────────────────
const qInsert = db.prepare(`INSERT INTO bookings
  (ref, service_id, service_name, price_label, date, start_min, start_abs, end_abs, name, phone, bike, notes, status, source)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

function createBooking(input, { admin = false } = {}) {
  const service = SERVICES.get(input.service);
  if (!service) throw new HttpError(400, admin ? 'Pilih servis.' : 'Please choose a service.');
  const name = clean(input.name, 80);
  if (name.length < 2) throw new HttpError(400, admin ? 'Masukkan nama.' : 'Please enter your name.');
  const phone = normalisePhone(input.phone);
  if (!phone) throw new HttpError(400, admin ? 'Nombor telefon tidak sah.' : 'Please enter a valid Malaysian phone number.');
  const bike = clean(input.bike, 80);
  const notes = clean(input.notes, 500);
  const day = dateToDay(input.date);
  const startMin = parseTime(input.time);
  if (day == null || startMin == null) throw new HttpError(400, admin ? 'Pilih tarikh dan masa.' : 'Please choose a date and time.');

  db.exec('BEGIN IMMEDIATE');
  try {
    if (!slotsFor(service, input.date, { admin }).includes(fmt(startMin))) {
      throw new HttpError(409, admin ? 'Slot ini sudah penuh.' : 'Sorry, that slot was just taken. Please choose another time.');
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

// ───────────────────────── Sesi & had kadar ─────────────────────────
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-real-ip'] || '').trim()) || req.socket.remoteAddress || '?';
const isHttps = (req) => TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https';
const cookie = (req, name, value, maxAgeSec) =>
  `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${isHttps(req) ? '; Secure' : ''}`;

function currentAdmin(req) {
  const s = auth.getSession('admin', parseCookies(req)[ADMIN_COOKIE]);
  return s && db.prepare('SELECT id, username, name, role FROM admins WHERE id = ?').get(s.user_id);
}
const buckets = new Map(); // `${name}|${ip}` -> [timestamps]
function rateLimit(name, req, max, windowMs, msg) {
  const key = `${name}|${clientIp(req)}`;
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) throw new HttpError(429, msg);
  hits.push(now);
  buckets.set(key, hits);
}
const clearRate = (name, req) => buckets.delete(`${name}|${clientIp(req)}`);

// ───────────────────────── HTTP ─────────────────────────
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isJson ? JSON.stringify(body) : body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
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
  [ADMIN_PATH]: 'admin.html',
  '/style.css': 'style.css', '/app.js': 'app.js', '/admin.js': 'admin.js',
  '/favicon.png': 'favicon.png', '/logo.png': 'logo.png',
};
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function serveStatic(res, file) {
  fs.readFile(path.join(PUBLIC_DIR, file), (err, buf) => {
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
    services: config.services.map(({ id, name, price, durationLabel, desc, includes, image }) => ({ id, name, price, durationLabel, desc, includes: includes || [], image })),
  };
}

// ───────────────────────── Laluan ─────────────────────────
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const m = req.method;

  if ((m === 'GET' || m === 'HEAD') && STATIC[p]) return serveStatic(res, STATIC[p]);
  if ((m === 'GET' || m === 'HEAD') && /^\/images\/[\w-]+\.(jpe?g|png|webp)$/i.test(p)) return serveStatic(res, p.slice(1));
  if (m === 'GET' && p === '/health') return send(res, 200, { ok: true });
  if (!p.startsWith('/api/')) throw new HttpError(404, 'Not found');

  // Perlindungan CSRF: semua permintaan yang mengubah data mesti JSON.
  if (m !== 'GET' && !String(req.headers['content-type'] || '').startsWith('application/json')) {
    throw new HttpError(415, 'Expected JSON.');
  }
  const body = m === 'GET' ? {} : await readJson(req);

  // ── API awam ──
  if (m === 'GET' && p === '/api/config') return send(res, 200, publicConfig());

  if (m === 'GET' && p === '/api/slots') {
    const service = SERVICES.get(url.searchParams.get('service'));
    if (!service) throw new HttpError(400, 'Unknown service.');
    return send(res, 200, { slots: slotsFor(service, url.searchParams.get('date')) });
  }

  if (m === 'POST' && p === '/api/bookings') {
    if (body.company) throw new HttpError(400, 'Invalid request.'); // honeypot untuk bot
    rateLimit('booking', req, 5, 10 * 60000, 'Too many bookings. Please WhatsApp us instead.');
    return send(res, 201, createBooking(body));
  }

  // ── Admin ──
  if (p.startsWith('/api/admin/')) return handleAdmin(req, res, url, p, m, body);

  throw new HttpError(404, 'Not found');
}

function handleAdmin(req, res, url, p, m, body) {
  if (p === '/api/admin/status' && m === 'GET') return send(res, 200, { setupNeeded: Boolean(setupCode) });

  if (p === '/api/admin/setup' && m === 'POST') {
    rateLimit('setup', req, 10, 15 * 60000, 'Terlalu banyak cubaan. Cuba lagi dalam 15 minit.');
    if (!setupCode) throw new HttpError(400, 'Setup sudah selesai. Sila log masuk.');
    const a = Buffer.from(String(body.code || '').trim().toLowerCase());
    const b = Buffer.from(setupCode.toLowerCase());
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(401, 'Kod setup salah.');
    const username = clean(body.username, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'Username: 3–40 aksara (huruf, nombor, . _ -).');
    const name = clean(body.name, 80) || username;
    const r = db.prepare(`INSERT INTO admins (username, name, password_hash, role) VALUES (?, ?, ?, 'owner')`)
      .run(username, name, auth.hashPassword(checkNewPassword(body.password, 'ms')));
    refreshSetup();
    const token = auth.createSession('admin', Number(r.lastInsertRowid), ADMIN_SESSION_DAYS);
    return send(res, 201, { ok: true }, { 'Set-Cookie': cookie(req, ADMIN_COOKIE, token, ADMIN_SESSION_DAYS * 86400) });
  }

  if (p === '/api/admin/login' && m === 'POST') {
    rateLimit('admin-login', req, 8, 15 * 60000, 'Terlalu banyak cubaan. Cuba lagi dalam 15 minit.');
    const a = db.prepare('SELECT * FROM admins WHERE username = ?').get(clean(body.username, 40));
    if (!auth.verifyPassword(body.password, a?.password_hash)) throw new HttpError(401, 'Username atau kata laluan salah.');
    clearRate('admin-login', req);
    const token = auth.createSession('admin', a.id, ADMIN_SESSION_DAYS);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, ADMIN_COOKIE, token, ADMIN_SESSION_DAYS * 86400) });
  }

  if (p === '/api/admin/logout' && m === 'POST') {
    auth.deleteSession(parseCookies(req)[ADMIN_COOKIE]);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, ADMIN_COOKIE, '', 0) });
  }

  const me = currentAdmin(req);
  if (!me) throw new HttpError(401, 'Sila log masuk.');
  const ownerOnly = () => { if (me.role !== 'owner') throw new HttpError(403, 'Hanya owner boleh buat ini.'); };

  if (p === '/api/admin/me' && m === 'GET') {
    return send(res, 200, { user: me, ...publicConfig(), services: config.services });
  }

  if (p === '/api/admin/password' && m === 'POST') {
    const row = db.prepare('SELECT password_hash FROM admins WHERE id = ?').get(me.id);
    if (!auth.verifyPassword(body.current, row.password_hash)) throw new HttpError(400, 'Kata laluan semasa salah.');
    db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(auth.hashPassword(checkNewPassword(body.password, 'ms')), me.id);
    auth.deleteUserSessions('admin', me.id, parseCookies(req)[ADMIN_COOKIE]);
    return send(res, 200, { ok: true });
  }

  // Staff
  if (p === '/api/admin/staff' && m === 'GET') {
    return send(res, 200, { staff: db.prepare('SELECT id, username, name, role, created_at FROM admins ORDER BY id').all() });
  }
  if (p === '/api/admin/staff' && m === 'POST') {
    ownerOnly();
    const username = clean(body.username, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'Username: 3–40 aksara (huruf, nombor, . _ -).');
    if (db.prepare('SELECT 1 FROM admins WHERE username = ?').get(username)) throw new HttpError(409, 'Username sudah digunakan.');
    const role = body.role === 'owner' ? 'owner' : 'staff';
    const password = auth.tempPassword();
    db.prepare('INSERT INTO admins (username, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(username, clean(body.name, 80) || username, auth.hashPassword(password), role);
    return send(res, 201, { username, password });
  }
  const sm = /^\/api\/admin\/staff\/(\d+)(\/reset)?$/.exec(p);
  if (sm) {
    ownerOnly();
    const id = Number(sm[1]);
    const target = db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
    if (!target) throw new HttpError(404, 'Akaun tidak dijumpai.');
    if (id === me.id) throw new HttpError(400, 'Guna "Tukar kata laluan" untuk akaun sendiri.');
    if (sm[2] && m === 'POST') {
      const password = auth.tempPassword();
      db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(auth.hashPassword(password), id);
      auth.deleteUserSessions('admin', id);
      return send(res, 200, { username: target.username, password });
    }
    if (!sm[2] && m === 'DELETE') {
      db.prepare('DELETE FROM admins WHERE id = ?').run(id);
      auth.deleteUserSessions('admin', id);
      return send(res, 200, { ok: true });
    }
  }

  // Tempahan
  if (p === '/api/admin/bookings' && m === 'GET') {
    const from = dateToDay(url.searchParams.get('from')) ?? todayDay();
    const to = dateToDay(url.searchParams.get('to')) ?? from;
    const rows = db.prepare('SELECT * FROM bookings WHERE start_abs < ? AND end_abs > ? ORDER BY start_abs')
      .all((to + 1) * 1440, from * 1440);
    return send(res, 200, { bookings: rows.map(bookingView) });
  }
  if (p === '/api/admin/pending' && m === 'GET') {
    const rows = db.prepare(`SELECT * FROM bookings WHERE status = 'pending' AND end_abs > ? ORDER BY start_abs`).all(nowLocalAbs());
    return send(res, 200, { bookings: rows.map(bookingView) });
  }
  if (p === '/api/admin/slots' && m === 'GET') {
    const service = SERVICES.get(url.searchParams.get('service'));
    if (!service) throw new HttpError(400, 'Servis tidak sah.');
    return send(res, 200, { slots: slotsFor(service, url.searchParams.get('date'), { admin: true }) });
  }
  if (p === '/api/admin/bookings' && m === 'POST') return send(res, 201, createBooking(body, { admin: true }));

  const bm = /^\/api\/admin\/bookings\/(\d+)$/.exec(p);
  if (bm && m === 'PATCH') {
    const id = Number(bm[1]);
    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!row) throw new HttpError(404, 'Tempahan tidak dijumpai.');
    const status = body.status ?? row.status;
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Status tidak sah.');
    const reviving = ['pending', 'confirmed'].includes(status) && !['pending', 'confirmed'].includes(row.status);
    if (reviving && !fits(row.start_abs, row.end_abs, id)) throw new HttpError(409, 'Slot ini sudah diambil tempahan lain.');
    const note = body.adminNote !== undefined ? clean(body.adminNote, 500) : row.admin_note;
    db.prepare(`UPDATE bookings SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?`).run(status, note, id);
    return send(res, 200, bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id)));
  }

  // Hari tutup
  if (p === '/api/admin/blocks' && m === 'GET') {
    return send(res, 200, { blocks: db.prepare('SELECT * FROM blocked_dates WHERE date >= ? ORDER BY date').all(dayToDate(todayDay())) });
  }
  if (p === '/api/admin/blocks' && m === 'POST') {
    if (dateToDay(body.date) == null) throw new HttpError(400, 'Tarikh tidak sah.');
    db.prepare('INSERT OR REPLACE INTO blocked_dates (date, reason) VALUES (?, ?)').run(body.date, clean(body.reason, 120));
    return send(res, 201, { ok: true });
  }
  const blk = /^\/api\/admin\/blocks\/(\d{4}-\d{2}-\d{2})$/.exec(p);
  if (blk && m === 'DELETE') {
    db.prepare('DELETE FROM blocked_dates WHERE date = ?').run(blk[1]);
    return send(res, 200, { ok: true });
  }

  // Pelanggan (dikumpul ikut nombor telefon)
  if (p === '/api/admin/customers' && m === 'GET') {
    const rows = db.prepare(`
      SELECT phone,
        (SELECT name FROM bookings b2 WHERE b2.phone = b.phone ORDER BY b2.id DESC LIMIT 1) AS name,
        (SELECT bike FROM bookings b3 WHERE b3.phone = b.phone AND b3.bike != '' ORDER BY b3.id DESC LIMIT 1) AS bike,
        SUM(status = 'completed') AS visits,
        COUNT(*) AS total,
        MAX(CASE WHEN status = 'completed' THEN date END) AS last_visit
      FROM bookings b GROUP BY phone ORDER BY MAX(id) DESC LIMIT 2000`).all();
    return send(res, 200, { customers: rows });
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

server.listen(PORT, HOST, () => console.log(`Darkside Bikewash booking berjalan di http://${HOST}:${PORT}  ·  admin: ${ADMIN_PATH}`));

// Buang sesi tamat tempoh & had kadar lapuk setiap jam.
setInterval(() => {
  auth.purgeExpired();
  const now = Date.now();
  for (const [k, v] of buckets) if (!v.some((t) => now - t < 60 * 60000)) buckets.delete(k);
}, 3600000).unref();
