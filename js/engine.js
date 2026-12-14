// Fjordheim – spillmotor. Ren funksjon: apply(state, action) -> { state, error }.
import { RES, RES_NAME, TILE, isLand, geometry, generateBoard, shuffle } from './board.js';
import { CARDS, EVENTS, W, setTheme } from './theme.js';
export { CARDS, EVENTS };

export const COLORS = ['#c0392b', '#2471a3', '#f0f0f0', '#e67e22', '#27ae60', '#8e44ad'];
// Standardfarger: første menneske (vert) blå, neste menneske rød, første AI oransje; resten fordeles etter tur
export function defaultColors(ai) {
  const [red, blue, white, orange, green, purple] = COLORS;
  const human = [blue, red, white, green, purple, orange], bot = [orange, white, green, purple, red, blue];
  const used = new Set();
  const take = (list) => { const c = list.find((x) => !used.has(x)); used.add(c); return c; };
  const out = [];
  ai.forEach((a, i) => { if (!a) out[i] = take(human); });
  ai.forEach((a, i) => { if (a) out[i] = take(bot); });
  return out;
}
export const COLOR_NAMES = ['Rød', 'Blå', 'Hvit', 'Oransje', 'Grønn', 'Lilla'];

export const COST = {
  path: { wood: 1, stone: 1 },
  ship: { wood: 1, iron: 1 },
  farm: { wood: 1, stone: 1, grain: 1, fish: 1 },
  town: { grain: 2, iron: 3 },
  card: { iron: 1, grain: 1, fish: 1 },
};
export const PIECES = { path: 15, ship: 15, farm: 5, town: 4 };

const DECK = { shield: 14, rune: 5, bridge: 2, harvest: 2, claim: 2 };

