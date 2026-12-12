// Fjordheim – datamaskinspillere (lett / middels / vanskelig)
import { RES, TILE, isLand, geometry } from './board.js';
import * as E from './engine.js';

export const LEVELS = { easy: 'Lett', normal: 'Middels', hard: 'Vanskelig' };
export const AI_NAMES = ['Sigrid', 'Torstein', 'Ragna', 'Halvard', 'Ingrid', 'Eirik', 'Solveig', 'Bjørn'];

const PIPS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const total = (res) => RES.reduce((t, r) => t + res[r], 0);
const has = (res, cost) => Object.entries(cost).every(([r, n]) => res[r] >= n);

export const isAi = (s, p) => !!(s.players[p] && s.players[p].ai);

// Hvor mye produserer hver ressurs for spilleren nå?
function production(s, p) {
  const g = geometry(s.tiles);
  const out = Object.fromEntries(RES.map((r) => [r, 0]));
  for (const [vi, b] of Object.entries(s.buildings)) {
    if (b.p !== p) continue;
    for (const h of g.verts[vi].hexes) {
      const t = s.tiles[h];
      const r = TILE[t.t].res;
      if (r && h !== s.troll) out[r] += (PIPS[t.n] || 0) * (b.k === 'town' ? 2 : 1);
    }
  }
  return out;
}

function vertScore(s, p, vi, level) {
  const g = geometry(s.tiles);
  const prod = production(s, p);
  let score = 0;
  const seen = new Set();
  for (const h of g.verts[vi].hexes) {
    const t = s.tiles[h];
    if (t.t === 'fog') { score += 1.5; continue; }
    const r = TILE[t.t].res;
    if (!r) continue;
    let v = PIPS[t.n] || 0;
    if (level === 'hard') {
      if (prod[r] === 0) v *= 1.5; // mangler ressursen
      if (!seen.has(r)) v += 1;
      if (r === 'iron' || r === 'grain') v *= 1.1;
    }
    if (h === s.troll) v *= 0.4;
    seen.add(r);
    score += v;
  }
  if (level !== 'easy') {
    for (const hb of s.harbours) {
      const e = g.edges[hb.e];
      if (e.a === vi || e.b === vi) score += hb.k === '3' ? 1.5 : prod[hb.k] >= 4 ? 3 : 1;
    }
  }
  return score;
}

function pick(list, scoreFn, level) {
  if (!list.length) return null;
  const scored = list.map((x) => ({ x, v: scoreFn(x) + (level === 'easy' ? Math.random() * 8 : level === 'normal' ? Math.random() * 2 : 0) }));
  scored.sort((a, b) => b.v - a.v);
  if (level === 'easy' && Math.random() < 0.3) return rnd(scored.slice(0, Math.max(1, Math.ceil(scored.length / 2)))).x;
  return scored[0].x;
}

// Ledige gårdsplasser (avstandsregel) uavhengig av vei – for planlegging
function openVerts(s) {
  const g = geometry(s.tiles);
  return g.verts.map((_, i) => i).filter((vi) =>
    !s.buildings[vi] && g.verts[vi].hexes.some((h) => isLand(s.tiles[h].t)) && !g.verts[vi].adj.some((a) => s.buildings[a]));
}

// Velg sti/skip som leder mot beste ledige plass
function roadToward(s, p, kind, level) {
  const g = geometry(s.tiles);
  const spots = E.validSpots(s, p, kind);
  if (!spots.length) return null;
  const open = new Set(openVerts(s));
  const value = (vi, depth) => {
    let best = open.has(vi) ? vertScore(s, p, vi, level) : 0;
    if (depth > 0) for (const a of g.verts[vi].adj) best = Math.max(best, value(a, depth - 1) * 0.7);
    return best;
  };
  return pick(spots, (ei) => {
    const e = g.edges[ei];
    const far = [e.a, e.b].find((v) => !(s.buildings[v] && s.buildings[v].p === p) && !g.verts[v].edges.some((x) => x !== ei && s.roads[x] && s.roads[x].p === p)) ?? e.b;
    let v = value(far, 2);
    if (e.hexes.some((h) => s.tiles[h].t === 'fog')) v += 4; // utforsk
    return v;
  }, level);
}

