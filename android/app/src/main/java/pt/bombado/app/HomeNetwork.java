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

    static final int NO = 0, YES = 1, UNKNOWN = 2;
    /** Uma falha curta do Wi-Fi em casa não é sair de casa. */
    private static final long GRACE_MS = 10 * 60_000L;
    private static volatile long lastHomeAt;

    /**
     * O que o Wi-Fi diz: em casa, fora, ou não se sabe.
     * Com redes de casa guardadas: ligado a uma delas = casa; ligado a outra = fora; Wi-Fi ligado mas sem rede = fora
     * (em casa o telemóvel ligava-se sozinho). Com o Wi-Fi desligado ou o nome escondido não dá para saber.
     */
    @SuppressWarnings("deprecation")
    static int wifiSays(Context c, String homeSsid) {
        long now = Now.ms();
        boolean on = onWifi(c);
        if (homeSsid == null || homeSsid.isEmpty() || ANY.equals(homeSsid)) return on ? YES : UNKNOWN;
        if (on) {
            String s = ssid(c);
            if (s == null) return UNKNOWN;
            for (String h : homeSsid.split("\n")) if (s.equals(h)) {
                lastHomeAt = now;
                return YES;
            }
            return NO;
        }
        // Ligado ao Wi-Fi de casa, mas o router está sem internet e o Android usa os dados: continua em casa.
        String near = lastSsid;
        if (near != null) for (String h : homeSsid.split("\n")) if (near.equals(h)) return YES;
        if (now - lastHomeAt < GRACE_MS) return YES;
        WifiManager wm = c.getApplicationContext().getSystemService(WifiManager.class);
        return wm != null && wm.isWifiEnabled() ? NO : UNKNOWN;
    }

    static boolean atHome(Context c, String homeSsid) {
        return wifiSays(c, homeSsid) == YES;
    }

    private static Calendar clock() {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(Now.ms());
        return cal;
    }

    /** Minutos desde a meia-noite. */
    static int minuteOfDay() {
        Calendar cal = clock();
        return cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
    }

    static String today() {
        Calendar cal = clock();
        return String.format(Locale.ROOT, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH));
    }

    /** De férias hoje. */
    static boolean onTrip(SharedPreferences sp) {
        String t = today();
        return t.compareTo(sp.getString(BlockerPrefs.VACATION, "")) <= 0 && t.compareTo(sp.getString(BlockerPrefs.VACATION_FROM, "")) >= 0;
    }

    /** De férias hoje e com os reels livres: não bloqueia nem conta tempo. */
    static boolean freeTrip(SharedPreferences sp) {
        return sp.getBoolean(BlockerPrefs.VACATION_FREE, false) && onTrip(sp);
    }

    /** Depois da hora de deitar e antes de acordar (a janela pode passar da meia-noite). */
    static boolean bedtime(SharedPreferences sp) {
        int bed = sp.getInt(BlockerPrefs.BED, -1);
        if (bed < 0 || onTrip(sp)) return false; // de férias não há hora de deitar
        int wake = sp.getInt(BlockerPrefs.WAKE, 7 * 60);
        int m = minuteOfDay();
        return bed > wake ? (m >= bed || m < wake) : (m >= bed && m < wake);
    }

    /**
     * O Wi-Fi manda. O horário de casa (fins de semana, feriados e fora do horário de trabalho) só decide quando o
     * Wi-Fi não diz nada, por exemplo desligado: assim desligá-lo não chega para escapar, e sair num feriado não bloqueia.
     */
    static boolean homeNow(Context c, SharedPreferences sp) {
        int wifi = wifiSays(c, sp.getString(BlockerPrefs.HOME_SSID, null));
        if (wifi != UNKNOWN) return wifi == YES;
        if (!sp.getBoolean(BlockerPrefs.SCHED, true)) return false;
        Calendar cal = clock();
        int dow = cal.get(Calendar.DAY_OF_WEEK);
        // Dias em que não sais de casa (por defeito sábado e domingo): bloqueia o dia todo.
        if (!("," + sp.getString(BlockerPrefs.AWAY_DAYS, "1,2,3,4,5") + ",").contains("," + (dow - 1) + ",")) return true;
        if (("," + sp.getString(BlockerPrefs.HOLIDAYS, "") + ",").contains("," + today() + ",")) return true;
        int h = cal.get(Calendar.HOUR_OF_DAY);
        return h >= sp.getInt(BlockerPrefs.FREE_TO, 18) || h < sp.getInt(BlockerPrefs.FREE_FROM, 9);
    }
}
