// Fjordheim – nettverk. To transporter med samme grensesnitt:
//  1) PeerJS (internett / samme nett med internett) – romkode via gratis signalserver
//  2) Manuell WebRTC (lokalt nett uten internett) – tilbud/svar via QR-kode eller tekst
const PREFIX = 'fjordheim-v1-';
// Valgfri egen signalserver (brukes i tester): localStorage 'fjordheim-peerserver' = {"host":"localhost","port":9000,"path":"/","secure":false}
function peerOpts() {
  const o = { debug: 1 };
  try { Object.assign(o, JSON.parse(localStorage.getItem('fjordheim-peerserver') || 'null') || {}); } catch (e) { /* */ }
  return o;
}

function wrapPeerJs(dc) {
  const h = { msg: () => {}, close: () => {} };
  dc.on('data', (d) => { try { h.msg(typeof d === 'string' ? JSON.parse(d) : d); } catch (e) { console.warn(e); } });
  dc.on('close', () => h.close());
  dc.on('error', () => h.close());
  return {
    send: (o) => { try { dc.send(JSON.stringify(o)); } catch (e) { console.warn(e); } },
    onMessage: (f) => (h.msg = f),
    onClose: (f) => (h.close = f),
    close: () => dc.close(),
    get open() { return dc.open; },
  };
}

function wrapChannel(ch, pc) {
  const h = { msg: () => {}, close: () => {} };
  ch.onmessage = (e) => { try { h.msg(JSON.parse(e.data)); } catch (err) { console.warn(err); } };
  ch.onclose = () => { console.log('[net] kanal lukket', pc.connectionState, pc.iceConnectionState); h.close(); };
  pc.onconnectionstatechange = () => { console.log('[net] tilstand', pc.connectionState); if (['failed', 'closed'].includes(pc.connectionState)) h.close(); };
  return {
    send: (o) => { if (ch.readyState === 'open') ch.send(JSON.stringify(o)); },
    onMessage: (f) => (h.msg = f),
    onClose: (f) => (h.close = f),
    close: () => { ch.close(); pc.close(); },
    get open() { return ch.readyState === 'open'; },
  };
}

// Korte romkoder: 3 siffer (100–999). Navnet på signalserveren får et eget prefiks, så de ikke kolliderer med andre apper.
export function randomCode() {
  return String(100 + Math.floor(Math.random() * 900));
}

// ---------- PeerJS ----------
// Vertsrom som holder seg åpent: kobler til signalserveren igjen hvis forbindelsen brytes
// (f.eks. når mobilen legger nettleseren i bakgrunnen), og prøver på nytt hvis romkoden er opptatt.
export function openRoom(code, onConn, onState = () => {}) {
  let peer = null, dead = false, timer = null, opened = false;
  const retry = (ms) => { clearTimeout(timer); if (!dead) timer = setTimeout(create, ms); };
  function create() {
    if (dead) return;
    if (!window.Peer) { onState('error', new Error('Nettverksbiblioteket mangler.')); return; }
    try { peer?.destroy(); } catch (e) { /* */ }
    const p = new window.Peer(PREFIX + code, peerOpts());
    peer = p;
    p.on('open', () => { if (p !== peer) return; opened = true; onState('open'); });
    p.on('connection', (dc) => dc.on('open', () => onConn(wrapPeerJs(dc))));
    p.on('disconnected', () => {
      if (p !== peer || dead) return;
      onState('retrying');
      setTimeout(() => { if (p === peer && !dead && p.disconnected && !p.destroyed) { try { p.reconnect(); } catch (e) { retry(1000); } } }, 1000);
    });
    p.on('error', (e) => {
      if (p !== peer || dead) return;
      if (e.type === 'peer-unavailable') return; // gjelder en enkelt gjest, ikke rommet
      onState(opened ? 'retrying' : 'connecting', e);
      retry(e.type === 'unavailable-id' ? 3000 : 2000);
    });
    p.on('close', () => { if (p === peer && !dead) retry(2000); });
  }
  create();
  return {
    destroy() { dead = true; clearTimeout(timer); try { peer?.destroy(); } catch (e) { /* */ } },
    ensure() { if (!dead && (!peer || peer.destroyed)) create(); else if (peer && peer.disconnected) { try { peer.reconnect(); } catch (e) { create(); } } },
    get open() { return !!peer && peer.open; },
  };
}

