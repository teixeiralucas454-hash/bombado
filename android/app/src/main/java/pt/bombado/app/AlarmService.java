package pt.bombado.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

/**
 * Despertador a tocar. Só a app o desliga (flexões contadas ou a frase escrita).
 * Ao escolher flexões ou frase a app pede silêncio por um tempo contado (3 min no máximo): se ele não cumprir, o pedido expira e volta a tocar alto.
 */
public class AlarmService extends Service {
    private static final String CHANNEL = "alarm";
    private static final long[] BUZZ = { 0, 700, 500 };

    static volatile boolean ringing;
    private static volatile long quietUntil;

    private final Handler loop = new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private PowerManager.WakeLock wake;
    private int userVolume = -1;
    private Boolean loud;
    private long lastLaunch;
    private long lastRevive;
    private long startedAt;
    private float volume = -1;
    private boolean volumeFailed;

    static void quiet(long ms) {
        quietUntil = Now.ms() + Math.min(ms, 180_000);
        AlarmService s = live;
        if (s != null) s.loop.post(() -> { // já, sem esperar pelo segundo seguinte
            try {
                if (ringing) s.step(Now.ms());
            } catch (RuntimeException e) {
                Log.w("Bombado", "silêncio: " + e);
            }
        });
    }

    private static volatile AlarmService live;

    /** Para o diagnóstico. Antes do primeiro desbloqueio depois de reiniciar, o Android não deixa abrir esse ficheiro. */
    private static void log(Context c, String line) {
        try {
            BlockerPrefs.log(c, line);
        } catch (RuntimeException e) {
            Log.w("Bombado", line);
        }
    }

    /**
     * Cala o alarme já, em qualquer thread, e só depois arruma o serviço. Cada passo vale por si:
     * um que falhe não deixa o alarme a tocar.
     */
    static void stop(Context c) {
        Alarms.prefs(c).edit().remove(Alarms.RINGING_SINCE).remove(Alarms.TEST).remove(Alarms.NAP).commit();
        AlarmService s = live;
        if (s != null) s.silence();
        try {
            Alarms.revive(c, 0);
        } catch (RuntimeException e) {
            Log.w("Bombado", "toque de reserva: " + e); // quando chegar, vê que já não é para tocar
        }
        try {
            c.stopService(new Intent(c, AlarmService.class));
        } catch (RuntimeException e) {
            Log.w("Bombado", "parar serviço: " + e);
        }
        log(c, "alarme: parado" + (ringing ? " (ainda a tocar!)" : ""));
    }

    /** Desligado por ele (flexões ou frase): daqui a 5 min pergunta se continua acordado, se estiver escolhido. */
    static void done(Context c) {
        boolean test = Alarms.prefs(c).getBoolean(Alarms.TEST, false), was = Alarms.shouldRing(c);
        stop(c);
        if (was && !test && Alarms.prefs(c).getBoolean(Alarms.CHECK, false)) Alarms.comeBack(c, Now.ms() + Alarms.CHECK_MS, Alarms.ACTION_CHECK);
    }

    /** Adia 5 min. Devolve false se já não há mais. */
    static boolean snooze(Context c) {
        android.content.SharedPreferences sp = Alarms.prefs(c);
        int n = sp.getInt(Alarms.SNOOZED, 0);
        if (!Alarms.shouldRing(c) || n >= sp.getInt(Alarms.SNOOZES, 0)) return false;
        Alarms.comeBack(c, Now.ms() + Alarms.SNOOZE_MS, Alarms.ACTION_SNOOZE); // primeiro garante que volta
        stop(c);
        sp.edit().putInt(Alarms.SNOOZED, n + 1).commit();
        return true;
    }

