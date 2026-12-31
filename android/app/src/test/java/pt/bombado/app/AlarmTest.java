package pt.bombado.app;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Application;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Looper;
import android.os.SystemClock;
import java.lang.reflect.Field;
import java.time.Duration;
import java.util.Calendar;
import java.util.function.LongSupplier;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;
import org.robolectric.shadows.ShadowMediaPlayer;

/** O despertador verdadeiro: marcar, tocar, calar, adiar, confirmar e voltar depois de reiniciar. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class AlarmTest {
    private Application app;
    private SharedPreferences sp;
    private AudioManager audio;
    private ServiceController<AlarmService> ctl;

    @Before
    public void setUp() {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(1_800_000_000_000L);
        while (c.get(Calendar.DAY_OF_WEEK) != Calendar.MONDAY) c.add(Calendar.DAY_OF_YEAR, 1);
        c.set(Calendar.HOUR_OF_DAY, 7);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        long base = c.getTimeInMillis() - SystemClock.uptimeMillis();
        Now.source = () -> base + SystemClock.uptimeMillis();
        ShadowMediaPlayer.setMediaInfoProvider((src) -> new ShadowMediaPlayer.MediaInfo(5000, 0));
        app = RuntimeEnvironment.getApplication();
        ShadowAlarmManager.setCanScheduleExactAlarms(true);
        sp = Alarms.prefs(app);
        audio = app.getSystemService(AudioManager.class);
        audio.setStreamVolume(AudioManager.STREAM_ALARM, 2, 0);
        MainActivity.inFront = false;
    }

    @After
    public void tearDown() {
        AlarmService.stop(app);
        if (ctl != null) ctl.destroy();
        Now.source = System::currentTimeMillis;
    }

    private void list(String json) {
        sp.edit().putString(Alarms.LIST, json).commit();
        Alarms.schedule(app);
    }

    private void send(String action) {
        new AlarmReceiver().onReceive(app, new Intent(action));
    }

    /** Minutos até ao toque marcado para esta ação, ou -1. */
    private long due(String action) {
        for (ShadowAlarmManager.ScheduledAlarm a : shadowOf(app.getSystemService(AlarmManager.class)).getScheduledAlarms())
            if (action.equals(shadowOf(a.operation).getSavedIntent().getAction())) return Math.round((a.triggerAtTime - Now.ms()) / 60_000.0);
        return -1;
    }

    /** O Android simulado regista o pedido de arranque, mas não corre o serviço: corre-se aqui. */
    private void startService() {
        Intent i = shadowOf(app).getNextStartedService();
        assertNotNull("pediu o serviço", i);
        if (ctl != null) ctl.destroy();
        ctl = Robolectric.buildService(AlarmService.class, i).create().startCommand(0, 1);
        pass(0.1);
    }

    private void ring() {
        send(Alarms.ACTION_RING);
        startService();
    }

    private MediaPlayer player() {
        try {
            Field f = AlarmService.class.getDeclaredField("player");
            f.setAccessible(true);
            return (MediaPlayer) f.get(ctl.get());
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private void pass(double seconds) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis((long) (seconds * 1000)));
    }

    private int volume() {
        return audio.getStreamVolume(AudioManager.STREAM_ALARM);
    }

    private static final String ONCE = "[{\"id\":1,\"on\":true,\"minutes\":450,\"days\":\"\",\"reps\":5}]";
    private static final String DAILY = "[{\"id\":1,\"on\":true,\"minutes\":450,\"days\":\"1,2\",\"reps\":5}]";

    @Test
    public void marcaOProximo() {
        list(ONCE);
        assertEquals(30, due(Alarms.ACTION_RING));
        list("[{\"id\":1,\"on\":false,\"minutes\":450,\"days\":\"\"}]");
        assertEquals(-1, due(Alarms.ACTION_RING));
    }

    @Test
    public void sonecaTocaUmaVezESobreviveAReiniciar() {
        list(DAILY);
        Alarms.nap(app, 20);
        assertEquals(20, due(Alarms.ACTION_NAP));
        assertEquals("não mexe no despertador", 30, due(Alarms.ACTION_RING));
        Alarms.cancel(app, Alarms.ACTION_NAP);
        send(Intent.ACTION_BOOT_COMPLETED);
        assertEquals(20, due(Alarms.ACTION_NAP));
        pass(20 * 60);
        send(Alarms.ACTION_NAP);
        startService();
        assertTrue(player().isPlaying());
        assertTrue(sp.getBoolean(Alarms.NAP, false));
        AlarmService.done(app);
        assertFalse(AlarmService.ringing);
        assertFalse(sp.getBoolean(Alarms.NAP, false));
        assertTrue("fica para a app registar", sp.getLong(Alarms.NAP_AT, 0) > 0);
        Alarms.cancel(app, Alarms.ACTION_NAP);
        send(Intent.ACTION_BOOT_COMPLETED);
        assertEquals("não volta a tocar", -1, due(Alarms.ACTION_NAP));
        Alarms.nap(app, 0);
        assertEquals(0, sp.getLong(Alarms.NAP_AT, 0));
    }

    @Test
    public void sonecaCanceladaNaoToca() {
        Alarms.nap(app, 20);
        Alarms.nap(app, 0);
        assertEquals(-1, due(Alarms.ACTION_NAP));
        send(Intent.ACTION_BOOT_COMPLETED);
        assertEquals(-1, due(Alarms.ACTION_NAP));
    }

    @Test
    public void tocaAltoECalaSeDeVez() {
        list(ONCE);
        pass(30 * 60);
        ring();
        assertTrue(AlarmService.ringing);
        assertTrue(player().isPlaying());
        assertTrue(volume() >= Math.round(audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) * 0.85f));
        assertTrue("toque de reserva", due(Alarms.ACTION_REVIVE) >= 0);
        AlarmService.done(app);
        assertFalse(AlarmService.ringing);
        assertNull(player());
        assertEquals("devolve o volume", 2, volume());
        assertEquals(-1, due(Alarms.ACTION_REVIVE));
        pass(300);
        assertFalse(AlarmService.ringing);
        send(Alarms.ACTION_REVIVE);
        shadowOf(app).clearStartedServices();
        assertFalse(Alarms.shouldRing(app));
    }

    @Test
    public void calaSeAPartirDeOutraThread() throws Exception {
        list(ONCE);
        ring();
        Thread t = new Thread(() -> AlarmService.done(app));
        t.start();
        t.join(5000);
        assertFalse(t.isAlive());
        assertFalse(AlarmService.ringing);
        assertNull(player());
        pass(60);
        assertFalse(AlarmService.ringing);
    }

    @Test
    public void silencioDasFlexoesExpira() {
        list(ONCE);
        ring();
        audio.setStreamVolume(AudioManager.STREAM_ALARM, 1, 0);
        AlarmService.quiet(8000);
        pass(5);
        assertEquals("calado enquanto treina", 1, volume());
        pass(6);
        assertTrue("volta alto se parar", volume() > 1);
    }

    @Test
    public void silencioTotalELogo() {
        list(ONCE);
        ring();
        AlarmService.quiet(90_000);
        pass(0.05); // sem esperar pelo segundo seguinte
        assertEquals(0f, shadowOf(player()).getLeftVolume(), 0f);
        pass(85);
        assertEquals("calado o tempo todo da frase", 0f, shadowOf(player()).getLeftVolume(), 0f);
        pass(7);
        assertEquals(1f, shadowOf(player()).getLeftVolume(), 0f);
    }

    @Test
    public void umaVezQuePassouSemTocarNaoFicaParaAmanha() {
        list(ONCE);
        pass(3 * 3600); // app parada à força: ninguém entregou o toque
        Alarms.schedule(app);
        assertEquals(-1, due(Alarms.ACTION_RING));
        assertFalse(Alarms.find(sp, 1).optBoolean("on"));
    }

    @Test
    public void abrirAAppMesmoAHoraNaoPerdeOAlarme() {
        list(ONCE);
        pass(30 * 60 + 2);
        Alarms.schedule(app);
        assertEquals("ainda toca, já a seguir", 0, due(Alarms.ACTION_RING));
        ring();
        assertTrue(AlarmService.ringing);
        assertEquals("uma vez só", -1, due(Alarms.ACTION_RING));
    }

    @Test
    public void feriasCalamOsDaSemanaEDeixamOsDeUmaVez() {
        list(DAILY); // segunda e terça; hoje é segunda
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT);
        String until = f.format(new java.util.Date(Now.ms() + 3 * 86_400_000L));
        Alarms.away(app, "", until);
        assertEquals("só na segunda seguinte", 7 * 24 * 60 + 30, due(Alarms.ACTION_RING));
        sp.edit().putBoolean(Alarms.AWAY_RING, true).commit();
        Alarms.schedule(app);
        assertEquals("se ele quiser, tocam", 30, due(Alarms.ACTION_RING));
        sp.edit().putBoolean(Alarms.AWAY_RING, false).commit();
        list(ONCE);
        assertEquals(30, due(Alarms.ACTION_RING));
        list(DAILY);
        Alarms.away(app, "", "");
        assertEquals("férias canceladas", 30, due(Alarms.ACTION_RING));
    }

    @Test
    public void dizPorqueToca() {
        list(DAILY);
        ring();
        assertEquals("alarme", sp.getString(Alarms.WHY, ""));
        assertEquals(450, sp.getInt(Alarms.WHY_MIN, 0));
        assertEquals("1,2", sp.getString(Alarms.WHY_DAYS, ""));
    }

    @Test
    public void umaVezDesligaSeEOsDosDiasContinuam() {
        list(ONCE);
        pass(30 * 60);
        ring();
        assertFalse(Alarms.find(sp, 1).optBoolean("on"));
        assertEquals(-1, due(Alarms.ACTION_RING));
        AlarmService.done(app);
        list(DAILY);
        assertEquals("terça às 7:30", 24 * 60, due(Alarms.ACTION_RING));
    }

    @Test
    public void doisAMesmaHoraTocamUmaVez() {
        list("[{\"id\":1,\"on\":true,\"minutes\":450,\"days\":\"\",\"reps\":3},{\"id\":2,\"on\":true,\"minutes\":450,\"days\":\"\",\"reps\":5}]");
        pass(30 * 60);
        ring();
        assertEquals("o segundo não fica para amanhã", -1, due(Alarms.ACTION_RING));
    }

    @Test
    public void reiniciarOTelemovel() {
        list(DAILY);
        app.getSystemService(AlarmManager.class).cancelAll();
        assertEquals(-1, due(Alarms.ACTION_RING));
        send(Intent.ACTION_LOCKED_BOOT_COMPLETED);
        assertEquals(30, due(Alarms.ACTION_RING));
        ring();
        app.getSystemService(AlarmManager.class).cancelAll();
        send(Intent.ACTION_LOCKED_BOOT_COMPLETED);
        assertTrue("a tocar quando reiniciou: continua", due(Alarms.ACTION_REVIVE) >= 0);
    }

    @Test
    public void adiarVoltaEAcaba() {
        sp.edit().putInt(Alarms.SNOOZES, 1).commit();
        list(ONCE);
        ring();
        assertTrue(AlarmService.snooze(app));
        assertFalse(AlarmService.ringing);
        assertEquals(5, due(Alarms.ACTION_SNOOZE));
        pass(300);
        send(Alarms.ACTION_SNOOZE);
        startService();
        assertTrue(AlarmService.ringing);
        assertEquals("as mesmas flexões", 5, sp.getInt(Alarms.REPS_NOW, 0));
        assertFalse("só dava uma vez", AlarmService.snooze(app));
        assertTrue(AlarmService.ringing);
    }

    @Test
    public void reiniciarDepoisDeAdiarNaoPerdeOAlarme() {
        sp.edit().putInt(Alarms.SNOOZES, 1).commit();
        list(ONCE);
        ring();
        AlarmService.snooze(app);
        pass(60);
        app.getSystemService(AlarmManager.class).cancelAll();
        send(Intent.ACTION_LOCKED_BOOT_COMPLETED);
        assertEquals(4, due(Alarms.ACTION_SNOOZE));
        // Desligado mais tempo do que os 5 min: toca logo que arranca, e uma vez só.
        pass(290);
        app.getSystemService(AlarmManager.class).cancelAll();
        send(Intent.ACTION_LOCKED_BOOT_COMPLETED);
        assertEquals(0, due(Alarms.ACTION_SNOOZE));
        send(Alarms.ACTION_SNOOZE);
        startService();
        AlarmService.done(app);
        app.getSystemService(AlarmManager.class).cancelAll();
        send(Intent.ACTION_BOOT_COMPLETED);
        assertEquals(-1, due(Alarms.ACTION_SNOOZE));
    }

    @Test
    public void confirmarQueAcordou() {
        sp.edit().putBoolean(Alarms.CHECK, true).commit();
        list(ONCE);
        ring();
        AlarmService.done(app);
        assertEquals(5, due(Alarms.ACTION_CHECK));
        pass(300);
        send(Alarms.ACTION_CHECK);
        assertEquals(3, due(Alarms.ACTION_ASLEEP));
        send(Alarms.ACTION_AWAKE);
        assertEquals(-1, due(Alarms.ACTION_ASLEEP));
        send(Alarms.ACTION_ASLEEP); // sem resposta
        startService();
        assertTrue(AlarmService.ringing);
    }

    @Test
    public void paraAoFimDe45Minutos() {
        list(ONCE);
        ring();
        LongSupplier before = Now.source;
        Now.source = () -> before.getAsLong() + 46 * 60_000L;
        pass(2);
        assertFalse(AlarmService.ringing);
        assertNull(player());
    }

    @Test
    public void aReiniciarAHoraDoAlarmeTocaNaMesma() {
        list("[{\"id\":1,\"on\":true,\"minutes\":450,\"days\":\"\",\"reps\":4}]");
        pass(35 * 60); // desligado das 7:29 às 7:35: ninguém entregou o toque
        send(Intent.ACTION_LOCKED_BOOT_COMPLETED);
        assertTrue(Alarms.shouldRing(app));
        assertEquals(4, sp.getInt(Alarms.REPS_NOW, 0));
        assertEquals(0, due(Alarms.ACTION_REVIVE));
        AlarmService.stop(app);
        send(Intent.ACTION_BOOT_COMPLETED);
        assertFalse("não toca duas vezes", Alarms.shouldRing(app));
    }

    @Test
    public void ligadoHorasDepoisJaNaoToca() {
        list("[{\"id\":1,\"on\":true,\"minutes\":450,\"days\":\"1,2,3,4,5\",\"reps\":4}]");
        pass(3 * 3600);
        send(Intent.ACTION_BOOT_COMPLETED);
        assertFalse(Alarms.shouldRing(app));
        assertTrue(due(Alarms.ACTION_RING) > 0);
    }

    @Test
    public void servicoMortoAMeioDevolveOVolumeDele() {
        list("[{\"id\":1,\"on\":true,\"minutes\":450,\"days\":\"1\",\"reps\":3}]");
        sp.edit().putInt(Alarms.USER_VOLUME, 1).commit(); // o que ficou do serviço que morreu
        ring();
        AlarmService.stop(app);
        assertEquals(1, audio.getStreamVolume(AudioManager.STREAM_ALARM));
        assertFalse(sp.contains(Alarms.USER_VOLUME));
    }
}
