package pt.bombado.app;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.TextView;

/** Pastilha pequena no canto do ecrã com o saldo a descer enquanto se vê TikTok ou Reels. Não apanha toques. */
class MeterBubble {
    private final WindowManager wm;
    private final TextView view;
    private boolean shown;

    MeterBubble(Context c) {
        wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        view = new TextView(c);
        view.setTextColor(0xFF0B0D10);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        int px = dp(c, 10), py = dp(c, 5);
        view.setPadding(px, py, px, py);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xE6C6FF3D);
        bg.setCornerRadius(dp(c, 99));
        view.setBackground(bg);
    }

    private static int dp(Context c, int v) {
        return Math.round(v * c.getResources().getDisplayMetrics().density);
    }

    /** Mostra (ou atualiza) o tempo que sobra. */
    void show(long leftMs) {
        long s = Math.max(0, leftMs / 1000);
        String t = s >= 3600 ? (s / 3600) + "h" + String.format("%02d", (s % 3600) / 60) : (s / 60) + ":" + String.format("%02d", s % 60);
        view.setText("⏱ " + t);
        ((GradientDrawable) view.getBackground()).setColor(s < 60 ? 0xE6FF4D4D : 0xE6C6FF3D);
        if (shown) return;
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.END;
        lp.x = dp(view.getContext(), 12);
        lp.y = dp(view.getContext(), 44);
        try {
            wm.addView(view, lp);
            shown = true;
        } catch (RuntimeException ignored) {
        }
    }

    void hide() {
        if (!shown) return;
        try {
            wm.removeView(view);
        } catch (RuntimeException ignored) {
        }
        shown = false;
    }
}
