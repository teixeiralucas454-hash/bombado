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

    private BlockerPrefs() {}

    static SharedPreferences get(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }
}