// Hva sparer AI-en til?
function goal(s, p) {
  const pl = s.players[p];
  const g = geometry(s.tiles);
  const farms = Object.values(s.buildings).filter((b) => b.p === p && b.k === 'farm').length;
  const canFarm = E.validSpots(s, p, 'farm').length > 0 && pl.left.farm > 0;
  if (farms > 0 && pl.left.town > 0 && (pl.res.iron >= 2 || pl.res.grain >= 2 || !canFarm)) return 'town';
  if (canFarm) return 'farm';
  if (pl.left.path > 0 && E.validSpots(s, p, 'path').length && openVerts(s).length) return 'path';
  void g;
  return 'card';
}

function needs(s, p, kind) {
  const pl = s.players[p];
  const cost = E.COST[kind] || {};
  const miss = {};
  for (const [r, n] of Object.entries(cost)) if (pl.res[r] < n) miss[r] = n - pl.res[r];
  return miss;
}

function surplus(s, p, kind) {
  const pl = s.players[p];
  const cost = E.COST[kind] || {};
  const out = {};
  for (const r of RES) { const keep = cost[r] || 0; if (pl.res[r] > keep) out[r] = pl.res[r] - keep; }
  return out;
}

function leader(s, p) {
  let best = -1, bp = -1;
  s.players.forEach((_, i) => { if (i !== p) { const v = E.points(s, i, false); if (v > best) { best = v; bp = i; } } });
  return bp;
}

function trollTile(s, p, level) {
  const g = geometry(s.tiles);
  const spots = E.validSpots(s, p, 'troll');
  const lead = leader(s, p);
  return pick(spots, (ti) => {
    let v = 0;
    for (const vi of g.hexVerts[ti]) {
      const b = s.buildings[vi];
      if (!b) continue;
      if (b.p === p) { v -= 20; continue; }
      const w = (b.k === 'town' ? 2 : 1) * (PIPS[s.tiles[ti].n] || 0);
      v += w * (level === 'hard' && b.p === lead ? 1.6 : 1);
      if (E.resCount(s.players[b.p].res) > 0) v += 1;
    }
    return v;
  }, level);
}

function discardFor(s, p) {
  const pl = s.players[p];
  let n = s.discard[p];
  const res = Object.fromEntries(RES.map((r) => [r, 0]));
  const left = { ...pl.res };
  const want = E.COST[goal(s, p)] || {};
  while (n > 0) {
    // kast det det er mest av, men behold det målet trenger
    const r = RES.filter((x) => left[x] > 0).sort((a, b) => (left[b] - (want[b] || 0)) - (left[a] - (want[a] || 0)))[0];
    left[r]--; res[r]++; n--;
  }
  return res;
}

// Skal AI-en godta et tilbud?
function judgeOffer(s, p, level) {
  const t = s.trade;
  const pl = s.players[p];
  if (!has(pl.res, t.get)) return false;
  if (level === 'easy') return Math.random() < 0.35;
  if (E.points(s, t.from, false) >= s.opts.vp - 2) return false; // hjelp ikke lederen å vinne
  const gl = goal(s, p);
  const miss = needs(s, p, gl);
  const sur = surplus(s, p, gl);
  const gain = Object.entries(t.give).reduce((v, [r, n]) => v + (miss[r] ? Math.min(n, miss[r]) * 2 : n * 0.6), 0);
  const cost = Object.entries(t.get).reduce((v, [r, n]) => v + (sur[r] >= n ? n * 0.6 : n * 2), 0);
  return gain >= cost + (level === 'hard' ? 0.3 : 0);
}

