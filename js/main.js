// Fjordheim – app og brukergrensesnitt
import { RES, RES_NAME, RES_ICON, TILE } from './board.js';
import * as E from './engine.js';
import { renderBoard } from './render.js';
import * as N from './net.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE = 'fjordheim-save';
const NAME = 'fjordheim-name';
const CID = localStorage.getItem('fjordheim-cid') || Math.random().toString(36).slice(2);
localStorage.setItem('fjordheim-cid', CID);

const app = {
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
  $('#app').innerHTML = html;
}

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; const b = $('#install'); if (b) b.hidden = false; });

function home() {
  leaveNet();
  app.mode = null; app.state = null;
  const saved = localStorage.getItem(SAVE);
  screen(`
  <div class="home">
    <div class="logo">${logoSvg()}<h1>Fjordheim</h1><p class="tag">Samle, handle og bygg ditt rike langs fjorden</p></div>
    <div class="menu">
      ${saved ? '<button class="big primary" data-a="resume">▶ Fortsett spillet</button>' : ''}
      <button class="big ${saved ? '' : 'primary'}" data-a="local">👥 Spill på denne enheten</button>
      <button class="big" data-a="host">🌐 Start nettspill</button>
      <button class="big" data-a="join">🔗 Bli med i nettspill</button>
      <button class="big" data-a="lan">📶 Lokalt nett uten internett</button>
      <button data-a="rules">📖 Regler</button>
      <button id="install" data-a="install" ${installEvt ? '' : 'hidden'}>⬇ Installer som app</button>
    </div>
    <p class="small muted">Fungerer offline når siden er lastet én gang. Installer via nettleserens meny («Legg til på startskjerm») hvis knappen ikke vises.</p>
  </div>`);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'resume') resume();
    if (a === 'local') localSetup();
    if (a === 'host') hostLobby('online');
    if (a === 'lan') lanChoice();
    if (a === 'join') joinScreen();
    if (a === 'rules') rules();
    if (a === 'install' && installEvt) { installEvt.prompt(); installEvt = null; e.target.hidden = true; }
  };
}

function logoSvg() {
  return `<svg viewBox="-50 -50 100 100" width="96" height="96"><polygon points="0,-46 40,-23 40,23 0,46 -40,23 -40,-23" fill="#2e6b3a" stroke="#e8d9b0" stroke-width="4"/><path d="M-30 18 L-10 -16 L2 2 L12 -10 L30 18Z" fill="#cde4f0"/><path d="M-36 22 Q-18 12 0 22 T36 22" stroke="#4f9fb5" stroke-width="6" fill="none"/><path d="M-6 10 V0 L2 -7 L10 0 V10Z" fill="#c0392b" stroke="#111" stroke-width="1.5"/></svg>`;
}

function optionsHtml(o = {}) {
  return `
  <fieldset class="opts"><legend>Utvidelser</legend>
    <label><input type="checkbox" name="sea" ${o.sea ? 'checked' : ''}> <b>Havferd</b> – sjø, skip og ukjente øyer å utforske</label>
    <label><input type="checkbox" name="events" ${o.events ? 'checked' : ''}> <b>Varsler</b> – et hendelseskort hver tur</label>
    <label>Seierspoeng: <select name="vp">${[8, 10, 12, 14].map((v) => `<option ${v === (o.vp || 0) ? 'selected' : ''} value="${v}">${v}</option>`).join('')}<option value="" ${o.vp ? '' : 'selected'}>Standard (10, 12 med Havferd)</option></select></label>
  </fieldset>`;
}
function readOpts(root) {
  return { sea: $('[name=sea]', root).checked, events: $('[name=events]', root).checked, vp: +$('[name=vp]', root).value || undefined };
}

