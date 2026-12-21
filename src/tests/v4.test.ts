import { describe, expect, it } from 'vitest';
import { mergeStates } from '../cloud/merge';
import { bossState, claimBoss, habitStreak, screenBalance, spendScreen, toggleHabit } from '../game/extras';
import { dayStatus, logDay, unlogDay, MANUAL_XP } from '../game/finish';
import { forgetPhoto } from '../game/physiqueLog';
import { nextKind } from '../data/plan';
import { defaultState } from '../store';
import type { SessionLog, State } from '../types';

const profile = { name: 'L', maxPush: 10, maxPull: 3, days: [1, 3, 5], gymDays: [6, 0], dumbbells: false };
const base = (): State => ({ ...defaultState(), profile });
const sess = (date: string, kind: SessionLog['kind'], reps: number, xp = 100): SessionLog => ({
  date, kind, xp, reps, sets: [{ ex: 'pushup', done: reps, target: 10 }], perfect: false, complete: true, bestCombo: 0,
});

describe('registar outro dia', () => {
  it('treino manual entra por ordem, avança a rotação e devolve escudo', () => {
    const s = base();
    s.history.push(sess('2026-12-14T18:00:00.000Z', 'push', 10));
    s.usedShields.push('2026-12-16');
    s.shields = 0;
    const r = logDay(s, new Date(2026, 11, 16), 'pull', new Date(2026, 11, 19));
    expect(r?.xp).toBe(MANUAL_XP);
    expect(r?.refunded).toBe(true);
    expect(s.shields).toBe(1);
    expect(nextKind(s.history)).toBe('legs');
    expect(dayStatus(s, '2026-12-16').manual?.kind).toBe('pull');
    expect(logDay(s, new Date(2026, 11, 16), 'legs')).toBeNull();
    expect(unlogDay(s, '2026-12-16', 'manual')).toBe(true);
    expect(s.history).toHaveLength(1);
  });
  it('ginásio noutro dia', () => {
    const s = base();
    expect(logDay(s, new Date(2026, 11, 17), 'gym')?.xp).toBe(60);
    expect(s.checkins).toContain('2026-12-17');
  });
});

describe('boss, hábitos e banco de ecrã', () => {
  it('boss perde vida com reps e paga só uma vez', () => {
    const s = base();
    const now = new Date(2026, 11, 19, 12);
    const b0 = bossState(s, now);
    s.history.push(sess(new Date(2026, 11, 15, 18).toISOString(), 'push', b0.hp));
    expect(bossState(s, now).dead).toBe(true);
    expect(claimBoss(s, now)?.rarity).not.toBe('comum');
    expect(claimBoss(s, now)).toBeNull();
  });
  it('hábitos dão XP e fazem streak', () => {
    const s = base();
    const now = new Date(2026, 11, 19);
    for (const id of ['protein', 'water', 'sleep']) toggleHabit(s, id, now);
    expect(s.xp).toBe(30);
    expect(habitStreak(s, now)).toBe(1);
    toggleHabit(s, 'water', now);
    expect(s.xp).toBe(20);
  });
  it('banco de ecrã: 1 rep = 1 min', () => {
    const s = base();
    s.history.push(sess('2026-12-15T18:00:00.000Z', 'push', 25));
    expect(screenBalance(s)).toBe(25);
    expect(spendScreen(s, 30)).toBe(false);
    expect(spendScreen(s, 20)).toBe(true);
    expect(screenBalance(s)).toBe(5);
  });
});

