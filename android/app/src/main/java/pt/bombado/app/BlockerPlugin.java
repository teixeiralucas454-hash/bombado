package pt.bombado.app;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.Settings;
import android.text.TextUtils;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Ponte entre a app web e o bloqueio nativo. */
@CapacitorPlugin(
    name = "Blocker",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
    }
)
public class BlockerPlugin extends Plugin {

    /** Direto da página, sem passar pela fila dos plugins. */
    private final class Screen {
        @android.webkit.JavascriptInterface
        public void keepOn(boolean on) {
            MainActivity.training(getActivity(), on);
        }
    }

    @Override
    public void load() {
        MainActivity.training(getActivity(), false);
        getBridge().getWebView().addJavascriptInterface(new Screen(), "BombadoScreen");
        BlockerPrefs.fixMeter(getContext());
        HomeNetwork.watch(getContext());
    }

    private boolean serviceOn() {
        String enabled = Settings.Secure.getString(getContext().getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName me = new ComponentName(getContext(), BlockerService.class);
        TextUtils.SimpleStringSplitter split = new TextUtils.SimpleStringSplitter(':');
        split.setString(enabled);
        for (String s : split) {
            ComponentName c = ComponentName.unflattenFromString(s);
            if (me.equals(c)) return true;
        }
        return false;
    }

    @PluginMethod
    public void status(PluginCall call) {
        SharedPreferences sp = BlockerPrefs.get(getContext());
        JSObject r = new JSObject();
        r.put("service", serviceOn());
        r.put("running", BlockerService.running);
        r.put("log", sp.getString(BlockerPrefs.LOG, ""));
        android.os.PowerManager pm = (android.os.PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
        r.put("battery", pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        android.app.ActivityManager am = (android.app.ActivityManager) getContext().getSystemService(android.content.Context.ACTIVITY_SERVICE);
        r.put("restricted", android.os.Build.VERSION.SDK_INT >= 28 && am != null && am.isBackgroundRestricted());
        r.put("location", getPermissionState("location") == PermissionState.GRANTED);
        r.put("onWifi", HomeNetwork.onWifi(getContext()));
        r.put("ssid", HomeNetwork.ssid(getContext()));
        r.put("enabled", sp.getBoolean(BlockerPrefs.ENABLED, true));
        r.put("where", sp.getString(BlockerPrefs.WHERE, "home"));
        r.put("homeSsid", sp.getString(BlockerPrefs.HOME_SSID, null));
        r.put("tiktok", sp.getBoolean(BlockerPrefs.TIKTOK, true));
        r.put("instagram", sp.getString(BlockerPrefs.INSTAGRAM, "reels"));
        r.put("shorts", sp.getBoolean(BlockerPrefs.SHORTS, false));
        r.put("web", sp.getBoolean(BlockerPrefs.WEB, false));
        r.put("unlockUntil", sp.getLong(BlockerPrefs.UNLOCK_UNTIL, 0));
        r.put("sched", sp.getBoolean(BlockerPrefs.SCHED, true));
        r.put("awayDays", sp.getString(BlockerPrefs.AWAY_DAYS, "1,2,3,4,5"));
        r.put("freeFrom", sp.getInt(BlockerPrefs.FREE_FROM, 9));
        r.put("freeTo", sp.getInt(BlockerPrefs.FREE_TO, 18));
        r.put("atHome", HomeNetwork.atHome(getContext(), sp.getString(BlockerPrefs.HOME_SSID, null)));
        r.put("homeNow", HomeNetwork.homeNow(getContext(), sp));
        r.put("lastSeen", sp.getString(BlockerPrefs.LAST_SEEN, null));
        r.put("lastSeenAt", sp.getLong(BlockerPrefs.LAST_SEEN_AT, 0));
        r.put("connectedAt", sp.getLong(BlockerPrefs.CONNECTED_AT, 0));
        r.put("igIds", sp.getString(BlockerPrefs.IG_IDS, ""));
        r.put("lastBlocked", sp.getString(BlockerPrefs.LAST_BLOCKED, null));
        r.put("lastBlockedAt", sp.getLong(BlockerPrefs.LAST_BLOCKED_AT, 0));
        r.put("locationOn", HomeNetwork.locationOn(getContext()));
        r.put("emergUntil", sp.getLong(BlockerPrefs.EMERG_UNTIL, 0));
        r.put("emergUsedToday", HomeNetwork.today().equals(sp.getString(BlockerPrefs.EMERG_DAY, "")));
        r.put("emergencyLeft", BlockerPrefs.emergencyLeft(sp));
        r.put("bed", sp.getInt(BlockerPrefs.BED, -1));
        r.put("wake", sp.getInt(BlockerPrefs.WAKE, 7 * 60));
        r.put("bedtimeNow", HomeNetwork.bedtime(sp));
        r.put("freeTrip", HomeNetwork.freeTrip(sp));
        r.put("focusUntil", BlockerPrefs.focusUntil(sp));
        r.put("focusFix", BlockerPrefs.focusFix(sp));
        r.put("extra", sp.getString(BlockerPrefs.EXTRA, ""));
        r.put("pause", sp.getBoolean(BlockerPrefs.PAUSE, false));
        r.put("pauseAsked", sp.getInt(BlockerPrefs.PAUSE_ASKED, 0));
        r.put("pauseQuit", sp.getInt(BlockerPrefs.PAUSE_QUIT, 0));
        r.put("strict", sp.getBoolean(BlockerPrefs.STRICT, false));
        r.put("meterMs", sp.getLong(BlockerPrefs.METER_MS, 0));
        r.put("testPhase", BlockerPrefs.TEST_PHASE);
        r.put("testUntil", sp.getLong(BlockerPrefs.TEST_UNTIL, 0));
        r.put("balanceMs", sp.getLong(BlockerPrefs.BALANCE_MS, 0));
        call.resolve(r);
    }

    @PluginMethod
    public void configure(PluginCall call) {
        SharedPreferences.Editor e = BlockerPrefs.get(getContext()).edit();
        if (call.getData().has("enabled")) e.putBoolean(BlockerPrefs.ENABLED, Boolean.TRUE.equals(call.getBoolean("enabled")));
        if (call.getData().has("where")) e.putString(BlockerPrefs.WHERE, call.getString("where"));
        if (call.getData().has("homeSsid")) e.putString(BlockerPrefs.HOME_SSID, call.getString("homeSsid"));
        if (call.getData().has("tiktok")) e.putBoolean(BlockerPrefs.TIKTOK, Boolean.TRUE.equals(call.getBoolean("tiktok")));
        if (call.getData().has("instagram")) e.putString(BlockerPrefs.INSTAGRAM, call.getString("instagram"));
        if (call.getData().has("sched")) e.putBoolean(BlockerPrefs.SCHED, Boolean.TRUE.equals(call.getBoolean("sched")));
        if (call.getData().has("freeFrom")) e.putInt(BlockerPrefs.FREE_FROM, call.getInt("freeFrom", 9));
        if (call.getData().has("freeTo")) e.putInt(BlockerPrefs.FREE_TO, call.getInt("freeTo", 18));
        if (call.getData().has("awayDays")) e.putString(BlockerPrefs.AWAY_DAYS, call.getString("awayDays"));
        if (call.getData().has("holidays")) e.putString(BlockerPrefs.HOLIDAYS, call.getString("holidays"));
        if (call.getData().has("shorts")) e.putBoolean(BlockerPrefs.SHORTS, Boolean.TRUE.equals(call.getBoolean("shorts")));
        if (call.getData().has("web")) e.putBoolean(BlockerPrefs.WEB, Boolean.TRUE.equals(call.getBoolean("web")));
        if (call.getData().has("bed")) e.putInt(BlockerPrefs.BED, call.getInt("bed", -1));
        if (call.getData().has("wake")) e.putInt(BlockerPrefs.WAKE, call.getInt("wake", 7 * 60));
        if (call.getData().has("extra")) e.putString(BlockerPrefs.EXTRA, call.getString("extra"));
        if (call.getData().has("vacation")) e.putString(BlockerPrefs.VACATION, call.getString("vacation", ""));
        if (call.getData().has("vacationFrom")) e.putString(BlockerPrefs.VACATION_FROM, call.getString("vacationFrom", ""));
        if (call.getData().has("vacationFree")) e.putBoolean(BlockerPrefs.VACATION_FREE, Boolean.TRUE.equals(call.getBoolean("vacationFree")));
        if (call.getData().has("pause")) e.putBoolean(BlockerPrefs.PAUSE, Boolean.TRUE.equals(call.getBoolean("pause")));
        if (call.getData().has("strict")) e.putBoolean(BlockerPrefs.STRICT, Boolean.TRUE.equals(call.getBoolean("strict")));
        e.apply();
        if (call.getData().has("vacation")) {
            try {
                Alarms.away(getContext(), call.getString("vacationFrom", ""), call.getString("vacation", ""));
            } catch (RuntimeException ex) {
                android.util.Log.w("Bombado", "férias no despertador: " + ex); // o bloqueio não depende disto
            }
        }
        BlockerService.listen();
        status(call);
    }

    /** Até quando o bloqueio fica levantado (milissegundos desde 1970; 0 volta a bloquear já). */
    @PluginMethod
    public void setUnlockUntil(PluginCall call) {
        Double until = call.getDouble("until", 0d);
        SharedPreferences.Editor e = BlockerPrefs.get(getContext()).edit().putLong(BlockerPrefs.UNLOCK_UNTIL, until == null ? 0 : until.longValue());
        if (call.getData().has("balance")) {
            int bal = call.getInt("balance", 0);
            e.putInt(BlockerPrefs.BALANCE, bal).putLong(BlockerPrefs.BALANCE_MS, bal * 60_000L);
        }
        e.apply();
        call.resolve();
    }

    /** Tempo visto (ms) desde a última vez, que fica logo a zero: a app desconta-o do saldo. */
    @PluginMethod
    public void takeMeter(PluginCall call) {
        JSObject r = new JSObject();
        r.put("ms", BlockerPrefs.takeMeter(getContext()));
        call.resolve(r);
    }

    /** Fase de testes: abre tudo durante uns minutos (0 volta a bloquear já). */
    @PluginMethod
    public void testUnlock(PluginCall call) {
        if (BlockerPrefs.TEST_PHASE) BlockerPrefs.testUnlock(getContext(), call.getInt("minutes", 0));
        status(call);
    }

    /** Modo foco: fecha tudo durante uns minutos (0 cancela, só nos primeiros 2 min). */
    @PluginMethod
    public void focus(PluginCall call) {
        BlockerPrefs.focus(getContext(), call.getInt("minutes", 0));
        status(call);
    }

    /** Emergência de 5 min, uma por dia. */
    @PluginMethod
    public void emergency(PluginCall call) {
        BlockerPrefs.emergency(getContext());
        status(call);
    }

    /** Texto do widget do ecrã inicial (treino de hoje e minutos ganhos). */
    @PluginMethod
    public void setWidget(PluginCall call) {
        BlockerPrefs.get(getContext()).edit()
            .putString(BlockerPrefs.WIDGET_TITLE, call.getString("title", "Bombado"))
            .putString(BlockerPrefs.WIDGET_LINE, call.getString("line", ""))
            .putString(BlockerPrefs.WIDGET_DAYS, call.getString("days", ""))
            .apply();
        TodayWidget.refresh(getContext());
        call.resolve();
    }

    /** Pede para o Android não poupar bateria nesta app (assim não pára o bloqueio). */
    @PluginMethod
    public void requestBattery(PluginCall call) {
        try {
            Intent i = new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, android.net.Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (RuntimeException e) {
            Intent i = new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        }
        call.resolve();
    }

    /** Pede ao launcher para pôr o widget no ecrã inicial (Android 8+, se o launcher deixar). */
    @PluginMethod
    public void pinWidget(PluginCall call) {
        android.appwidget.AppWidgetManager m = android.appwidget.AppWidgetManager.getInstance(getContext());
        boolean ok = android.os.Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported()
            && m.requestPinAppWidget(new android.content.ComponentName(getContext(), TodayWidget.class), null, null);
        com.getcapacitor.JSObject r = new com.getcapacitor.JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }

    /** O que foi bloqueado nos últimos 20 s (para abrir o ecrã de desbloqueio), e limpa-o. */
    @PluginMethod
    public void pending(PluginCall call) {
        SharedPreferences sp = BlockerPrefs.get(getContext());
        String what = sp.getString(BlockerPrefs.LAST_BLOCKED, null);
        long at = sp.getLong(BlockerPrefs.LAST_BLOCKED_AT, 0);
        sp.edit().remove(BlockerPrefs.LAST_BLOCKED).apply();
        JSObject r = new JSObject();
        r.put("blocked", what != null && Now.ms() - at < 20_000 ? what : null);
        call.resolve(r);
    }

    @PluginMethod
    public void openAccessibility(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** Onde se liga a Localização do telemóvel: sem ela o Android esconde o nome do Wi-Fi. */
    @PluginMethod
    public void openLocation(PluginCall call) {
        try {
            getContext().startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Não abriu as definições de localização");
        }
    }

    /** Abre a app que estava bloqueada, depois de gastares minutos. */
    @PluginMethod
    public void openApp(PluginCall call) {
        String what = call.getString("what", "");
        BlockerService.passUntil = Now.ms() + 60_000; // acabou de o pedir na Bombado: sem pausa
        String[] pkgs = "TikTok".equals(what)
            ? new String[] { "com.zhiliaoapp.musically", "com.ss.android.ugc.trill" }
            : "Shorts".equals(what) ? new String[] { "com.google.android.youtube" } : new String[] { "com.instagram.android" };
        for (String[] a : BlockerService.EXTRA_APPS) if (a[1].equals(what)) pkgs = new String[] { a[0] };
        for (String p : pkgs) {
            Intent i = getContext().getPackageManager().getLaunchIntentForPackage(p);
            if (i != null) {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
                break;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void requestLocation(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            status(call);
            return;
        }
        requestPermissionForAlias("location", call, "locationDone");
    }

    @PermissionCallback
    private void locationDone(PluginCall call) {
        status(call);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        String what = intent.getStringExtra("blocked");
        if (what == null) return;
        JSObject d = new JSObject();
        d.put("blocked", what);
        notifyListeners("blocked", d, true);
    }
}
