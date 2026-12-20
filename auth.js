'use strict';
const crypto = require('node:crypto');
const { db } = require('./db');

const SCRYPT = { N: 16384, r: 8, p: 1 };
const DUMMY = hashPassword('dummy-password-for-timing');

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}

function verifyPassword(pw, stored) {
  const [, s, h] = String(stored || DUMMY).split('$');
  const calc = crypto.scryptSync(String(pw || ''), Buffer.from(s, 'base64'), 64, SCRYPT);
  const want = Buffer.from(h, 'base64');
  return Boolean(stored) && want.length === calc.length && crypto.timingSafeEqual(calc, want);
}

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

function createSession(kind, userId, days) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, kind, user_id, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha(token), kind, userId, Date.now() + days * 86400000);
  return token;
}

function getSession(kind, token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token_hash = ? AND kind = ?').get(sha(token), kind);
  return s && s.expires_at > Date.now() ? s : null;
}

const deleteSession = (token) => token && db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
const deleteUserSessions = (kind, userId, exceptToken) =>
  db.prepare('DELETE FROM sessions WHERE kind = ? AND user_id = ? AND token_hash != ?').run(kind, userId, sha(exceptToken || ''));
const purgeExpired = () => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

// Kata laluan sementara yang mudah dibaca (tanpa 0/O/1/l)
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (const b of crypto.randomBytes(10)) s += abc[b % abc.length];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

module.exports = { hashPassword, verifyPassword, createSession, getSession, deleteSession, deleteUserSessions, purgeExpired, tempPassword };
