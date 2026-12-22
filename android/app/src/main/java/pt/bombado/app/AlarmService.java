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
 * Durante as flexões a app pede silêncio por uns segundos de cada vez: se ele parar, o pedido expira e volta a tocar alto.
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

    static void quiet(long ms) {
        quietUntil = System.currentTimeMillis() + Math.min(ms, 20_000);
    }

    static void stop(Context c) {
        Alarms.prefs(c).edit().remove(Alarms.RINGING_SINCE).remove(Alarms.TEST).commit();
        Alarms.revive(c, 0);
        c.stopService(new Intent(c, AlarmService.class));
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
        int reps = Alarms.prefs(this).getInt(Alarms.REPS, 3);
        Notification n = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Acorda, Bombado")
            .setContentText(reps + (reps == 1 ? " flexão" : " flexões") + " para desligar. Toca aqui.")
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

    private void begin() {
        ringing = true;
        quietUntil = 0;
        loud = null;
        audio = getSystemService(AudioManager.class);
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bombado:alarme");
        wake.acquire(Alarms.MAX_RING_MS + 60_000);
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attrs).build();
        audio.requestAudioFocus(focus);
        try {
            userVolume = audio.getStreamVolume(AudioManager.STREAM_ALARM);
            player = MediaPlayer.create(this, R.raw.alarm, attrs, audio.generateAudioSessionId());
            player.setLooping(true);
            player.start();
        } catch (RuntimeException e) {
            Log.e("Bombado", "som do alarme", e); // a vibração e o ecrã continuam
        }
        launch();
        loop.post(tick);
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (!Alarms.shouldRing(AlarmService.this)) {
                stop(AlarmService.this); // 45 min sem resposta: não está ninguém em casa
                return;
            }
            try {
                step(System.currentTimeMillis());
            } catch (RuntimeException e) {
                Log.e("Bombado", "alarme", e);
            }
            loop.postDelayed(this, 1000);
        }
    };

    private void step(long now) {
        int mode = audio.getMode();
        boolean call = mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_IN_COMMUNICATION || mode == AudioManager.MODE_RINGTONE;
        boolean want = now >= quietUntil && !call;
        if (want) {
            int min = Math.round(audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) * 0.85f);
            if (audio.getStreamVolume(AudioManager.STREAM_ALARM) < min) audio.setStreamVolume(AudioManager.STREAM_ALARM, min, 0);
        }
        if (loud == null || loud != want) {
            loud = want;
            if (player != null) player.setVolume(want ? 1f : 0.06f, want ? 1f : 0.06f);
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
        lastLaunch = System.currentTimeMillis();
        try {
            Context c = BlockerService.context();
            (c != null ? c : this).startActivity(screen());
        } catch (RuntimeException e) {
            Log.w("Bombado", "abrir alarme: " + e);
        }
    }

    @Override
    public void onDestroy() {
        ringing = false;
        loop.removeCallbacksAndMessages(null);
        try {
            if (player != null) player.release();
            Vibrator v = getSystemService(Vibrator.class);
            if (v != null) v.cancel();
            if (audio != null) {
                if (userVolume >= 0) audio.setStreamVolume(AudioManager.STREAM_ALARM, userVolume, 0);
                if (focus != null) audio.abandonAudioFocusRequest(focus);
            }
        } catch (RuntimeException e) {
            Log.w("Bombado", "fechar alarme: " + e);
        }
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }
}
