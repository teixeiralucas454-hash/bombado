// Arranque e router por hash.
import './styles.css';
import type { Summary } from './game/finish';
import { applyShields } from './game/rewards';
import { save, state } from './store';
import type { WorkoutKind } from './types';
import { toast } from './ui/dom';
import { exercisesScreen, home, loginScreen, onboarding, progressScreen, settingsScreen, workoutPreview } from './ui/screens';
import { initUpdates } from './ui/pwa';
import { cloudEnabled, hasSession } from './cloud/config';
import { summaryScreen } from './ui/summary';
import { initNative, isNative } from './native/blocker';

// Na app Android os ficheiros vêm dentro do APK: não há service worker.
if (isNative()) initNative();
else initUpdates();
// Com conta: sincroniza em segundo plano depois do primeiro ecrã aparecer.
if (cloudEnabled() && hasSession()) setTimeout(() => void import('./cloud/sync').then((c) => c.start()).catch(() => {}), 800);

let lastSummary: Summary | null = null;
const KINDS: WorkoutKind[] = ['push', 'pull', 'legs', 'full', 'quick', 'snack', 'mobility'];

function route() {
  const [, page = '', arg, extra] = location.hash.split('/');
  if (!state.profile && page !== 'start' && page !== 'login') return void (location.hash = '#/start');
  window.scrollTo(0, 0);
  document.querySelectorAll('.modal').forEach((m) => m.remove()); // uma folha aberta não passa para o ecrã seguinte
  switch (page) {
    case 'start':
      return onboarding();
    case 'login':
      return loginScreen();
    case 'progress':
      return progressScreen();
    case 'pt':
      return void import('./ui/pt').then(({ ptScreen }) => ptScreen());
    case 'train':
    case 'exercises':
      return exercisesScreen();
    case 'profile':
    case 'settings':
      return settingsScreen(arg);
    case 'workout': {
      const kind = KINDS.includes(arg as WorkoutKind) ? (arg as WorkoutKind) : 'push';
      return workoutPreview(kind, () => (location.hash = `#/session/${kind}`));
    }
    case 'session': {
      const kind = KINDS.includes(arg as WorkoutKind) ? (arg as WorkoutKind) : 'push';
      // A câmara e o MediaPipe só são carregados quando se começa um treino.
      return void import('./ui/session').then(({ runSession }) =>
        runSession(kind, (s) => {
          lastSummary = s;
          // Mini-série vinda do ecrã de bloqueio: desbloqueia já com os minutos ganhos e volta à app.
          if (kind === 'snack' && extra && isNative()) return void import('./ui/blocker').then((b) => b.afterSnack(decodeURIComponent(extra)));
          location.replace('#/summary');
        }),
      );
    }
    case 'unlock':
      return void import('./ui/blocker').then(({ unlockScreen }) => unlockScreen(decodeURIComponent(arg ?? 'TikTok')));
    case 'summary':
      return lastSummary ? summaryScreen(lastSummary) : home();
    default:
      return home();
  }
}

// Escudos de streak gastos automaticamente ao abrir a app.
const used = applyShields(state);
if (used.length) {
  save();
  setTimeout(() => toast(`🛡️ Usaste ${used.length} escudo${used.length > 1 ? 's' : ''}: a tua streak está salva!`, 4000), 600);
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
window.addEventListener('hashchange', () => {
  // View Transitions: troca de ecrã com fade nativo (ignorado nos browsers sem suporte).
  if (!reduce && document.startViewTransition && !location.hash.startsWith('#/session')) {
    const vt = document.startViewTransition(route);
    vt.ready.catch(() => {});
    vt.finished.catch(() => {});
  }
  else route();
});
route();
