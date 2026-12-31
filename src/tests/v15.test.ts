// 1.5: redes de casa, acessos em falta e cópia antes de cada atualização.
import { describe, expect, it, vi } from 'vitest';
import { addHome, homeList, removeHome } from '../game/homes';
import type { AlarmStatus } from '../native/alarm';
import type { BlockerStatus } from '../native/blocker';
import { problemsOf } from '../native/health';

describe('Wi-Fi de casa', () => {
  it('guarda até 3 e pára aí', () => {
    let l: string | null = null;
    for (const n of ['Sala', 'Quarto', 'Cozinha 5G']) l = addHome(l, n);
    expect(homeList(l)).toEqual(['Sala', 'Quarto', 'Cozinha 5G']);
    expect(addHome(l, 'Vizinho')).toBeNull();
    expect(addHome('Sala', 'Sala')).toBeNull();
    expect(homeList(addHome(removeHome(l, 1), 'Nova'))).toEqual(['Sala', 'Cozinha 5G', 'Nova']);
  });
  it('a rede única da 1.4 continua, e "qualquer Wi-Fi" dá lugar à primeira com nome', () => {
    expect(homeList('Casa')).toEqual(['Casa']);
    expect(addHome('*', 'Casa')).toBe('Casa');
    expect(removeHome('Casa', 0)).toBe('');
  });
});

describe('acessos em falta', () => {
  const b = { enabled: true, service: true, running: true, battery: true, restricted: false, where: 'home', homeSsid: 'Casa', location: true, locationOn: true } as BlockerStatus;
  const a = { on: true, notifications: true, exact: true, fullScreen: true } as AlarmStatus;
  const ids = (x: Partial<BlockerStatus>, y: Partial<AlarmStatus> = {}) => problemsOf({ ...b, ...x }, { ...a, ...y }).map((p) => p.id);
  it('tudo dado não mostra nada', () => expect(ids({})).toEqual([]));
  it('depois de um APK novo sem acesso, avisa', () => expect(ids({ service: false })).toEqual(['acc']));
  it('serviço parado, app restrita e localização desligada', () => expect(ids({ running: false, restricted: true, battery: false, locationOn: false })).toEqual(['acc', 'wifi', 'info']));
  it('nas férias com os reels livres não pede nada para o bloqueio', () => {
    expect(ids({ freeTrip: true, service: false, locationOn: false, battery: false }, { on: false })).toEqual([]);
    expect(ids({ freeTrip: true, locationOn: false, battery: false })).toEqual(['battery']); // o despertador continua a precisar
  });
  it('com o bloqueio desligado de propósito só conta o despertador', () => {
    expect(ids({ enabled: false, service: false, battery: false }, { fullScreen: false })).toEqual(['battery', 'fullScreen']);
    expect(ids({ enabled: false, battery: false }, { on: false, exact: false })).toEqual([]);
  });
});

describe('cópia antes de cada atualização', () => {
  const boot = async (init: Record<string, string>) => {
    const m = new Map(Object.entries(init));
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
    vi.resetModules();
    return { m, store: await import('../store') };
  };
  const old = JSON.stringify({ v: 1, xp: 77, history: [], checkins: [], screenSpent: 0, ledger: 1, settings: {} });
  it('guarda os dados tal como estavam, uma vez por versão', async () => {
    const { m, store } = await boot({ 'bombado.v1': old, 'bombado.ver': '1.4.0', 'bombado.mig11': '1' });
    expect(store.snapshot()).toMatchObject({ v: '1.4.0', data: old });
    store.state.xp = 99;
    store.save();
    const again = await boot(Object.fromEntries(m));
    expect(again.store.state.xp).toBe(99);
    expect(again.store.snapshot()!.data).toBe(old);
  });
  it('dados estragados: volta à cópia e não deita nada fora', async () => {
    const { m, store } = await boot({ 'bombado.v1': '{estragado', 'bombado.ver': '1.5.0', 'bombado.snap': JSON.stringify({ v: '1.4.0', at: '2026-12-23', data: old }) });
    expect(store.state.xp).toBe(77);
    expect(m.get('bombado.bad')).toBe('{estragado');
  });
});
