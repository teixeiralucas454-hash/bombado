import { beforeEach, describe, expect, it } from 'vitest';
import { mergeStates, sameData } from '../cloud/merge';
import { buildWorkout, dayKey, dayOf, initialSlots } from '../data/plan';
import { clearDraft, recoverDraft, saveDraft } from '../game/draft';
import { capBank, screenBalance, sessionMinutes } from '../game/extras';
import { finishSession, gymCheckIn } from '../game/finish';
import { defaultState } from '../store';
import type { Profile, SetLog, State, WorkoutKind } from '../types';

const profile: Profile = { name: 'Lucas', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [], dumbbells: false, weightKg: 85 };
const now = new Date(2027, 2, 6, 10);
function fresh(): State {
  const s = defaultState();
  s.profile = { ...profile };
  s.slots = initialSlots(profile);
  s.settings.minPerRep = 10;
  return s;
}
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

describe('cada rep dá minutos em todos os modos', () => {
  const full = (s: State) => {
    const y = new Date(2027, 2, 5, 10);
    s.history.push({ date: y.toISOString(), kind: 'snack', xp: 0, reps: 30, sets: [], perfect: false, complete: false, bestCombo: 0, minutes: 300 });
    capBank(s);
  };
  for (const kind of ['snack', 'quick', 'full', 'push', 'legs'] as WorkoutKind[])
    for (const bank of ['vazio', 'cheio'])
      it(`${kind}, saldo ${bank}`, () => {
        const s = fresh();
        if (bank === 'cheio') full(s);
        const before = screenBalance(s);
        expect(before).toBe(bank === 'cheio' ? 120 : 0);
        const items = buildWorkout(kind, s, now).filter((i) => !i.hold).slice(0, 1);
        const r = finishSession(s, kind, items, [{ ex: items[0]!.ex, done: 5, target: 8, a: 5, g: 5, q: 0.9 }], 0, 5, now);
        capBank(s);
        expect(r.minutes).toBe(50);
        // Vazio soma tudo. Cheio fica nas 2 h, e o resumo diz quanto não coube.
        expect(screenBalance(s)).toBe(Math.min(120, before + 50));
        expect(r.lost).toBe(bank === 'cheio' ? 50 : 0);
      });
  it('com meia hora de folga, entra o que cabe', () => {
    const s = fresh();
    full(s);
    s.screenSpent += 30;
    const r = finishSession(s, 'snack', [{ slot: 'free', ex: 'pushup', sets: 3, target: 8, hold: false, noProgress: true }], [{ ex: 'pushup', done: 5, target: 8, g: 5, q: 0.9 }], 0, 5, now);
    expect([r.minutes, r.lost, r.balance]).toEqual([50, 20, 120]);
  });
  it('nunca há mais do que o máximo, nem com um dia de muitos treinos (as 13 h de 22/12)', () => {
    const s = fresh();
    for (let i = 0; i < 8; i++) {
      finishSession(s, 'snack', [{ slot: 'free', ex: 'pushup', sets: 1, target: 10, hold: false, noProgress: true }], [{ ex: 'pushup', done: 10, target: 10, g: 10, q: 0.9 }], 0, 5, now);
      expect(screenBalance(s)).toBeLessThanOrEqual(120);
    }
    s.settings.gymMin = 45;
    gymCheckIn(s, now);
    capBank(s);
    expect(screenBalance(s)).toBe(120);
    s.settings.maxBank = 240;
    expect(capBank(s)).toBe(0);
    s.screenSpent += 20;
    finishSession(s, 'snack', [{ slot: 'free', ex: 'squat', sets: 1, target: 10, hold: false, noProgress: true }], [{ ex: 'squat', done: 10, target: 10, g: 10, q: 0.9 }], 0, 5, now);
    expect(screenBalance(s)).toBe(200); // depois de gastar volta a somar, até ao máximo novo
  });
  it('qualquer rep vale pelo menos 1 min; nada feito vale 0', () => {
    const s = fresh();
    s.settings.minPerRep = 0.1;
    expect(sessionMinutes(s, [{ ex: 'pushup', done: 1, target: 8, g: 0 }], now)).toBe(1);
    expect(sessionMinutes(s, [{ ex: 'pushup', done: 0, target: 8 }], now)).toBe(0);
  });
});

