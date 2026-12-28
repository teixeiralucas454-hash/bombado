// Retrospetiva de um mês ("2026-12") ou de um ano ("2026"): só o que tem dados para contar.
import { EX } from '../data/exercises';
import { dayKey, dayOf } from '../data/plan';
import type { SessionLog, State } from '../types';
import { exerciseLog, setsPerMuscle } from './stats';

const inside = (p: string) => (k: string) => k.startsWith(p);
/** O período anterior do mesmo tamanho. */
export function before(p: string) {
  const [y, m] = p.split('-').map(Number) as [number, number | undefined];
  return m === undefined ? String(y - 1) : m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
const days = (s: State, p: string) => {
  const on = inside(p);
  return new Set([...s.history.filter((h) => h.complete).map((h) => dayOf(h.date)), ...s.checkins].filter(on));
};
const run = (keys: Set<string>) => {
  let best = 0, n = 0, last = 0;
  for (const k of [...keys].sort()) {
    const t = Math.round(Date.parse(`${k}T12:00:00Z`) / 864e5);
    n = t === last + 1 ? n + 1 : 1;
    last = t;
    best = Math.max(best, n);
  }
  return best;
};

export function recap(s: State, p: string) {
  const on = inside(p), list: SessionLog[] = s.history.filter((h) => on(dayOf(h.date))), active = days(s, p);
  const reps = list.reduce((a, h) => a + h.reps, 0);
  const by = new Map<string, number>();
  for (const h of list) for (const x of h.sets) if (EX[x.ex] && EX[x.ex]!.detect.kind !== 'hold' && !x.manual) by.set(x.ex, (by.get(x.ex) ?? 0) + x.done);
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  // Onde mais se subiu, sem misturar pesos na mochila.
  const up = [...new Set(list.flatMap((h) => h.sets.map((x) => x.ex)))].filter((ex) => EX[ex]).flatMap((ex) => {
    const log = exerciseLog(list, ex).filter((x) => !x.kg);
    if (log.length < 2) return [];
    const from = log[0]!.best, to = Math.max(...log.map((x) => x.best));
    return to > from ? [{ ex, from, to, k: to / Math.max(1, from) }] : [];
  }).sort((a, b) => b.k - a.k)[0];
  const muscles = setsPerMuscle(list).filter((x) => x.sets > 0).sort((a, b) => b.sets - a.sets).slice(0, 3);
  const nights = s.sleep.filter((x) => on(x.date) && x.h > 0).map((x) => x.h);
  const kg = s.weights.filter((w) => on(w.date)).sort((a, b) => a.date.localeCompare(b.date));
  const sum = (o: Record<string, number> | undefined) => Object.entries(o ?? {}).reduce((a, [k, v]) => (on(k) ? a + v : a), 0);
  return {
    period: p,
    workouts: list.filter((h) => h.complete).length,
    gym: s.checkins.filter(on).length,
    days: active.size,
    active,
    daysBefore: days(s, before(p)).size,
    run: run(active),
    reps,
    top: top && { ex: top[0], n: top[1] },
    up: up && { ex: up.ex, from: up.from, to: up.to },
    muscles,
    sleep: nights.length >= 5 ? { avg: nights.reduce((a, b) => a + b, 0) / nights.length, n: nights.length } : undefined,
    kg: kg.length >= 2 ? { from: kg[0]!.kg, to: kg[kg.length - 1]!.kg } : undefined,
    earned: Math.round(list.reduce((a, h) => a + (h.minutes ?? 0), 0) + sum(s.gymMinutes)),
    seen: Math.round(sum(s.scrollDays)),
  };
}
export type Recap = ReturnType<typeof recap>;
export const worth = (r: Recap) => r.days > 0 || r.reps > 0;

/** A que se oferece no Hoje: o ano na passagem de ano, e o mês anterior nos primeiros 3 dias de cada mês. */
export function offered(s: State, now = new Date()): string | null {
  const m = now.getMonth(), d = now.getDate(), y = now.getFullYear();
  const p = m === 11 && d >= 28 ? String(y) : m === 0 && d <= 5 ? String(y - 1) : d <= 3 ? before(dayKey(now).slice(0, 7)) : null;
  return p && worth(recap(s, p)) ? p : null;
}
export const periodName = (p: string) => (p.length === 4 ? p : new Date(`${p}-15T12:00:00`).toLocaleDateString('pt-PT', { month: 'long' }));
