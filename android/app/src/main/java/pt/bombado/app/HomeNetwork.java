package pt.bombado.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import androidx.core.content.ContextCompat;

/** Descobre se o telemóvel está ligado ao Wi-Fi de casa. */
final class HomeNetwork {
    private HomeNetwork() {}

    static boolean onWifi(Context c) {
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        if (cm == null) return false;
        Network n = cm.getActiveNetwork();
        NetworkCapabilities caps = n == null ? null : cm.getNetworkCapabilities(n);
        return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
    }

    /** Nome da rede Wi-Fi atual, ou null se não for possível saber (sem Wi-Fi ou sem permissão de localização). */
    @SuppressWarnings("deprecation")
    static String ssid(Context c) {
        if (!onWifi(c)) return null;
        if (ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return null;
        WifiManager wm = c.getApplicationContext().getSystemService(WifiManager.class);
        WifiInfo info = wm == null ? null : wm.getConnectionInfo();
        String s = info == null ? null : info.getSSID();
        if (s == null || s.contains("unknown ssid")) return null;
        if (s.length() > 1 && s.startsWith("\"") && s.endsWith("\"")) s = s.substring(1, s.length() - 1);
        return s;
    }

    /**
     * Em casa = ligado ao Wi-Fi com o nome guardado. Se o nome não puder ser lido,
     * qualquer Wi-Fi conta como casa (fora de casa costuma ser dados móveis).
     */
    static boolean atHome(Context c, String homeSsid) {
        if (!onWifi(c)) return false;
        if (homeSsid == null || homeSsid.isEmpty()) return true;
        String now = ssid(c);
        return now == null || now.equals(homeSsid);
    }

    /**
     * "Em casa" = Wi-Fi de casa OU horário de casa (fins de semana, feriados e fora do horário de trabalho).
     * Assim desligar o Wi-Fi não chega para escapar ao bloqueio.
     */
    static boolean homeNow(Context c, android.content.SharedPreferences sp) {
        if (atHome(c, sp.getString(BlockerPrefs.HOME_SSID, null))) return true;
        if (!sp.getBoolean(BlockerPrefs.SCHED, true)) return false;
        java.util.Calendar cal = java.util.Calendar.getInstance();
        int dow = cal.get(java.util.Calendar.DAY_OF_WEEK);
        if (dow == java.util.Calendar.SATURDAY || dow == java.util.Calendar.SUNDAY) return true;
        String day = String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", cal.get(java.util.Calendar.YEAR), cal.get(java.util.Calendar.MONTH) + 1, cal.get(java.util.Calendar.DAY_OF_MONTH));
        if (("," + sp.getString(BlockerPrefs.HOLIDAYS, "") + ",").contains("," + day + ",")) return true;
        int h = cal.get(java.util.Calendar.HOUR_OF_DAY);
        return h >= sp.getInt(BlockerPrefs.FREE_TO, 18) || h < sp.getInt(BlockerPrefs.FREE_FROM, 9);
    }
}
