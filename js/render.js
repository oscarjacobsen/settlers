// Fjordheim – tegner brettet som SVG
import { geometry, hexCenter, hexCorner, TILE, RES_ICON, isLand } from './board.js';
import { COST } from './engine.js';

const S = 60; // hex-størrelse i SVG-enheter
const NS = 'http://www.w3.org/2000/svg';

const FILL = {
  forest: '#2e6b3a', hills: '#9a8a78', field: '#d9b84a', fjord: '#4f9fb5',
  bog: '#6b5a3a', glacier: '#e6f1f7', sea: '#1d4f73', fog: '#3d4a57',
};

const DEFS = `
<defs>
  <radialGradient id="gSea" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#25618a"/><stop offset="1" stop-color="#143a57"/></radialGradient>
  <pattern id="pFog" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#3d4a57"/><path d="M0 8 Q4 4 8 8 T16 8" stroke="#56677a" fill="none" stroke-width="2"/></pattern>
  <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity=".5"/></filter>
</defs>`;

// Små motiver per felttype (egen grafikk)
function motif(t, x, y) {
  const m = [];
  if (t === 'forest') {
    for (const [dx, dy, s] of [[-22, -8, 1], [0, -20, 1.1], [20, -6, 0.95], [-8, 10, 0.9], [14, 14, 0.85]])
      m.push(`<g transform="translate(${x + dx} ${y + dy}) scale(${s})"><rect x="-2" y="6" width="4" height="7" fill="#5a3b1e"/><path d="M0 -14 L10 6 L-10 6Z" fill="#1d4f2a"/><path d="M0 -20 L8 -2 L-8 -2Z" fill="#2c7a3f"/></g>`);
  } else if (t === 'hills') {
    m.push(`<path d="M${x - 32} ${y + 14} L${x - 14} ${y - 12} L${x} ${y + 14}Z" fill="#7b6d5e"/><path d="M${x - 8} ${y + 14} L${x + 12} ${y - 22} L${x + 32} ${y + 14}Z" fill="#6c5f52"/><path d="M${x + 12} ${y - 22} L${x + 5} ${y - 9} L${x + 19} ${y - 9}Z" fill="#c8bfb3"/>`);
  } else if (t === 'field') {
    for (let i = -2; i <= 2; i++) m.push(`<path d="M${x - 30} ${y + i * 9} Q${x - 15} ${y + i * 9 - 5} ${x} ${y + i * 9} T${x + 30} ${y + i * 9}" stroke="#b08f2a" stroke-width="3" fill="none"/>`);
  } else if (t === 'fjord') {
    m.push(`<path d="M${x - 34} ${y + 6} Q${x - 17} ${y - 4} ${x} ${y + 6} T${x + 34} ${y + 6}" stroke="#bfe3ee" stroke-width="2.5" fill="none"/>`);
    m.push(`<g transform="translate(${x} ${y - 12})"><ellipse rx="12" ry="6" fill="#dfe9ee"/><path d="M10 0 L20 -7 L20 7Z" fill="#dfe9ee"/><circle cx="-6" cy="-1" r="1.5" fill="#234"/></g>`);
    m.push(`<rect x="${x - 26}" y="${y + 12}" width="16" height="10" fill="#8b5a2b"/><path d="M${x - 28} ${y + 12} L${x - 18} ${y + 4} L${x - 8} ${y + 12}Z" fill="#a33"/>`);
  } else if (t === 'bog') {
    m.push(`<ellipse cx="${x}" cy="${y + 6}" rx="26" ry="10" fill="#4a3d25"/>`);
    for (const dx of [-20, -12, 14, 22]) m.push(`<path d="M${x + dx} ${y + 6} l-3 -18 M${x + dx} ${y + 6} l3 -16" stroke="#a4a050" stroke-width="2"/>`);
    m.push(`<circle cx="${x + 2}" cy="${y + 6}" r="5" fill="#8a5a3a"/><circle cx="${x - 6}" cy="${y + 8}" r="3" fill="#a06a40"/>`);
  } else if (t === 'glacier') {
    m.push(`<path d="M${x - 30} ${y + 14} L${x - 10} ${y - 18} L${x + 4} ${y} L${x + 14} ${y - 12} L${x + 30} ${y + 14}Z" fill="#cde4f0" stroke="#9cc3d8" stroke-width="2"/>`);
  } else if (t === 'fog') {
    m.push(`<text x="${x}" y="${y + 10}" text-anchor="middle" font-size="30" fill="#8fa3b8">?</text>`);
  }
  return m.join('');
}

