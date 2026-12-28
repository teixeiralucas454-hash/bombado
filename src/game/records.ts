// Corrigir e apagar registos (peso, fita, sono, treinos). O que se apaga deixa uma marca, para a cópia na nuvem não o trazer de volta.
import { EX } from '../data/exercises';
import { dayKey } from '../data/plan';
import type { State } from '../types';
import { capBank } from './extras';

export type Kind = 'w' | 'm' | 's' | 'h' | 'g'; // peso, medidas, sono, treino, ginásio
const bury = (s: State, key: string) => void (s.deleted = { ...(s.deleted ?? {}), [key]: Date.now() });
const revive = (s: State, key: string) => {
  if (!s.deleted?.[key]) return;
  s.deleted = { ...s.deleted };
  delete s.deleted[key];
};
const put = <T extends { date: string }>(l: T[], x: T) => [...l.filter((y) => y.date !== x.date), x].sort((a, b) => a.date.localeCompare(b.date));

/** O peso do perfil é sempre o da última pesagem. */
function syncWeight(s: State) {
  const last = s.weights[s.weights.length - 1];
  if (last && s.profile) s.profile.weightKg = last.kg;
}
export function setWeight(s: State, date: string, kg: number) {
  s.weights = put(s.weights, { date, kg });
  revive(s, `w:${date}`);
  syncWeight(s);
}
export function removeWeight(s: State, date: string) {
  s.weights = s.weights.filter((x) => x.date !== date);
  bury(s, `w:${date}`);
  syncWeight(s);
}

export type Measure = State['measures'][number];
export function setMeasure(s: State, m: Measure) {
  s.measures = put(s.measures, m);
  revive(s, `m:${m.date}`);
}
export function removeMeasure(s: State, date: string) {
  s.measures = s.measures.filter((x) => x.date !== date);
  bury(s, `m:${date}`);
}

export function setNight(s: State, date: string, h: number, feel: 0 | 1 | 2) {
  s.sleep = put(s.sleep, { date, h, feel }).slice(-90);
  revive(s, `s:${date}`);
}
export function removeNight(s: State, date: string) {
  s.sleep = s.sleep.filter((x) => x.date !== date);
  bury(s, `s:${date}`);
}

/** Apaga um treino: saem o XP, os minutos e as reps dele. Os níveis dos exercícios ficam. */
export function removeSession(s: State, date: string, kind: string) {
  const i = s.history.findIndex((h) => h.date === date && h.kind === kind);
  if (i < 0) return false;
  const [h] = s.history.splice(i, 1);
  burySession(s, h!);
  s.xp = Math.max(0, s.xp - h!.xp);
  for (const set of h!.sets) {
    if (EX[set.ex]?.detect.kind !== 'hold') s.totals[set.ex] = Math.max(0, (s.totals[set.ex] ?? 0) - set.done);
    const best = Math.max(0, ...s.history.flatMap((x) => x.sets.filter((y) => y.ex === set.ex && !y.manual && !y.c).map((y) => y.done - (y.m ?? 0))));
    if (best) s.bests[set.ex] = best;
    else delete s.bests[set.ex];
  }
  capBank(s);
  return true;
}
export const burySession = (s: State, h: { date: string; kind: string }) => bury(s, `h:${h.date}|${h.kind}`);
export const reviveSession = (s: State, h: { date: string; kind: string }) => revive(s, `h:${h.date}|${h.kind}`);
export const buryGym = (s: State, k: string) => bury(s, `g:${k}`);
export const reviveGym = (s: State, k: string) => revive(s, `g:${k}`);

// ---------------------------------------------------------------- férias e pausas
export const awayNow = (s: State, k = dayKey(new Date())) => (s.away && (s.away.from ?? '') <= k && s.away.until >= k ? s.away : null);
/** Nesse dia está de férias com os reels livres? */
export const freeDay = (s: State, k = dayKey(new Date())) => {
  const a = awayNow(s, k);
  return a?.why === 'ferias' && !a.block;
};
/** Pausa marcada que ainda não começou. */
export const awayNext = (s: State, k = dayKey(new Date())) => (s.away?.from && s.away.from > k ? s.away : null);
export function daysBetween(from: string, until: string) {
  const [y, m, d] = from.split('-').map(Number) as [number, number, number];
  const out: string[] = [];
  for (let i = 0; i < 400; i++) {
    const k = dayKey(new Date(y, m - 1, d + i));
    if (k > until) break;
    out.push(k);
  }
  return out;
}
/** Tira os dias de pausa que ainda não passaram. */
export function endAway(s: State, t = dayKey(new Date())) {
  const a = s.away;
  if (a) s.usedShields = s.usedShields.filter((d) => d <= t || d > a.until || d < (a.from ?? ''));
  s.away = null;
}
/** Marca a pausa e protege a streak nesses dias. */
export function setAway(s: State, from: string, until: string, why: 'ferias' | 'doente', t = dayKey(new Date()), block = false) {
  if (until < from || until < t) return false;
  endAway(s, t);
  s.away = { from, until, why, ...(why === 'ferias' && block ? { block: true } : {}) };
  s.usedShields = [...new Set([...s.usedShields, ...daysBetween(from, until)])].sort();
  return true;
}