// Hovedfunksjon: returnerer { a: handling } eller { wait: ms } eller null
export function decide(s, memo) {
  if (s.phase === 'over') return null;
  // 1) Kaste kort ved 7
  if (s.phase === 'discard') {
    const p = Object.keys(s.discard).map(Number).find((q) => isAi(s, q));
    if (p !== undefined) return { a: { type: 'discard', pid: p, res: discardFor(s, p) } };
    return null;
  }
  // 2) Svar på handel
  if (s.trade) {
    const t = s.trade;
    const pending = s.players.map((_, i) => i).filter((i) => i !== t.from && isAi(s, i) && !t.ok.includes(i) && !t.no.includes(i));
    if (pending.length) {
      const q = pending[0];
      return { a: { type: 'respond', pid: q, accept: judgeOffer(s, q, s.players[q].ai) } };
    }
    if (isAi(s, t.from)) {
      if (t.ok.length) return { a: { type: 'confirm', pid: t.from, with: t.ok[0] } };
      const waitingHumans = s.players.some((_, i) => i !== t.from && !isAi(s, i) && !t.ok.includes(i) && !t.no.includes(i));
      if (waitingHumans && (memo.waits = (memo.waits || 0) + 1) < 10) return { wait: 1500 };
      memo.waits = 0;
      return { a: { type: 'cancelTrade', pid: t.from } };
    }
    return null;
  }
  const p = E.currentActor(s);
  if (!isAi(s, p)) return null;
  const level = s.players[p].ai;
  const pl = s.players[p];
  const g = geometry(s.tiles);
  const key = s.turn + ':' + s.round + ':' + s.phase;
  if (memo.key !== s.turn + ':' + s.round) { memo.key = s.turn + ':' + s.round; memo.bank = 0; memo.offers = 0; memo.lazy = Math.random(); }
  void key;

  if (s.phase === 'setup') {
    if (s.setup.need === 'farm') {
      const spots = E.validSpots(s, p, 'farm');
      return { a: { type: 'build', pid: p, kind: 'farm', at: pick(spots, (vi) => vertScore(s, p, vi, level), level) } };
    }
    let kind = 'path';
    if (!E.validSpots(s, p, 'path').length) kind = 'ship';
    const at = roadToward(s, p, kind, level) ?? E.validSpots(s, p, kind)[0];
    return { a: { type: 'build', pid: p, kind, at } };
  }
  if (s.phase === 'roll') {
    const trollOnMe = g.hexVerts[s.troll].some((vi) => s.buildings[vi]?.p === p);
    if (level !== 'easy' && !s.played && pl.cards.includes('shield') && trollOnMe) return { a: { type: 'playCard', pid: p, card: 'shield' } };
    return { a: { type: 'roll', pid: p } };
  }
  if (s.phase === 'troll') return { a: { type: 'moveTroll', pid: p, tile: trollTile(s, p, level) } };
  if (s.phase === 'steal') {
    const t = E.stealTargets(s, p);
    const lead = leader(s, p);
    const victim = level === 'easy' ? rnd(t) : t.includes(lead) && level === 'hard' ? lead : t.sort((a, b) => E.resCount(s.players[b].res) - E.resCount(s.players[a].res))[0];
    return { a: { type: 'steal', pid: p, victim } };
  }
  if (s.phase === 'roadbuild') {
    for (const kind of ['path', 'ship']) {
      if (kind === 'ship' && !s.opts.sea) continue;
      const at = roadToward(s, p, kind, level);
      if (at !== null && at !== undefined) return { a: { type: 'build', pid: p, kind, at } };
    }
    return { a: { type: 'endRoadbuild', pid: p } };
  }
  if (s.phase !== 'main') return null;

  // ---- hovedfase ----
  if (level === 'easy' && memo.lazy < 0.25) return { a: { type: 'endTurn', pid: p } };
  const gl = goal(s, p);
  // spill kort
  if (!s.played) {
    const cards = pl.cards;
    const trollOnMe = g.hexVerts[s.troll].some((vi) => s.buildings[vi]?.p === p);
    if (cards.includes('shield') && (trollOnMe || (level === 'hard' && pl.shields >= 2 && s.army.p !== p))) return { a: { type: 'playCard', pid: p, card: 'shield' } };
    if (cards.includes('harvest')) {
      const miss = Object.entries(needs(s, p, gl)).flatMap(([r, n]) => Array(n).fill(r));
      const r1 = miss[0] || rnd(RES), r2 = miss[1] || r1;
      return { a: { type: 'playCard', pid: p, card: 'harvest', r1, r2 } };
    }
    if (cards.includes('claim') && level !== 'easy') {
      const best = RES.map((r) => ({ r, n: s.players.reduce((t, o, i) => t + (i === p ? 0 : o.res[r]), 0) })).sort((a, b) => b.n - a.n)[0];
      if (best.n >= 3) return { a: { type: 'playCard', pid: p, card: 'claim', r1: best.r } };
    }
    if (cards.includes('bridge') && E.validSpots(s, p, 'path').length && pl.left.path >= 2) return { a: { type: 'playCard', pid: p, card: 'bridge' } };
  }
  // bygg
  if (has(pl.res, E.COST.town) && pl.left.town > 0) {
    const towns = E.validSpots(s, p, 'town');
    if (towns.length) return { a: { type: 'build', pid: p, kind: 'town', at: pick(towns, (vi) => vertScore(s, p, vi, level), level) } };
  }
  if (has(pl.res, E.COST.farm) && pl.left.farm > 0) {
    const farms = E.validSpots(s, p, 'farm');
    if (farms.length) return { a: { type: 'build', pid: p, kind: 'farm', at: pick(farms, (vi) => vertScore(s, p, vi, level), level) } };
  }
  const roadsOk = gl === 'path' || (level === 'hard' && total(pl.res) >= 6) || total(pl.res) > 7;
  if (roadsOk && has(pl.res, E.COST.path) && pl.left.path > 0) {
    const at = roadToward(s, p, 'path', level);
    if (at !== null && at !== undefined && !(gl === 'farm' && E.validSpots(s, p, 'farm').length)) return { a: { type: 'build', pid: p, kind: 'path', at } };
  }
  if (s.opts.sea && has(pl.res, E.COST.ship) && pl.left.ship > 0 && (gl === 'path' || gl === 'card' || total(pl.res) > 7)) {
    const at = roadToward(s, p, 'ship', level);
    if (at !== null && at !== undefined) return { a: { type: 'build', pid: p, kind: 'ship', at } };
  }
  if (has(pl.res, E.COST.card) && s.deck.length && (gl === 'card' || total(pl.res) > 7 || (level === 'hard' && !Object.keys(needs(s, p, gl)).length === false && Math.random() < 0.3))) {
    return { a: { type: 'buyCard', pid: p } };
  }
  // handel med banken
  const miss = needs(s, p, gl);
  if (Object.keys(miss).length && memo.bank < 4) {
    const sur = surplus(s, p, gl);
    for (const r of RES) {
      const rate = E.bankRate(s, p, r);
      if ((sur[r] || 0) >= rate) {
        memo.bank++;
        const want = Object.keys(miss)[0];
        return { a: { type: 'bankTrade', pid: p, give: r, get: want } };
      }
    }
  }
  // tilby handel til andre spillere
  if (level !== 'easy' && Object.keys(miss).length && memo.offers < 1) {
    const sur = surplus(s, p, gl);
    const give = Object.keys(sur).sort((a, b) => sur[b] - sur[a])[0];
    if (give) {
      memo.offers++;
      memo.waits = 0;
      const want = Object.keys(miss)[0];
      return { a: { type: 'offer', pid: p, give: { [give]: 1 }, get: { [want]: 1 } } };
    }
  }
  return { a: { type: 'endTurn', pid: p } };
}
