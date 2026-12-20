package pt.bombado.app;

import android.content.SharedPreferences;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Voz do treino: a WebView do Android não tem speechSynthesis, por isso usa o motor de voz do sistema.
 * Escolhe sozinha a voz portuguesa mais natural instalada (qualidade mais alta, de preferência pt-PT e local),
 * e deixa escolher outra nas Definições.
 */
@CapacitorPlugin(name = "Voice")
public class VoicePlugin extends Plugin {
    private static final String PREF = "voiceName";
    private TextToSpeech tts;
    private boolean ready;

    private SharedPreferences prefs() {
        return BlockerPrefs.get(getContext());
    }

    private List<Voice> portuguese() {
        List<Voice> out = new ArrayList<>();
        try {
            for (Voice v : tts.getVoices()) {
                if (v.getLocale() != null && "pt".equals(v.getLocale().getLanguage())
                    && (v.getFeatures() == null || !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) out.add(v);
            }
        } catch (RuntimeException ignored) {
            // motor de voz sem lista de vozes
        }
        return out;
    }

    /** Pontuação: qualidade, pt-PT antes de pt-BR, local antes de precisar de internet. */
    private static int score(Voice v) {
        int s = v.getQuality();
        if ("PT".equals(v.getLocale().getCountry())) s += 150;
        if (!v.isNetworkConnectionRequired()) s += 60;
        return s;
    }

    private void apply() {
        String want = prefs().getString(PREF, null);
        Voice best = null;
        for (Voice v : portuguese()) {
            if (v.getName().equals(want)) {
                best = v;
                break;
            }
            if (best == null || score(v) > score(best)) best = v;
        }
        if (best != null) tts.setVoice(best);
        else {
            int r = tts.setLanguage(new Locale("pt", "PT"));
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(new Locale("pt"));
        }
        // Um pouco mais lento e com tom natural soa menos a robô.
        tts.setSpeechRate(1.0f);
        tts.setPitch(1.0f);
    }

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            if (status != TextToSpeech.SUCCESS) return;
            apply();
            ready = true;
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (ready) tts.speak(call.getString("text", ""), call.getBoolean("queue", false) ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH, null, "bombado");
        call.resolve();
    }

    /** Vozes portuguesas instaladas, a melhor primeiro. */
    @PluginMethod
    public void voices(PluginCall call) {
        JSArray arr = new JSArray();
        if (ready) {
            List<Voice> vs = portuguese();
            vs.sort((a, b) -> score(b) - score(a));
            int n = 1;
            for (Voice v : vs) {
                JSObject o = new JSObject();
                o.put("name", v.getName());
                o.put("label", "Voz " + n++ + " (" + ("PT".equals(v.getLocale().getCountry()) ? "Portugal" : "Brasil") + (v.isNetworkConnectionRequired() ? ", online" : "") + ")");
                arr.put(o);
            }
        }
        JSObject r = new JSObject();
        r.put("voices", arr);
        r.put("current", ready && tts.getVoice() != null ? tts.getVoice().getName() : null);
        call.resolve(r);
    }

    @PluginMethod
    public void setVoice(PluginCall call) {
        prefs().edit().putString(PREF, call.getString("name")).apply();
        if (ready) apply();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) tts.shutdown();
    }
}
