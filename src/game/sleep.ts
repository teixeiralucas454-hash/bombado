// Sono do dia = noite + sonecas.
import { dayKey } from '../data/plan';
import type { State } from '../types';

export const napMin = (s: State, k: string) => (s.naps?.[k] ?? []).reduce((a, b) => a + b, 0);

/** Horas do dia com as sonecas somadas, ou null se a noite não foi registada. */
export function sleepHours(s: State, k: string) {
  const night = s.sleep.find((x) => x.date === k);
  return night ? night.h + napMin(s, k) / 60 : null;
}

export function addNap(s: State, min: number, now = new Date()) {
  const m = Math.round(min);
  if (!Number.isFinite(m) || m < 1 || m > 300) return false;
  const k = dayKey(now);
  s.naps = { ...(s.naps ?? {}), [k]: [...(s.naps?.[k] ?? []), m] };
  for (const old of Object.keys(s.naps).sort().slice(0, -90)) delete s.naps[old];
  return true;
}

/** Tirar um engano deixa a lista do dia (mesmo vazia), para a cópia na nuvem não a trazer de volta. */
export function removeNap(s: State, i: number, now = new Date()) {
  const k = dayKey(now);
  s.naps = { ...(s.naps ?? {}), [k]: (s.naps?.[k] ?? []).filter((_, j) => j !== i) };
}

/** "7 h 30" */
export const fmtHours = (h: number) => {
  const m = Math.round(h * 60);
  return m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`;
};
