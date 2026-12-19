// Instalação, atualizações seguras e lembretes no calendário.
import { registerSW } from 'virtual:pwa-register';
import { toast } from './dom';
import { isNative } from '../native/blocker';
export { reminderIcs } from '../game/reminder';

// ---------- atualizações: nunca recarregar a meio de um treino ----------
let pendingUpdate: ((reload?: boolean) => Promise<void>) | null = null;
const inSession = () => location.hash.startsWith('#/session');

export function initUpdates() {
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      pendingUpdate = update;
      offerUpdate();
    },
    onRegisteredSW(_url, reg) {
      // Procura nova versão de hora a hora enquanto a app está aberta.
      if (reg) setInterval(() => void reg.update().catch(() => {}), 3_600_000);
    },
  });
  window.addEventListener('hashchange', () => !inSession() && offerUpdate());
}

function offerUpdate() {
  if (!pendingUpdate || inSession() || document.querySelector('.update-bar')) return;
  const bar = document.createElement('button');
  bar.className = 'update-bar';
  bar.innerHTML = '✨ Nova versão da app pronta · <b>Atualizar</b>';
  bar.onclick = () => void pendingUpdate?.(true);
  document.body.append(bar);
}

// ---------- instalação ----------
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let installEv: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEv = e as InstallEvent;
});
window.addEventListener('appinstalled', () => {
  installEv = null;
  toast('📲 App instalada!');
});

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
export const canPromptInstall = () => !!installEv;

export async function promptInstall() {
  if (!installEv) return false;
  await installEv.prompt();
  const { outcome } = await installEv.userChoice;
  installEv = null;
  return outcome === 'accepted';
}

export async function shareFile(file: File) {
  if (isNative()) return void (await import('../native/device').then((d) => d.shareNative(file)).catch(() => {}));
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
