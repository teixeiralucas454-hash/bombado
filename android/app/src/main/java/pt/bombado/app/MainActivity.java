package pt.bombado.app;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BlockerPlugin.class);
        registerPlugin(VoicePlugin.class);
        registerPlugin(AlarmPlugin.class);
        registerPlugin(MusicPlugin.class);
        if (Alarms.shouldRing(this)) overLock(true); // antes de criar, para acender logo o ecrã
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    /** Com o despertador a tocar, a app abre por cima do ecrã bloqueado e acende o ecrã. */
    @SuppressWarnings("deprecation")
    void overLock(boolean on) {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(on);
            setTurnScreenOn(on);
        } else {
            int f = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON;
            if (on) getWindow().addFlags(f);
            else getWindow().clearFlags(f);
        }
        ringing = on;
        keepScreen();
    }

    private boolean ringing;
    /** Está a aquecer ou a treinar: sem isto o ecrã apagava-se a meio, porque ninguém lhe toca. */
    private static volatile boolean training;

    static void training(android.app.Activity a, boolean on) {
        training = on;
        if (a instanceof MainActivity) a.runOnUiThread(((MainActivity) a)::keepScreen);
    }

    private void keepScreen() {
        if (ringing || training) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        if (Alarms.shouldRing(this)) overLock(true);
        super.onNewIntent(intent);
    }

    /** A Bombado está à frente: o ecrã de bloqueio nunca pode ficar por cima dela a apanhar os toques. */
    static volatile boolean inFront;

    @Override
    public void onResume() {
        super.onResume();
        inFront = true;
        if (!Alarms.shouldRing(this)) overLock(false); // sem alarme, a app não aparece por cima do ecrã bloqueado
        BlockerService.hideOverlay();
    }

    @Override
    public void onPause() {
        inFront = false;
        super.onPause();
    }
}
