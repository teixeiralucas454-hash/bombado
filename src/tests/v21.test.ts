import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlannedItem } from '../data/plan';
import { openDraft, resumeStep, saveDraft } from '../game/draft';
import { finishSession } from '../game/finish';
import { compareLast, exerciseLog, muscleSets } from '../game/stats';
import { defaultState } from '../store';
import type { SessionLog, SetLog, State } from '../types';

const set = (ex: string, done: number, more: Partial<SetLog> = {}): SetLog => ({ ex, done, target: 10, ...more });
const log = (date: string, sets: SetLog[]): SessionLog => ({ date, kind: 'push', xp: 0, reps: 0, sets, perfect: false, complete: true, bestCombo: 0 });
const item = (ex: string, sets: number): PlannedItem => ({ slot: ex, ex, sets, target: 10, hold: false });

describe('comparar com a última vez', () => {
  const h = [log('2026-12-20T10:00:00Z', [set('pushup', 10), set('pushup', 9), set('pushup', 8)]), log('2026-12-22T10:00:00Z', [set('squat', 20)])];
  it('soma só as séries em comum e ignora as vazias', () => {
    expect(compareLast(h, [set('pushup', 12), set('pushup', 10), set('pushup', 0), set('plank', 40)])).toMatchObject([
      { ex: 'pushup', sets: [12, 10], diff: 3 },
      { ex: 'plank', sets: [40], diff: null },
    ]);
  });
  it('o fim do treino compara com o anterior, não consigo próprio', () => {
    const s = { ...structuredClone(defaultState()), history: structuredClone(h) } as State;
    const r = finishSession(s, 'push', [item('pushup', 1)], [set('pushup', 12)], 0, 0);
    expect(r.lines[0]!.diff).toBe(2);
    expect(exerciseLog(s.history, 'pushup').map((x) => x.best)).toEqual([10, 12]);
  });
  it('a nota só conta as reps que a câmara viu', () => {
    const s = structuredClone(defaultState()) as State;
    expect(finishSession(s, 'snack', [item('pushup', 1)], [set('pushup', 5, { m: 5 })], 0, 0).quality).toBeNull();
    expect(finishSession(s, 'snack', [item('pushup', 1)], [set('pushup', 6, { m: 2, q: 0.9 })], 0, 0).quality).toBeCloseTo(0.9);
  });
});

describe('séries por músculo', () => {
  it('principal inteira, ajudantes metade, só 7 dias e sem mobilidade', () => {
    const now = new Date('2026-12-27T12:00:00Z');
    const v = Object.fromEntries(muscleSets([log('2026-12-26T10:00:00Z', [set('pushup', 10), set('pushup', 0), set('pullup', 5), set('hip-flexor', 30)]), log('2026-12-10T10:00:00Z', [set('pushup', 10)])], now).map((x) => [x.muscle, x.sets]));
    expect(v).toMatchObject({ Peito: 1, Tríceps: 0.5, Ombros: 0.5, Costas: 1, Bíceps: 0.5, Quadríceps: 0 });
  });
});

describe('continuar um treino interrompido', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  const items = [item('pushup', 3), item('squat', 2), item('plank', 2)];
  it('recomeça na série a seguir, mesmo com um exercício saltado', () => {
    expect(resumeStep(items, [])).toBe(0);
    expect(resumeStep(items, [set('pushup', 5), set('pushup', 5)])).toBe(2);
    expect(resumeStep(items, [set('pushup', 5), set('plank', 5)])).toBe(6);
  });
  it('só até 2 horas depois, com séries feitas e por fazer', () => {
    const at = new Date('2026-12-27T10:00:00Z'), d = { kind: 'push' as const, items, logs: [set('pushup', 5)], xp: 10, bestCombo: 3 };
    saveDraft(d, at);
    expect(openDraft(new Date('2026-12-27T11:00:00Z'))?.xp).toBe(10);
    expect(openDraft(new Date('2026-12-27T13:00:00Z'))).toBeNull();
    saveDraft({ ...d, kind: 'snack' }, at);
    expect(openDraft(at)).toBeNull();
    saveDraft({ ...d, logs: [set('plank', 5), set('plank', 5)] }, at);
    expect(openDraft(at)).toBeNull();
  });
});
