// Ecrã sempre ligado enquanto se aquece ou treina. No Android é a própria janela que o garante (BlockerPlugin),
// porque a WebView pode recusar o wake lock do browser sem avisar: o ecrã apagava-se e a câmara parava a meio.
const native = () => (globalThis as unknown as { BombadoScreen?: { keepOn(on: boolean): void } }).BombadoScreen;

let holds = 0;
let lock: WakeLockSentinel | null = null;

async function browserLock() {
  if (!holds || lock || document.visibilityState !== 'visible') return;
  try {
    const w = await navigator.wakeLock?.request('screen');
    if (!w) return;
    if (!holds || lock) return void w.release();
    lock = w;
    w.addEventListener('release', () => lock === w && (lock = null)); // o browser larga-o quando a app vai para trás
  } catch {
    /* sem suporte ou pouca bateria */
  }
}

function apply() {
  native()?.keepOn(holds > 0);
  if (holds) void browserLock();
  else {
    void lock?.release().catch(() => {});
    lock = null;
  }
}

/** Segura o ecrã ligado. Devolve a função que o larga (chamá-la mais do que uma vez não faz mal). */
export function keepAwake() {
  if (!holds++) document.addEventListener('visibilitychange', apply);
  apply();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (!--holds) document.removeEventListener('visibilitychange', apply);
    apply();
  };
}
