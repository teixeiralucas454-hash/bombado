package pt.bombado.app;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.TransportInfo;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import java.util.Calendar;
import java.util.Locale;

/** Descobre se o telemóvel está em casa: Wi-Fi de casa ou horário de casa. */
final class HomeNetwork {
    /** Valor de HOME_SSID que quer dizer "qualquer Wi-Fi é casa" (quando o Android esconde o nome). */
    static final String ANY = "*";

    private static volatile String lastSsid;
    private static volatile Network lastNetwork;
    private static boolean watching;

    private HomeNetwork() {}

    static boolean onWifi(Context c) {
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        if (cm == null) return false;
        Network n = cm.getActiveNetwork();
        NetworkCapabilities caps = n == null ? null : cm.getNetworkCapabilities(n);
        return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
    }

    static boolean locationOn(Context c) {
        LocationManager lm = c.getSystemService(LocationManager.class);
        return lm != null && (Build.VERSION.SDK_INT < 28 || lm.isLocationEnabled());
    }

    private static String clean(String s) {
        if (s == null || s.contains("unknown ssid") || s.isEmpty()) return null;
        if (s.length() > 1 && s.startsWith("\"") && s.endsWith("\"")) s = s.substring(1, s.length() - 1);
        return s;
    }

    /**
     * No Android 12+ o nome do Wi-Fi só chega por um "network callback" pedido com FLAG_INCLUDE_LOCATION_INFO.
     * Fica a ouvir enquanto a app ou o serviço de bloqueio estiverem vivos e guarda o último nome visto.
     */
    static synchronized void watch(Context c) {
        if (watching || Build.VERSION.SDK_INT < 31) return;
        ConnectivityManager cm = c.getApplicationContext().getSystemService(ConnectivityManager.class);
        if (cm == null) return;
        try {
            NetworkRequest req = new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build();
            cm.registerNetworkCallback(req, new ConnectivityManager.NetworkCallback(ConnectivityManager.NetworkCallback.FLAG_INCLUDE_LOCATION_INFO) {
                @Override
                public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                    TransportInfo ti = caps.getTransportInfo();
                    if (ti instanceof WifiInfo) {
                        String s = clean(((WifiInfo) ti).getSSID());
                        if (s != null) {
                            lastSsid = s;
                            lastNetwork = network;
                        }
                    }
                }

                @Override
                public void onLost(Network network) {
                    // Ao saltar entre redes de casa, a antiga só cai depois de a nova estar ligada.
                    if (network.equals(lastNetwork)) lastSsid = null;
                }
            });
            watching = true;
        } catch (RuntimeException ignored) {
            // Sem permissão ou limite de callbacks: fica o método antigo.
        }
    }

    /** Nome da rede Wi-Fi atual, ou null se o Android o esconder (sem localização ligada ou sem permissão). */
    @SuppressWarnings("deprecation")
    static String ssid(Context c) {
        if (!onWifi(c)) return null;
        if (ContextCompat.checkSelfPermission(c, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return null;
        watch(c);
        if (lastSsid != null) return lastSsid;
        WifiManager wm = c.getApplicationContext().getSystemService(WifiManager.class);
        WifiInfo info = wm == null ? null : wm.getConnectionInfo();
        return info == null ? null : clean(info.getSSID());
    }

    /**
     * Em casa = ligado a um dos Wi-Fi guardados. Se o nome não puder ser lido (ou se foi escolhido
     * "qualquer Wi-Fi"), qualquer Wi-Fi conta como casa: fora de casa costuma ser dados móveis.
     */
    static boolean atHome(Context c, String homeSsid) {
        if (!onWifi(c)) return false;
        if (homeSsid == null || homeSsid.isEmpty() || ANY.equals(homeSsid)) return true;
        String now = ssid(c);
        if (now == null) return true;
        for (String s : homeSsid.split("\n")) if (now.equals(s)) return true;
        return false;
    }

    /** Minutos desde a meia-noite. */
    static int minuteOfDay() {
        Calendar cal = Calendar.getInstance();
        return cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
    }

    static String today() {
        Calendar cal = Calendar.getInstance();
        return String.format(Locale.ROOT, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH));
    }

    /** Depois da hora de deitar e antes de acordar (a janela pode passar da meia-noite). */
    static boolean bedtime(SharedPreferences sp) {
        int bed = sp.getInt(BlockerPrefs.BED, -1);
        if (bed < 0) return false;
        int wake = sp.getInt(BlockerPrefs.WAKE, 7 * 60);
        int m = minuteOfDay();
        return bed > wake ? (m >= bed || m < wake) : (m >= bed && m < wake);
    }

    /**
     * "Em casa" = Wi-Fi de casa OU horário de casa (fins de semana, feriados e fora do horário de trabalho).
     * Assim desligar o Wi-Fi não chega para escapar ao bloqueio.
     */
    static boolean homeNow(Context c, SharedPreferences sp) {
        if (atHome(c, sp.getString(BlockerPrefs.HOME_SSID, null))) return true;
        if (!sp.getBoolean(BlockerPrefs.SCHED, true)) return false;
        Calendar cal = Calendar.getInstance();
        int dow = cal.get(Calendar.DAY_OF_WEEK);
        // Dias em que não sais de casa (por defeito sábado e domingo): bloqueia o dia todo.
        if (!("," + sp.getString(BlockerPrefs.AWAY_DAYS, "1,2,3,4,5") + ",").contains("," + (dow - 1) + ",")) return true;
        if (("," + sp.getString(BlockerPrefs.HOLIDAYS, "") + ",").contains("," + today() + ",")) return true;
        int h = cal.get(Calendar.HOUR_OF_DAY);
        return h >= sp.getInt(BlockerPrefs.FREE_TO, 18) || h < sp.getInt(BlockerPrefs.FREE_FROM, 9);
    }
}
