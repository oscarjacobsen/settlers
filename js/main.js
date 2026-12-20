// Fjordheim – app og brukergrensesnitt
import { RES, RES_NAME, RES_ICON, TILE } from './board.js';
import * as E from './engine.js';
import { renderBoard, S as HEX } from './render.js';
import { geometry } from './board.js';
import * as N from './net.js';
import * as WF from './wifi.js';
import * as AI from './ai.js';
import { W, CARD_ICON, THEMES, setTheme } from './theme.js';
const THEME = 'fjordheim-theme';
const homeTheme = () => (THEMES[localStorage.getItem(THEME)] ? localStorage.getItem(THEME) : 'fjordheim');

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE = 'fjordheim-save';
const NAME = 'fjordheim-name';
const JOINED = 'fjordheim-joined'; // klient: {code, at}
const HOSTED = 'fjordheim-hosted'; // vert: {code, kind, state, seats, at}
const FRESH = 12 * 3600 * 1000;
const readJson = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && Date.now() - v.at < FRESH ? v : null; } catch (e) { return null; } };
const CID = localStorage.getItem('fjordheim-cid') || Math.random().toString(36).slice(2);
localStorage.setItem('fjordheim-cid', CID);

const app = window.__fjApp = {
  mode: null, // 'local' | 'host' | 'client'
  state: null,
  me: null, // pid for nettspill
  conns: [], // vert: [{conn, pid, cid, name}]
  host: null, // klient: conn til vert
  peer: null,
  build: null,
  lobby: null,
  hideHand: false,
};

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), ms);
}

function modal(html, setup) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal">${html}</div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap && wrap.dataset.dismiss !== 'no') close(); });
  if (setup) setup(wrap.firstChild, close, wrap);
  return close;
}
function closeModals() { document.querySelectorAll('.modal-wrap').forEach((m) => m.remove()); }

// ================= Skjermer =================
function screen(html) {
  closeModals();
  document.querySelector(".rotate")?.remove();
  $('#app').innerHTML = html;
}

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Fjordheim er installert! Du finner den blant appene dine.', 5000); document.querySelectorAll('[data-a=install]').forEach((b) => b.remove()); });
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const APP_VERSION = document.querySelector('meta[name=app-version]')?.content || 'dev';

async function installApp() {
  if (installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    installEvt = null;
    if (r && r.outcome === 'accepted') return;
    return;
  }
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const ipad = /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const firefox = /Firefox|FxiOS/.test(ua);
  const samsung = /SamsungBrowser/.test(ua);
  const mac = /Macintosh/.test(ua) && !ios;
  const safari = /Safari/.test(ua) && !/Chrome|CriOS|Edg|EdgiOS|FxiOS|Firefox|OPiOS/.test(ua);
  const inApp = /FBAN|FBAV|Instagram|Messenger|Snapchat|Line\/|TikTok|LinkedInApp/.test(ua);
  const safariVer = +((ua.match(/Version\/(\d+)/) || [])[1] || 0);
  const I = {
    share: '<svg class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6v11h12V10h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    more: '<svg class="ico" viewBox="0 0 24 24"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>',
    add: '<svg class="ico" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    dots: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="19" r="2" fill="currentColor"/></svg>',
  };
  const step = (n, icon, html) => `<li class="istep"><span class="inum">${n}</span><span class="iicon">${icon}</span><span>${html}</span></li>`;
  let steps, pointer = null; // pointer: 'bottom-right' | 'bottom-center' | 'top-right'
  if (ios && inApp) {
    steps = `<p>Du har åpnet spillet inne i en annen app. Installering må gjøres i <b>Safari</b>:</p><ol class="isteps">${step(1, I.more, 'Trykk på <b>•••</b> eller menyen i appen')}${step(2, '🧭', 'Velg <b>«Åpne i Safari»</b>')}${step(3, '⬇', 'Trykk «Installer som app» igjen der')}</ol><button data-a="copyurl">Kopier lenken</button>`;
  } else if (ios && !safari) {
    steps = `<ol class="isteps">${step(1, I.share, `Trykk på <b>Del</b>-ikonet ${ipad ? 'øverst til høyre' : 'i adressefeltet'}`)}${step(2, I.add, 'Velg <b>«Legg til på Hjem-skjerm»</b>')}${step(3, '✅', 'Trykk <b>«Legg til»</b>')}</ol><p class="small muted">Ser du ikke valget? Åpne siden i Safari i stedet.</p>`;
    pointer = 'top-right';
  } else if (ios && (safariVer >= 26 || !safariVer) && !ipad) {
    steps = `<ol class="isteps">${step(1, I.more, 'Trykk på <b>•••</b> nederst til høyre')}${step(2, I.share, 'Trykk <b>«Del»</b>')}${step(3, I.add, 'Velg <b>«Legg til på Hjem-skjerm»</b> <span class="small muted">(rull ned eller trykk «Vis mer» hvis du ikke ser det)</span>')}${step(4, '✅', 'Trykk <b>«Legg til»</b>')}</ol>`;
    pointer = 'bottom-right';
  } else if (ios) {
    steps = `<ol class="isteps">${step(1, I.share, `Trykk på <b>Del</b>-knappen ${ipad ? 'øverst til høyre' : 'nederst på midten'}`)}${step(2, I.add, 'Velg <b>«Legg til på Hjem-skjerm»</b> <span class="small muted">(rull ned hvis du ikke ser det)</span>')}${step(3, '✅', 'Trykk <b>«Legg til»</b>')}</ol>`;
    pointer = ipad ? 'top-right' : 'bottom-center';
  } else if (samsung) {
    steps = `<ol class="isteps">${step(1, '≡', 'Trykk på menyen <b>≡</b> nederst til høyre')}${step(2, I.add, 'Velg <b>«Legg til side på»</b> → <b>«Startskjerm»</b>')}</ol>`;
    pointer = 'bottom-right';
  } else if (android) {
    steps = `<ol class="isteps">${step(1, I.dots, `Trykk på menyen <b>⋮</b> ${firefox ? '' : 'øverst til høyre'}`)}${step(2, I.add, 'Velg <b>«Installer app»</b> eller <b>«Legg til på startskjermen»</b>')}${step(3, '✅', 'Bekreft med <b>«Installer»</b>')}</ol>`;
    pointer = firefox ? null : 'top-right';
  } else if (mac && safari) {
    steps = `<ol class="isteps">${step(1, '📁', 'Velg <b>Arkiv</b> i menylinjen øverst')}${step(2, I.add, 'Velg <b>«Legg til i Dock»</b>')}${step(3, '✅', 'Trykk <b>«Legg til»</b>')}</ol>`;
  } else if (firefox) {
    steps = `<p>Firefox på PC kan ikke installere nettapper. Åpne siden i <b>Chrome</b>, <b>Edge</b> eller <b>Safari</b>, og trykk «Installer som app» der.</p><button data-a="copyurl">Kopier lenken</button>`;
  } else {
    steps = `<ol class="isteps">${step(1, '⊕', 'Klikk på installer-ikonet <b>⊕</b> til høyre i adressefeltet')}${step(2, '✅', 'Klikk <b>«Installer»</b>')}</ol><p class="small muted">Ser du ikke ikonet? Åpne menyen ⋮ → «Lagre og del» / «Apper» → «Installer Fjordheim».</p>`;
  }
  if (pointer) {
    const pt = document.createElement('div');
    pt.className = 'ipointer ' + pointer;
    pt.innerHTML = pointer.startsWith('top') ? '⬆' : '⬇';
    document.body.appendChild(pt);
    setTimeout(() => pt.remove(), 15000);
  }
  modal(`<h3>⬇ Installer Fjordheim</h3><p>Som app starter spillet fra hjemskjermen og virker helt uten internett.</p>${steps}<button class="primary" data-a="x">OK</button>`, (m, close, wrap) => {
    wrap.classList.add('iguide');
    m.onclick = (e) => {
      if (e.target.closest('[data-a=x]')) { close(); document.querySelector('.ipointer')?.remove(); }
      if (e.target.closest('[data-a=copyurl]')) navigator.clipboard?.writeText(location.origin + location.pathname).then(() => toast('Lenken er kopiert.'));
    };
  });
}

function installButton(cls = 'big') {
  return isInstalled() ? '' : `<button class="${cls}" data-a="install">⬇ Installer som app</button>`;
}

function home() {
  leaveNet();
  app.mode = null; app.state = null;
  setTheme(homeTheme());
  const saved = localStorage.getItem(SAVE);
  const rejoin = readJson(JOINED), hosted = readJson(HOSTED);
  screen(`
  <div class="home">
    <div class="logo">${logoSvg()}<h1>Fjordheim</h1><p class="tag">Samle, handle og bygg ditt rike langs fjorden</p></div>
    <div class="menu">
      ${rejoin ? `<button class="big primary" data-a="rejoin">🔄 Koble til igjen (${roomLabel(rejoin.code)})</button>` : ''}
      ${rejoin || hosted ? '<button class="tiny" data-a="forget">Glem nettspillet</button>' : ''}
      ${hosted ? `<button class="big primary" data-a="rehost">🔄 Fortsett som vert (${hosted.kind === 'online' ? 'rom ' + esc(hosted.code) : hosted.kind === 'wifi' ? 'wifisone' : 'lokalt nett'})</button>` : ''}
      ${saved ? '<button class="big primary" data-a="resume">▶ Fortsett spillet på denne enheten</button>' : ''}
      ${installButton('big install')}
      <button class="big ${saved ? '' : 'primary'}" data-a="local">👥 Spill på denne enheten</button>
      <button class="big" data-a="host">🌐 Start nettspill</button>
      <button class="big" data-a="join">🔗 Bli med i nettspill</button>
      <button class="big" data-a="wifi">✈️ Spill uten nett (fly, hytte)</button>
      <button class="big" data-a="lan">📶 Lokalt nett med QR-koder</button>
      <div class="boardpick"><span>Brett:</span>${Object.entries(THEMES).map(([k, t]) => `<button class="${homeTheme() === k ? 'on' : ''}" data-theme="${k}" title="${t.desc}">${themeThumb(k)}<b>${t.label}</b><small>${t.desc}</small></button>`).join('')}</div>
      <button data-a="rules">📖 Regler</button>
      <button data-a="checkupdate">🔄 Se etter oppdatering</button>
    </div>
    <p class="small muted">Fungerer offline når siden er lastet én gang. Versjon ${esc(APP_VERSION)}${isInstalled() ? ' · installert app' : ''}</p>
  </div>`);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const th = e.target.closest('[data-theme]')?.dataset.theme;
    if (th) { localStorage.setItem(THEME, th); setTheme(th); toast(`Brett: ${THEMES[th].label}. Gjelder nye spill.`); return home(); }
    if (a === 'resume') resume();
    if (a === 'rejoin') rejoinGame(rejoin.code);
    if (a === 'rehost') rehost(hosted);
    if (a === 'forget') { if (window.confirm('Glemme dette nettspillet?')) { localStorage.removeItem(JOINED); localStorage.removeItem(HOSTED); home(); } }
    if (a === 'local') localSetup();
    if (a === 'host') hostLobby('online');
    if (a === 'lan') lanChoice();
    if (a === 'wifi') wifiChoice();
    if (a === 'join') joinScreen();
    if (a === 'rules') rules();
    if (a === 'install') installApp();
    if (a === 'checkupdate') checkForUpdate(true);
  };
}

function themeThumb(k) {
  const f = k === 'classic' ? ['#3f7d3a', '#b5532d', '#e2b93b', '#8cc152', '#7d838c', '#e3cf98', '#3f7d3a'] : ['#2e6b3a', '#9a8a78', '#d9b84a', '#4f9fb5', '#6b5a3a', '#e6f1f7', '#2e6b3a'];
  const hex = (x, y, c) => `<polygon points="${[0, 1, 2, 3, 4, 5].map((i) => { const a = Math.PI / 180 * (60 * i - 30); return `${(x + 9 * Math.cos(a)).toFixed(1)},${(y + 9 * Math.sin(a)).toFixed(1)}`; }).join(' ')}" fill="${c}" stroke="#f4e9c8" stroke-width="1.2"/>`;
  const pos = [[0, 0], [15.6, 0], [-15.6, 0], [7.8, 13.5], [-7.8, 13.5], [7.8, -13.5], [-7.8, -13.5]];
  return `<svg viewBox="-26 -24 52 48" width="44" height="40">${pos.map(([x, y], i) => hex(x, y, f[i])).join('')}</svg>`;
}

function logoSvg() {
  return `<svg viewBox="-50 -50 100 100" width="96" height="96"><polygon points="0,-46 40,-23 40,23 0,46 -40,23 -40,-23" fill="#2e6b3a" stroke="#e8d9b0" stroke-width="4"/><path d="M-30 18 L-10 -16 L2 2 L12 -10 L30 18Z" fill="#cde4f0"/><path d="M-36 22 Q-18 12 0 22 T36 22" stroke="#4f9fb5" stroke-width="6" fill="none"/><path d="M-6 10 V0 L2 -7 L10 0 V10Z" fill="#c0392b" stroke="#111" stroke-width="1.5"/></svg>`;
}

