// 1.4: o saldo de minutos nunca fica preso a zero.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeStates } from '../cloud/merge';
import { buildWorkout, dayKey } from '../data/plan';
import { capBank, fixLedger, screenBalance } from '../game/extras';
import { finishSession, gymCheckIn, unlogDay } from '../game/finish';
import { defaultState } from '../store';
import type { State, WorkoutKind } from '../types';

const lucas = (): State => ({
  ...defaultState(),
  settings: { ...defaultState().settings, maxBank: 1e6 }, // sem teto: aqui só interessa se os minutos entram
  profile: { name: 'L', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [], dumbbells: false, weightKg: 85, heightCm: 186, age: 25 } as State['profile'],
});
const train = (s: State, kind: WorkoutKind) => {
  const items = buildWorkout(kind, s);
  const logs = items.flatMap((it) => Array.from({ length: it.sets }, () => ({ ex: it.ex, done: it.target, target: it.target, ...(it.hold ? {} : { g: it.target, q: 0.9 }) })));
  return finishSession(s, kind, items, logs, 100, 5);
};

describe('crédito de minutos', () => {
  for (const kind of ['push', 'pull', 'legs', 'full', 'quick', 'snack'] as WorkoutKind[])
    it(`treino ${kind}: o saldo sobe o que o treino deu`, () => {
      const s = lucas();
      const r = train(s, kind);
      expect(r.minutes).toBeGreaterThan(0);
      expect(screenBalance(s)).toBe(r.minutes);
    });

  it('dívida escondida da 1.3: ao abrir a 1.4 o saldo volta e o treino seguinte conta', () => {
    const s = lucas();
    train(s, 'full');
    s.screenSpent = 50_000; // descontado vezes sem conta
    delete s.ledger;
    expect(screenBalance(s)).toBe(0);
    expect(fixLedger(s)).toBe(true);
    expect(fixLedger(s)).toBe(false);
    const before = screenBalance(s);
    expect(before).toBeGreaterThan(0);
    const r = train(s, 'push');
    expect(screenBalance(s)).toBe(before + r.minutes);
  });

  it('mesmo com gasto a mais, gravar acaba com a dívida', () => {
    const s = lucas();
    s.screenSpent = 900;
    capBank(s);
    expect(screenBalance(s)).toBe(0);
    const r = train(s, 'snack');
    expect(screenBalance(s)).toBe(r.minutes);
  });

  it('a cópia antiga na nuvem não traz a dívida de volta', () => {
    const phone = lucas();
    train(phone, 'full');
    const cloud = structuredClone(phone);
    cloud.screenSpent = 50_000;
    delete cloud.ledger;
    cloud.updatedAt = '2030-01-01';
    for (const m of [mergeStates(phone, cloud), mergeStates(cloud, phone)]) {
      expect(screenBalance(m)).toBe(screenBalance(phone));
      expect(m.ledger).toBe(1);
    }
  });

  it('tirar e voltar a pôr o ginásio não dá minutos já gastos', () => {
    const s = lucas();
    s.settings.gymMin = 45;
    gymCheckIn(s);
    s.screenSpent = 40;
    unlogDay(s, dayKey(new Date()), 'gym');
    capBank(s);
    gymCheckIn(s);
    expect(screenBalance(s)).toBe(5);
  });
});

it('Android: nenhum plugin lê números com getLong (o Capacitor devolve o valor por defeito)', () => {
  const dir = 'android/app/src/main/java/pt/bombado/app/';
  for (const f of readdirSync(dir)) expect(readFileSync(dir + f, 'utf8')).not.toMatch(/call\.getLong\(/);
});
