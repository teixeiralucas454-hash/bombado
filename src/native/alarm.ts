// Despertador (só na app Android). O horário vive no Android, para tocar com a app fechada.
import { isAndroidApp } from './blocker';
import { plainPlugin } from './plugin';

export interface AlarmStatus {
  on: boolean;
  /** Minutos desde a meia-noite. */
  minutes: number;
  /** "1,2,3" (0 = domingo); vazio = toca só uma vez. */
  days: string;
  reps: number;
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
  configure(c: Partial<Pick<AlarmStatus, 'on' | 'minutes' | 'days' | 'reps'>>): Promise<AlarmStatus>;
  /** Baixa o som durante uns ms; se ninguém renovar, volta a tocar alto. */
  quiet(o: { ms: number }): Promise<void>;
  stop(): Promise<void>;
  test(o: { ms: number }): Promise<void>;
  openSettings(o: { what: 'notifications' | 'fullScreen' | 'exact' }): Promise<void>;
  addListener(ev: 'alarm', cb: () => void): Promise<unknown>;
}

const mock = (globalThis as unknown as { __bombadoAlarmMock?: AlarmPlugin }).__bombadoAlarmMock; // só nos testes do browser
let plugin: Promise<AlarmPlugin> | null = null;
export const alarm = () =>
  (plugin ??= mock ? Promise.resolve(mock) : plainPlugin<AlarmPlugin>('Alarm', ['status', 'configure', 'quiet', 'stop', 'test', 'openSettings', 'addListener']));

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
