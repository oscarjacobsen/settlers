// Fjordheim – egen grafikk for brettet: felt med tykkelse og lys, 3D-brikker og tallbrikker.
// All grafikk er tegnet her som SVG (ingen bilder), lys kommer fra øvre venstre hjørne.

// ---------- farger ----------
const hexToRgb = (c) => {
  let h = String(c).replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h, 16);
  return isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
// k > 0 lysere mot hvitt, k < 0 mørkere mot svart
export function shade(c, k) {
  const [r, g, b] = hexToRgb(c);
  const f = (v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

// felt-farger per tema: [lys, mørk, side]
const PAL = {
  fjordheim: {
    forest: ['#4d9a56', '#235a2e'], hills: ['#b9aa98', '#7d6e60'], field: ['#f0d36a', '#c39a2e'],
    fjord: ['#79c4d6', '#2f7d96'], bog: ['#8f7a4e', '#55462a'], glacier: ['#ffffff', '#bcd6e6'],
  },
  classic: {
    forest: ['#4f9a45', '#1f5a26'], hills: ['#d77a4a', '#9a3f1f'], field: ['#f6d55a', '#cf9d1c'],
    fjord: ['#a8dc6a', '#5c9c2e'], bog: ['#a9aeb6', '#5f646d'], glacier: ['#f2dfab', '#cbb06b'],
  },
};

export function defs(theme) {
  const P = PAL[theme] || PAL.fjordheim;
  const tiles = Object.entries(P).map(([t, [a, b]]) =>
    `<linearGradient id="gt-${t}" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('');
  return `<defs>
  ${tiles}
  <radialGradient id="gSea" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#2d77a6"/><stop offset=".7" stop-color="#1a4f78"/><stop offset="1" stop-color="#123b5c"/></radialGradient>
  <pattern id="pWave" width="40" height="22" patternUnits="userSpaceOnUse"><path d="M0 11 q10 -7 20 0 t20 0" stroke="rgba(255,255,255,.13)" stroke-width="2" fill="none"/><path d="M-10 20 q10 -6 20 0 t20 0 t20 0" stroke="rgba(255,255,255,.07)" stroke-width="1.5" fill="none"/></pattern>
  <pattern id="pFog" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#3d4a57"/><path d="M0 8 Q4 4 8 8 T16 8" stroke="#56677a" fill="none" stroke-width="2"/></pattern>
  <radialGradient id="gShine" cx="30%" cy="22%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".45" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></radialGradient>
  <radialGradient id="gToken" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#fffaf0"/><stop offset=".7" stop-color="#f1e3c0"/><stop offset="1" stop-color="#cdb98a"/></radialGradient>
  <radialGradient id="gDisc" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
  <linearGradient id="gSnow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d7e6f0"/></linearGradient>
  <linearGradient id="gWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4fa8c4"/><stop offset="1" stop-color="#1f5f7d"/></linearGradient>
  <filter id="shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="1.5" dy="3" stdDeviation="2" flood-opacity=".55"/></filter>
  <filter id="island" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="9" stdDeviation="7" flood-color="#06192a" flood-opacity=".7"/></filter>
</defs>`;
}

// ---------- felt ----------
export const DEPTH = 11; // tykkelse på landfeltene
export function tileFill(theme, t) {
  if (t === 'sea') return 'url(#gSea)';
  if (t === 'fog') return 'url(#pFog)';
  return `url(#gt-${t})`;
}
export function sideColor(theme, t) {
  const P = PAL[theme] || PAL.fjordheim;
  return P[t] ? shade(P[t][1], -0.45) : '#2b2418';
}

// små hjelpere
const ell = (x, y, rx, ry, op = 0.28) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#000" opacity="${op}"/>`;

function tree(x, y, s, dark, light) {
  return `${ell(x + 4 * s, y + 3 * s, 9 * s, 3.2 * s)}<rect x="${x - 1.6 * s}" y="${y - 3 * s}" width="${3.2 * s}" height="${6 * s}" fill="#5b3a1c"/>
  <path d="M${x} ${y - 30 * s} L${x - 11 * s} ${y - 1 * s} H${x}Z" fill="${light}"/><path d="M${x} ${y - 30 * s} L${x + 11 * s} ${y - 1 * s} H${x}Z" fill="${dark}"/>
  <path d="M${x} ${y - 36 * s} L${x - 8 * s} ${y - 15 * s} H${x}Z" fill="${shade(light, 0.12)}"/><path d="M${x} ${y - 36 * s} L${x + 8 * s} ${y - 15 * s} H${x}Z" fill="${shade(dark, 0.05)}"/>`;
}
function leafTree(x, y, s) {
  return `${ell(x + 4 * s, y + 2 * s, 10 * s, 3.5 * s)}<rect x="${x - 1.8 * s}" y="${y - 8 * s}" width="${3.6 * s}" height="${9 * s}" fill="#5b3a1c"/>
  <circle cx="${x}" cy="${y - 16 * s}" r="${11 * s}" fill="#2f7a34"/><circle cx="${x - 3.5 * s}" cy="${y - 19 * s}" r="${7 * s}" fill="#4ea84f"/><circle cx="${x + 4 * s}" cy="${y - 12 * s}" r="${6 * s}" fill="#256a2b"/>`;
}
function peak(x, y, w, h, light, dark, snow) {
  return `<path d="M${x - w} ${y} L${x} ${y - h} L${x + w * 0.15} ${y}Z" fill="${light}"/><path d="M${x} ${y - h} L${x + w} ${y} H${x + w * 0.15}Z" fill="${dark}"/>
  ${snow ? `<path d="M${x} ${y - h} L${x - w * 0.32} ${y - h * 0.62} L${x - w * 0.1} ${y - h * 0.68} L${x + w * 0.05} ${y - h * 0.58} L${x + w * 0.3} ${y - h * 0.66}Z" fill="url(#gSnow)"/>` : ''}`;
}
function sheep(x, y, s = 1) {
  return `${ell(x + 2, y + 6 * s, 9 * s, 2.6 * s, 0.25)}<rect x="${x - 5 * s}" y="${y}" width="${1.8 * s}" height="${6 * s}" fill="#333"/><rect x="${x + 3 * s}" y="${y}" width="${1.8 * s}" height="${6 * s}" fill="#333"/>
  <ellipse cx="${x}" cy="${y - 2 * s}" rx="${9 * s}" ry="${6 * s}" fill="#f7f5ef"/><circle cx="${x - 4 * s}" cy="${y - 5 * s}" r="${3.6 * s}" fill="#fff"/><circle cx="${x + 2 * s}" cy="${y - 6 * s}" r="${3.8 * s}" fill="#fff"/><ellipse cx="${x + 2 * s}" cy="${y + 1 * s}" rx="${6 * s}" ry="${2.5 * s}" fill="#d9d4c7"/>
  <ellipse cx="${x - 10 * s}" cy="${y - 4 * s}" rx="${3.4 * s}" ry="${2.8 * s}" fill="#2c2c2c"/>`;
}
function brick(x, y) {
  return `<path d="M${x} ${y} l8 -4 l8 4 l-8 4z" fill="#e48a5a"/><path d="M${x} ${y} v5 l8 4 v-5z" fill="#b5532d"/><path d="M${x + 16} ${y} v5 l-8 4 v-5z" fill="#8e3b1d"/>`;
}

export function motif(theme, t, x, y) {
  const m = [];
  if (t === 'forest') {
    const pts = [[-20, -4, 0.95], [2, -14, 1], [22, -2, 0.9], [-30, 14, 0.8], [-8, 12, 1.05], [16, 18, 0.95]];
    for (const [dx, dy, s] of pts) {
      if (theme === 'classic' && (dx === -30 || dx === 22)) m.push(leafTree(x + dx, y + dy, s * 0.9));
      else m.push(tree(x + dx, y + dy, s * 0.85, '#174a24', '#3f9a4c'));
    }
  } else if (t === 'hills') {
    if (theme === 'classic') {
      // teglverk: leirgrav, steinstabel og ovn
      m.push(`<ellipse cx="${x - 14}" cy="${y + 10}" rx="18" ry="8" fill="#8e3b1d"/><ellipse cx="${x - 14}" cy="${y + 8}" rx="14" ry="5.5" fill="#6d2a12"/>`);
      for (const [dx, dy] of [[6, 8], [22, 8], [14, 4], [14, 12], [6, 0], [22, 0], [14, -4]]) m.push(brick(x + dx - 8, y + dy - 4));
      m.push(`${ell(x - 12, y - 8, 12, 3)}<path d="M${x - 24} ${y - 8} v-14 q12 -12 24 0 v14z" fill="#b8693e"/><path d="M${x - 6} ${y - 8} v-14 q0 -6 6 0 v14z" fill="#8e3b1d" opacity=".6"/><rect x="${x - 17}" y="${y - 16}" width="8" height="8" rx="3" fill="#3a1a0a"/><rect x="${x - 6}" y="${y - 32}" width="5" height="10" fill="#7a3518"/>`);
    } else {
      // steinbrudd: kantete blokker
      m.push(peak(x - 14, y + 14, 20, 30, '#a8998a', '#6f6255', false), peak(x + 12, y + 16, 22, 40, '#b6a898', '#6a5e52', false));
      m.push(`<path d="M${x - 30} ${y + 18} l10 -6 l10 6 l-10 5z" fill="#c9bcae"/><path d="M${x - 30} ${y + 18} v4 l10 5 v-4z" fill="#8b7e70"/><path d="M${x + 22} ${y + 22} l8 -5 l9 5 l-9 4z" fill="#c9bcae"/><path d="M${x + 22} ${y + 22} v4 l8 4 v-4z" fill="#8b7e70"/>`);
    }
  } else if (t === 'field') {
    for (let i = -3; i <= 3; i++) {
      const yy = y + i * 7;
      const w = 34 - Math.abs(i) * 4;
      m.push(`<path d="M${x - w} ${yy + 1.5} Q${x} ${yy - 3} ${x + w} ${yy + 1.5}" stroke="#9f7616" stroke-width="2.6" fill="none" opacity=".7"/><path d="M${x - w} ${yy} Q${x} ${yy - 4.5} ${x + w} ${yy}" stroke="#ffe58a" stroke-width="1.4" fill="none" opacity=".8"/>`);
    }
    // høystakk
    m.push(`${ell(x + 22, y - 6, 10, 3)}<path d="M${x + 12} ${y - 6} Q${x + 13} ${y - 26} ${x + 20} ${y - 28} Q${x + 30} ${y - 26} ${x + 30} ${y - 6}Z" fill="#e6b93c"/><path d="M${x + 21} ${y - 28} Q${x + 30} ${y - 26} ${x + 30} ${y - 6} H${x + 22}Z" fill="#b98a1d"/>`);
  } else if (t === 'fjord') {
    if (theme === 'classic') {
      // beitemark med sauer og gjerde
      m.push(`<path d="M${x - 32} ${y + 18} H${x + 32}" stroke="#7a5a32" stroke-width="2"/><path d="M${x - 32} ${y + 13} H${x + 32}" stroke="#8b6a3e" stroke-width="2"/>`);
      for (let i = -32; i <= 32; i += 11) m.push(`<rect x="${x + i - 1.5}" y="${y + 9}" width="3" height="12" fill="#6b4a26"/>`);
      for (const [dx, dy] of [[-16, -12], [12, -16], [0, 2], [22, 0]]) m.push(sheep(x + dx, y + dy, 0.95));
      for (const [dx, dy] of [[-28, -2], [26, -24], [-6, -26]]) m.push(`<path d="M${x + dx} ${y + dy} l-2 -5 M${x + dx} ${y + dy} l0 -6 M${x + dx} ${y + dy} l2 -5" stroke="#3f7d22" stroke-width="1.5"/>`);
    } else {
      // fiskevær: vann, båt og naust
      m.push(`<path d="M${x - 40} ${y - 2} Q${x - 10} ${y - 14} ${x + 4} ${y + 2} T${x + 40} ${y + 4} V${y + 30} H${x - 40}Z" fill="url(#gWater)" opacity=".9"/>`);
      m.push(`<path d="M${x - 30} ${y + 12} q8 -4 16 0 t16 0 M${x + 2} ${y + 20} q8 -4 16 0" stroke="#bfe6f2" stroke-width="1.6" fill="none"/>`);
      m.push(`${ell(x + 4, y + 9, 13, 2.5, 0.3)}<path d="M${x - 10} ${y + 3} H${x + 16} L${x + 11} ${y + 9} H${x - 6}Z" fill="#7b4a22"/><path d="M${x + 3} ${y + 3} V${y - 16} L${x + 14} ${y + 1}Z" fill="#f3efe2"/><path d="M${x + 3} ${y - 16} L${x - 6} ${y + 1} H${x + 3}Z" fill="#d8d0bc"/>`);
      m.push(`${ell(x - 22, y - 8, 12, 3)}<path d="M${x - 32} ${y - 8} V${y - 20} H${x - 14} V${y - 8}Z" fill="#8b5a2b"/><path d="M${x - 14} ${y - 8} V${y - 20} L${x - 9} ${y - 24} V${y - 12}Z" fill="#5d3a1a"/><path d="M${x - 34} ${y - 20} L${x - 23} ${y - 31} L${x - 12} ${y - 20}Z" fill="#b23b2e"/><path d="M${x - 23} ${y - 31} L${x - 9} ${y - 24} L${x - 12} ${y - 20}Z" fill="#7a2219"/>`);
      m.push(`<g transform="translate(${x + 22} ${y - 16})"><ellipse rx="8" ry="4" fill="#dfe9ee"/><path d="M7 0 L13 -4 L13 4Z" fill="#c4d3db"/><circle cx="-4" cy="-1" r="1.2" fill="#234"/></g>`);
    }
  } else if (t === 'bog') {
    if (theme === 'classic') {
      // fjell med gruve
      m.push(peak(x - 16, y + 14, 22, 40, '#c2c6cc', '#5d636c', true), peak(x + 14, y + 18, 24, 50, '#b4b9c0', '#4f545c', true), peak(x + 30, y + 22, 12, 22, '#a3a8b0', '#565b63', false));
      m.push(`<path d="M${x - 8} ${y + 22} v-9 a6 6 0 0 1 12 0 v9z" fill="#2a2a2a" stroke="#6b4a26" stroke-width="2.5"/><path d="M${x - 26} ${y + 26} l6 -4 l7 3 l-6 4z" fill="#8a8f98"/>`);
    } else {
      m.push(`<ellipse cx="${x}" cy="${y + 8}" rx="28" ry="11" fill="#3e3320"/><ellipse cx="${x - 2}" cy="${y + 6}" rx="22" ry="7" fill="#5b4b2c"/>`);
      for (const dx of [-24, -16, 16, 25]) m.push(`<path d="M${x + dx} ${y + 8} l-3 -18 M${x + dx} ${y + 8} l3 -16 M${x + dx} ${y + 8} l0 -20" stroke="#b8b45e" stroke-width="2"/>`);
      m.push(`${ell(x + 2, y + 9, 7, 2)}<circle cx="${x + 2}" cy="${y + 5}" r="5.5" fill="#9a5f33"/><circle cx="${x}" cy="${y + 3.5}" r="2" fill="#c98a55"/><circle cx="${x - 7}" cy="${y + 8}" r="3.2" fill="#a86a3c"/>`);
      m.push(`<path d="M${x - 10} ${y - 10} h14 v-6 h-14z" fill="#6b5a3a"/><path d="M${x - 12} ${y - 16} l9 -8 l9 8z" fill="#4a3a22"/>`);
    }
  } else if (t === 'glacier') {
    if (theme === 'classic') {
      // ødemark: sanddyner og stein
      m.push(`<path d="M${x - 36} ${y + 10} Q${x - 18} ${y - 12} ${x} ${y + 8} Q${x + 18} ${y - 18} ${x + 36} ${y + 6} V${y + 24} H${x - 36}Z" fill="#d9bf7c"/><path d="M${x - 18} ${y - 2} Q${x - 10} ${y + 6} ${x} ${y + 8} L${x - 18} ${y + 8}Z" fill="#c2a35c" opacity=".7"/><path d="M${x + 18} ${y - 6} Q${x + 28} ${y} ${x + 36} ${y + 6} H${x + 18}Z" fill="#c2a35c" opacity=".7"/>`);
      m.push(`${ell(x + 6, y - 14, 10, 3)}<path d="M${x - 4} ${y - 14} l4 -10 l10 -2 l6 8 l-2 4z" fill="#b0a58d"/><path d="M${x + 10} ${y - 26} l6 8 l-2 4 l-8 0z" fill="#857a63"/>`);
    } else {
      m.push(peak(x - 10, y + 16, 28, 36, '#ffffff', '#a9c9dc', false), peak(x + 16, y + 18, 20, 26, '#f4fbff', '#9cc0d6', false));
      m.push(`<path d="M${x - 30} ${y + 18} Q${x} ${y + 8} ${x + 34} ${y + 20}" stroke="#bfe0f0" stroke-width="3" fill="none"/>`);
    }
  } else if (t === 'fog') {
    m.push(`<text x="${x}" y="${y + 10}" text-anchor="middle" font-size="30" fill="#8fa3b8">?</text>`);
  }
  return m.join('');
}

// tallbrikke: rund skive med tykkelse og skygge
export function token(x, y, n, dotsN) {
  const red = n === 6 || n === 8;
  const col = red ? '#b3261e' : '#2a2116';
  const o = [`<ellipse cx="${x + 2}" cy="${y + 5}" rx="17" ry="15" fill="#000" opacity=".35"/>`,
    `<circle cx="${x}" cy="${y + 2.5}" r="16.5" fill="#a48b5a"/>`,
    `<circle cx="${x}" cy="${y}" r="16.5" fill="url(#gToken)" stroke="#8a7244" stroke-width="1.2"/>`,
    `<text x="${x}" y="${y + 6}" text-anchor="middle" font-size="${red ? 19 : 17}" font-weight="800" fill="${col}" font-family="Georgia, serif">${n}</text>`];
  for (let i = 0; i < dotsN; i++) o.push(`<circle cx="${x - (dotsN - 1) * 2.6 + i * 5.2}" cy="${y + 11}" r="1.6" fill="${col}"/>`);
  return o.join('');
}

// ---------- brikker ----------
export const houseD = (x, y, c) => {
  const f = c, side = shade(c, -0.35), roofL = shade(c, -0.15), roofD = shade(c, -0.5);
  return `<g filter="url(#shadow)"><path d="M${x - 10} ${y + 9} V${y - 1} H${x + 4} V${y + 9}Z" fill="${f}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x + 4} ${y + 9} V${y - 1} L${x + 11} ${y - 5} V${y + 5}Z" fill="${side}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x - 12} ${y - 0.5} L${x - 3} ${y - 12} L${x + 6} ${y - 0.5}Z" fill="${roofL}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x - 3} ${y - 12} L${x + 4} ${y - 16} L${x + 13} ${y - 5} L${x + 6} ${y - 0.5}Z" fill="${roofD}" stroke="#111" stroke-width="1.2"/>
  <rect x="${x - 5}" y="${y + 2}" width="4" height="7" fill="${shade(c, -0.6)}"/></g>`;
};
export const townD = (x, y, c) => {
  const f = c, side = shade(c, -0.35), top = shade(c, 0.25), dark = shade(c, -0.55);
  return `<g filter="url(#shadow)">
  <path d="M${x - 15} ${y + 11} V${y - 2} H${x + 3} V${y + 11}Z" fill="${f}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x + 3} ${y + 11} V${y - 2} L${x + 9} ${y - 6} V${y + 7}Z" fill="${side}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x - 17} ${y - 1.5} L${x - 6} ${y - 11} L${x + 5} ${y - 1.5}Z" fill="${shade(c, -0.15)}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x - 6} ${y - 11} L${x} ${y - 15} L${x + 11} ${y - 5.5} L${x + 5} ${y - 1.5}Z" fill="${dark}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x + 3} ${y + 11} V${y - 18} H${x + 12} V${y + 11}Z" fill="${f}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x + 12} ${y + 11} V${y - 18} L${x + 17} ${y - 21} V${y + 8}Z" fill="${side}" stroke="#111" stroke-width="1.2"/>
  <path d="M${x + 3} ${y - 18} L${x + 8} ${y - 21} H${x + 17} L${x + 12} ${y - 18}Z" fill="${top}" stroke="#111" stroke-width="1"/>
  <path d="M${x + 3} ${y - 18} v-3 h2.5 v3 m1.5 0 v-3 h2.5 v3" fill="${f}" stroke="#111" stroke-width=".8"/>
  <rect x="${x - 10}" y="${y + 3}" width="5" height="8" rx="2.5" fill="${shade(c, -0.65)}"/><rect x="${x + 6}" y="${y - 10}" width="3" height="5" fill="${shade(c, -0.65)}"/></g>`;
};
export const shipD = (x, y, ang, c) =>
  `<g transform="translate(${x} ${y}) rotate(${ang})" filter="url(#shadow)"><path d="M-15 0 H15 L9 8 H-9Z" fill="${shade(c, -0.15)}" stroke="#111" stroke-width="1.2"/><path d="M-15 0 H15 L13 3 H-13Z" fill="${shade(c, 0.2)}"/><path d="M0 0 V-18" stroke="#5b3a1c" stroke-width="1.8"/><path d="M1 -17 Q11 -9 1 -2Z" fill="#f6f1e2" stroke="#999" stroke-width=".8"/><path d="M-1 -15 Q-8 -9 -1 -3Z" fill="#e3dccb" stroke="#999" stroke-width=".8"/></g>`;

export function roadD(sx, sy, ex, ey, c) {
  return `<line x1="${sx}" y1="${sy + 3}" x2="${ex}" y2="${ey + 3}" stroke="#000" stroke-opacity=".45" stroke-width="10" stroke-linecap="round"/>
  <line x1="${sx}" y1="${sy + 1.5}" x2="${ex}" y2="${ey + 1.5}" stroke="${shade(c, -0.5)}" stroke-width="10" stroke-linecap="round"/>
  <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="7.5" stroke-linecap="round"/>
  <line x1="${sx}" y1="${sy - 1.6}" x2="${ex}" y2="${ey - 1.6}" stroke="${shade(c, 0.45)}" stroke-width="1.8" stroke-linecap="round" opacity=".85"/>`;
}

export function robberD(theme, x, y) {
  if (theme === 'classic') {
    // banditt med hette
    return `<g transform="translate(${x} ${y})" filter="url(#shadow)"><ellipse cx="2" cy="16" rx="13" ry="4" fill="#000" opacity=".35"/>
    <path d="M-11 15 Q-12 -2 0 -6 Q12 -2 11 15Z" fill="#2e2e33"/><path d="M0 -6 Q12 -2 11 15 H3 Q6 2 0 -6Z" fill="#1a1a1e"/>
    <circle cx="0" cy="-12" r="8" fill="#3a3a40"/><path d="M-8 -12 Q-8 -22 0 -22 Q8 -22 8 -12 Q4 -17 0 -16 Q-4 -17 -8 -12Z" fill="#26262b"/>
    <ellipse cx="0" cy="-10" rx="5" ry="3.5" fill="#111"/><circle cx="-2" cy="-10.5" r="1" fill="#ffd84a"/><circle cx="2" cy="-10.5" r="1" fill="#ffd84a"/></g>`;
  }
  return `<g transform="translate(${x} ${y - 4})" filter="url(#shadow)"><ellipse cx="2" cy="20" rx="14" ry="4" fill="#000" opacity=".35"/>
  <ellipse cx="0" cy="12" rx="13" ry="9" fill="#3b4a2f"/><path d="M0 3 Q13 4 13 12 Q10 20 0 21Z" fill="#2a3621"/>
  <circle r="12" fill="#6a8250" stroke="#222" stroke-width="1.3"/><path d="M4 -11 A12 12 0 0 1 4 11 A14 14 0 0 0 4 -11Z" fill="#4d5e3a"/><circle cx="-4" cy="-4" r="4" fill="#87a066" opacity=".6"/>
  <ellipse cx="0" cy="3" rx="4" ry="6" fill="#4d5e3a"/><circle cx="-5" cy="-3" r="2" fill="#ff5"/><circle cx="5" cy="-3" r="2" fill="#ff5"/><path d="M-11 -6 L-17 -16 M11 -6 L17 -16" stroke="#222" stroke-width="2.2"/></g>`;
}
