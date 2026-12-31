package pt.bombado.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Lista de despertadores. Fica no armazenamento que o Android abre antes do primeiro desbloqueio,
 * para tocar mesmo que o telemóvel tenha reiniciado durante a noite.
 */
final class Alarms {
    /** [{id, on, minutes (desde a meia-noite), days ("1,2,3", 0 = domingo; vazio = só uma vez), reps}] */
    static final String LIST = "list";
    static final String SOUND = "sound"; // sirene | sino | digital
    static final String RAMP = "ramp"; // o som sobe aos poucos durante 30 s
    static final String SNOOZES = "snoozes"; // quantas vezes se pode adiar 5 min (0 = nunca)
    static final String CHECK = "check"; // 5 min depois pergunta se está acordado

    static final String NEXT_ID = "nextId", NEXT_AT = "nextAt";
    static final String USER_VOLUME = "userVolume"; // o volume que ele tinha, enquanto o alarme o põe alto
    static final String RINGING_SINCE = "ringingSince";
    static final String TEST = "test";
    static final String REPS_NOW = "repsNow";
    static final String SNOOZED = "snoozed";
    /** Quando voltam o adiado e a pergunta "ainda acordado?": reiniciar o telemóvel apaga os alarmes marcados. */
    static final String BACK_AT = "backAt", BACK_ACTION = "backAction";

    static final long MAX_RING_MS = 45 * 60_000L;
    static final long SNOOZE_MS = 5 * 60_000L;
    static final long CHECK_MS = 5 * 60_000L;
    static final long ANSWER_MS = 3 * 60_000L;

    static final String ACTION_RING = "pt.bombado.app.ALARM";
    static final String ACTION_TEST = "pt.bombado.app.ALARM_TEST";
    static final String ACTION_REVIVE = "pt.bombado.app.ALARM_REVIVE";
    static final String ACTION_SNOOZE = "pt.bombado.app.ALARM_SNOOZE";
    static final String ACTION_CHECK = "pt.bombado.app.ALARM_CHECK";
    static final String ACTION_ASLEEP = "pt.bombado.app.ALARM_ASLEEP";
    static final String ACTION_AWAKE = "pt.bombado.app.ALARM_AWAKE";

    static final String ACTION_NAP = "pt.bombado.app.ALARM_NAP";
    /** Soneca: quando começou e quando acaba, se ainda está por tocar, e se é ela que toca agora. */
    static final String NAP_FROM = "napFrom", NAP_AT = "napAt", NAP_DUE = "napDue", NAP = "nap";

    /** Porque está a tocar (alarme, teste, soneca, adiado, adormeceu) e, se veio da lista, a hora e os dias. */
    static final String WHY = "why", WHY_MIN = "whyMin", WHY_DAYS = "whyDays";
    /** Férias (AAAA-MM-DD): os alarmes com dias da semana calam-se, a não ser que ele escolha o contrário. */
    static final String AWAY_FROM = "awayFrom", AWAY_TO = "awayTo", AWAY_RING = "awayRing";
    /** Um toque pode chegar uns segundos tarde sem se ter perdido. */
    static final long LATE_MS = 2 * 60_000L;

    private Alarms() {}

    static void away(Context c, String from, String to) {
        SharedPreferences sp = prefs(c);
        if (from.equals(sp.getString(AWAY_FROM, "")) && to.equals(sp.getString(AWAY_TO, ""))) return;
        sp.edit().putString(AWAY_FROM, from).putString(AWAY_TO, to).commit();
        schedule(c);
    }

    private static boolean silentDay(SharedPreferences sp, Calendar d) {
        String to = sp.getString(AWAY_TO, "");
        if (to.isEmpty() || sp.getBoolean(AWAY_RING, false)) return false;
        String k = String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", d.get(Calendar.YEAR), d.get(Calendar.MONTH) + 1, d.get(Calendar.DAY_OF_MONTH));
        return k.compareTo(to) <= 0 && k.compareTo(sp.getString(AWAY_FROM, "")) >= 0;
    }

