// 1.6: despertadores, frase tolerante, ponto fraco, peso e proteína, esforço e escada das flexões.
import { describe, expect, it } from 'vitest';
import { FOODS, searchFoods } from '../data/foods';
import { progress } from '../data/plan';
import { daysText, parseAlarms } from '../game/alarms';
import { strengthTests, targets, weakPoint, weeklyWeight } from '../game/body';
import { fixChains } from '../game/extras';
import { check } from '../game/phrase';
import { defaultState } from '../store';
import type { SetLog } from '../types';

const now = new Date('2026-12-25T12:00:00');
const base = () => ({ ...defaultState(), profile: { name: 'L', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [], dumbbells: false, weightKg: 85, heightCm: 186, age: 25 } }) as ReturnType<typeof defaultState>;
const day = (n: number) => new Date(now.getTime() - n * 864e5).toISOString().slice(0, 10);

describe('despertador', () => {
  it('lista estragada não rebenta e os dias leem-se bem', () => {
    expect(parseAlarms('{x')).toEqual([]);
    expect(daysText('1,2,3,4,5')).toBe('Dias úteis');
    expect(daysText('0,1')).toBe('seg, dom');
    expect(daysText('')).toBe('Só uma vez');
  });
  it('a frase aceita o que o teclado muda, mas não letras erradas nem frase a meio', () => {
    const p = 'Não vou voltar à cama, já é hora.';
    expect(check(p, 'nao vou  voltar a cama ja e hora').done).toBe(true);
    expect(check(p, 'nao vou').done).toBe(false);
    expect(check(p, 'nao vox')).toMatchObject({ done: false, wrong: true });
  });
});

describe('corpo', () => {
  it('ponto fraco: sem dados ombros e costas; com fita, o mais atrasado', () => {
    const s = base();
    expect(weakPoint(s).from).toBeNull();
    s.measures = [{ date: day(1), shoulders: 135, chest: 110, arm: 30, waist: 84 }];
    expect(weakPoint(s)).toMatchObject({ label: 'braços', from: 'fita' });
  });
  it('proteína sobe com o peso a cair e volta ao normal com bom ritmo', () => {
    const s = base();
    const w = (r: number) => [28, 21, 14, 7, 0].map((d) => ({ date: day(d), kg: 85 - (d / 7) * r }));
    s.weights = w(-0.4);
    const down = targets(s, now);
    s.weights = w(0.25);
    const up = targets(s, now);
    expect(down.protein).toBeGreaterThan(up.protein);
    expect(up.rate).toBeCloseTo(0.25, 1);
    expect(weeklyWeight(s, now).pop()).toBeCloseTo(85, 0);
  });
});

describe('esforço e progressão', () => {
  const run = (target: number, idx: number, e: 0 | 1 | 2) => {
    const s = base();
    s.slots['push-main'] = { idx, target } as (typeof s.slots)[string];
    const ex = ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup'][idx]!;
    const item = { slot: 'push-main', ex, sets: 2, target } as never;
    progress(s.slots, [item], [1, 2].map((): SetLog => ({ ex, done: target, target, e })));
    return s.slots['push-main']!;
  };
  it('fácil sobe 2, bom 1, quase falhei fica', () => {
    expect([0, 1, 2].map((e) => run(8, 2, e as 0 | 1 | 2).target)).toEqual([10, 9, 8]);
  });
  it('quem estava nas declinadas continua nelas', () => {
    const s = base();
    s.chains = undefined;
    s.slots['push-main'] = { idx: 4, target: 8 } as (typeof s.slots)[string];
    fixChains(s);
    fixChains(s);
    expect(s.slots['push-main']!.idx).toBe(5);
  });
  it('teste do mês fica com o melhor da série de teste', () => {
    const s = base();
    s.history = [{ date: now.toISOString(), kind: 'push', sets: [{ ex: 'pushup', done: 14, target: 8, t: true }, { ex: 'pushup', done: 8, target: 8 }] }] as never;
    expect(strengthTests(s)[0]!.list).toEqual([{ month: '2026-12', ex: 'pushup', reps: 14 }]);
  });
});

it('alimentos: ids únicos, valores plausíveis e procura sem acentos', () => {
  expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length);
  for (const f of FOODS) expect(f.g * 4, f.name).toBeLessThanOrEqual(f.kcal * 1.05 + 5);
  expect(searchFoods('bacalhau bras').map((f) => f.id)).toEqual(['bacbras']);
});
