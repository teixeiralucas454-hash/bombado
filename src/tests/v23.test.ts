import { describe, expect, it } from 'vitest';
import { WORKOUTS, type PlannedItem } from '../data/plan';
import { resumeStep } from '../game/draft';
import { pairs, planMinutes, sequence, swaps } from '../game/sequence';
import type { SetLog } from '../types';

const item = (ex: string, sets: number, more: Partial<PlannedItem> = {}): PlannedItem => ({ slot: ex, ex, sets, target: 10, hold: false, ...more });
const set = (ex: string): SetLog => ({ ex, done: 5, target: 10 });
const show = (items: PlannedItem[], alt = true) => sequence(items, alt).map((s) => `${s.it.ex} ${s.set}`);

describe('alternar exercícios', () => {
  const items = [item('pushup', 3), item('pike-pushup', 1), item('plank', 2)];
  it('intercala os que não usam os mesmos músculos e deixa os outros seguidos', () => {
    expect(show(items)).toEqual(['pushup 1', 'plank 1', 'pushup 2', 'plank 2', 'pushup 3', 'pike-pushup 1']);
    expect(show(items, false)).toEqual(['pushup 1', 'pushup 2', 'pushup 3', 'pike-pushup 1', 'plank 1', 'plank 2']);
  });
  it('nunca junta o teste do mês, a mobilidade ou dois exercícios na barra', () => {
    expect(pairs([item('pushup', 3, { test: true }), item('plank', 2)])).toEqual([]);
    expect(pairs([item('pullup', 3), item('hanging-knee-raise', 2)])).toEqual([]);
    expect(pairs([item('pushup', 3), item('hip-flexor', 1, { slot: 'mob-hip' })])).toEqual([]);
  });
  it('faz sempre todas as séries, em qualquer treino', () => {
    for (const w of Object.values(WORKOUTS)) {
      const all = w.slots.filter((s) => s.chain.length).map((s) => item(s.chain[0]!, s.sets, { slot: s.id }));
      expect(show(all).sort()).toEqual(show(all, false).sort());
      expect(planMinutes(all, true, 90)).toBeLessThanOrEqual(planMinutes(all, false, 90));
    }
  });
  it('descansa metade só ao passar para o par', () => {
    const s = sequence(items, true);
    expect(s.map((x, i) => swaps(s[i - 1], x))).toEqual([false, true, true, true, true, false]);
  });
  it('continua na série certa depois de interrompido', () => {
    expect(resumeStep(items, [set('pushup'), set('plank'), set('pushup')], true)).toBe(3);
    expect(resumeStep(items, [set('pushup'), set('pushup')], true)).toBe(3); // saltou a prancha
  });
});
