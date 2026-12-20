# Darkside Bikewash Booking

Sistem tempahan online **Bike Wash & Detailing** untuk **Darkside Bikewash** (Sentul, Kuala Lumpur): pelanggan pilih servis, tarikh dan masa. Pemilik urus semua tempahan di halaman admin.

- **Tanpa pakej luar.** Hanya perlu Node.js 22.13 atau lebih baru. Database SQLite ada dalam Node.
- **Tiada double-booking.** Slot ditutup ikut tempoh servis (contohnya Full Detailing tutup 2 jam).
- **WhatsApp kekal.** Selepas tempah, pelanggan boleh terus hantar butiran ke WhatsApp kedai.
- **Pelanggan tak perlu akaun.** Terus pilih servis, masa, dan isi nama serta telefon.
- **Log masuk admin** (`/admin`): akaun owner dicipta terus di browser kali pertama. Owner boleh tambah akaun staff.
- **Halaman admin**: jadual, sahkan atau batal tempahan, tambah tempahan manual, tutup hari cuti, senarai pelanggan dan setem loyalti.
- **Backup database harian** secara automatik.

---

## 1. Simpan dalam GitHub (supaya tak hilang)

Di komputer kau, selepas unzip projek ni:

Projek ni dah ada commit pertama, jadi tak perlu `git init`. Cipta repo **private** kosong di https://github.com/new (contohnya `dsrg-booking`), kemudian:

```bash
cd dsrg-booking
git remote add origin https://github.com/USERNAME-KAU/dsrg-booking.git
git branch -M main
git push -u origin main
```

> Fail `.env` (kata laluan) dan folder `data/` (database) **tidak** dihantar ke GitHub. Ini disengajakan. Database di-backup secara berasingan (lihat langkah 6).

---

## 2. Sediakan server (sekali sahaja)

Log masuk ke server (contohnya `ssh root@109.199.101.216`), kemudian:

```bash
# Node.js 22 + Nginx + git
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs nginx git
node --version            # mesti v22.13 atau lebih tinggi

# Pengguna khas untuk aplikasi (lebih selamat daripada root)
useradd --system --home /opt/dsrg-booking --shell /usr/sbin/nologin dsrg
```

## 3. Ambil kod dari GitHub

```bash
git clone https://github.com/USERNAME-KAU/dsrg-booking.git /opt/dsrg-booking
cd /opt/dsrg-booking
cp .env.example .env
chown -R dsrg:dsrg /opt/dsrg-booking
chmod 600 .env
```

## 4. Jalankan sebagai servis (auto-start bila server reboot)

```bash
cp deploy/dsrg-booking.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now dsrg-booking
systemctl status dsrg-booking      # mesti "active (running)"
curl http://127.0.0.1:3000/health       # {"ok":true}
```

### Sembunyikan halaman admin (disyorkan)

Pelanggan tak nampak sebarang link ke admin. Untuk lebih selamat, tukar alamat admin kepada laluan rahsia yang hanya kau tahu. Dalam `.env`:

```
ADMIN_PATH=/urus-dsrg-8k2
```

Kemudian `systemctl restart dsrg-booking`. Sekarang admin di `https://DOMAIN-KAU/urus-dsrg-8k2`, dan `/admin` memaparkan "Not found". Simpan link tu dalam bookmark. Dalam langkah di bawah, tukar `/admin` kepada laluan rahsia kau.

### Cipta akaun admin (sekali sahaja)

Kali pertama aplikasi berjalan, ia jana **kod setup**. Lihat kod tu:

```bash
cat /opt/dsrg-booking/data/SETUP-CODE.txt
```

Buka `https://DOMAIN-KAU/admin` (selepas langkah 5), masukkan kod tu, kemudian pilih username dan kata laluan owner. Selesai. Kod setup akan dipadam secara automatik.

**Tambah staff:** pergi ke tab **Akaun**, kemudian **Tambah staff**. Sistem akan beri kata laluan sementara. Hantar kepada staff dan minta dia tukar selepas log masuk.

