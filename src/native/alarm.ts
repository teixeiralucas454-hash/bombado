// Despertador (só na app Android). O horário vive no Android, para tocar com a app fechada.
import { dayKey } from '../data/plan';
import { addNap } from '../game/sleep';
import { save, state } from '../store';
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
  /** É a soneca que toca; e quando começou e acaba a última, até a app a registar. */
  nap?: boolean;
  /** Porque toca: alarme, teste, soneca, adiado ou adormeceu; e a hora e os dias do alarme da lista. */
  why?: string;
  whyMin?: number;
  whyDays?: string;
  /** Último dia das férias, e se os alarmes da semana tocam na mesma. */
  awayTo?: string;
  awayRing?: boolean;
  napFrom?: number;
  napAt?: number;
  notifications: boolean;
  exact: boolean;
  fullScreen: boolean;
}

interface AlarmPlugin {
  status(): Promise<AlarmStatus>;
  configure(c: Partial<Pick<AlarmStatus, 'alarms' | 'sound' | 'ramp' | 'check' | 'snoozes' | 'awayRing'>>): Promise<AlarmStatus>;
  /** Baixa o som durante uns ms; se ninguém renovar, volta a tocar alto. */
  quiet(o: { ms: number }): Promise<void>;
  stop(): Promise<void>;
  /** Adia 5 min. */
  snooze(): Promise<{ ok: boolean }>;
  test(o: { ms: number }): Promise<void>;
  nap(o: { minutes: number }): Promise<AlarmStatus>;
  openSettings(o: { what: 'notifications' | 'fullScreen' | 'exact' }): Promise<void>;
  addListener(ev: 'alarm', cb: () => void): Promise<unknown>;
}

const mock = (globalThis as unknown as { __bombadoAlarmMock?: AlarmPlugin }).__bombadoAlarmMock; // só nos testes do browser
let plugin: Promise<AlarmPlugin> | null = null;
export const alarm = () =>
  (plugin ??= mock ? Promise.resolve(mock) : plainPlugin<AlarmPlugin>('Alarm', ['status', 'configure', 'quiet', 'stop', 'snooze', 'test', 'nap', 'openSettings', 'addListener']));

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

/** Regista a soneca que já acabou, uma vez só, e devolve os minutos. Com `woke`, acaba agora a que está a decorrer. */
export async function settleNap(woke = false): Promise<number> {
  const a = await alarm(), s = await within(a.status(), 3000).catch(() => undefined);
  if (!s?.napAt || !s.napFrom || s.ringing || (!woke && s.napAt > Date.now())) return 0;
  const end = Math.min(s.napAt, Date.now()), min = Math.round((end - s.napFrom) / 60_000);
  await a.nap({ minutes: 0 });
  if (min < 5) return 0; // desistiu
  addNap(state, min, dayKey(new Date(end)));
  save();
  return min;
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
        else if (s.napAt && !s.ringing && s.napAt < Date.now() - 60_000) void settleNap().catch(() => {});
      });
    void a.addListener('alarm', () => void check().catch(() => {}));
    void check().catch(() => {});
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void check().catch(() => {}));
    // Com a app já aberta à hora do alarme não há mudança de ecrã que avise.
    setInterval(() => document.visibilityState === 'visible' && !ringing && void check().catch(() => {}), 5000);
  });
}
