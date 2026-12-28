package pt.bombado.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/** Widget do ecrã inicial: treino de hoje e minutos ganhos. Um toque abre a app. */
public class TodayWidget extends AppWidgetProvider {

    private static String shown = "";

    /** Chamado pelo serviço a cada mudança de ecrã: só faz alguma coisa quando o dia muda. */
    static void newDay(Context c) {
        if (!HomeNetwork.today().equals(shown)) refresh(c);
    }

    /** Título e linha de hoje. Passados os dias que a app deixou escritos, convida a abri-la. */
    static String[] text(SharedPreferences sp) {
        String days = sp.getString(BlockerPrefs.WIDGET_DAYS, "");
        if (days.isEmpty()) return new String[] { sp.getString(BlockerPrefs.WIDGET_TITLE, "Bombado"), sp.getString(BlockerPrefs.WIDGET_LINE, "Abre a app para veres o treino de hoje") };
        try {
            org.json.JSONArray a = new org.json.JSONArray(days);
            for (int i = 0; i < a.length(); i++) {
                org.json.JSONObject d = a.getJSONObject(i);
                if (HomeNetwork.today().equals(d.getString("day"))) return new String[] { d.getString("title"), d.getString("line") };
            }
        } catch (org.json.JSONException e) {
            // texto estragado: fica o convite
        }
        return new String[] { "Bombado", "Abre a app para veres o treino de hoje" };
    }

    static void refresh(Context c) {
        shown = HomeNetwork.today();
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, TodayWidget.class));
        if (ids.length > 0) update(c, m, ids);
    }

    private static void update(Context c, AppWidgetManager m, int[] ids) {
        SharedPreferences sp = BlockerPrefs.get(c);
        String[] t = text(sp);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
            v.setTextViewText(R.id.w_title, t[0]);
            v.setTextViewText(R.id.w_line, t[1]);
            long ms = sp.getLong(BlockerPrefs.BALANCE_MS, 0) - sp.getLong(BlockerPrefs.METER_MS, 0);
            v.setTextViewText(R.id.w_min, String.valueOf(Math.max(0, ms / 60_000)));
            v.setOnClickPendingIntent(R.id.w_root, pi);
            m.updateAppWidget(id, v);
        }
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        update(c, m, ids);
    }
}
