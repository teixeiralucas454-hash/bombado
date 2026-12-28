import { expect, it } from 'vitest';
import { before, offered, recap, worth } from '../game/recap';
import { finishSession } from '../game/finish';
import { defaultState } from '../store';

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 18);
const item = (ex: string) => [{ slot: 'free', ex, sets: 1, target: 1, hold: false, noProgress: true }];

it('retrospetiva: conta só o período, e diz onde se subiu', () => {
  const s = defaultState();
  finishSession(s, 'custom', item('pushup'), [{ ex: 'pushup', done: 30, target: 1, g: 30 }], 0, 0, at(2026, 11, 30));
  finishSession(s, 'custom', item('pushup'), [{ ex: 'pushup', done: 10, target: 1, g: 10 }], 0, 0, at(2026, 12, 1));
  finishSession(s, 'custom', item('pushup'), [{ ex: 'pushup', done: 14, target: 1, g: 14 }], 0, 0, at(2026, 12, 2));
  s.checkins.push('2026-12-02', '2026-12-03', '2026-12-04');
  s.weights = [{ date: '2026-12-01', kg: 85 }, { date: '2026-12-20', kg: 85.6 }];
  s.scrollDays = { '2026-12-02': 12, '2026-11-30': 50 };
  const r = recap(s, '2026-12');
  expect(r).toMatchObject({ reps: 24, gym: 3, days: 3, run: 3, top: { ex: 'pushup', n: 24 }, up: { ex: 'pushup', from: 10, to: 14 }, kg: { from: 85, to: 85.6 }, seen: 12, sleep: undefined });
  expect(r.muscles[0]).toEqual({ muscle: 'Peito', sets: 2 });
  expect(recap(s, '2026').reps).toBe(54);
  expect(worth(recap(s, '2026-10'))).toBe(false);
});

it('retrospetiva: o período anterior e quando se oferece', () => {
  expect([before('2026-01'), before('2026-12'), before('2026')]).toEqual(['2025-12', '2026-11', '2025']);
  const s = defaultState();
  s.checkins.push('2026-12-02');
  expect(offered(s, at(2026, 12, 27))).toBeNull();
  expect(offered(s, at(2026, 12, 28))).toBe('2026');
  expect(offered(s, at(2027, 1, 2))).toBe('2026');
  expect(offered(s, at(2027, 2, 2))).toBeNull();
  s.checkins.push('2027-01-09');
  expect(offered(s, at(2027, 2, 2))).toBe('2027-01');
});
