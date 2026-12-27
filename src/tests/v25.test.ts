import { describe, expect, it } from 'vitest';
import { cleanState } from '../game/clean';
import { defaultState } from '../store';

const now = '2026-12-20T18:00:00.000Z';
const good = () => ({
  ...defaultState(),
  profile: { name: 'Lucas', maxPush: 12, maxPull: 2, days: [1, 3], gymDays: [], dumbbells: false, weightKg: 85 },
  history: [{ date: now, kind: 'push' as const, xp: 1, reps: 2, sets: [{ ex: 'pushup', done: 8, target: 8, g: 8 }], perfect: true, complete: true, bestCombo: 3, minutes: 4 }],
  weights: [{ date: now, kg: 85 }], sleep: [{ date: '2026-12-20', h: 8, feel: 2 as const }], checkins: ['2026-12-19'],
  food: { '2026-12-20': { snacks: ['iogurte'], meals: [1 as const, null], custom: [{ name: 'Pão', g: 5, kcal: 90 }] } },
  naps: { '2026-12-20': [20] }, away: { until: '2026-12-30', why: 'ferias' as const, block: true }, deleted: { 'w:x': 1 }, gymParts: { '2026-12-19': ['peito' as const] },
});

describe('arrumar os dados guardados', () => {
  it('dados bons ficam exatamente iguais', () => {
    const g = good();
    const { state, dropped } = cleanState(JSON.parse(JSON.stringify(g)), defaultState());
    expect(dropped).toBe(0);
    expect(JSON.parse(JSON.stringify(state))).toEqual(JSON.parse(JSON.stringify(g)));
  });
  it('um campo que esta versão não conhece não se perde', () => {
    expect((cleanState({ ...good(), novo: 7 }, defaultState()).state as unknown as { novo: number }).novo).toBe(7);
  });
  it('deita fora só o registo partido', () => {
    const g = good() as unknown as Record<string, unknown[]>;
    g.history!.push(null, { date: 'ontem', kind: 'push' }, { date: now, kind: 'legs', sets: null });
    g.weights!.push({ date: now });
    const { state, dropped } = cleanState(g, defaultState());
    expect(dropped).toBe(3);
    expect(state.history.map((h) => h.kind)).toEqual(['push', 'legs']);
    expect(state.history[1]!.sets).toEqual([]);
    expect(state.weights).toHaveLength(1);
  });
  it('sem marcas antigas, as migrações ainda correm', () => {
    const { ledger: _l, chains: _c, ...old } = good();
    const s = cleanState(old, defaultState()).state;
    expect([s.ledger, s.chains]).toEqual([undefined, undefined]);
  });
  it('definições com o tipo trocado voltam ao valor de origem', () => {
    const s = cleanState({ settings: { restSec: 'x', minPerRep: 10, maxBank: 180 } }, defaultState()).state.settings;
    expect([s.restSec, s.minPerRep, s.maxBank]).toEqual([90, 10, 180]);
  });
});