function optionsHtml(o = {}) {
  return `
  <fieldset class="opts"><legend>Utvidelser</legend>
    <label><input type="checkbox" name="sea" ${o.sea ? 'checked' : ''}> <b>Havferd</b> – sjø, skip og ukjente øyer å utforske</label>
    <label><input type="checkbox" name="events" ${o.events ? 'checked' : ''}> <b>Varsler</b> – et hendelseskort hver tur</label>
    <label>Tempo for AI-spillere: <select name="speed">${[['fast', 'Rask'], ['normal', 'Normal'], ['slow', 'Rolig'], ['vslow', 'Svært rolig']].map(([v, l]) => `<option value="${v}" ${(o.speed || 'normal') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Brett: <select name="theme">${Object.entries(THEMES).map(([k, t]) => `<option value="${k}" ${(o.theme || homeTheme()) === k ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
    <label>Seierspoeng: <select name="vp">${[8, 10, 12, 14].map((v) => `<option ${v === (o.vp || 0) ? 'selected' : ''} value="${v}">${v}</option>`).join('')}<option value="" ${o.vp ? '' : 'selected'}>Standard (10, 12 med Havferd)</option></select></label>
  </fieldset>`;
}
function readOpts(root) {
  return { sea: $('[name=sea]', root).checked, events: $('[name=events]', root).checked, vp: +$('[name=vp]', root).value || undefined, speed: $('[name=speed]', root)?.value || 'normal', theme: $('[name=theme]', root)?.value || homeTheme() };
}

function localSetup() {
  let n = 4;
  let prevKinds = ['', 'normal', 'normal', 'normal', 'normal', 'normal'];
  const draw = () => {
    if ($('[name=k0]')) prevKinds = [...Array(6)].map((_, i) => $(`[name=k${i}]`)?.value ?? prevKinds[i]);
    const kinds = [...Array(n)].map((_, i) => prevKinds[i] ?? '');
    const names = [...Array(n)].map((_, i) => $(`[name=p${i}]`)?.value || (kinds[i] ? AI.AI_NAMES[i] : `Spiller ${i + 1}`));
    screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Nytt spill på denne enheten</h2>
      <label>Antall spillere: <select name="n">${[2, 3, 4, 5, 6].map((v) => `<option ${v === n ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="names">${names.map((nm, i) => `<label class="pname"><span class="dot" style="background:${E.defaultColors(kinds.map((k) => k || null))[i]}"></span><input name="p${i}" value="${esc(nm)}" maxlength="16"><select name="k${i}" class="kind">${kindOptions(kinds[i])}</select></label>`).join('')}</div>
      ${n > 4 ? '<p class="small muted">5–6 spillere gir et større brett.</p>' : ''}
      ${optionsHtml()}
      <button class="big primary" data-a="start">Start spillet</button></div>`);
    $('[name=n]').onchange = (e) => { n = +e.target.value; draw(); };
    document.querySelectorAll('select.kind').forEach((sel, i) => (sel.onchange = () => {
      const inp = $(`[name=p${i}]`);
      if (sel.value && /^Spiller \d$/.test(inp.value)) inp.value = AI.AI_NAMES[i];
      if (!sel.value && AI.AI_NAMES.includes(inp.value)) inp.value = `Spiller ${i + 1}`;
    }));
  };
  draw();
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'start') {
      const names = [...Array(n)].map((_, i) => $(`[name=p${i}]`).value.trim() || `Spiller ${i + 1}`);
      const ai = [...Array(n)].map((_, i) => $(`[name=k${i}]`).value || null);
      if (ai.every(Boolean)) return toast('Minst én spiller må være et menneske.');
      app.mode = 'local';
      app.state = E.newGame({ names, ai, ...readOpts($('#app')) });
      save();
      gameScreen();
    }
  };
}

function kindOptions(sel) {
  return `<option value="" ${!sel ? 'selected' : ''}>👤 Menneske</option>` +
    Object.entries(AI.LEVELS).map(([k, l]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>🤖 AI – ${l}</option>`).join('');
}

function resume() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE));
    app.mode = 'local';
    app.state = d.state;
    gameScreen();
  } catch (e) { localStorage.removeItem(SAVE); home(); }
}
function save() {
  if (app.mode === 'local') localStorage.setItem(SAVE, JSON.stringify({ state: app.state }));
}

function rules() {
  screen(`<div class="page rules"><button class="back" data-a="back">← Tilbake</button>
  <h2>Slik spiller du Fjordheim</h2>
  <p>${W.intro} Først til <b>10 ${W.vp}</b> (12 med Havferd) vinner.</p>
  <h3>Landskapet</h3>
  <ul>${Object.entries(TILE).filter(([, t]) => t.res).map(([, t]) => `<li><b>${t.name}</b> gir ${RES_ICON[t.res]} ${RES_NAME[t.res].toLowerCase()}</li>`).join('')}<li><b>${TILE.glacier.name}</b> ${W.desertRule}</li></ul>
  <h3>Oppstart</h3><p>Hver spiller plasserer ${W.farm[3]} og ${W.path[3]}, i tur og orden, og så en til i motsatt rekkefølge. ${W.farm[0]} nummer to gir én ressurs fra hvert felt den grenser til.</p>
  <h3>Din tur</h3><ol><li><b>Kast terningene.</b> Alle felt med det tallet produserer: ${W.farm[2]} får 1, borger 2.</li><li><b>Handle</b> med banken (4:1, eller bedre med havn) eller med de andre spillerne.</li><li><b>Bygg</b> og kjøp ${W.cardL}.</li></ol>
  <h3>Byggekostnader</h3><ul>
  <li>${W.path[0]}: ${costTxt(E.COST.path)} – 0 poeng</li><li>${W.farm[0]}: ${costTxt(E.COST.farm)} – 1 poeng</li><li>Borg (oppgrader ${W.farm[0].toLowerCase()}): ${costTxt(E.COST.town)} – 2 poeng</li><li>${W.card}: ${costTxt(E.COST.card)}</li><li>Skip (Havferd): ${costTxt(E.COST.ship)}</li></ul>
  <p>${W.farm[2][0].toUpperCase() + W.farm[2].slice(1)} og borger må stå minst to ${W.path[2]} fra hverandre, og nye ${W.farm[2]} må (etter oppstart) ligge ved din egen ${W.path[0].toLowerCase()}.</p>
  <h3>${W.Robber}</h3><p>Kaster noen 7, slår ${W.robber} til. Alle med mer enn 7 kort kaster halvparten. Så flytter du ${W.robber} til et nytt felt (det produserer ikke lenger) og stjeler ett kort fra en nabo.</p>
  <h3>${W.card}</h3><ul>${Object.values(E.CARDS).map((c) => `<li><b>${c.name}</b>: ${c.text}</li>`).join('')}</ul><p>Kort kan ikke spilles samme tur som de kjøpes, og bare ett per tur.</p>
  <h3>Utmerkelser</h3><ul><li><b>${W.longest}</b> (2 poeng): minst 5 sammenhengende ${W.path[2]}/skip.</li><li><b>${W.army}</b> (2 poeng): minst 3 spilte ${W.shieldsL}.</li></ul>
  <h3>Utvidelse: Havferd</h3><p>Hjemøya er omgitt av hav og tåke. Bygg skip langs kysten for å nå ukjent farvann. Når en sti eller et skip berører et ukjent felt, snus det. Oppdager du land, får du én ressurs derfra. Skip kobles til skip, ${W.path[2]} til ${W.path[2]}, og overgangen krever ${W.farm[3]}.</p>
  <h3>Utvidelse: Varsler</h3><p>Hver gang terningene kastes trekkes et varselkort:</p><ul>${Object.values(E.EVENTS).map((v) => `<li><b>${v.name}</b>: ${v.text}</li>`).join('')}</ul>
  <h3>Flerspiller</h3><ul><li><b>Samme enhet:</b> send enheten rundt.</li><li><b>Nettspill:</b> én starter spillet og deler romkoden eller QR-koden. Virker over internett og på samme Wi-Fi.</li><li><b>Spill uten nett (fly):</b> verten bruker Fjordheim-appen for Android og starter wifisone rett fra appen. Gjestene skanner wifi-koden, og trykker så «Søk etter lokale spill» (eller skanner spillkoden hos verten). Virker for iPhone og Android sammen.</li><li><b>Lokalt nett med QR-koder:</b> verten viser en invitasjonskode (QR), gjesten skanner den og viser en svarkode tilbake. Krever samme Wi-Fi/nettverk.</li></ul>
  </div>`);
  $('#app').onclick = (e) => { if (e.target.closest('[data-a=back]')) home(); };
}
const costTxt = (c) => Object.entries(c).map(([r, n]) => `${n} ${RES_ICON[r]} ${RES_NAME[r].toLowerCase()}`).join(', ');

// ================= Nettspill: vert =================
function leaveNet() {
  app.replaced = false;
  app.netGen = (app.netGen || 0) + 1; // gamle tilkoblingsforsøk som fortsatt pågår, blir forkastet
  clearTimeout(app.retryT); app.retryT = null; clearInterval(app.pingT); app.reconnecting = false; app.kick = null;
  document.querySelector('.lost.net')?.remove();
  app.conns.forEach((c) => c.conn?.close());
  app.conns = [];
  if (app.host) app.host.close();
  app.host = null;
  if (app.peer) { try { app.peer.destroy(); } catch (e) { /* */ } }
  app.peer = null;
  if (app.lobby?.pending) app.lobby.pending.cancel();
  app.lobby = null;
  WF.stopHost();
  clearInterval(app.wifiT);
  app.stopSearch?.(); app.stopSearch = null;
  keepAwake(false);
}

function myName() { return localStorage.getItem(NAME) || ''; }
// Klienten husker enten en romkode (nettspill) eller adressen til vertens spilltjener (wifisone)
const isWsCode = (c) => /^wss?:/.test(c || '');
const roomLabel = (c) => (isWsCode(c) ? 'vertens spill (wifisone)' : 'rom ' + esc(c));
const joinByCode = (c) => (isWsCode(c) ? WF.joinWs(c) : N.joinOnline(c));

function hostLobby(kind) {
  leaveNet();
  app.mode = 'host';
  app.me = 0;
  app.lobby = { kind, code: N.randomCode(), opts: {}, ai: [], status: kind === 'online' ? 'Kobler til…' : '' };
  startPing(); // hold forbindelsen til gjestene i live også i venterommet
  drawLobby();
  if (kind === 'wifi') startWifiServer();
  if (kind === 'online') {
    const open = () => { app.peer = N.openRoom(app.lobby.code, onGuest, onRoomState); };
    let ready = false;
    const onRoomState = (st, e) => {
      if (!app.lobby) return;
      if (st === 'open') ready = true;
      // koden er i bruk av et annet spill: velg en ny før noen har fått den
      if (!ready && e?.type === 'unavailable-id' && !app.conns.length) {
        app.peer.destroy();
        app.lobby.code = N.randomCode();
        open();
        drawLobby();
        return;
      }
      app.lobby.status = st === 'open' ? 'Klar. Del koden med de andre.'
        : st === 'error' ? 'Feil: ' + (e?.message || '') : 'Kobler til signalserveren… ' + (e ? `(${e.type || e.message})` : '') + (navigator.onLine ? '' : ' Du er offline: bruk «Lokalt nett uten internett».');
      drawLobby();
    };
    open();
  }
}

function lobbyPlayers() {
  return [{ name: $('[name=myname]')?.value || myName() || 'Vert' }, ...app.conns.map((c) => ({ name: c.name }))];
}

function drawLobby() {
  const L = app.lobby;
  const prevName = $('[name=myname]')?.value ?? (myName() || 'Vert');
  const prevOpts = $('[name=sea]') ? readOpts($('#app')) : L.opts;
  L.opts = prevOpts;
  const url = location.origin + location.pathname + '?join=' + L.code;
  const players = app.conns;
  screen(`<div class="page"><button class="back" data-a="back">← Avbryt</button>
    <h2>${L.kind === 'online' ? 'Nettspill' : L.kind === 'wifi' ? 'Spill uten nett' : 'Lokalt nett'} – venterom</h2>
    <label>Ditt navn: <input name="myname" value="${esc(prevName)}" maxlength="16"></label>
    ${L.kind === 'online' ? `
      <div class="roomcode"><div>Romkode</div><b>${L.code}</b></div>
      <div class="qr">${window.qrcode ? N.qrSvg(url) : ''}</div>
      <p class="small">Andre åpner spillet og trykker «Bli med i nettspill», eller skanner QR-koden. <button data-a="copy">Kopier lenke</button></p>
      <p class="small muted">${esc(L.status)}</p>` : L.kind === 'wifi' ? wifiHostHelp() : `
      <p>Alle må være på samme wifi eller wifisone. Legg til én spiller om gangen; neste invitasjon kommer av seg selv.</p>
      <button data-a="addlan" class="primary">➕ Legg til spiller</button>`}
    <h3>Spillere (${players.length + 1 + L.ai.length}/6)</h3>
    ${(() => { L.cols = E.defaultColors([null, ...players.map(() => null), ...L.ai]); return ''; })()}
    <ul class="plist"><li><span class="dot" style="background:${L.cols[0]}"></span>${esc(prevName)} (deg)</li>
      ${players.map((c, i) => `<li><span class="dot" style="background:${L.cols[i + 1]}"></span>${esc(c.name)}</li>`).join('')}
      ${L.ai.map((lv, j) => `<li><span class="dot" style="background:${L.cols[players.length + 1 + j]}"></span>🤖 ${AI.AI_NAMES[players.length + 1 + j]} (${AI.LEVELS[lv]}) <button class="tiny" data-rmai="${j}">Fjern</button></li>`).join('')}</ul>
    ${players.length + 1 + L.ai.length < 6 ? `<div class="addai">Legg til AI-spiller: ${Object.entries(AI.LEVELS).map(([k, l]) => `<button class="tiny" data-addai="${k}">🤖 ${l}</button>`).join('')}</div>` : ''}
    ${optionsHtml(prevOpts)}
    <button class="big primary" data-a="start" ${players.length + L.ai.length ? '' : 'disabled'}>Start spillet</button>
  </div>`);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'copy') navigator.clipboard?.writeText(url).then(() => toast('Lenken er kopiert.'));
    if (a === 'addlan') lanHostAdd();
    if (a === 'start') hostStart();
    const add = e.target.closest('[data-addai]')?.dataset.addai;
    if (add && app.conns.length + 1 + L.ai.length < 6) { L.ai.push(add); drawLobby(); }
    const rm = e.target.closest('[data-rmai]')?.dataset.rmai;
    if (rm !== undefined) { L.ai.splice(+rm, 1); drawLobby(); }
  };
  $('[name=myname]').onchange = (e) => { localStorage.setItem(NAME, e.target.value); WF.setHostName(e.target.value); };
}

function onGuest(conn) {
  const entry = { conn, pid: -1, cid: null, name: '?' };
  conn.onMessage((m) => hostReceive(entry, m));
  conn.onClose(() => {
    const target = entry.merged || entry;
    if (!app.state) {
      app.conns = app.conns.filter((c) => c !== entry);
      if (app.lobby) drawLobby();
    } else if (target.conn === conn) {
      target.conn = null;
      if (target.pid >= 0) toast(`${app.state.players[target.pid].name} mistet forbindelsen. De kan koble til igjen.`);
      if ($('#board')) refresh();
    }
  });
}

function hostReceive(entry, m) {
  if (m.t === 'hello') {
    entry.cid = m.cid;
    entry.name = String(m.name || 'Gjest').slice(0, 16);
    if (app.state) {
      // gjenoppkobling midt i spillet
      let old = app.conns.find((c) => c.cid === m.cid && c !== entry);
      // ny enhet / nettleser: ta over en frakoblet plass med samme navn
      if (!old) old = app.conns.find((c) => !c.conn && c.name.toLowerCase() === entry.name.toLowerCase());
      if (!old) {
        const free = app.conns.filter((c) => !c.conn).map((c) => c.name);
        entry.conn.send({ t: 'err', msg: free.length ? `Spillet er i gang. Bruk samme navn som før: ${free.join(', ')}` : 'Spillet har allerede startet.' });
        return;
      }
      const nc = entry.conn, prevConn = old.conn;
      old.conn = nc;
      old.cid = m.cid;
      entry.merged = old;
      // samme spiller er åpnet et annet sted: si fra til den gamle, så den ikke prøver å koble til igjen (unngår evig frem og tilbake)
      if (prevConn && prevConn !== nc) { try { prevConn.send({ t: 'replaced' }); } catch (e) { /* */ } setTimeout(() => { try { prevConn.close(); } catch (e) { /* */ } }, 300); }
      nc.onMessage((mm) => hostReceive(old, mm));
      saveHost();
      setTimeout(refresh, 0);
      nc.send({ t: 'welcome', pid: old.pid });
      nc.send({ t: 'state', s: app.state });
      toast(`${old.name} er tilbake.`);
      return;
    }
    if (app.conns.length >= 5) { entry.conn.send({ t: 'err', msg: 'Spillet er fullt.' }); return; }
    const dup = app.conns.find((c) => c.cid === m.cid);
    if (dup) app.conns = app.conns.filter((c) => c !== dup);
    app.conns.push(entry);
    entry.conn.send({ t: 'lobby' });
    drawLobby();
    return;
  }
  if (m.t === 'act' && app.state) {
    if (!m.a || m.a.pid !== entry.pid) return;
    dispatch(m.a, entry);
  }
}

function hostStart() {
  const opts = readOpts($('#app'));
  const myname = $('[name=myname]').value.trim() || 'Vert';
  localStorage.setItem(NAME, myname);
  const nHum = app.conns.length + 1;
  const ais = app.lobby.ai.slice(0, 6 - nHum);
  const names = [myname, ...app.conns.map((c) => c.name), ...ais.map((_, j) => AI.AI_NAMES[nHum + j])];
  app.conns.forEach((c, i) => (c.pid = i + 1));
  app.state = E.newGame({ names, ai: [null, ...app.conns.map(() => null), ...ais], ...opts });
  app.conns.forEach((c) => c.conn?.send({ t: 'welcome', pid: c.pid }));
  app.hostKind = app.lobby.kind;
  app.code = app.lobby.code;
  broadcast();
  app.lobby = null;
  saveHost();
  startPing();
  gameScreen();
}

// Vert: tilbake til venterommet etter et spill, med de samme tilkoblede spillerne (og AI-ene)
function backToLobby() {
  const prev = app.state;
  if (!prev || app.mode !== 'host') return;
  const o = prev.opts || {};
  app.conns = app.conns.filter((c) => c.conn && c.conn.open !== false);
  app.conns.forEach((c) => { c.pid = -1; c.merged = null; });
  app.lobby = { kind: app.hostKind, code: app.code, ai: prev.players.map((p) => p.ai).filter(Boolean), status: '',
    opts: { sea: o.sea, events: o.events, theme: o.theme, speed: o.speed, vp: o.vp === (o.sea ? 12 : 10) ? undefined : o.vp } };
  app.state = null;
  localStorage.removeItem(HOSTED);
  app.conns.forEach((c) => c.conn.send({ t: 'lobby' }));
  drawLobby();
}

function saveHost() {
  if (app.mode !== 'host' || !app.state) return;
  if (app.state.phase === 'over') { localStorage.removeItem(HOSTED); return; }
  localStorage.setItem(HOSTED, JSON.stringify({ code: app.code, kind: app.hostKind, state: app.state, at: Date.now(),
    seats: app.conns.map((c) => ({ cid: c.cid, name: c.name, pid: c.pid })) }));
}
// Hold skjermen våken i flerspill: en mobil som sovner, mister forbindelsen (særlig uten internett, der det må nye QR-koder til)
async function keepAwake(on) {
  try {
    if (!on) { app.wakeLock?.release(); app.wakeLock = null; return; }
    if (app.wakeLock && !app.wakeLock.released) return;
    if ('wakeLock' in navigator && document.visibilityState === 'visible') app.wakeLock = await navigator.wakeLock.request('screen');
  } catch (e) { /* ikke støttet eller nektet */ }
}
function startPing() {
  keepAwake(true);
  clearInterval(app.pingT);
  app.pingT = setInterval(() => {
    if (app.mode === 'host') app.conns.forEach((c) => c.conn?.send({ t: 'ping' }));
    else if (app.mode === 'client' && app.host && !app.reconnecting) {
      // stille i 15 s: koble på nytt hvis kanalen er lukket; er den fortsatt åpen, gi verten 30 s (vertens mobil kan ligge i bakgrunnen)
      const quiet = Date.now() - app.lastMsg;
      if (quiet > 30000 || (quiet > 15000 && !app.host.open)) lostHost();
    }
  }, 4000);
}

// Vert: start opp igjen etter oppfrisking, med samme romkode og spill
async function rehost(h) {
  leaveNet();
  app.mode = 'host'; app.me = 0;
  app.state = h.state; app.code = h.code; app.hostKind = h.kind;
  app.conns = h.seats.map((x) => ({ conn: null, pid: x.pid, cid: x.cid, name: x.name }));
  gameScreen();
  startPing();
  if (h.kind === 'wifi') { startWifiServer(); toast('Spillet er gjenopprettet. Gjestene kobler til igjen automatisk når de er på wifisonen din.', 6000); return; }
  if (h.kind !== 'online') { toast('Spillet er gjenopprettet. Koble til spillerne på nytt via menyen (☰).', 6000); return; }
  toast('Åpner rommet igjen…', 3000);
  let announced = false;
  // romkoden kan være opptatt i noen sekunder etter at siden ble lukket; rommet prøver selv igjen til det lykkes
  app.peer = N.openRoom(h.code, onGuest, (st) => {
    if (st === 'open' && !announced) { announced = true; toast(`Rom ${h.code} er åpent igjen. Spillerne kobles til automatisk.`, 5000); }
  });
}

function broadcast() {
  for (const c of app.conns) if (c.conn) c.conn.send({ t: 'state', s: app.state });
}
app.test = { broadcast: () => broadcast(), refresh: () => refresh() }; // brukes av nettleser-tester

// ================= Spill uten nett: vertens wifisone =================
// Verten (Android-appen) er spilltjener på sin egen wifisone. Gjester åpner spillet fra verten.
function wifiChoice() {
  const inApp = WF.inApp();
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Spill uten nett</h2>
    <p>For fly, hytte og andre steder uten internett. Én spiller med Android-mobil er vert og deler wifisone. iPhone og Android kan spille sammen.</p>
    <button class="big primary" data-a="search">🔍 Søk etter lokale spill</button>
    ${inApp ? '<button class="big" data-a="host">📡 Start spill (jeg er vert)</button>'
    : `<p class="small">Verten trenger Fjordheim-appen for Android (gratis): <a href="${WF.APK_URL}">Last ned appen</a>. Last den ned før dere reiser.</p>`}
    ${inApp ? '' : `<details class="addr"><summary>Fant ikke spillet? Skriv inn adressen fra vertens skjerm</summary>
      <input name="addr" placeholder="192.168.43.1" inputmode="url" autocomplete="off"><button data-a="go">Åpne</button></details>`}
    <button class="big" data-a="lan">📶 Bare nettleser: koble til med QR-koder</button>
    <details><summary>Slik gjør dere</summary><ol>
      <li>Verten åpner Fjordheim-appen, trykker «Spill uten nett» → «Start spill» → «Start wifisone for spillet». Mobildata trengs ikke.</li>
      <li>Gjestene slår på wifi (det er lov i flymodus) og skanner wifi-koden på vertens skjerm med kameraet.</li>
      <li>Gjestene åpner Fjordheim og trykker «Søk etter lokale spill». Finnes ikke spillet, skann QR-koden på vertens skjerm med kameraet.</li></ol>
      <p>Appens wifisone får nytt navn og passord hver gang, så gjestene skanner wifi-koden på nytt. Bruker dere vanlig wifisone i stedet, kan dere koble til én gang før reisen, så husker mobilene den. På Android virker søket best i appen.</p></details>
  </div>`);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'host') hostLobby('wifi');
    if (a === 'search') wifiSearch();
    if (a === 'lan') lanChoice();
    if (a === 'go') { const h = hostAddr($('[name=addr]').value); if (h) location.href = `http://${h}/`; else toast('Skriv inn adressen, f.eks. 192.168.43.1'); }
  };
}

// «192.168.43.1», «http://192.168.43.1:8737/» → «192.168.43.1:8737»
function hostAddr(txt) {
  const t = String(txt || '').trim().replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  if (!t) return null;
  return /:\d+$/.test(t) ? t : `${t}:${WF.PORT}`;
}

async function wifiSearch() {
  if (!WF.inApp()) { location.href = WF.LOCAL_URL; return; } // nettleser: iPhone finner «fjordheim.local» på wifisonen
  leaveNet();
  const found = new Map();
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Søk etter lokale spill</h2>
    <p class="muted" id="st">Søker… Sjekk at wifi er på og at du er koblet til vertens wifisone.</p>
    <div id="found"></div>
    <details class="addr"><summary>Skriv inn adressen fra vertens skjerm</summary>
      <input name="addr" placeholder="192.168.43.1" inputmode="url" autocomplete="off"><button data-a="go">Koble til</button></details></div>`);
  const draw = () => {
    if (!$('#found')) return;
    $('#found').innerHTML = [...found.values()].map((h) => `<button class="big primary" data-host="${esc(h.ip)}:${h.port}">🎲 Bli med i ${esc(h.name)} sitt spill</button>`).join('');
    $('#st').textContent = found.size ? 'Fant spill:' : $('#st').textContent;
  };
  const gen = app.netGen;
  const stop = await WF.search((h) => { if (gen === app.netGen) { found.set(h.ip, h); draw(); } });
  if (gen !== app.netGen) return stop();
  app.stopSearch = stop;
  setTimeout(() => { if (gen === app.netGen && !found.size && $('#st')) $('#st').textContent = 'Fant ingen spill ennå. Er du koblet til vertens wifisone (skann wifi-koden på vertens skjerm), og har verten trykket «Start spill»? Søket fortsetter…'; }, 8000);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const h = e.target.closest('[data-host]')?.dataset.host;
    if (a === 'back') { leaveNet(); wifiChoice(); }
    if (h) wifiJoin(WF.wsUrl(h));
    if (a === 'go') { const x = hostAddr($('[name=addr]').value); if (x) wifiJoin(WF.wsUrl(x)); }
  };
}

async function wifiJoin(url) {
  leaveNet();
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2 id="ttl">Bli med i spillet</h2>
    <label>Ditt navn: <input name="myname" value="${esc(myName())}" maxlength="16"></label>
    <button class="big primary" data-a="go">Bli med</button><p class="muted" id="st"></p></div>`);
  const base = url.replace(/^ws/, 'http').replace(/\/ws$/, '');
  WF.hostMeta(WF.servedByHost() ? '' : base).then((m) => { if (m?.name && $('#ttl')) $('#ttl').textContent = `Bli med i ${m.name} sitt spill`; });
  let busy = false;
  $('#app').onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'go' && !busy) {
      busy = true;
      $('#st').textContent = 'Kobler til…';
      try { const conn = await WF.joinWs(url); app.code = url; connectedToHost(conn); }
      catch (err) { $('#st').textContent = err.message || String(err); }
      busy = false;
    }
  };
}

