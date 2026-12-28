package pt.bombado.app;

import static org.junit.Assert.*;

import android.content.SharedPreferences;
import java.util.Calendar;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** O widget não pode dizer "feito" no dia seguinte só porque a app não foi aberta. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class TodayWidgetTest {
    private SharedPreferences sp;

    private static void on(int d) {
        Calendar c = Calendar.getInstance();
        c.set(2027, Calendar.JANUARY, d, 0, 5, 0);
        long ms = c.getTimeInMillis();
        Now.source = () -> ms;
    }

    @Before
    public void setUp() {
        sp = BlockerPrefs.get(RuntimeEnvironment.getApplication());
        sp.edit().putString(BlockerPrefs.WIDGET_DAYS, "[{\"day\":\"2027-01-04\",\"title\":\"Treino de hoje feito\",\"line\":\"a\"},{\"day\":\"2027-01-05\",\"title\":\"Hoje: Puxar\",\"line\":\"b\"}]").commit();
    }

    @After
    public void tearDown() {
        Now.source = System::currentTimeMillis;
    }

    @Test
    public void mudaSozinhoAMeiaNoite() {
        on(4);
        assertEquals("Treino de hoje feito", TodayWidget.text(sp)[0]);
        on(5);
        assertEquals("Hoje: Puxar", TodayWidget.text(sp)[0]);
    }

    @Test
    public void semTextoParaHojeConvidaAAbrir() {
        on(20);
        assertEquals("Bombado", TodayWidget.text(sp)[0]);
        sp.edit().putString(BlockerPrefs.WIDGET_DAYS, "estragado").commit();
        assertEquals("Bombado", TodayWidget.text(sp)[0]);
    }

    @Test
    public void oTextoDaVersaoAntigaContinuaAAparecer() {
        sp.edit().remove(BlockerPrefs.WIDGET_DAYS).putString(BlockerPrefs.WIDGET_TITLE, "Hoje: Pernas").commit();
        assertEquals("Hoje: Pernas", TodayWidget.text(sp)[0]);
    }
}
