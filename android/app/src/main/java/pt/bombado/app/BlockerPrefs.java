package pt.bombado.app;

import android.content.Context;
import android.content.SharedPreferences;

/** Configuração do bloqueio, partilhada entre a app e o serviço de acessibilidade. */
final class BlockerPrefs {
    static final String FILE = "bombado_blocker";
    static final String TIKTOK = "tiktok";
    static final String INSTAGRAM = "instagram"; // "off" | "reels" | "all"
    static final String SHORTS = "shorts";
    static final String ENABLED = "enabled";
    static final String WHERE = "where"; // "home" | "always"
    static final String HOME_SSID = "homeSsid";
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
    static final String STRICT = "strict"; // compromisso: falhou o treino marcado, sem emergência hoje
    static final String WIDGET_TITLE = "widgetTitle";
    static final String WIDGET_LINE = "widgetLine";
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

    private BlockerPrefs() {}

    static SharedPreferences get(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }
}
