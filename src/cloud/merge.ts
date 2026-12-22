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
  const older = newer === local ? remote : local; // no mesmo dia ganha o registo mais recente
  // O gasto de um lado ainda por corrigir (1.3 ou antes) tem descontos repetidos: não entra.
  const spent = [local, remote].filter((s) => (s.ledger ?? 0) === Math.max(local.ledger ?? 0, remote.ledger ?? 0));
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
    physique: scrubPhotos(byKey(older.physique, newer.physique, (p) => p.date), photosDeleted).sort((a, b) => a.date.localeCompare(b.date)),
    weights: byKey(older.weights, newer.weights, (w) => w.date).sort((a, b) => a.date.localeCompare(b.date)),
    habits,
    sleep: byKey(older.sleep ?? [], newer.sleep ?? [], (x) => x.date).sort((a, b) => a.date.localeCompare(b.date)),
    measures: byKey(older.measures ?? [], newer.measures ?? [], (x) => x.date).sort((a, b) => a.date.localeCompare(b.date)),
    food: { ...(older.food ?? {}), ...(newer.food ?? {}) },
    naps: { ...(older.naps ?? {}), ...(newer.naps ?? {}) },
    screenBonus: Math.max(local.screenBonus ?? 0, remote.screenBonus ?? 0),
    screenSpent: Math.max(...spent.map((s) => s.screenSpent ?? 0)),
    ledger: spent[0]!.ledger,
    scrollDays: Object.assign({}, ...[...spent].reverse().map((s) => s.scrollDays)),
    screenUntil: [local.screenUntil, remote.screenUntil].filter(Boolean).sort().pop() ?? null,
    backupAt: [local.backupAt, remote.backupAt].filter(Boolean).sort().pop() ?? null,
    updatedAt: newer.updatedAt,
  };
}

/** Iguais sem olhar à ordem das chaves: a base de dados devolve o JSON com outra ordem. */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b || (a ?? undefined) === (b ?? undefined)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameData(x[k], y[k]));
}