async function startWifiServer() {
  const gen = app.netGen;
  try {
    const info = await WF.startHost($('[name=myname]')?.value || myName() || 'Vert', onGuest);
    if (gen !== app.netGen) return;
    app.wifiAddr = WF.bestAddress(info.addresses);
  } catch (e) { toast(e.message || String(e), 6000); }
  if (app.lobby) drawLobby();
  clearInterval(app.wifiT);
  app.wifiT = setInterval(() => refreshWifiAddr(false), 5000); // wifisonen slås ofte på etterpå
  // brukte verten appens wifisone sist, startes den av seg selv
  if (WF.hostRunning() && WF.hotspotSupported() && localStorage.getItem(HOTSPOT) === '1' && !WF.hotspotNow()) startHotspot();
}

async function refreshWifiAddr(manual) {
  if (!WF.hostRunning()) { clearInterval(app.wifiT); return; }
  const ip = WF.bestAddress((await WF.hostInfo()).addresses);
  if (ip !== app.wifiAddr) {
    app.wifiAddr = ip;
    redrawWifiHelp();
  } else if (manual) toast(ip ? `Adressen er ${ip}` : 'Fant ingen wifisone ennå.');
}

// Appens egen wifisone: verten slipper å gå til innstillingene
const HOTSPOT = 'fjordheim-hotspot';
async function startHotspot() {
  if (app.hs?.busy) return;
  const gen = app.netGen;
  app.hs = { busy: true };
  redrawWifiHelp();
  try {
    const hs = await WF.startHotspot(() => { app.hs = { err: 'Wifisonen ble slått av. Start den igjen, så får gjestene en ny wifi-kode.' }; redrawWifiHelp(); });
    if (gen !== app.netGen) return;
    localStorage.setItem(HOTSPOT, '1');
    app.hs = null;
    app.qrStep = 1;
    if (hs.ip) app.wifiAddr = hs.ip;
    await refreshWifiAddr(false);
  } catch (e) {
    app.hs = { err: e.message || String(e), code: e.code };
  }
  if (app.hs?.busy) app.hs = null;
  redrawWifiHelp();
}
function stopHotspotByUser() {
  localStorage.setItem(HOTSPOT, '0');
  WF.stopHotspot();
  app.hs = null;
  setTimeout(() => refreshWifiAddr(false), 800);
  redrawWifiHelp();
}
function redrawWifiHelp() {
  document.querySelectorAll('.wifihelp').forEach((el) => { el.outerHTML = wifiHostHelp(el.dataset.menu === '1'); });
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-wh]')?.dataset.wh;
  if (!a) return;
  if (a === 'hsstart') startHotspot();
  if (a === 'hsstop') stopHotspotByUser();
  if (a === 'step1' || a === 'step2') { app.qrStep = a === 'step1' ? 1 : 2; redrawWifiHelp(); }
  if (a === 'refresh') refreshWifiAddr(true);
  if (a.startsWith('set-')) WF.openSettings(a.slice(4));
});

function wifiHostHelp(inMenu) {
  const ip = app.wifiAddr;
  const hs = WF.hotspotNow();
  const head = `<div class="wifihelp" data-menu="${inMenu ? 1 : 0}">${inMenu ? '<h3>Gjester uten nett</h3>' : ''}`;
  const foot = '<p class="small muted">Hold appen åpen med skjermen på mens dere spiller. Spillet går gjennom denne mobilen.</p></div>';
  if (hs) {
    const step = app.qrStep === 2 ? 2 : 1;
    return `${head}<p>📡 <b>Wifisonen for spillet er på.</b> Ingen internett eller mobildata trengs.</p>
      <div class="qrsteps"><button data-wh="step1" class="${step === 1 ? 'primary' : ''}">1. Koble til wifi</button><button data-wh="step2" class="${step === 2 ? 'primary' : ''}">2. Åpne spillet</button></div>
      ${step === 1 ? `<p class="small">Gjestene skanner koden med kameraet og trykker «Koble til».</p>
        <div class="qr">${N.qrSvg(WF.wifiQrText(hs))}</div>
        <p class="small center">Wifi: <b>${esc(hs.ssid)}</b>${hs.password ? ` · Passord: <b>${esc(hs.password)}</b>` : ''}</p>
        <button data-wh="step2">Neste: åpne spillet →</button>`
      : `<p class="small">Når gjestene er på wifien: skann denne, eller åpne Fjordheim og trykk «Søk etter lokale spill».</p>
        ${ip ? `<div class="qr">${N.qrSvg(WF.pageUrl(ip))}</div><p class="roomcode"><b>${esc(ip)}</b></p>` : '<p class="warn">Venter på adressen til wifisonen…</p>'}
        <button data-wh="step1">← Wifi-koden</button>`}
      <p><button class="tiny" data-wh="hsstop">Slå av wifisonen</button></p>${foot}`;
  }
  const can = WF.hotspotSupported();
  const busy = app.hs?.busy;
  const err = app.hs?.err;
  const fix = { LOCATION_OFF: ['set-location', 'Åpne posisjonsinnstillinger'], PERMISSION_DENIED: ['set-app', 'Åpne appens tillatelser'] }[app.hs?.code] || ['set-hotspot', 'Åpne innstillinger for wifisone'];
  return `${head}${can ? `<button class="big primary" data-wh="hsstart" ${busy ? 'disabled' : ''}>📡 ${busy ? 'Starter wifisonen…' : 'Start wifisone for spillet'}</button>
      <p class="small muted">Rett fra appen, uten innstillinger og mobildata. Gjestene kobler seg på med en QR-kode.</p>` : ''}
    ${err ? `<p class="warn">${esc(err)}</p><button class="tiny" data-wh="${fix[0]}">${fix[1]}</button>` : ''}
    ${can ? '<h4>Eller med vanlig wifisone eller wifi</h4>' : ''}
    <ol><li>Slå på <b>wifisone</b> på denne mobilen (Innstillinger → Wifisone)${can ? '' : '. Mobildata trengs ikke'}. <button class="tiny" data-wh="set-hotspot">Åpne innstillinger</button></li>
    <li>De andre kobler seg på wifisonen, åpner Fjordheim og trykker <b>«Søk etter lokale spill»</b>.</li></ol>
    ${ip ? `<p class="small">Eller skann med kameraet, eller skriv inn adressen:</p><div class="qr">${N.qrSvg(WF.pageUrl(ip))}</div><p class="roomcode"><b>${esc(ip)}</b></p>`
    : `<p class="${can ? 'small muted' : 'warn'}">Fant ingen wifisone ennå. Slå den på, så dukker adressen opp her.</p>`}
    ${inMenu ? '' : '<button class="tiny" data-wh="refresh">Oppdater adressen</button>'}${foot}`;
}

// ================= Lokalt nett (manuell) =================
function lanChoice() {
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Lokalt nett uten internett</h2>
    <p>Koble enheter direkte på samme wifi, uten server og uten internett. Én enhet er vert. Bare nettleser, ingen app.</p>
    <details open><summary>✈️ På fly eller uten wifi</summary><ol>
      <li>Én med <b>Android</b> slår på <b>wifisone</b> (Innstillinger → Wifisone). Det virker i flymodus og uten mobildata. En iPhone kan ikke dele wifisone uten mobildekning.</li>
      <li>Alle andre slår på wifi (lov i flymodus) og kobler seg på wifisonen. Tips: gjør det én gang før reisen, så huskes den.</li>
      <li>Hvem som helst kan være vert i spillet. Verten viser en QR-kode, gjesten skanner den og viser sin kode tilbake. Send mobilene bortover raden hvis dere sitter spredt.</li></ol>
      <p class="small muted">Vil dere slippe QR-kodene? Med Fjordheim-appen for Android kan verten bruke «Spill uten nett», der gjestene bare trykker «Søk etter lokale spill».</p></details>
    <button class="big primary" data-a="host">Jeg er vert</button>
    <button class="big" data-a="guest">Jeg vil bli med</button>
    <p class="small muted">Har dere internett, er «Nettspill» enklere og virker også på samme Wi-Fi.</p></div>`);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'host') hostLobby('lan');
    if (a === 'guest') lanGuest();
  };
}

function codeBox(code) {
  return `<div class="qr">${N.qrSvg(code)}</div>
    <details><summary>Vis som tekst</summary><textarea readonly class="code">${code}</textarea></details>
    <button data-a="copycode">Kopier kode</button>`;
}

function readerBox() {
  return `<div class="reader"><button data-a="scan">📷 Skann QR-kode</button><video playsinline muted hidden></video>
    <textarea class="code" name="incoming" placeholder="…eller lim inn koden her"></textarea>
    <button class="primary" data-a="use">Bruk koden</button></div>`;
}

function wireReader(root, onCode) {
  let stop = null;
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'scan') {
      const v = $('video', root);
      v.hidden = false;
      try { stop = await N.scanQr(v, (txt) => { v.hidden = true; $('[name=incoming]', root).value = txt; onCode(txt); }); }
      catch (err) { toast('Fikk ikke tilgang til kamera.'); v.hidden = true; }
    }
    if (a === 'use') onCode($('[name=incoming]', root).value);
    if (a === 'copycode') navigator.clipboard?.writeText($('textarea.code', root).value).then(() => toast('Kopiert.'));
  });
  return () => stop && stop();
}

async function lanHostAdd(added = 0) {
  const pending = await N.manualHostOffer();
  if (app.lobby) app.lobby.pending = pending;
  modal(`<h3>${added ? `✅ ${added} spiller${added > 1 ? 'e' : ''} koblet til. Neste spiller:` : 'Legg til spiller'}</h3><p>1. La gjesten skanne denne invitasjonen:</p>${codeBox(pending.code)}
    <p>2. Skann eller lim inn svarkoden fra gjesten:</p>${readerBox()}<button data-a="close">${added ? 'Ferdig, ingen flere' : 'Avbryt'}</button>`, (m, close) => {
    let busy = false, usedCode = null;
    const stopCam = wireReader(m, async (code) => {
      code = (code || '').trim();
      if (!code) return toast('Skann eller lim inn svarkoden først.');
      if (busy || code === usedCode) return; // samme svar to ganger (skann + knapp) skal ikke brukes på nytt
      busy = true;
      const st = $('.lanstatus', m) || m.appendChild(Object.assign(document.createElement('p'), { className: 'lanstatus muted' }));
      st.textContent = 'Kobler til…';
      try {
        const conn = await withTimeout(pending.complete(code), 25000, 'Fikk ikke kontakt. Sjekk at begge er på samme wifi eller wifisone (gjestenett eller «AP-isolasjon» kan blokkere). Har dere internett, bruk «Nettspill» i stedet.');
        usedCode = code;
        if (app.lobby) app.lobby.pending = null;
        stopCam(); close();
        onGuest(conn);
        toast('Spiller koblet til!');
        // i venterommet: lag neste invitasjon med en gang, så verten slipper å trykke for hver gjest
        if (app.lobby && app.conns.length + 1 + app.lobby.ai.length < 6) lanHostAdd(added + 1);
      } catch (err) { st.textContent = err.message || String(err); toast(err.message || String(err), 6000); }
      busy = false;
    });
    m.addEventListener('click', (e) => { if (e.target.closest('[data-a=close]')) { stopCam(); pending.cancel(); close(); } });
  });
}

function withTimeout(p, ms, msg) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}

function lanGuest() {
  leaveNet();
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Bli med på lokalt nett</h2>
    <label>Ditt navn: <input name="myname" value="${esc(myName())}" maxlength="16"></label>
    <p>1. Skann invitasjonen på vertens skjerm:</p>${readerBox()}<div id="answer"></div></div>`);
  $('#app').onclick = (e) => { if (e.target.closest('[data-a=back]')) home(); };
  let lastOffer = null;
  wireReader($('#app .page'), async (code) => { // lyttere på .page forsvinner med skjermen (unngår doble svar)
    code = (code || '').trim();
    if (!code || code === lastOffer) return; // samme invitasjon to ganger ville laget et nytt svar som ikke passer
    lastOffer = code;
    try {
      const { code: ans, opened } = await N.manualGuestAnswer(code);
      $('#answer').innerHTML = `<p>2. Vis denne svarkoden til verten:</p>${codeBox(ans)}<p class="muted">Venter på verten…</p>`;
      const conn = await opened;
      app.code = null;
      connectedToHost(conn);
    } catch (err) { lastOffer = null; toast(err.message || 'Ugyldig kode.'); }
  });
}

