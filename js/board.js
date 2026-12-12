// Fjordheim – brett: geometri og generering
export const RES = ['wood', 'stone', 'grain', 'fish', 'iron'];
export const RES_NAME = { wood: 'Tømmer', stone: 'Stein', grain: 'Korn', fish: 'Fisk', iron: 'Jern' };
export const RES_ICON = { wood: '🪵', stone: '🪨', grain: '🌾', fish: '🐟', iron: '⚒️' };
export const TILE = {
  forest: { name: 'Skog', res: 'wood' },
  hills: { name: 'Steinbrudd', res: 'stone' },
  field: { name: 'Åker', res: 'grain' },
  fjord: { name: 'Fiskevær', res: 'fish' },
  bog: { name: 'Myr', res: 'iron' },
  glacier: { name: 'Isbre', res: null },
  sea: { name: 'Hav', res: null },
  fog: { name: 'Ukjent farvann', res: null },
};
export const isLand = (t) => t !== 'sea' && t !== 'fog';

const SQ3 = Math.sqrt(3);
export const hexCenter = (q, r, size = 1) => ({ x: size * SQ3 * (q + r / 2), y: size * 1.5 * r });
export const hexCorner = (c, i, size = 1) => {
  const a = (Math.PI / 180) * (60 * i - 30);
  return { x: c.x + size * Math.cos(a), y: c.y + size * Math.sin(a) };
};
const dist = (q, r) => (Math.abs(q) + Math.abs(r) + Math.abs(-q - r)) / 2;

export function hexesInRing(rad) {
  const out = [];
  for (let q = -rad; q <= rad; q++)
    for (let r = -rad; r <= rad; r++) if (dist(q, r) === rad) out.push([q, r]);
  // sorter etter vinkel så ringen går rundt
  out.sort((a, b) => {
    const ca = hexCenter(a[0], a[1]), cb = hexCenter(b[0], b[1]);
    return Math.atan2(ca.y, ca.x) - Math.atan2(cb.y, cb.x);
  });
  return out;
}
export function hexesWithin(rad) {
  const out = [];
  for (let d = 0; d <= rad; d++) out.push(...hexesInRing(d));
  return out;
}

// Geometri bygges deterministisk fra tile-listen, så alle klienter får samme id-er.
const geoCache = new WeakMap();
export function geometry(tiles) {
  if (geoCache.has(tiles)) return geoCache.get(tiles);
  const vmap = new Map(), emap = new Map();
  const verts = [], edges = [], hexVerts = [], hexEdges = [];
  const key = (p) => Math.round(p.x * 1000) + ',' + Math.round(p.y * 1000);
  tiles.forEach((t, ti) => {
    const c = hexCenter(t.q, t.r);
    const vs = [];
    for (let i = 0; i < 6; i++) {
      const p = hexCorner(c, i);
      const k = key(p);
      let vi = vmap.get(k);
      if (vi === undefined) {
        vi = verts.length;
        vmap.set(k, vi);
        verts.push({ x: p.x, y: p.y, hexes: [], edges: [], adj: [] });
      }
      verts[vi].hexes.push(ti);
      vs.push(vi);
    }
    hexVerts.push(vs);
    const es = [];
    for (let i = 0; i < 6; i++) {
      const a = vs[i], b = vs[(i + 1) % 6];
      const k = Math.min(a, b) + '-' + Math.max(a, b);
      let ei = emap.get(k);
      if (ei === undefined) {
        ei = edges.length;
        emap.set(k, ei);
        edges.push({ a, b, hexes: [] });
        verts[a].edges.push(ei);
        verts[b].edges.push(ei);
        verts[a].adj.push(b);
        verts[b].adj.push(a);
      }
      edges[ei].hexes.push(ti);
      es.push(ei);
    }
    hexEdges.push(es);
  });
  const g = { verts, edges, hexVerts, hexEdges };
  geoCache.set(tiles, g);
  return g;
}

export function shuffle(arr, rnd = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const BASE_NUMS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

function bag(spec) {
  const out = [];
  for (const [k, n] of Object.entries(spec)) for (let i = 0; i < n; i++) out.push(k);
  return out;
}

function neighbours(q, r) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]].map(([a, b]) => [q + a, r + b]);
}

