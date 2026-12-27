package pt.bombado.app;

import java.util.function.LongSupplier;

/** As horas para o bloqueio e o despertador. Os testes trocam a fonte para fazer passar o tempo. */
final class Now {
    static volatile LongSupplier source = System::currentTimeMillis;

    private Now() {}

    static long ms() {
        return source.getAsLong();
    }
}
