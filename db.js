'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'dsrg.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS bookings (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    ref          TEXT NOT NULL UNIQUE,
    service_id   TEXT NOT NULL,
    service_name TEXT NOT NULL,
    price_label  TEXT NOT NULL,
    date         TEXT NOT NULL,          -- YYYY-MM-DD (waktu Malaysia)
    start_min    INTEGER NOT NULL,       -- minit dari tengah malam
    start_abs    INTEGER NOT NULL,       -- minit sejak 1970 (waktu tempatan)
    end_abs      INTEGER NOT NULL,
    name         TEXT NOT NULL,
    phone        TEXT NOT NULL,
    bike         TEXT NOT NULL DEFAULT '',
    notes        TEXT NOT NULL DEFAULT '',
    admin_note   TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'pending',  -- pending | confirmed | completed | no_show | cancelled
    source       TEXT NOT NULL DEFAULT 'online',   -- online | admin
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_bookings_time  ON bookings(start_abs, end_abs);
  CREATE INDEX IF NOT EXISTS idx_bookings_date  ON bookings(date);
  CREATE INDEX IF NOT EXISTS idx_bookings_phone ON bookings(phone);

  CREATE TABLE IF NOT EXISTS blocked_dates (
    date   TEXT PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT ''
  );

  -- Akaun admin / staff
  CREATE TABLE IF NOT EXISTS admins (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'staff',   -- owner | staff
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );


  -- Sesi log masuk (token disimpan sebagai hash)
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    kind       TEXT NOT NULL,      -- admin
    user_id    INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
`);

module.exports = { db, DATA_DIR };
