// Arranque e router por hash.
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import type { Summary } from './game/finish';
import { applyShields } from './game/rewards';
import { save, state } from './store';
import type { WorkoutKind } from './types';
import { toast } from './ui/dom';
import { exercisesScreen, home, onboarding, progressScreen, settingsScreen, workoutPreview } from './ui/screens';
import { summaryScreen } from './ui/summary';

registerSW({ immediate: true });

let lastSummary: Summary | null = null;
const KINDS: WorkoutKind[] = ['push', 'pull', 'legs'];

function route() {
  const [, page = '', arg] = location.hash.split('/');
  if (!state.profile && page !== 'start') return void (location.hash = '#/start');
  window.scrollTo(0, 0);
  switch (page) {
    case 'start':
      return onboarding();
    case 'progress':
      return progressScreen();
    case 'pt':
      return void import('./ui/pt').then(({ ptScreen }) => ptScreen());
    case 'exercises':
      return exercisesScreen();
    case 'settings':
      return settingsScreen();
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
          location.replace('#/summary');
        }),
      );
    }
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

window.addEventListener('hashchange', route);
route();
