package no.oscarjacobsen.fjordheim;

import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalServerPlugin.class); // spilltjener på wifisonen (lokalt spill uten internett)
        registerPlugin(AppUpdatePlugin.class); // oppdatering av appen fra GitHub
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        keepGameClearOfSystemBars();
    }

    /**
     * Spillet skal aldri ligge under statuslinjen (klokke, batteri), frontkameraet
     * eller navigasjonslinjen. Innholdet får like mye luft som disse tar, og
     * stripene får spillets bakgrunnsfarge (fra temaet).
     * Capacitors egen innfelling er slått av i capacitor.config.json (SystemBars.insetsHandling = disable),
     * så det skjer bare her, likt på alle WebView-versjoner.
     */
    private void keepGameClearOfSystemBars() {
        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
            int types = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            Insets bars = insets.getInsets(types);
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            // Ikke CONSUMED: da regner ikke WebView ut innfellingen på nytt (https://issues.chromium.org/issues/461332423).
            // Sett dem til 0, så env(safe-area-inset-*) i CSS blir 0 og ingenting legges til to ganger.
            return new WindowInsetsCompat.Builder(insets).setInsets(types, Insets.NONE).build();
        });
        ViewCompat.requestApplyInsets(content);
    }
}
