package pt.bombado.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Hora do despertador, e volta a marcá-lo depois de reiniciar, atualizar a app ou mudar a hora. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction() == null ? "" : i.getAction();
        SharedPreferences sp = Alarms.prefs(c);
        switch (a) {
            case Alarms.ACTION_RING:
            case Alarms.ACTION_TEST: {
                boolean test = Alarms.ACTION_TEST.equals(a);
                SharedPreferences.Editor e = sp.edit().putLong(Alarms.RINGING_SINCE, System.currentTimeMillis()).putBoolean(Alarms.TEST, test);
                if (!test && sp.getString(Alarms.DAYS, "").isEmpty()) e.putBoolean(Alarms.ON, false); // era só uma vez
                e.commit(); // o serviço arranca já a seguir e lê isto
                start(c);
                break;
            }
            case Alarms.ACTION_REVIVE:
                if (Alarms.shouldRing(c)) start(c);
                break;
            default:
                // Arranque, atualização ou hora mudada. Se estava a tocar quando desligaram o telemóvel, continua.
                if (Alarms.shouldRing(c)) Alarms.revive(c, 3000);
                break;
        }
        try {
            Alarms.schedule(c);
        } catch (SecurityException e) {
            android.util.Log.w("Bombado", "marcar alarme: " + e);
        }
    }

    private static void start(Context c) {
        c.startForegroundService(new Intent(c, AlarmService.class));
    }
}
