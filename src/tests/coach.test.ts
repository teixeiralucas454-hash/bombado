import { describe, expect, it } from 'vitest';
import { buildWorkout, coach, dayKey, initialSlots, snackSlot } from '../data/plan';
import { canChangeRate, capBank, changeRate, logScroll, noScrollBonus, screenBalance, sessionMinutes } from '../game/extras';
import { missedYesterday, widgetText } from '../native/daily';
import { defaultState } from '../store';
import type { Profile, SessionLog, State } from '../types';

const profile: Profile = { name: 'Lucas', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [], dumbbells: false, weightKg: 85 };
function fresh(): State {
  const s = defaultState();
  s.profile = { ...profile };
  s.slots = initialSlots(profile);
  return s;
}
const day = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h);
const done = (date: Date, sets: SessionLog['sets'] = [], kind: SessionLog['kind'] = 'full'): SessionLog => ({
  date: date.toISOString(), kind, xp: 0, reps: 0, sets, perfect: false, complete: true, bestCombo: 0,
});

describe('treinador automático', () => {
  it('6.ª semana de treino é de descarga (menos uma série)', () => {
    const s = fresh();
    // 5 semanas com treino ao sábado: a semana de 2027-02-08 é a 6.ª
    for (let w = 0; w < 5; w++) s.history.push(done(day(2027, 1, 2 + w * 7)));
    const now = day(2027, 2, 13);
    expect(coach(s, now).deload).toBe(true);
    const normal = buildWorkout('full', fresh(), now)[0]!;
    expect(buildWorkout('full', s, now)[0]!.sets).toBe(normal.sets - 1);
  });
  it('pouco sono baixa os alvos', () => {
    const s = fresh();
    s.slots['push-main']!.target = 15;
    const now = day(2027, 3, 6);
    const base = buildWorkout('full', s, now).find((i) => i.slot === 'push-main')!.target;
    s.sleep.push({ date: dayKey(now), h: 5, feel: 1 });
    expect(buildWorkout('full', s, now).find((i) => i.slot === 'push-main')!.target).toBeLessThan(base);
  });
  it('dores nos pulsos tiram as flexões e juntam mobilidade', () => {
    const s = fresh();
    const now = day(2027, 3, 6);
    s.pain.push({ date: dayKey(now), areas: ['pulsos'] });
    const slots = buildWorkout('full', s, now).map((i) => i.slot);
    expect(slots).not.toContain('push-main');
    expect(slots).toContain('mob-hip');
  });
  it('estagnação de 3 semanas dá +1 série', () => {
    const s = fresh();
    const now = day(2027, 3, 27);
    const set = (n: number) => [{ ex: 'pushup', done: n, target: 8 }];
    for (const d of [day(2027, 2, 13), day(2027, 2, 20), day(2027, 3, 13), day(2027, 3, 20)]) s.history.push(done(d, set(10)));
    expect(coach(s, now).extra.has('push-main')).toBe(true);
  });
  it('mini-série vai para pernas depois do ginásio', () => {
    const s = fresh();
    const now = day(2027, 3, 6);
    expect(snackSlot(s, now)).toBe('push-main');
    s.checkins.push(dayKey(now));
    expect(snackSlot(s, now)).toBe('legs-main');
  });
});

describe('minutos de reels', () => {
  it('fracas valem metade; à mão vale um terço', () => {
    const s = fresh();
    s.settings.minPerRep = 2;
    expect(sessionMinutes(s, [{ ex: 'pushup', done: 10, target: 10, g: 4 }], day(2027, 3, 6))).toBe(14);
    expect(sessionMinutes(s, [{ ex: 'pushup', done: 9, target: 10, manual: true }], day(2027, 3, 6))).toBe(6);
  });
  it('2 reps boas dão só um bocadinho (anti-batota)', () => {
    const s = fresh();
    s.settings.minPerRep = 1;
    expect(sessionMinutes(s, [{ ex: 'pushup', done: 2, target: 8, g: 2 }], day(2027, 3, 6))).toBe(2);
  });
  it('minutos por rep só mudam 1 vez em 24 h', () => {
    const s = fresh();
    const t = day(2027, 3, 6, 12);
    expect(changeRate(s, 3, t)).toBe(true);
    expect(canChangeRate(s, day(2027, 3, 7, 11))).toBe(false);
    expect(changeRate(s, 1, day(2027, 3, 7, 13))).toBe(true);
  });
  it('o saldo tem teto (2 h por defeito)', () => {
    const s = fresh();
    s.history.push({ ...done(day(2027, 3, 6)), minutes: 300 });
    capBank(s);
    expect(screenBalance(s)).toBe(120);
    s.screenSpent += 0.5; // 30 s vistos
    expect(screenBalance(s)).toBe(119);
  });
});