function dots(n) {
  return { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 }[n] || 0;
}

const houseD = (x, y, c) =>
  `<g filter="url(#shadow)"><path d="M${x - 9} ${y + 8} V${y - 2} L${x} ${y - 11} L${x + 9} ${y - 2} V${y + 8}Z" fill="${c}" stroke="#111" stroke-width="1.6"/></g>`;
const townD = (x, y, c) =>
  `<g filter="url(#shadow)"><path d="M${x - 14} ${y + 10} V${y - 2} L${x - 6} ${y - 9} L${x + 2} ${y - 2} V${y - 6} H${x + 6} V${y - 16} L${x + 10} ${y - 20} L${x + 14} ${y - 16} V${y + 10}Z" fill="${c}" stroke="#111" stroke-width="1.6"/></g>`;
const shipD = (x, y, ang, c) =>
  `<g transform="translate(${x} ${y}) rotate(${ang})" filter="url(#shadow)"><path d="M-14 0 H14 L9 7 H-9Z" fill="${c}" stroke="#111" stroke-width="1.4"/><path d="M0 0 V-16 L10 -4Z" fill="#eee" stroke="#111" stroke-width="1"/></g>`;
const trollD = (x, y) =>
  `<g transform="translate(${x} ${y - 4})" filter="url(#shadow)"><ellipse cx="0" cy="14" rx="13" ry="9" fill="#3b4a2f"/><circle r="12" fill="#5c7046" stroke="#222" stroke-width="1.5"/><ellipse cx="0" cy="3" rx="4" ry="6" fill="#4d5e3a"/><circle cx="-5" cy="-3" r="2" fill="#ff5"/><circle cx="5" cy="-3" r="2" fill="#ff5"/><path d="M-11 -6 L-17 -16 M11 -6 L17 -16" stroke="#222" stroke-width="2"/></g>`;

// Brikker som er igjen, lagt ut rundt brettet for hver spiller
function drawTrays(s, cx, cy, rx, ry, me) {
  const n = s.players.length;
  const out = [];
  // start nederst (egen spiller nederst når den er kjent) og gå med klokka
  const base = me >= 0 && me !== undefined ? me : 0;
  for (let k = 0; k < n; k++) {
    const i = (base + k) % n;
    const p = s.players[i];
    const ang = Math.PI / 2 + (k * 2 * Math.PI) / n;
    let x = cx + rx * Math.cos(ang), y = cy + ry * Math.sin(ang);
    const c = p.color;
    const L = p.left;
    const g = [`<g class="tray" data-tray="${i}" transform="translate(${x.toFixed(0)} ${y.toFixed(0)})">`];
    const w = 230, h = s.opts.sea ? 120 : 98;
    const active = (s.phase === 'setup' ? s.setup.order[s.setup.step] : s.turn) === i;
    g.push(`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="12" fill="rgba(8,24,36,.55)" stroke="${active ? '#ffd84a' : 'rgba(255,255,255,.15)'}" stroke-width="${active ? 3 : 1.5}"/>`);
    g.push(`<text x="0" y="${-h / 2 + 15}" text-anchor="middle" font-size="13" font-weight="700" fill="#f1ead8">${esc(p.name)}</text>`);
    let row = -h / 2 + 34;
    for (let j = 0; j < L.town; j++) g.push(`<g transform="translate(${-w / 2 + 22 + j * 30} ${row}) scale(.7)">${townD(0, 0, c)}</g>`);
    for (let j = 0; j < L.farm; j++) g.push(`<g transform="translate(${-w / 2 + 132 + j * 19} ${row + 2}) scale(.7)">${houseD(0, 0, c)}</g>`);
    row += 26;
    // stier i bunter på tre
    for (let j = 0; j < L.path; j++) {
      const grp = Math.floor(j / 3), k2 = j % 3;
      const bx = -w / 2 + 14 + grp * 42, by = row + k2 * 6;
      g.push(`<rect x="${bx}" y="${by}" width="34" height="4.5" rx="1.5" fill="${c}" stroke="#111" stroke-width=".8"/>`);
    }
    if (s.opts.sea) {
      row += 30;
      g.push(`<g transform="translate(${-w / 2 + 22} ${row}) scale(.6)">${shipD(0, 0, 0, c)}</g><text x="${-w / 2 + 38}" y="${row + 4}" font-size="12" fill="#f1ead8">× ${L.ship}</text>`);
    }
    g.push('</g>');
    out.push(g.join(''));
  }
  return out.join('');
}
// Kostnadskort tegnet i brettet, nede i venstre hjørne (skaleres med kartet)
function costCard(s, x, yBottom) {
  const rows = [['path', 'Sti', '0 p'], ['farm', 'Gård', '1 p'], ['town', 'Borg', '2 p'], ['card', 'Sagakort', ''], ...(s.opts.sea ? [['ship', 'Skip', '0 p']] : [])];
  const rh = 24, w = 200, h = 30 + rows.length * rh + 24;
  const y = yBottom - h;
  const o = [`<g class="costcard" transform="translate(${x} ${y})"><rect width="${w}" height="${h}" rx="10" fill="#f2e6c8" stroke="#8b6b3a" stroke-width="2.5" opacity=".95"/>`,
    `<text x="10" y="20" font-size="14" font-weight="800" fill="#2a2010">Byggekostnader</text>`];
  rows.forEach(([k, name, vp], i) => {
    const ry = 30 + i * rh + 16;
    o.push(`<text x="10" y="${ry}" font-size="12.5" font-weight="700" fill="#2a2010">${name}</text><text x="70" y="${ry}" font-size="10" fill="#6a5530">${vp}</text>`);
    const icons = Object.entries(COST[k]).flatMap(([r, n]) => Array(n).fill(RES_ICON[r]));
    icons.forEach((ic, j) => o.push(`<text x="${92 + j * 18}" y="${ry}" font-size="13">${ic}</text>`));
  });
  o.push(`<line x1="8" x2="${w - 8}" y1="${h - 24}" y2="${h - 24}" stroke="#c9b68a"/><text x="10" y="${h - 8}" font-size="11.5" fill="#2a2010">📜 Sagakort igjen: <tspan font-weight="800">${s.deck.length}</tspan></text></g>`);
  return o.join('');
}

