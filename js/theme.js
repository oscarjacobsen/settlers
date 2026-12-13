// Fjordheim – brett-temaer. Samme regler, ulike navn, ikoner og farger.
// «fjordheim» er originalen; «classic» er et klassisk ressursbrett med egne, generiske navn.
import { RES_NAME, RES_ICON, TILE } from './board.js';

export const CARDS = {
  shield: { name: '', text: '' }, rune: { name: '', text: '' }, bridge: { name: '', text: '' },
  harvest: { name: '', text: '' }, claim: { name: '', text: '' },
};
export const EVENTS = {
  calm: { name: 'Rolig dag', text: 'Ingenting skjer.', n: 5 },
  herring: { name: '', text: '', n: 2 },
  crop: { name: 'Rik avling', text: '', n: 2 },
  storm: { name: 'Storm', text: 'Ingen produksjon denne runden.', n: 1 },
  market: { name: 'Marked i byen', text: 'Den aktive spilleren handler 2:1 med banken denne turen.', n: 2 },
  raid: { name: 'Tjuvraid', text: 'Alle med mer enn 7 kort mister 1 tilfeldig kort.', n: 2 },
  help: { name: 'Dugnad', text: '', n: 2 },
  gift: { name: '', text: '', n: 2 },
  feast: { name: 'Midtsommerfest', text: 'Alle spillere får 1 tilfeldig ressurs.', n: 1 },
};

// ord som brukes i teksten: [Navn, bestemt, flertall, ubestemt]
export const THEMES = {
  fjordheim: {
    label: 'Fjordheim', desc: 'Nordisk fjord: tømmer, stein, korn, fisk og jern',
    res: { wood: ['Tømmer', '🪵'], stone: ['Stein', '🪨'], grain: ['Korn', '🌾'], fish: ['Fisk', '🐟'], iron: ['Jern', '⚒️'] },
    tile: { forest: 'Skog', hills: 'Steinbrudd', field: 'Åker', fjord: 'Fiskevær', bog: 'Myr', glacier: 'Isbre' },
    w: {
      path: ['Sti', 'stien', 'stier', 'en sti'], farm: ['Gård', 'gården', 'gårder', 'en gård'],
      town: ['Borg', 'borgen', 'borger', 'en borg'], ship: ['Skip', 'skipet', 'skip', 'et skip'],
      robber: 'trollet', Robber: 'Trollet', wakes: 'Trollet våkner!', card: 'Sagakort', cardL: 'sagakort', cardShort: 'Sagakort',
      longest: 'Lengste ferdsel', army: 'Sterkeste skjoldborg', shields: 'Skjoldmøyer', shieldsL: 'skjoldmøyer',
      vp: 'ærespoeng', start: 'Spillet starter. Plasser gårder og stier.',
      intro: 'Dere er høvdinger som bygger gårder og borger langs en nordisk fjord.',
      desertRule: 'gir ingenting. Trollet starter her.',
    },
    cards: {
      shield: ['Skjoldmøy', 'Flytt trollet og stjel ett kort. Teller mot «Sterkeste skjoldborg».', '🛡️'],
      rune: ['Runestein', '1 ærespoeng (holdes skjult).', '🪨'],
      bridge: ['Brobyggere', 'Bygg 2 stier (eller skip) gratis.', '🌉'],
      harvest: ['Rik høst', 'Ta 2 valgfrie ressurser fra banken.', '🌾'],
      claim: ['Tingkrav', 'Velg en ressurs. Alle andre gir deg alt de har av den.', '⚖️'],
    },
    events: { herring: ['Sildeinnsig', 'Alle med bygning ved et fiskevær får 1 fisk.'], gift: ['Jarlens gave', 'Spilleren(e) med færrest ærespoeng får 1 tilfeldig ressurs.'] },
  },
  classic: {
    label: 'Klassisk', desc: 'Klassisk ressursbrett: tømmer, murstein, korn, ull og malm',
    res: { wood: ['Tømmer', '🪵'], stone: ['Murstein', '🧱'], grain: ['Korn', '🌾'], fish: ['Ull', '🐑'], iron: ['Malm', '⛏️'] },
    tile: { forest: 'Skog', hills: 'Teglverk', field: 'Kornåker', fjord: 'Beitemark', bog: 'Fjell', glacier: 'Ødemark' },
    w: {
      path: ['Vei', 'veien', 'veier', 'en vei'], farm: ['Landsby', 'landsbyen', 'landsbyer', 'en landsby'],
      town: ['Borg', 'borgen', 'borger', 'en borg'], ship: ['Skip', 'skipet', 'skip', 'et skip'],
      robber: 'banditten', Robber: 'Banditten', wakes: 'Banditten slår til!', card: 'Fremskrittskort', cardL: 'fremskrittskort', cardShort: 'Fremskritt',
      longest: 'Lengste veinett', army: 'Sterkeste vakthold', shields: 'Vakter', shieldsL: 'vakter',
      vp: 'poeng', start: 'Spillet starter. Plasser landsbyer og veier.',
      intro: 'Dere bygger landsbyer, veier og borger på en øy med fem ressurser.',
      desertRule: 'gir ingenting. Banditten starter her.',
    },
    cards: {
      shield: ['Vakt', 'Flytt banditten og stjel ett kort. Teller mot «Sterkeste vakthold».', '💂'],
      rune: ['Monument', '1 poeng (holdes skjult).', '🏛️'],
      bridge: ['Veiarbeid', 'Bygg 2 veier (eller skip) gratis.', '🛠️'],
      harvest: ['Forråd', 'Ta 2 valgfrie ressurser fra banken.', '🎁'],
      claim: ['Oppkjøp', 'Velg en ressurs. Alle andre gir deg alt de har av den.', '💰'],
    },
    events: { herring: ['Ullmarked', 'Alle med bygning ved en beitemark får 1 ull.'], gift: ['Kongens gave', 'Spilleren(e) med færrest poeng får 1 tilfeldig ressurs.'] },
  },
};

export const W = {};
export const CARD_ICON = {};
export let theme = '';

export function setTheme(id) {
  if (!THEMES[id]) id = 'fjordheim';
  if (id === theme) return;
  theme = id;
  const T = THEMES[id];
  for (const [r, [n, ic]] of Object.entries(T.res)) { RES_NAME[r] = n; RES_ICON[r] = ic; }
  for (const [t, n] of Object.entries(T.tile)) TILE[t].name = n;
  Object.assign(W, T.w);
  for (const [k, [n, txt, ic]] of Object.entries(T.cards)) { CARDS[k].name = n; CARDS[k].text = txt; CARD_ICON[k] = ic; }
  for (const [k, [n, txt]] of Object.entries(T.events)) { EVENTS[k].name = n; EVENTS[k].text = txt; }
  EVENTS.crop.text = `Alle med bygning ved ${id === 'classic' ? 'en kornåker' : 'en åker'} får 1 korn.`;
  EVENTS.help.text = `Den aktive spilleren får neste ${W.path[0].toLowerCase()} eller skip gratis.`;
}
setTheme('fjordheim');

// hjelpere for ord
export const nm = (k) => W[k][0];
export const def = (k) => W[k][1];
export const pl = (k) => W[k][2];
export const ind = (k) => W[k][3];
