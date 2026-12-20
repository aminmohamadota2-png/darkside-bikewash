'use strict';
// Ikon garis nipis untuk kad servis (dipaparkan bila servis tiada gambar sebenar).
// Untuk guna gambar sebenar, letak "image: 'images/nama-fail.jpg'" pada servis dalam config.js.
window.DSRG_ART = (() => {
  const icon = (paths) =>
    `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return {
    // Titisan air
    'bike-wash': icon('<path d="M24 7c6 8 11 14 11 21a11 11 0 0 1-22 0c0-7 5-13 11-21z"/><path d="M18.5 29.5a5.5 5.5 0 0 0 5.5 5.5"/><path d="M38 10c1.6 2.2 3 4 3 6a3 3 0 0 1-6 0c0-2 1.4-3.8 3-6z"/>'),
    // Kilauan
    'wash-wax': icon('<path d="M22 8l3.2 9.8L35 21l-9.8 3.2L22 34l-3.2-9.8L9 21l9.8-3.2z"/><path d="M37 30l1.4 4.1L42.5 35.5l-4.1 1.4L37 41l-1.4-4.1L31.5 35.5l4.1-1.4z"/>'),
    // Botol semburan
    'full-detailing': icon('<path d="M17 18h12l2 5v17a2 2 0 0 1-2 2H17a2 2 0 0 1-2-2V23z"/><path d="M19 18v-5h8v5"/><path d="M27 13h6l-3 4"/><path d="M36 9l4-2M37 13h5M36 17l4 2"/><path d="M15 30h16"/>'),
    // Perisai (salutan ceramic)
    'polish-ceramic': icon('<path d="M24 6l15 5v11c0 10-6.5 17-15 20-8.5-3-15-10-15-20V11z"/><path d="M17.5 24l4.5 4.5 8.5-9"/>'),
    default: icon('<circle cx="24" cy="24" r="15"/><path d="M24 15v9l6 4"/>'),
  };
})();
