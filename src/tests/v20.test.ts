import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanKey, explain, looksLikeKey, photoFood, readBody, readFood, setKey } from '../ai/gemini';
import { mergeStates } from '../cloud/merge';
import { awayNext, awayNow, daysBetween, endAway, freeDay, removeNight, removeSession, removeWeight, setAway, setNight, setWeight } from '../game/records';
import { logDay, unlogDay } from '../game/finish';
import { noScrollBonus, screenBalance } from '../game/extras';
import { defaultState, exportData, state } from '../store';
import type { State } from '../types';

const fresh = (): State => ({ ...structuredClone(defaultState()), profile: { name: 'L', maxPush: 12, maxPull: 2, days: [1], gymDays: [], dumbbells: false, weightKg: 85 } }) as State;
const later = (s: State, at: string) => ({ ...structuredClone(s), updatedAt: at }) as State;

describe('férias com datas', () => {
  it('marca, protege os dias e só começa no dia', () => {
    const s = fresh();
    expect(setAway(s, '2027-08-10', '2027-08-12', 'ferias', '2027-08-01')).toBe(true);
    expect(s.usedShields).toEqual(['2027-08-10', '2027-08-11', '2027-08-12']);
    expect(awayNow(s, '2027-08-09')).toBeNull();
    expect(awayNext(s, '2027-08-09')).not.toBeNull();
    expect(awayNow(s, '2027-08-10')?.until).toBe('2027-08-12');
    expect(awayNow(s, '2027-08-13')).toBeNull();
  });
  it('acabar mais cedo guarda os dias que já passaram', () => {
    const s = fresh();
    setAway(s, '2027-08-10', '2027-08-14', 'ferias', '2027-08-01');
    endAway(s, '2027-08-11');
    expect(s.away).toBeNull();
    expect(s.usedShields).toEqual(['2027-08-10', '2027-08-11']);
  });
  it('os reels ficam livres por defeito, ou bloqueados se ele escolher', () => {
    const s = fresh();
    setAway(s, '2027-08-10', '2027-08-12', 'ferias', '2027-08-01');
    expect(freeDay(s, '2027-08-09')).toBe(false);
    expect(freeDay(s, '2027-08-10')).toBe(true);
    s.scrollDays = { '2027-08-01': 5 };
    expect(noScrollBonus(s, new Date(2027, 7, 11, 9))).toBe(0); // dia livre: não se sabe se houve scroll
    setAway(s, '2027-08-10', '2027-08-12', 'ferias', '2027-08-01', true);
    expect(freeDay(s, '2027-08-10')).toBe(false);
    expect(noScrollBonus(s, new Date(2027, 7, 11, 9))).toBe(15);
    setAway(s, '2027-08-10', '2027-08-12', 'doente', '2027-08-01');
    expect(freeDay(s, '2027-08-10')).toBe(false);
  });
  it('recusa datas trocadas ou já passadas, e atravessa o mês', () => {
    const s = fresh();
    expect(setAway(s, '2027-08-10', '2027-08-09', 'ferias', '2027-08-01')).toBe(false);
    expect(setAway(s, '2027-07-01', '2027-07-03', 'ferias', '2027-08-01')).toBe(false);
    expect(daysBetween('2027-02-27', '2027-03-02')).toHaveLength(4);
    expect(daysBetween('2027-10-30', '2027-11-01')).toHaveLength(3); // mudança da hora
  });
});

describe('apagar registos', () => {
  it('o peso do perfil acompanha a última pesagem', () => {
    const s = fresh();
    setWeight(s, '2027-01-02', 86);
    setWeight(s, '2027-01-01', 84);
    expect(s.profile!.weightKg).toBe(86);
    removeWeight(s, '2027-01-02');
    expect(s.profile!.weightKg).toBe(84);
  });
  it('a nuvem não traz de volta o que se apagou, e um registo novo no mesmo dia fica', () => {
    const s = fresh();
    setWeight(s, '2027-01-01', 84);
    setNight(s, '2027-01-01', 7, 1);
    const cloud = later(s, '2027-01-01T10:00:00Z');
    removeWeight(s, '2027-01-01');
    removeNight(s, '2027-01-01');
    const local = later(s, '2027-01-02T10:00:00Z');
    for (const m of [mergeStates(local, cloud), mergeStates(cloud, local)]) {
      expect(m.weights).toEqual([]);
      expect(m.sleep).toEqual([]);
    }
    setWeight(s, '2027-01-01', 83);
    expect(mergeStates(later(s, '2027-01-03T10:00:00Z'), local).weights).toEqual([{ date: '2027-01-01', kg: 83 }]);
  });
  it('apagar um treino tira o XP, as reps, o recorde e os minutos, sem deixar dívida', () => {
    const s = fresh();
    const base = { kind: 'free' as never, perfect: false, complete: true, bestCombo: 0 };
    s.history = [
      { ...base, date: '2027-01-01T10:00:00.000Z', xp: 100, reps: 10, minutes: 10, sets: [{ ex: 'pushup', done: 10, target: 8 }] },
      { ...base, date: '2027-01-02T10:00:00.000Z', xp: 150, reps: 15, minutes: 15, sets: [{ ex: 'pushup', done: 15, target: 8 }] },
    ];
    s.xp = 250; s.totals = { pushup: 25 }; s.bests = { pushup: 15 };
    const cloud = later(s, '2027-01-02T11:00:00Z');
    expect(removeSession(s, '2027-01-02T10:00:00.000Z', 'free')).toBe(true);
    expect([s.xp, s.totals['pushup'], s.bests['pushup'], s.history.length]).toEqual([100, 10, 10, 1]);
    expect(screenBalance(s)).toBeGreaterThanOrEqual(0);
    const m = mergeStates(later(s, '2027-01-03T10:00:00Z'), cloud);
    expect([m.xp, m.totals['pushup'], m.bests['pushup'], m.history.length]).toEqual([100, 10, 10, 1]);
  });
});

