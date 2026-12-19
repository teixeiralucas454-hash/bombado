package pt.bombado.app;

import android.speech.tts.TextToSpeech;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/** Voz do treino: a WebView do Android não tem speechSynthesis, por isso usa o motor de voz do sistema. */
@CapacitorPlugin(name = "Voice")
public class VoicePlugin extends Plugin {
    private TextToSpeech tts;
    private boolean ready;

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            if (status != TextToSpeech.SUCCESS) return;
            int r = tts.setLanguage(new Locale("pt", "PT"));
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(new Locale("pt"));
            tts.setSpeechRate(1.1f);
            ready = true;
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (ready) tts.speak(call.getString("text", ""), TextToSpeech.QUEUE_FLUSH, null, "bombado");
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) tts.shutdown();
    }
}