// ================= Nettspill: klient =================
function joinScreen(code = '') {
  leaveNet();
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Bli med i nettspill</h2>
    <label>Ditt navn: <input name="myname" value="${esc(myName())}" maxlength="16"></label>
    <label>Romkode: <input name="code" value="${esc(code)}" maxlength="5" inputmode="numeric" autocomplete="off" placeholder="123" class="codeinput"></label>
    <button class="big primary" data-a="go">Koble til</button><p class="muted" id="st"></p></div>`);
  $('#app').onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'go') {
      const c = $('[name=code]').value.trim().toUpperCase();
      if (c.length < 3) return toast('Skriv inn romkoden (3 siffer).');
      $('#st').textContent = 'Kobler til…';
      try { app.code = c; connectedToHost(await N.joinOnline(c)); }
      catch (err) { $('#st').textContent = err.message || String(err); }
    }
  };
}

function connectedToHost(conn) {
  const name = $('[name=myname]')?.value.trim() || myName() || 'Gjest';
  localStorage.setItem(NAME, name);
  app.mode = 'client';
  app.host = conn;
  app.lastMsg = Date.now();
  app.reconnecting = false; app.kick = null; app.replaced = false;
  clearTimeout(app.retryT);
  $('.lost.net')?.remove();
  const saveJoined = () => { if (app.code) localStorage.setItem(JOINED, JSON.stringify({ code: app.code, at: Date.now() })); };
  saveJoined();
  startPing();
  let lastSave = Date.now();
  conn.onMessage((m) => {
    if (app.host !== conn) return; // gammel forbindelse
    app.lastMsg = Date.now();
    if (app.lastMsg - lastSave > 60000) { lastSave = app.lastMsg; saveJoined(); }
    if (m.t === 'lobby') {
      app.state = null; // ny runde: neste «state» tegner spillet på nytt
      screen(`<div class="page"><h2>Koblet til!</h2><p>Venter på at verten starter spillet…</p><button data-a="back">Forlat</button></div>`);
      $('#app').onclick = (e) => { if (e.target.closest('[data-a=back]')) { localStorage.removeItem(JOINED); home(); } };
    }
    if (m.t === 'welcome') app.me = m.pid;
    if (m.t === 'replaced') {
      app.replaced = true;
      app.host = null;
      clearTimeout(app.retryT); app.kick = null;
      banner('Spillet ditt ble åpnet et annet sted (en annen fane eller app). Denne er koblet fra.', [['takeover', 'Spill her i stedet'], ['home', 'Til hovedmenyen']]);
      return;
    }
    if (m.t === 'err') toast(m.msg, 5000);
    if (m.t === 'state') {
      const first = !app.state;
      app.state = m.s;
      if (first || !$('#board')) gameScreen(); else refresh();
    }
  });
  conn.onClose(() => { if (app.host === conn) lostHost(); });
  conn.send({ t: 'hello', name, cid: CID });
  // NB: klikkhåndteringen i spillet (onPanelClick) skal ikke overskrives ved gjenoppkobling
  if (!$('#board')) $('#app').onclick = (e) => { if (e.target.closest('[data-a=back]')) { localStorage.removeItem(JOINED); home(); } };
}

// Klient: mistet verten – prøv automatisk igjen med samme romkode.
// Etter en stund uten hell stopper forsøkene, og brukeren velger selv. «Til hovedmenyen» virker alltid.
const MAX_TRIES = 8;
function lostHost() {
  if (app.reconnecting || app.replaced || app.mode !== 'client') return;
  app.reconnecting = true;
  const old = app.host;
  app.host = null;
  try { old?.close(); } catch (e) { /* */ }
  if (!app.code) { // lokalt nett med QR: må skanne ny kode
    banner('Mistet forbindelsen til verten. Be verten trykke ☰ → «Koble til spiller», og skann koden på nytt.', [['lan', 'Skann ny kode'], ['home', 'Til hovedmenyen']]);
    return;
  }
  reconnectLoop((tries, msg) => banner(`Mistet forbindelsen. Kobler til ${roomLabel(app.code)} igjen… ${msg ? `<small>${esc(msg)}</small>` : ''} (forsøk ${tries}/${MAX_TRIES})`, [['retry', 'Prøv nå'], ['home', 'Til hovedmenyen']]),
    () => banner(`Får ikke kontakt med verten (${roomLabel(app.code)}). ${isWsCode(app.code) ? 'Sjekk at du er på vertens wifisone, og at verten har spillet åpent.' : 'Sjekk at verten har spillet åpent og er på nett.'}`, [['retry', 'Prøv igjen'], ['home', 'Til hovedmenyen']]),
    () => toast('Tilkoblet igjen!'));
}

// felles gjenoppkoblingsløkke for klienten
function reconnectLoop(onTry, onGiveUp, onOk) {
  const gen = app.netGen;
  let tries = 0, busy = false;
  clearTimeout(app.retryT);
  const attempt = async () => {
    if (gen !== app.netGen || busy) return;
    clearTimeout(app.retryT);
    busy = true;
    tries++;
    onTry(tries, app.lastErr);
    try {
      const conn = await joinByCode(app.code);
      if (gen !== app.netGen) { try { conn.close(); } catch (e) { /* */ } return; } // brukeren har gått videre
      app.lastErr = '';
      connectedToHost(conn);
      onOk();
    } catch (e) {
      if (gen !== app.netGen) return;
      app.lastErr = e?.message || String(e);
      busy = false;
      if (tries >= MAX_TRIES) { app.kick = () => { tries = 0; attempt(); }; onGiveUp(); return; }
      app.retryT = setTimeout(attempt, Math.min(6000, 1500 + 1000 * tries));
    }
  };
  // «Prøv nå», og når appen blir synlig eller får nett igjen: prøv straks
  app.kick = () => { if (tries >= MAX_TRIES) tries = 0; attempt(); };
  attempt();
}

function banner(html, btns) {
  let el = $('.lost.net');
  if (!el) { el = document.createElement('div'); el.className = 'lost net'; document.body.appendChild(el); }
  el.innerHTML = `<div>${html}</div>${btns.map(([a, l]) => `<button data-lost="${a}" class="${a === 'home' ? '' : 'primary'}">${l}</button>`).join('')}`;
  el.onclick = (e) => {
    const a = e.target.closest('[data-lost]')?.dataset.lost;
    if (a === 'home') { el.remove(); localStorage.removeItem(JOINED); app.state = null; home(); }
    if (a === 'retry') app.kick?.();
    if (a === 'takeover') { app.replaced = false; app.reconnecting = false; lostHost(); }
    if (a === 'lan') { el.remove(); const st = app.state; lanGuest(); app.state = st; }
  };
}

function rejoinGame(code) {
  leaveNet();
  app.code = code;
  app.mode = 'client';
  screen(`<div class="page"><h2>Kobler til ${roomLabel(code)} igjen…</h2><p class="muted" id="st">Venter på verten.</p>
    <button class="big primary" data-a="retry">🔄 Prøv nå</button><button class="big" data-a="back">🏠 Til hovedmenyen</button></div>`);
  $('#app').onclick = (e) => {
    if (e.target.closest('[data-a=back]')) { localStorage.removeItem(JOINED); home(); }
    if (e.target.closest('[data-a=retry]')) app.kick?.();
  };
  reconnectLoop((tries, msg) => { if ($('#st')) $('#st').textContent = `${msg ? msg + ' ' : ''}Prøver… (forsøk ${tries}/${MAX_TRIES})`; },
    () => { if ($('#st')) $('#st').textContent = `Får ikke kontakt med verten. ${app.lastErr || ''} Sjekk at verten har spillet åpent, og trykk «Prøv nå» – eller gå til hovedmenyen.`; },
    () => {});
}

// ================= Handlinger =================
function dispatch(a, fromEntry, quiet) {
  if (app.mode === 'client') { app.host?.send({ t: 'act', a }); return; }
  const r = E.apply(app.state, a);
  if (r.error) {
    if (fromEntry) fromEntry.conn?.send({ t: 'err', msg: r.error }); else if (!quiet) toast(r.error); else console.warn('AI:', r.error, a);
    return;
  }
  app.state = r.state;
  if (app.mode === 'host') { broadcast(); saveHost(); }
  save();
  refresh();
}

// Hvem ser vi spillet som?
function viewer() {
  const s = app.state;
  if (app.mode !== 'local') return app.me;
  let p = E.currentActor(s);
  if (s.phase === 'discard') { const h = Object.keys(s.discard).map(Number).find((q) => !AI.isAi(s, q)); if (h !== undefined) p = h; }
  if (AI.isAi(s, p)) p = app.lastHuman ?? s.players.findIndex((x) => !x.ai);
  app.lastHuman = p;
  return p;
}
const mine = (pid) => !(app.state && AI.isAi(app.state, pid)) && (app.mode === 'local' || pid === app.me);

// ================= Spillskjerm =================
function gameScreen() {
  setTheme(app.state?.opts?.theme);
  closeModals();
  app.lastRollId = app.state.rollId || 0;
  $('#app').innerHTML = `<div class="game">
    <div class="boardwrap"><svg id="board" xmlns="http://www.w3.org/2000/svg"></svg>
      <button class="menubtn" data-a="menu" title="Meny">☰</button>
      <div id="gstatus" class="gstatus"></div>
      <div id="confirm" class="confirmbar" hidden></div>
      <div class="zoom"><button data-z="1.25">＋</button><button data-z="0.8">－</button><button data-z="0">⟲</button></div>
      </div>
    <aside class="panel" id="panel"></aside></div>`;
  $('#board').addEventListener('click', onBoardClick);
  $('#confirm').addEventListener('click', (e) => { const c = e.target.closest('[data-c]')?.dataset.c; if (c) { e.stopPropagation(); confirmPlacement(c === 'ok'); } });
  setupZoom($('.boardwrap'), $('#board'));
  landscapeHint();
  $('#app').onclick = onPanelClick;
  refresh();
}

// husk forrige ressurser for å vise «+N» og gul blink
const gains = {}; // pid -> {res: {r: {n, until}}, total: {n, until}}
let prevRes = null, prevGame = null, prevSteal, prevClaim;
function trackGains(s) {
  const now = Date.now();
  // et tyveri er skjult: tyven vises bare med «+1 kort», ikke hvilken ressurs
  const stole = s.lastSteal && s.lastSteal.id !== prevSteal ? s.lastSteal : null;
  prevSteal = s.lastSteal?.id;
  // tap som andre påfører deg (tyveri, oppkjøp) blinker rødt med «−N»
  const claim = s.lastClaim && s.lastClaim.id !== prevClaim ? s.lastClaim : null;
  prevClaim = s.lastClaim?.id;
  if (prevRes && prevGame === s.players.map((p) => p.name).join()) {
    s.players.forEach((p, i) => {
      const g = (gains[i] ||= { res: {}, total: null, pub: {}, hidden: null });
      g.pub ||= {};
      let tot = 0;
      for (const r of RES) {
        let d = p.res[r] - (prevRes[i]?.[r] ?? p.res[r]);
        if (d > 0) { g.res[r] = { n: d, until: now + 2500 }; tot += d; }
        g.loss ||= {}; g.publoss ||= {};
        if (d < 0 && ((stole && stole.from === i && stole.r === r) || (claim && claim.p !== i && claim.r === r))) g.loss[r] = { n: -d, until: now + 2600 };
        // offentlig tap (kjøp, handel, bankbytte, kast, oppkjøp) vises ved navnet; et tyveri er skjult: bare «−1 kort»
        if (d < 0) {
          let lost = -d;
          if (stole && stole.from === i && stole.r === r) { lost -= 1; g.hiddenLoss = { n: 1, until: now + 4000 }; }
          if (lost > 0) g.publoss[r] = { n: lost, until: now + 4000 };
        }
        if (stole && stole.to === i && stole.r === r && d > 0) { d -= 1; g.hidden = { n: 1, until: now + 4000 }; }
        if (d > 0) g.pub[r] = { n: d, until: now + 4000 };
      }
      if (tot > 0) g.total = { n: tot, until: now + 2500 };
    });
  }
  prevRes = s.players.map((p) => ({ ...p.res }));
  prevGame = s.players.map((p) => p.name).join();
}
// åpent kjente ressurser vises kort ved navnet i spillerlisten («korn +1»)
function pubGains(i) {
  const g = gains[i];
  if (!g) return '';
  const now = Date.now();
  const chips = RES.filter((r) => g.pub?.[r]?.until > now).map((r) => `<i class="pchip" style="animation-delay:-${4000 - (g.pub[r].until - now)}ms">${RES_ICON[r]} ${RES_NAME[r].toLowerCase()} +${g.pub[r].n}</i>`);
  if (g.hidden?.until > now) chips.push(`<i class="pchip hid" style="animation-delay:-${4000 - (g.hidden.until - now)}ms">🂠 +1 kort</i>`);
  RES.filter((r) => g.publoss?.[r]?.until > now).forEach((r) => chips.push(`<i class="pchip neg" style="animation-delay:-${4000 - (g.publoss[r].until - now)}ms">${RES_ICON[r]} ${RES_NAME[r].toLowerCase()} −${g.publoss[r].n}</i>`));
  if (g.hiddenLoss?.until > now) chips.push(`<i class="pchip hid neg" style="animation-delay:-${4000 - (g.hiddenLoss.until - now)}ms">🂠 −1 kort</i>`);
  if (chips.length && !refresh.pubT) refresh.pubT = setTimeout(() => { refresh.pubT = null; refresh(); }, 4100);
  return chips.join('');
}
const gainDelay = (pid, r) => { const g = gains[pid] && (r ? gains[pid].res[r] : gains[pid].total); return g ? `style="animation-delay:-${Math.max(0, 2500 - (g.until - Date.now()))}ms"` : ''; };
const lossOf = (pid, r) => { const l = gains[pid]?.loss?.[r]; return l && l.until > Date.now() ? l : null; };
const gainOf = (pid, r) => { const g = gains[pid] && (r ? gains[pid].res[r] : gains[pid].total); return g && g.until > Date.now() ? g.n : 0; };

let lastLogLen = 0;
let lastTurnKey = '';
app.refresh = () => refresh(); // brukes av tester
function refresh() {
  const s = app.state;
  if (!s || !$('#board')) return;
  setTheme(s.opts.theme);
  if (app.pick && (E.currentActor(s) !== app.pick.pid || s.played || !['main', 'roll'].includes(s.phase))) app.pick = null;
  const gs = $('#gstatus');
  if (gs) gs.innerHTML = boardStatus(s);
  const v = viewer();
  const act = E.currentActor(s);
  const myTurn = mine(act);
  // auto-modus for valg på brettet
  let mode = app.build;
  if (s.phase === 'setup' && myTurn) mode = s.setup.need === 'farm' ? 'farm' : (app.build === 'ship' ? 'ship' : 'path');
  else if (s.phase === 'troll' && myTurn) mode = 'troll';
  else if (s.phase === 'roadbuild' && myTurn) mode = app.build === 'ship' ? 'ship' : 'path';
  else if (s.phase !== 'main' || !myTurn) mode = null;
  if (!myTurn || !['main', 'setup', 'roadbuild'].includes(s.phase)) app.build = null;
  const hl = {};
  if (mode === 'farm' || mode === 'town') hl.verts = E.validSpots(s, act, mode);
  if (mode === 'path' || mode === 'ship') hl.edges = E.validSpots(s, act, mode);
  if (mode === 'troll') hl.tiles = E.validSpots(s, act, 'troll');
  hl.me = app.mode === 'local' ? 0 : app.me;
  trackGains(s);
  // «Pow»: et kort ble spilt – vises kort for alle
  if (s.lastPlay && s.lastPlay.id !== app.lastPlayId) {
    if (app.lastPlayId !== undefined || app.playSeen) cardSplash(s, s.lastPlay);
    app.lastPlayId = s.lastPlay.id;
  }
  app.playSeen = true;
  if (s.declined && s.declined.id !== app.lastDeclId) {
    const first = app.lastDeclId === undefined && !app.declSeen;
    app.lastDeclId = s.declined.id;
    if (!first) { app.declUntil = Date.now() + 6000; setTimeout(refresh, 6100); }
  }
  app.declSeen = true;
  // foreløpig plassering: vises, men låses først med grønn ✔
  app.pickMode = mode;
  const spots = hl.verts || hl.edges || [];
  if (app.pending && (app.pending.kind !== mode || !spots.includes(app.pending.at))) app.pending = null;
  if (app.pending) hl.ghost = { ...app.pending, color: s.players[act].color };
  const cb = $('#confirm');
  if (cb) {
    cb.hidden = !app.pending;
    cb.innerHTML = app.pending ? `<span>Plassere ${app.pending.kind === 'town' ? 'borgen' : W[app.pending.kind][1]} her?<small>Trykk igjen eller ✔</small></span><button class="ok" data-c="ok" title="Lås plasseringen">✔</button><button class="no" data-c="no" title="Avbryt">✖</button>` : '';
  }
  // terningkast: felt med tallet blinker gult, og ressurser flyr til spillerne
  let newRoll = false;
  if ((s.rollId || 0) !== app.lastRollId) {
    newRoll = app.lastRollId !== undefined && !!s.dice;
    app.lastRollId = s.rollId || 0;
    if (newRoll) {
      app.diceAnim = true;
      setTimeout(() => { app.diceAnim = false; }, 700);
      const sum = s.dice[0] + s.dice[1];
      if (sum === 7) {
        const roller = s.players[s.turn];
        setTimeout(() => splash(s.opts.theme === 'classic' ? '🦹' : '👹', `${pname(roller)} slo <b>7</b>!`, `${W.Robber} slår til – kast halvparten hvis du har mer enn 7 kort`, true), 650);
      }
      app.hot = { tiles: s.tiles.map((t, i) => (t.n === sum ? i : -1)).filter((i) => i >= 0), until: Date.now() + 2600 };
    }
  }
  if (app.hot && app.hot.until > Date.now()) hl.hot = { tiles: app.hot.tiles, elapsed: 2600 - (app.hot.until - Date.now()) };
  renderBoard($('#board'), s, hl);
  if (newRoll && s.prod && s.prod.length) flyResources(s);
  $('#panel').innerHTML = panelHtml(s, v, act, myTurn, mode);
  fitPanel();
  const lg = $('.log');
  if (lg) lg.scrollTop = lg.scrollHeight;
  lastLogLen = s.log.length;
  dialogs(s, v, act, myTurn);
  // hotseat: skjul hånden ved bytte av spiller
  const key = s.phase === 'setup' ? 'setup' : s.turn + ':' + s.round;
  if (app.mode === 'local' && key !== lastTurnKey && s.phase !== 'setup' && s.phase !== 'over' && s.players.filter((x) => !x.ai).length > 1 && !s.players[s.turn].ai) {
    if (lastTurnKey) passDevice(s.players[s.turn]);
  }
  lastTurnKey = key;
  scheduleAi();
}

// Datamaskinspillere kjøres av verten (eller denne enheten i lokalt spill)
const aiMemo = {};
let aiTimer = null;
function scheduleAi() {
  clearTimeout(aiTimer);
  if (!app.state || (app.mode !== 'local' && app.mode !== 'host')) return;
  if (!app.state.players.some((p) => p.ai)) return;
  let d;
  try { d = AI.decide(app.state, aiMemo); } catch (e) { console.error(e); return; }
  if (!d) return;
  // tempo styres av verten under ⚙ Innstillinger; etter et terningkast ventes det til animasjonen er ferdig
  const base = SPEEDS[app.state.opts.speed || 'normal'].ms;
  const justRolled = app.hot && app.hot.until > Date.now();
  let delay = d.wait || base;
  if (d.a?.type === 'respond' || d.a?.type === 'discard') delay = Math.round(base * 0.7);
  if (d.a?.type === 'endTurn') delay = Math.round(base * 1.2);
  if (justRolled) delay = Math.max(delay, app.hot.until - Date.now() + Math.round(base * 0.6));
  aiTimer = setTimeout(() => {
    if (d.wait) return scheduleAi();
    const before = app.state;
    dispatch(d.a, null, true);
    if (app.state === before) { // ugyldig – avslutt turen for å unngå at spillet stopper
      const p = d.a.pid;
      if (app.state.phase === 'main' && E.currentActor(app.state) === p) dispatch({ type: 'endTurn', pid: p });
    }
  }, delay);
}

const SPEEDS = {
  fast: { name: 'Rask', ms: 700 },
  normal: { name: 'Normal', ms: 1500 },
  slow: { name: 'Rolig', ms: 2500 },
  vslow: { name: 'Svært rolig', ms: 4000 },
};
const PALETTE = [['#c0392b', 'Rød'], ['#2471a3', 'Blå'], ['#f0f0f0', 'Hvit'], ['#e67e22', 'Oransje'], ['#27ae60', 'Grønn'], ['#8e44ad', 'Lilla'],
  ['#f1c40f', 'Gul'], ['#16a5a5', 'Turkis'], ['#e84393', 'Rosa'], ['#8d6e63', 'Brun'], ['#7f8c8d', 'Grå'], ['#1b1b1b', 'Svart']];

// Verten (eller denne enheten) endrer innstillinger direkte i spilltilstanden og sender den ut
function hostSet(fn) {
  if (app.mode === 'client') return toast('Bare verten kan endre innstillingene.');
  const s = structuredClone(app.state);
  fn(s);
  app.state = s;
  if (app.mode === 'host') { broadcast(); saveHost(); }
  save();
  refresh();
}

function settingsDialog() {
  const canEdit = app.mode !== 'client';
  modal(`<h3>⚙ Innstillinger</h3><div class="settings"></div>${canEdit ? '' : '<p class="small muted">Bare verten kan endre innstillingene.</p>'}<button class="primary" data-a="x">Ferdig</button>`, (m, close) => {
    const draw = () => {
      const s = app.state;
      const sp = s.opts.speed || 'normal';
      $('.settings', m).innerHTML = `
        <h4>Tempo for datamaskinspillere</h4>
        <div class="seg">${Object.entries(SPEEDS).map(([k, v]) => `<button data-speed="${k}" class="${sp === k ? 'on primary' : ''}" ${canEdit ? '' : 'disabled'}>${v.name}</button>`).join('')}</div>
        <p class="small muted">Hvor lenge det går mellom hvert trekk AI-spillerne gjør. Etter terningkast venter spillet alltid til animasjonen er ferdig.</p>
        <h4>Flashmeldinger</h4>
        <div class="seg"><button data-splash="1" class="${s.opts.splash !== false ? 'on primary' : ''}" ${canEdit ? '' : 'disabled'}>På</button><button data-splash="0" class="${s.opts.splash === false ? 'on primary' : ''}" ${canEdit ? '' : 'disabled'}>Av</button></div>
        <p class="small muted">Stor melding midt på brettet når noen spiller et kort eller slår 7. Gjelder alle spillerne.</p>
        <h4>Spillerfarger</h4>
        ${s.players.map((p, i) => `<div class="colrow"><span class="nm">${p.ai ? '🤖 ' : ''}${esc(p.name)}</span><div class="swatches">${PALETTE.map(([c, n]) => {
          const taken = s.players.some((o, j) => j !== i && o.color === c);
          return `<button class="sw ${p.color === c ? 'on' : ''}" title="${n}${taken ? ' (opptatt)' : ''}" style="background:${c}" data-col="${i}:${c}" ${canEdit && !taken ? '' : 'disabled'}></button>`;
        }).join('')}</div></div>`).join('')}`;
    };
    draw();
    m.onclick = (e) => {
      const sp = e.target.closest('[data-speed]')?.dataset.speed;
      if (sp) { hostSet((s) => { s.opts.speed = sp; }); draw(); }
      const fl = e.target.closest('[data-splash]')?.dataset.splash;
      if (fl) { hostSet((s) => { s.opts.splash = fl === '1'; }); draw(); }
      const col = e.target.closest('[data-col]')?.dataset.col;
      if (col) { const [i, c] = col.split(':'); hostSet((s) => { s.players[+i].color = c; }); draw(); }
      if (e.target.closest('[data-a=x]')) close();
    };
  });
}

function flyResources(s) {
  const svg = $('#board');
  s.prod.forEach((x, k) => {
    const from = svg.querySelector(`[data-tile="${x.t}"] polygon`);
    const to = svg.querySelector(`[data-tray="${x.p}"]`) || document.querySelectorAll('.players .pl')[x.p];
    if (!from || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'fly';
    el.style.borderColor = s.players[x.p].color;
    el.innerHTML = `${RES_ICON[x.r]} <b>${RES_NAME[x.r].toLowerCase()} +${x.n}</b>`;
    document.body.appendChild(el);
    const sx = a.left + a.width / 2, sy = a.top + a.height / 2;
    const ex = b.left + b.width / 2, ey = b.top + b.height / 2;
    const mx = (sx + ex) / 2, my = Math.min(sy, ey) - 60;
    const anim = el.animate([
      { transform: `translate(${sx}px, ${sy}px) translate(-50%, -50%) scale(.4)`, opacity: 0 },
      { transform: `translate(${sx}px, ${sy - 20}px) translate(-50%, -50%) scale(1.15)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${sx}px, ${sy - 20}px) translate(-50%, -50%) scale(1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${mx}px, ${my}px) translate(-50%, -50%) scale(1)`, opacity: 1, offset: 0.7 },
      { transform: `translate(${ex}px, ${ey}px) translate(-50%, -50%) scale(.6)`, opacity: 0 },
    ], { duration: 2200, delay: 300 + k * 140, easing: 'ease-in-out', fill: 'both' });
    anim.onfinish = () => el.remove();
    setTimeout(() => el.remove(), 5000);
  });
}

// Mobil: gi panelet akkurat nok høyde til at alt ned til «Avslutt tur» synes; resten av skjermen går til brettet
// Mobil: spillet spilles liggende. Installert app låses til liggende der det støttes; ellers vises et hint i stående.
const pname = (pl) => `<b style="color:${pl.color === '#f0f0f0' ? '#fff' : pl.color}">${esc(pl.name)}</b>`;
function cardSplash(s, lp) {
  const pl = s.players[lp.p];
  const steal = lp.card === 'shield' || lp.card === 'claim';
  splash(CARD_ICON[lp.card], `${pname(pl)} spiller <b>${esc(E.CARDS[lp.card].name)}</b>!`, steal ? (lp.card === 'shield' ? `Flytter ${W.robber} og stjeler et kort` : 'Tar en ressurs fra alle de andre') : '', steal);
}
function splash(icon, html, sub, red) {
  if (app.state?.opts?.splash === false) return; // slått av av verten
  document.querySelector('.splash')?.remove();
  const el = document.createElement('div');
  el.className = 'splash' + (red ? ' steal' : '');
  el.innerHTML = `<div class="sp-ico">${icon}</div><div class="sp-txt">${html}</div>${sub ? `<div class="sp-sub">${sub}</div>` : ''}`;
  const r = $('.boardwrap')?.getBoundingClientRect(); // midt over brettet
  if (r) { el.style.left = `${r.left + r.width / 2}px`; el.style.top = `${r.top + r.height / 2}px`; }
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2300);
}

function landscapeHint() {
  try { window.screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) { /* ikke støttet */ }
  const phone = Math.min(window.screen.width, window.screen.height) < 600 && (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches);
  let el = $('.rotate');
  const portrait = innerHeight > innerWidth;
  const show = phone && portrait && $('#board') && !sessionStorage.getItem('fjordheim-portrait');
  if (!show) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('div');
  el.className = 'rotate';
  el.innerHTML = `<div class="rot-ico">📱↻</div><h3>Snu mobilen</h3><p>Spillet spilles liggende – da får brettet mye bedre plass.</p><button data-r="ok">Spill stående likevel</button>`;
  el.onclick = (e) => { if (e.target.closest('[data-r=ok]')) { sessionStorage.setItem('fjordheim-portrait', '1'); el.remove(); } };
  document.body.appendChild(el);
}
window.addEventListener('resize', () => landscapeHint());
window.addEventListener('orientationchange', () => setTimeout(landscapeHint, 200));

function fitPanel() {
  const game = $('.game'), panel = $('#panel'), end = $('[data-a=end]');
  if (!game || !panel || !end) return;
  if (innerWidth > 800 || innerWidth > innerHeight) { game.style.gridTemplateRows = ''; return; } // liggende: side ved side
  const top = panel.getBoundingClientRect().top - panel.scrollTop;
  const need = Math.ceil(end.getBoundingClientRect().bottom - top + 10);
  const rows = `minmax(180px, 1fr) ${Math.min(need, Math.round(innerHeight * 0.72))}px`;
  if (game.style.gridTemplateRows !== rows) game.style.gridTemplateRows = rows;
}
window.addEventListener('resize', () => fitPanel());

function passDevice(pl) {
  modal(`<div class="pass"><h2 style="color:${pl.color === '#f0f0f0' ? '#ddd' : pl.color}">${esc(pl.name)}</h2><p>Din tur! Gi enheten videre.</p><button class="big primary" data-a="ok">Jeg er klar</button></div>`, (m, close, wrap) => {
    wrap.classList.add('opaque'); wrap.dataset.dismiss = 'no';
    m.onclick = (e) => { if (e.target.closest('[data-a=ok]')) close(); };
  });
}

// Spillstatus øverst på brettet – lik for alle: hvem gjør hva nå, og hva som skjedde sist
function boardStatus(s) {
  const act = E.currentActor(s);
  const P = (i) => `<b style="color:${s.players[i].color}">${esc(s.players[i].name)}</b>`;
  const a = P(act);
  const last = [...s.log].reverse().find((l) => !/^—/.test(l.m))?.m || '';
  const lastCard = /spilte «/.test(last) ? last.match(/«(.+)»/)[1] : '';
  let now = '';
  const res = (o) => Object.entries(o).filter(([, n]) => n).map(([r, n]) => `${n} ${RES_ICON[r]}`).join(' ');
  if (s.phase === 'over') now = `🏆 ${P(s.winner)} har vunnet!`;
  else if (s.phase === 'setup') now = `🏗 ${a} plasserer ${s.setup.need === 'farm' ? W.farm[3] : W.path[3]}`;
  else if (s.phase === 'roll') now = `🎲 ${a} skal kaste terningene`;
  else if (s.phase === 'discard') now = `✋ ${W.Robber}! Venter på at ${Object.keys(s.discard).map((i) => P(+i)).join(', ')} kaster kort`;
  else if (s.phase === 'troll') now = lastCard ? `${CARD_ICON.shield} ${a} spilte «${esc(lastCard)}» og skal flytte ${W.robber} nå` : `🎲 ${a} slo 7 og skal flytte ${W.robber} nå`;
  else if (s.phase === 'steal') now = `🫳 ${a} velger hvem som skal miste et kort`;
  else if (s.phase === 'roadbuild') now = `🛠 ${a} bygger ${s.freeRoads} gratis ${s.freeRoads === 1 ? W.path[0].toLowerCase() : W.path[2]}`;
  else if (s.trade) now = `🤝 ${P(s.trade.from)} tilbyr ${res(s.trade.give)} for ${res(s.trade.get)} – venter på svar`;
  else if (app.pick && app.pick.pid === act) now = `${CARD_ICON[app.pick.card]} ${a} spilte «${esc(E.CARDS[app.pick.card].name)}» og velger ressurs${app.pick.n > 1 ? 'er' : ''}`;
  else if (s.phase === 'main') now = `▶ ${a} sin tur: bygger, handler eller avslutter`;
  return `<div class="gs-now">${now}</div>${last && s.phase !== 'over' && !(s.phase === 'troll' && lastCard) ? `<div class="gs-last">${esc(last)}</div>` : ''}`;
}

function statusText(s, v, act, myTurn) {
  const an = esc(s.players[act].name);
  if (s.phase === 'over') return `🏆 ${esc(s.players[s.winner].name)} har vunnet!`;
  if (s.phase === 'setup') return myTurn ? `${an}: plasser ${s.setup.need === 'farm' ? `${W.farm[3]} (trykk på et hjørne)` : `${W.path[3]} ved ${W.farm[1]}`}` : `Venter på ${an}…`;
  if (s.phase === 'roll') return myTurn ? `${an}: kast terningene` : `Venter på at ${an} kaster…`;
  if (s.phase === 'discard') return `${W.Robber}! Spillere med mer enn 7 kort må kaste halvparten.`;
  if (s.phase === 'troll') return myTurn ? `${an}: flytt ${W.robber} (trykk på et felt)` : `${an} flytter ${W.robber}…`;
  if (s.phase === 'steal') return myTurn ? `${an}: velg hvem du vil stjele fra` : `${an} stjeler…`;
  if (s.phase === 'roadbuild') return myTurn ? `${an}: bygg ${s.freeRoads} gratis ${W.path[2]}` : `${an} bygger…`;
  if (app.build) return `Velg hvor du vil bygge ${W[app.build][1]}. <button data-a="cancelbuild">Avbryt</button>`;
  return myTurn ? `${an}: bygg, handle eller avslutt turen` : `${an} sin tur`;
}

const PIPPOS = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]] };
function dieSvg(n) {
  const pips = (PIPPOS[n] || []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${n === 1 ? '#b3261e' : '#222'}"/>`).join('');
  return `<svg class="die ${n ? '' : 'blank'}" viewBox="0 0 100 100"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf5"/><stop offset="1" stop-color="#e6dcc3"/></linearGradient></defs>
    <rect x="4" y="4" width="92" height="92" rx="20" fill="url(#dg)" stroke="#8b6b3a" stroke-width="4"/>${pips || '<text x="50" y="66" text-anchor="middle" font-size="44" fill="#b9a983">?</text>'}</svg>`;
}

