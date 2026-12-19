package no.oscarjacobsen.fjordheim;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Oppdatering av selve appen: appen deles som APK på GitHub (ikke via Play-butikken),
 * så den laster ned nyeste APK selv og åpner Androids installasjonsvindu.
 * Samme signeringsnøkkel hver gang, så den nye versjonen installeres over den gamle og spill og innstillinger beholdes.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {
    private volatile boolean downloading = false;

    /** Installert versjon: {versionCode, versionName}. versionCode = nummeret på byggejobben (som i android-N). */
    @PluginMethod
    @SuppressWarnings("deprecation")
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        try {
            PackageInfo p = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            r.put("versionCode", Build.VERSION.SDK_INT >= 28 ? (int) p.getLongVersionCode() : p.versionCode);
            r.put("versionName", p.versionName);
        } catch (Exception e) { r.put("versionCode", 0); r.put("versionName", "?"); }
        call.resolve(r);
    }

    /** Laster ned APK-en fra url og åpner installasjonen. Sender «progress»-hendelser ({percent}). */
    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("Ugyldig adresse.", "BAD_URL"); return; }
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            // Android må få lov én gang til at Fjordheim installerer oppdateringer
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(i);
            } catch (Exception ignored) { }
            call.reject("Tillat «Installer ukjente apper» for Fjordheim, gå tilbake og trykk «Oppdater» igjen.", "NEEDS_PERMISSION");
            return;
        }
        if (downloading) { call.reject("Oppdateringen lastes allerede ned.", "BUSY"); return; }
        downloading = true;
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), "update");
            File apk = new File(dir, "fjordheim.apk");
            HttpURLConnection c = null;
            try {
                dir.mkdirs();
                c = open(url);
                long total = c.getContentLengthLong();
                long got = 0;
                int last = -1;
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        got += n;
                        int pct = total > 0 ? (int) (got * 100 / total) : -1;
                        if (pct != last) { last = pct; JSObject e = new JSObject(); e.put("percent", pct); notifyListeners("progress", e); }
                    }
                }
                if (total > 0 && got != total) throw new Exception("Nedlastingen ble avbrutt.");
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(i);
                call.resolve();
            } catch (ActivityNotFoundException e) {
                call.reject("Fant ikke Androids installasjonsprogram.", "NO_INSTALLER");
            } catch (Exception e) {
                call.reject("Klarte ikke å laste ned oppdateringen. Sjekk internett og prøv igjen.", "DOWNLOAD_FAILED");
            } finally {
                if (c != null) c.disconnect();
                downloading = false;
            }
        }).start();
    }

    /** GitHub sender videre til en annen vert; følg omdirigeringene selv. */
    private static HttpURLConnection open(String url) throws Exception {
        for (int hops = 0; hops < 6; hops++) {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc == null || !loc.startsWith("https://")) throw new Exception("Omdirigering uten https");
                url = loc;
                continue;
            }
            if (code != 200) { c.disconnect(); throw new Exception("HTTP " + code); }
            return c;
        }
        throw new Exception("For mange omdirigeringer");
    }
}
