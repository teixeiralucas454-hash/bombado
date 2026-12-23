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

    @Override
    public void load() {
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
        r.put("on", sp.getBoolean(Alarms.ON, false));
        r.put("minutes", sp.getInt(Alarms.MINUTES, 7 * 60 + 30));
        r.put("days", sp.getString(Alarms.DAYS, ""));
        r.put("reps", sp.getInt(Alarms.REPS, 3));
        r.put("next", Alarms.next(sp, System.currentTimeMillis()));
        r.put("ringing", Alarms.shouldRing(c));
        r.put("test", sp.getBoolean(Alarms.TEST, false));
        r.put("notifications", nm.areNotificationsEnabled());
        r.put("exact", Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms());
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
        call.resolve(r);
    }

    @PluginMethod
    public void configure(PluginCall call) {
        SharedPreferences.Editor e = Alarms.prefs(getContext()).edit();
        if (call.getData().has("on")) e.putBoolean(Alarms.ON, Boolean.TRUE.equals(call.getBoolean("on")));
        if (call.getData().has("minutes")) e.putInt(Alarms.MINUTES, call.getInt("minutes", 450));
        if (call.getData().has("days")) e.putString(Alarms.DAYS, call.getString("days", ""));
        if (call.getData().has("reps")) e.putInt(Alarms.REPS, Math.max(1, Math.min(50, call.getInt("reps", 3))));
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
        AlarmService.stop(getContext());
        if (getActivity() instanceof MainActivity) getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).overLock(false));
        call.resolve();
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
