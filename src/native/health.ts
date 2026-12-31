// O que falta para o bloqueio e o despertador funcionarem. Um APK novo ou o próprio Android podem tirar acessos sem avisar.
import { alarm, type AlarmStatus } from './alarm';
import { blocker, isAndroidApp, type BlockerStatus } from './blocker';
import { within } from '../ui/within';

export interface Problem {
  text: string;
  button: string;
  /** O resto funciona sem isto: pode esconder-se durante uma semana. */
  hide?: () => void;
  fix: () => Promise<unknown>;
}

export function problemsOf(b: BlockerStatus | null | undefined, a: AlarmStatus | null | undefined): (Omit<Problem, 'fix' | 'hide'> & { id: 'acc' | 'battery' | 'info' | 'wifi' | 'notifications' | 'exact' | 'fullScreen' })[] {
  const out: ReturnType<typeof problemsOf> = [];
  // Nas férias com os reels livres nada se bloqueia: o que falta ao bloqueio só volta a interessar no fim.
  if (b?.enabled && !b.freeTrip) {
    if (!b.service) out.push({ id: 'acc', text: 'Os reels não estão a ser bloqueados: falta o acesso em Acessibilidade.', button: 'Dar acesso' });
    else if (b.running === false) out.push({ id: 'acc', text: 'O Android parou o bloqueio. Em Acessibilidade, desliga e volta a ligar a Bombado.', button: 'Abrir acessibilidade' });
    if (b.where === 'home' && b.homeSsid && b.homeSsid !== '*' && (!b.location || !b.locationOn))
      out.push({ id: 'wifi', text: b.location ? 'A Localização do telemóvel está desligada. Sem ela a app não sabe em que Wi-Fi estás e só se guia pelo horário de casa.' : 'Falta a permissão de localização. Sem ela a app não sabe em que Wi-Fi estás e só se guia pelo horário de casa.', button: b.location ? 'Ligar a Localização' : 'Permitir localização' });
  }
  if (b && ((b.enabled && !b.freeTrip) || a?.on)) {
    if (b.restricted) out.push({ id: 'info', text: 'O Android tem a Bombado como "Restrita": pode parar o bloqueio e o despertador. Em Bateria, escolhe "Sem restrições".', button: 'Abrir info da app' });
    else if (b.battery === false) out.push({ id: 'battery', text: 'A poupança de bateria pode parar o bloqueio e o despertador com o telemóvel parado.', button: 'Tirar da poupança' });
  }
  if (a?.on) {
    if (!a.notifications) out.push({ id: 'notifications', text: 'As notificações estão desligadas: o despertador pode tocar sem abrir o ecrã.', button: 'Ligar notificações' });
    if (!a.exact) out.push({ id: 'exact', text: 'O Android não deixa o despertador tocar à hora certa.', button: 'Permitir alarmes' });
    if (!a.fullScreen) out.push({ id: 'fullScreen', text: 'O despertador não consegue abrir com o telemóvel bloqueado.', button: 'Permitir ecrã inteiro' });
  }
  return out;
}

const HIDE = 'bombado.hideWifi';

export async function problems(): Promise<Problem[]> {
  if (!isAndroidApp()) return [];
  const [bp, ap] = await Promise.all([blocker(), alarm()]);
  const [b, a] = await Promise.all([within(bp.status(), 3000).catch(() => null), within(ap.status(), 3000).catch(() => null)]);
  return problemsOf(b, a).filter((p) => p.id !== 'wifi' || Date.now() > Number(localStorage.getItem(HIDE) ?? 0)).map(({ id, ...p }) => ({
    ...p,
    hide: id === 'wifi' ? () => localStorage.setItem(HIDE, String(Date.now() + 7 * 864e5)) : undefined,
    fix: async () => {
      if (id === 'acc') return bp.openAccessibility();
      if (id === 'battery') return bp.requestBattery();
      if (id === 'info') return bp.openAppSettings();
      if (id === 'wifi') {
        if (b!.location) return bp.openLocation();
        // Recusada duas vezes, o Android já não pergunta: só na página da app.
        const s = await bp.requestLocation();
        return s.location ? undefined : bp.openAppSettings();
      }
      return ap.openSettings({ what: id });
    },
  }));
}
