package pt.bombado.app;

import android.content.Context;
import android.content.SharedPreferences;

/** Configuração do bloqueio, partilhada entre a app e o serviço de acessibilidade. */
final class BlockerPrefs {
    static final String FILE = "bombado_blocker";
    static final String TIKTOK = "tiktok";
    static final String INSTAGRAM = "instagram"; // "off" | "reels" | "all"
    static final String SHORTS = "shorts";
    static final String WEB = "web"; // também no browser (só então o serviço ouve os browsers)
    static final String ENABLED = "enabled";
    static final String WHERE = "where"; // "home" | "always"
    static final String HOME_SSID = "homeSsid"; // até 3 redes, uma por linha ("*" = qualquer Wi-Fi)
    static final String UNLOCK_UNTIL = "unlockUntil";
    static final String SCHED = "sched"; // bloquear também por horário
    static final String FREE_FROM = "freeFrom"; // hora em que sais de casa nos dias úteis (9)
    static final String FREE_TO = "freeTo"; // hora em que chegas a casa (18)
    static final String HOLIDAYS = "holidays"; // "2026-12-25,2027-01-01,..."
    static final String LAST_BLOCKED = "lastBlocked";
    static final String LAST_SEEN = "lastSeen";
    static final String LAST_SEEN_AT = "lastSeenAt";
    static final String CONNECTED_AT = "connectedAt";
    static final String IG_IDS = "igIds";
    static final String LAST_BLOCKED_AT = "lastBlockedAt";
    static final String BALANCE_MS = "balanceMs"; // saldo em ms enviado pela app
    static final String METER_MS = "meterMs"; // ms já vistos desde a última vez que a app acertou o saldo
    static final String BALANCE = "balance"; // minutos ganhos por gastar (para mostrar no ecrã de bloqueio)
    static final String EMERG_UNTIL = "emergUntil"; // botão de emergência: 5 min, 1 vez por dia
    static final String EMERG_DAY = "emergDay";
    static final String BED = "bed"; // hora de deitar em minutos desde a meia-noite (-1 = sem bloqueio à noite)
    static final String WAKE = "wake"; // hora de acordar em minutos
    static final String EXTRA = "extra"; // outras apps bloqueadas inteiras: "com.facebook.katana,..."
    static final String PAUSE = "pause"; // 10 s de espera antes de abrir, mesmo com saldo
    static final String PAUSE_ASKED = "pauseAsked", PAUSE_QUIT = "pauseQuit";
    static final String MUTED = "mutedByPause"; // a pausa calou o som e ainda não o devolveu
    static final String STRICT = "strict"; // compromisso: falhou o treino marcado, sem emergência hoje
    static final String VACATION_FROM = "vacationFrom"; // primeiro dia (vazio = já começaram)
    static final String VACATION = "vacation"; // último dia de férias (AAAA-MM-DD): sem bloqueio à noite
    static final String VACATION_FREE = "vacationFree"; // férias com os reels livres também de dia
    static final String BUBBLE_X = "bubbleX", BUBBLE_Y = "bubbleY"; // onde ele deixou o cronómetro
    static final String WIDGET_TITLE = "widgetTitle";
    static final String WIDGET_LINE = "widgetLine";
    static final String WIDGET_DAYS = "widgetDays"; // JSON: o texto de cada um dos próximos dias
    static final String LOG = "log"; // últimas decisões do serviço (diagnóstico)
    static final String AWAY_DAYS = "awayDays"; // dias em que sais de casa (0 = domingo ... 6 = sábado): "1,2,3,4,5"

