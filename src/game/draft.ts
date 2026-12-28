// Rascunho do treino em curso, gravado a cada rep. Se o Android fechar a app a meio (ou outro ecrã se meter
// à frente), as reps e os minutos são recuperados em vez de se perderem.
import type { PlannedItem } from '../data/plan';
import type { SetLog, State, WorkoutKind } from '../types';
import { finishSession, type Summary } from './finish';
import { sequence } from './sequence';

const KEY = 'bombado.draft';

export interface Draft {
  at: string;
  kind: WorkoutKind;
  items: PlannedItem[];
  logs: SetLog[];
  xp: number;
  bestCombo: number;
  /** Nome do treino montado por ele. */
  name?: string;
  /** O treino ia a alternar exercícios. */
  alternate?: boolean;
}

export function saveDraft(d: Omit<Draft, 'at'>, now = new Date()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: now.toISOString(), ...d }));
  } catch {
    /* sem espaço: o treino continua, só não fica rascunho */
  }
}

export const clearDraft = () => localStorage.removeItem(KEY);

/** A série onde se ia: depois da última com registo (uma a meio conta como feita). */
export function resumeStep(items: PlannedItem[], logs: SetLog[], alternate = false) {
  const left = new Map<string, number>();
  for (const l of logs) left.set(l.ex, (left.get(l.ex) ?? 0) + 1);
  let at = 0;
  sequence(items, alternate).forEach(({ it }, i) => {
    const n = left.get(it.ex) ?? 0;
    if (!n) return;
    left.set(it.ex, n - 1);
    at = i + 1;
  });
  return at;
}

const FRESH_MS = 2 * 36e5;
/** Um treino do plano interrompido há menos de 2 horas e com séries por fazer: ainda se pode continuar. */
export function openDraft(now = new Date()): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Draft | null;
    if (!d || d.kind === 'snack' || !d.logs.some((l) => l.done > 0) || now.getTime() - Date.parse(d.at) > FRESH_MS) return null;
    return resumeStep(d.items, d.logs, d.alternate) < d.items.reduce((a, it) => a + it.sets, 0) ? d : null;
  } catch {
    return null;
  }
}

/** Fecha o treino que ficou a meio. Apaga o rascunho primeiro, para nunca contar duas vezes. */
export function recoverDraft(s: State): Summary | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  clearDraft();
  const d = JSON.parse(raw) as Draft;
  const logs = d.logs.filter((l) => l.done > 0);
  return logs.length ? finishSession(s, d.kind, d.items, logs, d.xp, d.bestCombo, new Date(d.at), d.name) : null;
}
