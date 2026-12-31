package pt.bombado.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Ponte entre a app web e o despertador. */
@CapacitorPlugin(name = "Alarm")
public class AlarmPlugin extends Plugin {

    /**
     * Segundo caminho para calar o alarme, fora da fila dos plugins: essa fila é uma só para a app toda,
     * e uma chamada presa nela deixava o alarme a tocar depois das flexões ou da frase.
     */
    public static final class Direct {
        private final Context c;

        Direct(Context c) {
            this.c = c.getApplicationContext();
        }

        @android.webkit.JavascriptInterface
        public void stop() {
            AlarmService.done(c);
        }

        @android.webkit.JavascriptInterface
        public void quiet(int ms) {
            AlarmService.quiet(ms);
        }

        @android.webkit.JavascriptInterface
        public boolean ringing() {
            return AlarmService.ringing || Alarms.shouldRing(c);
        }
    }

    @Override
    public void load() {
        getBridge().getWebView().addJavascriptInterface(new Direct(getContext()), "BombadoAlarm");
        try {
            Alarms.schedule(getContext());
        } catch (SecurityException e) {
            // Sem permissão de alarmes à hora certa: a app abre na mesma e avisa.
            android.util.Log.w("Bombado", "marcar alarme: " + e);
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        SharedPreferences sp = Alarms.prefs(c);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        JSObject r = new JSObject();
        long[] next = Alarms.next(sp, Now.ms());
        r.put("alarms", Alarms.list(sp).toString());
        r.put("on", next[0] > 0);
        r.put("next", next[0]);
        r.put("reps", sp.getInt(Alarms.REPS_NOW, 3));
        r.put("sound", sp.getString(Alarms.SOUND, "sirene"));
        r.put("ramp", sp.getBoolean(Alarms.RAMP, false));
        r.put("check", sp.getBoolean(Alarms.CHECK, false));
        r.put("snoozes", sp.getInt(Alarms.SNOOZES, 0));
        r.put("snoozeLeft", Math.max(0, sp.getInt(Alarms.SNOOZES, 0) - sp.getInt(Alarms.SNOOZED, 0)));
        r.put("ringing", Alarms.shouldRing(c));
        r.put("test", sp.getBoolean(Alarms.TEST, false));
        r.put("why", sp.getString(Alarms.WHY, ""));
        r.put("whyMin", sp.getInt(Alarms.WHY_MIN, -1));
        r.put("whyDays", sp.getString(Alarms.WHY_DAYS, ""));
        r.put("awayTo", sp.getString(Alarms.AWAY_TO, ""));
        r.put("awayRing", sp.getBoolean(Alarms.AWAY_RING, false));
        r.put("nap", sp.getBoolean(Alarms.NAP, false));
        r.put("napFrom", sp.getLong(Alarms.NAP_FROM, 0));
        r.put("napAt", sp.getLong(Alarms.NAP_AT, 0));
        r.put("notifications", nm.areNotificationsEnabled());
        r.put("exact", Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms());
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
        call.resolve(r);
    }

    @PluginMethod
    public void configure(PluginCall call) {
        SharedPreferences.Editor e = Alarms.prefs(getContext()).edit();
        if (call.getData().has("alarms")) {
            try {
                e.putString(Alarms.LIST, new org.json.JSONArray(call.getString("alarms", "[]")).toString());
            } catch (org.json.JSONException ex) {
                call.reject("Lista de alarmes inválida");
                return;
            }
        }
        if (call.getData().has("sound")) e.putString(Alarms.SOUND, call.getString("sound", "sirene"));
        if (call.getData().has("ramp")) e.putBoolean(Alarms.RAMP, Boolean.TRUE.equals(call.getBoolean("ramp")));
        if (call.getData().has("awayRing")) e.putBoolean(Alarms.AWAY_RING, Boolean.TRUE.equals(call.getBoolean("awayRing")));
        if (call.getData().has("check")) e.putBoolean(Alarms.CHECK, Boolean.TRUE.equals(call.getBoolean("check")));
        if (call.getData().has("snoozes")) e.putInt(Alarms.SNOOZES, Math.max(0, Math.min(3, call.getInt("snoozes", 0))));
        e.commit();
        try {
            Alarms.schedule(getContext());
        } catch (SecurityException ex) {
            call.reject("Falta a permissão de alarmes");
            return;
        }
        status(call);
    }

    @PluginMethod
    public void quiet(PluginCall call) {
        AlarmService.quiet(call.getInt("ms", 0));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        AlarmService.done(getContext());
        unlock();
        call.resolve();
    }

    private void unlock() {
        if (getActivity() instanceof MainActivity) getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).overLock(false));
    }

    @PluginMethod
    public void snooze(PluginCall call) {
        boolean ok = AlarmService.snooze(getContext());
        if (ok) unlock();
        JSObject r = new JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }

    /** Soneca: acorda daqui a estes minutos (0 cancela). */
    @PluginMethod
    public void nap(PluginCall call) {
        try {
            Alarms.nap(getContext(), call.getInt("minutes", 0));
            status(call);
        } catch (SecurityException ex) {
            call.reject("Falta a permissão de alarmes");
        }
    }

    /** Toca daqui a uns segundos, para dar tempo de bloquear o telemóvel. */
    @PluginMethod
    public void test(PluginCall call) {
        try {
            Alarms.test(getContext(), call.getInt("ms", 15_000));
            call.resolve();
        } catch (SecurityException ex) {
            call.reject("Falta a permissão de alarmes");
        }
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String what = call.getString("what", "");
        Uri pkg = Uri.parse("package:" + getContext().getPackageName());
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        if ("fullScreen".equals(what) && Build.VERSION.SDK_INT >= 34) i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg);
        if ("exact".equals(what) && Build.VERSION.SDK_INT >= 31) i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg);
        try {
            getContext().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            getContext().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent.getBooleanExtra("alarm", false) && Alarms.shouldRing(getContext())) notifyListeners("alarm", new JSObject(), true);
    }
}
