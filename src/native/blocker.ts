// Bloqueio de TikTok/Reels na app Android (Capacitor). Na versão web nada disto é carregado.
import { dayKey } from '../data/plan';
import { logScroll, noScrollBonus, screenBalance } from '../game/extras';
import { onSave, save, state } from '../store';
import { refreshScreen } from '../ui/refresh';
import { plainPlugin } from './plugin';

export interface BlockerStatus {
  service: boolean;
  /** O serviço está mesmo a correr (o Android pode tê-lo ligado mas parado). */
  running?: boolean;
  /** Últimas decisões do serviço. */
  log?: string;
  /** A app está fora da poupança de bateria. */
  battery?: boolean;
  /** O Android tem a app em "Restrita": pára o bloqueio e os alarmes. */
  restricted?: boolean;
  location: boolean;
  onWifi: boolean;
  ssid: string | null;
  enabled: boolean;
  where: 'home' | 'always';
  /** Até 3 redes, uma por linha (ver game/homes.ts). */
  homeSsid: string | null;
  tiktok: boolean;
  instagram: 'off' | 'reels' | 'all';
  shorts: boolean;
  web: boolean;
  unlockUntil: number;
  atHome: boolean;
  sched: boolean;
  /** Dias em que sai de casa (0 = domingo … 6 = sábado), separados por vírgulas. */
  awayDays?: string;
  freeFrom: number;
  freeTo: number;
  homeNow: boolean;
  lastSeen: string | null;
  lastSeenAt: number;
  connectedAt: number;
  igIds: string;
  lastBlockedAt: number;
  /** Tempo já visto no TikTok/Reels que a app ainda não descontou (ms). */
  meterMs: number;
  balanceMs: number;
  /** Fase de testes: há um desbloqueio sem limite, e até quando está ativo (ms). */
  testPhase?: boolean;
  testUntil?: number;
  locationOn: boolean;
  emergUntil: number;
  emergUsedToday: boolean;
  /** Ainda há emergência de 5 min hoje. */
  emergencyLeft?: boolean;
  /** Hora de deitar/acordar em minutos desde a meia-noite (-1 = sem bloqueio à noite). */
  bed: number;
  wake: number;
  bedtimeNow: boolean;
  /** Férias com os reels livres, hoje. */
  freeTrip?: boolean;
  /** Modo foco: tudo fechado até a esta hora (0 = não está ligado), e se ainda se pode cancelar. */
  focusUntil?: number;
  focusFix?: boolean;
  /** Outras apps bloqueadas inteiras (pacotes separados por vírgulas). */
  extra: string;
  /** Pausa de 10 s antes de abrir, mesmo com saldo; quantas vezes apareceu e em quantas ele desistiu. */
  pause?: boolean;
  pauseAsked?: number;
  pauseQuit?: number;
  /** Compromisso: falhou o treino marcado, sem emergência hoje. */
  strict: boolean;
}

export type BlockerConfig = Partial<Pick<BlockerStatus, 'enabled' | 'where' | 'homeSsid' | 'tiktok' | 'instagram' | 'shorts' | 'web' | 'sched' | 'awayDays' | 'freeFrom' | 'freeTo' | 'bed' | 'wake' | 'extra' | 'strict' | 'pause'>> & { holidays?: string; /** Último dia de férias: até lá não há bloqueio à noite. */ vacation?: string; /** Primeiro dia (vazio = já começaram). */ vacationFrom?: string; /** Nas férias os reels ficam livres, também de dia. */ vacationFree?: boolean };

interface BlockerPlugin {
  status(): Promise<BlockerStatus>;
  configure(c: BlockerConfig): Promise<BlockerStatus>;
  setUnlockUntil(o: { until: number; balance?: number }): Promise<void>;
  /** Entrega o tempo visto e põe o contador a zero no mesmo passo. */
  takeMeter(): Promise<{ ms: number }>;
  testUnlock(o: { minutes: number }): Promise<BlockerStatus>;
  emergency(): Promise<BlockerStatus>;
  focus(o: { minutes: number }): Promise<BlockerStatus>;
  setWidget(o: { title: string; line: string; days: string }): Promise<void>;
  pinWidget(): Promise<{ ok: boolean }>;
  requestBattery(): Promise<void>;
  pending(): Promise<{ blocked: string | null }>;
  openAccessibility(): Promise<void>;
  openAppSettings(): Promise<void>;
  openApp(o: { what: string }): Promise<void>;
  requestLocation(): Promise<BlockerStatus>;
  /** Abre o ecrã do Android onde se liga a Localização. */
  openLocation(): Promise<void>;
  addListener(ev: 'blocked', cb: (d: { blocked: string }) => void): Promise<unknown>;
}

