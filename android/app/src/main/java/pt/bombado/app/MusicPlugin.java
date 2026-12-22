package pt.bombado.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/** Comanda o Spotify com as teclas de multimédia, como uns auscultadores: sem login nem API. */
@CapacitorPlugin(name = "Music")
public class MusicPlugin extends Plugin {
    private static final String SPOTIFY = "com.spotify.music";
    private final Handler main = new Handler(Looper.getMainLooper());

    private AudioManager audio() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    private Intent launcher() {
        return getContext().getPackageManager().getLaunchIntentForPackage(SPOTIFY);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("installed", launcher() != null);
        call.resolve(r);
    }

    /** Tecla só para o Spotify; se ele não a aceitar, vai para a última app que tocou música. */
    private void press(int code) {
        long t = SystemClock.uptimeMillis();
        KeyEvent down = new KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0), up = new KeyEvent(t, t, KeyEvent.ACTION_UP, code, 0);
        try {
            Intent q = new Intent(Intent.ACTION_MEDIA_BUTTON).setPackage(SPOTIFY);
            List<ResolveInfo> rs = getContext().getPackageManager().queryBroadcastReceivers(q, 0);
            if (!rs.isEmpty()) {
                ComponentName c = new ComponentName(SPOTIFY, rs.get(0).activityInfo.name);
                for (KeyEvent e : new KeyEvent[] { down, up })
                    getContext().sendOrderedBroadcast(new Intent(Intent.ACTION_MEDIA_BUTTON).setComponent(c).putExtra(Intent.EXTRA_KEY_EVENT, e), null);
                return;
            }
        } catch (RuntimeException e) {
            BlockerPrefs.log(getContext(), "spotify: " + e.getClass().getSimpleName());
        }
        audio().dispatchMediaKeyEvent(down);
        audio().dispatchMediaKeyEvent(up);
    }

    private void log(String s) {
        BlockerPrefs.log(getContext(), "spotify: " + s);
    }

    /** Quantas coisas estão a dar som, sem contar vozes. isMusicActive não serve: os sons da própria app contam. */
    private int players() {
        int n = 0;
        for (AudioPlaybackConfiguration c : audio().getActivePlaybackConfigurations()) {
            AudioAttributes a = c.getAudioAttributes();
            if (a.getUsage() == AudioAttributes.USAGE_MEDIA && a.getContentType() != AudioAttributes.CONTENT_TYPE_SPEECH) n++;
        }
        return n;
    }

    /** own = a app tem o seu próprio som ligado (conta como um). */
    @PluginMethod
    public void start(PluginCall call) {
        int own = Boolean.TRUE.equals(call.getBoolean("own", false)) ? 1 : 0;
        call.resolve();
        if (launcher() == null) return;
        int before = players();
        if (before > own) {
            log("já havia música");
            return;
        }
        press(KeyEvent.KEYCODE_MEDIA_PLAY);
        main.postDelayed(() -> {
            if (players() > before) log("a tocar");
            else openAndReturn(before);
        }, 2500);
    }

    /** Spotify fechado: abre-o, dá play e volta logo à Bombado (o treino volta a ligar a câmara). */
    private void openAndReturn(int before) {
        // Se entretanto se saiu da Bombado, não se mete à frente de outra app.
        if (!MainActivity.inFront || Alarms.shouldRing(getContext())) return;
        try {
            getActivity().startActivity(launcher().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            log("não abriu: " + e.getClass().getSimpleName());
            return;
        }
        main.postDelayed(() -> press(KeyEvent.KEYCODE_MEDIA_PLAY), 2500);
        main.postDelayed(() -> {
            log(players() > before ? "aberto e a tocar" : "aberto, mas sem som");
            Intent back = new Intent(getContext(), MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try {
                getContext().startActivity(back);
            } catch (RuntimeException e) {
                log("não voltou: " + e.getClass().getSimpleName());
            }
        }, 4000);
    }

    @PluginMethod
    public void key(PluginCall call) {
        press("next".equals(call.getString("key")) ? KeyEvent.KEYCODE_MEDIA_NEXT : KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE);
        call.resolve();
    }
}
