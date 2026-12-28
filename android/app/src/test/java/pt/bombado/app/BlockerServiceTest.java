package pt.bombado.app;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.accessibilityservice.AccessibilityService;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.TextView;
import java.lang.reflect.Field;
import java.time.Duration;
import java.util.Calendar;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowNetworkCapabilities;
import org.robolectric.util.ReflectionHelpers;

/** O serviço de bloqueio verdadeiro, com o ecrã, o relógio, o Wi-Fi e o som simulados. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class BlockerServiceTest {
    private static final String TIKTOK = "com.zhiliaoapp.musically", INSTAGRAM = "com.instagram.android", HOME = "com.android.launcher";

    /** O Android só entrega o ecrã ao serviço real: aqui diz-se qual é a app à frente. */
    public static class Service extends BlockerService {
        AccessibilityNodeInfo root;

        @Override public AccessibilityNodeInfo getRootInActiveWindow() {
            return root;
        }

        /** O Robolectric não procura por id: percorre-se o ecrã simulado. */
        @Override java.util.List<AccessibilityNodeInfo> byId(AccessibilityNodeInfo from, String id) {
            java.util.List<AccessibilityNodeInfo> l = new java.util.ArrayList<>();
            for (int i = 0; i < from.getChildCount(); i++) if (id.equals(from.getChild(i).getViewIdResourceName())) l.add(from.getChild(i));
            return l;
        }

        void connect() {
            onServiceConnected();
        }
    }

    private ServiceController<Service> ctl;
    private Service svc;
    private SharedPreferences sp;
    private AudioManager audio;

    @Before
    public void setUp() throws Exception {
        at(Calendar.MONDAY, 20, 0);
        BlockerService.passUntil = 0;
        MainActivity.inFront = false;
        for (String f : new String[] { "lastSsid", "lastNetwork" }) field(HomeNetwork.class, f).set(null, null);
        field(HomeNetwork.class, "lastHomeAt").set(null, 0L);
        field(HomeNetwork.class, "watching").set(null, false);
        ctl = Robolectric.buildService(Service.class).create();
        svc = ctl.get();
        sp = BlockerPrefs.get(svc);
        sp.edit().putString(BlockerPrefs.WHERE, "always").commit();
        audio = svc.getSystemService(AudioManager.class);
        svc.connect();
    }

    @After
    public void tearDown() {
        if (svc != null) ctl.destroy();
        svc = null;
        Now.source = System::currentTimeMillis;
    }

    private static Field field(Class<?> c, String name) throws Exception {
        Field f = c.getDeclaredField(name);
        f.setAccessible(true);
        return f;
    }

    /** Acerta o relógio para o próximo dia da semana pedido ; depois anda com o relógio simulado. */
    private static void at(int day, int h, int m) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(1_800_000_000_000L); // janeiro de 2027
        while (c.get(Calendar.DAY_OF_WEEK) != day) c.add(Calendar.DAY_OF_YEAR, 1);
        c.set(Calendar.HOUR_OF_DAY, h);
        c.set(Calendar.MINUTE, m);
        c.set(Calendar.SECOND, 0);
        long base = c.getTimeInMillis() - SystemClock.uptimeMillis();
        Now.source = () -> base + SystemClock.uptimeMillis();
    }

    private void pass(double seconds) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis((long) (seconds * 1000)));
    }

    private void front(String pkg, String... ids) {
        AccessibilityNodeInfo root = AccessibilityNodeInfo.obtain();
        root.setPackageName(pkg);
        for (String id : ids) {
            AccessibilityNodeInfo n = AccessibilityNodeInfo.obtain();
            n.setPackageName(pkg);
            n.setViewIdResourceName(id);
            n.setVisibleToUser(true);
            shadowOf(root).addChild(n);
        }
        // Como os que o Android entrega: fechados a alterações.
        ReflectionHelpers.callInstanceMethod(root, "setSealed", ReflectionHelpers.ClassParameter.from(boolean.class, true));
        svc.root = root;
    }

    private void open(String pkg, String... ids) {
        front(pkg, ids);
        AccessibilityEvent e = AccessibilityEvent.obtain(AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED);
        e.setPackageName(pkg);
        svc.onAccessibilityEvent(e);
        pass(0.1);
    }

    private View screen() {
        try {
            Object o = field(BlockerService.class, "overlay").get(svc);
            return o == null ? null : (View) field(BlockOverlay.class, "view").get(o);
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private TextView find(String text) {
        ViewGroup v = (ViewGroup) screen();
        if (v == null) return null;
        for (int i = 0; i < v.getChildCount(); i++) {
            TextView t = (TextView) v.getChildAt(i);
            if (t.getText().toString().contains(text)) return t;
        }
        return null;
    }

    private boolean did(int action) {
        return shadowOf(svc).getGlobalActionsPerformed().contains(action);
    }

    private void balance(double minutes) {
        sp.edit().putLong(BlockerPrefs.BALANCE_MS, (long) (minutes * 60_000)).commit();
    }

    private long seen() {
        return sp.getLong(BlockerPrefs.METER_MS, 0) / 1000;
    }

    private boolean muted() {
        return audio.isStreamMute(AudioManager.STREAM_MUSIC);
    }

    @Test
    public void semSaldoBloqueiaETiraDaApp() {
        open(TIKTOK);
        assertNotNull(find("TikTok bloqueado"));
        assertTrue(did(AccessibilityService.GLOBAL_ACTION_HOME));
    }

    @Test
    public void focoFechaComSaldoForaDeCasaENasFerias() {
        balance(60);
        sp.edit().putString(BlockerPrefs.WHERE, "home").putBoolean(BlockerPrefs.SCHED, false).putString(BlockerPrefs.HOME_SSID, "Casa")
            .putBoolean(BlockerPrefs.VACATION_FREE, true).putString(BlockerPrefs.VACATION, "2099-01-01").commit();
        open(TIKTOK);
        assertNull(screen());
        BlockerPrefs.testUnlock(svc, 60);
        assertTrue(BlockerPrefs.focus(svc, 30));
        open(HOME);
        pass(5);
        open(TIKTOK);
        assertNotNull(find("Modo foco até às 20:3"));
        assertNotNull(find("60 min ficam guardados"));
        assertNull(find("Usar minutos"));
        find("Ok, voltar").performClick();
        open(HOME);
        pass(31 * 60);
        open(TIKTOK);
        assertNull(screen());
    }

    @Test
    public void focoSoSeCancelaLogoAseguirEAEmergenciaAbre() {
        balance(60);
        BlockerPrefs.focus(svc, 60);
        assertTrue(BlockerPrefs.focus(svc, 0));
        assertEquals(0, BlockerPrefs.focusUntil(sp));
        BlockerPrefs.focus(svc, 60);
        pass(180);
        assertFalse(BlockerPrefs.focus(svc, 0));
        assertFalse(BlockerPrefs.focus(svc, 30));
        assertTrue(BlockerPrefs.focus(svc, 120));
        assertFalse("prolongar não reabre os 2 min", BlockerPrefs.focus(svc, 0));
        open(TIKTOK);
        find("Emergência").performClick();
        open(TIKTOK);
        assertNull(screen());
        pass(5 * 60 + 5);
        assertNotNull(find("Modo foco"));
        sp.edit().putBoolean(BlockerPrefs.ENABLED, false).putLong(BlockerPrefs.FOCUS_UNTIL, 0).commit();
        assertFalse("sem bloqueio ligado não há foco", BlockerPrefs.focus(svc, 60));
    }

    @Test
    public void sairFechaOEcra() {
        open(TIKTOK);
        find("Sair").performClick();
        assertNull(screen());
    }

    @Test
    public void comSaldoContaSoOTempoVisto() {
        balance(10);
        open(TIKTOK);
        assertNull(screen());
        pass(60);
        assertEquals(60, seen(), 3);
        open(HOME);
        long s = seen();
        pass(120);
        assertEquals("fora da app não conta", s, seen());
    }

    @Test
    public void bloqueiaQuandoOSaldoAcaba() {
        balance(0.5);
        open(TIKTOK);
        pass(25);
        assertNull(screen());
        pass(10);
        assertNotNull(find("TikTok bloqueado"));
    }

    @Test
    public void instagramSoBloqueiaOsReels() {
        open(INSTAGRAM, INSTAGRAM + ":id/direct_inbox");
        assertNull(screen());
        open(INSTAGRAM, INSTAGRAM + ":id/clips_viewer_view_pager");
        assertNotNull(find("Reels bloqueados"));
        assertTrue(did(AccessibilityService.GLOBAL_ACTION_BACK));
        assertFalse(did(AccessibilityService.GLOBAL_ACTION_HOME));
    }

    private void browse(String url, boolean typing) {
        String chrome = "com.android.chrome";
        AccessibilityNodeInfo root = AccessibilityNodeInfo.obtain();
        root.setPackageName(chrome);
        if (url != null) {
            AccessibilityNodeInfo n = AccessibilityNodeInfo.obtain();
            n.setPackageName(chrome);
            n.setViewIdResourceName(chrome + ":id/url_bar");
            n.setVisibleToUser(true);
            n.setText(url);
            n.setFocused(typing);
            shadowOf(root).addChild(n);
        }
        ReflectionHelpers.callInstanceMethod(root, "setSealed", ReflectionHelpers.ClassParameter.from(boolean.class, true));
        svc.root = root;
        AccessibilityEvent e = AccessibilityEvent.obtain(AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED);
        e.setPackageName(chrome);
        svc.onAccessibilityEvent(e);
        pass(0.1);
    }

    @Test
    public void tiktokLiteTambemBloqueia() {
        open("com.zhiliaoapp.musically.go");
        assertNotNull(find("TikTok bloqueado"));
    }

    @Test
    public void noBrowserSoComAOpcaoLigada() {
        browse("tiktok.com/@alguem", false);
        assertNull(screen());
        sp.edit().putBoolean(BlockerPrefs.WEB, true).commit();
        browse("tiktok.com", true);
        assertNull("ainda está a escrever", screen());
        browse("google.com/search?q=tiktok.com", false);
        assertNull(screen());
        browse("instagram.com/direct/inbox", false);
        assertNull(screen());
        browse("https://www.tiktok.com/@alguem", false);
        assertNotNull(find("TikTok bloqueado"));
        assertTrue(did(AccessibilityService.GLOBAL_ACTION_BACK));
        assertFalse("não fica preso nessa página", did(AccessibilityService.GLOBAL_ACTION_HOME));
    }

    @Test
    public void noBrowserContaMesmoComABarraEscondida() {
        balance(10);
        sp.edit().putBoolean(BlockerPrefs.WEB, true).commit();
        browse("m.instagram.com/reels/abc", false);
        browse(null, false);
        pass(30);
        assertEquals(30, seen(), 3);
        browse("publico.pt", false);
        long s = seen();
        pass(30);
        assertEquals(s, seen());
    }

    @Test
    public void wifiDeCasaSemInternetContinuaACasa() throws Exception {
        field(HomeNetwork.class, "lastSsid").set(null, "Casa");
        assertEquals(HomeNetwork.YES, HomeNetwork.wifiSays(svc, "Outra\nCasa"));
        assertNotEquals(HomeNetwork.YES, HomeNetwork.wifiSays(svc, "Trabalho"));
    }

    @Test
    public void pausaCalaEsperaEDevolveOSom() {
        balance(10);
        sp.edit().putBoolean(BlockerPrefs.PAUSE, true).commit();
        open(TIKTOK);
        assertNotNull(find("Queres mesmo abrir o TikTok?"));
        assertTrue(muted());
        assertFalse(find("Abrir").isEnabled());
        pass(9);
        assertFalse(find("Abrir").isEnabled());
        pass(1.5);
        assertTrue(find("Abrir").isEnabled());
        assertEquals("a pausa não gasta saldo", 0, seen());
        find("Abrir").performClick();
        assertNull(screen());
        assertFalse(muted());
        pass(30);
        assertNull("não volta a perguntar", screen());
        assertTrue(seen() >= 24);
    }

    @Test
    public void desistirNaPausaSaiEDevolveOSom() {
        balance(10);
        sp.edit().putBoolean(BlockerPrefs.PAUSE, true).commit();
        open(TIKTOK);
        find("Afinal não").performClick();
        assertNull(screen());
        assertFalse(muted());
        assertTrue(did(AccessibilityService.GLOBAL_ACTION_HOME));
        assertEquals(1, sp.getInt(BlockerPrefs.PAUSE_QUIT, 0));
    }

    @Test
    public void sairComOGestoFechaAPausa() {
        balance(10);
        sp.edit().putBoolean(BlockerPrefs.PAUSE, true).commit();
        open(TIKTOK);
        front(HOME);
        pass(3);
        assertNull(screen());
        assertFalse(muted());
    }

    @Test
    public void pausaNaoLigaOSomQueJaEstavaDesligado() {
        audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_MUTE, 0);
        balance(10);
        sp.edit().putBoolean(BlockerPrefs.PAUSE, true).commit();
        open(TIKTOK);
        find("Afinal não").performClick();
        assertTrue(muted());
    }

    @Test
    public void servicoMortoAMeioDaPausaDevolveOSom() {
        balance(10);
        sp.edit().putBoolean(BlockerPrefs.PAUSE, true).commit();
        open(TIKTOK);
        assertTrue(muted());
        ctl.destroy();
        svc = null;
        assertFalse(muted());
    }

    @Test
    public void feriasLivresNaoBloqueiamNemContam() {
        sp.edit().putString(BlockerPrefs.VACATION, "2099-01-01").putBoolean(BlockerPrefs.VACATION_FREE, true).commit();
        open(TIKTOK);
        pass(30);
        assertNull(screen());
        assertEquals(0, seen());
    }

    @Test
    public void feriasSoComecamNoDia() {
        sp.edit().putString(BlockerPrefs.VACATION_FROM, "2098-01-01").putString(BlockerPrefs.VACATION, "2099-01-01").putBoolean(BlockerPrefs.VACATION_FREE, true).commit();
        open(TIKTOK);
        assertNotNull(screen());
    }

    @Test
    public void aNoiteBloqueiaMesmoComSaldoMenosNasFerias() {
        at(Calendar.TUESDAY, 23, 45);
        balance(60);
        sp.edit().putInt(BlockerPrefs.BED, 23 * 60 + 30).putInt(BlockerPrefs.WAKE, 7 * 60).commit();
        open(TIKTOK);
        assertNotNull(find("Hora de dormir"));
        find("Ok, vou dormir").performClick();
        sp.edit().putString(BlockerPrefs.VACATION, "2099-01-01").commit();
        pass(5);
        open(TIKTOK);
        assertNull(screen());
    }

    @Test
    public void aHoraDeDeitarChegaAMeioDoVideo() {
        at(Calendar.TUESDAY, 23, 29);
        balance(60);
        sp.edit().putInt(BlockerPrefs.BED, 23 * 60 + 30).putInt(BlockerPrefs.WAKE, 7 * 60).commit();
        open(TIKTOK);
        assertNull(screen());
        pass(70);
        assertNotNull(find("Hora de dormir"));
    }

    @Test
    public void desbloqueioDeTesteAcabaSozinho() {
        BlockerPrefs.testUnlock(svc, 1);
        open(TIKTOK);
        assertNull(screen());
        pass(62);
        assertNotNull(find("TikTok bloqueado"));
    }

    @Test
    public void emergenciaDaCincoMinutosUmaVezPorDia() {
        open(TIKTOK);
        find("Emergência").performClick();
        assertNull(screen());
        open(TIKTOK);
        pass(200);
        assertNull(screen());
        pass(105);
        assertNotNull(find("TikTok bloqueado"));
        assertNull(find("Emergência"));
    }

    @SuppressWarnings("deprecation")
    private void wifi(boolean enabled, String ssid) {
        shadowOf(svc.getApplication()).grantPermissions(android.Manifest.permission.ACCESS_FINE_LOCATION);
        WifiManager wm = svc.getApplicationContext().getSystemService(WifiManager.class);
        shadowOf(wm).setWifiState(enabled ? WifiManager.WIFI_STATE_ENABLED : WifiManager.WIFI_STATE_DISABLED);
        ConnectivityManager cm = svc.getSystemService(ConnectivityManager.class);
        NetworkCapabilities caps = ShadowNetworkCapabilities.newInstance();
        if (ssid != null) {
            shadowOf(caps).addTransportType(NetworkCapabilities.TRANSPORT_WIFI);
            shadowOf(wm.getConnectionInfo()).setSSID(ssid);
        }
        shadowOf(cm).setNetworkCapabilities(cm.getActiveNetwork(), caps);
        sp.edit().putString(BlockerPrefs.WHERE, "home").putString(BlockerPrefs.HOME_SSID, "Casa Sala\nCasa Quarto").commit();
    }

    @Test
    public void bloqueiaEmQualquerWifiDeCasa() {
        wifi(true, "Casa Quarto");
        open(TIKTOK);
        assertNotNull(screen());
    }

    @Test
    public void noutroWifiNaoBloqueiaNemConta() {
        wifi(true, "Cafe");
        balance(10);
        open(TIKTOK);
        pass(30);
        assertNull(screen());
        assertEquals(0, seen());
    }

    @Test
    public void semRedeComWifiLigadoEstaFora() {
        wifi(true, null);
        open(TIKTOK);
        assertNull(screen());
    }

    @Test
    public void comWifiDesligadoMandaOHorario() {
        wifi(false, null);
        open(TIKTOK);
        assertNotNull("segunda às 20 h está em casa", screen());
        find("Sair").performClick();
        at(Calendar.TUESDAY, 12, 0);
        open(TIKTOK);
        assertNull("terça ao meio-dia está fora", screen());
        at(Calendar.SATURDAY, 12, 0);
        open(TIKTOK);
        assertNotNull("sábado está em casa", screen());
    }

    @Test
    public void naoTapaABombadoAberta() {
        MainActivity.inFront = true;
        open(TIKTOK);
        assertNull(screen());
    }
}
