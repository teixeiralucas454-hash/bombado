// Desafio de 30 dias: uma meta de reps que se vai juntando em qualquer treino.
import { SLOT_DEFS, dayKey, dayOf } from '../data/plan';
import type { State } from '../types';

export type MonthGroup = 'push' | 'pull' | 'legs';
/** Os exercícios que contam, e as metas possíveis em reps por dia. */
export const MONTH: Record<MonthGroup, { name: string; ids: string[]; per: number[] }> = {
  push: { name: 'Flexões', ids: [...SLOT_DEFS['push-main']!.chain, 'pike-pushup'], per: [10, 20, 30] },
  pull: { name: 'Elevações', ids: SLOT_DEFS['pull-main']!.chain, per: [3, 6, 10] },
  legs: { name: 'Agachamentos', ids: [...SLOT_DEFS['legs-main']!.chain, 'goblet-squat'], per: [15, 30, 45] },
};
export const MONTH_DAYS = 30, MONTH_XP = 500;

const plus = (k: string, n: number) => {
  const [y, m, d] = k.split('-').map(Number);
  return dayKey(new Date(y!, m! - 1, d! + n, 12));
};
export const startMonth = (s: State, g: MonthGroup, per: number, now = new Date()) => void (s.month = { g, from: dayKey(now), n: per * MONTH_DAYS });

/** Só contam as reps que a câmara viu. */
export function monthState(s: State, now = new Date()) {
  const m = s.month;
  if (!m) return null;
  const until = plus(m.from, MONTH_DAYS - 1), today = dayKey(now), ids = new Set(MONTH[m.g].ids);
  let done = 0, todayReps = 0;
  for (const h of s.history) {
    const d = dayOf(h.date);
    if (h.manual || d < m.from || d > until) continue;
    const n = h.sets.reduce((a, x) => a + (ids.has(x.ex) && !x.manual ? Math.max(0, x.done - (x.m ?? 0)) : 0), 0);
    done += n;
    if (d === today) todayReps += n;
  }
  let day = 1;
  while (day <= MONTH_DAYS && plus(m.from, day - 1) < today) day++;
  const over = day > MONTH_DAYS, left = Math.max(0, m.n - done);
  // O ritmo de hoje conta-se com o que faltava de manhã: senão baixava a cada série.
  const perDay = over ? 0 : Math.ceil(Math.max(0, m.n - (done - todayReps)) / (MONTH_DAYS - day + 1));
  return { ...m, name: MONTH[m.g].name, until, done, left, day: Math.min(day, MONTH_DAYS), over, won: done >= m.n, todayReps, perDay };
}

/** Chegou à meta: 500 XP e um escudo, uma vez. */
export function payMonth(s: State, now = new Date()) {
  const m = monthState(s, now);
  if (!m?.won || s.month!.paid) return false;
  s.month!.paid = true;
  s.xp += MONTH_XP;
  s.shields++;
  return true;
}
