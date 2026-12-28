import { expect, it } from 'vitest';
import { finishSession } from '../game/finish';
import { monthState, startMonth } from '../game/month';
import { defaultState } from '../store';

const at = (d: number, h = 18) => new Date(2026, 11, d, h);
const item = [{ slot: 'free', ex: 'pushup', sets: 1, target: 1, hold: false, noProgress: true }];
const log = (done: number, more = {}) => [{ ex: 'pushup', done, target: 1, g: done, ...more }];

it('desafio de 30 dias: junta as reps que a câmara vê, diz o ritmo e paga uma vez', () => {
  const s = defaultState();
  finishSession(s, 'snack', item, log(50), 0, 0, at(9)); // antes de começar
  startMonth(s, 'push', 10, at(10, 9));
  expect(monthState(s, at(10))).toMatchObject({ n: 300, done: 0, day: 1, perDay: 10, until: '2027-01-08' });
  const r = finishSession(s, 'snack', item, log(8, { m: 2 }), 0, 0, at(10));
  expect(r.month).toMatchObject({ done: 6, today: 4, won: false });
  finishSession(s, 'snack', [{ ...item[0]!, ex: 'squat' }], [{ ex: 'squat', done: 40, target: 1, g: 40 }], 0, 0, at(10));
  expect(monthState(s, at(11))).toMatchObject({ done: 6, day: 2, todayReps: 0, perDay: 11 });
  const shields = s.shields;
  const w = finishSession(s, 'snack', item, log(300), 0, 0, at(12));
  expect(w.month!.won).toBe(true);
  expect(w.bonuses.some((b) => b.label === 'Desafio de 30 dias')).toBe(true);
  expect(s.shields).toBe(shields + 1);
  expect(finishSession(s, 'snack', item, log(10), 0, 0, at(13)).month).toBeUndefined();
  expect(s.shields).toBe(shields + 1);
});

it('desafio de 30 dias: acaba no último dia', () => {
  const s = defaultState();
  startMonth(s, 'pull', 3, at(1));
  expect(monthState(s, at(30))).toMatchObject({ day: 30, over: false, perDay: 90 });
  expect(monthState(s, at(31))).toMatchObject({ over: true, won: false });
});