function panelHtml(s, v, act, myTurn, mode) {
  const me = s.players[v];
  const players = s.players.map((p, i) => {
    const pts = E.points(s, i, i === v);
    const nres = E.resCount(p.res);
    const ncards = p.cards.length + p.fresh.length;
    return `<div class="pl ${i === act ? 'active' : ''}"><span class="dot" style="background:${p.color}"></span>
      <span class="nm">${p.ai ? '🤖 ' : ''}${esc(p.name)}${i === v && app.mode !== 'local' ? ' (deg)' : ''}${pubGains(i)}</span>
      <span class="st" title="${W.vp} (mål: ${s.opts.vp})">⭐${pts}<small class="of">/${s.opts.vp}</small></span><span class="st ${gainOf(i) ? 'gainp' : ''}" title="Ressurskort">🂠${nres}${gainOf(i) ? ` <i class="plus2" ${gainDelay(i)}>+${gainOf(i)}</i>` : ''}</span><span class="st" title="${W.card}">📜${ncards}</span><span class="st" title="${W.shields}">🛡${p.shields}</span>
      ${s.longest.p === i ? '<span class="badge" title="${W.longest}">🛤</span>' : ''}${s.army.p === i ? '<span class="badge" title="${W.army}">⚔</span>' : ''}</div>`;
  }).join('');
  const canAct = myTurn && s.phase === 'main';
  // handelsforslag: vis på hånden hva du får (+, grønn) og gir (−, rød) hvis handelen gjennomføres
  const tr = s.trade;
  const tIn = tr ? (tr.from === v ? tr.get : tr.give) : {}, tOut = tr ? (tr.from === v ? tr.give : tr.get) : {};
  const pk = app.pick && app.pick.pid === v ? app.pick : null;
  const pkN = (r) => (pk ? pk.sel.filter((x) => x === r).length : 0);
  const res = RES.map((r) => { const g = gainOf(v, r); const ti = (tIn[r] || 0) + (pk && pk.card === 'harvest' ? pkN(r) : 0), to = tOut[r] || 0;
    const lack = tr && tr.from !== v && (tr.get[r] || 0) > me.res[r];
    const ls = lossOf(v, r);
    if (ls && !refresh.lossT) refresh.lossT = setTimeout(() => { refresh.lossT = null; refresh(); }, ls.until - Date.now() + 50);
    return `<div class="res r-${r} ${g ? 'gain' : ''} ${ti ? 'tin' : ''} ${to ? 'tout' : ''} ${lack ? 'lack' : ''} ${ls ? 'loss' : ''}" data-r="${r}" ${g ? gainDelay(v, r) : ls ? `style="animation-delay:-${2600 - (ls.until - Date.now())}ms"` : ''}>${ls ? `<i class="minus" style="animation-delay:-${2600 - (ls.until - Date.now())}ms">−${ls.n}</i>` : ''}${lack ? '<i class="lackx">✖</i>' : ''}${pk && pk.card === 'claim' && pkN(r) ? '<i class="tbadge in">✔</i>' : ''}${g ? `<i class="plus" ${gainDelay(v, r)}>+${g}</i>` : ''}${ti ? `<i class="tbadge in">+${ti}</i>` : ''}${to ? `<i class="tbadge out">−${to}</i>` : ''}<span>${RES_ICON[r]}</span>${ti || to ? `<b class="tnum">${me.res[r]}<i>→</i><em class="${ti > to ? 'up' : 'down'}">${me.res[r] + ti - to}</em></b>` : `<b>${me.res[r]}</b>`}<small>${RES_NAME[r]}</small></div>`; }).join('');
  const btn = (kind, label) => {
    const ok = canAct && me.left[kind] > 0 && ((kind === 'path' || kind === 'ship') && s.freeRoads > 0 || Object.entries(E.COST[kind]).every(([r, n]) => me.res[r] >= n));
    return `<button data-build="${kind}" ${ok ? '' : 'disabled'} class="${app.build === kind ? 'on' : ''}" title="${costTxt(E.COST[kind])}">${label}<small>${Object.entries(E.COST[kind]).map(([r, n]) => RES_ICON[r].repeat(n)).join('')}</small></button>`;
  };
  // poengkort (Runestein) kan ikke spilles: vises grå og sist
  const all = [...me.cards.map((c) => ({ c, fresh: false })), ...me.fresh.map((c) => ({ c, fresh: true }))];
  const runes = all.filter((x) => x.c === 'rune').length;
  // alle poengkort vises som én stabel med totalsum
  // like kort samles i én stabel (×N); nye kort holdes for seg
  const groups = [];
  for (const x of all.filter((y) => y.c !== 'rune')) {
    const g = groups.find((y) => y.c === x.c && y.fresh === x.fresh);
    if (g) g.n++; else groups.push({ ...x, n: 1 });
  }
  const cards = [...groups, ...(runes ? [{ c: 'rune', fresh: false, n: runes }] : [])];
  const cardHtml = cards.length ? cards.map(({ c, fresh, n }) => {
    const playable = myTurn && !fresh && !s.played && c !== 'rune' && (s.phase === 'main' || (s.phase === 'roll' && c === 'shield'));
    if (c === 'rune') return `<button class="card vp ${n > 1 ? 'stack' : ''}" data-play="rune" data-fresh="0" style="--stack:${Math.min(n, 4) - 1}" title="Trykk for å se kortet">${CARD_ICON.rune} ${E.CARDS.rune.name}${n > 1 ? ` ×${n}` : ''} (+${n}p)</button>`;
    return `<button class="card ${playable ? 'playable' : ''} ${n > 1 ? 'stack' : ''}" style="--stack:${Math.min(n, 4) - 1}" data-play="${c}" data-fresh="${fresh ? 1 : 0}" title="${playable ? 'Trykk for å se kortet, eller dra det ut på brettet for å spille det' : 'Trykk for å se kortet'}">${CARD_ICON[c]} ${E.CARDS[c].name}${n > 1 ? ` ×${n}` : ''}${fresh ? ' <small>(ny)</small>' : ''}</button>`;
  }).join('') : `<span class="muted small">Ingen ${W.cardL}</span>`;
  const ev = s.event ? `<div class="event"><b>📜 ${E.EVENTS[s.event].name}</b> ${E.EVENTS[s.event].text}</div>` : '';
  const trade = tradeHtml(s, v);
  const showHand = !(app.mode === 'local' && app.hideHand);
  return `
    <div class="goal" title="Den første som når målpoengene, vinner">🏆 Først til <b>${s.opts.vp}</b> ${W.vp} vinner</div>
    <div class="players">${players}</div>
    ${app.mode === 'host' && app.conns.some((c) => !c.conn) ? `<div class="offline">🔴 Frakoblet: ${app.conns.filter((c) => !c.conn).map((c) => esc(c.name)).join(', ')}${app.hostKind === 'lan' ? ' <button class="tiny" data-a="addlan">Koble til (QR)</button>' : app.hostKind === 'wifi' ? ' – kobler til igjen automatisk når de er på wifisonen din' : ' – kobler til igjen automatisk når de åpner spillet'}</div>` : ''}
    <div class="status">${statusText(s, v, act, myTurn)}</div>
    ${s.undo && mine(s.undo.p) && viewer() === s.undo.p ? `<button class="undobtn" data-a="undo">↶ Angre plasseringen av ${esc(s.undo.what)}</button>` : ''}
    <div class="dicebar">
      ${s.phase === 'setup' && myTurn && s.opts.sea && s.setup.need === 'path' ? `<button data-a="toggleship">${app.build === 'ship' ? `Bygg ${W.path[0].toLowerCase()} i stedet` : 'Bygg skip i stedet'}</button>` : ''}
      ${s.phase === 'roadbuild' && myTurn ? `${s.opts.sea ? `<button data-a="toggleship">${app.build === 'ship' ? W.path[0] : 'Skip'}</button>` : ''}<button data-a="endroadbuild">Ferdig</button>` : ''}
    </div>${trade}
    <h4>${esc(me.name)} sin hånd ${app.mode === 'local' ? `<button class="tiny" data-a="hide">${app.hideHand ? 'Vis' : 'Skjul'}</button>` : ''}</h4>
    ${showHand && !s.trade && s.declined && mine(s.declined.p) && app.declUntil > Date.now() ? '<div class="declined">✖ Handel avslått <small>Ingen godtok tilbudet ditt</small></div>' : ''}
    ${showHand ? handTradeBar(s, v) : ''}
    ${pk ? `<div class="pickbar"><b>${CARD_ICON[pk.card]} ${E.CARDS[pk.card].name}:</b> ${pk.card === 'harvest' ? `trykk på ressursene du vil ta fra banken (${pk.sel.length}/2)` : 'trykk på ressursen alle andre skal gi deg'}
      <span>${pk.sel.length ? '<button class="tiny" data-a="pickundo">Angre</button>' : ''}<button class="tiny" data-a="pickcancel">Avbryt</button></span></div>` : ''}
    ${showHand ? `<div class="hand ${pk ? 'picking' : ''}">${res}</div>${canAct ? '<div class="draghint">Tips: dra en ressurs over på en annen for å bytte med banken</div>' : ''}` : '<div class="muted">Skjult</div>'}
    <div class="dicerow ${app.diceAnim ? 'rolling' : ''}">
      <div class="dice2">${dieSvg(s.dice?.[0])}${dieSvg(s.dice?.[1])}</div>
      <div class="dsum">${s.dice ? `<b>${s.dice[0] + s.dice[1]}</b>` : '<span class="muted small">Ikke kastet</span>'}</div>
      ${myTurn && s.phase === 'roll' ? '<button class="primary rollbtn" data-a="roll">🎲 Trill</button>' : ''}
    </div>
    <div class="actions">
      ${btn('path', W.path[0])}${s.opts.sea ? btn('ship', 'Skip') : ''}${btn('farm', W.farm[0])}${btn('town', 'Borg')}
      <button data-a="buy" ${canAct && s.deck.length && Object.entries(E.COST.card).every(([r, n]) => me.res[r] >= n) ? '' : 'disabled'} title="${costTxt(E.COST.card)}">${W.cardShort}<small>${Object.keys(E.COST.card).map((r) => RES_ICON[r]).join('')}</small></button>
      <button data-a="trade" ${canAct ? '' : 'disabled'}>Handel<small>🤝</small></button>
      <button data-a="end" class="primary" ${canAct ? '' : 'disabled'}>Avslutt tur</button>
    </div>
    ${ev}
    ${showHand ? `<h4>${W.card}</h4><div class="cards">${cardHtml}</div>` : ''}
    <div class="pieces small muted">Brikker igjen: ${me.left.path} ${W.path[2]}, ${s.opts.sea ? me.left.ship + ' skip, ' : ''}${me.left.farm} ${W.farm[2]}, ${me.left.town} borger · ${W.card} i bunken: ${s.deck.length}</div>
    <h4>Logg</h4><div class="log">${s.log.slice(-40).map((l) => `<div>${esc(l.m)}</div>`).join('')}</div>`;
}