function localSetup() {
  let n = 4;
  const draw = () => {
    const names = [...Array(n)].map((_, i) => $(`[name=p${i}]`)?.value || `Spiller ${i + 1}`);
    screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Nytt spill på denne enheten</h2>
      <label>Antall spillere: <select name="n">${[2, 3, 4, 5, 6].map((v) => `<option ${v === n ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="names">${names.map((nm, i) => `<label class="pname"><span class="dot" style="background:${E.COLORS[i]}"></span><input name="p${i}" value="${esc(nm)}" maxlength="16"></label>`).join('')}</div>
      ${n > 4 ? '<p class="small muted">5–6 spillere gir et større brett.</p>' : ''}
      ${optionsHtml()}
      <button class="big primary" data-a="start">Start spillet</button></div>`);
    $('[name=n]').onchange = (e) => { n = +e.target.value; draw(); };
  };
  draw();
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'start') {
      const names = [...Array(n)].map((_, i) => $(`[name=p${i}]`).value.trim() || `Spiller ${i + 1}`);
      app.mode = 'local';
      app.state = E.newGame({ names, ...readOpts($('#app')) });
      save();
      gameScreen();
    }
  };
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
  <p>Dere er høvdinger som bygger gårder og borger langs en nordisk fjord. Først til <b>10 ærespoeng</b> (12 med Havferd) vinner.</p>
  <h3>Landskapet</h3>
  <ul>${Object.entries(TILE).filter(([, t]) => t.res).map(([, t]) => `<li><b>${t.name}</b> gir ${RES_ICON[t.res]} ${RES_NAME[t.res].toLowerCase()}</li>`).join('')}<li><b>Isbre</b> gir ingenting. Trollet starter her.</li></ul>
  <h3>Oppstart</h3><p>Hver spiller plasserer en gård og en sti, i tur og orden, og så en til i motsatt rekkefølge. Den andre gården gir én ressurs fra hvert felt den grenser til.</p>
  <h3>Din tur</h3><ol><li><b>Kast terningene.</b> Alle felt med det tallet produserer: gårder får 1, borger 2.</li><li><b>Handle</b> med banken (4:1, eller bedre med havn) eller med de andre spillerne.</li><li><b>Bygg</b> og kjøp sagakort.</li></ol>
  <h3>Byggekostnader</h3><ul>
  <li>Sti: ${costTxt(E.COST.path)} – 0 poeng</li><li>Gård: ${costTxt(E.COST.farm)} – 1 poeng</li><li>Borg (oppgrader gård): ${costTxt(E.COST.town)} – 2 poeng</li><li>Sagakort: ${costTxt(E.COST.card)}</li><li>Skip (Havferd): ${costTxt(E.COST.ship)}</li></ul>
  <p>Gårder må stå minst to stier fra hverandre og (etter oppstart) ligge ved din egen sti.</p>
  <h3>Trollet</h3><p>Kaster noen 7, våkner trollet. Alle med mer enn 7 kort kaster halvparten. Så flytter du trollet til et nytt felt (det produserer ikke lenger) og stjeler ett kort fra en nabo.</p>
  <h3>Sagakort</h3><ul>${Object.values(E.CARDS).map((c) => `<li><b>${c.name}</b>: ${c.text}</li>`).join('')}</ul><p>Kort kan ikke spilles samme tur som de kjøpes, og bare ett per tur.</p>
  <h3>Utmerkelser</h3><ul><li><b>Lengste ferdsel</b> (2 poeng): minst 5 sammenhengende stier/skip.</li><li><b>Sterkeste skjoldborg</b> (2 poeng): minst 3 spilte skjoldmøyer.</li></ul>
  <h3>Utvidelse: Havferd</h3><p>Hjemøya er omgitt av hav og tåke. Bygg skip langs kysten for å nå ukjent farvann. Når en sti eller et skip berører et ukjent felt, snus det. Oppdager du land, får du én ressurs derfra. Skip kobles til skip, stier til stier, og overgangen krever en egen gård.</p>
  <h3>Utvidelse: Varsler</h3><p>Hver gang terningene kastes trekkes et varselkort:</p><ul>${Object.values(E.EVENTS).map((v) => `<li><b>${v.name}</b>: ${v.text}</li>`).join('')}</ul>
  <h3>Flerspiller</h3><ul><li><b>Samme enhet:</b> send enheten rundt.</li><li><b>Nettspill:</b> én starter spillet og deler romkoden eller QR-koden. Virker over internett og på samme Wi-Fi.</li><li><b>Lokalt nett uten internett:</b> verten viser en invitasjonskode (QR), gjesten skanner den og viser en svarkode tilbake. Krever samme Wi-Fi/nettverk.</li></ul>
  </div>`);
  $('#app').onclick = (e) => { if (e.target.closest('[data-a=back]')) home(); };
}
const costTxt = (c) => Object.entries(c).map(([r, n]) => `${n} ${RES_ICON[r]} ${RES_NAME[r].toLowerCase()}`).join(', ');

// ================= Nettspill: vert =================
function leaveNet() {
  app.conns.forEach((c) => c.conn.close());
  app.conns = [];
  if (app.host) app.host.close();
  app.host = null;
  if (app.peer) { try { app.peer.destroy(); } catch (e) { /* */ } }
  app.peer = null;
  if (app.lobby?.pending) app.lobby.pending.cancel();
  app.lobby = null;
}

function myName() { return localStorage.getItem(NAME) || ''; }

function hostLobby(kind) {
  leaveNet();
  app.mode = 'host';
  app.me = 0;
  app.lobby = { kind, code: N.randomCode(), opts: {}, status: kind === 'online' ? 'Kobler til…' : '' };
  drawLobby();
  if (kind === 'online') {
    N.hostOnline(app.lobby.code, onGuest).then((peer) => {
      app.peer = peer;
      app.lobby.status = 'Klar. Del koden med de andre.';
      drawLobby();
    }).catch((e) => {
      app.lobby.status = 'Kunne ikke koble til signalserveren: ' + (e.message || e.type) + '. Du kan bruke «Lokalt nett uten internett» i stedet.';
      drawLobby();
    });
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
    <h2>${L.kind === 'online' ? 'Nettspill' : 'Lokalt nett'} – venterom</h2>
    <label>Ditt navn: <input name="myname" value="${esc(prevName)}" maxlength="16"></label>
    ${L.kind === 'online' ? `
      <div class="roomcode"><div>Romkode</div><b>${L.code}</b></div>
      <div class="qr">${window.qrcode ? N.qrSvg(url) : ''}</div>
      <p class="small">Andre åpner spillet og trykker «Bli med i nettspill», eller skanner QR-koden. <button data-a="copy">Kopier lenke</button></p>
      <p class="small muted">${esc(L.status)}</p>` : `
      <p>Legg til én spiller om gangen. Begge må være på samme Wi-Fi.</p>
      <button data-a="addlan" class="primary">➕ Legg til spiller</button>`}
    <h3>Spillere (${players.length + 1}/6)</h3>
    <ul class="plist"><li><span class="dot" style="background:${E.COLORS[0]}"></span>${esc(prevName)} (deg)</li>
      ${players.map((c, i) => `<li><span class="dot" style="background:${E.COLORS[i + 1]}"></span>${esc(c.name)}</li>`).join('')}</ul>
    ${optionsHtml(prevOpts)}
    <button class="big primary" data-a="start" ${players.length ? '' : 'disabled'}>Start spillet</button>
  </div>`);
  $('#app').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'copy') navigator.clipboard?.writeText(url).then(() => toast('Lenken er kopiert.'));
    if (a === 'addlan') lanHostAdd();
    if (a === 'start') hostStart();
  };
  $('[name=myname]').onchange = (e) => localStorage.setItem(NAME, e.target.value);
}

