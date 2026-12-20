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

  // Pelanggan (yang ada akaun) boleh batal online sehingga X minit sebelum slot.
  cancelLeadMinutes: 180,

  // Bilangan setem untuk penuh satu kad loyalti. ⚠️ contoh
  loyaltyCardSize: 10,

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
  // ⚠️ HARGA & TEMPOH CONTOH — tukar kepada harga sebenar.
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
      id: 'wash-wax',
      name: 'Wash & Wax',
      price: 'RM35',
      duration: 60,
      durationLabel: '45 min – 1 hr',
      desc: 'Full bike wash plus hand wax for deep gloss and protection. Tyre shine included.',
    },
    {
      id: 'full-detailing',
      name: 'Full Detailing',
      price: 'RM80',
      duration: 120,
      durationLabel: '1.5 – 2 hrs',
      desc: 'Deep clean every corner: engine, chain, rims and plastics, then polish and sealant finish.',
    },
    {
      id: 'polish-ceramic',
      name: 'Polish & Ceramic Coating',
      price: 'From RM250',
      duration: 300,
      durationLabel: '4 – 5 hrs',
      desc: 'Paint correction polish to remove swirls, then ceramic coating for long-lasting shine.',
    },
  ],
};
