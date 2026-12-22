// Regra das 24 h: depois de mudar uma definição há 15 min para corrigir e a seguir fica 24 h fechada.
// O tempo que falta está sempre à vista, a contar ao segundo.
import { canChangeAt, FIX_MS } from '../game/extras';

const DAY = 86_400_000;
const two = (n: number) => String(n).padStart(2, '0');
type Phase = 'open' | 'fix' | 'shut';

export function lockState(iso: string | undefined, now = Date.now()): { phase: Phase; left: number } {
  const age = iso ? now - Date.parse(iso) : DAY;
  if (canChangeAt(iso, new Date(now)) && age >= DAY) return { phase: 'open', left: 0 };
  return age < FIX_MS ? { phase: 'fix', left: FIX_MS - age } : { phase: 'shut', left: DAY - age };
}

export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

const inner = (iso: string | undefined) => {
  const { phase, left } = lockState(iso);
  if (phase === 'open') return 'Podes mudar. Depois tens 15 min para corrigir e fica 24 h assim.';
  return phase === 'fix' ? `<b>${clock(left)}</b> para corrigir. Depois fica 24 h assim.` : `Fechado. Podes mudar daqui a <b>${clock(left)}</b>.`;
};

export const lockLine = (iso: string | undefined) =>
  `<p class="lockline ${lockState(iso).phase}" data-lock="${iso ?? ''}">${inner(iso)}</p>`;

let timer = 0;
/** Faz andar os cronómetros à vista. onFlip corre quando um deles muda de fase (abre ou fecha). */
export function watchLocks(root: HTMLElement, onFlip: () => void) {
  clearInterval(timer);
  timer = window.setInterval(() => {
    if (!root.isConnected) return clearInterval(timer);
    for (const el of root.querySelectorAll<HTMLElement>('[data-lock]')) {
      const iso = el.dataset.lock || undefined;
      if (!el.classList.contains(lockState(iso).phase)) return onFlip();
      el.innerHTML = inner(iso);
    }
  }, 1000);
}
