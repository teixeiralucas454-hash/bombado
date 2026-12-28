// Recuperação muscular (ideia do mapa de recuperação do Fitbod): cada grupo fica pronto ~48 h depois de treinado.
import { partOf } from '../data/plan';
import type { State, WorkoutKind } from '../types';

const RECOVERY_H = 48;
export const GROUPS: Record<'push' | 'pull' | 'legs', string[]> = {
  push: ['Peito', 'Ombros', 'Tríceps'],
  pull: ['Costas', 'Bíceps', 'Abdominais'],
  legs: ['Quadríceps', 'Glúteos', 'Posteriores'],
};

export function recovery(s: State, now = new Date()) {
  const out: { group: string; kind: WorkoutKind; pct: number }[] = [];
  for (const [kind, groups] of Object.entries(GROUPS) as [WorkoutKind, string[]][]) {
    // Corpo inteiro treina tudo; o treino rápido é leve e não conta.
    const last = s.history.findLast((h) => h.complete && (h.kind === kind || h.kind === 'full' || (h.kind === 'custom' && h.sets.some((x) => x.done > 0 && partOf(x.ex) === kind))));
    const hours = last ? (now.getTime() - new Date(last.date).getTime()) / 36e5 : Infinity;
    const pct = Math.max(0, Math.min(1, hours / RECOVERY_H));
    for (const group of groups) out.push({ group, kind, pct });
  }
  return out;
}
