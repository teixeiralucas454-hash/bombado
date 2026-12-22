package pt.bombado.app;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Ecrã de bloqueio desenhado pelo próprio serviço de acessibilidade (TYPE_ACCESSIBILITY_OVERLAY).
 * Fica sempre por cima do TikTok/Instagram, sem depender de o Android deixar abrir a app em segundo plano
 * (depois de carregar em "Início" o Android atrasa a abertura de apps uns 5 s, e era por isso que a Bombado se "escondia").
 */
final class BlockOverlay {
    private static final int BG = Color.parseColor("#F20B0D10");
    private static final int ACC = Color.parseColor("#C6FF3D");
    private static final int CARD = Color.parseColor("#1B2027");
    private static final int MUTED = Color.parseColor("#9AA4B2");

    private final AccessibilityService svc;
    private View view;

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
        b.setTextColor(primary ? Color.parseColor("#0B0D10") : Color.WHITE);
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
        boolean emergencyLeft = !night && !HomeNetwork.today().equals(sp.getString(BlockerPrefs.EMERG_DAY, ""))
            && !sp.getBoolean(BlockerPrefs.STRICT, false);

        LinearLayout box = new LinearLayout(svc);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(BG);
        box.setPadding(dp(28), dp(48), dp(28), dp(48));
        box.addView(text(night ? "Hora de dormir" : what + (what.endsWith("s") ? " bloqueados" : " bloqueado"), 26, Color.WHITE, true));
        box.addView(text(
            night
                ? "Dormir bem é o que faz o músculo crescer. Amanhã os reels voltam."
                : balance > 0
                    ? "Tens " + balance + " min ganhos a treinar."
                    : "O saldo acabou. Faz uma série agora: cada rep bem feita vale minutos e a app volta a abrir.",
            16, MUTED, false));
        if (night) {
            box.addView(button("Ok, vou dormir", true, v -> exit()));
        } else {
            box.addView(button(balance > 0 ? "Usar minutos" : "Fazer uma série agora", true, v -> openApp(what)));
            if (balance > 0) box.addView(button("Treinar para ganhar mais", false, v -> openApp(what)));
            if (emergencyLeft) box.addView(button("Emergência: 5 min (1× por dia)", false, v -> emergency(sp)));
            box.addView(button("Sair", false, v -> exit()));
        }

        if (BlockerPrefs.TEST_PHASE) box.addView(button("Fase de testes: abrir 30 min", false, v -> {
            BlockerPrefs.testUnlock(svc, 30);
            hide();
        }));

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
        } catch (RuntimeException e) {
            view = null;
        }
    }

    void hide() {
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

    private void emergency(SharedPreferences sp) {
        sp.edit()
            .putLong(BlockerPrefs.EMERG_UNTIL, System.currentTimeMillis() + 5 * 60_000L)
            .putString(BlockerPrefs.EMERG_DAY, HomeNetwork.today())
            .apply();
        hide();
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