function onGuest(conn) {
  const entry = { conn, pid: -1, cid: null, name: '?' };
  conn.onMessage((m) => hostReceive(entry, m));
  conn.onClose(() => {
    if (!app.state) {
      app.conns = app.conns.filter((c) => c !== entry);
      if (app.lobby) drawLobby();
    } else {
      entry.conn = null;
      if (entry.pid >= 0) toast(`${app.state.players[entry.pid].name} mistet forbindelsen.`);
    }
  });
}

function hostReceive(entry, m) {
  if (m.t === 'hello') {
    entry.cid = m.cid;
    entry.name = String(m.name || 'Gjest').slice(0, 16);
    if (app.state) {
      // gjenoppkobling midt i spillet
      const old = app.conns.find((c) => c.cid === m.cid && c !== entry);
      if (!old) { entry.conn.send({ t: 'err', msg: 'Spillet har allerede startet.' }); return; }
      old.conn = entry.conn;
      old.conn.onMessage((mm) => hostReceive(old, mm));
      old.conn.send({ t: 'welcome', pid: old.pid });
      old.conn.send({ t: 'state', s: app.state });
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
  const names = [myname, ...app.conns.map((c) => c.name)];
  app.conns.forEach((c, i) => (c.pid = i + 1));
  app.state = E.newGame({ names, ...opts });
  app.conns.forEach((c) => c.conn?.send({ t: 'welcome', pid: c.pid }));
  broadcast();
  app.lobby = null;
  gameScreen();
}

function broadcast() {
  for (const c of app.conns) if (c.conn) c.conn.send({ t: 'state', s: app.state });
}

// ================= Lokalt nett (manuell) =================
function lanChoice() {
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Lokalt nett uten internett</h2>
    <p>Koble enheter direkte på samme Wi-Fi eller nettverk, uten server. Én enhet er vert.</p>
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

async function lanHostAdd() {
  const pending = await N.manualHostOffer();
  app.lobby.pending = pending;
  modal(`<h3>Legg til spiller</h3><p>1. La gjesten skanne denne invitasjonen:</p>${codeBox(pending.code)}
    <p>2. Skann eller lim inn svarkoden fra gjesten:</p>${readerBox()}<button data-a="close">Avbryt</button>`, (m, close) => {
    const stopCam = wireReader(m, async (code) => {
      try {
        const conn = await withTimeout(pending.complete(code), 15000, 'Fikk ikke kontakt. Er dere på samme nettverk?');
        app.lobby.pending = null;
        stopCam(); close();
        onGuest(conn);
        toast('Spiller koblet til!');
      } catch (err) { toast(err.message || String(err)); }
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
  wireReader($('#app'), async (code) => {
    try {
      const { code: ans, opened } = await N.manualGuestAnswer(code);
      $('#answer').innerHTML = `<p>2. Vis denne svarkoden til verten:</p>${codeBox(ans)}<p class="muted">Venter på verten…</p>`;
      const conn = await opened;
      connectedToHost(conn);
    } catch (err) { toast(err.message || 'Ugyldig kode.'); }
  });
}

// ================= Nettspill: klient =================
function joinScreen(code = '') {
  leaveNet();
  screen(`<div class="page"><button class="back" data-a="back">← Tilbake</button><h2>Bli med i nettspill</h2>
    <label>Ditt navn: <input name="myname" value="${esc(myName())}" maxlength="16"></label>
    <label>Romkode: <input name="code" value="${esc(code)}" maxlength="5" autocapitalize="characters" class="codeinput"></label>
    <button class="big primary" data-a="go">Koble til</button><p class="muted" id="st"></p></div>`);
  $('#app').onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') home();
    if (a === 'go') {
      const c = $('[name=code]').value.trim().toUpperCase();
      if (c.length < 4) return toast('Skriv inn romkoden.');
      $('#st').textContent = 'Kobler til…';
      try { connectedToHost(await N.joinOnline(c)); }
      catch (err) { $('#st').textContent = err.message || String(err); }
    }
  };
}

function connectedToHost(conn) {
  const name = $('[name=myname]')?.value.trim() || myName() || 'Gjest';
  localStorage.setItem(NAME, name);
  app.mode = 'client';
  app.host = conn;
  conn.onMessage((m) => {
    if (m.t === 'lobby') screen(`<div class="page"><h2>Koblet til!</h2><p>Venter på at verten starter spillet…</p><button data-a="back">Forlat</button></div>`);
    if (m.t === 'welcome') app.me = m.pid;
    if (m.t === 'err') toast(m.msg, 5000);
    if (m.t === 'state') {
      const first = !app.state;
      app.state = m.s;
      if (first || !$('#board')) gameScreen(); else refresh();
    }
  });
  conn.onClose(() => { toast('Mistet forbindelsen til verten.', 6000); });
  conn.send({ t: 'hello', name, cid: CID });
  $('#app').onclick = (e) => { if (e.target.closest('[data-a=back]')) home(); };
}

// ================= Handlinger =================
function dispatch(a, fromEntry) {
  if (app.mode === 'client') { app.host?.send({ t: 'act', a }); return; }
  const r = E.apply(app.state, a);
  if (r.error) {
    if (fromEntry) fromEntry.conn?.send({ t: 'err', msg: r.error }); else toast(r.error);
    return;
  }
  app.state = r.state;
  if (app.mode === 'host') broadcast();
  save();
  refresh();
}

// Hvem ser vi spillet som?
function viewer() {
  const s = app.state;
  if (app.mode !== 'local') return app.me;
  if (s.phase === 'discard') return +Object.keys(s.discard)[0];
  return E.currentActor(s);
}
const mine = (pid) => app.mode === 'local' || pid === app.me;

// ================= Spillskjerm =================
function gameScreen() {
  closeModals();
  $('#app').innerHTML = `<div class="game">
    <div class="boardwrap"><svg id="board" xmlns="http://www.w3.org/2000/svg"></svg>
      <button class="menubtn" data-a="menu" title="Meny">☰</button>
      <div class="zoom"><button data-z="1.25">＋</button><button data-z="0.8">－</button><button data-z="0">⟲</button></div></div>
    <aside class="panel" id="panel"></aside></div>`;
  $('#board').addEventListener('click', onBoardClick);
  setupZoom($('.boardwrap'), $('#board'));
  $('#app').onclick = onPanelClick;
  refresh();
}

let lastLogLen = 0;
let lastTurnKey = '';
function refresh() {
  const s = app.state;
  if (!s || !$('#board')) return;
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
  renderBoard($('#board'), s, hl);
  $('#panel').innerHTML = panelHtml(s, v, act, myTurn, mode);
  const lg = $('.log');
  if (lg) lg.scrollTop = lg.scrollHeight;
  lastLogLen = s.log.length;
  dialogs(s, v, act, myTurn);
  // hotseat: skjul hånden ved bytte av spiller
  const key = s.phase === 'setup' ? 'setup' : s.turn + ':' + s.round;
  if (app.mode === 'local' && key !== lastTurnKey && s.phase !== 'setup' && s.phase !== 'over' && s.players.length > 1) {
    if (lastTurnKey) passDevice(s.players[s.turn]);
  }
  lastTurnKey = key;
}

function passDevice(pl) {
  modal(`<div class="pass"><h2 style="color:${pl.color === '#f0f0f0' ? '#ddd' : pl.color}">${esc(pl.name)}</h2><p>Din tur! Gi enheten videre.</p><button class="big primary" data-a="ok">Jeg er klar</button></div>`, (m, close, wrap) => {
    wrap.classList.add('opaque'); wrap.dataset.dismiss = 'no';
    m.onclick = (e) => { if (e.target.closest('[data-a=ok]')) close(); };
  });
}

function statusText(s, v, act, myTurn) {
  const an = esc(s.players[act].name);
  if (s.phase === 'over') return `🏆 ${esc(s.players[s.winner].name)} har vunnet!`;
  if (s.phase === 'setup') return myTurn ? `${an}: plasser ${s.setup.need === 'farm' ? 'en gård (trykk på et hjørne)' : 'en sti ved gården'}` : `Venter på ${an}…`;
  if (s.phase === 'roll') return myTurn ? `${an}: kast terningene` : `Venter på at ${an} kaster…`;
  if (s.phase === 'discard') return `Trollet! Spillere med mer enn 7 kort må kaste halvparten.`;
  if (s.phase === 'troll') return myTurn ? `${an}: flytt trollet (trykk på et felt)` : `${an} flytter trollet…`;
  if (s.phase === 'steal') return myTurn ? `${an}: velg hvem du vil stjele fra` : `${an} stjeler…`;
  if (s.phase === 'roadbuild') return myTurn ? `${an}: bygg ${s.freeRoads} gratis sti(er)` : `${an} bygger…`;
  if (app.build) return `Velg hvor du vil bygge ${({ path: 'stien', ship: 'skipet', farm: 'gården', town: 'borgen' })[app.build]}. <button data-a="cancelbuild">Avbryt</button>`;
  return myTurn ? `${an}: bygg, handle eller avslutt turen` : `${an} sin tur`;
}

const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

function panelHtml(s, v, act, myTurn, mode) {
  const me = s.players[v];
  const players = s.players.map((p, i) => {
    const pts = E.points(s, i, i === v);
    const nres = E.resCount(p.res);
    const ncards = p.cards.length + p.fresh.length;
    return `<div class="pl ${i === act ? 'active' : ''}"><span class="dot" style="background:${p.color}"></span>
      <span class="nm">${esc(p.name)}${i === v && app.mode !== 'local' ? ' (deg)' : ''}</span>
      <span class="st" title="Ærespoeng">⭐${pts}</span><span class="st" title="Ressurskort">🂠${nres}</span><span class="st" title="Sagakort">📜${ncards}</span><span class="st" title="Skjoldmøyer">🛡${p.shields}</span>
      ${s.longest.p === i ? '<span class="badge" title="Lengste ferdsel">🛤</span>' : ''}${s.army.p === i ? '<span class="badge" title="Sterkeste skjoldborg">⚔</span>' : ''}</div>`;
  }).join('');
  const canAct = myTurn && s.phase === 'main';
  const res = RES.map((r) => `<div class="res r-${r}"><span>${RES_ICON[r]}</span><b>${me.res[r]}</b><small>${RES_NAME[r]}</small></div>`).join('');
  const btn = (kind, label) => {
    const ok = canAct && me.left[kind] > 0 && ((kind === 'path' || kind === 'ship') && s.freeRoads > 0 || Object.entries(E.COST[kind]).every(([r, n]) => me.res[r] >= n));
    return `<button data-build="${kind}" ${ok ? '' : 'disabled'} class="${app.build === kind ? 'on' : ''}" title="${costTxt(E.COST[kind])}">${label}<small>${Object.entries(E.COST[kind]).map(([r, n]) => RES_ICON[r].repeat(n)).join('')}</small></button>`;
  };
  const cards = [...me.cards.map((c) => ({ c, fresh: false })), ...me.fresh.map((c) => ({ c, fresh: true }))];
  const cardHtml = cards.length ? cards.map(({ c, fresh }) => {
    const playable = myTurn && !fresh && !s.played && c !== 'rune' && (s.phase === 'main' || (s.phase === 'roll' && c === 'shield'));
    return `<button class="card" data-play="${c}" ${playable ? '' : 'disabled'} title="${esc(E.CARDS[c].text)}">${E.CARDS[c].name}${fresh ? ' <small>(ny)</small>' : ''}</button>`;
  }).join('') : '<span class="muted small">Ingen sagakort</span>';
  const ev = s.event ? `<div class="event"><b>📜 ${E.EVENTS[s.event].name}</b> ${E.EVENTS[s.event].text}</div>` : '';
  const trade = tradeHtml(s, v);
  const showHand = !(app.mode === 'local' && app.hideHand);
  return `
    <div class="players">${players}</div>
    <div class="status">${statusText(s, v, act, myTurn)}</div>
    <div class="dicebar">${s.dice ? `<span class="dice">${DIE[s.dice[0]]}${DIE[s.dice[1]]}</span><b>${s.dice[0] + s.dice[1]}</b>` : '<span class="muted">Ikke kastet</span>'}
      ${myTurn && s.phase === 'roll' ? '<button class="primary" data-a="roll">🎲 Kast terningene</button>' : ''}
      ${s.phase === 'setup' && myTurn && s.opts.sea && s.setup.need === 'path' ? `<button data-a="toggleship">${app.build === 'ship' ? 'Bygg sti i stedet' : 'Bygg skip i stedet'}</button>` : ''}
      ${s.phase === 'roadbuild' && myTurn ? `${s.opts.sea ? `<button data-a="toggleship">${app.build === 'ship' ? 'Sti' : 'Skip'}</button>` : ''}<button data-a="endroadbuild">Ferdig</button>` : ''}
    </div>${ev}${trade}
    <h4>${esc(me.name)} sin hånd ${app.mode === 'local' ? `<button class="tiny" data-a="hide">${app.hideHand ? 'Vis' : 'Skjul'}</button>` : ''}</h4>
    ${showHand ? `<div class="hand">${res}</div>` : '<div class="muted">Skjult</div>'}
    <div class="actions">
      ${btn('path', 'Sti')}${s.opts.sea ? btn('ship', 'Skip') : ''}${btn('farm', 'Gård')}${btn('town', 'Borg')}
      <button data-a="buy" ${canAct && s.deck.length && Object.entries(E.COST.card).every(([r, n]) => me.res[r] >= n) ? '' : 'disabled'} title="${costTxt(E.COST.card)}">Sagakort<small>${Object.keys(E.COST.card).map((r) => RES_ICON[r]).join('')}</small></button>
      <button data-a="trade" ${canAct ? '' : 'disabled'}>Handel<small>🤝</small></button>
      <button data-a="end" class="primary" ${canAct ? '' : 'disabled'}>Avslutt tur</button>
    </div>
    ${showHand ? `<h4>Sagakort</h4><div class="cards">${cardHtml}</div>` : ''}
    <div class="pieces small muted">Brikker igjen: ${me.left.path} stier, ${s.opts.sea ? me.left.ship + ' skip, ' : ''}${me.left.farm} gårder, ${me.left.town} borger · Mål: ${s.opts.vp} poeng · Sagakort i bunken: ${s.deck.length}</div>
    <h4>Logg</h4><div class="log">${s.log.slice(-40).map((l) => `<div>${esc(l.m)}</div>`).join('')}</div>`;
}

function tradeHtml(s, v) {
  const t = s.trade;
  if (!t) return '';
  const from = s.players[t.from];
  const f = (o) => Object.entries(o).filter(([, n]) => n > 0).map(([r, n]) => `${n}${RES_ICON[r]}`).join(' ');
  let body = `<div class="trade"><b>${esc(from.name)}</b> gir ${f(t.give)} og vil ha ${f(t.get)}.<div class="tbtns">`;
  if (mine(t.from)) {
    body += t.ok.map((p) => `<button class="primary" data-confirm="${p}">Handle med ${esc(s.players[p].name)}</button>`).join('');
    body += `<button data-a="canceltrade">Trekk tilbud</button>`;
    const waiting = s.players.map((_, i) => i).filter((i) => i !== t.from && !t.ok.includes(i) && !t.no.includes(i));
    if (waiting.length) body += `<span class="muted small">Venter på: ${waiting.map((i) => esc(s.players[i].name)).join(', ')}</span>`;
  }
  s.players.forEach((p, i) => {
    if (i === t.from || !mine(i)) return;
    const st = t.ok.includes(i) ? '✔ godtatt' : t.no.includes(i) ? '✖ avslått' : '';
    body += `<span class="resp">${app.mode === 'local' ? esc(p.name) + ':' : ''} <button data-respond="${i}:1">Godta</button><button data-respond="${i}:0">Avslå</button> ${st}</span>`;
  });
  return body + '</div></div>';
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
    modal(`<h2>🏆 ${esc(w.name)} vinner!</h2><ul>${s.players.map((p, i) => `<li>${esc(p.name)}: ${E.points(s, i)} poeng</li>`).join('')}</ul><button class="primary" data-a="home">Til hovedmenyen</button>`, (m, close, wrap) => {
      wrap.classList.add('auto');
      m.onclick = (e) => { if (e.target.closest('[data-a=home]')) { if (app.mode === 'local') localStorage.removeItem(SAVE); home(); } };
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

function onBoardClick(e) {
  if (e.defaultPrevented) return;
  const s = app.state;
  const act = E.currentActor(s);
  if (!mine(act)) return;
  const vEl = e.target.closest('[data-vert]'), eEl = e.target.closest('[data-edge]'), tEl = e.target.closest('.hex.pick');
  if (vEl) {
    const at = +vEl.dataset.vert;
    const kind = s.phase === 'setup' ? 'farm' : app.build;
    app.build = null;
    dispatch({ type: 'build', pid: act, kind, at });
  } else if (eEl) {
    const at = +eEl.dataset.edge;
    const kind = app.build === 'ship' ? 'ship' : 'path';
    if (s.phase !== 'roadbuild') app.build = null;
    dispatch({ type: 'build', pid: act, kind, at });
  } else if (tEl && s.phase === 'troll') {
    dispatch({ type: 'moveTroll', pid: act, tile: +tEl.dataset.tile });
  }
}

function onPanelClick(e) {
  const s = app.state;
  if (!s) return;
  const act = E.currentActor(s);
  const el = e.target.closest('[data-a],[data-build],[data-play],[data-respond],[data-confirm]');
  if (!el) return;
  const d = el.dataset;
  if (d.build) { app.build = app.build === d.build ? null : d.build; refresh(); return; }
  if (d.play) return playCard(d.play, act);
  if (d.respond) { const [p, ok] = d.respond.split(':'); return dispatch({ type: 'respond', pid: +p, accept: ok === '1' }); }
  if (d.confirm) return dispatch({ type: 'confirm', pid: s.trade.from, with: +d.confirm });
  switch (d.a) {
    case 'roll': return dispatch({ type: 'roll', pid: act });
    case 'end': app.build = null; return dispatch({ type: 'endTurn', pid: act });
    case 'buy': return dispatch({ type: 'buyCard', pid: act });
    case 'cancelbuild': app.build = null; return refresh();
    case 'toggleship': app.build = app.build === 'ship' ? null : 'ship'; return refresh();
    case 'endroadbuild': return dispatch({ type: 'endRoadbuild', pid: act });
    case 'canceltrade': return dispatch({ type: 'cancelTrade', pid: s.trade.from });
    case 'trade': return tradeDialog(act);
    case 'hide': app.hideHand = !app.hideHand; return refresh();
    case 'menu': return gameMenu();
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

function playCard(card, pid) {
  if (card === 'harvest') return resPicker('Rik høst: velg 2 ressurser', 2, ([a, b]) => dispatch({ type: 'playCard', pid, card, r1: a, r2: b }));
  if (card === 'claim') return resPicker('Tingkrav: velg ressurs', 1, ([a]) => dispatch({ type: 'playCard', pid, card, r1: a }));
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
      $('.bank', m).innerHTML = `<div class="banktable">${RES.map((r) => {
        const rate = E.bankRate(st, pid, r);
        return `<div class="brow"><span>${rate} ${RES_ICON[r]} →</span>${RES.filter((x) => x !== r).map((x) => `<button class="tiny" data-bank="${r}:${x}" ${pl.res[r] >= rate ? '' : 'disabled'}>${RES_ICON[x]}</button>`).join('')}</div>`;
      }).join('')}</div>`;
      $('.offer', m).innerHTML = `<div class="cols"><div><b>Du gir</b>${RES.map((r) => `<div class="pick"><span>${RES_ICON[r]} (${pl.res[r]})</span><button data-g="${r}:-1">−</button><b>${give[r]}</b><button data-g="${r}:1">+</button></div>`).join('')}</div>
        <div><b>Du vil ha</b>${RES.map((r) => `<div class="pick"><span>${RES_ICON[r]}</span><button data-w="${r}:-1">−</button><b>${get[r]}</b><button data-w="${r}:1">+</button></div>`).join('')}</div></div>`;
    };
    draw();
    m.onclick = (e) => {
      const b = e.target.closest('[data-bank]')?.dataset.bank;
      if (b) { const [g, w] = b.split(':'); dispatch({ type: 'bankTrade', pid, give: g, get: w }); setTimeout(draw, 300); }
      const g = e.target.closest('[data-g]')?.dataset.g;
      if (g) { const [r, x] = g.split(':'); give[r] = Math.max(0, Math.min(app.state.players[pid].res[r], give[r] + +x)); draw(); }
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
    ${app.mode === 'host' ? `<p class="small">Du er vert. ${app.conns.filter((c) => c.conn).length} gjest(er) tilkoblet.</p>` : ''}
    <button class="big" data-a="rules">📖 Regler (kostnader)</button>
    <div class="small">${Object.entries(E.COST).map(([k, c]) => `<div><b>${({ path: 'Sti', ship: 'Skip', farm: 'Gård', town: 'Borg', card: 'Sagakort' })[k]}</b>: ${costTxt(c)}</div>`).join('')}</div>
    <button class="big" data-a="quit">🏠 Til hovedmenyen${app.mode === 'local' ? ' (spillet lagres)' : ''}</button>
    <button data-a="x">Lukk</button>`, (m, close) => {
    m.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'x') close();
      if (a === 'quit') { if (app.mode !== 'local' && !confirmLeave()) return; home(); }
      if (a === 'rules') { close(); modal(`<div class="rules">${rulesShort()}</div><button data-a="x">Lukk</button>`, (mm, cl) => (mm.onclick = (ev) => ev.target.closest('[data-a=x]') && cl())); }
    };
  });
  void s;
}
function confirmLeave() { return window.confirm('Forlate nettspillet?'); }
function rulesShort() {
  return `<h3>Kort oppsummert</h3><p>Kast terninger → felt med tallet produserer. Bygg stier, gårder (1 poeng) og borger (2 poeng). 7 = trollet. Først til ${app.state.opts.vp} poeng vinner.</p><ul>${Object.values(E.CARDS).map((c) => `<li><b>${c.name}</b>: ${c.text}</li>`).join('')}</ul>`;
}

// ================= Oppstart =================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
const params = new URLSearchParams(location.search);
if (params.get('join')) {
  history.replaceState(null, '', location.pathname);
  joinScreen(params.get('join'));
} else home();