type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string };
export const isNative = () => !!(globalThis as unknown as { Capacitor?: Cap }).Capacitor?.isNativePlatform?.();
export const isAndroidApp = () => isNative() && (window as unknown as { Capacitor: Cap }).Capacitor.getPlatform?.() === 'android';

let plugin: Promise<BlockerPlugin> | null = null;
const mock = (globalThis as unknown as { __bombadoBlockerMock?: BlockerPlugin }).__bombadoBlockerMock; // só nos testes do browser
export const blocker = () =>
  (plugin ??= mock
    ? Promise.resolve(mock)
    : plainPlugin<BlockerPlugin>('Blocker', ['status', 'configure', 'setUnlockUntil', 'takeMeter', 'testUnlock', 'emergency', 'focus', 'setWidget', 'pinWidget', 'requestBattery', 'pending', 'openAccessibility', 'openAppSettings', 'openApp', 'requestLocation', 'openLocation', 'addListener']));

/**
 * Acerta o saldo com o Android: o tempo visto no TikTok/Reels (contado ao segundo pelo serviço)
 * sai do saldo da app, e o Android recebe o saldo novo. O que não se viu fica guardado.
 * Se já houver um acerto a correr, espera por ele e faz outro (nunca se perde um).
 */
export function syncUnlock(): Promise<void> {
  const run = syncChain.then(doSync, doSync);
  syncChain = run.catch(() => {});
  return run;
}
let syncChain: Promise<void> = Promise.resolve();
async function doSync() {
  {
    const b = await blocker();
    const st = await b.status();
    const spentMs = Math.max(0, (await b.takeMeter()).ms || 0);
    // Só com o bloqueio ativo é que um dia sem reels vale alguma coisa.
    if (st.service && st.enabled) {
      const today = dayKey(new Date());
      if (!state.scrollDays || !Object.keys(state.scrollDays).length) logScroll(state, 0);
      // Tempo por acertar desde antes de hoje pode ser de ontem: nesse caso não há bónus.
      else if (spentMs > 0 && state.scrollDays[today] === undefined) state.noScrollPaid = dayKey(new Date(Date.now() - 864e5));
      const before = screenBalance(state);
      if (noScrollBonus(state)) {
        save();
        const bonus = screenBalance(state) - before; // com o saldo no teto pode não haver nada a somar
        if (bonus > 0) void import('../ui/dom').then(({ toast }) => toast(`Ontem sem reels: +${bonus} min de bónus`, 3500));
      }
    }
    if (spentMs > 0) {
      state.screenSpent += spentMs / 60_000;
      logScroll(state, spentMs / 60_000);
      save();
      // O ecrã Hoje mostra o saldo: redesenha com o valor certo.
      if (location.hash === '' || location.hash === '#/') refreshScreen();
    }
    const until = state.screenUntil ? Date.parse(state.screenUntil) : 0;
    await b.setUnlockUntil({ until: Number.isFinite(until) ? until : 0, balance: screenBalance(state) });
  }
}

/** Liga a app ao bloqueio: quando o Android bloqueia algo, abre o ecrã de desbloqueio. */
export function initNative() {
  if (!isAndroidApp()) return;
  const go = (what: string | null) => what && (location.hash = `#/unlock/${encodeURIComponent(what)}`);
  void blocker().then((b) => {
    void b.addListener('blocked', (d) => go(d.blocked));
    const check = () => void b.pending().then((p) => go(p.blocked)).catch(() => {});
    check();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      check();
      void syncUnlock().catch(() => {});
    });
  });
  let last = '';
  onSave(() => {
    const key = `${state.screenUntil ?? ''}|${screenBalance(state)}`;
    if (key === last) return;
    last = key;
    void syncUnlock().catch(() => {});
  });
  // Widget, resumo do dia e compromisso: em cada gravação e ao abrir.
  void import('./daily').then(({ scheduleDaily }) => {
    scheduleDaily(state);
    onSave(() => scheduleDaily(state));
  });
  void syncUnlock().catch(() => {});
  // Feriados para o horário de casa (o Android não os sabe calcular).
  void import('../data/holidays').then(async ({ holidayList }) => (await blocker()).configure({ holidays: holidayList() })).catch(() => {});
}
