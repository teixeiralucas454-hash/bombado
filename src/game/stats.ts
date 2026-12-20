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

/**
 * Simulação simples: ao ritmo das últimas sessões, quantas semanas até chegar a `goal` reps numa série.
 * Usa a melhor série de cada sessão nos exercícios dados. null se ainda não há dados ou não está a subir.
 */
export function weeksToGoal(history: SessionLog[], exIds: string[], goal: number, perWeek: number) {
  const ids = new Set(exIds);
  const ys = history
    .filter((h) => h.complete)
    .map((h) => Math.max(0, ...h.sets.filter((s) => ids.has(s.ex) && !s.manual).map((s) => s.done)))
    .filter((v) => v > 0)
    .slice(-8);
  if (ys.length < 4) return null;
  const n = ys.length, mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  ys.forEach((y, i) => ((num += (i - mx) * (y - my)), (den += (i - mx) ** 2)));
  const slope = num / den;
  const now = ys[n - 1]!;
  if (now >= goal) return { now, weeks: 0 };
  if (slope <= 0.05) return null;
  return { now, weeks: Math.ceil((goal - now) / slope / Math.max(1, perWeek)) };
}
