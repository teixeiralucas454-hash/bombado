package pt.bombado.app;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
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
    private static final String TIKTOK_LITE = "com.zhiliaoapp.musically.go";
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

    /** Browsers e o id da barra de endereço de cada um. */
    private static final String[][] BROWSERS = {
        { "com.android.chrome", "url_bar" },
        { "com.sec.android.app.sbrowser", "location_bar_edit_text" },
        { "org.mozilla.firefox", "mozac_browser_toolbar_url_view" },
        { "com.microsoft.emmx", "url_bar" },
        { "com.brave.browser", "url_bar" },
        { "com.opera.browser", "url_field" },
    };
    /** O que estava aberto no browser: ao descer a página a barra esconde-se, e o tempo tem de continuar a contar. */
    private String webWhat;

    private long lastCheck;
    private long lastBlock;
    private long lastSeenWrite;
    private BlockOverlay overlay;

    // Contador de consumo: com saldo, o TikTok/Reels abre e o tempo gasto é contado ao segundo.
    // Sair da app (ou do separador dos Reels) para o contador; o que sobra fica no saldo.
    private static final long GAP_MS = 8000; // sem eventos há 8 s (ecrã desligado, etc.): parou de ver
    private long meterAt;
    private long lastTargetAt;
    private long lastToast;
    private String meterPkg;
    private String meterWhat;
    private final Handler tick = new Handler(Looper.getMainLooper());
    private final Runnable tickRun = this::onTick;
    private MeterBubble bubble;
    /** Até quando se abre sem a pausa de 10 s: renova-se enquanto vê. */
    static volatile long passUntil;
    private static final long PASS_MS = 5 * 60_000;
    private final Runnable bubbleRun = new Runnable() {
        @Override public void run() {
            if (meterAt == 0) { if (bubble != null) bubble.hide(); return; }
            long now = Now.ms();
            if (now - lastTargetAt > GAP_MS) { if (bubble != null) bubble.hide(); return; }
            try {
                if (bubble == null) bubble = new MeterBubble(BlockerService.this);
                bubble.show(left(BlockerPrefs.get(BlockerService.this), now));
            } catch (Throwable t) {
                note("erro temporizador: " + t.getClass().getSimpleName());
                return;
            }
            tick.postDelayed(this, 1000);
        }
    };

    /** Outras apps que se podem bloquear inteiras (escolhidas nas Definições). */
    static final String[][] EXTRA_APPS = {
        { "com.facebook.katana", "Facebook" },
        { "com.snapchat.android", "Snapchat" },
        { "com.twitter.android", "X" },
        { "com.kwai.video", "Kwai" },
        { "com.reddit.frontpage", "Reddit" },
    };

    /** Serviço ligado e a correr agora (o Android pode tê-lo na lista mas parado). */
    static volatile boolean running;
    private static BlockerService instance;

    static android.content.Context context() {
        return instance;
    }

    /** Só ouve os browsers com a opção ligada. Chama-se ao ligar o serviço e ao mudar as definições. */
    static void listen() {
        BlockerService s = instance;
        if (s == null) return;
        try {
            android.accessibilityservice.AccessibilityServiceInfo info = s.getServiceInfo();
            if (info == null || info.packageNames == null) return;
            java.util.LinkedHashSet<String> pkgs = new java.util.LinkedHashSet<>(java.util.Arrays.asList(info.packageNames));
            boolean web = BlockerPrefs.get(s).getBoolean(BlockerPrefs.WEB, false);
            for (String[] b : BROWSERS) {
                if (web) pkgs.add(b[0]);
                else pkgs.remove(b[0]);
            }
            info.packageNames = pkgs.toArray(new String[0]);
            s.setServiceInfo(info);
        } catch (RuntimeException e) {
            s.note("browsers: " + e.getClass().getSimpleName());
        }
    }

    static void hideOverlay() {
        BlockerService s = instance;
        if (s != null) s.tick.post(() -> {
            if (s.overlay != null) s.overlay.hide();
        });
    }
    private String lastLog = "";
    private long lastLogAt;

    private void note(String line) {
        long now = Now.ms();
        if (line.equals(lastLog) && now - lastLogAt < 30_000) return;
        lastLog = line;
        lastLogAt = now;
        BlockerPrefs.log(this, line);
    }

    @Override
    protected void onServiceConnected() {
        running = true;
        instance = this;
        BlockerPrefs.get(this).edit().putLong(BlockerPrefs.CONNECTED_AT, Now.ms()).apply();
        BlockerPrefs.log(this, "serviço ligado");
        BlockerPrefs.fixMeter(this);
        overlay = new BlockOverlay(this);
        listen();
        overlay.unmute(); // se o serviço morreu a meio de uma pausa
        try {
            HomeNetwork.watch(this);
        } catch (Throwable t) {
            BlockerPrefs.log(this, "wifi: " + t.getClass().getSimpleName());
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        instance = null;
        // Nem sempre passa pelo onUnbind: sem isto o som ficava calado se o serviço morresse a meio da pausa.
        stopMeter(BlockerPrefs.get(this), Now.ms());
        tick.removeCallbacksAndMessages(null);
        if (overlay != null) overlay.hide();
        super.onDestroy();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // Um erro aqui não pode parar o serviço: o Android desligava o bloqueio sem avisar.
        try {
            handle(event);
        } catch (Throwable t) {
            note("erro: " + t.getClass().getSimpleName() + " " + t.getMessage());
        }
    }

    private void handle(AccessibilityEvent event) {
        CharSequence p = event.getPackageName();
        if (p == null) return;
        String pkg = p.toString();
        long now = Now.ms();
        TodayWidget.newDay(this);
        // Os eventos de conteúdo chegam dezenas de vezes por segundo: basta verificar de 0,8 em 0,8 s. Os que se saltam
        // marcam uma verificação para a seguir, senão os Reels abertos nesse intervalo só eram vistos no evento seguinte.
        boolean content = event.getEventType() == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED;
        if (content && Math.abs(now - lastCheck) < 800) {
            recheck(850);
            return;
        }
        lastCheck = now;
        if (!content) recheck(1200); // o ecrã ainda está a abrir
        evaluate(pkg, now);
    }

    private static String urlBar(String pkg) {
        for (String[] b : BROWSERS) if (b[0].equals(pkg)) return pkg + ":id/" + b[1];
        return null;
    }

    private static boolean watched(String pkg) {
        if (urlBar(pkg) != null || TIKTOK_LITE.equals(pkg)) return true;
        if (TIKTOK_A.equals(pkg) || TIKTOK_B.equals(pkg) || INSTAGRAM.equals(pkg) || YOUTUBE.equals(pkg)) return true;
        for (String[] a : EXTRA_APPS) if (a[0].equals(pkg)) return true;
        return false;
    }

    /** App que está mesmo à frente, ou null com o ecrã desligado. */
    private String frontApp() {
        android.os.PowerManager pm = getSystemService(android.os.PowerManager.class);
        if (pm != null && !pm.isInteractive()) return null;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        return root == null || root.getPackageName() == null ? null : root.getPackageName().toString();
    }

    private final Runnable recheckRun = () -> {
        try {
            String front = frontApp();
            if (front != null && watched(front)) {
                lastCheck = Now.ms();
                evaluate(front, lastCheck);
            }
        } catch (Throwable t) {
            note("erro a rever: " + t.getClass().getSimpleName());
        }
    };

    /** Volta a olhar para o ecrã daqui a pouco, mesmo que não chegue mais nenhum evento. */
    private void recheck(long ms) {
        tick.removeCallbacks(recheckRun);
        tick.postDelayed(recheckRun, ms);
    }

    private void evaluate(String pkg, long now) {

        SharedPreferences sp = BlockerPrefs.get(this);
        if (now - lastSeenWrite > 4000) {
            lastSeenWrite = now;
            sp.edit().putString(BlockerPrefs.LAST_SEEN, pkg).putLong(BlockerPrefs.LAST_SEEN_AT, now).apply();
        }
        if (!sp.getBoolean(BlockerPrefs.ENABLED, true)) return;

        String what = target(sp, pkg);
        if (what == null) {
            // Os eventos da própria app de bloqueio e do sistema (notificações) não param o contador.
            if (!pkg.equals(getPackageName()) && !pkg.equals("com.android.systemui")) stopMeter(sp, now);
            return;
        }
        long test = BlockerPrefs.TEST_PHASE ? sp.getLong(BlockerPrefs.TEST_UNTIL, 0) : 0;
        if (now < test) {
            note(what + ": livre (desbloqueio de teste)");
            stopMeter(sp, now);
            if (overlay != null) overlay.hide();
            recheck(test - now + 500);
            return;
        }
        // Modo foco: foi ele que pediu, por isso vale em qualquer sítio, com saldo e nas férias. Só a emergência abre.
        boolean focus = BlockerPrefs.focusUntil(sp) > 0;
        if (!focus && HomeNetwork.freeTrip(sp)) {
            note(what + ": livre (férias)");
            stopMeter(sp, now);
            if (overlay != null) overlay.hide();
            return;
        }
        // À noite (depois da hora de deitar) bloqueia sempre: sem minutos, sem emergência, em qualquer sítio.
        boolean night = HomeNetwork.bedtime(sp);
        if (!night) {
            long free = Math.max(focus ? 0 : sp.getLong(BlockerPrefs.UNLOCK_UNTIL, 0), sp.getLong(BlockerPrefs.EMERG_UNTIL, 0));
            if (now < free) {
                note(what + ": livre (pausa ou emergência)");
                stopMeter(sp, now);
                recheck(free - now + 500); // quando acabar, fecha mesmo que o vídeo esteja parado
                return;
            }
            if (!focus && "home".equals(sp.getString(BlockerPrefs.WHERE, "home")) && !HomeNetwork.homeNow(this, sp)) {
                note(what + ": fora de casa, não bloqueia");
                stopMeter(sp, now);
                return;
            }
            if (!focus && left(sp, now) > 0) {
                if (meterAt == 0 && now > passUntil && sp.getBoolean(BlockerPrefs.PAUSE, false)) {
                    if (overlay == null) overlay = new BlockOverlay(this);
                    if (!MainActivity.inFront && !overlay.showing()) pause(sp, pkg, what, now);
                    return;
                }
                if (meterAt == 0) note(what + ": a gastar saldo (" + left(sp, now) / 60_000 + " min)");
                startMeter(sp, pkg, what, now);
                return;
            }
            stopMeter(sp, now);
        }
        if (overlay == null) overlay = new BlockOverlay(this);
        // Evento atrasado do TikTok quando já se está na Bombado a treinar: não bloquear por cima.
        if (MainActivity.inFront) return;
        if (overlay.showing()) return;
        if (Math.abs(now - lastBlock) < 1500) { // abs: se atrasarem o relógio, continua a bloquear
            recheck(1600);
            return;
        }
        note(what + (night ? ": bloqueado (noite)" : focus ? ": bloqueado (modo foco)" : ": bloqueado, sem saldo"));
        lastBlock = now;
        block(sp, pkg, what, night);
    }

    /** Com saldo: 10 s para pensar antes de abrir. O tempo só começa a contar depois. */
    private void pause(SharedPreferences sp, String pkg, String what, long now) {
        int min = (int) Math.max(1, left(sp, now) / 60_000);
        boolean shown = overlay.showPause(what, min, () -> {
            passUntil = Now.ms() + PASS_MS;
            note(what + ": abriu depois da pausa");
            recheck(100);
        }, () -> {
            sp.edit().putInt(BlockerPrefs.PAUSE_QUIT, sp.getInt(BlockerPrefs.PAUSE_QUIT, 0) + 1).apply();
            note(what + ": desistiu na pausa");
            leave(pkg, what);
        }, () -> still(sp, pkg, what));
        if (shown) sp.edit().putInt(BlockerPrefs.PAUSE_ASKED, sp.getInt(BlockerPrefs.PAUSE_ASKED, 0) + 1).apply();
        else passUntil = now + PASS_MS; // sem janela não há como perguntar: deixa abrir
    }

    /** Ainda está na app que a pausa tapou? (Saiu com o gesto de início, ou apagou o ecrã.) */
    private boolean still(SharedPreferences sp, String pkg, String what) {
        android.os.PowerManager pm = getSystemService(android.os.PowerManager.class);
        if (pm != null && !pm.isInteractive()) return false;
        String front = frontApp();
        if (front == null || front.equals(getPackageName()) || front.equals("com.android.systemui")) return !MainActivity.inFront;
        return front.equals(pkg) && what.equals(target(sp, pkg));
    }

    /** No browser volta à página anterior: sair da app deixava-a presa nessa página. */
    private void leave(String pkg, String what) {
        webWhat = null;
        performGlobalAction(wholeApp(what) && urlBar(pkg) == null ? GLOBAL_ACTION_HOME : GLOBAL_ACTION_BACK);
    }

    /** Reels e Shorts: sai só do vídeo. TikTok ou Instagram inteiro: sai da app. */
    private static boolean wholeApp(String what) {
        return !"Reels".equals(what) && !"Shorts".equals(what);
    }

    /** O tempo só conta (e o cronómetro só aparece) quando o bloqueio está ligado e ele está em casa. */
    private boolean counting(SharedPreferences sp) {
        return sp.getBoolean(BlockerPrefs.ENABLED, true) && !HomeNetwork.freeTrip(sp)
            && (!"home".equals(sp.getString(BlockerPrefs.WHERE, "home")) || HomeNetwork.homeNow(this, sp));
    }

    /** Saldo que ainda sobra (ms), contando o que se está a ver agora. */
    private long left(SharedPreferences sp, long now) {
        long live = meterAt > 0 ? Math.min(now, lastTargetAt + GAP_MS) - meterAt : 0;
        return sp.getLong(BlockerPrefs.BALANCE_MS, 0) - sp.getLong(BlockerPrefs.METER_MS, 0) - Math.max(0, live);
    }

    private void startMeter(SharedPreferences sp, String pkg, String what, long now) {
        lastTargetAt = now;
        meterPkg = pkg;
        meterWhat = what;
        if (meterAt > 0) return;
        meterAt = now;
        tick.removeCallbacks(tickRun);
        tick.postDelayed(tickRun, 3000);
        tick.removeCallbacks(bubbleRun);
        tick.post(bubbleRun);
        if (now - lastToast > 60_000) {
            lastToast = now;
            long min = Math.max(1, left(sp, now) / 60_000);
            Toast.makeText(this, what + ": " + min + " min de saldo. Ao saíres, o resto fica guardado.", Toast.LENGTH_SHORT).show();
        }
    }

    /** Fecha o contador e guarda o tempo visto. */
    private void stopMeter(SharedPreferences sp, long now) {
        if (meterAt == 0) return;
        long seen = Math.max(0, Math.min(now, lastTargetAt + GAP_MS) - meterAt);
        passUntil = now + PASS_MS;
        meterAt = 0;
        tick.removeCallbacks(tickRun);
        tick.removeCallbacks(bubbleRun);
        if (bubble != null) bubble.hide();
        BlockerPrefs.addMeter(this, seen);
        TodayWidget.refresh(this);
    }

    /** De 3 em 3 s: guarda o tempo visto e fecha a app quando o saldo acaba. */
    private void onTick() {
        try {
            tickBody();
        } catch (Throwable t) {
            note("erro contador: " + t.getClass().getSimpleName());
        }
    }

    private void tickBody() {
        if (meterAt == 0) return;
        SharedPreferences sp = BlockerPrefs.get(this);
        long now = Now.ms();
        // Um vídeo longo quase não manda eventos: enquanto estiver à frente, continua a contar.
        String front = frontApp();
        if (front != null && front.equals(meterPkg) && meterWhat.equals(target(sp, front))) lastTargetAt = now;
        boolean left = front != null && !front.equals(meterPkg) && !front.equals("com.android.systemui");
        // Saiu dos Reels mas continua no Instagram: pára sem esperar pelos 8 s.
        if (front != null && front.equals(meterPkg) && now - lastTargetAt > 3500) left = true;
        if (!HomeNetwork.bedtime(sp) && !counting(sp)) {
            note(meterWhat + ": deixou de contar (fora de casa, do horário ou férias)");
            left = true;
        }
        if (MainActivity.inFront || left || now - lastTargetAt > GAP_MS) {
            stopMeter(sp, now);
            return;
        }
        BlockerPrefs.addMeter(this, now - meterAt);
        meterAt = now;
        if (HomeNetwork.bedtime(sp)) {
            // Chegou a hora de dormir a meio de um vídeo: fecha já, sem esperar por outro evento.
            stopMeter(sp, now);
            evaluate(front == null ? meterPkg : front, now);
            return;
        }
        if (left(sp, now) <= 0) {
            stopMeter(sp, now);
            if (overlay == null) overlay = new BlockOverlay(this);
            lastBlock = now;
            block(sp, meterPkg, meterWhat, false);
            return;
        }
        tick.postDelayed(tickRun, 3000);
    }

    /** Devolve o nome do que deve ser bloqueado nesta app, ou null. */
    private String target(SharedPreferences sp, String pkg) {
        switch (pkg) {
            case TIKTOK_A:
            case TIKTOK_B:
            case TIKTOK_LITE:
                return sp.getBoolean(BlockerPrefs.TIKTOK, true) ? "TikTok" : null;
            case INSTAGRAM: {
                String mode = sp.getString(BlockerPrefs.INSTAGRAM, "reels");
                if ("all".equals(mode)) return "Instagram";
                if ("reels".equals(mode) && (showing(REELS_IDS) || reelsTabSelected() || scanReels(sp))) return "Reels";
                return null;
            }
            case YOUTUBE:
                return sp.getBoolean(BlockerPrefs.SHORTS, false) && showing(SHORTS_IDS) ? "Shorts" : null;
            default: {
                if (urlBar(pkg) != null) return web(sp, urlBar(pkg));
                String extra = "," + sp.getString(BlockerPrefs.EXTRA, "") + ",";
                for (String[] a : EXTRA_APPS) if (a[0].equals(pkg) && extra.contains("," + pkg + ",")) return a[1];
                return null;
            }
        }
    }

    private String web(SharedPreferences sp, String bar) {
        if (!sp.getBoolean(BlockerPrefs.WEB, false)) return webWhat = null;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        List<AccessibilityNodeInfo> found = root == null ? null : byId(root, bar);
        if (found == null || found.isEmpty() || !found.get(0).isVisibleToUser()) return webWhat; // barra escondida: é a mesma página
        AccessibilityNodeInfo n = found.get(0);
        // Enquanto escreve o endereço ainda não abriu nada.
        return webWhat = n.isFocused() || n.getText() == null ? null : site(sp, n.getText().toString());
    }

    /** O que este endereço abre, segundo o que está escolhido para bloquear nas apps. */
    static String site(SharedPreferences sp, String url) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(?:https?://)?(?:[a-z0-9-]+\\.)*(tiktok|instagram|youtube)\\.com(/\\S*)?$").matcher(url.trim().toLowerCase(java.util.Locale.ROOT));
        if (!m.find()) return null;
        String path = m.group(2) == null ? "" : m.group(2);
        switch (m.group(1)) {
            case "tiktok":
                return sp.getBoolean(BlockerPrefs.TIKTOK, true) ? "TikTok" : null;
            case "instagram": {
                String mode = sp.getString(BlockerPrefs.INSTAGRAM, "reels");
                return "all".equals(mode) ? "Instagram" : "reels".equals(mode) && path.startsWith("/reel") ? "Reels" : null;
            }
            default:
                return sp.getBoolean(BlockerPrefs.SHORTS, false) && path.startsWith("/shorts") ? "Shorts" : null;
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

    List<AccessibilityNodeInfo> byId(AccessibilityNodeInfo root, String id) {
        return root.findAccessibilityNodeInfosByViewId(id);
    }

    private boolean showing(String[] ids) {
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return false;
        for (String id : ids) {
            List<AccessibilityNodeInfo> found = byId(root, id);
            if (found != null) {
                for (AccessibilityNodeInfo n : found) if (n.isVisibleToUser()) return true;
            }
        }
        return false;
    }

    private void block(SharedPreferences sp, String pkg, String what, boolean night) {
        sp.edit().putString(BlockerPrefs.LAST_BLOCKED, what).putLong(BlockerPrefs.LAST_BLOCKED_AT, Now.ms()).apply();
        leave(pkg, what);
        overlay.show(what, night);
    }

    @Override
    public boolean onUnbind(Intent intent) {
        running = false;
        BlockerPrefs.log(this, "serviço desligado pelo Android");
        stopMeter(BlockerPrefs.get(this), Now.ms());
        if (overlay != null) overlay.hide();
        return super.onUnbind(intent);
    }

    @Override
    public void onInterrupt() {}
}
