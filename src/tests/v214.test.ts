import { describe, expect, it } from 'vitest';
import { cleanState } from '../game/clean';
import { closeGap, dishSum, FOOD } from '../data/foods';
import { defaultState } from '../store';

const sum = (l: { g: number }[]) => l.reduce((a, x) => a + x.g, 0);

describe('o que falta de proteína', () => {
  it('chega à meta com poucas coisas, sem exagerar', () => {
    for (const miss of [5, 15, 32, 50, 65]) {
      const l = closeGap({}, miss);
      expect(l.length).toBeGreaterThan(0);
      expect(l.length).toBeLessThanOrEqual(3);
      expect(sum(l)).toBeGreaterThanOrEqual(miss - 3);
      expect(sum(l)).toBeLessThan(miss + 15);
    }
    expect(closeGap({}, 200)).toHaveLength(3);
  });
  it('usa o que ele come, e nunca bolachas para chegar à proteína', () => {
    const food = { '2026-12-27': { snacks: [], meals: [], items: [{ id: 'bacalhau', n: 1 }, { id: 'bolachas', n: 3 }] } };
    expect(closeGap(food, 34).map((f) => f.id)).toEqual(['bacalhau']);
    expect(closeGap(food, 4).some((f) => f.id === 'bolachas')).toBe(false);
  });
});

it('refeição guardada: soma tudo e sobrevive a dados estragados', () => {
  const d = { id: 'a', name: 'Lanche', items: [{ id: 'skyr', n: 2 }], custom: [{ name: 'X', g: 5, kcal: 50 }] };
  expect(dishSum(d)).toEqual({ g: FOOD.skyr!.g * 2 + 5, kcal: FOOD.skyr!.kcal * 2 + 50 });
  const { state } = cleanState({ ...defaultState(), dishes: [d, { id: 'b', name: 'B' }, 3] }, defaultState());
  expect(state.dishes).toEqual([d, { id: 'b', name: 'B', items: [], custom: [] }]);
});
