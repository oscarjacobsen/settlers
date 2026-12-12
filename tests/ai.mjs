// Lar AI-spillere spille mot hverandre og sjekker at spillet alltid fullføres.
import * as E from '../js/engine.js';
import * as AI from '../js/ai.js';
let failed = false;
const cfgs = [
  { ai: ['easy', 'normal', 'hard'] }, { ai: ['hard', 'hard', 'hard', 'hard'], events: true },
  { ai: ['normal', 'hard', 'easy', 'normal', 'hard'], sea: true }, { ai: ['hard', 'normal', 'normal', 'normal'], sea: true, events: true },
];
const wins = { easy: 0, normal: 0, hard: 0 };
for (const cfg of cfgs) for (let g = 0; g < 3; g++) {
  let s = E.newGame({ names: cfg.ai.map((_, i) => 'AI' + i), ai: cfg.ai, sea: cfg.sea, events: cfg.events });
  const memo = {}; let steps = 0, errs = 0;
  while (s.phase !== 'over' && steps < 6000) {
    steps++;
    const d = AI.decide(s, memo);
    if (!d) { console.log('ingen handling', s.phase); break; }
    if (d.wait) continue;
    const r = E.apply(s, d.a);
    if (r.error) {
      errs++;
      if (errs < 4) console.log('feil', r.error, d.a.type, s.phase);
      const p = E.currentActor(s);
      const r2 = E.apply(s, { type: 'endTurn', pid: p });
      if (!r2.error) s = r2.state; else if (errs > 200) break;
    } else s = r.state;
  }
  if (s.winner < 0) { failed = true; console.log('INGEN VINNER', cfg, s.phase, 'runde', s.round); }
  else wins[cfg.ai[s.winner]]++;
  console.log(JSON.stringify(cfg), 'runde', s.round, 'vinner', s.winner, cfg.ai[s.winner], 'feil', errs);
}
console.log('seire per nivå', wins);
process.exit(failed ? 1 : 0);
