// Fjordheim – lokalt spill på vertens wifisone (uten internett, f.eks. på fly).
// Verten bruker Android-appen, som er spilltjener (HTTP + WebSocket) på sin egen wifisone.
// Gjester kobler til wifisonen og åpner spillet fra verten, i nettleseren eller i appen.
export const PORT = 8737;
export const LOCAL_NAME = 'fjordheim.local';
export const LOCAL_URL = `http://${LOCAL_NAME}:${PORT}/`;
export const APK_URL = 'https://github.com/oscarjacobsen/settlers/releases/latest/download/fjordheim.apk';

const plugin = () => window.Capacitor?.Plugins?.LocalServer || window.__fakeLocalServer || null;
// Kjører i Android-appen (kan være vert og søke selv)
export const inApp = () => !!(window.Capacitor?.isNativePlatform?.() && plugin()) || !!window.__fakeLocalServer;
// Siden er hentet fra en vert sin spilltjener (gjest i nettleseren)
export const servedByHost = () => location.protocol === 'http:' && +location.port === PORT;
export const wsUrl = (host) => `ws://${host}/ws`;
export const pageUrl = (ip) => `http://${ip}:${PORT}/`;

// ---------- Vert ----------
let hostState = null;
export async function startHost(name, onConn) {
  const P = plugin();
  if (!P) throw new Error('Spilltjeneren finnes bare i Android-appen.');
  stopHost();
  const conns = new Map();
  const subs = [
    await P.addListener('open', ({ id }) => {
      const h = { msg: () => {}, close: () => {}, open: true };
      const conn = {
        send: (o) => { if (h.open) P.send({ id, data: JSON.stringify(o) }).catch(() => {}); },
        onMessage: (f) => (h.msg = f),
        onClose: (f) => (h.close = f),
        close: () => { if (!h.open) return; h.open = false; conns.delete(id); P.close({ id }).catch(() => {}); h.close(); },
        get open() { return h.open; },
      };
      conns.set(id, h);
      onConn(conn);
    }),
    await P.addListener('message', ({ id, data }) => { const h = conns.get(id); if (h) { try { h.msg(JSON.parse(data)); } catch (e) { console.warn(e); } } }),
    await P.addListener('close', ({ id }) => { const h = conns.get(id); if (h) { h.open = false; conns.delete(id); h.close(); } }),
  ];
  const info = await P.start({ name });
  P.keepAwake?.({ on: true }).catch(() => {});
  hostState = { P, subs, conns };
  return info;
}
export function stopHost() {
  if (!hostState) return;
  const { P, subs, conns } = hostState;
  hostState = null;
  subs.forEach((s) => s.remove?.());
  conns.forEach((h) => { h.open = false; });
  P.stop().catch(() => {});
  P.keepAwake?.({ on: false }).catch(() => {});
  stopHotspot();
}
export const hostRunning = () => !!hostState;
export async function hostInfo() { const P = plugin(); return P ? P.info() : { addresses: [] }; }
export function setHostName(name) { plugin()?.setName({ name }).catch(() => {}); }
// Beste adresse å vise gjestene: appens egen wifisone, så vanlig wifisone
export function bestAddress(addresses = []) {
  const list = addresses.filter((a) => !a.ip.startsWith('127.'));
  return (list.find((a) => a.lohs) || list.find((a) => a.hotspot) || list.find((a) => /^wlan/.test(a.iface)) || list[0])?.ip || null;
}

// ---------- Appens egen wifisone (Android LocalOnlyHotspot, uten internett) ----------
// Android lager navn og passord selv (nytt hver gang), så gjestene kobler seg på med en wifi-QR-kode.
let hotspot = null;
let hotspotSub = null;
export const hotspotSupported = () => !!plugin()?.startHotspot;
export const hotspotNow = () => hotspot;
export async function startHotspot(onStopped) {
  const P = plugin();
  if (!P?.startHotspot) throw Object.assign(new Error('Wifisone fra appen krever den nyeste Fjordheim-appen.'), { code: 'UNSUPPORTED' });
  if (!hotspotSub) hotspotSub = await P.addListener('hotspotStopped', () => { hotspot = null; hotspotStoppedCb?.(); });
  hotspotStoppedCb = onStopped;
  try {
    hotspot = await P.startHotspot();
  } catch (e) {
    throw Object.assign(new Error(e?.message || String(e)), { code: e?.code || 'FAILED' });
  }
  return hotspot;
}
let hotspotStoppedCb = null;
export function stopHotspot() {
  const P = plugin();
  if (!hotspot) return;
  hotspot = null;
  P?.stopHotspot?.().catch(() => {});
}
export function openSettings(what) { plugin()?.openSettings?.({ what }).catch(() => {}); }
// Standard wifi-QR (WIFI:T:WPA;S:navn;P:passord;;), som kameraet på iPhone og Android forstår
export function wifiQrText({ ssid, password, security } = {}) {
  const esc = (t) => String(t || '').replace(/([\\;,:"])/g, '\\$1');
  const t = security === 'nopass' || !password ? 'nopass' : security === 'SAE' ? 'SAE' : 'WPA';
  return `WIFI:T:${t};S:${esc(ssid)};${t === 'nopass' ? '' : `P:${esc(password)};`};`;
}

// ---------- Gjest ----------
export function joinWs(url, timeout = 8000) {
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(url); } catch (e) { return reject(new Error('Ugyldig adresse.')); }
    const t = setTimeout(() => { try { ws.close(); } catch (e) { /* */ } reject(new Error('Fant ikke verten. Er du koblet til vertens wifisone?')); }, timeout);
    const h = { msg: () => {}, close: () => {} };
    ws.onopen = () => {
      clearTimeout(t);
      resolve({
        send: (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); },
        onMessage: (f) => (h.msg = f),
        onClose: (f) => (h.close = f),
        close: () => { try { ws.close(); } catch (e) { /* */ } },
        get open() { return ws.readyState === 1; },
      });
    };
    ws.onmessage = (e) => { try { h.msg(JSON.parse(e.data)); } catch (err) { console.warn(err); } };
    ws.onerror = () => {};
    ws.onclose = () => { clearTimeout(t); reject(new Error('Fant ikke verten. Er du koblet til vertens wifisone?')); h.close(); };
  });
}

// Søk i appen: ruteren på wifien og tjenester i nærheten. onFound({ip, port, name})
export async function search(onFound) {
  const P = plugin();
  if (!P) return () => {};
  const sub = await P.addListener('found', onFound);
  await P.search();
  const again = setInterval(() => P.search().catch(() => {}), 5000);
  return () => { clearInterval(again); sub.remove?.(); P.stopSearch().catch(() => {}); };
}

// Navn på verten (for gjester som har åpnet siden fra verten)
export async function hostMeta(base = '') {
  try { const r = await fetch(base + '/fjordheim-host.json', { cache: 'no-store' }); return await r.json(); } catch (e) { return null; }
}
