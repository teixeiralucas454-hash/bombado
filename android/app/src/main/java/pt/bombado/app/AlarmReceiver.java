package pt.bombado.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONObject;

/** Hora do despertador, e volta a marcá-lo depois de reiniciar, atualizar a app ou mudar a hora. */
public class AlarmReceiver extends BroadcastReceiver {
    private static final int ASK = 42;

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction() == null ? "" : i.getAction();
        SharedPreferences sp = Alarms.prefs(c);
        try {
            switch (a) {
                case Alarms.ACTION_RING:
                    ringNext(c, sp);
                    start(c);
                    break;
                case Alarms.ACTION_TEST:
                    ring(c, sp, 3, true, 0, "teste");
                    start(c);
                    break;
                case Alarms.ACTION_NAP:
                    sp.edit().putBoolean(Alarms.NAP_DUE, false).commit();
                    if (Alarms.shouldRing(c)) break; // já há um despertador a tocar
                    ring(c, sp, 3, true, 0, "soneca"); // como o teste: tem um botão para parar
                    sp.edit().putBoolean(Alarms.NAP, true).commit();
                    start(c);
                    break;
                case Alarms.ACTION_SNOOZE:
                    ring(c, sp, sp.getInt(Alarms.REPS_NOW, 3), false, sp.getInt(Alarms.SNOOZED, 0), "adiado");
                    start(c);
                    break;
                case Alarms.ACTION_CHECK:
                    ask(c);
                    Alarms.comeBack(c, Now.ms() + Alarms.ANSWER_MS, Alarms.ACTION_ASLEEP);
                    break;
                case Alarms.ACTION_ASLEEP:
                    c.getSystemService(NotificationManager.class).cancel(ASK);
                    ring(c, sp, sp.getInt(Alarms.REPS_NOW, 3), false, 99, "adormeceu"); // adormeceu outra vez: já não há adiar
                    start(c);
                    break;
                case Alarms.ACTION_AWAKE:
                    c.getSystemService(NotificationManager.class).cancel(ASK);
                    Alarms.cancel(c, Alarms.ACTION_ASLEEP);
                    Alarms.forgetBack(c);
                    break;
                case Alarms.ACTION_REVIVE:
                    if (Alarms.shouldRing(c)) start(c);
                    break;
                default:
                    // Arranque, atualização ou hora mudada. Se estava a tocar quando desligaram o telemóvel, continua.
                    boolean boot = Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a);
                    if (!Alarms.shouldRing(c) && boot && Alarms.missed(sp)) ringNext(c, sp);
                    if (Alarms.shouldRing(c)) Alarms.revive(c, 3000);
                    else Alarms.restoreBack(c);
                    Alarms.restoreNap(c);
                    break;
            }
        } catch (RuntimeException e) {
            android.util.Log.w("Bombado", "alarme: " + e);
        }
        // À parte: um erro a tocar este não pode deixar o seguinte por marcar.
        try {
            Alarms.schedule(c);
        } catch (RuntimeException e) {
            android.util.Log.w("Bombado", "marcar alarme: " + e);
        }
    }

    /** O que estava marcado: gasta-o, se era só de uma vez. */
    private static void ringNext(Context c, SharedPreferences sp) {
        int id = sp.getInt(Alarms.NEXT_ID, 0);
        JSONObject o = Alarms.find(sp, id);
        Alarms.usedOnce(sp, id);
        // Este toque está gasto: sem isto, marcar o seguinte julgava que ainda faltava dar.
        sp.edit().putLong(Alarms.NEXT_AT, 0).putInt(Alarms.WHY_MIN, o == null ? -1 : o.optInt("minutes", 450))
            .putString(Alarms.WHY_DAYS, o == null ? "" : o.optString("days")).commit();
        ring(c, sp, o == null ? 3 : o.optInt("reps", 3), false, 0, "alarme");
    }

    private static void ring(Context c, SharedPreferences sp, int reps, boolean test, int snoozed, String why) {
        // commit: o serviço arranca já a seguir e lê isto.
        sp.edit().putLong(Alarms.RINGING_SINCE, Now.ms()).putBoolean(Alarms.TEST, test).putBoolean(Alarms.NAP, false)
            .putString(Alarms.WHY, why).putInt(Alarms.REPS_NOW, reps).putInt(Alarms.SNOOZED, snoozed).commit();
        Alarms.cancel(c, Alarms.ACTION_SNOOZE);
        Alarms.cancel(c, Alarms.ACTION_CHECK);
        Alarms.cancel(c, Alarms.ACTION_ASLEEP);
        Alarms.forgetBack(c);
        Alarms.revive(c, 60_000); // se o serviço não arrancar, tenta outra vez
    }

    /** "Ainda acordado?": sem resposta em 3 min, o alarme volta. */
    private static void ask(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("alarm_check", "Confirmar que acordaste", NotificationManager.IMPORTANCE_HIGH));
        nm.notify(ASK, new Notification.Builder(c, "alarm_check")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Ainda acordado?")
            .setContentText("Toca aqui nos próximos 3 minutos, senão o alarme volta.")
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(Alarms.awake(c))
            .addAction(new Notification.Action.Builder(null, "Estou acordado", Alarms.awake(c)).build())
            .build());
    }

    private static void start(Context c) {
        c.startForegroundService(new Intent(c, AlarmService.class));
    }
}