**Owner lupa kata laluan sendiri:** di server, jalankan:
```bash
cd /opt/dsrg-booking && sudo -u dsrg node -e "const a=require('./auth');const {db}=require('./db');const p=a.tempPassword();db.prepare('UPDATE admins SET password_hash=? WHERE username=?').run(a.hashPassword(p),'USERNAME-KAU');console.log('Kata laluan baru:',p)"
```

## 5. Sambungkan domain + HTTPS

Pilih satu cara dalam `deploy/nginx-booking.conf`:

- **A. Subdomain** `booking.DOMAIN-KAU.com`. Paling mudah. Tambah DNS record **A**: `booking` → `109.199.101.216`.
- **B. Laluan** `DOMAIN-KAU.com/booking/`. Hanya boleh kalau website utama juga dihoskan di server ini.

Untuk cara A:

```bash
cp deploy/nginx-booking.conf /etc/nginx/sites-available/booking
ln -s /etc/nginx/sites-available/booking /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx

# HTTPS percuma
apt-get install -y certbot python3-certbot-nginx
certbot --nginx -d booking.DOMAIN-KAU.com
```

Kemudian, di website utama, tukar link butang **"Book"** supaya pergi ke `https://booking.DOMAIN-KAU.com`.

## 6. Backup automatik harian

```bash
crontab -u dsrg -e
```

Tambah baris ini (backup setiap hari pukul 3 pagi, simpan 30 hari):

```
0 3 * * * cd /opt/dsrg-booking && /usr/bin/node --disable-warning=ExperimentalWarning scripts/backup.js >> /opt/dsrg-booking/data/backup.log 2>&1
```

Backup disimpan di `/opt/dsrg-booking/data/backups/`. **Sebaiknya salin juga ke tempat lain** sekali-sekala, contohnya ke komputer kau:

```bash
scp root@109.199.101.216:/opt/dsrg-booking/data/backups/*.db ./backup-dsrg/
```

---

## Kemas kini selepas ubah kod

```bash
cd /opt/dsrg-booking
sudo -u dsrg git pull
systemctl restart dsrg-booking
```

## Letak gambar sebenar pada kad servis

Secara default, kad servis papar nama, harga dan senarai apa yang termasuk. Untuk tambah gambar sebenar dari bengkel di bahagian atas kad:

1. Letak gambar dalam `public/images/` (contohnya `bike-wash.jpg`, landscape, nisbah 16:9).
2. Dalam `config.js`, tambah `image: 'images/bike-wash.jpg',` pada servis tersebut.
3. `git push`, kemudian `git pull` di server dan restart.

## Ubah waktu operasi, harga atau pakej

Semua tetapan ada dalam **`config.js`**: waktu buka, bilangan bay, pakej, harga, tempoh, dan berapa jam lebih awal pelanggan mesti tempah. Ubah, `git push`, kemudian `git pull` dan restart di server.

> Waktu operasi sekarang **2 petang – 10 malam setiap hari, slot setiap jam**. Harga servis dan bilangan bay (2 motor serentak) masih contoh. Ubah dalam `config.js`.

## Pulihkan dari backup

```bash
systemctl stop dsrg-booking
cp data/backups/dsrg-YYYYMMDD-HHMM.db data/dsrg.db
rm -f data/dsrg.db-wal data/dsrg.db-shm
chown dsrg:dsrg data/dsrg.db
systemctl start dsrg-booking
```

## Cuba di komputer sendiri

```bash
npm start
# kod setup keluar di terminal
# buka http://127.0.0.1:3000  dan  /admin
```

---

### Struktur projek

```
config.js            tetapan kedai (waktu, pakej, harga)
server.js            server + API
auth.js              kata laluan (scrypt) & sesi log masuk
db.js                database SQLite
public/              halaman tempahan (index) & admin
scripts/backup.js    backup harian
deploy/              fail systemd & nginx
```

### Status tempahan

| Status | Maksud |
|---|---|
| Belum sah | Baru ditempah online, belum disahkan |
| Disahkan | Sudah disahkan dengan pelanggan |
| Selesai | Kerja siap. Dikira sebagai 1 setem loyalti |
| Tak datang | Pelanggan tak hadir. Slot dibuka semula |
| Dibatalkan | Slot dibuka semula |