describe('bloqueio e widget', () => {
  it('falhar o treino marcado ontem liga o compromisso', () => {
    const s = fresh();
    const sunday = day(2027, 3, 7); // ontem foi sábado, dia de treino
    expect(missedYesterday(s, sunday)).toBe(true);
    s.history.push(done(day(2027, 3, 6)));
    expect(missedYesterday(s, sunday)).toBe(false);
    expect(missedYesterday(fresh(), day(2027, 3, 9))).toBe(false); // terça: ontem (segunda) não era dia de treino
  });
  it('widget mostra o treino e os minutos', () => {
    const s = fresh();
    const w = widgetText(s, day(2027, 3, 6));
    expect(w.title).toMatch(/Hoje/);
    expect(w.line).toMatch(/exercícios/);
    expect(w.minutes).toBe(0);
  });
});

describe('ginásio: poupa o que treinaste', () => {
  it('costas e ombros no ginásio: tira as barras e os pike em casa, mini-série de flexões continua', () => {
    const s = fresh();
    const now = day(2027, 1, 9);
    s.checkins.push(dayKey(day(2027, 1, 8)));
    s.gymParts = { [dayKey(day(2027, 1, 8))]: ['costas', 'ombros'] };
    const slots = buildWorkout('full', s, now).map((i) => i.slot);
    expect(slots).not.toContain('pull-main');
    expect(slots).not.toContain('push-vert');
    expect(slots).toContain('push-main');
    expect(coach(s, now).notes.join(' ')).toContain('costas, ombros');
  });
  it('peito no ginásio: mini-série vai para as pernas; pernas: vai para flexões', () => {
    const s = fresh();
    const now = day(2027, 1, 9);
    const k = dayKey(now);
    s.checkins.push(k);
    s.gymParts = { [k]: ['peito'] };
    expect(snackSlot(s, now)).toBe('legs-main');
    s.gymParts = { [k]: ['pernas'] };
    expect(snackSlot(s, now)).toBe('push-main');
  });
});

describe('treinador: mais regras', () => {
  it('dívida de sono e sobretreino baixam a intensidade', () => {
    const s = fresh();
    const now = day(2027, 1, 16);
    for (let d = 9; d <= 15; d++) s.sleep.push({ date: dayKey(day(2027, 1, d)), h: 6, feel: 1 });
    expect(coach(s, now).factor).toBeLessThan(1);
    expect(coach(s, now).notes.join(' ')).toMatch(/Dívida de sono/);
    const t = fresh();
    for (let d = 10; d <= 15; d++) t.history.push(done(day(2027, 1, d)));
    expect(coach(t, now).notes.join(' ')).toMatch(/sem descanso/);
  });
  it('1.º treino do mês é teste de força', () => {
    const s = fresh();
    s.history.push(done(day(2027, 1, 30)));
    const w = buildWorkout('full', s, day(2027, 2, 6));
    expect(w.find((i) => i.slot === 'push-main')?.test).toBe(true);
    s.history.push({ ...done(day(2027, 2, 6)), sets: [{ ex: 'pushup', done: 20, target: 8, t: true }] });
    const next = buildWorkout('full', s, day(2027, 2, 7));
    expect(next.find((i) => i.slot === 'push-main')?.test).toBeUndefined();
    expect(next.find((i) => i.slot === 'pull-main')?.test).toBe(true); // as barras ainda não foram testadas
  });
});

describe('dia sem scroll', () => {
  it('dá 15 min uma vez quando ontem não houve reels', () => {
    const s = fresh();
    logScroll(s, 5, day(2027, 1, 5));
    const before = s.screenBonus ?? 0;
    expect(noScrollBonus(s, day(2027, 1, 7))).toBe(15);
    expect(s.screenBonus).toBe(before + 15);
    expect(noScrollBonus(s, day(2027, 1, 7, 18))).toBe(0);
    logScroll(s, 3, day(2027, 1, 7));
    expect(noScrollBonus(s, day(2027, 1, 8))).toBe(0);
  });
});
