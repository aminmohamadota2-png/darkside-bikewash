'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const prettyPh = (p) => p.replace(/^60/, '0').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2 $3');
  let cfg = null;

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

  async function api(path, opts = {}) {
    const r = await fetch(path, {
      method: opts.method || 'GET',
      headers: opts.method && opts.method !== 'GET' ? { 'Content-Type': 'application/json' } : {},
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'Something went wrong.'); e.status = r.status; throw e; }
    return j;
  }

  const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const fmtDate = (s) => new Date(dayNum(s) * 86400000).toLocaleDateString('en-MY', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const fmt12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const STATUS = {
    pending: ['Awaiting confirmation', 'st-pending'], confirmed: ['Confirmed', 'st-confirmed'], completed: ['Completed', 'st-completed'],
    no_show: ['Missed', 'st-noshow'], cancelled: ['Cancelled', 'st-cancelled'],
  };

  function view(name) {
    for (const v of ['login', 'register', 'account']) $(`#${v}-view`).hidden = v !== name;
    if (name !== 'account') history.replaceState(null, '', name === 'register' ? '#register' : '#');
    window.scrollTo(0, 0);
  }

  function bookingRow(b) {
    const [label, cls] = STATUS[b.status];
    const actions = [];
    if (b.canCancel) {
      actions.push(el('button', {
        class: 'btn ghost sm', type: 'button',
        onclick: async (ev) => {
          if (!confirm(`Cancel ${b.service} on ${fmtDate(b.date)}, ${fmt12(b.time)}?`)) return;
          ev.target.disabled = true;
          try { await api(`api/account/bookings/${b.id}/cancel`, { method: 'POST', body: {} }); load(); }
          catch (e) { alert(e.message); ev.target.disabled = false; }
        },
      }, 'Cancel'));
    } else if (['pending', 'confirmed'].includes(b.status)) {
      actions.push(el('a', {
        class: 'btn wa sm', target: '_blank', rel: 'noopener',
        href: `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(`Hi ${cfg.businessName}, about my booking ${b.ref} on ${fmtDate(b.date)} ${fmt12(b.time)}.`)}`,
      }, 'WhatsApp us'));
    }
    return el('div', { class: 'mybk' },
      el('div', { class: 'mybk-when' }, el('strong', {}, fmt12(b.time)), el('span', { class: 'muted' }, fmtDate(b.date))),
      el('div', { class: 'mybk-main' },
        el('div', {}, el('strong', {}, b.service), ` · ${b.price}`),
        el('div', { class: 'muted small' }, b.ref, b.bike ? ` · ${b.bike}` : '')),
      el('span', { class: `pill ${cls}` }, label),
      ...actions);
  }

  async function load() {
    let me;
    try { me = await api('api/account/me'); }
    catch (e) { if (e.status === 401) return view(location.hash === '#register' ? 'register' : 'login'); throw e; }
    $('#acct-name').textContent = me.name;
    $('#acct-phone').textContent = `${prettyPh(me.phone)}${me.bike ? ` · ${me.bike}` : ''}`;
    $('#profile-form').name.value = me.name;
    $('#profile-form').bike.value = me.bike || '';

    const size = cfg.loyaltyCardSize;
    const onCard = me.stamps % size;
    const cards = Math.floor(me.stamps / size);
    $('#loyalty-text').textContent = me.stamps === 0
      ? `Collect a stamp every completed visit. ${size} stamps fills a card.`
      : `${me.stamps} visit${me.stamps > 1 ? 's' : ''} so far${cards ? ` · ${cards} full card${cards > 1 ? 's' : ''}` : ''}. ${size - onCard} more to go!`;
    $('#stamps').replaceChildren(...Array.from({ length: size }, (_, i) => el('span', { class: `stamp${i < onCard ? ' on' : ''}` }, i < onCard ? '✓' : '')));

    const now = `${cfg.today}`;
    const upcoming = me.bookings.filter((b) => ['pending', 'confirmed'].includes(b.status) && b.endDate >= now).reverse();
    const past = me.bookings.filter((b) => !upcoming.includes(b));
    $('#upcoming').replaceChildren(...(upcoming.length ? upcoming.map(bookingRow)
      : [el('p', { class: 'muted' }, 'No upcoming bookings. ', el('a', { href: './' }, 'Book a slot'), '.')]));
    $('#history').replaceChildren(...(past.length ? past.map(bookingRow) : [el('p', { class: 'muted' }, 'Nothing yet.')]));
    view('account');
  }

  function formHandler(sel, errSel, fn) {
    $(sel).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector('button[type=submit]');
      $(errSel).textContent = ''; btn.disabled = true;
      try { await fn(Object.fromEntries(new FormData(ev.target)), ev.target); }
      catch (e) { $(errSel).textContent = e.message; }
      finally { btn.disabled = false; }
    });
  }

  formHandler('#login-form', '#login-err', async (d, f) => { await api('api/account/login', { method: 'POST', body: d }); f.reset(); load(); });
  formHandler('#register-form', '#register-err', async (d, f) => {
    if (d.password.length < 8) throw new Error('Password must be at least 8 characters.');
    await api('api/account/register', { method: 'POST', body: d }); f.reset(); load();
  });
  formHandler('#profile-form', '#profile-err', async (d) => {
    $('#profile-ok').textContent = '';
    await api('api/account/me', { method: 'PATCH', body: d }); $('#profile-ok').textContent = 'Saved.'; load();
  });
  formHandler('#password-form', '#password-err', async (d, f) => {
    $('#password-ok').textContent = '';
    await api('api/account/password', { method: 'POST', body: d }); f.reset(); $('#password-ok').textContent = 'Password changed.';
  });
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => view(b.dataset.go)));
  $('#logout').addEventListener('click', async () => { await api('api/account/logout', { method: 'POST', body: {} }).catch(() => {}); view('login'); });

  (async () => {
    cfg = await api('api/config');
    $('#foot-addr').textContent = `${cfg.businessName} · ${cfg.address}`;
    $('#forgot-wa').href = `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(`Hi ${cfg.businessName}, I forgot my booking account password.`)}`;
    load();
  })();
})();
