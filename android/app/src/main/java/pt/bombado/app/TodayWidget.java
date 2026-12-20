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

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, TodayWidget.class));
        if (ids.length > 0) update(c, m, ids);
    }

    private static void update(Context c, AppWidgetManager m, int[] ids) {
        SharedPreferences sp = BlockerPrefs.get(c);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
            v.setTextViewText(R.id.w_title, sp.getString(BlockerPrefs.WIDGET_TITLE, "Bombado"));
            v.setTextViewText(R.id.w_line, sp.getString(BlockerPrefs.WIDGET_LINE, "Abre a app para veres o treino de hoje"));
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
