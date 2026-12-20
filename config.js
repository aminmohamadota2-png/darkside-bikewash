'use strict';

// ─────────────────────────────────────────────────────────────
//  TETAPAN KEDAI — ubah di sini, kemudian restart aplikasi.
// ─────────────────────────────────────────────────────────────

module.exports = {
  businessName: 'Darkside Racing Garage',
  whatsapp: '60106532090', // nombor tanpa "+" atau "-"
  address: 'Blok 10, Taman Pandan Mewah, Ampang, Selangor',

  // Waktu Malaysia (UTC+8). Jangan ubah.
  timezoneOffsetMinutes: 480,

  // Berapa motor boleh dibuat serentak (bilangan bay / pekerja).
  bays: 2, // ⚠️ contoh: 2 motor serentak

  // Jarak antara slot masa (minit).
  slotIntervalMinutes: 30,

  // Pelanggan mesti tempah sekurang-kurangnya X minit lebih awal.
  minLeadMinutes: 120,

  // Pelanggan boleh tempah sehingga X hari ke hadapan.
  maxDaysAhead: 60,

  // Waktu operasi ikut hari: [buka, tutup] dalam format "HH:MM".
  // null = tutup sepanjang hari.  (0 = Ahad ... 6 = Sabtu)
  // ⚠️ SAHKAN waktu sebenar kedai dan ubah di sini.
  hours: {
    0: ['11:00', '20:00'], // Ahad
    1: ['11:00', '20:00'], // Isnin
    2: ['11:00', '20:00'], // Selasa
    3: ['11:00', '20:00'], // Rabu
    4: ['11:00', '20:00'], // Khamis
    5: ['11:00', '20:00'], // Jumaat
    6: ['11:00', '20:00'], // Sabtu
  },

  // Pakej servis. "duration" = minit yang ditutup dalam jadual
  // (guna anggaran maksimum supaya tak bertindih).
  // "days" = servis berbilang hari (ambil sepanjang hari).
  // ⚠️ HARGA & TEMPOH CONTOH — tukar kepada harga sebenar bengkel.
  services: [
    {
      id: 'bike-wash',
      name: 'Bike Wash',
      price: 'RM15',
      duration: 30,
      durationLabel: '30 min',
      desc: 'Snow foam wash, rinse and blow dry. Rims, tyres and exhaust wiped clean.',
    },
    {
      id: 'service',
      name: 'Motorcycle Service',
      price: 'From RM50',
      duration: 60,
      durationLabel: '45 min – 1 hr',
      desc: 'Engine oil change, chain clean and lube, brake and general safety check.',
    },
    {
      id: 'accessories',
      name: 'Accessories Installation',
      price: 'From RM30',
      duration: 60,
      durationLabel: '30 min – 1 hr',
      desc: 'Levers, grips, mirrors, sliders, phone holders and more. Bring your parts or buy from us.',
    },
    {
      id: 'led-custom',
      name: 'LED Light Custom',
      price: 'From RM100',
      duration: 180,
      durationLabel: '2 – 3 hrs',
      desc: 'Custom LED headlight, tail light, signal and DRL builds, wired clean and tested.',
    },
  ],
};