// Fordel tall slik at 6 og 8 aldri ligger inntil hverandre.
function assignNumbers(tiles, idxs, nums) {
  const pos = new Map(tiles.map((t, i) => [t.q + ',' + t.r, i]));
  for (let attempt = 0; attempt < 500; attempt++) {
    shuffle(nums);
    idxs.forEach((ti, k) => (tiles[ti].n = nums[k]));
    const hot = idxs.filter((ti) => tiles[ti].n === 6 || tiles[ti].n === 8);
    const bad = hot.some((ti) =>
      neighbours(tiles[ti].q, tiles[ti].r).some(([q, r]) => {
        const j = pos.get(q + ',' + r);
        return j !== undefined && hot.includes(j);
      })
    );
    if (!bad) return;
  }
}

export function generateBoard(opts) {
  const big = opts.players > 4;
  const tiles = [];
  const homeRad = big ? 3 : 2;
  const landSpec = big
    ? { forest: 8, field: 8, fjord: 7, hills: 6, bog: 6, glacier: 2 }
    : { forest: 4, field: 4, fjord: 4, hills: 3, bog: 3, glacier: 1 };
  const land = shuffle(bag(landSpec));
  hexesWithin(homeRad).forEach(([q, r], i) => tiles.push({ q, r, t: land[i], n: 0 }));
  let nums = [...BASE_NUMS];
  if (big) nums = [...BASE_NUMS, ...BASE_NUMS].slice(0, landSpec.forest + landSpec.field + landSpec.fjord + landSpec.hills + landSpec.bog);
  const landIdx = tiles.map((t, i) => i).filter((i) => tiles[i].t !== 'glacier');
  assignNumbers(tiles, landIdx, nums.slice(0, landIdx.length));

  if (opts.sea) {
    // Havferd: sjø rundt hjemøya, så en ring med ukjent farvann og øyer, og ytterst hav.
    hexesInRing(homeRad + 1).forEach(([q, r]) => tiles.push({ q, r, t: 'sea', n: 0 }));
    const ring = hexesInRing(homeRad + 2);
    const hidden = shuffle(
      bag(big
        ? { forest: 4, field: 3, fjord: 3, hills: 4, bog: 4, sea: 12 }
        : { forest: 3, field: 3, fjord: 2, hills: 3, bog: 3, sea: 10 })
    );
    ring.forEach(([q, r], i) => tiles.push({ q, r, t: 'fog', n: 0, h: hidden[i % hidden.length] }));
    hexesInRing(homeRad + 3).forEach(([q, r]) => tiles.push({ q, r, t: 'sea', n: 0 }));
  } else {
    hexesInRing(homeRad + 1).forEach(([q, r]) => tiles.push({ q, r, t: 'sea', n: 0 }));
  }

  const harbours = placeHarbours(tiles, big ? 11 : 9);
  const troll = tiles.findIndex((t) => t.t === 'glacier');
  const fogNums = shuffle([3, 4, 5, 6, 8, 9, 10, 11, 4, 5, 9, 10, 3, 11, 2, 12, 6, 8, 5, 9]);
  return { tiles, harbours, troll, fogNums };
}

function placeHarbours(tiles, count) {
  const g = geometry(tiles);
  const coastal = [];
  g.edges.forEach((e, ei) => {
    if (e.hexes.length !== 2) return;
    const [a, b] = e.hexes.map((i) => tiles[i]);
    const homeA = isLand(a.t), homeB = isLand(b.t);
    if (homeA !== homeB && (a.t === 'sea' || b.t === 'sea')) {
      const va = g.verts[e.a], vb = g.verts[e.b];
      coastal.push({ ei, ang: Math.atan2((va.y + vb.y) / 2, (va.x + vb.x) / 2) });
    }
  });
  coastal.sort((x, y) => x.ang - y.ang);
  const kinds = shuffle(['3', '3', '3', '3', ...RES, ...(count > 9 ? ['3', 'wood'] : [])]);
  const out = [];
  const step = coastal.length / count;
  const off = Math.random() * step;
  for (let i = 0; i < count; i++) {
    const c = coastal[Math.floor(off + i * step) % coastal.length];
    out.push({ e: c.ei, k: kinds[i % kinds.length] });
  }
  return out;
}
