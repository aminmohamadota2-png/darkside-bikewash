'use strict';
// Ilustrasi beranimasi untuk kad servis. Kunci = id servis dalam config.js.
// Servis tanpa ilustrasi guna motor biasa. Untuk guna gambar sebenar, letak
// "image: 'images/nama-fail.jpg'" pada servis dalam config.js.
window.DSRG_ART = (() => {
  const REDUCED = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const wheel = (cx, spin) => `
    <g>${spin && !REDUCED ? `<animateTransform attributeName="transform" type="rotate" from="0 ${cx} 88" to="360 ${cx} 88" dur="2.4s" repeatCount="indefinite"/>` : ''}
      <circle cx="${cx}" cy="88" r="21" fill="none" stroke="#f4f4f4" stroke-width="6"/>
      <circle cx="${cx}" cy="88" r="12" fill="none" stroke="#777" stroke-width="2"/>
      <path d="M${cx} 76v24M${cx - 12} 88h24M${cx - 8.5} 79.5l17 17M${cx + 8.5} 79.5l-17 17" stroke="#999" stroke-width="2"/>
      <circle cx="${cx}" cy="88" r="3" fill="#e10600"/>
    </g>`;
  const bike = (spin = false) => `
    ${wheel(60, spin)}${wheel(180, spin)}
    <path d="M60 88 L108 76" stroke="#bbb" stroke-width="5" stroke-linecap="round"/>
    <path d="M168 50 L180 88" stroke="#d6d6d6" stroke-width="5" stroke-linecap="round"/>
    <path d="M66 58 L102 50 L108 60 L74 67 Z" fill="#1b1b1b" stroke="#444"/>
    <path d="M86 64 Q98 42 128 44 L152 38 Q172 36 180 52 L172 64 Q150 72 126 71 L102 76 Z" fill="#e10600"/>
    <path d="M128 46 L150 41 Q164 40 172 48" stroke="#ff7a70" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M152 38 L164 26 L174 36" fill="#2a2a2a" stroke="#555"/>
    <path d="M112 60 L140 58" stroke="#fff" stroke-width="2" opacity=".7"/>
    <rect x="96" y="72" width="34" height="12" rx="3" fill="#2b2b2b"/>`;
  const svg = (inner, defs = '') =>
    `<svg viewBox="0 0 240 120" aria-hidden="true" focusable="false"><defs>${defs}</defs>${inner}</svg>`;
  const sparkle = (x, y, s, d) =>
    `<path class="twinkle" style="animation-delay:${d}s;transform-origin:${x}px ${y}px" d="M${x} ${y - s}L${x + s * .28} ${y - s * .28}L${x + s} ${y}L${x + s * .28} ${y + s * .28}L${x} ${y + s}L${x - s * .28} ${y + s * .28}L${x - s} ${y}L${x - s * .28} ${y - s * .28}Z" fill="#fff"/>`;

  const bubbles = [[70, 70, 6, 0], [96, 60, 4, .6], [120, 66, 7, 1.2], [150, 56, 5, .3], [176, 64, 6, 1.6], [134, 72, 3, .9], [84, 76, 4, 2], [196, 72, 5, 1.1], [44, 74, 4, 1.8]]
    .map(([x, y, r, d]) => `<circle class="bub" style="animation-delay:${d}s" cx="${x}" cy="${y}" r="${r}" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="1.2"/>`).join('');
  const foam = '<g fill="#fff" opacity=".9"><circle cx="112" cy="50" r="7"/><circle cx="122" cy="46" r="8"/><circle cx="133" cy="49" r="6"/><circle cx="140" cy="44" r="5"/><circle cx="160" cy="42" r="6"/><circle cx="170" cy="46" r="5"/><circle cx="86" cy="60" r="5"/><circle cx="95" cy="56" r="6"/></g>';
  const drops = [[30, 0], [210, .7], [20, 1.4], [222, 2.1]].map(([x, d]) =>
    `<path class="drip" style="animation-delay:${d}s" d="M${x} 20 q4 7 0 10 q-4 -3 0 -10z" fill="#9fd8ff"/>`).join('');

  const shine = '<linearGradient id="sh" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>';
  const sweep = '<rect class="sweep" x="-60" y="0" width="50" height="120" fill="url(#sh)" transform="skewX(-20)"/>';

  const beads = [[118, 54, 0], [134, 52, .5], [146, 48, 1], [160, 46, 1.5], [104, 62, 2], [126, 62, 2.5]]
    .map(([x, y, d]) => `<circle class="bead" style="animation-delay:${d}s" cx="${x}" cy="${y}" r="2.6" fill="#cfeeff"/>`).join('');
  const shield = '<path class="glow" d="M120 8 L176 26 Q176 82 120 112 Q64 82 64 26 Z" fill="none" stroke="#ff3b30" stroke-width="2.5"/>';

  return {
    default: svg(bike()),
    'bike-wash': svg(drops + bike() + foam + bubbles),
    'wash-wax': svg(bike() + sweep + sparkle(150, 30, 7, 0) + sparkle(98, 40, 5, .7) + sparkle(190, 54, 6, 1.4), shine),
    'full-detailing': svg(bike(true) + sparkle(120, 24, 6, .2) + sparkle(204, 40, 5, 1) + sparkle(36, 46, 5, 1.6)
      + '<g class="brush"><rect x="196" y="12" width="8" height="26" rx="3" fill="#888"/><rect x="190" y="36" width="20" height="9" rx="2" fill="#e10600"/><path d="M192 45v7M196 45v7M200 45v7M204 45v7M208 45v7" stroke="#ddd" stroke-width="1.6"/></g>'),
    'polish-ceramic': svg(shield + bike() + sweep + beads, shine),
  };
})();
