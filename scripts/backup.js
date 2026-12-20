'use strict';
// Salinan database harian. Simpan 30 salinan terkini.
// Guna: node scripts/backup.js   (cron: lihat README)
const fs = require('node:fs');
const path = require('node:path');
const { db, DATA_DIR } = require('../db');

const KEEP = Number(process.env.BACKUP_KEEP || 30);
const dir = process.env.BACKUP_DIR || path.join(DATA_DIR, 'backups');
fs.mkdirSync(dir, { recursive: true });

const stamp = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1-');
const file = path.join(dir, `dsrg-${stamp}.db`);
db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
console.log('Backup:', file);

const old = fs.readdirSync(dir).filter((f) => /^dsrg-.*\.db$/.test(f)).sort().reverse().slice(KEEP);
for (const f of old) fs.unlinkSync(path.join(dir, f));
if (old.length) console.log('Dipadam', old.length, 'backup lama');