    private synchronized void silence() {
        ringing = false;
        loop.removeCallbacksAndMessages(null);
        try {
            if (player != null) player.release();
        } catch (RuntimeException e) {
            Log.w("Bombado", "som: " + e);
        }
        player = null;
        try {
            Vibrator v = getSystemService(Vibrator.class);
            if (v != null) v.cancel();
        } catch (RuntimeException e) {
            Log.w("Bombado", "vibração: " + e);
        }
        try {
            if (audio != null && userVolume >= 0) audio.setStreamVolume(AudioManager.STREAM_ALARM, userVolume, 0);
        } catch (RuntimeException e) {
            Log.w("Bombado", "volume: " + e);
        }
        if (userVolume >= 0) Alarms.prefs(this).edit().remove(Alarms.USER_VOLUME).commit();
        userVolume = -1;
        if (audio != null && focus != null) audio.abandonAudioFocusRequest(focus);
        focus = null;
        if (wake != null && wake.isHeld()) wake.release();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        goForeground();
        if (!Alarms.shouldRing(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!ringing) begin();
        return START_STICKY;
    }

    private void goForeground() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Despertador", NotificationManager.IMPORTANCE_HIGH);
        ch.setSound(null, null); // o som é do serviço
        ch.enableVibration(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(ch);
        PendingIntent open = PendingIntent.getActivity(this, 8, screen(), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        int reps = Alarms.prefs(this).getInt(Alarms.REPS_NOW, 3);
        boolean nap = Alarms.prefs(this).getBoolean(Alarms.NAP, false);
        Notification n = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(nap ? "Acabou a soneca" : "Acorda, Bombado")
            .setContentText(nap ? "Toca aqui para desligar." : reps + (reps == 1 ? " flexão" : " flexões") + " para desligar. Toca aqui.")
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            .setFullScreenIntent(open, true)
            .build();
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(41, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED);
            else startForeground(41, n);
        } catch (RuntimeException e) {
            // Sem o tipo reservado a despertadores, tenta como reprodução de som.
            Log.w("Bombado", "alarme: " + e);
            try {
                if (Build.VERSION.SDK_INT >= 29) startForeground(41, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } catch (RuntimeException e2) {
                Log.e("Bombado", "alarme em primeiro plano", e2); // o toque de reserva volta a tentar daqui a 1 min
            }
        }
    }

    private Intent screen() {
        return new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            .putExtra("alarm", true);
    }

    private synchronized void begin() {
        ringing = true;
        live = this;
        startedAt = Now.ms();
        android.content.SharedPreferences sp = Alarms.prefs(this);
        int m = sp.getInt(Alarms.WHY_MIN, -1);
        String why = sp.getString(Alarms.WHY, "?");
        log(this, "alarme: a tocar (" + why + ("teste".equals(why) || "soneca".equals(why) || m < 0 ? "" : String.format(java.util.Locale.ROOT, " das %02d:%02d", m / 60, m % 60)) + ")");
        quietUntil = 0;
        loud = null;
        audio = getSystemService(AudioManager.class);
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bombado:alarme");
        wake.acquire(Alarms.MAX_RING_MS + 60_000);
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attrs).build();
        audio.requestAudioFocus(focus);
        try {
            // Se o Android matou o serviço a meio, o volume de agora é o do alarme e não o dele.
            userVolume = Alarms.prefs(this).getInt(Alarms.USER_VOLUME, audio.getStreamVolume(AudioManager.STREAM_ALARM));
            Alarms.prefs(this).edit().putInt(Alarms.USER_VOLUME, userVolume).commit();
            player = MediaPlayer.create(this, sound(), attrs, audio.generateAudioSessionId());
            player.setLooping(true);
            player.start();
        } catch (RuntimeException e) {
            Log.e("Bombado", "som do alarme", e); // a vibração e o ecrã continuam
        }
        launch();
        loop.post(tick);
    }

    private int sound() {
        String s = Alarms.prefs(this).getString(Alarms.SOUND, "sirene");
        return "sino".equals(s) ? R.raw.alarm_bell : "digital".equals(s) ? R.raw.alarm_digital : R.raw.alarm;
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (!Alarms.shouldRing(AlarmService.this)) {
                stop(AlarmService.this); // 45 min sem resposta: não está ninguém em casa
                return;
            }
            try {
                step(Now.ms());
            } catch (RuntimeException e) {
                Log.e("Bombado", "alarme", e);
            }
            loop.postDelayed(this, 1000);
        }
    };

    private synchronized void step(long now) {
        if (!ringing) return;
        int mode = audio.getMode();
        boolean call = mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION || mode == AudioManager.MODE_RINGTONE;
        boolean want = now >= quietUntil && !call;
        if (want) {
            int min = Math.round(audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) * 0.85f);
            // No modo "Não incomodar" o Android pode recusar: o resto do alarme continua na mesma.
            try {
                if (!volumeFailed && audio.getStreamVolume(AudioManager.STREAM_ALARM) < min) audio.setStreamVolume(AudioManager.STREAM_ALARM, min, 0);
            } catch (RuntimeException e) {
                volumeFailed = true;
                Log.w("Bombado", "volume: " + e);
            }
        }
        // Com o som a subir aos poucos, chega ao máximo em 30 s.
        float ramp = Alarms.prefs(this).getBoolean(Alarms.RAMP, false) ? Math.min(1f, 0.08f + (now - startedAt) / 30_000f) : 1f;
        float vol = want ? ramp : 0f; // silêncio a sério: baixo ainda parecia que não tinha parado
        if (vol != volume && player != null) {
            volume = vol;
            player.setVolume(vol, vol);
        }
        if (loud == null || loud != want) {
            loud = want;
            Vibrator v = getSystemService(Vibrator.class);
            if (v != null) {
                if (want) v.vibrate(VibrationEffect.createWaveform(BUZZ, 0), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
                else v.cancel();
            }
        }
        if (want && !MainActivity.inFront && now - lastLaunch > 20_000) launch();
        if (now - lastRevive > 30_000) {
            lastRevive = now;
            Alarms.revive(this, 60_000);
        }
    }

    /** Traz a app para a frente. O serviço de acessibilidade pode abrir ecrãs em segundo plano; sem ele fica a notificação. */
    private void launch() {
        lastLaunch = Now.ms();
        try {
            Context c = BlockerService.context();
            (c != null ? c : this).startActivity(screen());
        } catch (RuntimeException e) {
            Log.w("Bombado", "abrir alarme: " + e);
        }
    }

    @Override
    public void onDestroy() {
        silence();
        if (live == this) live = null;
        super.onDestroy();
    }
}
