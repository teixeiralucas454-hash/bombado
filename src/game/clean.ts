// Arruma dados guardados antes de os usar: um registo partido deita-se fora sozinho, em vez de deixar a app em branco.
import { EX } from '../data/exercises';
import { WORKOUTS } from '../data/plan';
import type { Profile, SessionLog, State } from '../types';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown): x is string => typeof x === 'string';
const when = (x: unknown): x is string => str(x) && !Number.isNaN(Date.parse(x));

/** Devolve o estado completo e quantos registos ficaram de fora. */
export function cleanState(input: unknown, base: State): { state: State; dropped: number } {
  const src = isObj(input) ? input : {};
  let dropped = 0;
  const list = <T>(x: unknown, ok: (o: Obj) => boolean, fix: (o: Obj) => unknown = (o) => o): T[] => {
    if (!Array.isArray(x)) return [];
    const good = x.filter((o) => isObj(o) && ok(o)).map((o) => fix(o as Obj));
    dropped += x.length - good.length;
    return good as T[];
  };
  const texts = (x: unknown, ok: (s: string) => boolean = () => true) => {
    if (!Array.isArray(x)) return [];
    const good = x.filter((s): s is string => str(s) && ok(s));
    dropped += x.length - good.length;
    return good;
  };
  const record = <T>(x: unknown, ok: (v: unknown) => boolean, fix: (v: unknown) => unknown = (v) => v): Record<string, T> => {
    if (!isObj(x)) return {};
    const all = Object.entries(x), good = all.filter(([, v]) => ok(v));
    dropped += all.length - good.length;
    return Object.fromEntries(good.map(([k, v]) => [k, fix(v)])) as Record<string, T>;
  };
  const maybe = <T>(x: unknown, make: () => T) => (x === undefined || x === null ? undefined : make());
  const orElse = (x: unknown, d: number) => (num(x) ? x : d);

  const session = (o: Obj) => ({
    ...o,
    xp: orElse(o.xp, 0),
    reps: orElse(o.reps, 0),
    bestCombo: orElse(o.bestCombo, 0),
    sets: list(o.sets, (s) => str(s.ex) && num(s.done), (s) => ({ ...s, target: orElse(s.target, s.done as number) })),
  });
  // Uma definição com o tipo trocado volta ao valor de origem.
  const settings = (d: State['settings'], x: unknown) =>
    ({ ...d, ...Object.fromEntries(Object.entries(isObj(x) ? x : {}).filter(([k, v]) => !(k in d) || typeof v === typeof d[k as keyof typeof d])) });
  const p = src.profile;
  const profile: Profile | null = isObj(p)
    ? ({ ...p, name: str(p.name) ? p.name : 'Lucas', maxPush: orElse(p.maxPush, 8), maxPull: orElse(p.maxPull, 0), days: Array.isArray(p.days) ? p.days.filter(num) : [1, 3, 5], gymDays: Array.isArray(p.gymDays) ? p.gymDays.filter(num) : [], dumbbells: !!p.dumbbells } as Profile)
    : null;

  const state = {
    ...base,
    ledger: undefined,
    chains: undefined,
    ...src,
    v: 1,
    profile,
    settings: settings(base.settings, src.settings),
    xp: orElse(src.xp, base.xp),
    shields: orElse(src.shields, base.shields),
    screenSpent: orElse(src.screenSpent, base.screenSpent),
    history: list<SessionLog>(src.history, (o) => when(o.date) && str(o.kind) && o.kind in WORKOUTS, session),
    month: isObj(src.month) && ['push', 'pull', 'legs'].includes(src.month.g as string) && when(src.month.from) && num(src.month.n) && src.month.n > 0 ? src.month : undefined,
    routines: maybe(src.routines, () => list(src.routines, (o) => str(o.id) && str(o.name) && Array.isArray(o.items), (o) => ({ ...o, items: list(o.items, (i) => str(i.ex) && i.ex in EX && num(i.sets) && i.sets >= 1) })).filter((r) => (r as { items: unknown[] }).items.length)),
    checkins: texts(src.checkins, when),
    usedShields: texts(src.usedShields, when),
    titles: texts(src.titles),
    title: str(src.title) ? src.title : null,
    quests: isObj(src.quests) ? src.quests : null,
    bossClaimed: texts(src.bossClaimed),
    slots: record(src.slots, (v) => isObj(v) && num(v.idx) && num(v.target)),
    bests: record(src.bests, num),
    totals: record(src.totals, num),
    achievements: record(src.achievements, num),
    habits: record(src.habits, Array.isArray),
    physique: list(src.physique, (o) => when(o.date) && str(o.photoId), (o) => ({ ...o, focus: Array.isArray(o.focus) ? o.focus : [] })),
    weights: list(src.weights, (o) => when(o.date) && num(o.kg)),
    sleep: list(src.sleep, (o) => when(o.date) && num(o.h), (o) => ({ ...o, feel: num(o.feel) ? o.feel : 1 })),
    pain: list(src.pain, (o) => when(o.date) && Array.isArray(o.areas)),
    measures: list(src.measures, (o) => when(o.date)),
    food: record(src.food, isObj, (v) => ({ ...(v as Obj), snacks: Array.isArray((v as Obj).snacks) ? (v as Obj).snacks : [], meals: Array.isArray((v as Obj).meals) ? (v as Obj).meals : [],
      items: maybe((v as Obj).items, () => list((v as Obj).items, (i) => str(i.id) && num(i.n))), custom: maybe((v as Obj).custom, () => list((v as Obj).custom, (c) => str(c.name) && num(c.g) && num(c.kcal))) })),
    dishes: maybe(src.dishes, () => list(src.dishes, (o) => str(o.id) && str(o.name), (o) => ({ ...o, items: list(o.items, (i) => str(i.id) && num(i.n)), custom: list(o.custom, (c) => str(c.name) && num(c.g) && num(c.kcal)) }))),
    away: isObj(src.away) && when(src.away.until) ? src.away : null,
    scrollDays: maybe(src.scrollDays, () => record(src.scrollDays, num)),
    naps: maybe(src.naps, () => record(src.naps, Array.isArray)),
    gymParts: maybe(src.gymParts, () => record(src.gymParts, Array.isArray)),
    gymMinutes: maybe(src.gymMinutes, () => record(src.gymMinutes, num)),
    deleted: maybe(src.deleted, () => record(src.deleted, num)),
    photosDeleted: maybe(src.photosDeleted, () => texts(src.photosDeleted)),
  } as unknown as State;
  return { state, dropped };
}
