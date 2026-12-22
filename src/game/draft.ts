// Rascunho do treino em curso, gravado a cada rep. Se o Android fechar a app a meio (ou outro ecrã se meter
// à frente), as reps e os minutos são recuperados em vez de se perderem.
import type { PlannedItem } from '../data/plan';
import type { SetLog, State, WorkoutKind } from '../types';
import { finishSession, type Summary } from './finish';

const KEY = 'bombado.draft';

export interface Draft {
  at: string;
  kind: WorkoutKind;
  items: PlannedItem[];
  logs: SetLog[];
  xp: number;
  bestCombo: number;
}

export function saveDraft(d: Omit<Draft, 'at'>, now = new Date()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: now.toISOString(), ...d }));
  } catch {
    /* sem espaço: o treino continua, só não fica rascunho */
  }
}

export const clearDraft = () => localStorage.removeItem(KEY);

/** Fecha o treino que ficou a meio. Apaga o rascunho primeiro, para nunca contar duas vezes. */
export function recoverDraft(s: State): Summary | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  clearDraft();
  const d = JSON.parse(raw) as Draft;
  const logs = d.logs.filter((l) => l.done > 0);
  return logs.length ? finishSession(s, d.kind, d.items, logs, d.xp, d.bestCombo, new Date(d.at)) : null;
}
