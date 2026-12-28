// Versão 2.11: no topo da escada, o plano junta quilos na mochila.
import { describe, expect, it } from 'vitest';
import { buildWorkout, coach, dropPack, initialSlots, packSlot, progress } from '../data/plan';
import { targets, weakPoint } from '../game/body';
import { finishSession } from '../game/finish';
import { compareLast, weeksToGoal } from '../game/stats';
import { defaultState } from '../store';
import type { Profile, SessionLog, SetLog, State } from '../types';

const profile: Profile = { name: 'Lucas', maxPush: 40, maxPull: 14, days: [1, 2, 3, 4, 5], gymDays: [], dumbbells: false, weightKg: 85 };
const now = new Date(2027, 0, 5, 18);
function top(): State {
  const s = defaultState();
  s.profile = { ...profile };
  s.slots = { ...initialSlots(profile), 'push-main': { idx: 5, target: 18 }, 'pull-main': { idx: 2, target: 15 } };
  return s;
}
const all = (s: State, kind: 'push' | 'pull') => {
  const items = buildWorkout(kind, s, now);
  return { items, logs: items.flatMap((i) => Array.from({ length: i.sets }, (): SetLog => ({ ex: i.ex, done: i.target, target: i.target, ...(i.kg ? { w: i.kg } : {}) }))) };
};

describe('mochila', () => {
  it('no topo passa a 5 kg com menos reps, e depois sobe de 2,5 em 2,5', () => {
    const s = top(), a = all(s, 'push');
    const r = finishSession(s, 'push', a.items, a.logs, 0, 0, now);
    expect(s.slots['push-main']).toEqual({ idx: 5, target: 14, kg: 5 });
    expect(r.goals['decline-pushup']).toEqual({ target: 14, kg: 5 });
    s.history[0]!.sets[0]!.t = true; // o teste do mês já está feito
    s.slots['push-main']!.target = 18;
    const b = all(s, 'push');
    expect(b.items[0]).toMatchObject({ ex: 'decline-pushup', kg: 5 });
    progress(s.slots, b.items, b.logs);
    expect(s.slots['push-main']).toEqual({ idx: 5, target: 14, kg: 7.5 });
  });
  it('na barra pára nos 10 kg, e o alvo não cresce sem fim', () => {
    const s = top();
    s.slots['pull-main'] = { idx: 2, target: 15, kg: 10 };
    const a = all(s, 'pull');
    progress(s.slots, a.items, a.logs);
    expect(s.slots['pull-main']).toEqual({ idx: 2, target: 15, kg: 10 });
  });
  it('só no topo da escada, e nunca na mini-série nem no teste do mês', () => {
    const s = top();
    s.slots['push-main'] = { idx: 5, target: 14, kg: 5 };
    expect(packSlot(s, 'pushup')).toBeNull();
    expect(buildWorkout('snack', s, now)[0]!.kg).toBeUndefined();
    s.history.push({ date: new Date(2026, 11, 28).toISOString(), kind: 'legs', xp: 0, reps: 0, sets: [], perfect: false, complete: true, bestCombo: 0 });
    const t = buildWorkout('push', s, now)[0]!;
    expect(t.test).toBe(true);
    expect(t.kg).toBeUndefined();
    // Feito sem peso: o alvo com peso fica como estava.
    progress(s.slots, [t], Array.from({ length: t.sets }, () => ({ ex: t.ex, done: 30, target: t.target, t: true })));
    expect(s.slots['push-main']).toEqual({ idx: 5, target: 14, kg: 5 });
  });
  it('desligada, não há quilos e volta às reps do topo', () => {
    const s = top();
    s.profile!.pack = false;
    s.slots['push-main'] = { idx: 5, target: 14, kg: 5 };
    dropPack(s);
    expect(s.slots['push-main']).toEqual({ idx: 5, target: 18 });
    const a = all(s, 'push');
    finishSession(s, 'push', a.items, a.logs, 0, 0, now);
    expect(s.slots['push-main']!.kg).toBeUndefined();
    expect(coach(s, now, 'push').notes.join()).toMatch(/está fácil/);
  });
  it('com outro peso as reps não se comparam, nem contam para a previsão', () => {
    const log = (d: number, done: number, w?: number): SessionLog => ({ date: new Date(2027, 0, d).toISOString(), kind: 'pull', xp: 0, reps: done, sets: [{ ex: 'pullup', done, target: 8, w }], perfect: false, complete: true, bestCombo: 0 });
    expect(compareLast([log(1, 15)], [{ ex: 'pullup', done: 11, target: 11, w: 5 }])[0]).toMatchObject({ kg: 5, dkg: 5 });
    expect(weeksToGoal([log(1, 5), log(2, 6), log(3, 7), log(4, 8), log(5, 3, 5)], ['pullup'], 10, 3)!.now).toBe(8);
  });
});

describe('corpo', () => {
  it('braços atrasados sem halteres ganham também uma série na barra', () => {
    const s = top();
    s.measures = [{ date: '2027-01-02', arm: 30, chest: 110, waist: 80, shoulders: 130 }];
    expect(weakPoint(s).label).toBe('braços');
    expect(weakPoint(s).slots).toContain('pull-main');
  });
  it('uma cintura medida há meses não manda cortar na comida', () => {
    const s = top();
    s.weights = [0, 7, 14, 21].map((d) => ({ date: `2027-01-${String(5 + d).padStart(2, '0')}`, kg: 85 + (d / 7) * 0.3 }));
    s.measures = [{ date: '2025-01-01', waist: 80 }, { date: '2025-03-01', waist: 85 }];
    expect(targets(s, new Date(2027, 0, 27)).line).toMatch(/Bom ritmo/);
  });
});
