package no.oscarjacobsen.fjordheim;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.Uri;
import android.net.wifi.SoftApConfiguration;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PermissionState;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import fi.iki.elonen.NanoHTTPD;
import fi.iki.elonen.NanoWSD;

/**
 * Lokalt spill uten internett: vertens mobil blir spilltjener på sin egen wifisone.
 *
 * - HTTP: serverer selve spillet (samme filer som i appen), så gjester kan åpne det i nettleseren.
 * - WebSocket (/ws): meldinger mellom vert og gjester. Spillogikken kjører i JavaScript hos verten.
 * - mDNS: svarer på «fjordheim.local», så iPhone-gjester finner verten uten å vite adressen.
 * - NSD-tjeneste «_fjordheim._tcp» og ruteren (gatewayen) brukes når gjester med appen søker.
 * - Lokal wifisone (LocalOnlyHotspot): appen kan starte sin egen wifisone uten internett, så verten
 *   slipper å slå på wifisone i innstillingene. Navn og passord lages av Android og vises som QR-kode.
 */
@CapacitorPlugin(
    name = "LocalServer",
    permissions = {
        // Android 13 og nyere: «Enheter i nærheten». Eldre: posisjon (Android krever det for wifisonen).
        @Permission(alias = "nearby", strings = { "android.permission.NEARBY_WIFI_DEVICES" }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class LocalServerPlugin extends Plugin {
    static final int PORT = 8737;
    static final String SERVICE_TYPE = "_fjordheim._tcp.";

    private GameServer server;
    private MdnsResponder mdns;
    private volatile String hostName = "Vert";
    private final Map<String, Ws> sockets = new ConcurrentHashMap<>();
    private final AtomicInteger nextId = new AtomicInteger(1);

    private NsdManager nsd;
    private NsdManager.RegistrationListener nsdReg;
    private NsdManager.DiscoveryListener nsdDisc;
    private volatile int searchGen = 0;

    private WifiManager.LocalOnlyHotspotReservation hotspot;
    private JSObject hotspotInfo;
    private boolean hotspotStarting = false;
    /** Nettverkskortet som den lokale wifisonen fikk (f.eks. wlan1 eller ap0). */
    static volatile String hotspotIface = null;

    // =================================================================== vert
    @PluginMethod
    public void start(PluginCall call) {
        hostName = call.getString("name", "Vert");
        try {
            if (server == null) {
                server = new GameServer();
                server.start(0, true); // ingen lesetidsavbrudd: gjester kan være stille lenge
            }
            if (mdns == null) { mdns = new MdnsResponder("fjordheim.local"); mdns.start(); }
            registerNsd();
        } catch (IOException e) {
            server = null;
            call.reject("Klarte ikke å starte spilltjeneren: " + e.getMessage(), "SERVER_FAILED");
            return;
        }
        JSObject r = new JSObject();
        r.put("port", PORT);
        r.put("addresses", addresses());
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) { stopAll(); call.resolve(); }

    private void stopAll() {
        for (Ws w : sockets.values()) { try { w.close(NanoWSD.WebSocketFrame.CloseCode.GoingAway, "stopp", false); } catch (Exception ignored) { } }
        sockets.clear();
        if (server != null) { try { server.stop(); } catch (Exception ignored) { } }
        server = null;
        if (mdns != null) mdns.shutdown();
        mdns = null;
        unregisterNsd();
    }

    @PluginMethod
    public void setName(PluginCall call) {
        hostName = call.getString("name", "Vert");
        call.resolve();
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("running", server != null);
        r.put("port", PORT);
        r.put("addresses", addresses());
        call.resolve(r);
    }

    @PluginMethod
    public void send(PluginCall call) {
        Ws w = sockets.get(call.getString("id", ""));
        if (w == null) { call.reject("Spilleren er ikke tilkoblet.", "NOT_CONNECTED"); return; }
        try { w.send(call.getString("data", "")); call.resolve(); }
        catch (IOException e) { dropped(w); call.reject("Sending feilet.", "SEND_FAILED"); }
    }

    @PluginMethod
    public void close(PluginCall call) {
        Ws w = sockets.remove(call.getString("id", ""));
        if (w != null) { try { w.close(NanoWSD.WebSocketFrame.CloseCode.NormalClosure, "", false); } catch (Exception ignored) { } }
        call.resolve();
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    private void dropped(Ws w) {
        if (w.id != null && sockets.remove(w.id) != null) {
            JSObject e = new JSObject(); e.put("id", w.id); notifyListeners("close", e);
        }
    }

    /** Lokale IPv4-adresser. Wifisonen heter ofte ap0, swlan0, wlan1 eller softap0. */
    static JSArray addresses() {
        JSArray out = new JSArray();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                String n = ni.getName();
                if (n.startsWith("rmnet") || n.startsWith("dummy") || n.startsWith("tun") || n.startsWith("p2p")) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address)) continue;
                    JSObject o = new JSObject();
                    o.put("ip", a.getHostAddress());
                    o.put("iface", n);
                    o.put("lohs", n.equals(hotspotIface));
                    o.put("hotspot", n.equals(hotspotIface) || n.startsWith("ap") || n.startsWith("swlan") || n.startsWith("softap") || n.equals("wlan1") || a.getHostAddress().endsWith(".1"));
                    out.put(o);
                }
            }
        } catch (Exception ignored) { }
        return out;
    }

    private class GameServer extends NanoWSD {
        GameServer() { super(PORT); }

        @Override
        protected WebSocket openWebSocket(IHTTPSession handshake) { return new Ws(handshake); }

        @Override
        protected Response serveHttp(IHTTPSession s) {
            String uri = s.getUri();
            if ("/fjordheim-host.json".equals(uri)) {
                JSONObject o = new JSONObject();
                try { o.put("app", "fjordheim"); o.put("name", hostName); o.put("port", PORT); } catch (Exception ignored) { }
                Response r = newFixedLengthResponse(Response.Status.OK, "application/json", o.toString());
                r.addHeader("Access-Control-Allow-Origin", "*");
                r.addHeader("Cache-Control", "no-store");
                return r;
            }
            String path = uri.equals("/") || uri.isEmpty() ? "index.html" : uri.substring(1);
            if (path.contains("..")) return newFixedLengthResponse(Response.Status.FORBIDDEN, "text/plain", "Nei");
            try {
                InputStream in = getContext().getAssets().open("public/" + path);
                Response r = newChunkedResponse(Response.Status.OK, mime(path), in);
                r.addHeader("Cache-Control", "no-cache");
                return r;
            } catch (IOException e) {
                return newFixedLengthResponse(Response.Status.NOT_FOUND, "text/plain", "Fant ikke " + path);
            }
        }
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }

    private class Ws extends NanoWSD.WebSocket {
        String id;
        Ws(NanoHTTPD.IHTTPSession h) { super(h); }

        @Override
        protected void onOpen() {
            id = String.valueOf(nextId.getAndIncrement());
            sockets.put(id, this);
            JSObject e = new JSObject(); e.put("id", id); notifyListeners("open", e);
        }

        @Override
        protected void onClose(NanoWSD.WebSocketFrame.CloseCode code, String reason, boolean remote) { dropped(this); }

        @Override
        protected void onMessage(NanoWSD.WebSocketFrame m) {
            if (id == null) return;
            JSObject e = new JSObject(); e.put("id", id); e.put("data", m.getTextPayload()); notifyListeners("message", e);
        }

        @Override
        protected void onPong(NanoWSD.WebSocketFrame pong) { }

        @Override
        protected void onException(IOException e) { dropped(this); }
    }

    private void registerNsd() {
        try {
            if (nsd == null) nsd = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
            if (nsdReg != null) return;
            NsdServiceInfo info = new NsdServiceInfo();
            info.setServiceName("Fjordheim");
            info.setServiceType(SERVICE_TYPE);
            info.setPort(PORT);
            nsdReg = new NsdManager.RegistrationListener() {
                public void onRegistrationFailed(NsdServiceInfo s, int err) { nsdReg = null; }
                public void onUnregistrationFailed(NsdServiceInfo s, int err) { }
                public void onServiceRegistered(NsdServiceInfo s) { }
                public void onServiceUnregistered(NsdServiceInfo s) { }
            };
            nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, nsdReg);
        } catch (Exception ignored) { nsdReg = null; }
    }

    private void unregisterNsd() {
        if (nsd != null && nsdReg != null) { try { nsd.unregisterService(nsdReg); } catch (Exception ignored) { } }
        nsdReg = null;
    }

    // =================================================================== gjest
    /** Søker etter verter: spør ruteren på wifien (vertens wifisone) og ser etter NSD-tjenesten. Sender «found»-hendelser. */
    @PluginMethod
    public void search(PluginCall call) {
        final int gen = ++searchGen;
        stopNsdDiscovery();
        final Set<String> tried = Collections.synchronizedSet(new HashSet<>());
        new Thread(() -> {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            for (Network net : cm.getAllNetworks()) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                if (caps == null || !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
                LinkProperties lp = cm.getLinkProperties(net);
                if (lp == null) continue;
                for (RouteInfo r : lp.getRoutes()) {
                    InetAddress gw = r.getGateway();
                    if (gw instanceof Inet4Address && !gw.isAnyLocalAddress() && tried.add(gw.getHostAddress())) probe(gen, net, gw.getHostAddress());
                }
            }
            try { // eldre måte, for sikkerhets skyld
                WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                @SuppressWarnings("deprecation") int g = wm.getDhcpInfo().gateway;
                if (g != 0) {
                    String ip = (g & 0xFF) + "." + ((g >> 8) & 0xFF) + "." + ((g >> 16) & 0xFF) + "." + ((g >> 24) & 0xFF);
                    if (tried.add(ip)) probe(gen, null, ip);
                }
            } catch (Exception ignored) { }
        }).start();
        try {
            if (nsd == null) nsd = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
            nsdDisc = new NsdManager.DiscoveryListener() {
                public void onStartDiscoveryFailed(String t, int e) { }
                public void onStopDiscoveryFailed(String t, int e) { }
                public void onDiscoveryStarted(String t) { }
                public void onDiscoveryStopped(String t) { }
                public void onServiceLost(NsdServiceInfo s) { }
                @SuppressWarnings("deprecation")
                public void onServiceFound(NsdServiceInfo s) {
                    try {
                        nsd.resolveService(s, new NsdManager.ResolveListener() {
                            public void onResolveFailed(NsdServiceInfo i, int e) { }
                            public void onServiceResolved(NsdServiceInfo i) {
                                InetAddress h = i.getHost();
                                if (h instanceof Inet4Address && tried.add(h.getHostAddress())) new Thread(() -> probe(gen, null, h.getHostAddress())).start();
                            }
                        });
                    } catch (Exception ignored) { }
                }
            };
            nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, nsdDisc);
        } catch (Exception ignored) { nsdDisc = null; }
        call.resolve();
    }

    @PluginMethod
    public void stopSearch(PluginCall call) { searchGen++; stopNsdDiscovery(); call.resolve(); }

    private void stopNsdDiscovery() {
        if (nsd != null && nsdDisc != null) { try { nsd.stopServiceDiscovery(nsdDisc); } catch (Exception ignored) { } }
        nsdDisc = null;
    }

    private void probe(int gen, Network net, String ip) {
        for (int attempt = 0; attempt < 2 && gen == searchGen; attempt++) {
            HttpURLConnection c = null;
            try {
                URL u = new URL("http://" + ip + ":" + PORT + "/fjordheim-host.json");
                c = (HttpURLConnection) (net != null ? net.openConnection(u) : u.openConnection());
                c.setConnectTimeout(2500);
                c.setReadTimeout(2500);
                InputStream in = c.getInputStream();
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[1024];
                int n;
                while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                JSONObject o = new JSONObject(new String(b.toByteArray(), StandardCharsets.UTF_8));
                if (!"fjordheim".equals(o.optString("app"))) return;
                if (gen != searchGen) return;
                if (net != null) { // send også nettleserens trafikk over wifien (selv om den mangler internett)
                    ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
                    try { cm.bindProcessToNetwork(net); } catch (Exception ignored) { }
                }
                JSObject e = new JSObject();
                e.put("ip", ip);
                e.put("port", o.optInt("port", PORT));
                e.put("name", o.optString("name", "Vert"));
                notifyListeners("found", e);
                return;
            } catch (Exception e) {
                try { Thread.sleep(800); } catch (InterruptedException ignored) { }
            } finally {
                if (c != null) c.disconnect();
            }
        }
    }

    @Override
    protected void handleOnDestroy() { stopAll(); stopNsdDiscovery(); closeHotspot(); }

    // =================================================================== lokal wifisone
    private String hotspotAlias() { return Build.VERSION.SDK_INT >= 33 ? "nearby" : "location"; }

    /** Starter appens egen wifisone (uten internett). Svarer med {ssid, password, security, ip}. */
    @PluginMethod
    public void startHotspot(PluginCall call) {
        if (getPermissionState(hotspotAlias()) != PermissionState.GRANTED) {
            requestPermissionForAlias(hotspotAlias(), call, "hotspotPermission");
            return;
        }
        doStartHotspot(call);
    }

    @PermissionCallback
    private void hotspotPermission(PluginCall call) {
        if (getPermissionState(hotspotAlias()) == PermissionState.GRANTED) doStartHotspot(call);
        else call.reject(Build.VERSION.SDK_INT >= 33
            ? "Appen fikk ikke lov til å finne enheter i nærheten, og det trengs for å lage wifisonen."
            : "Appen fikk ikke tilgang til posisjon, og Android krever det for å lage wifisonen.", "PERMISSION_DENIED");
    }

    @SuppressWarnings("deprecation")
    private boolean locationOn() {
        if (Build.VERSION.SDK_INT >= 33) return true; // trengs ikke med «Enheter i nærheten»
        try {
            LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 28) return lm.isLocationEnabled();
            return Settings.Secure.getInt(getContext().getContentResolver(), Settings.Secure.LOCATION_MODE) != Settings.Secure.LOCATION_MODE_OFF;
        } catch (Exception e) { return true; }
    }

    private void doStartHotspot(PluginCall call) {
        if (hotspot != null && hotspotInfo != null) { call.resolve(hotspotInfo); return; }
        if (hotspotStarting) { call.reject("Wifisonen starter allerede.", "BUSY"); return; }
        if (!locationOn()) { call.reject("Slå på posisjon (stedstjenester) for å lage wifisonen. Android krever det på denne mobilen.", "LOCATION_OFF"); return; }
        final Set<String> before = ipv4Ifaces();
        final WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        final boolean[] done = { false };
        hotspotStarting = true;
        try {
            wm.startLocalOnlyHotspot(new WifiManager.LocalOnlyHotspotCallback() {
                @Override
                public void onStarted(WifiManager.LocalOnlyHotspotReservation r) {
                    hotspotStarting = false;
                    hotspot = r;
                    final JSObject info = describe(r);
                    new Thread(() -> { // finn adressen på det nye nettverkskortet (tar et øyeblikk)
                        String ip = null;
                        for (int i = 0; i < 30 && ip == null && hotspot == r; i++) {
                            ip = newHotspotAddress(before);
                            if (ip == null) { try { Thread.sleep(200); } catch (InterruptedException ignored) { } }
                        }
                        if (ip != null) info.put("ip", ip);
                        hotspotInfo = info;
                        if (!done[0]) { done[0] = true; call.resolve(info); }
                    }).start();
                }

                @Override
                public void onStopped() {
                    hotspotStarting = false;
                    hotspot = null; hotspotInfo = null; hotspotIface = null;
                    notifyListeners("hotspotStopped", new JSObject());
                }

                @Override
                public void onFailed(int reason) {
                    hotspotStarting = false;
                    hotspot = null; hotspotInfo = null; hotspotIface = null;
                    if (done[0]) { notifyListeners("hotspotStopped", new JSObject()); return; }
                    done[0] = true;
                    if (reason == ERROR_INCOMPATIBLE_MODE) call.reject("Mobilen kan ikke lage spillets wifisone nå. Er vanlig wifisone allerede på, kan dere bruke den i stedet.", "INCOMPATIBLE_MODE");
                    else if (reason == ERROR_TETHERING_DISALLOWED) call.reject("Wifisone er sperret på denne mobilen (f.eks. av jobbprofil eller operatør).", "DISALLOWED");
                    else if (reason == ERROR_NO_CHANNEL) call.reject("Fant ingen ledig wifi-kanal. Prøv igjen om litt.", "NO_CHANNEL");
                    else call.reject("Klarte ikke å starte wifisonen. Prøv igjen, eller slå på vanlig wifisone i innstillingene.", "FAILED");
                }
            }, new Handler(Looper.getMainLooper()));
        } catch (SecurityException e) {
            hotspotStarting = false;
            call.reject(locationOn() ? "Appen mangler tillatelse til å lage wifisonen." : "Slå på posisjon (stedstjenester) for å lage wifisonen.", locationOn() ? "PERMISSION_DENIED" : "LOCATION_OFF");
        } catch (Exception e) {
            hotspotStarting = false;
            call.reject("Klarte ikke å starte wifisonen: " + e.getMessage(), "FAILED");
        }
    }

    @SuppressWarnings("deprecation")
    private static JSObject describe(WifiManager.LocalOnlyHotspotReservation r) {
        String ssid = null, pass = null, sec = "WPA";
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                SoftApConfiguration c = r.getSoftApConfiguration();
                ssid = c.getSsid();
                pass = c.getPassphrase();
                int t = c.getSecurityType();
                if (t == SoftApConfiguration.SECURITY_TYPE_OPEN) sec = "nopass";
                else if (t == SoftApConfiguration.SECURITY_TYPE_WPA3_SAE) sec = "SAE";
            } else {
                WifiConfiguration c = r.getWifiConfiguration();
                if (c != null) { ssid = c.SSID; pass = c.preSharedKey; }
                if (pass == null || pass.isEmpty()) sec = "nopass";
            }
        } catch (Exception ignored) { }
        JSObject o = new JSObject();
        o.put("ssid", unquote(ssid));
        o.put("password", unquote(pass));
        o.put("security", sec);
        return o;
    }

    private static String unquote(String s) {
        if (s == null) return "";
        return s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"") ? s.substring(1, s.length() - 1) : s;
    }

    private static Set<String> ipv4Ifaces() {
        Set<String> out = new HashSet<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) if (a instanceof Inet4Address) out.add(ni.getName());
            }
        } catch (Exception ignored) { }
        return out;
    }

    /** Adressen på nettverkskortet som kom til da wifisonen startet. */
    private static String newHotspotAddress(Set<String> before) {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback() || before.contains(ni.getName())) continue;
                String n = ni.getName();
                if (n.startsWith("rmnet") || n.startsWith("dummy") || n.startsWith("tun") || n.startsWith("p2p")) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address) { hotspotIface = n; return a.getHostAddress(); }
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    @PluginMethod
    public void stopHotspot(PluginCall call) { closeHotspot(); call.resolve(); }

    @PluginMethod
    public void hotspotInfo(PluginCall call) {
        JSObject r = new JSObject();
        r.put("running", hotspot != null && hotspotInfo != null);
        if (hotspotInfo != null) { r.put("ssid", hotspotInfo.getString("ssid")); r.put("password", hotspotInfo.getString("password")); r.put("security", hotspotInfo.getString("security")); }
        call.resolve(r);
    }

    private void closeHotspot() {
        WifiManager.LocalOnlyHotspotReservation r = hotspot;
        hotspot = null; hotspotInfo = null; hotspotIface = null;
        if (r != null) { try { r.close(); } catch (Exception ignored) { } }
    }

    /** Snarvei til innstillinger: «hotspot» (wifisone), «location» (posisjon) eller «app» (appens tillatelser). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        String what = call.getString("what", "hotspot");
        Intent i;
        if ("location".equals(what)) i = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        else if ("app".equals(what)) i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        else { i = new Intent(); i.setClassName("com.android.settings", "com.android.settings.TetherSettings"); }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getActivity().startActivity(i); }
        catch (ActivityNotFoundException | SecurityException e) {
            try { getActivity().startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) { }
        }
        call.resolve();
    }

    // =================================================================== mDNS
    /** Minimal mDNS-svarer: svarer på A-spørsmål om ett navn (f.eks. fjordheim.local) med adressen på riktig nett. */
    static class MdnsResponder extends Thread {
        private static final String GROUP = "224.0.0.251";
        private final String name;
        private volatile boolean running = true;
        private java.net.MulticastSocket sock;
        private final Set<String> joined = new HashSet<>();

        MdnsResponder(String name) { this.name = name.toLowerCase(); setDaemon(true); }

        void shutdown() { running = false; if (sock != null) sock.close(); }

        private void joinAll() {
            try {
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback() || !ni.supportsMulticast() || joined.contains(ni.getName())) continue;
                    boolean v4 = false;
                    for (InetAddress a : Collections.list(ni.getInetAddresses())) if (a instanceof Inet4Address) v4 = true;
                    if (!v4) continue;
                    try { sock.joinGroup(new java.net.InetSocketAddress(InetAddress.getByName(GROUP), 5353), ni); joined.add(ni.getName()); } catch (Exception ignored) { }
                }
            } catch (Exception ignored) { }
        }

        @Override
        public void run() {
            try {
                sock = new java.net.MulticastSocket(null);
                sock.setReuseAddress(true);
                sock.bind(new java.net.InetSocketAddress(5353));
                sock.setSoTimeout(5000);
            } catch (Exception e) { return; }
            byte[] buf = new byte[9000];
            long lastJoin = 0;
            while (running) {
                if (System.currentTimeMillis() - lastJoin > 5000) { joinAll(); lastJoin = System.currentTimeMillis(); } // wifisonen kan slås på senere
                try {
                    java.net.DatagramPacket p = new java.net.DatagramPacket(buf, buf.length);
                    sock.receive(p);
                    handle(p);
                } catch (java.net.SocketTimeoutException ignored) {
                } catch (Exception e) { if (!running) return; }
            }
        }

        private void handle(java.net.DatagramPacket p) throws IOException {
            byte[] d = p.getData();
            int len = p.getLength();
            if (len < 12) return;
            int flags = ((d[2] & 0xFF) << 8) | (d[3] & 0xFF);
            if ((flags & 0x8000) != 0) return; // svar, ikke spørsmål
            int qd = ((d[4] & 0xFF) << 8) | (d[5] & 0xFF);
            int pos = 12;
            for (int q = 0; q < qd && pos < len; q++) {
                StringBuilder sb = new StringBuilder();
                int[] ref = { pos };
                readName(d, len, ref, sb, 0);
                pos = ref[0];
                if (pos + 4 > len) return;
                int type = ((d[pos] & 0xFF) << 8) | (d[pos + 1] & 0xFF);
                int qclass = ((d[pos + 2] & 0xFF) << 8) | (d[pos + 3] & 0xFF);
                pos += 4;
                if (!sb.toString().equalsIgnoreCase(name) || (type != 1 && type != 255)) continue;
                Inet4Address mine = addressFor(p.getAddress());
                if (mine == null) return;
                boolean unicast = (qclass & 0x8000) != 0 || p.getPort() != 5353;
                byte[] resp = answer(p.getPort() != 5353 ? (((d[0] & 0xFF) << 8) | (d[1] & 0xFF)) : 0, mine);
                if (unicast) sock.send(new java.net.DatagramPacket(resp, resp.length, p.getAddress(), p.getPort()));
                if (p.getPort() == 5353) sock.send(new java.net.DatagramPacket(resp, resp.length, InetAddress.getByName(GROUP), 5353));
                return;
            }
        }

        private static void readName(byte[] d, int len, int[] ref, StringBuilder sb, int depth) {
            int pos = ref[0];
            boolean jumped = false;
            while (pos < len && depth < 10) {
                int l = d[pos] & 0xFF;
                if (l == 0) { pos++; break; }
                if ((l & 0xC0) == 0xC0) {
                    if (pos + 1 >= len) break;
                    int ptr = ((l & 0x3F) << 8) | (d[pos + 1] & 0xFF);
                    if (!jumped) ref[0] = pos + 2;
                    jumped = true;
                    pos = ptr;
                    depth++;
                    continue;
                }
                if (sb.length() > 0) sb.append('.');
                sb.append(new String(d, pos + 1, Math.min(l, len - pos - 1), StandardCharsets.UTF_8));
                pos += l + 1;
            }
            if (!jumped) ref[0] = pos;
        }

        private byte[] answer(int id, Inet4Address ip) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            o.write(id >> 8); o.write(id & 0xFF);
            o.write(0x84); o.write(0x00); // svar, autoritativt
            o.write(0); o.write(0); o.write(0); o.write(1); o.write(0); o.write(0); o.write(0); o.write(0);
            for (String label : name.split("\\.")) { byte[] b = label.getBytes(StandardCharsets.UTF_8); o.write(b.length); o.write(b, 0, b.length); }
            o.write(0);
            o.write(0); o.write(1); // A
            o.write(0x80); o.write(1); // IN + cache-flush
            o.write(0); o.write(0); o.write(0); o.write(120); // TTL 120 s
            o.write(0); o.write(4);
            byte[] a = ip.getAddress();
            o.write(a, 0, 4);
            return o.toByteArray();
        }

        /** Velg vår adresse på samme nett som den som spør. */
        private static Inet4Address addressFor(InetAddress from) {
            Inet4Address fallback = null;
            try {
                byte[] f = from.getAddress();
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                        if (!(ia.getAddress() instanceof Inet4Address)) continue;
                        Inet4Address a = (Inet4Address) ia.getAddress();
                        if (fallback == null && !ni.getName().startsWith("rmnet")) fallback = a;
                        if (f.length != 4) continue;
                        int bits = ia.getNetworkPrefixLength();
                        byte[] m = a.getAddress();
                        boolean same = true;
                        for (int i = 0; i < 4 && same; i++) {
                            int keep = Math.max(0, Math.min(8, bits - 8 * i));
                            int mask = keep == 0 ? 0 : (0xFF << (8 - keep)) & 0xFF;
                            same = (m[i] & mask) == (f[i] & mask);
                        }
                        if (same) return a;
                    }
                }
            } catch (Exception ignored) { }
            return fallback;
        }
    }
}
