import { describe, expect, it } from 'vitest';
import { bestSetTrend, weeklyReps } from '../game/stats';
import { reminderIcs } from '../game/reminder';
import type { SessionLog } from '../types';

const log = (date: string, reps: number, kind: SessionLog['kind'] = 'push', done = reps): SessionLog => ({
  date, kind, xp: 10, reps, sets: [{ ex: 'pushup', done, target: 10 }], perfect: false, complete: true, bestCombo: 0,
});

describe('stats', () => {
  it('soma reps por semana, a última é a atual', () => {
    const now = new Date(2026, 11, 19, 12); // sábado
    const h = [log(new Date(2026, 11, 15, 10).toISOString(), 20), log(new Date(2026, 11, 18, 10).toISOString(), 15), log(new Date(2026, 11, 10, 10).toISOString(), 7)];
    const w = weeklyReps(h, 4, now);
    expect(w.values).toEqual([0, 0, 7, 35]);
    expect(w.labels[3]).toBe('14/12');
  });
  it('tendência usa a melhor série de cada treino completo', () => {
    expect(bestSetTrend([log('2026-12-01', 10, 'push', 8), log('2026-12-03', 10, 'pull', 5), log('2026-12-05', 12, 'push', 11)], 'push')).toEqual([8, 11]);
  });
});

describe('lembretes', () => {
  it('gera evento semanal no próximo dia de treino', () => {
    const ics = reminderIcs([1, 3, 5], 19, 'https://x.test/', new Date(2026, 11, 19, 12));
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');
    expect(ics).toContain('DTSTART:20261221T190000');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });
});
