package pt.bombado.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BlockerPlugin.class);
        registerPlugin(VoicePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** A Bombado está à frente: o ecrã de bloqueio nunca pode ficar por cima dela a apanhar os toques. */
    static volatile boolean inFront;

    @Override
    public void onResume() {
        super.onResume();
        inFront = true;
        BlockerService.hideOverlay();
    }

    @Override
    public void onPause() {
        inFront = false;
        super.onPause();
    }
}
