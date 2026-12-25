package pt.bombado.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.widget.TextView;

/** Pastilha pequena com o saldo a descer enquanto se vê TikTok ou Reels. Arrasta-se com o dedo e fica onde a deixarem. */
class MeterBubble {
    private final Context c;
    private final WindowManager wm;
    private final TextView view;
    private WindowManager.LayoutParams lp;
    private boolean shown;
    private float downX, downY;
    private int fromX, fromY;

    @SuppressLint("ClickableViewAccessibility")
    MeterBubble(Context c) {
        this.c = c;
        wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        view = new TextView(c);
        view.setTextColor(0xFF0B0D10);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        view.setTypeface(Typeface.DEFAULT_BOLD);
        int px = dp(12), py = dp(8);
        view.setPadding(px, py, px, py);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xE6C6FF3D);
        bg.setCornerRadius(dp(99));
        view.setBackground(bg);
        view.setOnTouchListener((v, e) -> {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX();
                    downY = e.getRawY();
                    fromX = lp.x;
                    fromY = lp.y;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    place(fromX - Math.round(e.getRawX() - downX), fromY + Math.round(e.getRawY() - downY)); // x conta a partir da direita
                    move();
                    return true;
                case MotionEvent.ACTION_UP:
                case MotionEvent.ACTION_CANCEL:
                    BlockerPrefs.get(c).edit().putInt(BlockerPrefs.BUBBLE_X, lp.x).putInt(BlockerPrefs.BUBBLE_Y, lp.y).apply();
                    return true;
                default:
                    return false;
            }
        });
    }

    private int dp(int v) {
        return Math.round(v * c.getResources().getDisplayMetrics().density);
    }

    /** Nunca sai do ecrã, mesmo que ele o tenha rodado entretanto. */
    private void place(int x, int y) {
        DisplayMetrics m = new DisplayMetrics();
        wm.getDefaultDisplay().getRealMetrics(m);
        int w = Math.max(view.getWidth(), dp(70)), h = Math.max(view.getHeight(), dp(34));
        lp.x = Math.max(0, Math.min(m.widthPixels - w, x));
        lp.y = Math.max(0, Math.min(m.heightPixels - h, y));
    }

    private void move() {
        try {
            if (shown) wm.updateViewLayout(view, lp);
        } catch (RuntimeException ignored) {
        }
    }

    /** Mostra (ou atualiza) o tempo que sobra. */
    void show(long leftMs) {
        long s = Math.max(0, leftMs / 1000);
        String t = s >= 3600 ? (s / 3600) + "h" + String.format("%02d", (s % 3600) / 60) : (s / 60) + ":" + String.format("%02d", s % 60);
        view.setText("⏱ " + t);
        ((GradientDrawable) view.getBackground()).setColor(s < 60 ? 0xE6FF4D4D : 0xE6C6FF3D);
        if (shown) return;
        lp = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.TOP | Gravity.END;
        SharedPreferences sp = BlockerPrefs.get(c);
        place(sp.getInt(BlockerPrefs.BUBBLE_X, dp(12)), sp.getInt(BlockerPrefs.BUBBLE_Y, dp(44)));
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
