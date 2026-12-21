import { describe, expect, it } from 'vitest';
import { measureLines } from '../pose/physique';
import { canChangeAt, changeGymMin, changeRate, FIX_MS, screenEarned } from '../game/extras';
import { defaultState } from '../store';

describe('1.1', () => {
  it('mede as linhas em píxeis da foto', () => {
    const m = measureLines({ shoulder: { x1: 0.2, y1: 0.3, x2: 0.8, y2: 0.3 }, waist: { x1: 0.35, y1: 0.7, x2: 0.65, y2: 0.7 }, arm: { x1: 0.1, y1: 0.4, x2: 0.2, y2: 0.4 } }, 600, 800);
    expect(m.vtaper).toBeCloseTo(2, 5);
    expect(m.arm).toBeCloseTo(1 / 3, 5);
    expect(m.thigh).toBeNull();
    expect(m.shoulderTilt).toBe(0);
  });

  it('muda 1 vez por 24 h, mas deixa corrigir nos 15 min seguintes', () => {
    const s = defaultState();
    const t0 = new Date('2026-12-21T10:00:00');
    expect(changeRate(s, 10, t0)).toBe(true);
    expect(changeRate(s, 5, new Date(t0.getTime() + 5 * 60_000))).toBe(true); // correção
    expect(s.settings.minPerRepAt).toBe(t0.toISOString()); // o prazo não recomeça
    expect(canChangeAt(s.settings.minPerRepAt, new Date(t0.getTime() + FIX_MS + 1000))).toBe(false);
    expect(changeRate(s, 3, new Date(t0.getTime() + 2 * 3600_000))).toBe(false);
    expect(changeGymMin(s, 45, t0)).toBe(true);
    expect(s.settings.gymMin).toBe(45);
  });

  it('cada ida ao ginásio vale os minutos da altura', () => {
    const s = defaultState();
    s.checkins = ['2026-12-19', '2026-12-20'];
    s.gymMinutes = { '2026-12-19': 30, '2026-12-20': 45 };
    expect(screenEarned(s)).toBeGreaterThanOrEqual(75);
  });
});