describe('treino que ficou a meio', () => {
  const items = [{ slot: 'free', ex: 'pushup', sets: 3, target: 8, hold: false }];
  const logs: SetLog[] = [{ ex: 'pushup', done: 4, target: 8, g: 4, a: 0, q: 0.8 }];
  it('recupera as reps uma única vez', () => {
    const s = fresh();
    saveDraft({ kind: 'snack', items, logs, xp: 30, bestCombo: 4 }, now);
    expect(recoverDraft(s)!.minutes).toBe(40);
    expect(recoverDraft(s)).toBeNull();
    expect(s.history).toHaveLength(1);
  });
  it('sair sem guardar não recupera', () => {
    saveDraft({ kind: 'snack', items, logs, xp: 30, bestCombo: 4 }, now);
    clearDraft();
    expect(recoverDraft(fresh())).toBeNull();
  });
});

describe('nuvem e datas', () => {
  it('a ordem das chaves não conta como mudança', () => {
    expect(sameData({ a: 1, b: { c: [1, 2], d: null } }, { b: { d: null, c: [1, 2] }, a: 1 })).toBe(true);
    expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(sameData({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
  });
  it('o sono corrigido no telemóvel ganha à cópia antiga da nuvem', () => {
    const local = fresh(), remote = fresh();
    local.xp = remote.xp = 1;
    local.updatedAt = '2027-03-06T10:00:00Z';
    remote.updatedAt = '2027-03-06T09:00:00Z';
    local.sleep = [{ date: '2027-03-06', h: 8, feel: 2 }];
    remote.sleep = [{ date: '2027-03-06', h: 5, feel: 0 }];
    expect(mergeStates(local, remote).sleep[0]!.h).toBe(8);
  });
  it('um treino à meia-noite e meia é do dia local', () => {
    const d = new Date(2027, 6, 10, 0, 30);
    expect(dayOf(d.toISOString())).toBe(dayKey(d));
  });
});

describe('sonecas', () => {
  it('somam ao sono do dia e tiram o aviso de pouco sono', async () => {
    const { addNap, fmtHours, removeNap, sleepHours } = await import('../game/sleep');
    const { coach } = await import('../data/plan');
    const s = fresh();
    s.sleep.push({ date: dayKey(now), h: 5, feel: 1 });
    expect(coach(s, now).notes.join()).toMatch(/Dormiste pouco/);
    addNap(s, 90, dayKey(now));
    expect(sleepHours(s, dayKey(now))).toBe(6.5);
    expect(fmtHours(6.5)).toBe('6 h 30');
    expect(coach(s, now).notes.join()).not.toMatch(/Dormiste pouco/);
    removeNap(s, 0, dayKey(now));
    expect(sleepHours(s, dayKey(now))).toBe(5);
    expect(addNap(s, 0, dayKey(now))).toBe(false);
  });
  it('abatem na dívida de sono da semana', async () => {
    const { addNap } = await import('../game/sleep');
    const { coach } = await import('../data/plan');
    const s = fresh();
    for (let i = 1; i <= 6; i++) s.sleep.push({ date: dayKey(new Date(2027, 2, 6 - i)), h: 6.5, feel: 1 });
    expect(coach(s, now).notes.join()).toMatch(/Dívida de sono/);
    for (let i = 1; i <= 6; i++) addNap(s, 60, dayKey(new Date(2027, 2, 6 - i, 15)));
    expect(coach(s, now).notes.join()).not.toMatch(/Dívida de sono/);
  });
});