// knapper for handel rett over hånden (der +/− vises)
function handTradeBar(s, v) {
  const t = s.trade;
  if (!t) return '';
  if (t.from === v) {
    const acc = t.ok.map((p) => `<button class="primary" data-confirm="${p}">✔ Avtale med ${esc(s.players[p].name)}</button>`).join('');
    return `<div class="htrade">${acc || '<span class="muted">Venter på svar…</span>'}<button data-a="canceltrade">Trekk tilbud</button></div>`;
  }
  if (!mine(v)) return '';
  const ok = t.ok.includes(v), no = t.no.includes(v);
  const canPay = Object.entries(t.get).every(([r, n]) => s.players[v].res[r] >= n);
  return `<div class="htrade"><span><b>${esc(s.players[t.from].name)}</b> foreslår handel</span>
    ${canPay ? `<button class="accept ${ok ? 'on' : ''}" data-respond="${v}:1">✔ Aksepter</button>` : '<span class="nopay">✖ Du har ikke nok</span>'}
    <button class="decline ${no ? 'on' : ''}" data-respond="${v}:0">✖ Avslå</button></div>`;
}

function tradeHtml(s, v) {
  const t = s.trade;
  if (!t) return '';
  const from = s.players[t.from];
  const f = (o) => Object.entries(o).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${RES_ICON[r]}`).join(' ');
  const proposer = mine(t.from);
  let body = `<div class="trade"><div class="thead"><b>${esc(from.name)}</b> vil ha <span class="tw">${f(t.get)}</span> og gir <span class="tg">${f(t.give)}</span></div><div class="tlist">`;
  s.players.forEach((p, i) => {
    if (i === t.from) return;
    const ok = t.ok.includes(i), no = t.no.includes(i);
    const cls = ok ? 'yes' : no ? 'no' : 'wait';
    const label = ok ? '✔ Godtatt' : no ? '✖ Avslått' : '⏳ Venter på svar';
    let btns = '';
    if (proposer && ok) btns += `<button class="primary" data-confirm="${i}">Inngå avtale</button>`;
    // svarknappene for deg selv ligger over hånden; her vises bare status (andre lokale spillere svarer her)
    if (mine(i) && i !== v && !ok && !no) {
      const canPay = Object.entries(t.get).every(([r, n]) => p.res[r] >= n);
      btns += `${canPay ? `<button class="tiny" data-respond="${i}:1">Godta</button>` : '<span class="nopay small">Har ikke nok</span>'}<button class="tiny ${no ? 'on' : ''}" data-respond="${i}:0">Avslå</button>`;
    }
    body += `<div class="trow ${cls}"><span class="dot" style="background:${p.color}"></span><span class="tn">${esc(p.name)}</span><span class="tst">${label}</span>${btns}</div>`;
  });
  body += '</div>';
  if (proposer) body += `<button data-a="canceltrade">Trekk tilbud</button>`;
  return body + '</div>';
}

let dialogKey = '';
function dialogs(s, v, act, myTurn) {
  // vinner
  let key = '';
  if (s.phase === 'over') key = 'over';
  else if (s.phase === 'discard') { const p = Object.keys(s.discard).map(Number).find((p) => mine(p)); if (p !== undefined) key = 'discard' + p + ':' + s.discard[p]; }
  else if (s.phase === 'steal' && myTurn) key = 'steal';
  if (key === dialogKey) return;
  dialogKey = key;
  document.querySelectorAll('.modal-wrap.auto').forEach((m) => m.remove());
  if (!key) return;
  if (key === 'over') {
    const w = s.players[s.winner];
    // flerspiller: samme forbindelser brukes til neste runde, så ingen må skanne QR-koder eller skrive romkode på nytt
    const again = app.mode === 'host' ? `<button class="primary" data-a="again">🔁 Spill igjen med de samme</button><button data-a="setup">⚙️ Ny runde med endret oppsett</button>`
      : app.mode === 'client' ? '<p class="muted">Verten kan starte en ny runde. Bli her, så er du med automatisk.</p>' : '';
    modal(`<h2>🏆 ${esc(w.name)} vinner!</h2><ul>${s.players.map((p, i) => `<li>${esc(p.name)}: ${E.points(s, i)} poeng</li>`).join('')}</ul>${again}<button class="${again ? '' : 'primary'}" data-a="home">Til hovedmenyen</button>`, (m, close, wrap) => {
      wrap.classList.add('auto');
      m.onclick = (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'again') { backToLobby(); hostStart(); }
        if (a === 'setup') backToLobby();
        if (a === 'home') { localStorage.removeItem(SAVE); localStorage.removeItem(JOINED); localStorage.removeItem(HOSTED); home(); }
      };
    });
  } else if (key.startsWith('discard')) {
    const p = Object.keys(s.discard).map(Number).find((p) => mine(p));
    const need = s.discard[p];
    const pl = s.players[p];
    const sel = Object.fromEntries(RES.map((r) => [r, 0]));
    modal(`<h3>${esc(pl.name)}: kast ${need} kort</h3><div class="picker"></div><button class="primary" data-a="ok" disabled>Kast</button>`, (m, close, wrap) => {
      wrap.classList.add('auto'); wrap.dataset.dismiss = 'no';
      const draw = () => {
        const tot = RES.reduce((a, r) => a + sel[r], 0);
        $('.picker', m).innerHTML = RES.map((r) => `<div class="pick"><span>${RES_ICON[r]} ${RES_NAME[r]} (${pl.res[r]})</span><button data-d="${r}:-1">−</button><b>${sel[r]}</b><button data-d="${r}:1">+</button></div>`).join('') + `<p>Valgt ${tot} av ${need}</p>`;
        $('[data-a=ok]', m).disabled = tot !== need;
      };
      draw();
      m.onclick = (e) => {
        const d = e.target.closest('[data-d]')?.dataset.d;
        if (d) { const [r, x] = d.split(':'); sel[r] = Math.max(0, Math.min(pl.res[r], sel[r] + +x)); draw(); }
        if (e.target.closest('[data-a=ok]')) { close(); dialogKey = ''; dispatch({ type: 'discard', pid: p, res: sel }); }
      };
    });
  } else if (key === 'steal') {
    const t = E.stealTargets(s, act);
    modal(`<h3>Stjel fra hvem?</h3>${t.map((p) => `<button class="big" data-v="${p}"><span class="dot" style="background:${s.players[p].color}"></span>${esc(s.players[p].name)} (${E.resCount(s.players[p].res)} kort)</button>`).join('')}`, (m, close, wrap) => {
      wrap.classList.add('auto'); wrap.dataset.dismiss = 'no';
      m.onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { close(); dialogKey = ''; dispatch({ type: 'steal', pid: act, victim: +b.dataset.v }); } };
    });
  }
}

// zoom og panorering (mus, hjul, fingre)
const view = { k: 1, x: 0, y: 0 };
// Hindre at nettleseren zoomer siden ved dobbelttrykk eller knipebevegelse (iOS ignorerer user-scalable=no)
document.addEventListener('dblclick', (e) => { if (!e.target.closest('input,textarea')) e.preventDefault(); }, { passive: false });
['gesturestart', 'gesturechange'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
// dobbelttrykk-zoom stoppes med touch-action: manipulation i CSS (andre trykk må fortsatt virke, f.eks. for å bekrefte en brikke)

function setupZoom(wrap, svg) {
  const apply = () => { svg.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`; };
  const zoom = (f) => { view.k = Math.min(4, Math.max(1, view.k * f)); if (view.k === 1) { view.x = 0; view.y = 0; } apply(); };
  apply();
  wrap.querySelector('.zoom').onclick = (e) => { const z = +e.target.closest('[data-z]')?.dataset.z; if (z) zoom(z); else if (z === 0) { view.k = 1; view.x = view.y = 0; apply(); } };
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
  const pts = new Map();
  let moved = 0, pinch = 0;
  wrap.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  wrap.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (pts.size === 2) {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoom(d / pinch);
      pinch = d; moved = 99;
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    moved += Math.abs(dx) + Math.abs(dy);
    if (view.k > 1 && moved > 6) { view.x += dx; view.y += dy; apply(); }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
  wrap.addEventListener('pointerup', up);
  wrap.addEventListener('pointercancel', up);
  svg.addEventListener('click', (e) => { if (moved > 6) { e.stopPropagation(); e.preventDefault(); moved = 0; } }, true);
}