    /** Acrescenta uma linha ao diagnóstico (guarda as últimas 30). */
    static void log(Context c, String line) {
        SharedPreferences sp = get(c);
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("dd/MM HH:mm:ss", java.util.Locale.ROOT);
        String all = f.format(new java.util.Date()) + " " + line + "\n" + sp.getString(LOG, "");
        String[] lines = all.split("\n");
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < Math.min(30, lines.length); i++) b.append(lines[i]).append('\n');
        sp.edit().putString(LOG, b.toString()).apply();
    }

    static final String TEST_UNTIL = "testUntil"; // desbloqueio da fase de testes: vence tudo, até a noite
    /** Fase de testes: há um desbloqueio sem limite, para um erro da app nunca deixar o telemóvel preso. */
    static final boolean TEST_PHASE = true;
    private static final String METER_FIXED = "meterFixed";

    private BlockerPrefs() {}

    /** Soma tempo visto. Sincronizado com takeMeter: a app e o serviço mexem no mesmo número. */
    static synchronized void addMeter(Context c, long ms) {
        SharedPreferences sp = get(c);
        sp.edit().putLong(METER_MS, sp.getLong(METER_MS, 0) + ms).apply();
    }

    /** Entrega o tempo visto e põe o contador a zero, num só passo: nunca é descontado duas vezes. */
    static synchronized long takeMeter(Context c) {
        SharedPreferences sp = get(c);
        long ms = sp.getLong(METER_MS, 0);
        if (ms != 0) sp.edit().putLong(METER_MS, 0).apply();
        return ms;
    }

    /** Até à 1.3 o contador nunca voltava a zero. O que lá está já foi descontado: deita-se fora uma vez. */
    static synchronized void fixMeter(Context c) {
        SharedPreferences sp = get(c);
        if (!sp.getBoolean(METER_FIXED, false)) sp.edit().putLong(METER_MS, 0).putBoolean(METER_FIXED, true).apply();
    }

    /** Emergência de 5 min: uma por dia, nunca à noite nem no dia a seguir a faltar a um treino. Não depende da fase de testes. */
    static boolean emergencyLeft(SharedPreferences sp) {
        return !HomeNetwork.bedtime(sp) && !sp.getBoolean(STRICT, false) && !HomeNetwork.today().equals(sp.getString(EMERG_DAY, ""));
    }

    static synchronized boolean emergency(Context c) {
        SharedPreferences sp = get(c);
        if (!emergencyLeft(sp)) return false;
        sp.edit().putLong(EMERG_UNTIL, Now.ms() + 5 * 60_000L).putString(EMERG_DAY, HomeNetwork.today()).apply();
        log(c, "emergência: 5 min");
        return true;
    }

    static final String FOCUS_UNTIL = "focusUntil", FOCUS_AT = "focusAt"; // modo foco: tudo fechado até a esta hora
    static final int FOCUS_MAX = 240;
    private static final long FOCUS_FIX = 2 * 60_000L;

    /** Fim do modo foco, ou 0. Se atrasarem o relógio, um foco com mais do que o máximo por cumprir já não vale. */
    static long focusUntil(SharedPreferences sp) {
        long until = sp.getLong(FOCUS_UNTIL, 0), left = until - Now.ms();
        return left > 0 && left <= FOCUS_MAX * 60_000L ? until : 0;
    }

    /** Só nos primeiros 2 min é que se pode desistir: serve para enganos, não para vontades. */
    static boolean focusFix(SharedPreferences sp) {
        return focusUntil(sp) > 0 && Math.abs(Now.ms() - sp.getLong(FOCUS_AT, 0)) < FOCUS_FIX;
    }

    /** Fecha tudo durante uns minutos. Dá para prolongar; encurtar ou acabar (0) só logo a seguir. */
    static synchronized boolean focus(Context c, int minutes) {
        SharedPreferences sp = get(c);
        long now = Now.ms(), old = focusUntil(sp), until = minutes > 0 ? now + Math.min(FOCUS_MAX, minutes) * 60_000L : 0;
        if (minutes > 0 && !sp.getBoolean(ENABLED, true)) return false;
        if (until < old && !focusFix(sp)) return false;
        SharedPreferences.Editor e = sp.edit().putLong(FOCUS_UNTIL, until);
        if (old == 0) e.putLong(FOCUS_AT, now);
        if (minutes > 0) e.putLong(TEST_UNTIL, 0).putLong(EMERG_UNTIL, 0); // pedir foco fecha o que estivesse aberto
        e.apply();
        log(c, minutes > 0 ? "modo foco: " + minutes + " min" : "modo foco cancelado");
        return true;
    }

    static void testUnlock(Context c, int minutes) {
        long until = minutes > 0 ? Now.ms() + minutes * 60_000L : 0;
        get(c).edit().putLong(TEST_UNTIL, until).apply();
        log(c, minutes > 0 ? "desbloqueio de teste: " + minutes + " min" : "desbloqueio de teste terminado");
    }

    static SharedPreferences get(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }
}
