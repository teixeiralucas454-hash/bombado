import { describe, expect, it } from 'vitest';
import { buildWorkout, initialSlots } from '../data/plan';
import { ensureQuests, updateQuests } from '../game/quests';
import { gradeOf } from '../pose/engine';
import { chooseFocus } from '../pose/physique';
import { defaultState } from '../store';

const fresh = () => {
  const s = defaultState();
  s.profile = { name: 'L', maxPush: 12, maxPull: 0, days: [1, 2, 3, 4, 5], gymDays: [6, 0], dumbbells: false, heightCm: 186, weightKg: 85 };
  s.slots = initialSlots(s.profile);
  return s;
};

describe('notas', () => {
  it('limiares', () => {
    expect(gradeOf(0.9)).toBe('A');
    expect(gradeOf(0.75)).toBe('B');
    expect(gradeOf(0.5)).toBe('C');
  });
});

describe('missões', () => {
  it('são as mesmas no mesmo dia e renovam no dia seguinte', () => {
    const s = fresh();
    const a = ensureQuests(s, new Date(2026, 11, 19)).list.map((q) => q.kind);
    s.quests = null;
    expect(ensureQuests(s, new Date(2026, 11, 19)).list.map((q) => q.kind)).toEqual(a);
    expect(ensureQuests(s, new Date(2026, 11, 20)).day).toBe('2026-12-20');
    expect(new Set(a).size).toBe(3);
  });
  it('completar as 3 dá XP e baú uma única vez', () => {
    const s = fresh();
    const d = new Date(2026, 11, 19);
    ensureQuests(s, d);
    const huge = { reps: 999, combo: 999, aReps: 999, hold: 999, mainReps: 999, complete: true, perfect: true, active: true };
    const r = updateQuests(s, huge, d);
    expect(r.done).toHaveLength(3);
    expect(r.chest).not.toBeNull();
    expect(updateQuests(s, huge, d).chest).toBeNull();
    expect(s.xp).toBeGreaterThanOrEqual(150);
  });
});

describe('foco do físico', () => {
  it('escolhe o ponto mais atrasado', () => {
    expect(chooseFocus({ vtaper: 1.25, arm: 0.36, thigh: 0.58 })[0]!.label).toBe('Costas largas e ombros');
    expect(chooseFocus({ vtaper: 1.55, arm: 0.26, thigh: 0.58 })[0]!.label).toBe('Braços');
  });
  it('slot em foco ganha uma série', () => {
    const s = fresh();
    const chest = () => buildWorkout('push', s).find((i) => i.slot === 'push-main')!.sets;
    const before = chest();
    s.measures = [{ date: '2026-12-20', shoulders: 130, chest: 95, arm: 38, waist: 82 }];
    expect(chest()).toBe(before + 1);
  });
});
