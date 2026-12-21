// Junta dois progressos (este telemóvel e a nuvem) sem perder treinos de nenhum dos lados.
import { scrubPhotos } from '../game/physiqueLog';
import type { State } from '../types';

const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];
const byKey = <T>(a: T[], b: T[], key: (x: T) => string) => {
  const m = new Map<string, T>();
  for (const x of [...a, ...b]) m.set(key(x), x);
  return [...m.values()];
};
const maxRec = (a: Record<string, number>, b: Record<string, number>) => {
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = Math.max(o[k] ?? -Infinity, v);
  return o;
};
const minRec = (a: Record<string, number>, b: Record<string, number>) => {
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = Math.min(o[k] ?? Infinity, v);
  return o;
};
const empty = (s: State) => !s.profile && s.history.length === 0 && s.xp === 0;

export function mergeStates(local: State, remote: State): State {
  if (empty(local)) return remote;
  if (empty(remote)) return local;
  const newer = (remote.updatedAt ?? '') > (local.updatedAt ?? '') ? remote : local;
  const photosDeleted = union(local.photosDeleted ?? [], remote.photosDeleted ?? []).slice(-200);
  const habits: Record<string, string[]> = { ...local.habits };
  for (const [k, v] of Object.entries(remote.habits ?? {})) habits[k] = union(habits[k] ?? [], v);
  return {
    ...newer,
    profile: newer.profile ?? local.profile ?? remote.profile,
    xp: Math.max(local.xp, remote.xp),
    bests: maxRec(local.bests, remote.bests),
    totals: maxRec(local.totals, remote.totals),
    achievements: minRec(local.achievements, remote.achievements),
    history: byKey(local.history, remote.history, (h) => `${h.date}|${h.kind}`).sort((a, b) => a.date.localeCompare(b.date)),
    checkins: union(local.checkins, remote.checkins).sort(),
    gymParts: { ...(remote.gymParts ?? {}), ...(local.gymParts ?? {}) },
    gymMinutes: { ...(remote.gymMinutes ?? {}), ...(local.gymMinutes ?? {}) },
    usedShields: union(local.usedShields, remote.usedShields).sort(),
    titles: union(local.titles, remote.titles),
    bossClaimed: union(local.bossClaimed ?? [], remote.bossClaimed ?? []),
    photosDeleted,
    // Para a mesma avaliação ganha o lado mais recente (uma foto substituída não volta atrás).
    physique: scrubPhotos(byKey(newer === local ? remote.physique : local.physique, newer.physique, (p) => p.date), photosDeleted).sort((a, b) => a.date.localeCompare(b.date)),
    weights: byKey(local.weights, remote.weights, (w) => w.date).sort((a, b) => a.date.localeCompare(b.date)),
    habits,
    sleep: byKey(local.sleep ?? [], remote.sleep ?? [], (x) => x.date).sort((a, b) => a.date.localeCompare(b.date)),
    measures: byKey(local.measures ?? [], remote.measures ?? [], (x) => x.date).sort((a, b) => a.date.localeCompare(b.date)),
    food: { ...(local.food ?? {}), ...(remote.food ?? {}), ...(newer.food ?? {}) },
    screenSpent: Math.max(local.screenSpent ?? 0, remote.screenSpent ?? 0),
    scrollDays: { ...(remote.scrollDays ?? {}), ...(local.scrollDays ?? {}) },
    screenUntil: [local.screenUntil, remote.screenUntil].filter(Boolean).sort().pop() ?? null,
    backupAt: [local.backupAt, remote.backupAt].filter(Boolean).sort().pop() ?? null,
    updatedAt: newer.updatedAt,
  };
}
