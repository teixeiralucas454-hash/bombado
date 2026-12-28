// Estatísticas derivadas do histórico (para gráficos).
import { EX } from '../data/exercises';
import type { SessionLog, SetLog } from '../types';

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

/** Cada treino em que se fez um exercício, do mais antigo para o mais recente. */
export function exerciseLog(history: SessionLog[], ex: string) {
  return history.flatMap((h) => {
    const done = h.sets.filter((x) => x.ex === ex && x.done > 0 && !x.c), sets = done.map((x) => x.done);
    return sets.length ? [{ date: h.date, sets, best: Math.max(...sets), kg: Math.max(...done.map((x) => x.w ?? 0)) }] : [];
  });
}

/** O melhor desafio de 1 minuto neste exercício, visto pela câmara. */
export const challengeBest = (history: SessionLog[], ex: string) => Math.max(0, ...history.flatMap((h) => h.sets.filter((x) => x.c && x.ex === ex && !x.manual).map((x) => x.done - (x.m ?? 0))));

export interface ExLine {
  ex: string;
  sets: number[];
  /** Diferença para a última vez, nas séries que as duas têm em comum. null se é a primeira. */
  diff: number | null;
  /** Quilos na mochila, e a diferença: com outro peso, as reps não se comparam. */
  kg: number;
  dkg: number;
}
/** O treino que acabou, exercício a exercício, comparado com a última vez de cada um. */
export function compareLast(before: SessionLog[], sets: SetLog[]): ExLine[] {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return [...new Set(sets.filter((x) => x.done > 0 && !x.c).map((x) => x.ex))].map((ex) => {
    const mine = sets.filter((x) => x.ex === ex && x.done > 0), now = mine.map((x) => x.done), kg = Math.max(...mine.map((x) => x.w ?? 0));
    const last = exerciseLog(before, ex).pop(), prev = last?.sets, dkg = last ? kg - last.kg : 0, n = Math.min(now.length, prev?.length ?? 0);
    return { ex, sets: now, diff: prev ? sum(now.slice(0, n)) - sum(prev.slice(0, n)) : null, kg, dkg };
  });
}

const MUSCLE: [string, RegExp][] = [['Peito', /peito/i], ['Ombros', /ombros/i], ['Tríceps', /tríceps/i], ['Costas', /costas/i], ['Bíceps', /bíceps/i], ['Abdominais', /abdominais/i], ['Quadríceps', /quadríceps/i], ['Glúteos', /glúteos/i], ['Posteriores', /isquiotibiais/i]];
const STRETCH = new Set(['deep-squat', 'hip-flexor', 'doorway-stretch']);
/**
 * Séries por músculo nos últimos 7 dias. O músculo principal conta uma série inteira e os outros meia,
 * como nas meta-análises de volume (Pelland et al., Sports Medicine).
 */
export const muscleSets = (history: SessionLog[], now = new Date()) =>
  setsPerMuscle(history.filter((h) => {
    const age = now.getTime() - Date.parse(h.date);
    return age >= 0 && age <= 7 * DAY;
  }));
export function setsPerMuscle(history: SessionLog[]) {
  const out = new Map(MUSCLE.map(([m]) => [m, 0]));
  for (const h of history) {
    for (const x of h.sets) {
      if (!x.done || STRETCH.has(x.ex)) continue;
      (EX[x.ex]?.muscles ?? '').split(',').forEach((part, i) => {
        const m = MUSCLE.find(([, re]) => re.test(part))?.[0];
        if (m) out.set(m, out.get(m)! + (i ? 0.5 : 1));
      });
    }
  }
  return [...out].map(([muscle, sets]) => ({ muscle, sets }));
}

/**
 * Simulação simples: ao ritmo das últimas sessões, quantas semanas até chegar a `goal` reps numa série.
 * Usa a melhor série de cada sessão nos exercícios dados. null se ainda não há dados ou não está a subir.
 */
export function weeksToGoal(history: SessionLog[], exIds: string[], goal: number, perWeek: number) {
  const ids = new Set(exIds);
  const ys = history
    .filter((h) => h.complete)
    .map((h) => Math.max(0, ...h.sets.filter((s) => ids.has(s.ex) && !s.manual && !s.w).map((s) => s.done)))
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
