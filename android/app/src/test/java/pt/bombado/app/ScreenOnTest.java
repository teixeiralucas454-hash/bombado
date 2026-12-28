package pt.bombado.app;

import static org.junit.Assert.*;

import android.view.WindowManager;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** O ecrã não se pode apagar a meio de um treino, nem ficar ligado depois. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class ScreenOnTest {
    private final MainActivity a = Robolectric.buildActivity(MainActivity.class).get();

    private boolean on() {
        return (a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0;
    }

    @After
    public void tearDown() {
        MainActivity.training(null, false);
    }

    @Test
    public void ficaLigadoSoDuranteOTreino() {
        assertFalse(on());
        MainActivity.training(a, true);
        assertTrue(on());
        MainActivity.training(a, false);
        assertFalse(on());
    }

    @Test
    public void calarODespertadorNaoApagaOEcraDoTreino() {
        MainActivity.training(a, true);
        a.overLock(true);
        a.overLock(false); // também é o que acontece ao voltar do Spotify
        assertTrue(on());
        MainActivity.training(a, false);
        assertFalse(on());
    }

    @Test
    public void oDespertadorMantemOLigadoSemTreino() {
        a.overLock(true);
        MainActivity.training(a, false);
        assertTrue(on());
        a.overLock(false);
        assertFalse(on());
    }
}