    static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences("bombado_alarm", Context.MODE_PRIVATE);
    }

    static JSONArray list(SharedPreferences sp) {
        try {
            String s = sp.getString(LIST, null);
            if (s != null) return new JSONArray(s);
            // Até à 1.5 havia um só despertador, em chaves soltas.
            JSONArray a = new JSONArray();
            if (sp.contains("minutes") || sp.contains("on"))
                a.put(new JSONObject().put("id", 1).put("on", sp.getBoolean("on", false)).put("minutes", sp.getInt("minutes", 450))
                    .put("days", sp.getString("days", "")).put("reps", sp.getInt("reps", 3)));
            return a;
        } catch (JSONException e) {
            Log.e("Bombado", "lista de alarmes", e);
            return new JSONArray();
        }
    }

    static JSONObject find(SharedPreferences sp, int id) {
        JSONArray l = list(sp);
        for (int i = 0; i < l.length(); i++) if (l.optJSONObject(i) != null && l.optJSONObject(i).optInt("id") == id) return l.optJSONObject(i);
        return null;
    }

    /** Um alarme sem dias toca uma vez e desliga-se, e com ele os que estavam para a mesma hora: já tocaram juntos. */
    static void usedOnce(SharedPreferences sp, int id) {
        JSONArray l = list(sp);
        JSONObject rang = find(sp, id);
        if (rang == null) return;
        int min = rang.optInt("minutes", 450);
        for (int i = 0; i < l.length(); i++) {
            JSONObject o = l.optJSONObject(i);
            try {
                if (o != null && o.optInt("minutes", 450) == min && o.optString("days").isEmpty()) o.put("on", false);
            } catch (JSONException ignored) {
            }
        }
        sp.edit().putString(LIST, l.toString()).commit();
    }

    /** Próxima vez que este toca (ms), ou 0. */
    private static long nextOf(SharedPreferences sp, JSONObject a, long now) {
        if (a == null || !a.optBoolean("on")) return 0;
        int min = a.optInt("minutes", 450);
        String days = "," + a.optString("days") + ",";
        boolean once = ",,".equals(days);
        for (int i = 0; i <= 120; i++) { // as férias podem durar meses
            Calendar d = Calendar.getInstance();
            d.setTimeInMillis(now);
            d.add(Calendar.DAY_OF_YEAR, i);
            d.set(Calendar.HOUR_OF_DAY, min / 60);
            d.set(Calendar.MINUTE, min % 60);
            d.set(Calendar.SECOND, 0);
            d.set(Calendar.MILLISECOND, 0);
            if (d.getTimeInMillis() > now && (once || (days.contains("," + (d.get(Calendar.DAY_OF_WEEK) - 1) + ",") && !silentDay(sp, d)))) return d.getTimeInMillis();
        }
        return 0;
    }

    /** { quando, id } do primeiro a tocar; quando = 0 se não há nenhum. */
    static long[] next(SharedPreferences sp, long now) {
        long[] best = { 0, 0 };
        JSONArray l = list(sp);
        for (int i = 0; i < l.length(); i++) {
            JSONObject o = l.optJSONObject(i);
            long at = nextOf(sp, o, now);
            if (at > 0 && (best[0] == 0 || at < best[0])) best = new long[] { at, o.optInt("id") };
        }
        return best;
    }

    private static PendingIntent pending(Context c, String action) {
        return PendingIntent.getBroadcast(c, action.hashCode(), new Intent(c, AlarmReceiver.class).setAction(action),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static PendingIntent awake(Context c) {
        return pending(c, ACTION_AWAKE);
    }

    static void clock(Context c, long at, String action) {
        PendingIntent show = PendingIntent.getActivity(c, 7, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        c.getSystemService(AlarmManager.class).setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), pending(c, action));
    }

    /** Igual a clock, mas sobrevive a reiniciar o telemóvel. */
    static void comeBack(Context c, long at, String action) {
        prefs(c).edit().putLong(BACK_AT, at).putString(BACK_ACTION, action).commit();
        clock(c, at, action);
    }

    static void forgetBack(Context c) {
        prefs(c).edit().remove(BACK_AT).remove(BACK_ACTION).commit();
    }

    /** Depois de reiniciar: volta a marcar o que estava combinado. Se a hora já passou, toca daqui a pouco. */
    static void restoreBack(Context c) {
        long at = prefs(c).getLong(BACK_AT, 0), now = Now.ms();
        String action = prefs(c).getString(BACK_ACTION, null);
        if (at == 0 || action == null) return;
        if (now - at > MAX_RING_MS) forgetBack(c); // o telemóvel esteve muito tempo desligado
        else clock(c, Math.max(at, now + 3000), action);
    }

    /** A hora do alarme passou com o telemóvel desligado ou a reiniciar, há pouco tempo. */
    static boolean missed(SharedPreferences sp) {
        long at = sp.getLong(NEXT_AT, 0), late = Now.ms() - at;
        return at > 0 && late >= 0 && late < MAX_RING_MS;
    }

    static void cancel(Context c, String action) {
        c.getSystemService(AlarmManager.class).cancel(pending(c, action));
    }

    /** Marca (ou desmarca) o próximo toque. Chama-se ao mudar a lista, depois de tocar, ao arrancar e ao mudar a hora. */
    static void schedule(Context c) {
        SharedPreferences sp = prefs(c);
        long was = sp.getLong(NEXT_AT, 0), late = Now.ms() - was;
        JSONObject due = was > 0 && late >= 0 ? find(sp, sp.getInt(NEXT_ID, 0)) : null;
        if (due != null && due.optBoolean("on")) {
            if (late < LATE_MS) { // está mesmo a chegar: remarcar agora empurrava-o para outro dia
                clock(c, Now.ms() + 1000, ACTION_RING);
                return;
            }
            // A hora passou sem tocar (telemóvel desligado, app parada à força). Um alarme de uma vez acaba aqui:
            // antes ficava para o dia seguinte e tocava quando já ninguém se lembrava dele.
            if (due.optString("days").isEmpty()) usedOnce(sp, due.optInt("id"));
        }
        cancel(c, ACTION_RING);
        long[] n = next(sp, Now.ms());
        sp.edit().putInt(NEXT_ID, (int) n[1]).putLong(NEXT_AT, n[0]).commit();
        if (n[0] > 0) clock(c, n[0], ACTION_RING);
    }

    /** Acorda-o daqui a uns minutos (0 = já não é preciso). A app regista a soneca e limpa isto. */
    static void nap(Context c, int minutes) {
        cancel(c, ACTION_NAP);
        SharedPreferences.Editor e = prefs(c).edit();
        if (minutes <= 0) {
            e.remove(NAP_FROM).remove(NAP_AT).remove(NAP_DUE).commit();
            return;
        }
        long now = Now.ms(), at = now + Math.min(180, minutes) * 60_000L;
        clock(c, at, ACTION_NAP);
        e.putLong(NAP_FROM, now).putLong(NAP_AT, at).putBoolean(NAP_DUE, true).commit();
    }

    /** Reiniciar o telemóvel apaga o que estava marcado. */
    static void restoreNap(Context c) {
        SharedPreferences sp = prefs(c);
        long at = sp.getLong(NAP_AT, 0), now = Now.ms();
        if (sp.getBoolean(NAP_DUE, false) && now - at < MAX_RING_MS) clock(c, Math.max(at, now + 3000), ACTION_NAP);
    }

    static void test(Context c, long inMs) {
        clock(c, Now.ms() + inMs, ACTION_TEST);
    }

    /** Enquanto toca, há sempre um toque de reserva marcado: se o Android matar o serviço, volta. */
    static void revive(Context c, long inMs) {
        cancel(c, ACTION_REVIVE);
        if (inMs > 0) c.getSystemService(AlarmManager.class).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, Now.ms() + inMs, pending(c, ACTION_REVIVE));
    }

    static boolean shouldRing(Context c) {
        long since = prefs(c).getLong(RINGING_SINCE, 0);
        long ago = Now.ms() - since;
        return since > 0 && ago >= 0 && ago < MAX_RING_MS;
    }
}
