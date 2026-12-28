// Versão 2.10: o plano desvia-se do que está a descansar, e o teste do mês conta sempre.
import { describe, expect, it } from 'vitest';
import { buildWorkout, coach, dayKey, initialSlots, progress, todayKind } from '../data/plan';
import { defaultState } from '../store';
import type { Profile, SessionLog, SetLog, State } from '../types';

const profile: Profile = { name: 'Lucas', maxPush: 12, maxPull: 2, days: [1, 2, 3, 4, 5], gymDays: [6, 0], dumbbells: false, weightKg: 85 };
const day = (d: number, h = 18) => new Date(2027, 0, d, h);
const done = (d: Date, kind: SessionLog['kind'] = 'push', sets: SetLog[] = []): SessionLog => ({ date: d.toISOString(), kind, xp: 1, reps: 1, sets, perfect: false, complete: true, bestCombo: 0 });
function fresh(): State {
  const s = defaultState();
  s.profile = { ...profile };
  s.slots = initialSlots(profile);
  return s;
}

describe('treino do dia', () => {
  it('peito ontem no ginásio: propõe Puxar, e Empurrar volta a seguir a Pernas', () => {
    const s = fresh();
    s.checkins.push(dayKey(day(3)));
    s.gymParts = { [dayKey(day(3))]: ['peito', 'ombros', 'tríceps'] };
    expect(todayKind(s, day(4))).toBe('pull');
    s.history.push(done(day(4), 'pull'), done(day(5), 'legs'));
    expect(todayKind(s, day(6))).toBe('push');
  });
  it('só tríceps não muda o dia de Empurrar; joelhos a doer adiam Pernas', () => {
    const s = fresh();
    s.checkins.push(dayKey(day(3)));
    s.gymParts = { [dayKey(day(3))]: ['tríceps'] };
    expect(todayKind(s, day(4))).toBe('push');
    s.history.push(done(day(4), 'push'), done(day(5), 'pull'));
    s.pain = [{ date: dayKey(day(6)), areas: ['joelhos'] }];
    expect(todayKind(s, day(6))).toBe('push');
  });
  it('nunca há um treino vazio, nem mini-série sem exercício', () => {
    const s = fresh(), k = dayKey(day(4));
    s.checkins.push(k);
    s.gymParts = { [k]: ['peito', 'ombros', 'costas', 'bíceps', 'tríceps', 'antebraços', 'abdómen', 'pernas'] };
    s.pain = [{ date: k, areas: ['pulsos', 'joelhos'] }];
    for (const kind of ['push', 'pull', 'legs', 'full', 'quick', 'snack'] as const) expect(buildWorkout(kind, s, day(4)).length, kind).toBeGreaterThan(0);
    const w = fresh();
    w.pain = [{ date: k, areas: ['pulsos'] }];
    expect(buildWorkout('snack', w, day(4))[0]!.slot).toBe('legs-main');
  });
});

describe('treinador', () => {
  it('cinco dias por semana, com descanso, não são treino a mais', () => {
    const s = fresh();
    for (const d of [4, 5, 6, 7, 8, 11, 12, 13, 14]) s.history.push(done(day(d)));
    expect(coach(s, day(15)).factor).toBe(1);
  });
  it('só fala do que o treino de hoje tem', () => {
    const s = fresh();
    s.history.push(done(new Date(2026, 11, 30), 'pull'));
    expect(coach(s, day(4), 'legs').notes.join()).not.toMatch(/Teste/);
    expect(coach(s, day(4), 'push').notes.join()).toMatch(/1\.ª série de flexões faz/);
    expect(coach(s, day(4), 'pull').notes.join()).toMatch(/1\.ª série de barra faz/);
  });
});

describe('teste do mês', () => {
  it('sobe o alvo mesmo que as séries seguintes saiam fracas, e nunca o desce', () => {
    const s = fresh();
    s.slots['push-main'] = { idx: 2, target: 8 };
    const it0 = { slot: 'push-main', ex: 'pushup', sets: 4, target: 8, hold: false, test: true };
    const logs = (max: number): SetLog[] => [{ ex: 'pushup', done: max, target: 8, t: true }, ...[4, 3, 2].map((n) => ({ ex: 'pushup', done: n, target: 8 }))];
    progress(s.slots, [it0], logs(18));
    expect(s.slots['push-main']).toEqual({ idx: 2, target: 12 });
    progress(s.slots, [it0], logs(9));
    expect(s.slots['push-main']!.target).toBe(12);
  });
});