function nearestSpot(e) {
  const svg = $('#board');
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(ctm.inverse());
  let best = null, bd = 45; // SVG-enheter (sekskanten er 60)
  svg.querySelectorAll('.spot').forEach((el) => {
    let x, y;
    if (el.tagName === 'circle') { x = +el.getAttribute('cx'); y = +el.getAttribute('cy'); }
    else { x = (+el.getAttribute('x1') + +el.getAttribute('x2')) / 2; y = (+el.getAttribute('y1') + +el.getAttribute('y2')) / 2; }
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < bd) { bd = d; best = el; }
  });
  return best;
}

function confirmPlacement(ok) {
  const s = app.state;
  const p = app.pending;
  app.pending = null;
  if (!ok || !p) return refresh();
  const act = E.currentActor(s);
  if (s.phase === 'main') app.build = null;
  dispatch({ type: 'build', pid: act, kind: p.kind, at: p.at });
}

// Dra en ressurs på hånden og slipp den på en annen = bankbytte (med bekreftelse)
(function setupDragTrade() {
  let drag = null;
  const end = () => { drag?.ghost.remove(); document.querySelectorAll('.res.droptarget').forEach((x) => x.classList.remove('droptarget')); drag = null; };
  document.addEventListener('pointerdown', (e) => {
    const tile = e.target.closest('.hand .res[data-r]');
    const s = app.state;
    if (!tile || !s || s.phase !== 'main' || app.pick) return;
    const pid = E.currentActor(s);
    if (!mine(pid) || viewer() !== pid) return;
    const r = tile.dataset.r;
    const rate = E.bankRate(s, pid, r);
    if (s.players[pid].res[r] < rate) { tile.classList.add('shake'); setTimeout(() => tile.classList.remove('shake'), 400); return toast(`Du trenger ${rate} ${RES_NAME[r].toLowerCase()} for å bytte med banken.`); }
    const ghost = document.createElement('div');
    ghost.className = 'dragghost';
    ghost.innerHTML = `${rate}× ${RES_ICON[r]}`;
    document.body.appendChild(ghost);
    drag = { r, pid, rate, ghost, x0: e.clientX, y0: e.clientY, moved: false };
    ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    e.preventDefault();
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.moved = true;
    drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    drag.ghost.style.opacity = drag.moved ? 1 : 0;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.hand .res[data-r]');
    document.querySelectorAll('.res.droptarget').forEach((x) => { if (x !== over) x.classList.remove('droptarget'); });
    if (over && over.dataset.r !== drag.r) over.classList.add('droptarget');
  });
  document.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.hand .res[data-r]');
    end();
    if (!d.moved) return;
    if (!over || over.dataset.r === d.r) return;
    const to = over.dataset.r;
    dispatch({ type: 'bankTrade', pid: d.pid, give: d.r, get: to });
    toast(`Byttet ${d.rate}× ${RES_ICON[d.r]} ➜ 1 ${RES_ICON[to]}`);
  });
  document.addEventListener('pointercancel', end);
})();

function onBoardClick(e) {
  if (e.defaultPrevented) return;
  const s = app.state;
  const act = E.currentActor(s);
  if (!mine(act)) return;
  let vEl = e.target.closest('[data-vert]'), eEl = e.target.closest('[data-edge]');
  const tEl = e.target.closest('.hex.pick');
  // stort treffområde: velg nærmeste lovlige plass innenfor ca. en halv sekskant fra der man trykket
  if (!vEl && !eEl && app.pickMode && app.pickMode !== 'troll') {
    const near = nearestSpot(e);
    if (near) { if (near.dataset.vert !== undefined) vEl = near; else eEl = near; }
  }
  if (vEl || eEl) {
    // første trykk viser brikken; brukeren kan trykke andre steder før den låses med ✔
    const at = +(vEl ? vEl.dataset.vert : eEl.dataset.edge);
    if (!app.pickMode) return;
    // andre trykk på samme plass = bekreft (som grønn ✔)
    if (app.pending && app.pending.kind === app.pickMode && app.pending.at === at) return confirmPlacement(true);
    app.pending = { kind: app.pickMode, at };
    refresh();
  } else if (tEl && s.phase === 'troll') {
    dispatch({ type: 'moveTroll', pid: act, tile: +tEl.dataset.tile });
  } else if (!app.pickMode && s.phase === 'main' && viewer() === act) {
    quickBuild(e, s, act);
  }
}

// Trykk rett på en ledig vei-/byggeplass eller eget hus: samme bekreftelse som når man kjøper via knappen
function quickBuild(e, s, act) {
  const svg = $('#board');
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(ctm.inverse());
  const g = geometry(s.tiles);
  const me = s.players[act];
  const afford = (k) => me.left[k] > 0 && Object.entries(E.COST[k]).every(([r, n]) => me.res[r] >= n);
  const kinds = ['town', 'farm', 'path', ...(s.opts.sea ? ['ship'] : [])];
  let best = null;
  for (const k of kinds) {
    const lim = k === 'town' || k === 'farm' ? 26 : 22;
    for (const at of E.validSpots(s, act, k)) {
      let x, y;
      if (k === 'town' || k === 'farm') ({ x, y } = g.verts[at]);
      else { const ed = g.edges[at]; x = (g.verts[ed.a].x + g.verts[ed.b].x) / 2; y = (g.verts[ed.a].y + g.verts[ed.b].y) / 2; }
      const d = Math.hypot(x * HEX - p.x, y * HEX - p.y);
      if (d < lim && (!best || d < best.d)) best = { k, at, d };
    }
  }
  if (!best) return;
  if (!afford(best.k)) return toast(`Du har ikke nok ressurser til ${best.k === 'town' ? 'å oppgradere til borg' : W[best.k][3]} (${costTxt(E.COST[best.k])}).`);
  app.build = best.k;
  app.pending = { kind: best.k, at: best.at };
  refresh();
}

function onPanelClick(e) {
  const s = app.state;
  if (!s) return;
  const act = E.currentActor(s);
  if (app.pick) {
    const rr = e.target.closest('.hand .res[data-r]');
    if (e.target.closest('[data-a=pickcancel]')) { app.pick = null; return refresh(); }
    if (e.target.closest('[data-a=pickundo]')) { app.pick.sel.pop(); return refresh(); }
    if (rr) {
      const pk = app.pick;
      pk.sel.push(rr.dataset.r);
      if (pk.sel.length >= pk.n) {
        app.pick = null;
        const [r1, r2] = pk.sel;
        dispatch(pk.card === 'harvest' ? { type: 'playCard', pid: pk.pid, card: pk.card, r1, r2 } : { type: 'playCard', pid: pk.pid, card: pk.card, r1 });
      } else refresh();
      return;
    }
  }
  const el = e.target.closest('[data-a],[data-build],[data-play],[data-respond],[data-confirm]');
  if (!el) return;
  const d = el.dataset;
  if (d.build) { app.build = app.build === d.build ? null : d.build; refresh(); return; }
  if (d.play) return cardPreview(d.play, d.fresh === '1', act);
  if (d.respond) { const [p, ok] = d.respond.split(':'); return dispatch({ type: 'respond', pid: +p, accept: ok === '1' }); }
  if (d.confirm) return dispatch({ type: 'confirm', pid: s.trade.from, with: +d.confirm });
  switch (d.a) {
    case 'undo': app.pending = null; return dispatch({ type: 'undo', pid: s.undo.p });
    case 'roll': return dispatch({ type: 'roll', pid: act });
    case 'end': app.build = null; return dispatch({ type: 'endTurn', pid: act });
    case 'buy': return dispatch({ type: 'buyCard', pid: act });
    case 'cancelbuild': app.build = null; app.pending = null; return refresh();
    case 'toggleship': app.build = app.build === 'ship' ? null : 'ship'; return refresh();
    case 'endroadbuild': return dispatch({ type: 'endRoadbuild', pid: act });
    case 'canceltrade': return dispatch({ type: 'cancelTrade', pid: s.trade.from });
    case 'trade': return tradeDialog(act);
    case 'hide': app.hideHand = !app.hideHand; return refresh();
    case 'menu': return gameMenu();
    case 'addlan': return lanHostAdd();
  }
}

function resPicker(title, n, cb) {
  const sel = [];
  modal(`<h3>${title}</h3><div class="rbtns">${RES.map((r) => `<button class="big" data-r="${r}">${RES_ICON[r]} ${RES_NAME[r]}</button>`).join('')}</div><p class="chosen"></p><button data-a="x">Avbryt</button>`, (m, close) => {
    m.onclick = (e) => {
      const r = e.target.closest('[data-r]')?.dataset.r;
      if (r) { sel.push(r); $('.chosen', m).textContent = sel.map((x) => RES_NAME[x]).join(' + '); if (sel.length === n) { close(); cb(sel); } }
      if (e.target.closest('[data-a=x]')) close();
    };
  });
}

const CARD_ART = {
  shield: '<circle cx="60" cy="58" r="34" fill="#8b5a2b" stroke="#3a2410" stroke-width="4"/><circle cx="60" cy="58" r="10" fill="#c9a66b"/><path d="M60 24v68M26 58h68" stroke="#3a2410" stroke-width="3"/>',
  rune: '<path d="M38 96 L42 30 Q60 14 78 30 L82 96Z" fill="#8a8f94" stroke="#444" stroke-width="3"/><path d="M60 38v44M60 48l-10 8M60 58l10 8M52 76l8-6 8 6" stroke="#c0392b" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  bridge: '<path d="M14 80 Q60 30 106 80" stroke="#8b5a2b" stroke-width="7" fill="none"/><path d="M14 80H106" stroke="#5a3b1e" stroke-width="6"/><path d="M30 80V64M45 80V52M60 80V48M75 80V52M90 80V64" stroke="#5a3b1e" stroke-width="4"/><path d="M8 94 Q30 86 60 94 T112 94" stroke="#4f9fb5" stroke-width="5" fill="none"/>',
  harvest: '', // tegnes i cardPreview
  claim: '<path d="M60 22V92M36 92h48" stroke="#5a3b1e" stroke-width="5"/><path d="M28 40h64" stroke="#5a3b1e" stroke-width="4"/><path d="M28 40 L16 68h24Z M92 40 L80 68h24Z" fill="#c9a66b" stroke="#5a3b1e" stroke-width="3"/>',
};

function cardBlock(card, fresh, pid) {
  const s = app.state;
  const myTurn = mine(pid) && E.currentActor(s) === pid;
  if (card === 'rune') return `Teller automatisk som 1 ${W.vp}. Holdes skjult for de andre til spillet er over.`;
  if (fresh) return 'Kjøpt denne turen. Kan spilles fra neste tur.';
  if (!myTurn) return 'Kan bare spilles på din egen tur.';
  if (s.played) return `Du har allerede spilt et ${W.cardL} denne turen.`;
  if (s.phase === 'roll' && card !== 'shield') return `Kast terningene først. (${E.CARDS.shield.name} kan spilles før kastet.)`;
  if (s.phase !== 'main' && s.phase !== 'roll') return 'Kan ikke spilles akkurat nå.';
  return '';
}

// Dra et kort fra hånden ut på brettet for å spille det
(function setupCardDrag() {
  let drag = null;
  const overBoard = (x, y) => { const el = document.elementFromPoint(x, y); return !!el && !!el.closest('#board') && !el.closest('.panel,#panel'); };
  const end = () => { drag?.ghost.remove(); document.querySelector('#board')?.classList.remove('cardover'); drag = null; };
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('#panel .card[data-play]');
    const s = app.state;
    if (!el || !s || el.dataset.play === 'rune' || e.button > 0) return;
    const pid = E.currentActor(s);
    if (!mine(pid) || viewer() !== pid) return;
    drag = { card: el.dataset.play, fresh: el.dataset.fresh === '1', pid, x0: e.clientX, y0: e.clientY, moved: false, ghost: document.createElement('div') };
    drag.ghost.className = 'dragghost cardghost';
    drag.ghost.innerHTML = `${CARD_ICON[drag.card]} ${E.CARDS[drag.card].name}`;
    document.body.appendChild(drag.ghost);
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 10) return;
    drag.moved = true;
    drag.ghost.style.opacity = 1;
    drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    document.querySelector('#board')?.classList.toggle('cardover', overBoard(e.clientX, e.clientY));
  });
  document.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag;
    end();
    if (!d.moved) return;
    app.noClickUntil = Date.now() + 400; // ikke åpne forhåndsvisningen etter et drag
    if (!overBoard(e.clientX, e.clientY)) return;
    const why = cardBlock(d.card, d.fresh, d.pid);
    if (why) return toast(why);
    playCard(d.card, d.pid);
  });
  document.addEventListener('pointercancel', end);
  document.addEventListener('click', (e) => { if (app.noClickUntil > Date.now() && e.target.closest('.card[data-play]')) { e.stopPropagation(); e.preventDefault(); } }, true);
})();

