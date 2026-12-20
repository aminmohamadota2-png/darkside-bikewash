'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const state = { cfg: null, service: null, date: null, time: null };

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) n.append(k);
    return n;
  }

  async function api(path, opts) {
    const r = await fetch(path, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
    return j;
  }

  const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const numDay = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
  const fmtDate = (s, o) => new Date(dayNum(s) * 86400000).toLocaleDateString('en-MY', { timeZone: 'UTC', ...o });
  const longDate = (s) => fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmt12 = (t) => {
    const [h, m] = t.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const waLink = (text) => `https://wa.me/${state.cfg.whatsapp}?text=${encodeURIComponent(text)}`;

  function show(id, on = true) { $(id).hidden = !on; }
  function scrollTo(id) { $(id).scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  // ── Step 1: packages ──
  function renderServices() {
    const box = $('#services-list');
    box.replaceChildren(...state.cfg.services.map((s, i) => {
      const [cur, amt] = /^(.*?)(RM[\d,.]+)$/.exec(s.price)?.slice(1) || ['', s.price];
      return el('button', {
        type: 'button', class: 'service', 'aria-pressed': 'false', 'data-id': s.id,
        onclick: () => pickService(s),
      },
        s.image ? el('span', { class: 'svc-photo' }, el('img', { src: s.image, alt: s.name, loading: 'lazy' })) : null,
        el('span', { class: 'svc-head' },
          el('span', { class: 'svc-idx' }, String(i + 1).padStart(2, '0')),
          el('span', { class: 'svc-name' }, s.name),
          el('span', { class: 'svc-desc' }, s.desc)),
        el('span', { class: 'svc-price' },
          cur ? el('span', { class: 'svc-from' }, cur.trim()) : null,
          el('span', { class: 'svc-amt' }, amt),
          el('span', { class: 'svc-dur' }, s.durationLabel)),
        s.includes?.length ? el('span', { class: 'svc-list' }, s.includes.map((t) => el('span', { class: 'svc-li' }, t))) : null,
        el('span', { class: 'svc-cta' }, el('span', { class: 'when-off' }, 'Select'), el('span', { class: 'when-on' }, '✓ Selected')),
      );
    }));
  }

  function pickService(s) {
    state.service = s; state.time = null;
    document.querySelectorAll('.service').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === s.id)));
    show('#step-time'); show('#step-details', false); show('#book-hint', false);
    renderDates();
    if (state.date) loadSlots(); else autoPickDate();
    scrollTo('#step-time');
  }

  // Pilih hari terdekat yang masih ada slot kosong (maksimum 14 hari ke depan).
  async function autoPickDate() {
    const sid = state.service.id;
    $('#slots').replaceChildren(); $('#slot-msg').textContent = 'Finding the next available slot…';
    const days = [...document.querySelectorAll('.date:not([disabled])')].slice(0, 14).map((b) => b.dataset.date);
    for (const d of days) {
      try {
        const { slots } = await api(`api/slots?service=${encodeURIComponent(sid)}&date=${d}`);
        if (state.service?.id !== sid || state.date) return; // pelanggan dah tukar pilihan
        if (slots.length) {
          pickDate(d);
          document.querySelector(`.date[data-date="${d}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          return;
        }
      } catch { break; }
    }
    if (state.service?.id === sid && !state.date) $('#slot-msg').textContent = 'Select a date to see available times.';
  }

  // ── Step 2: date & time ──
  function renderDates() {
    const { today, maxDaysAhead, closedWeekdays, blockedDates } = state.cfg;
    const start = dayNum(today);
    const chips = [];
    for (let i = 0; i <= maxDaysAhead; i++) {
      const d = numDay(start + i);
      const closed = closedWeekdays.includes(new Date((start + i) * 86400000).getUTCDay()) || blockedDates.includes(d);
      chips.push(el('button', {
        type: 'button', class: 'date', disabled: closed, 'aria-pressed': String(d === state.date), 'data-date': d,
        title: closed ? 'Closed' : longDate(d),
        onclick: () => pickDate(d),
      },
        el('span', { class: 'dow' }, i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fmtDate(d, { weekday: 'short' })),
        el('span', { class: 'dnum' }, fmtDate(d, { day: 'numeric' })),
        el('span', { class: 'mon' }, closed ? 'Closed' : fmtDate(d, { month: 'short' })),
      ));
    }
    $('#dates').replaceChildren(...chips);
  }

  function pickDate(d) {
    state.date = d; state.time = null;
    document.querySelectorAll('.date').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.date === d)));
    show('#step-details', false);
    loadSlots();
  }

  async function loadSlots() {
    const box = $('#slots'); const msg = $('#slot-msg');
    box.replaceChildren(); msg.textContent = 'Checking availability…';
    const want = `${state.service.id}|${state.date}`;
    try {
      const { slots } = await api(`api/slots?service=${encodeURIComponent(state.service.id)}&date=${state.date}`);
      if (want !== `${state.service.id}|${state.date}`) return; // user changed selection meanwhile
      if (!slots.length) {
        msg.replaceChildren('No slots left on ', longDate(state.date), ' for this package. Try another day or ',
          el('a', { href: waLink(`Hi ${state.cfg.businessName}, I'd like to ask about ${state.service.name} on ${longDate(state.date)}.`), target: '_blank', rel: 'noopener' }, 'WhatsApp us'), '.');
        return;
      }
      msg.textContent = state.service.id === 'full-restoration'
        ? 'Drop-off time. Your bike stays with us for 1–2 days.'
        : `${slots.length} time${slots.length > 1 ? 's' : ''} available on ${longDate(state.date)}.`;
      box.replaceChildren(...slots.map((t) => el('button', {
        type: 'button', class: 'slot', 'aria-pressed': 'false', 'data-time': t, onclick: () => pickTime(t),
      }, fmt12(t))));
    } catch (e) { msg.textContent = e.message; }
  }

  function pickTime(t) {
    state.time = t;
    document.querySelectorAll('.slot').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.time === t)));
    $('#summary').replaceChildren(
      el('div', {}, el('span', { class: 'k' }, 'Service'), el('span', {}, `${state.service.name} · ${state.service.price}`)),
      el('div', {}, el('span', { class: 'k' }, 'When'), el('span', {}, `${longDate(state.date)}, ${fmt12(t)}`)),
    );
    $('#form-err').textContent = '';
    show('#step-details');
    scrollTo('#step-details');
  }

  // ── Step 3: details ──
  async function submit(ev) {
    ev.preventDefault();
    const f = ev.target; const btn = $('#submit'); const err = $('#form-err');
    const data = Object.fromEntries(new FormData(f));
    if (data.name.trim().length < 2) { err.textContent = 'Please enter your name.'; f.name.focus(); return; }
    if (data.phone.replace(/\D/g, '').length < 9) { err.textContent = 'Please enter a valid phone number.'; f.phone.focus(); return; }
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Booking…';
    try {
      const b = await api('api/bookings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, service: state.service.id, date: state.date, time: state.time }),
      });
      showDone(b);
    } catch (e) {
      err.textContent = e.message;
      if (/taken/i.test(e.message)) loadSlots();
    } finally { btn.disabled = false; btn.textContent = 'Confirm booking'; }
  }

  function showDone(b) {
    $('#done-ref').textContent = b.ref;
    const rows = [['Service', `${b.service} · ${b.price}`], ['When', `${longDate(b.date)}, ${fmt12(b.time)}`], ['Name', b.name]];
    if (b.bike) rows.push(['Motorcycle', b.bike]);
    $('#done-list').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
    $('#done-wa').href = waLink(
      `Hi ${state.cfg.businessName}, I've booked online.\n\nRef: ${b.ref}\nPackage: ${b.service}\nDate: ${longDate(b.date)}\nTime: ${fmt12(b.time)}\nName: ${b.name}` +
      (b.bike ? `\nBike: ${b.bike}` : ''));
    ['#step-service', '#step-time', '#step-details'].forEach((id) => show(id, false));
    show('#book-hint', false);
    show('#done');
    scrollTo('#done');
  }

  function reset() {
    Object.assign(state, { service: null, date: null, time: null });
    $('#form').reset();
    show('#done', false); show('#step-time', false); show('#step-details', false);
    show('#step-service'); show('#book-hint');
    init();
    scrollTo('#services');
  }

  async function init() {
    try {
      state.cfg = await api('api/config');
      renderServices();
      const wa = `https://wa.me/${state.cfg.whatsapp}?text=${encodeURIComponent(`Hi ${state.cfg.businessName}, `)}`;
      $('#contact-wa').href = wa;
      $('#contact-phone').textContent = state.cfg.whatsapp.replace(/^60/, '0').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2 $3');
      $('#contact-addr').textContent = state.cfg.address;
    } catch (e) {
      $('#services-list').replaceChildren(el('p', { class: 'err' }, 'Could not load booking. Please refresh, or WhatsApp us.'));
    }
  }

  // Butang "Book a slot" terapung (telefon): sembunyi bila bahagian tempahan sedang dilihat.
  const floatBtn = document.querySelector('.mobile-book');
  if (floatBtn && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { floatBtn.classList.toggle('away', es.some((e) => e.isIntersecting)); });
    io.observe($('#services'));
  }

  $('#form').addEventListener('submit', submit);
  $('#again').addEventListener('click', reset);
  init();
})();
