import { expect, it } from 'vitest';
import { alternatives, buildWorkout, swapped } from '../data/plan';
import { EX } from '../data/exercises';
import { finishSession } from '../game/finish';
import { defaultState } from '../store';

const now = new Date(2026, 11, 28, 18);

it('trocar: só o mesmo músculo, sem repetir, sem halteres que ele não tem e perto do nível dele', () => {
  const s = defaultState(), items = buildWorkout('push', s, now), it0 = items[0]!;
  const alt = alternatives(s, it0, items, now);
  expect(alt.length).toBeGreaterThan(0);
  for (const ex of alt) {
    expect(EX[ex]!.muscles.split(/[ ,]/)[0]).toBe(EX[it0.ex]!.muscles.split(/[ ,]/)[0]);
    expect(EX[ex]!.equipment).not.toBe('dumbbells');
    expect(items.some((x) => x.ex === ex)).toBe(false);
  }
  expect(alt).not.toContain('decline-pushup');
});

it('trocar: o treino conta e o nível do exercício trocado fica igual', () => {
  const s = defaultState(), items = buildWorkout('push', s, now);
  const before = structuredClone(s.slots[items[0]!.slot]);
  items[0] = swapped(s, items[0]!, alternatives(s, items[0]!, items, now)[0]!);
  const logs = items.flatMap((i) => Array.from({ length: i.sets }, () => ({ ex: i.ex, done: i.target, target: i.target, g: i.target, a: i.target, q: 1 })));
  const r = finishSession(s, 'push', items, logs, 0, 0, now);
  expect(r.complete).toBe(true);
  expect(s.slots[items[0]!.slot]).toEqual(before);
});
