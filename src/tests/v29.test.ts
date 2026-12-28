// Versão 2.9: os avisos de treino e o widget seguem os dias verdadeiros.
import { describe, expect, it } from 'vitest';
import { dayKey, initialSlots } from '../data/plan';
import { photoReminder, trainReminders } from '../game/reminder';
import { widgetText } from '../native/daily';
import { defaultState } from '../store';
import type { Profile, SessionLog, State } from '../types';

const profile: Profile = { name: 'Lucas', maxPush: 12, maxPull: 2, days: [1, 3, 5], gymDays: [], dumbbells: false, weightKg: 85, holidays: false };
const day = (d: number, h = 12) => new Date(2027, 0, d, h); // 4 de janeiro de 2027 é segunda
const done = (d: Date): SessionLog => ({ date: d.toISOString(), kind: 'push', xp: 1, reps: 1, sets: [], perfect: false, complete: true, bestCombo: 0 });
function fresh(): State {
  const s = defaultState();
  s.profile = { ...profile };
  s.slots = initialSlots(profile);
  s.settings.remind = true;
  return s;
}
const keys = (s: State, now: Date) => trainReminders(s, now).map((r) => dayKey(r.at));

describe('lembrete de treino', () => {
  it('só nos dias do plano, à hora escolhida, durante três semanas', () => {
    const r = trainReminders(fresh(), day(4));
    expect(r).toHaveLength(9);
    expect(r.every((x) => [1, 3, 5].includes(x.at.getDay()) && x.at.getHours() === 19)).toBe(true);
  });
  it('não toca se já treinou, se foi ao ginásio ou se a hora passou', () => {
    const s = fresh();
    expect(keys(s, day(4))[0]).toBe('2027-01-04');
    expect(keys(s, day(4, 20))[0]).toBe('2027-01-06');
    s.history.push(done(day(4, 9)));
    s.checkins.push('2027-01-06');
    expect(keys(s, day(4))[0]).toBe('2027-01-08');
  });
  it('cala-se nas férias, mesmo marcadas com antecedência, e volta depois', () => {
    const s = fresh();
    s.away = { why: 'ferias', from: '2027-01-06', until: '2027-01-15' };
    expect(keys(s, day(4)).slice(0, 2)).toEqual(['2027-01-04', '2027-01-18']);
  });
  it('desligado, não há nenhum', () => {
    const s = fresh();
    s.settings.remind = false;
    expect(trainReminders(s, day(4))).toEqual([]);
  });
});

describe('foto do mês', () => {
  const s = fresh();
  s.physique = [{ date: day(1).toISOString(), photoId: 'a' } as State['physique'][number]];
  it('abrir a app no sábado de manhã não a adia uma semana', () => {
    expect(photoReminder(s, day(30, 9))).toEqual(day(30, 11));
    expect(photoReminder(s, day(30, 12))).toEqual(new Date(2027, 1, 6, 11));
  });
  it('depois de tirar a foto deixa de haver aviso', () => expect(photoReminder(s, day(10))).toBeNull());
});

describe('widget', () => {
  it('leva os próximos dias: feito hoje, descanso amanhã, treino depois', () => {
    const s = fresh();
    s.history.push(done(day(4, 9)));
    const d = JSON.parse(widgetText(s, day(4)).days) as { day: string; title: string }[];
    expect(d.map((x) => x.day).slice(0, 2)).toEqual(['2027-01-04', '2027-01-05']);
    expect(d.slice(0, 3).map((x) => x.title)).toEqual(['Treino de hoje feito', 'Hoje é descanso', 'Hoje: Puxar']);
  });
  it('nas férias não manda treinar', () => {
    const s = fresh();
    s.away = { why: 'ferias', from: '2027-01-04', until: '2027-01-08' };
    expect(widgetText(s, day(4)).title).toBe('Férias');
  });
});
