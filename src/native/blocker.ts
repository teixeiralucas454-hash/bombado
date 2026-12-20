// Bloqueio de TikTok/Reels na app Android (Capacitor). Na versão web nada disto é carregado.
import { onSave, state } from '../store';
import { plainPlugin } from './plugin';

export interface BlockerStatus {
  service: boolean;
  location: boolean;
  onWifi: boolean;
  ssid: string | null;
  enabled: boolean;
  where: 'home' | 'always';
  homeSsid: string | null;
  tiktok: boolean;
  instagram: 'off' | 'reels' | 'all';
  shorts: boolean;
  unlockUntil: number;
  atHome: boolean;
  sched: boolean;
  freeFrom: number;
  freeTo: number;
  homeNow: boolean;
  lastSeen: string | null;
  lastSeenAt: number;
  connectedAt: number;
  igIds: string;
  lastBlockedAt: number;
}

export type BlockerConfig = Partial<Pick<BlockerStatus, 'enabled' | 'where' | 'homeSsid' | 'tiktok' | 'instagram' | 'shorts' | 'sched' | 'freeFrom' | 'freeTo'>> & { holidays?: string };

interface BlockerPlugin {
  status(): Promise<BlockerStatus>;
  configure(c: BlockerConfig): Promise<BlockerStatus>;
  setUnlockUntil(o: { until: number }): Promise<void>;
  pending(): Promise<{ blocked: string | null }>;
  openAccessibility(): Promise<void>;
  openAppSettings(): Promise<void>;
  openApp(o: { what: string }): Promise<void>;
  requestLocation(): Promise<BlockerStatus>;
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
    : plainPlugin<BlockerPlugin>('Blocker', ['status', 'configure', 'setUnlockUntil', 'pending', 'openAccessibility', 'openAppSettings', 'openApp', 'requestLocation', 'addListener']));

/** Passa ao Android até quando o bloqueio está levantado (minutos gastos no banco de tempo de ecrã). */
export async function syncUnlock() {
  const until = state.screenUntil ? Date.parse(state.screenUntil) : 0;
  await (await blocker()).setUnlockUntil({ until: Number.isFinite(until) ? until : 0 });
}

/** Liga a app ao bloqueio: quando o Android bloqueia algo, abre o ecrã de desbloqueio. */
export function initNative() {
  if (!isAndroidApp()) return;
  const go = (what: string | null) => what && (location.hash = `#/unlock/${encodeURIComponent(what)}`);
  void blocker().then((b) => {
    void b.addListener('blocked', (d) => go(d.blocked));
    const check = () => void b.pending().then((p) => go(p.blocked)).catch(() => {});
    check();
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  });
  let last = '';
  onSave(() => {
    if (state.screenUntil === last) return;
    last = state.screenUntil ?? '';
    void syncUnlock().catch(() => {});
  });
  void syncUnlock().catch(() => {});
  // Feriados para o horário de casa (o Android não os sabe calcular).
  void import('../data/holidays').then(async ({ holidayList }) => (await blocker()).configure({ holidays: holidayList() })).catch(() => {});
}
