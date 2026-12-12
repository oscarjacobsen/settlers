// Simulerer tilfeldige spill for å sjekke at motoren aldri låser seg.
let failed = false;
import * as E from '../js/engine.js';
import { RES, geometry } from '../js/board.js';
function rnd(a){return a[Math.floor(Math.random()*a.length)];}
for (const cfg of [{n:3},{n:4,sea:true,events:true},{n:6,events:true},{n:5,sea:true}]) {
 let s = E.newGame({names:Array.from({length:cfg.n},(_,i)=>'P'+i), sea:cfg.sea, events:cfg.events});
 let steps=0, errs=0;
 while (s.phase!=='over' && steps<20000) {
  steps++;
  const p = E.currentActor(s); let a;
  if (s.phase==='setup') { const k=s.setup.need; const sp=E.validSpots(s,p,k); a={type:'build',pid:p,kind:k,at:rnd(sp)}; }
  else if (s.phase==='roll') a={type:'roll',pid:p};
  else if (s.phase==='discard') { const q=+Object.keys(s.discard)[0]; const res={}; let need=s.discard[q]; const pool=RES.flatMap(r=>Array(s.players[q].res[r]).fill(r)); for(let i=0;i<need;i++){res[pool[i]]=(res[pool[i]]||0)+1;} a={type:'discard',pid:q,res}; }
  else if (s.phase==='troll') a={type:'moveTroll',pid:p,tile:rnd(E.validSpots(s,p,'troll'))};
  else if (s.phase==='steal') a={type:'steal',pid:p,victim:E.stealTargets(s,p)[0]};
  else if (s.phase==='roadbuild') { const sp=E.validSpots(s,p,'path'); a= sp.length?{type:'build',pid:p,kind:'path',at:rnd(sp)}:{type:'endRoadbuild',pid:p}; }
  else {
   const pl=s.players[p]; const opts=[];
   for (const k of ['town','farm','path','ship']) { const sp=E.validSpots(s,p,k); if(sp.length) opts.push({type:'build',pid:p,kind:k,at:rnd(sp)}); }
   opts.push({type:'buyCard',pid:p});
   for (const c of pl.cards) opts.push({type:'playCard',pid:p,card:c,r1:rnd(RES),r2:rnd(RES)});
   const give=RES.find(r=>pl.res[r]>=4); if(give) opts.push({type:'bankTrade',pid:p,give,get:rnd(RES.filter(r=>r!==give))});
   let done=false;
   for (const o of opts) { const r=E.apply(s,o); if(!r.error){s=r.state;done=true;break;} }
   if(!done){ const r=E.apply(s,{type:'endTurn',pid:p}); if(r.error){console.log('ERR',r.error,s.phase);break;} s=r.state;}
   continue;
  }
  const r=E.apply(s,a); if(r.error){errs++; if(errs<5) console.log('err',r.error,a.type,s.phase); if(errs>50)break;} else s=r.state;
 }
 if (s.winner < 0) { failed = true; console.log('INGEN VINNER', cfg); }
 console.log(cfg, 'steps',steps,'round',s.round,'winner',s.winner, s.players.map((_,i)=>E.points(s,i)), 'longest',s.longest, 'fog left', s.tiles.filter(t=>t.t==='fog').length, 'tiles', s.tiles.length, 'verts', geometry(s.tiles).verts.length);
}
process.exit(failed ? 1 : 0);
