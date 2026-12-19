package no.oscarjacobsen.fjordheim;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalServerPlugin.class); // spilltjener på wifisonen (lokalt spill uten internett)
        registerPlugin(AppUpdatePlugin.class); // oppdatering av appen fra GitHub
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