export function joinOnline(code) {
  return new Promise((resolve, reject) => {
    if (!window.Peer) return reject(new Error('Nettverksbiblioteket mangler.'));
    const peer = new window.Peer(peerOpts());
    const fail = (err) => { clearTimeout(t); try { peer.destroy(); } catch (e) { /* */ } reject(err); };
    const t = setTimeout(() => fail(new Error('Fant ikke spillet. Sjekk koden og nettforbindelsen.')), 15000);
    peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? new Error('Fant ikke spillet (verten er kanskje ikke tilkoblet ennå).') : e));
    peer.on('open', () => {
      const dc = peer.connect(PREFIX + code.toUpperCase().trim(), { reliable: true });
      dc.on('open', () => {
        clearTimeout(t);
        const c = wrapPeerJs(dc);
        const close = c.close;
        c.close = () => { close(); try { peer.destroy(); } catch (e) { /* */ } };
        resolve(c);
      });
    });
  });
}

// ---------- Manuell WebRTC (uten signalserver) ----------
async function pack(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let data = bytes;
  if (window.CompressionStream) {
    const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    data = new Uint8Array(await new Response(cs).arrayBuffer());
  }
  let bin = '';
  data.forEach((b) => (bin += String.fromCharCode(b)));
  return (window.CompressionStream ? 'FJZ' : 'FJJ') + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function unpack(str) {
  str = str.trim();
  const kind = str.slice(0, 3);
  const b64 = str.slice(3).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  let bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  if (kind === 'FJZ') {
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    bytes = new Uint8Array(await new Response(ds).arrayBuffer());
  } else if (kind !== 'FJJ') throw new Error('Ugyldig kode.');
  return JSON.parse(new TextDecoder().decode(bytes));
}

function gathered(pc) {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, 4000);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}

// Lokalt nett: uten internett brukes bare lokale adresser. Har enheten internett, hjelper en STUN-server
// med å finne en adresse som virker også når ruteren blokkerer lokale navn (mDNS).
const rtcCfg = () => ({ iceServers: navigator.onLine ? [{ urls: 'stun:stun.l.google.com:19302' }] : [] });

export async function manualHostOffer() {
  const pc = new RTCPeerConnection(rtcCfg());
  const ch = pc.createDataChannel('game', { ordered: true });
  pc.addEventListener('iceconnectionstatechange', () => console.log('[net] vert ice', pc.iceConnectionState));
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  const code = await pack({ t: 'o', s: pc.localDescription.sdp });
  const opened = new Promise((res) => (ch.onopen = () => res(wrapChannel(ch, pc))));
  return {
    code,
    async complete(answer) {
      const a = await unpack(answer);
      if (a.t !== 'a') throw new Error('Dette er ikke en svarkode.');
      // svaret kan bare brukes én gang per invitasjon (f.eks. hvis QR ble skannet og «Bruk koden» trykket etterpå)
      if (pc.signalingState === 'stable' && pc.remoteDescription) {
        if (pc.remoteDescription.sdp === a.s) return opened;
        throw new Error('Denne invitasjonen er allerede brukt. Trykk «Avbryt» og «Legg til spiller» på nytt.');
      }
      if (pc.signalingState !== 'have-local-offer') throw new Error('Invitasjonen er utløpt. Lag en ny med «Legg til spiller».');
      await pc.setRemoteDescription({ type: 'answer', sdp: a.s });
      return opened;
    },
    get state() { return pc.connectionState; },
    cancel: () => pc.close(),
  };
}

export async function manualGuestAnswer(offer) {
  const o = await unpack(offer);
  if (o.t !== 'o') throw new Error('Dette er ikke en invitasjonskode.');
  const pc = new RTCPeerConnection(rtcCfg());
  pc.addEventListener('iceconnectionstatechange', () => console.log('[net] gjest ice', pc.iceConnectionState));
  const opened = new Promise((res) => (pc.ondatachannel = (e) => {
    const ch = e.channel;
    if (ch.readyState === 'open') res(wrapChannel(ch, pc));
    else ch.onopen = () => res(wrapChannel(ch, pc));
  }));
  await pc.setRemoteDescription({ type: 'offer', sdp: o.s });
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  return { code: await pack({ t: 'a', s: pc.localDescription.sdp }), opened };
}

// ---------- QR ----------
export function qrSvg(text) {
  const q = window.qrcode(0, 'L');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

export async function scanQr(video, onText) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  video.srcObject = stream;
  await video.play();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  let stopped = false;
  const stop = () => { stopped = true; stream.getTracks().forEach((t) => t.stop()); };
  const tick = async () => {
    if (stopped) return;
    try {
      if (detector) {
        const r = await detector.detect(video);
        if (r.length) { stop(); return onText(r[0].rawValue); }
      } else if (video.videoWidth) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const r = window.jsQR(img.data, img.width, img.height);
        if (r) { stop(); return onText(r.data); }
      }
    } catch (e) { /* prøv igjen */ }
    setTimeout(tick, 250);
  };
  tick();
  return stop;
}