const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function renderBoard(svg, s, hl = {}) {
  const g = geometry(s.tiles);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of s.tiles) {
    const c = hexCenter(t.q, t.r, S);
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
  }
  const trays = hl.trays !== false;
  const padX = S * 1.1 + (trays ? 250 : 0), padY = S * 1.1 + (trays ? 130 : 0);
  svg.setAttribute('viewBox', `${minX - padX} ${minY - padY} ${maxX - minX + 2 * padX} ${maxY - minY + 2 * padY}`);
  const out = [DEFS];
  if (trays) out.push(costCard(s, minX - padX + 12, maxY + padY - 12));
  if (trays) out.push(drawTrays(s, (minX + maxX) / 2, (minY + maxY) / 2, (maxX - minX) / 2 + S * 1.1 + 125, (maxY - minY) / 2 + S * 1.1 + 68, hl.me));
  const V = (vi) => ({ x: g.verts[vi].x * S, y: g.verts[vi].y * S });

  s.tiles.forEach((t, ti) => {
    const c = hexCenter(t.q, t.r, S);
    const pts = [0, 1, 2, 3, 4, 5].map((i) => hexCorner(c, i, S)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const fill = t.t === 'sea' ? 'url(#gSea)' : t.t === 'fog' ? 'url(#pFog)' : FILL[t.t];
    const cls = (hl.tiles && hl.tiles.includes(ti) ? 'hex pick' : 'hex') + (hl.hot && hl.hot.tiles.includes(ti) ? (ti === s.troll ? ' hot blocked' : ' hot') : '');
    out.push(`<g class="${cls}" data-tile="${ti}" ${hl.hot && hl.hot.tiles.includes(ti) ? `style="--hd:-${hl.hot.elapsed}ms"` : ''}><polygon points="${pts}" fill="${fill}" stroke="${isLand(t.t) ? '#e8d9b0' : '#163d5a'}" stroke-width="${isLand(t.t) ? 3 : 1}"/>${motif(t.t, c.x, c.y)}`);
    if (t.n) {
      const red = t.n === 6 || t.n === 8;
      out.push(`<circle cx="${c.x}" cy="${c.y + 18}" r="16" fill="#f4ead2" stroke="#5a4a2a" stroke-width="1.5"/><text x="${c.x}" y="${c.y + 24}" text-anchor="middle" font-size="17" font-weight="700" fill="${red ? '#b3261e' : '#222'}">${t.n}</text>`);
      const d = dots(t.n);
      for (let i = 0; i < d; i++) out.push(`<circle cx="${c.x - (d - 1) * 2.5 + i * 5}" cy="${c.y + 29}" r="1.5" fill="${red ? '#b3261e' : '#222'}"/>`);
    }
    out.push('</g>');
  });

  // havner
  for (const h of s.harbours) {
    const e = g.edges[h.e];
    const a = V(e.a), b = V(e.b);
    const sea = e.hexes.map((i) => s.tiles[i]).find((t) => !isLand(t.t)) || s.tiles[e.hexes[0]];
    const c = hexCenter(sea.q, sea.r, S);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const hx = mx + (c.x - mx) * 0.55, hy = my + (c.y - my) * 0.55;
    out.push(`<line x1="${a.x}" y1="${a.y}" x2="${hx}" y2="${hy}" stroke="#c9a66b" stroke-width="4"/><line x1="${b.x}" y1="${b.y}" x2="${hx}" y2="${hy}" stroke="#c9a66b" stroke-width="4"/>`);
    out.push(`<circle cx="${hx}" cy="${hy}" r="15" fill="#f4ead2" stroke="#8b6b3a" stroke-width="2"/>`);
    out.push(h.k === '3'
      ? `<text x="${hx}" y="${hy + 5}" text-anchor="middle" font-size="13" font-weight="700">3:1</text>`
      : `<text x="${hx}" y="${hy + 1}" text-anchor="middle" font-size="12">${RES_ICON[h.k]}</text><text x="${hx}" y="${hy + 12}" text-anchor="middle" font-size="9" font-weight="700">2:1</text>`);
  }

  // stier og skip
  for (const [ei, r] of Object.entries(s.roads)) {
    const e = g.edges[ei], a = V(e.a), b = V(e.b);
    const c = s.players[r.p].color;
    if (r.k === 'ship') {
      const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      out.push(shipD((a.x + b.x) / 2, (a.y + b.y) / 2, ang, c));
    } else {
      const sx = a.x + (b.x - a.x) * 0.15, sy = a.y + (b.y - a.y) * 0.15, ex = a.x + (b.x - a.x) * 0.85, ey = a.y + (b.y - a.y) * 0.85;
      out.push(`<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="#111" stroke-width="11" stroke-linecap="round"/><line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="7" stroke-linecap="round"/>`);
    }
  }
  // bygninger
  for (const [vi, b] of Object.entries(s.buildings)) {
    const p = V(vi);
    out.push(b.k === 'town' ? townD(p.x, p.y, s.players[b.p].color) : houseD(p.x, p.y, s.players[b.p].color));
  }
  // troll
  if (s.troll >= 0) {
    const t = s.tiles[s.troll];
    const c = hexCenter(t.q, t.r, S);
    out.push(trollD(c.x, c.y - 14));
  }
  // foreløpig brikke (ikke låst ennå)
  if (hl.ghost) {
    const gh = hl.ghost;
    out.push('<g class="ghost">');
    if (gh.kind === 'farm' || gh.kind === 'town') {
      const p = V(gh.at);
      out.push(`<circle cx="${p.x}" cy="${p.y}" r="20" fill="none" stroke="#7CFC8A" stroke-width="3" stroke-dasharray="5 4"/>`);
      out.push(gh.kind === 'town' ? townD(p.x, p.y, gh.color) : houseD(p.x, p.y, gh.color));
    } else {
      const e = g.edges[gh.at], a = V(e.a), b = V(e.b);
      out.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#7CFC8A" stroke-width="16" stroke-linecap="round" opacity=".45"/>`);
      if (gh.kind === 'ship') out.push(shipD((a.x + b.x) / 2, (a.y + b.y) / 2, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, gh.color));
      else {
        const sx = a.x + (b.x - a.x) * 0.15, sy = a.y + (b.y - a.y) * 0.15, ex = a.x + (b.x - a.x) * 0.85, ey = a.y + (b.y - a.y) * 0.85;
        out.push(`<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="#111" stroke-width="11" stroke-linecap="round"/><line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${gh.color}" stroke-width="7" stroke-linecap="round"/>`);
      }
    }
    out.push('</g>');
  }
  // markeringer for valg
  if (hl.edges) for (const ei of hl.edges) {
    const e = g.edges[ei], a = V(e.a), b = V(e.b);
    out.push(`<line class="spot" data-edge="${ei}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`);
  }
  if (hl.verts) for (const vi of hl.verts) {
    const p = V(vi);
    out.push(`<circle class="spot" data-vert="${vi}" cx="${p.x}" cy="${p.y}" r="14" />`);
  }
  svg.innerHTML = out.join('');
}
