import { screenEarned } from '../game/extras';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildWorkout, dayKey, initialSlots, nextKind, progress } from '../data/plan';
import { finishSession } from '../game/finish';
import { applyShields, levelInfo, rollChest, streak, xpForLevel } from '../game/rewards';
import { defaultState } from '../store';
import type { Profile, SessionLog, State } from '../types';

const profile: Profile = { name: 'T', maxPush: 12, maxPull: 0, days: [1, 2, 3, 4, 5], gymDays: [6, 0], dumbbells: false };

function fresh(): State {
  const s = defaultState();
  s.profile = { ...profile };
  s.slots = initialSlots(profile);
  return s;
}
const log = (date: Date, complete = true): SessionLog => ({
  date: date.toISOString(), kind: 'push', xp: 0, reps: 0, sets: [], perfect: false, complete, bestCombo: 0,
});

describe('plano', () => {
  let s: State;
  beforeEach(() => (s = fresh()));

  it('escolhe a variante pelo teste', () => {
    const push = buildWorkout('push', s)[0]!;
    expect(push.ex).toBe('pushup');
    expect(push.target).toBe(8);
    expect(buildWorkout('pull', s)[0]!.ex).toBe('pullup-negative');
  });
  it('sem halteres não inclui exercícios de halteres', () => {
    expect(buildWorkout('pull', s).some((i) => i.ex.startsWith('db-'))).toBe(false);
    s.profile!.dumbbells = true;
    expect(buildWorkout('pull', s).some((i) => i.ex === 'db-row')).toBe(true);
  });
  it('rotação continua de onde ficou e ignora treinos incompletos', () => {
    expect(nextKind([])).toBe('push');
    expect(nextKind([{ ...log(new Date()), kind: 'push' }])).toBe('pull');
    expect(nextKind([{ ...log(new Date()), kind: 'push' }, { ...log(new Date(), false), kind: 'pull' }])).toBe('pull');
  });
  it('sobrecarga progressiva e desbloqueio', () => {
    const items = buildWorkout('push', s);
    const main = items[0]!;
    const ok = (t: number) => Array.from({ length: main.sets }, () => ({ ex: main.ex, done: t, target: t }));
    progress(s.slots, items, ok(main.target));
    expect(s.slots['push-main']!.target).toBe(9);
    s.slots['push-main']!.target = 20;
    const u = progress(s.slots, buildWorkout('push', s), ok(20));
    expect(u).toEqual([{ from: 'pushup', to: 'diamond-pushup' }]);
    expect(s.slots['push-main']).toEqual({ idx: 3, target: 6 });
  });
  it('alvo desce se falhar muito', () => {
    const items = buildWorkout('push', s);
    const main = items[0]!;
    progress(s.slots, items, Array.from({ length: main.sets }, () => ({ ex: main.ex, done: 2, target: 8 })));
    expect(s.slots['push-main']!.target).toBe(8); // já está no mínimo do intervalo
  });
});

describe('recompensas', () => {
  it('curva de níveis', () => {
    expect(levelInfo(0).level).toBe(1);
    expect(levelInfo(xpForLevel(5)).level).toBe(5);
    expect(levelInfo(xpForLevel(5) - 1).level).toBe(4);
  });
  it('streak ignora dias de descanso e hoje por fazer', () => {
    const s = fresh();
    // Sexta 11, segunda 14 e terça 15 de dezembro de 2026; hoje = quarta 16.
    s.history = [log(new Date(2026, 11, 11, 18)), log(new Date(2026, 11, 14, 18)), log(new Date(2026, 11, 15, 18))];
    expect(streak(s, new Date(2026, 11, 16, 9))).toBe(3);
    // Falhou quarta: na quinta a streak parte.
    expect(streak(s, new Date(2026, 11, 17, 9))).toBe(0);
  });
  it('escudo salva um dia falhado', () => {
    const s = fresh();
    s.history = [log(new Date(2026, 11, 14, 18)), log(new Date(2026, 11, 15, 18))];
    const today = new Date(2026, 11, 17, 9);
    expect(applyShields(s, today)).toEqual([dayKey(new Date(2026, 11, 16))]);
    expect(s.shields).toBe(0);
    expect(streak(s, today)).toBe(3);
  });
  it('baú determinístico', () => {
    expect(rollChest([], () => 0.5).rarity).toBe('comum');
    const leg = rollChest([], () => 0.005);
    expect(leg.rarity).toBe('lendário');
    expect(leg.shield).toBe(true);
    expect(leg.title).toBeTruthy();
  });
  it('fecho de treino perfeito dá bónus, baú e conquistas', () => {
    const s = fresh();
    const items = buildWorkout('push', s);
    const logs = items.flatMap((i) => Array.from({ length: i.sets }, () => ({ ex: i.ex, done: i.target, target: i.target })));
    const sum = finishSession(s, 'push', items, logs, 500, 30, new Date(2026, 11, 16, 7));
    expect(sum.complete && sum.perfect).toBe(true);
    expect(sum.chest).not.toBeNull();
    const ids = Object.keys(s.achievements);
    expect(ids).toEqual(expect.arrayContaining(['first', 'perfect', 'c25', 'early']));
    expect(s.xp).toBe(sum.xpAfter);
    expect(s.slots['push-main']!.target).toBe(9);
  });
  it('mini-série dá minutos e XP mas não conta como treino nem mexe na progressão', () => {
    const s = fresh();
    const items = buildWorkout('snack', s);
    expect(items).toHaveLength(1);
    const before = s.slots['push-main']!.target;
    const sum = finishSession(s, 'snack', items, [{ ex: items[0]!.ex, done: 12, target: items[0]!.target }], 60, 12);
    expect(sum.complete).toBe(false);
    expect(sum.reps).toBe(12);
    expect(s.xp).toBeGreaterThan(0);
    expect(s.slots['push-main']!.target).toBe(before);
    expect(screenEarned(s)).toBe(24); // 12 reps boas × 2 min (valor por defeito)
  });
  it('treino a meio não dá baú nem streak', () => {
    const s = fresh();
    const items = buildWorkout('push', s);
    const sum = finishSession(s, 'push', items, [{ ex: items[0]!.ex, done: 5, target: 8 }], 50, 5);
    expect(sum.complete).toBe(false);
    expect(sum.chest).toBeNull();
    expect(streak(s)).toBe(0);
  });
});
