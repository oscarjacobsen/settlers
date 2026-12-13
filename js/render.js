// Fjordheim – tegner brettet som SVG
import { geometry, hexCenter, hexCorner, TILE, RES_ICON, isLand } from './board.js';
import { COST } from './engine.js';
import { theme, W } from './theme.js';
import { defs, motif, token, tileFill, sideColor, DEPTH, houseD, townD, shipD, roadD, robberD } from './art.js';

export const S = 60; // hex-størrelse i SVG-enheter
const NS = 'http://www.w3.org/2000/svg';

function dots(n) {
  return { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 }[n] || 0;
}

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
  const rows = [['path', W.path[0], '0 p'], ['farm', W.farm[0], '1 p'], ['town', 'Borg', '2 p'], ['card', W.cardShort, ''], ...(s.opts.sea ? [['ship', 'Skip', '0 p']] : [])];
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
  o.push(`<line x1="8" x2="${w - 8}" y1="${h - 24}" y2="${h - 24}" stroke="#c9b68a"/><text x="10" y="${h - 8}" font-size="11.5" fill="#2a2010">📜 ${W.cardShort} igjen: <tspan font-weight="800">${s.deck.length}</tspan></text></g>`);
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
  const out = [defs(theme)];
  if (trays) out.push(costCard(s, minX - padX + 12, maxY + padY - 12));
  if (trays) out.push(drawTrays(s, (minX + maxX) / 2, (minY + maxY) / 2, (maxX - minX) / 2 + S * 1.1 + 125, (maxY - minY) / 2 + S * 1.1 + 68, hl.me));
  const V = (vi) => ({ x: g.verts[vi].x * S, y: g.verts[vi].y * S });

  // sjø først, så landets tykkelse (med skygge på havet), så toppflatene
  const hexPts = (c, dy = 0, k = 1) => [0, 1, 2, 3, 4, 5].map((i) => hexCorner(c, i, S * k)).map((p) => `${p.x.toFixed(1)},${(p.y + dy).toFixed(1)}`).join(' ');
  s.tiles.forEach((t) => {
    if (isLand(t.t)) return;
    const c = hexCenter(t.q, t.r, S);
    out.push(`<polygon points="${hexPts(c)}" fill="${tileFill(theme, t.t)}" stroke="#163d5a" stroke-width="1"/>${t.t === 'sea' ? `<polygon points="${hexPts(c)}" fill="url(#pWave)"/>` : ''}`);
  });
  out.push('<g filter="url(#island)">');
  s.tiles.forEach((t) => {
    if (!isLand(t.t)) return;
    const c = hexCenter(t.q, t.r, S);
    out.push(`<polygon points="${hexPts(c, DEPTH)}" fill="${sideColor(theme, t.t)}" stroke="${sideColor(theme, t.t)}" stroke-width="2"/>`);
  });
  out.push('</g>');
  const order = s.tiles.map((t, i) => i).sort((a, b) => s.tiles[a].r - s.tiles[b].r);
  for (const ti of order) {
    const t = s.tiles[ti];
    const c = hexCenter(t.q, t.r, S);
    const land = isLand(t.t);
    const hot = hl.hot && hl.hot.tiles.includes(ti);
    const cls = (hl.tiles && hl.tiles.includes(ti) ? 'hex pick' : 'hex') + (hot ? (ti === s.troll ? ' hot blocked' : ' hot') : '');
    out.push(`<g class="${cls}" data-tile="${ti}" ${hot ? `style="--hd:-${hl.hot.elapsed}ms"` : ''}>`);
    if (land) {
      out.push(`<polygon class="top" points="${hexPts(c)}" fill="${tileFill(theme, t.t)}" stroke="#2a2418" stroke-opacity=".55" stroke-width="1.5"/>${motif(theme, t.t, c.x, c.y)}<polygon points="${hexPts(c)}" fill="url(#gShine)" pointer-events="none"/><polygon points="${hexPts(c, 0, 0.94)}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2" pointer-events="none"/>`);
    } else {
      out.push(`<polygon class="top" points="${hexPts(c)}" fill="transparent" stroke="none"/>${motif(theme, t.t, c.x, c.y)}`);
    }
    if (t.n) out.push(token(c.x, c.y + 20, t.n, dots(t.n)));
    out.push('</g>');
  }

  // havner
  for (const h of s.harbours) {
    const e = g.edges[h.e];
    const a = V(e.a), b = V(e.b);
    const sea = e.hexes.map((i) => s.tiles[i]).find((t) => !isLand(t.t)) || s.tiles[e.hexes[0]];
    const c = hexCenter(sea.q, sea.r, S);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const hx = mx + (c.x - mx) * 0.55, hy = my + (c.y - my) * 0.55;
    for (const q of [a, b]) out.push(`<line x1="${q.x}" y1="${q.y + 3}" x2="${hx}" y2="${hy + 3}" stroke="#000" stroke-opacity=".35" stroke-width="7"/><line x1="${q.x}" y1="${q.y}" x2="${hx}" y2="${hy}" stroke="#6b4a26" stroke-width="7"/><line x1="${q.x}" y1="${q.y}" x2="${hx}" y2="${hy}" stroke="#b78a52" stroke-width="4" stroke-dasharray="3 1.5"/>`);
    out.push(`<ellipse cx="${hx + 2}" cy="${hy + 5}" rx="16" ry="14" fill="#000" opacity=".35"/><circle cx="${hx}" cy="${hy + 2.5}" r="15.5" fill="#8b6b3a"/><circle cx="${hx}" cy="${hy}" r="15.5" fill="url(#gToken)" stroke="#8b6b3a" stroke-width="1.5"/>`);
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
      out.push(roadD(sx, sy, ex, ey, c));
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
    out.push(robberD(theme, c.x, c.y - 14));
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
        out.push(roadD(sx, sy, ex, ey, gh.color));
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
