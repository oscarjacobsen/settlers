// Fjordheim – nettverk. To transporter med samme grensesnitt:
//  1) PeerJS (internett / samme nett med internett) – romkode via gratis signalserver
//  2) Manuell WebRTC (lokalt nett uten internett) – tilbud/svar via QR-kode eller tekst
const PREFIX = 'fjordheim-v1-';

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
  ch.onclose = () => h.close();
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) h.close(); };
  return {
    send: (o) => { if (ch.readyState === 'open') ch.send(JSON.stringify(o)); },
    onMessage: (f) => (h.msg = f),
    onClose: (f) => (h.close = f),
    close: () => { ch.close(); pc.close(); },
    get open() { return ch.readyState === 'open'; },
  };
}

export function randomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 5 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

// ---------- PeerJS ----------
export function hostOnline(code, onConn) {
  return new Promise((resolve, reject) => {
    if (!window.Peer) return reject(new Error('Nettverksbiblioteket mangler.'));
    const peer = new window.Peer(PREFIX + code, { debug: 1 });
    peer.on('open', () => resolve(peer));
    peer.on('connection', (dc) => dc.on('open', () => onConn(wrapPeerJs(dc))));
    peer.on('error', (e) => reject(e));
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* ignorer */ } });
  });
}

export function joinOnline(code) {
  return new Promise((resolve, reject) => {
    if (!window.Peer) return reject(new Error('Nettverksbiblioteket mangler.'));
    const peer = new window.Peer({ debug: 1 });
    const t = setTimeout(() => reject(new Error('Fant ikke spillet. Sjekk koden og nettforbindelsen.')), 20000);
    peer.on('error', (e) => { clearTimeout(t); reject(e.type === 'peer-unavailable' ? new Error('Fant ikke noe spill med den koden.') : e); });
    peer.on('open', () => {
      const dc = peer.connect(PREFIX + code.toUpperCase().trim(), { reliable: true });
      dc.on('open', () => { clearTimeout(t); resolve(wrapPeerJs(dc)); });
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

const RTC_CFG = { iceServers: [] }; // kun lokalt nett

export async function manualHostOffer() {
  const pc = new RTCPeerConnection(RTC_CFG);
  const ch = pc.createDataChannel('game', { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  const code = await pack({ t: 'o', s: pc.localDescription.sdp });
  const opened = new Promise((res) => (ch.onopen = () => res(wrapChannel(ch, pc))));
  return {
    code,
    async complete(answer) {
      const a = await unpack(answer);
      if (a.t !== 'a') throw new Error('Dette er ikke en svarkode.');
      await pc.setRemoteDescription({ type: 'answer', sdp: a.s });
      return opened;
    },
    cancel: () => pc.close(),
  };
}

export async function manualGuestAnswer(offer) {
  const o = await unpack(offer);
  if (o.t !== 'o') throw new Error('Dette er ikke en invitasjonskode.');
  const pc = new RTCPeerConnection(RTC_CFG);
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