describe('sincronização', () => {
  it('junta treinos dos dois telemóveis sem duplicar', () => {
    const a = base();
    const b = base();
    const shared = sess('2026-12-10T18:00:00.000Z', 'push', 10);
    a.history.push(shared, sess('2026-12-12T18:00:00.000Z', 'pull', 5));
    b.history.push(shared, sess('2026-12-14T18:00:00.000Z', 'legs', 20));
    a.xp = 500; b.xp = 700;
    a.bests = { pushup: 12 }; b.bests = { pushup: 10, squat: 20 };
    a.updatedAt = '2026-12-12T19:00:00.000Z'; b.updatedAt = '2026-12-14T19:00:00.000Z';
    const m = mergeStates(a, b);
    expect(m.history.map((h) => h.kind)).toEqual(['push', 'pull', 'legs']);
    expect(m.xp).toBe(700);
    expect(m.bests).toEqual({ pushup: 12, squat: 20 });
  });
  it('telemóvel novo vazio fica com o da nuvem', () => {
    const remote = base();
    remote.xp = 900;
    expect(mergeStates(defaultState(), remote).xp).toBe(900);
  });
});

import { comeback, buildWorkout as bw, isTrainingDay } from '../data/plan';
import { easter, isHoliday } from '../data/holidays';


describe('v0.5: fim de semana, feriados e regresso', () => {
  const prof = { name: 'L', maxPush: 15, maxPull: 4, days: [6, 0], gymDays: [], dumbbells: false };
  it('feriados portugueses', () => {
    expect(easter(2027).getMonth()).toBe(2); // 28 de março
    expect(easter(2027).getDate()).toBe(28);
    expect(isHoliday(new Date(2026, 11, 25))).toBe(true);
    expect(isHoliday(new Date(2027, 2, 26))).toBe(true); // Sexta-feira Santa
    expect(isHoliday(new Date(2027, 4, 27))).toBe(true); // Corpo de Deus
    expect(isHoliday(new Date(2026, 11, 22))).toBe(false);
    expect(isTrainingDay(prof, new Date(2026, 11, 8))).toBe(true); // terça, feriado
    expect(isTrainingDay({ ...prof, holidays: false }, new Date(2026, 11, 8))).toBe(false);
  });
  it('2 dias por semana = corpo inteiro; rápido não mexe no progresso', () => {
    expect(nextKind([], prof)).toBe('full');
    expect(nextKind([], { ...prof, split: 'ppl' })).toBe('push');
    const s = defaultState();
    s.profile = prof;
    const full = bw('full', s);
    expect(full.map((i) => i.slot)).toContain('pull-main');
    expect(bw('quick', s).every((i) => i.noProgress)).toBe(true);
  });
  it('alvos baixam depois de muito tempo parado', () => {
    const s = defaultState();
    s.profile = prof;
    s.slots = { 'push-main': { idx: 2, target: 20 } };
    const now = new Date(2026, 11, 20);
    s.history = [{ date: new Date(2026, 11, 1).toISOString(), kind: 'full', xp: 0, reps: 0, perfect: false, complete: true, bestCombo: 0, sets: [] }];
    expect(comeback(s, now).factor).toBe(0.8);
    expect(bw('full', s, now).find((i) => i.slot === 'push-main')!.target).toBe(16);
    s.history[0]!.date = new Date(2026, 11, 14).toISOString();
    expect(comeback(s, now).factor).toBe(1);
  });
});

describe('fotos apagadas', () => {
  const log = (photoId: string, low?: string) => ({ date: '2026-12-20T10:00:00.000Z', vtaper: 1.4, arm: 0.3, thigh: 0.5, shoulderTilt: 1, hipTilt: 1, photoId, photoIdLower: low, focus: [] });
  it('a nuvem não traz de volta uma foto apagada, em nenhum sentido', () => {
    const cloud = { ...base(), physique: [log('a', 'b')], updatedAt: '2026-12-20T11:00:00.000Z' };
    const phone = { ...base(), physique: [log('a', 'b')], updatedAt: '2026-12-20T12:00:00.000Z' };
    forgetPhoto(phone, 'a');
    for (const m of [mergeStates(phone, cloud), mergeStates(cloud, phone)]) {
      expect(m.physique[0]).toMatchObject({ photoId: '', vtaper: null, thigh: 0.5, photoIdLower: 'b' });
      expect(m.photosDeleted).toEqual(['a']);
    }
    forgetPhoto(phone, 'b');
    expect(mergeStates(cloud, phone).physique).toHaveLength(0);
  });
});