describe('treino registado à mão', () => {
  it('tirar não volta pela nuvem, e registar outra vez fica', () => {
    const s = fresh(), d = new Date(2027, 0, 5);
    logDay(s, d, 'push');
    const cloud = later(s, '2027-01-05T10:00:00Z');
    unlogDay(s, '2027-01-05', 'manual');
    const gone = later(s, '2027-01-06T10:00:00Z');
    expect(mergeStates(gone, cloud).history).toEqual([]);
    logDay(s, d, 'push');
    expect(mergeStates(later(s, '2027-01-07T10:00:00Z'), gone).history).toHaveLength(1);
  });
});

describe('Gemini', () => {
  const mem = new Map<string, string>();
  beforeEach(() => vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }));
  afterEach(() => (vi.unstubAllGlobals(), mem.clear()));
  const answer = (o: unknown) => ({ status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'a pensar', thought: true }, { text: JSON.stringify(o) }] } }] }) });

  it('lê a comida e recusa números impossíveis', () => {
    expect(readFood({ items: [{ name: 'Arroz', grams: 150, protein_g: 4.2, kcal: 195 }, { name: '', kcal: 5 }, { name: 'X', grams: -1, protein_g: 'a', kcal: 99999 }] })).toEqual([
      { name: 'Arroz (150 g)', g: 4, kcal: 195 }, { name: 'X', g: 0, kcal: 4000 },
    ]);
    expect(readFood(null)).toEqual([]);
  });
  it('lê a avaliação do corpo, ou o motivo de não servir', () => {
    expect(readBody({ usable: false, problem: 'Muito escura.' })).toBe('Muito escura.');
    const r = readBody({ usable: true, shoulders: 6, chest: 4, arm: 5, abs: 14, weak: 'pernas', summary: 'Bom — segue.', tips: ['a', 'b', 'c', 'd'] });
    expect(r).toMatchObject({ scores: { shoulders: 6, chest: 4, arm: 5, abs: 10 }, weak: 'chest', summary: 'Bom, segue.' });
    expect((r as { tips: string[] }).tips).toHaveLength(3);
  });
  it('passa ao modelo seguinte quando o limite acaba, e a chave vai só no cabeçalho', async () => {
    setKey('chave-de-teste-1234567890');
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', async (u: string, o: RequestInit) => {
      calls.push([u, o]);
      return calls.length === 1 ? { status: 429, json: async () => ({ error: { message: 'quota' } }) } : answer({ items: [{ name: 'Ovo', grams: 60, protein_g: 8, kcal: 90 }] });
    });
    expect(await photoFood('data:image/jpeg;base64,QUJD')).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(calls[0]![0]).not.toBe(calls[1]![0]);
    for (const [u, o] of calls) {
      expect(u + o.body).not.toContain('chave-de-teste');
      expect((o.headers as Record<string, string>)['x-goog-api-key']).toBe('chave-de-teste-1234567890');
      expect(JSON.parse(o.body as string).contents[0].parts[1].inlineData.data).toBe('QUJD');
    }
    expect(exportData()).not.toContain('chave-de-teste');
    expect(JSON.stringify(state)).not.toContain('chave-de-teste');
  });
  it('chave errada não insiste noutros modelos', async () => {
    setKey('chave-de-teste-1234567890');
    let n = 0;
    vi.stubGlobal('fetch', async () => (n++, { status: 400, json: async () => ({ error: { message: 'API key not valid.' } }) }));
    await expect(photoFood('data:,x')).rejects.toThrow('não aceitou a chave');
    expect(n).toBe(1);
    expect(explain(503).next).toBe(true);
    expect(looksLikeKey(cleanKey(' AQ.abc_def-0123456789xyz\n'))).toBe(true);
    expect(looksLikeKey('olá')).toBe(false);
  });
});
