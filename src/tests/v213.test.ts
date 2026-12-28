import { describe, expect, it } from 'vitest';
import { cleanState } from '../game/clean';
import { finishSession } from '../game/finish';
import { recovery } from '../game/recovery';
import { challengeBest, compareLast } from '../game/stats';
import { autoTarget, initialSlots, routineItems } from '../data/plan';
import { defaultState } from '../store';
import type { Profile, SetLog, State } from '../types';

const profile: Profile = { name: 'L', maxPush: 20, maxPull: 6, days: [1, 3, 5], gymDays: [], dumbbells: false };
const fresh = (): State => ({ ...defaultState(), profile, slots: initialSlots(profile) });
const now = new Date('2026-12-28T18:00:00');
const sets = (ex: string, n: number, done: number, more: Partial<SetLog> = {}): SetLog[] => Array.from({ length: n }, () => ({ ex, done, target: done, g: done, ...more }));

describe('treinos montados por ele', () => {
  it('o alvo sai do nível, e o que ele escreve manda', () => {
    const s = fresh();
    s.slots['push-main'] = { idx: 2, target: 14 };
    s.bests['wall-sit'] = 60;
    expect(autoTarget(s, 'pushup')).toBe(14);
    expect(autoTarget(s, 'knee-pushup')).toBeGreaterThan(10); // já dominado
    const items = routineItems(s, { id: 'a', name: 'A', items: [{ ex: 'pushup', sets: 3 }, { ex: 'squat', sets: 2, target: 33 }, { ex: 'já-não-existe', sets: 2 }] });
    expect(items.map((i) => [i.ex, i.sets, i.target])).toEqual([['pushup', 3, 14], ['squat', 2, 33]]);
  });
  it('com 6 séries conta como treino do dia, dá minutos e não mexe nos níveis', () => {
    const s = fresh(), items = routineItems(s, { id: 'a', name: 'Braços', items: [{ ex: 'pushup', sets: 3 }, { ex: 'pullup', sets: 3 }] }), before = structuredClone(s.slots);
    const r = finishSession(s, 'custom', items, [...sets('pushup', 3, 40), ...sets('pullup', 3, 20)], 100, 3, now, 'Braços');
    expect(r.complete).toBe(true);
    expect(r.minutes).toBeGreaterThan(0);
    expect(s.slots).toEqual(before);
    expect(s.history[0]!.name).toBe('Braços');
    expect(recovery(s, now).filter((x) => x.pct < 1).map((x) => x.kind)).toEqual(expect.arrayContaining(['push', 'pull']));
    expect(recovery(s, now).filter((x) => x.kind === 'legs').every((x) => x.pct === 1)).toBe(true);
    const short = finishSession(s, 'custom', items.slice(0, 1), sets('pushup', 3, 10), 10, 3, now);
    expect(short.complete).toBe(false);
  });
  it('um treino estragado não abre em branco', () => {
    const { state } = cleanState({ ...fresh(), routines: [{ id: 'a', name: 'A', items: [{ ex: 'pushup', sets: 3 }, { ex: 'xx', sets: 1 }] }, { id: 'b' }, 7] }, defaultState());
    expect(state.routines).toEqual([{ id: 'a', name: 'A', items: [{ ex: 'pushup', sets: 3 }] }]);
  });
});

describe('desafio de 1 minuto', () => {
  it('tem recorde próprio e não se mistura com as séries normais', () => {
    const s = fresh(), item = [{ slot: 'free', ex: 'pushup', sets: 1, target: 1, hold: false, noProgress: true }];
    const a = finishSession(s, 'snack', item, sets('pushup', 1, 30, { c: true }), 10, 3, now);
    expect(a.challenge).toEqual({ ex: 'pushup', done: 30, before: 0, manual: false });
    expect(a.minutes).toBeGreaterThan(0);
    expect(s.bests.pushup).toBeUndefined();
    const b = finishSession(s, 'snack', item, sets('pushup', 1, 33, { c: true, m: 5 }), 10, 3, now);
    expect(b.challenge!.before).toBe(30);
    expect(challengeBest(s.history, 'pushup')).toBe(30); // 5 das 33 foram contadas à mão
    expect(compareLast(s.history, sets('pushup', 1, 12))[0]!.diff).toBeNull();
  });
});