const emptyRes = () => Object.fromEntries(RES.map((r) => [r, 0]));
const count = (res) => RES.reduce((s, r) => s + (res[r] || 0), 0);
const has = (res, cost) => Object.entries(cost).every(([r, n]) => (res[r] || 0) >= n);
const pay = (res, cost) => Object.entries(cost).forEach(([r, n]) => (res[r] -= n));
const gain = (res, cost) => Object.entries(cost).forEach(([r, n]) => (res[r] = (res[r] || 0) + n));
const fmt = (cost) => Object.entries(cost).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${RES_NAME[r].toLowerCase()}`).join(', ');
const randomCard = (res) => {
  const pool = RES.flatMap((r) => Array(res[r]).fill(r));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
};
const d6 = () => 1 + Math.floor(Math.random() * 6);

export function newGame({ names, sea = false, events = false, vp, ai = [], speed = 'normal', theme = 'fjordheim' }) {
  setTheme(theme);
  const n = names.length;
  const board = generateBoard({ players: n, sea });
  const deck = shuffle(Object.entries(DECK).flatMap(([k, c]) => Array(c).fill(k)));
  const first = Math.floor(Math.random() * n); // tilfeldig hvem som begynner
  const order = [...Array(n).keys()].map((i) => (first + i) % n);
  const cols = defaultColors(names.map((_, i) => ai[i] || null));
  return {
    v: 1,
    opts: { players: n, sea, events, vp: vp || (sea ? 12 : 10), speed, theme },
    players: names.map((name, i) => ({
      name, ai: ai[i] || null, color: cols[i], res: emptyRes(), cards: [], fresh: [], shields: 0,
      left: { ...PIECES },
    })),
    tiles: board.tiles, harbours: board.harbours, troll: board.troll, fogNums: board.fogNums,
    buildings: {}, roads: {},
    turn: first, phase: 'setup', round: 1, first,
    setup: { order: [...order, ...order.slice().reverse()], step: 0, need: 'farm', lastV: -1 },
    dice: null, deck, eventDeck: events ? newEventDeck() : [], event: null,
    played: false, market: false, freeRoads: 0, after: null,
    discard: {}, trade: null, longest: { p: -1, len: 0 }, army: { p: -1, n: 0 },
    log: [{ m: `${W.start} ${names[first]} begynner (trukket tilfeldig).` }], winner: -1,
  };
}

function newEventDeck() {
  return shuffle(Object.entries(EVENTS).flatMap(([k, e]) => Array(e.n).fill(k)));
}

export function points(s, p, hidden = true) {
  let v = 0;
  for (const b of Object.values(s.buildings)) if (b.p === p) v += b.k === 'town' ? 2 : 1;
  if (s.longest.p === p) v += 2;
  if (s.army.p === p) v += 2;
  if (hidden) v += [...s.players[p].cards, ...s.players[p].fresh].filter((c) => c === 'rune').length;
  return v;
}

export function currentActor(s) {
  if (s.phase === 'setup') return s.setup.order[s.setup.step];
  return s.turn;
}

// ---------- geometri-hjelpere ----------
function vertLand(s, g, vi) { return g.verts[vi].hexes.some((h) => isLand(s.tiles[h].t)); }
function edgeLand(s, g, ei) { return g.edges[ei].hexes.some((h) => isLand(s.tiles[h].t)); }
function edgeSea(s, g, ei) {
  const e = g.edges[ei];
  return e.hexes.some((h) => s.tiles[h].t === 'sea' || s.tiles[h].t === 'fog');
}

export function canPlaceFarm(s, p, vi, setup) {
  const g = geometry(s.tiles);
  if (s.buildings[vi] || !vertLand(s, g, vi)) return false;
  if (g.verts[vi].adj.some((a) => s.buildings[a])) return false;
  if (setup) return true;
  return g.verts[vi].edges.some((e) => s.roads[e] && s.roads[e].p === p);
}

function touchesOwn(s, g, p, ei, kind) {
  const e = g.edges[ei];
  for (const vi of [e.a, e.b]) {
    const b = s.buildings[vi];
    if (b && b.p === p) return true;
    if (b && b.p !== p) continue; // motstanders bygning blokkerer
    for (const oe of g.verts[vi].edges) {
      if (oe === ei) continue;
      const r = s.roads[oe];
      if (r && r.p === p && (r.k === kind || !s.opts.sea || kind === r.k)) return true;
      // overgang mellom sti og skip krever egen bygning (håndtert over)
    }
  }
  return false;
}

export function canPlaceRoad(s, p, ei, kind) {
  const g = geometry(s.tiles);
  if (s.roads[ei]) return false;
  if (kind === 'path' && !edgeLand(s, g, ei)) return false;
  if (kind === 'ship' && (!s.opts.sea || !edgeSea(s, g, ei))) return false;
  if (s.phase === 'setup') {
    const e = g.edges[ei];
    return e.a === s.setup.lastV || e.b === s.setup.lastV;
  }
  return touchesOwn(s, g, p, ei, kind);
}

export function validSpots(s, p, what) {
  const g = geometry(s.tiles);
  const setup = s.phase === 'setup';
  if (PIECES[what] && !setup && !s.players[p].left[what]) return [];
  if (what === 'farm') return g.verts.map((_, i) => i).filter((i) => canPlaceFarm(s, p, i, setup));
  if (what === 'town') return Object.entries(s.buildings).filter(([, b]) => b.p === p && b.k === 'farm').map(([i]) => +i);
  if (what === 'path' || what === 'ship') return g.edges.map((_, i) => i).filter((i) => canPlaceRoad(s, p, i, what));
  if (what === 'troll') return s.tiles.map((t, i) => i).filter((i) => isLand(s.tiles[i].t) && i !== s.troll);
  return [];
}

export function bankRate(s, p, r) {
  if (s.market && s.turn === p) return 2;
  const g = geometry(s.tiles);
  let rate = 4;
  for (const h of s.harbours) {
    const e = g.edges[h.e];
    const own = [e.a, e.b].some((v) => s.buildings[v] && s.buildings[v].p === p);
    if (!own) continue;
    if (h.k === '3') rate = Math.min(rate, 3);
    else if (h.k === r) rate = 2;
  }
  return rate;
}

function longestFor(s, g, p) {
  const mine = Object.entries(s.roads).filter(([, r]) => r.p === p).map(([e]) => +e);
  const set = new Set(mine);
  let best = 0;
  const dfs = (vi, used, len) => {
    best = Math.max(best, len);
    const b = s.buildings[vi];
    if (len > 0 && b && b.p !== p) return;
    for (const e of g.verts[vi].edges) {
      if (!set.has(e) || used.has(e)) continue;
      used.add(e);
      const ed = g.edges[e];
      dfs(ed.a === vi ? ed.b : ed.a, used, len + 1);
      used.delete(e);
    }
  };
  for (const e of mine) {
    dfs(g.edges[e].a, new Set(), 0);
    dfs(g.edges[e].b, new Set(), 0);
  }
  return best;
}

function updateLongest(s) {
  const g = geometry(s.tiles);
  const lens = s.players.map((_, p) => longestFor(s, g, p));
  const cur = s.longest;
  let holder = cur.p;
  if (holder >= 0 && lens[holder] < 5) holder = -1;
  const top = Math.max(...lens);
  if (top >= 5) {
    if (holder < 0 || lens[holder] < top) {
      const leaders = lens.map((l, i) => (l === top ? i : -1)).filter((i) => i >= 0);
      if (holder >= 0 && lens[holder] === top) { /* beholder */ }
      else if (leaders.length === 1) holder = leaders[0];
      else holder = -1; // uavgjort uten innehaver: ingen får den
    }
  } else holder = -1;
  if (holder !== cur.p && holder >= 0) log(s, `${s.players[holder].name} har nå «${W.longest}» (${lens[holder]}).`);
  s.longest = { p: holder, len: holder >= 0 ? lens[holder] : 0 };
}

function log(s, m) {
  s.log.push({ m });
  if (s.log.length > 120) s.log.splice(0, s.log.length - 120);
}

function checkWin(s) {
  const p = s.phase === 'setup' ? -1 : s.turn;
  if (p >= 0 && points(s, p) >= s.opts.vp) {
    s.winner = p;
    s.phase = 'over';
    log(s, `🏆 ${s.players[p].name} vinner med ${points(s, p)} ${W.vp}!`);
  }
}

function reveal(s, g, ei, p) {
  for (const h of g.edges[ei].hexes) {
    const t = s.tiles[h];
    if (t.t !== 'fog') continue;
    t.t = t.h;
    delete t.h;
    if (isLand(t.t)) {
      t.n = s.fogNums.length ? s.fogNums.pop() : 2 + Math.floor(Math.random() * 11) || 5;
      if (t.n === 7) t.n = 8;
      const r = TILE[t.t].res;
      if (r) s.players[p].res[r]++;
      log(s, `${s.players[p].name} oppdaget ${TILE[t.t].name.toLowerCase()} og får 1 ${RES_NAME[r].toLowerCase()}.`);
    } else log(s, `${s.players[p].name} utforsket åpent hav.`);
  }
}

function produce(s, roll) {
  const g = geometry(s.tiles);
  const got = s.players.map(() => emptyRes());
  s.tiles.forEach((t, ti) => {
    if (t.n !== roll || ti === s.troll) return;
    const r = TILE[t.t].res;
    if (!r) return;
    for (const vi of g.hexVerts[ti]) {
      const b = s.buildings[vi];
      if (b) {
        const n = b.k === 'town' ? 2 : 1;
        got[b.p][r] += n;
        const ex = s.prod.find((x) => x.t === ti && x.p === b.p);
        if (ex) ex.n += n; else s.prod.push({ t: ti, p: b.p, r, n });
      }
    }
  });
  got.forEach((res, p) => {
    gain(s.players[p].res, res);
    if (count(res)) log(s, `${s.players[p].name} får ${fmt(res)}.`);
  });
}

function applyEvent(s) {
  if (!s.eventDeck.length) s.eventDeck = newEventDeck();
  const ev = s.eventDeck.pop();
  s.event = ev;
  log(s, `📜 Varsel: ${EVENTS[ev].name} – ${EVENTS[ev].text}`);
  const g = geometry(s.tiles);
  const touching = (type) => s.players.map((_, p) =>
    Object.entries(s.buildings).some(([vi, b]) => b.p === p && g.verts[vi].hexes.some((h) => s.tiles[h].t === type)));
  const rnd = () => RES[Math.floor(Math.random() * RES.length)];
  if (ev === 'herring') touching('fjord').forEach((ok, p) => ok && s.players[p].res.fish++);
  if (ev === 'crop') touching('field').forEach((ok, p) => ok && s.players[p].res.grain++);
  if (ev === 'market') s.market = true;
  if (ev === 'help') s.freeRoads++;
  if (ev === 'raid') s.players.forEach((pl) => { if (count(pl.res) > 7) { const r = randomCard(pl.res); if (r) pl.res[r]--; } });
  if (ev === 'feast') s.players.forEach((pl) => pl.res[rnd()]++);
  if (ev === 'gift') {
    const pts = s.players.map((_, p) => points(s, p, false));
    const min = Math.min(...pts);
    pts.forEach((v, p) => v === min && s.players[p].res[rnd()]++);
  }
  return ev;
}

function afterSeven(s) {
  s.discard = {};
  s.players.forEach((pl, p) => { const c = count(pl.res); if (c > 7) s.discard[p] = Math.floor(c / 2); });
  s.phase = Object.keys(s.discard).length ? 'discard' : 'troll';
}

function stealTargets(s, p) {
  const g = geometry(s.tiles);
  const set = new Set();
  for (const vi of g.hexVerts[s.troll]) {
    const b = s.buildings[vi];
    if (b && b.p !== p && count(s.players[b.p].res) > 0) set.add(b.p);
  }
  return [...set];
}
export { stealTargets, count as resCount };

function nextTurn(s) {
  const p = s.players[s.turn];
  p.cards.push(...p.fresh);
  p.fresh = [];
  s.turn = (s.turn + 1) % s.players.length;
  if (s.turn === (s.first ?? 0)) s.round++;
  s.phase = 'roll';
  s.dice = null; s.played = false; s.market = false; s.freeRoads = 0; s.trade = null; s.event = null;
  log(s, `— ${s.players[s.turn].name} sin tur.`);
}

// ---------- hovedfunksjon ----------
export function apply(state, a) {
  setTheme(state.opts.theme);
  // angre: siste utplassering kan tas tilbake av den som bygde, så lenge ingenting annet har skjedd
  if (a.type === 'undo') {
    const u = state.undo;
    if (!u || u.p !== a.pid) return { state, error: 'Det er ingenting å angre.' };
    const r = structuredClone(u.snap);
    r.rollId = state.rollId; // ikke spill av terningkast-animasjonen på nytt
    log(r, `${state.players[a.pid].name} angret plasseringen av ${u.what}.`);
    return { state: r, error: null };
  }
  const s = structuredClone(state);
  delete s.undo;
  const err = step(s, a);
  if (err) return { state, error: err };
  if (s.phase !== 'over') checkWin(s);
  if (a.type === 'build' && s.phase !== 'over') {
    const fog = (x) => x.tiles.filter((t) => t.t === 'fog').length;
    // har byggingen avslørt ukjent farvann, kan den ikke angres (man har sett hva som lå der)
    if (fog(s) === fog(state)) {
      const snap = structuredClone(state);
      delete snap.undo;
      s.undo = { p: a.pid, what: W[a.kind][3], snap };
    }
  }
  return { state: s, error: null };
}

function step(s, a) {
  const p = a.pid;
  const pl = s.players[p];
  if (!pl) return 'Ukjent spiller.';
  if (s.phase === 'over') return 'Spillet er over.';
  const g = geometry(s.tiles);
  const isTurn = currentActor(s) === p;

  switch (a.type) {
    case 'build': {
      const { kind, at } = a;
      if (s.phase === 'setup') {
        if (!isTurn) return 'Ikke din tur.';
        if (kind !== s.setup.need && !(s.setup.need === 'path' && kind === 'ship')) return 'Plasser ' + W[s.setup.need === 'farm' ? 'farm' : 'path'][3] + '.';
        if (kind === 'farm') {
          if (!canPlaceFarm(s, p, at, true)) return 'Ugyldig plass.';
          s.buildings[at] = { p, k: 'farm' };
          pl.left.farm--;
          s.setup.lastV = at;
          s.setup.need = 'path';
          if (s.setup.step >= s.players.length) {
            const res = emptyRes();
            g.verts[at].hexes.forEach((h) => { const r = TILE[s.tiles[h].t].res; if (r) res[r]++; });
            gain(pl.res, res);
            if (count(res)) log(s, `${pl.name} får startressurser: ${fmt(res)}.`);
          }
          return;
        }
        if (!canPlaceRoad(s, p, at, kind)) return 'Ugyldig plass.';
        s.roads[at] = { p, k: kind };
        pl.left[kind]--;
        reveal(s, g, at, p);
        s.setup.step++;
        s.setup.need = 'farm';
        if (s.setup.step >= s.setup.order.length) {
          s.phase = 'roll';
          s.turn = s.first ?? 0;
          log(s, `Oppsett ferdig. ${s.players[s.turn].name} starter.`);
        }
        return;
      }
      if (!isTurn) return 'Ikke din tur.';
      if (s.phase !== 'main' && s.phase !== 'roadbuild') return 'Du kan ikke bygge nå.';
      if (s.phase === 'roadbuild' && kind !== 'path' && kind !== 'ship') return `Bygg ${W.path[2]} eller skip først.`;
      if (!pl.left[kind]) return 'Ingen brikker igjen.';
      const free = (kind === 'path' || kind === 'ship') && s.freeRoads > 0;
      if (!free && !has(pl.res, COST[kind])) return 'Ikke nok ressurser.';
      if (kind === 'farm' && !canPlaceFarm(s, p, at, false)) return 'Ugyldig plass.';
      if (kind === 'town' && !(s.buildings[at] && s.buildings[at].p === p && s.buildings[at].k === 'farm')) return `Oppgrader en av dine ${W.farm[2]}.`;
      if ((kind === 'path' || kind === 'ship') && !canPlaceRoad(s, p, at, kind)) return 'Ugyldig plass.';
      if (free) { s.freeRoads--; if (s.phase === 'roadbuild' && s.freeRoads === 0) s.phase = 'main'; }
      else pay(pl.res, COST[kind]);
      pl.left[kind]--;
      if (kind === 'town') { s.buildings[at] = { p, k: 'town' }; pl.left.farm++; }
      else if (kind === 'farm') s.buildings[at] = { p, k: 'farm' };
      else { s.roads[at] = { p, k: kind }; reveal(s, g, at, p); }
      log(s, `${pl.name} bygde ${W[kind][3]}.`);
      updateLongest(s);
      return;
    }
    case 'roll': {
      if (!isTurn || s.phase !== 'roll') return 'Du kan ikke kaste nå.';
      const d = a.dice && s.allowManualDice ? a.dice : [d6(), d6()];
      s.dice = d;
      s.rollId = (s.rollId || 0) + 1;
      s.prod = [];
      const sum = d[0] + d[1];
      log(s, `🎲 ${pl.name} kastet ${sum}.`);
      let ev = null;
      if (s.opts.events) ev = applyEvent(s);
      if (sum === 7) { log(s, W.wakes); afterSeven(s); s.after = 'main'; }
      else { if (ev !== 'storm') produce(s, sum); s.phase = 'main'; }
      return;
    }
    case 'discard': {
      if (s.phase !== 'discard' || !s.discard[p]) return 'Du skal ikke kaste kort.';
      const tot = count(a.res);
      if (tot !== s.discard[p] || !has(pl.res, a.res)) return `Velg nøyaktig ${s.discard[p]} kort.`;
      pay(pl.res, a.res);
      log(s, `${pl.name} kastet ${tot} kort.`);
      delete s.discard[p];
      if (!Object.keys(s.discard).length) s.phase = 'troll';
      return;
    }
    case 'moveTroll': {
      if (!isTurn || s.phase !== 'troll') return 'Ikke nå.';
      if (a.tile === s.troll || !s.tiles[a.tile] || !isLand(s.tiles[a.tile].t)) return 'Velg et annet landfelt.';
      s.troll = a.tile;
      log(s, `${pl.name} flyttet ${W.robber} til ${TILE[s.tiles[a.tile].t].name.toLowerCase()}.`);
      const t = stealTargets(s, p);
      if (t.length === 0) s.phase = s.after || 'main';
      else if (t.length === 1) doSteal(s, p, t[0]);
      else s.phase = 'steal';
      return;
    }
    case 'steal': {
      if (!isTurn || s.phase !== 'steal') return 'Ikke nå.';
      if (!stealTargets(s, p).includes(a.victim)) return 'Ugyldig valg.';
      doSteal(s, p, a.victim);
      return;
    }
    case 'buyCard': {
      if (!isTurn || s.phase !== 'main') return 'Ikke nå.';
      if (!s.deck.length) return 'Bunken er tom.';
      if (!has(pl.res, COST.card)) return 'Ikke nok ressurser.';
      pay(pl.res, COST.card);
      pl.fresh.push(s.deck.pop());
      log(s, `${pl.name} kjøpte et ${W.cardL}.`);
      return;
    }
    case 'playCard': {
      if (!isTurn || (s.phase !== 'main' && s.phase !== 'roll')) return 'Ikke nå.';
      if (s.played) return 'Du har allerede spilt et kort denne turen.';
      const i = pl.cards.indexOf(a.card);
      if (i < 0 || a.card === 'rune') return 'Du kan ikke spille det kortet nå.';
      if (a.card !== 'shield' && s.phase !== 'main') return 'Kast terningene først.';
      if (a.card === 'harvest' && (!RES.includes(a.r1) || !RES.includes(a.r2))) return 'Velg to ressurser.';
      if (a.card === 'claim' && !RES.includes(a.r1)) return 'Velg ressurs.';
      pl.cards.splice(i, 1);
      s.played = true;
      log(s, `${pl.name} spilte «${CARDS[a.card].name}».`);
      s.lastPlay = { p, card: a.card, id: (s.lastPlay?.id || 0) + 1 };
      if (a.card === 'shield') {
        pl.shields++;
        if (pl.shields >= 3 && pl.shields > (s.army.p >= 0 ? s.army.n : 0) && s.army.p !== p) {
          s.army = { p, n: pl.shields };
          log(s, `${pl.name} har nå «${W.army}».`);
        } else if (s.army.p === p) s.army.n = pl.shields;
        s.after = s.phase;
        s.phase = 'troll';
      } else if (a.card === 'bridge') {
        s.freeRoads += 2;
        s.phase = 'roadbuild';
      } else if (a.card === 'harvest') {
        pl.res[a.r1]++; pl.res[a.r2]++;
      } else if (a.card === 'claim') {
        let tot = 0;
        s.players.forEach((o, j) => { if (j !== p) { tot += o.res[a.r1]; o.res[a.r1] = 0; } });
        pl.res[a.r1] += tot;
        s.lastClaim = { p, r: a.r1, id: (s.lastClaim?.id || 0) + 1 };
        log(s, `${pl.name} krevde ${tot} ${RES_NAME[a.r1].toLowerCase()}.`);
      }
      return;
    }
    case 'endRoadbuild': {
      if (!isTurn || s.phase !== 'roadbuild') return 'Ikke nå.';
      s.freeRoads = 0; s.phase = 'main';
      return;
    }
    case 'bankTrade': {
      if (!isTurn || s.phase !== 'main') return 'Ikke nå.';
      const { give, get } = a;
      if (!RES.includes(give) || !RES.includes(get) || give === get) return 'Ugyldig handel.';
      const rate = bankRate(s, p, give);
      if (pl.res[give] < rate) return `Du trenger ${rate} ${RES_NAME[give].toLowerCase()}.`;
      pl.res[give] -= rate; pl.res[get]++;
      log(s, `${pl.name} byttet ${rate} ${RES_NAME[give].toLowerCase()} mot 1 ${RES_NAME[get].toLowerCase()} med banken.`);
      return;
    }
    case 'offer': {
      if (!isTurn || s.phase !== 'main') return 'Ikke nå.';
      if (!count(a.give) || !count(a.get)) return 'Velg hva du gir og får.';
      if (!has(pl.res, a.give)) return 'Du har ikke det du tilbyr.';
      s.trade = { from: p, give: a.give, get: a.get, ok: [], no: [] };
      log(s, `${pl.name} tilbyr ${fmt(a.give)} for ${fmt(a.get)}.`);
      return;
    }
    case 'respond': {
      const t = s.trade;
      if (!t || p === t.from) return 'Ingen handel å svare på.';
      t.ok = t.ok.filter((x) => x !== p); t.no = t.no.filter((x) => x !== p);
      if (a.accept) {
        if (!has(pl.res, t.get)) return 'Du har ikke det som etterspørres.';
        t.ok.push(p);
      } else t.no.push(p);
      // alle har avslått: budrunden avsluttes automatisk
      if (t.no.length >= s.players.length - 1) {
        log(s, `Ingen godtok tilbudet fra ${s.players[t.from].name}.`);
        s.declined = { p: t.from, id: (s.declined?.id || 0) + 1 };
        s.trade = null;
      }
      return;
    }
    case 'confirm': {
      const t = s.trade;
      if (!t || p !== t.from || !t.ok.includes(a.with)) return 'Ugyldig.';
      const o = s.players[a.with];
      if (!has(pl.res, t.give) || !has(o.res, t.get)) return 'Noen mangler ressurser.';
      pay(pl.res, t.give); gain(o.res, t.give);
      pay(o.res, t.get); gain(pl.res, t.get);
      log(s, `${pl.name} og ${o.name} handlet.`);
      s.trade = null;
      return;
    }
    case 'cancelTrade': {
      if (!s.trade || s.trade.from !== p) return 'Ingen handel.';
      s.trade = null;
      return;
    }
    case 'endTurn': {
      if (!isTurn || s.phase !== 'main') return 'Du kan ikke avslutte nå.';
      nextTurn(s);
      return;
    }
    default:
      return 'Ukjent handling.';
  }
}

function doSteal(s, p, victim) {
  const r = randomCard(s.players[victim].res);
  if (r) {
    s.players[victim].res[r]--;
    s.players[p].res[r]++;
    s.lastSteal = { from: victim, to: p, r, id: (s.lastSteal?.id || 0) + 1 };
  }
  log(s, `${s.players[p].name} stjal et kort fra ${s.players[victim].name}.`);
  s.phase = s.after || 'main';
}