function cardPreview(card, fresh, pid) {
  const s = app.state;
  const c = E.CARDS[card];
  const why = cardBlock(card, fresh, pid);
  const playable = !why;
  const art = CARD_ART[card];
  const harvestArt = [0, 1, 2, 3].map((i) => `<ellipse cx="52" cy="${44 + i * 11}" rx="7" ry="4" transform="rotate(-30 52 ${44 + i * 11})"/><ellipse cx="68" cy="${44 + i * 11}" rx="7" ry="4" transform="rotate(30 68 ${44 + i * 11})"/>`).join('');
  const artSvg = card === 'harvest'
    ? `<path d="M60 96V36" stroke="#b08f2a" stroke-width="4"/><g fill="#e3c04b">${harvestArt}</g><ellipse cx="60" cy="30" rx="5" ry="8" fill="#e3c04b"/>`
    : art;
  modal(`<div class="sagacard">
      <div class="sc-head">${W.card}</div>
      <svg viewBox="0 0 120 110" class="sc-art">${artSvg}</svg>
      <div class="sc-name">${c.name}</div>
      <div class="sc-text">${c.text}</div>
    </div>
    ${why ? `<p class="small muted sc-why">${why}</p>` : ''}
    <div class="sc-btns">${playable ? '<button class="primary big" data-a="playit">Spill kortet</button>' : ''}<button data-a="x">Lukk</button></div>`, (m, close) => {
    m.onclick = (e) => {
      if (e.target.closest('[data-a=x]')) close();
      if (e.target.closest('[data-a=playit]')) { close(); playCard(card, pid); }
    };
  });
}

function playCard(card, pid) {
  // ressursvalg skjer ved å trykke rett på ressursene i hånden
  if (card === 'harvest' || card === 'claim') { app.pick = { card, pid, n: card === 'harvest' ? 2 : 1, sel: [] }; return refresh(); }
  dispatch({ type: 'playCard', pid, card });
}

function tradeDialog(pid) {
  const s = app.state;
  const me = s.players[pid];
  const give = Object.fromEntries(RES.map((r) => [r, 0]));
  const get = Object.fromEntries(RES.map((r) => [r, 0]));
  modal(`<h3>Handel</h3>
    <h4>Med banken</h4><div class="bank"></div>
    <h4>Med spillere</h4><div class="offer"></div>
    <button class="primary" data-a="offer">Send tilbud</button> <button data-a="x">Lukk</button>`, (m, close) => {
    const draw = () => {
      const st = app.state, pl = st.players[pid];
      // bank: «4× tømmer ➜» og så ressursene du kan få
      $('.bank', m).innerHTML = `<div class="banktable">${RES.map((r) => {
        const rate = E.bankRate(st, pid, r);
        const ok = pl.res[r] >= rate;
        return `<div class="brow ${ok ? '' : 'off'}"><span class="bgive"><b>${rate}×</b> ${RES_ICON[r]} <small>${RES_NAME[r]} (har ${pl.res[r]})</small></span><span class="barrow">➜</span>
          <span class="bgets">${RES.filter((x) => x !== r).map((x) => `<button class="bget" data-bank="${r}:${x}" ${ok ? '' : 'disabled'} title="Få 1 ${RES_NAME[x].toLowerCase()}">1 ${RES_ICON[x]}</button>`).join('')}</span></div>`;
      }).join('')}</div>`;
      // spillere: «vil ha» har bare +, «gir» har bare − (trykk på tallet for å nullstille)
      $('.offer', m).innerHTML = `<div class="cols"><div><b>Du vil ha</b>${RES.map((r) => `<div class="pick"><span>${RES_ICON[r]} ${RES_NAME[r]}</span><b class="cnt in ${get[r] ? '' : 'zero'}" data-wz="${r}" title="Trykk for å nullstille">${get[r] ? '+' + get[r] : '0'}</b><button class="pm pplus" data-w="${r}:1">+</button></div>`).join('')}</div>
        <div><b>Du gir</b>${RES.map((r) => `<div class="pick"><span>${RES_ICON[r]} <small>(har ${pl.res[r]})</small></span><b class="cnt out ${give[r] ? '' : 'zero'}" data-gz="${r}" title="Trykk for å nullstille">${give[r] ? '−' + give[r] : '0'}</b><button class="pm pminus" data-g="${r}:1" ${give[r] < pl.res[r] ? '' : 'disabled'}>−</button></div>`).join('')}</div></div>
        <p class="small muted">Trykk på et tall for å sette det tilbake til 0.</p>`;
    };
    draw();
    m.onclick = (e) => {
      const b = e.target.closest('[data-bank]')?.dataset.bank;
      if (b) { const [g, w] = b.split(':'); dispatch({ type: 'bankTrade', pid, give: g, get: w }); setTimeout(draw, 300); }
      const g = e.target.closest('[data-g]')?.dataset.g;
      if (g) { const [r, x] = g.split(':'); give[r] = Math.max(0, Math.min(app.state.players[pid].res[r], give[r] + +x)); draw(); }
      const wz = e.target.closest('[data-wz]')?.dataset.wz;
      if (wz) { get[wz] = 0; draw(); }
      const gz = e.target.closest('[data-gz]')?.dataset.gz;
      if (gz) { give[gz] = 0; draw(); }
      const w = e.target.closest('[data-w]')?.dataset.w;
      if (w) { const [r, x] = w.split(':'); get[r] = Math.max(0, get[r] + +x); draw(); }
      if (e.target.closest('[data-a=offer]')) { close(); dispatch({ type: 'offer', pid, give, get }); }
      if (e.target.closest('[data-a=x]')) close();
    };
  });
  void me;
}

function gameMenu() {
  const s = app.state;
  modal(`<h3>Meny</h3>
    ${app.mode === 'host' ? `<p class="small">Du er vert. Tilkoblet: ${app.conns.map((c) => `${esc(c.name)} ${c.conn ? '🟢' : '🔴'}`).join(', ') || 'ingen'}</p>` : ''}
    ${app.mode === 'host' && app.hostKind === 'wifi' ? wifiHostHelp(true) : ''}
    ${app.mode !== 'local' && app.code && app.hostKind !== 'lan' && app.hostKind !== 'wifi' && !isWsCode(app.code) ? `<div class="roomcode"><div>Romkode</div><b>${esc(app.code)}</b></div><div class="qr">${N.qrSvg(location.origin + location.pathname + '?join=' + app.code)}</div><p class="small">Mister noen forbindelsen, kobler de til igjen automatisk. Bytter de enhet: skann koden og bruk samme navn. <button class="tiny" data-a="copyjoin">Kopier lenke</button></p>` : ''}
    ${app.mode === 'host' && app.hostKind === 'lan' ? '<button class="big" data-a="addlan">📶 Koble til spiller på nytt (QR)</button>' : ''}
    <button class="big" data-a="settings">⚙ Innstillinger (tempo, farger, flashmeldinger)</button>
    <button class="big" data-a="rules">📖 Regler (kostnader)</button>
    ${installButton()}
    <button class="big" data-a="checkupdate">🔄 Se etter oppdatering</button>
    <div class="small">${Object.entries(E.COST).map(([k, c]) => `<div><b>${({ path: W.path[0], ship: 'Skip', farm: W.farm[0], town: 'Borg', card: W.card })[k]}</b>: ${costTxt(c)}</div>`).join('')}</div>
    <button class="big" data-a="quit">🏠 Til hovedmenyen${app.mode === 'local' ? ' (spillet lagres)' : ''}</button>
    <button data-a="x">Lukk</button>`, (m, close) => {
    m.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'x') close();
      if (a === 'quit') {
        if (app.mode !== 'local' && !confirmLeave()) return;
        // spillet huskes, så du kan gå tilbake fra hovedmenyen («Fortsett som vert» / «Koble til igjen»)
        home();
      }
      if (a === 'addlan') { close(); lanHostAdd(); }
      if (a === 'install') { close(); installApp(); }
      if (a === 'settings') { close(); settingsDialog(); }
      if (a === 'checkupdate') { close(); checkForUpdate(true); }
      if (a === 'copyjoin') navigator.clipboard?.writeText(location.origin + location.pathname + '?join=' + app.code).then(() => toast('Lenken er kopiert.'));
      if (a === 'rules') { close(); modal(`<div class="rules">${rulesShort()}</div><button data-a="x">Lukk</button>`, (mm, cl) => (mm.onclick = (ev) => ev.target.closest('[data-a=x]') && cl())); }
    };
  });
  void s;
}
function confirmLeave() { return window.confirm(app.mode === 'host' ? 'Gå til hovedmenyen? Spillet holdes på pause, og du kan fortsette som vert derfra.' : 'Gå til hovedmenyen? Du kan koble til igjen derfra.'); }
function rulesShort() {
  return `<h3>Kort oppsummert</h3><p>Kast terninger → felt med tallet produserer. Bygg ${W.path[2]}, ${W.farm[2]} (1 poeng) og borger (2 poeng). 7 = ${W.robber}. Først til ${app.state.opts.vp} poeng vinner.</p><ul>${Object.values(E.CARDS).map((c) => `<li><b>${c.name}</b>: ${c.text}</li>`).join('')}</ul>`;
}

// Når appen hentes frem igjen (mobilen kan ha stengt forbindelsene i bakgrunnen)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (app.mode === 'host' || app.mode === 'client') keepAwake(true); // låsen slippes når appen legges bort
  if (app.mode === 'host' && app.peer?.ensure) app.peer.ensure();
  if (app.mode === 'client' && app.code && !app.replaced) {
    if (app.reconnecting || !app.host) app.kick?.();
    else if (!app.host.open || Date.now() - (app.lastMsg || 0) > 8000) {
      // forbindelsen kan fortsatt leve: vent litt på en melding før vi kobler på nytt
      const t0 = Date.now();
      setTimeout(() => { if (app.mode === 'client' && app.host && !app.reconnecting && (!app.host.open || (app.lastMsg || 0) < t0)) lostHost(); }, 2500);
    }
  }
});
window.addEventListener('online', () => {
  if (app.mode === 'host' && app.peer?.ensure) app.peer.ensure();
  if (app.mode === 'client' && app.code && !app.replaced) {
    if (app.reconnecting || !app.host) app.kick?.();
    else if (!app.host.open) lostHost();
  }
});

// ================= Oppstart =================
// Oppdateringer: ny versjon lastes ned i bakgrunnen. I menyen tas den i bruk med en gang,
// ellers får brukeren valget «Oppdater nå» (spillet er lagret / kobler til igjen).
let swReg = null, waitingWorker = null, userAsked = false;
function inGame() { return !!(app.state && $('#board')); }
function applyUpdate() {
  if (!waitingWorker) return location.reload();
  waitingWorker.postMessage('skipWaiting');
}
function updateReady(worker) {
  waitingWorker = worker;
  if (!inGame() && !userAsked && !document.querySelector('.modal-wrap')) return applyUpdate();
  if (document.querySelector('.lost.update')) return;
  const el = document.createElement('div');
  el.className = 'lost update';
  el.innerHTML = `<div>🎉 En ny versjon av Fjordheim er klar.${app.mode === 'local' ? ' Spillet ditt er lagret.' : ''}</div><button class="primary" data-u="1">Oppdater nå</button><button data-u="0">Senere</button>`;
  el.onclick = (e) => { const u = e.target.closest('[data-u]')?.dataset.u; if (u === '1') applyUpdate(); if (u === '0') el.remove(); };
  document.body.appendChild(el);
}
function watchReg(reg) {
  if (reg.waiting && navigator.serviceWorker.controller) updateReady(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) updateReady(w); });
  });
}
async function checkForUpdate(manual) {
  if (appUpdater()) return checkApkUpdate(manual);
  if (!swReg) { if (manual) toast('Oppdateringer er ikke tilgjengelige i denne nettleseren.'); return; }
  if (manual && !navigator.onLine) return toast('Du er offline. Koble til internett for å se etter oppdatering.');
  userAsked = manual;
  try { await swReg.update(); } catch (e) { if (manual) toast('Fikk ikke kontakt med serveren.'); return; }
  if (manual) setTimeout(() => { if (!waitingWorker && !swReg.installing) toast(`Du har nyeste versjon (${APP_VERSION}).`); }, 2500);
}
if ('serviceWorker' in navigator && !WF.servedByHost() && !window.Capacitor?.isNativePlatform?.()) {
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', async () => {
    try {
      swReg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      watchReg(swReg);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(false); });
      window.addEventListener('online', () => checkForUpdate(false));
      setInterval(() => checkForUpdate(false), 10 * 60 * 1000);
    } catch (e) { /* offline eller ikke støttet */ }
  });
}
// Android-appen: nye versjoner publiseres som APK på GitHub. Appen ser etter dem selv,
// laster ned og åpner Androids installasjon (spill og innstillinger beholdes).
const appUpdater = () => (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.AppUpdate) || window.__fakeAppUpdate || null;
const RELEASES_API = 'https://api.github.com/repos/oscarjacobsen/settlers/releases/latest';
let apkNew = null, apkChecked = 0, apkDismissed = 0, apkBusy = false;
async function checkApkUpdate(manual) {
  const P = appUpdater();
  if (manual && !navigator.onLine) return toast('Du er offline. Koble til internett for å se etter oppdatering.');
  if (!navigator.onLine || (!manual && Date.now() - apkChecked < 30 * 60 * 1000)) return;
  apkChecked = Date.now();
  try {
    const [me, rel] = await Promise.all([P.info(), fetch(RELEASES_API, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))]);
    const n = +(/^android-(\d+)$/.exec(rel.tag_name || '') || [])[1] || 0;
    const asset = (rel.assets || []).find((a) => a.name === 'fjordheim.apk');
    if (n && asset && n > (me.versionCode || 0)) {
      apkNew = { n, url: asset.browser_download_url };
      if (manual || apkDismissed !== n) apkUpdateBanner();
    } else if (manual) toast(`Du har nyeste versjon av appen (${me.versionName || APP_VERSION}).`);
  } catch (e) { if (manual) toast('Fikk ikke kontakt med GitHub for å se etter oppdatering.'); }
}
function apkUpdateBanner() {
  document.querySelector('.lost.update')?.remove();
  const el = document.createElement('div');
  el.className = 'lost update';
  const draw = (msg, btn = 'Oppdater nå') => {
    el.innerHTML = `<div>${msg}</div><button class="primary" data-u="1" ${apkBusy ? 'disabled' : ''}>${btn}</button><button data-u="0">Senere</button>`;
  };
  draw(`🎉 En ny versjon av Fjordheim-appen er klar.${app.state && app.mode === 'local' ? ' Spillet ditt er lagret.' : ''}`);
  el.onclick = async (e) => {
    const u = e.target.closest('[data-u]')?.dataset.u;
    if (u === '0') { apkDismissed = apkNew?.n; el.remove(); return; }
    if (u !== '1' || apkBusy || !apkNew) return;
    const P = appUpdater();
    apkBusy = true;
    draw('Laster ned oppdateringen…', 'Laster ned…');
    const sub = await P.addListener?.('progress', ({ percent }) => { if (percent >= 0) draw(`Laster ned oppdateringen… ${percent} %`, 'Laster ned…'); });
    try {
      await P.install({ url: apkNew.url });
      apkBusy = false;
      draw('Trykk «Oppdater» eller «Installer» i vinduet fra Android.', 'Prøv igjen');
    } catch (err) {
      apkBusy = false;
      draw(esc(err?.message || 'Oppdateringen mislyktes.'), err?.code === 'NEEDS_PERMISSION' ? 'Oppdater' : 'Prøv igjen');
    }
    sub?.remove?.();
  };
  document.body.appendChild(el);
}
if (appUpdater()) {
  window.addEventListener('load', () => setTimeout(() => checkApkUpdate(false), 3000));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkApkUpdate(false); });
  window.addEventListener('online', () => checkApkUpdate(false));
}

const params = new URLSearchParams(location.search);
if (WF.servedByHost()) {
  // åpnet fra vertens spilltjener (wifisone): bli med direkte
  const url = WF.wsUrl(location.host), prev = readJson(JOINED);
  if (prev && prev.code === url) rejoinGame(url); else wifiJoin(url);
} else if (params.get('join')) {
  history.replaceState(null, '', location.pathname);
  const c = params.get('join').toUpperCase();
  const prev = readJson(JOINED);
  if (prev && prev.code === c) rejoinGame(c); else joinScreen(c);
} else if (readJson(JOINED) && Date.now() - (readJson(JOINED).at || 0) < 6 * 3600e3) rejoinGame(readJson(JOINED).code);
else if (readJson(HOSTED) && Date.now() - (readJson(HOSTED).at || 0) < 6 * 3600e3) rehost(readJson(HOSTED));
else home();
