// Despertador (só na app Android). O horário vive no Android, para tocar com a app fechada.
import { isAndroidApp } from './blocker';
import { within } from '../ui/within';
import { plainPlugin } from './plugin';

export interface AlarmStatus {
  /** Lista em JSON (ver game/alarms.ts). */
  alarms: string;
  /** Há pelo menos um ligado. */
  on: boolean;
  /** Flexões do que está a tocar. */
  reps: number;
  sound: 'sirene' | 'sino' | 'digital';
  /** O som sobe aos poucos. */
  ramp: boolean;
  /** 5 min depois pergunta se continua acordado. */
  check: boolean;
  /** Quantas vezes se pode adiar, e quantas ainda restam neste toque. */
  snoozes: number;
  snoozeLeft: number;
  /** Próximo toque (ms) ou 0. */
  next: number;
  ringing: boolean;
  /** É um teste: há um botão para parar. */
  test: boolean;
  notifications: boolean;
  exact: boolean;
  fullScreen: boolean;
}

interface AlarmPlugin {
  status(): Promise<AlarmStatus>;
  configure(c: Partial<Pick<AlarmStatus, 'alarms' | 'sound' | 'ramp' | 'check' | 'snoozes'>>): Promise<AlarmStatus>;
  /** Baixa o som durante uns ms; se ninguém renovar, volta a tocar alto. */
  quiet(o: { ms: number }): Promise<void>;
  stop(): Promise<void>;
  /** Adia 5 min. */
  snooze(): Promise<{ ok: boolean }>;
  test(o: { ms: number }): Promise<void>;
  openSettings(o: { what: 'notifications' | 'fullScreen' | 'exact' }): Promise<void>;
  addListener(ev: 'alarm', cb: () => void): Promise<unknown>;
}

const mock = (globalThis as unknown as { __bombadoAlarmMock?: AlarmPlugin }).__bombadoAlarmMock; // só nos testes do browser
let plugin: Promise<AlarmPlugin> | null = null;
export const alarm = () =>
  (plugin ??= mock ? Promise.resolve(mock) : plainPlugin<AlarmPlugin>('Alarm', ['status', 'configure', 'quiet', 'stop', 'snooze', 'test', 'openSettings', 'addListener']));

/** Caminho direto ao Android, fora da fila dos plugins (ver AlarmPlugin.Direct). */
const direct = () => (globalThis as unknown as { BombadoAlarm?: { stop(): void; quiet(ms: number): void; ringing(): boolean } }).BombadoAlarm;
export function quiet(ms: number) {
  try {
    direct()?.quiet(ms);
  } catch {
    /* fica o plugin */
  }
  void alarm().then((a) => a.quiet({ ms })).catch(() => {});
}

/**
 * Cala o alarme pelos dois caminhos e confirma com o Android que calou. Devolve false se continua a tocar:
 * quem chama não pode sair do ecrã nesse caso.
 */
export async function stopRinging(tries = 4): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    try {
      direct()?.stop();
    } catch {
      /* fica o plugin */
    }
    const a = await alarm();
    await within(a.stop(), 1500).catch(() => {});
    const d = direct();
    const still = d ? d.ringing() : (await within(a.status(), 1500).catch(() => undefined))?.ringing ?? true;
    if (!still) {
      ringing = false;
      return true;
    }
  }
  return false;
}

let ringing = false;
/** Enquanto toca, qualquer ecrã vai dar ao do alarme. */
export const isRinging = () => ringing;
export const setRinging = (v: boolean) => void (ringing = v);

export function initAlarm() {
  if (!isAndroidApp()) return;
  void alarm().then((a) => {
    const check = () =>
      a.status().then((s) => {
        ringing = s.ringing;
        if (s.ringing && location.hash !== '#/alarm') location.hash = '#/alarm';
      });
    void a.addListener('alarm', () => void check().catch(() => {}));
    void check().catch(() => {});
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void check().catch(() => {}));
    // Com a app já aberta à hora do alarme não há mudança de ecrã que avise.
    setInterval(() => document.visibilityState === 'visible' && !ringing && void check().catch(() => {}), 5000);
  });
}
