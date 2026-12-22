package pt.bombado.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.util.Calendar;

/**
 * Horário do despertador. Fica no armazenamento que o Android abre antes do primeiro desbloqueio,
 * para tocar mesmo que o telemóvel tenha reiniciado durante a noite.
 */
final class Alarms {
    static final String ON = "on";
    static final String MINUTES = "minutes"; // desde a meia-noite
    static final String DAYS = "days"; // "1,2,3" (0 = domingo); vazio = só uma vez
    static final String REPS = "reps";
    static final String RINGING_SINCE = "ringingSince";
    static final String TEST = "test";

    static final long MAX_RING_MS = 45 * 60_000L;

    static final String ACTION_RING = "pt.bombado.app.ALARM";
    static final String ACTION_TEST = "pt.bombado.app.ALARM_TEST";
    static final String ACTION_REVIVE = "pt.bombado.app.ALARM_REVIVE";

    private Alarms() {}

    static SharedPreferences prefs(Context c) {
        return c.createDeviceProtectedStorageContext().getSharedPreferences("bombado_alarm", Context.MODE_PRIVATE);
    }

    /** Próxima vez que toca (ms), ou 0 se está desligado. */
    static long next(SharedPreferences sp, long now) {
        if (!sp.getBoolean(ON, false)) return 0;
        int min = sp.getInt(MINUTES, 7 * 60 + 30);
        String days = "," + sp.getString(DAYS, "") + ",";
        boolean once = ",,".equals(days);
        for (int i = 0; i <= 7; i++) {
            Calendar d = Calendar.getInstance();
            d.setTimeInMillis(now);
            d.add(Calendar.DAY_OF_YEAR, i);
            d.set(Calendar.HOUR_OF_DAY, min / 60);
            d.set(Calendar.MINUTE, min % 60);
            d.set(Calendar.SECOND, 0);
            d.set(Calendar.MILLISECOND, 0);
            if (d.getTimeInMillis() > now && (once || days.contains("," + (d.get(Calendar.DAY_OF_WEEK) - 1) + ","))) return d.getTimeInMillis();
        }
        return 0;
    }

    private static PendingIntent pending(Context c, String action) {
        return PendingIntent.getBroadcast(c, action.hashCode(), new Intent(c, AlarmReceiver.class).setAction(action),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void clock(Context c, long at, String action) {
        PendingIntent show = PendingIntent.getActivity(c, 7, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        c.getSystemService(AlarmManager.class).setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), pending(c, action));
    }

    /** Marca (ou desmarca) o próximo toque. Chama-se ao mudar o horário, depois de tocar, ao arrancar e ao mudar a hora. */
    static void schedule(Context c) {
        c.getSystemService(AlarmManager.class).cancel(pending(c, ACTION_RING));
        long at = next(prefs(c), System.currentTimeMillis());
        if (at > 0) clock(c, at, ACTION_RING);
    }

    static void test(Context c, long inMs) {
        clock(c, System.currentTimeMillis() + inMs, ACTION_TEST);
    }

    /** Enquanto toca, há sempre um toque de reserva marcado: se o Android matar o serviço, volta. */
    static void revive(Context c, long inMs) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        am.cancel(pending(c, ACTION_REVIVE));
        if (inMs > 0) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + inMs, pending(c, ACTION_REVIVE));
    }

    static boolean shouldRing(Context c) {
        long since = prefs(c).getLong(RINGING_SINCE, 0);
        long ago = System.currentTimeMillis() - since;
        return since > 0 && ago >= 0 && ago < MAX_RING_MS;
    }
}
