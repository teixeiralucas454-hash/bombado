// Estatísticas derivadas do histórico (para gráficos).
import { EX } from '../data/exercises';
import type { SessionLog, WorkoutKind } from '../types';

const DAY = 86_400_000;
const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));

/** Reps verificadas por semana (segunda a domingo), das mais antigas para a atual. */
export function weeklyReps(history: SessionLog[], weeks = 8, now = new Date()) {
  const thisMon = mondayOf(now).getTime();
  const out = Array.from({ length: weeks }, () => 0);
  for (const h of history) {
    const i = weeks - 1 - Math.floor((thisMon - mondayOf(new Date(h.date)).getTime()) / (7 * DAY) + 0.01);
    if (i >= 0 && i < weeks) out[i] += h.reps;
  }
  const labels = out.map((_, i) => {
    const d = new Date(thisMon - (weeks - 1 - i) * 7 * DAY);
    return `${d.getDate()}/${d.getMonth() + 1}`;
  });
  return { values: out, labels };
}

/** Melhor série (reps, ignorando isometrias) em cada treino completo de um tipo: mostra a força a subir. */
export function bestSetTrend(history: SessionLog[], kind: WorkoutKind, last = 12) {
  return history
    .filter((h) => h.complete && h.kind === kind)
    .slice(-last)
    .map((h) => Math.max(0, ...h.sets.filter((s) => EX[s.ex]?.detect.kind !== 'hold').map((s) => s.done)));
}
