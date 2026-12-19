package pt.bombado.app;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.List;

/**
 * Bloqueia TikTok, Reels do Instagram e Shorts do YouTube enquanto não tiveres minutos ganhos a treinar.
 * Só lê o ecrã destas apps (ver res/xml/blocker_service.xml) e não guarda nada do que lá aparece.
 */
public class BlockerService extends AccessibilityService {
    private static final String TIKTOK_A = "com.zhiliaoapp.musically";
    private static final String TIKTOK_B = "com.ss.android.ugc.trill";
    private static final String INSTAGRAM = "com.instagram.android";
    private static final String YOUTUBE = "com.google.android.youtube";

    private static final String[] REELS_IDS = {
        INSTAGRAM + ":id/clips_viewer_view_pager",
        INSTAGRAM + ":id/clips_viewer_pager",
        INSTAGRAM + ":id/clips_video_container",
        INSTAGRAM + ":id/clips_single_media_component",
    };
    private static final String[] SHORTS_IDS = {
        YOUTUBE + ":id/reel_recycler",
        YOUTUBE + ":id/reel_player_page_container",
        YOUTUBE + ":id/reel_watch_player",
    };

    private long lastCheck;
    private long lastBlock;
    private long lastSeenWrite;

    @Override
    protected void onServiceConnected() {
        BlockerPrefs.get(this).edit().putLong(BlockerPrefs.CONNECTED_AT, System.currentTimeMillis()).apply();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        CharSequence p = event.getPackageName();
        if (p == null) return;
        String pkg = p.toString();
        long now = System.currentTimeMillis();
        // Os eventos de conteúdo chegam dezenas de vezes por segundo: basta verificar de 0,8 em 0,8 s.
        if (event.getEventType() == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED && now - lastCheck < 800) return;
        lastCheck = now;

        SharedPreferences sp = BlockerPrefs.get(this);
        if (now - lastSeenWrite > 4000) {
            lastSeenWrite = now;
            sp.edit().putString(BlockerPrefs.LAST_SEEN, pkg).putLong(BlockerPrefs.LAST_SEEN_AT, now).apply();
        }
        if (!sp.getBoolean(BlockerPrefs.ENABLED, true)) return;
        if (now < sp.getLong(BlockerPrefs.UNLOCK_UNTIL, 0)) return;

        String what = target(sp, pkg);
        if (what == null) return;
        if ("home".equals(sp.getString(BlockerPrefs.WHERE, "home")) && !HomeNetwork.homeNow(this, sp)) return;
        if (now - lastBlock < 1500) return;
        lastBlock = now;
        block(sp, pkg, what);
    }

    /** Devolve o nome do que deve ser bloqueado nesta app, ou null. */
    private String target(SharedPreferences sp, String pkg) {
        switch (pkg) {
            case TIKTOK_A:
            case TIKTOK_B:
                return sp.getBoolean(BlockerPrefs.TIKTOK, true) ? "TikTok" : null;
            case INSTAGRAM: {
                String mode = sp.getString(BlockerPrefs.INSTAGRAM, "reels");
                if ("all".equals(mode)) return "Instagram";
                if ("reels".equals(mode) && (showing(REELS_IDS) || reelsTabSelected() || scanReels(sp))) return "Reels";
                return null;
            }
            case YOUTUBE:
                return sp.getBoolean(BlockerPrefs.SHORTS, false) && showing(SHORTS_IDS) ? "Shorts" : null;
            default:
                return null;
        }
    }

    /** Plano B se o Instagram mudar os ids: o separador "Reels" da barra de baixo está selecionado. */
    private boolean reelsTabSelected() {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return false;
        List<AccessibilityNodeInfo> found = root.findAccessibilityNodeInfosByText("Reels");
        if (found == null) return false;
        for (AccessibilityNodeInfo n : found) {
            CharSequence d = n.getContentDescription();
            AccessibilityNodeInfo parent = n.getParent();
            boolean sel = n.isSelected() || (parent != null && parent.isSelected());
            if (sel && n.isVisibleToUser() && d != null && d.toString().toLowerCase(java.util.Locale.ROOT).startsWith("reels")) return true;
        }
        return false;
    }

    /**
     * Plano C: percorre o ecrã e procura ids com "clips" (nome interno dos Reels no Instagram).
     * Guarda os ids encontrados para o diagnóstico nas Definições.
     */
    private boolean scanReels(SharedPreferences sp) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return false;
        java.util.ArrayDeque<AccessibilityNodeInfo> q = new java.util.ArrayDeque<>();
        java.util.TreeSet<String> seen = new java.util.TreeSet<>();
        q.add(root);
        boolean hit = false;
        int n = 0;
        while (!q.isEmpty() && n++ < 700) {
            AccessibilityNodeInfo x = q.poll();
            String id = x.getViewIdResourceName();
            if (id != null) {
                String s = id.replace(INSTAGRAM + ":id/", "");
                if (s.contains("clips") || s.contains("reel")) {
                    seen.add(s);
                    if (x.isVisibleToUser() && (s.startsWith("clips_viewer") || s.startsWith("clips_video") || s.contains("clips_media") || s.contains("clips_ufi"))) hit = true;
                }
            }
            for (int i = 0; i < x.getChildCount(); i++) {
                AccessibilityNodeInfo c = x.getChild(i);
                if (c != null) q.add(c);
            }
        }
        if (!seen.isEmpty()) sp.edit().putString(BlockerPrefs.IG_IDS, String.join(",", seen)).apply();
        return hit;
    }

    private boolean showing(String[] ids) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return false;
        for (String id : ids) {
            List<AccessibilityNodeInfo> found = root.findAccessibilityNodeInfosByViewId(id);
            if (found != null) {
                for (AccessibilityNodeInfo n : found) if (n.isVisibleToUser()) return true;
            }
        }
        return false;
    }

    private void block(SharedPreferences sp, String pkg, String what) {
        sp.edit().putString(BlockerPrefs.LAST_BLOCKED, what).putLong(BlockerPrefs.LAST_BLOCKED_AT, System.currentTimeMillis()).apply();
        // Reels e Shorts: sai só do vídeo. TikTok ou Instagram inteiro: sai da app.
        performGlobalAction(pkg.equals(TIKTOK_A) || pkg.equals(TIKTOK_B) || "Instagram".equals(what) ? GLOBAL_ACTION_HOME : GLOBAL_ACTION_BACK);
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        i.putExtra("blocked", what);
        startActivity(i);
    }

    @Override
    public void onInterrupt() {}
}
