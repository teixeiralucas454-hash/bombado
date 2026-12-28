package pt.bombado.app;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.function.BooleanSupplier;

/**
 * Ecrã de bloqueio desenhado pelo próprio serviço de acessibilidade (TYPE_ACCESSIBILITY_OVERLAY).
 * Fica sempre por cima do TikTok/Instagram, sem depender de o Android deixar abrir a app em segundo plano
 * (depois de carregar em "Início" o Android atrasa a abertura de apps uns 5 s, e era por isso que a Bombado se "escondia").
 */
final class BlockOverlay {
    private static final int BG = Color.parseColor("#F51C1E22");
    private static final int ACC = Color.parseColor("#F4F2ED");
    private static final int CARD = Color.parseColor("#33373D");
    private static final int MUTED = Color.parseColor("#A9ADB5");

    private final AccessibilityService svc;
    private View view;
    private static final int PAUSE_SEC = 10;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private Runnable pauseTick;

    BlockOverlay(AccessibilityService svc) {
        this.svc = svc;
    }

    boolean showing() {
        return view != null;
    }

    private int dp(float v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, svc.getResources().getDisplayMetrics());
    }

    private TextView text(String s, float sp, int color, boolean bold) {
        TextView t = new TextView(svc);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = dp(12);
        t.setLayoutParams(lp);
        return t;
    }

    private Button button(String s, boolean primary, View.OnClickListener l) {
        Button b = new Button(svc);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextColor(primary ? Color.parseColor("#1C1E22") : Color.WHITE);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(primary ? ACC : CARD);
        b.setBackground(bg);
        b.setPadding(dp(16), dp(14), dp(16), dp(14));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        b.setLayoutParams(lp);
        b.setOnClickListener(l);
        return b;
    }

    /** Mostra o bloqueio. night = hora de dormir (sem minutos nem emergência). */
    void show(String what, boolean night) {
        if (view != null) return;
        SharedPreferences sp = BlockerPrefs.get(svc);
        int balance = (int) Math.max(0, (sp.getLong(BlockerPrefs.BALANCE_MS, 0) - sp.getLong(BlockerPrefs.METER_MS, 0)) / 60_000);
        boolean emergencyLeft = !night && BlockerPrefs.emergencyLeft(sp);

        long focus = night ? 0 : BlockerPrefs.focusUntil(sp);

        LinearLayout box = new LinearLayout(svc);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(BG);
        box.setPadding(dp(28), dp(48), dp(28), dp(48));
        box.addView(text(night ? "Hora de dormir" : focus > 0 ? "Modo foco até às " + new java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(new java.util.Date(focus)) : what + (what.endsWith("s") ? " bloqueados" : " bloqueado"), 26, Color.WHITE, true));
        box.addView(text(
            night
                ? "Dormir bem é o que faz o músculo crescer. Amanhã os reels voltam."
                : focus > 0
                ? "Fechaste isto tu, para fazeres outra coisa." + (balance > 0 ? " Os teus " + balance + " min ficam guardados." : "")
                : balance > 0
                    ? "Tens " + balance + " min ganhos a treinar."
                    : "O saldo acabou. Faz uma série agora: cada rep bem feita vale minutos e a app volta a abrir.",
            16, MUTED, false));
        if (night) {
            box.addView(button("Ok, vou dormir", true, v -> exit()));
        } else if (focus > 0) {
            box.addView(button("Ok, voltar", true, v -> exit()));
            if (emergencyLeft) box.addView(emergencyButton());
        } else {
            box.addView(button(balance > 0 ? "Usar minutos" : "Fazer uma série agora", true, v -> openApp(what)));
            if (balance > 0) box.addView(button("Treinar para ganhar mais", false, v -> openApp(what)));
            if (emergencyLeft) box.addView(emergencyButton());
            box.addView(button("Sair", false, v -> exit()));
        }

        if (BlockerPrefs.TEST_PHASE) box.addView(button("Fase de testes: abrir 30 min", false, v -> {
            BlockerPrefs.testUnlock(svc, 30);
            hide();
        }));

        attach(box);
    }

    private Button emergencyButton() {
        return button("Emergência: 5 min (1× por dia)", false, v -> {
            BlockerPrefs.emergency(svc);
            hide();
        });
    }

    private boolean attach(View box) {
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.CENTER;
        try {
            svc.getSystemService(WindowManager.class).addView(box, lp);
            view = box;
            return true;
        } catch (RuntimeException e) {
            view = null;
            return false;
        }
    }

    /**
     * Pausa antes de abrir: 10 s com o vídeo tapado e sem som, e só depois o botão de abrir.
     * still diz se ele ainda está na app; se saiu, a pausa vai-se embora sozinha.
     */
    boolean showPause(String what, int minutes, Runnable go, Runnable quit, BooleanSupplier still) {
        if (view != null) return false;
        LinearLayout box = new LinearLayout(svc);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#1C1E22"));
        box.setPadding(dp(28), dp(48), dp(28), dp(48));
        TextView count = text(String.valueOf(PAUSE_SEC), 72, ACC, true);
        box.addView(count);
        box.addView(text("Queres mesmo abrir " + (what.endsWith("s") ? "os " : "o ") + what + "?", 26, Color.WHITE, true));
        box.addView(text("Tens " + minutes + " min. Se não abrires, ficam guardados.", 16, MUTED, false));
        box.addView(button("Afinal não", true, v -> {
            hide();
            quit.run();
        }));
        Button open = button("Abrir", false, v -> {
            hide();
            go.run();
        });
        open.setEnabled(false);
        open.setAlpha(0.4f);
        box.addView(open);
        if (!attach(box)) return false;
        mute();
        pauseTick = new Runnable() {
            int left = PAUSE_SEC, gone = 0;
            @Override public void run() {
                if (view != box) return;
                boolean here = true;
                try {
                    here = still.getAsBoolean();
                } catch (RuntimeException ignored) {
                    // não deu para ler o ecrã: fica
                }
                gone = here ? 0 : gone + 1; // duas vezes seguidas, para não piscar numa transição
                if (gone >= 2) {
                    hide();
                    return;
                }
                if (left > 0 && --left == 0) {
                    open.setEnabled(true);
                    open.setAlpha(1f);
                }
                count.setText(left > 0 ? String.valueOf(left) : "Decide");
                clock.postDelayed(this, 1000);
            }
        };
        clock.postDelayed(pauseTick, 1000);
        return true;
    }

    /** Cala o vídeo por baixo da pausa. Se o som já estava desligado, não mexe. */
    private void mute() {
        try {
            AudioManager am = svc.getSystemService(AudioManager.class);
            if (am.isStreamMute(AudioManager.STREAM_MUSIC)) return;
            BlockerPrefs.get(svc).edit().putBoolean(BlockerPrefs.MUTED, true).commit();
            am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_MUTE, 0);
        } catch (RuntimeException e) {
            BlockerPrefs.log(svc, "calar: " + e.getClass().getSimpleName());
        }
    }

    void unmute() {
        SharedPreferences sp = BlockerPrefs.get(svc);
        if (!sp.getBoolean(BlockerPrefs.MUTED, false)) return;
        try {
            svc.getSystemService(AudioManager.class).adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_UNMUTE, 0);
            sp.edit().putBoolean(BlockerPrefs.MUTED, false).apply();
        } catch (RuntimeException e) {
            BlockerPrefs.log(svc, "som: " + e.getClass().getSimpleName());
        }
    }

    void hide() {
        if (pauseTick != null) clock.removeCallbacks(pauseTick);
        pauseTick = null;
        unmute();
        if (view == null) return;
        try {
            svc.getSystemService(WindowManager.class).removeView(view);
        } catch (RuntimeException ignored) {
            // já tinha saído
        }
        view = null;
    }

    private void exit() {
        hide();
        svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME);
    }

    /** Abre a Bombado no ecrã de desbloqueio. Um toque do utilizador numa janela visível pode abrir apps. */
    private void openApp(String what) {
        Intent i = new Intent(svc, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        i.putExtra("blocked", what);
        try {
            svc.startActivity(i); // primeiro abre (a janela ainda está visível), depois esconde
        } catch (RuntimeException e) {
            BlockerPrefs.log(svc, "abrir app: " + e.getClass().getSimpleName());
        } finally {
            hide();
        }
    }
}
