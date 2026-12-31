// Arranque e router por hash.
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './styles.css';
import type { Summary } from './game/finish';
import { applyShields } from './game/rewards';
import { onFull, save, state } from './store';
import type { WorkoutKind } from './types';
import { EX } from './data/exercises';
import { app, goHome, modal, report, toast } from './ui/dom';
import { openDraft, recoverDraft } from './game/draft';
import { exerciseScreen } from './ui/exercise';
import { foodScreen } from './ui/food';
import { home } from './ui/home';
import { progressScreen } from './ui/progress';
import { reelsScreen } from './ui/reels';
import { settingsScreen } from './ui/settings';
import { sleepScreen } from './ui/sleep';
import { loginScreen, onboarding } from './ui/start';
import { ownScreen } from './ui/own';
import { searchScreen } from './ui/search';
import { setOrigin, setPlan } from './ui/shell';
import { resetTrip, trainScreen, workoutPreview } from './ui/train';
import { initUpdates } from './ui/pwa';
import { cloudEnabled, hasSession } from './cloud/config';
import { summaryScreen } from './ui/summary';
import { initNative, isNative } from './native/blocker';
import { initAlarm, isRinging } from './native/alarm';
import { initMusic } from './native/music';

// Na app Android os ficheiros vêm dentro do APK: não há service worker.
if (isNative()) {
  initNative();
  initAlarm();
  void initMusic();
} else initUpdates();
// Com conta: sincroniza em segundo plano depois do primeiro ecrã aparecer.
onFull(() => toast('Não há espaço no telemóvel para gravar. Liberta algum e volta a abrir a app.', 6000));
if (cloudEnabled() && hasSession()) setTimeout(() => void import('./cloud/sync').then((c) => c.start()).catch(() => {}), 800);

let lastSummary: Summary | null = null;
const KINDS: WorkoutKind[] = ['push', 'pull', 'legs', 'full', 'quick', 'snack', 'mobility'];

/** Um ecrã que falhe a abrir mostra sempre uma saída. */
function broken(e: unknown) {
  report(`ecrã ${location.hash}`, e);
  app.onclick = null;
  app.innerHTML = '<main class="screen"><h1>Este ecrã falhou</h1><p class="muted">O teu progresso está guardado.</p><button class="btn primary" id="brokenHome">Voltar ao início</button></main>';
  document.getElementById('brokenHome')!.onclick = goHome;
}

function route() {
  app.onclick = null; // os botões do ecrã anterior não passam para este
  try {
    const r: unknown = draw();
    if (r instanceof Promise) r.catch(broken);
  } catch (e) {
    broken(e);
  }
}

/** Endereços de antes da 2.0 (widget, avisos e atalhos já criados). */
const OLD: Record<string, string> = { pt: 'body', exercises: 'train/exercises', profile: 'settings', 'profile/sleep': 'sleep', 'profile/alarm': 'sleep/alarm', 'profile/block': 'reels/block', 'profile/minutes': 'reels/rules', 'profile/training': 'train', 'profile/data': 'settings/data', 'sleep/bed': 'sleep/alarm' };

/** Fecha o treino interrompido e guarda o que foi feito. */
function closeDraft() {
  try {
    const r = recoverDraft(state);
    if (!r) return;
    save();
    toast(`Guardei o treino que ficou a meio: +${r.minutes - r.lost} min`, 4000);
  } catch (e) {
    report('recuperar treino', e);
  }
}

/** De volta ao Hoje com um treino a meio: continuar ou acabar. Fechar a pergunta guarda o que foi feito. */
function askResume(kind: WorkoutKind, sets: number) {
  let go = false;
  const m = modal(`<h2>Continuar o treino?</h2><p class="muted">Ficou a meio, com ${sets} ${sets === 1 ? 'série feita' : 'séries feitas'}. Nada se perdeu.</p>
    <button class="btn primary" id="rsGo">Continuar</button><button class="btn text" data-close>Acabar e guardar</button>`, () => {
    if (go) return;
    closeDraft();
    home();
  });
  m.el.querySelector<HTMLElement>('#rsGo')!.onclick = () => {
    go = true;
    m.close();
    location.hash = `#/session/${kind}/resume`;
  };
}

function draw(): unknown {
  const old = OLD[location.hash.slice(2)];
  if (old) return void location.replace(`#/${old}`);
  const [, page = '', arg, extra] = location.hash.split('/');
  if (!state.profile && page !== 'start' && page !== 'login') return void (location.hash = '#/start');
  window.scrollTo(0, 0);
  if (isRinging() && page !== 'alarm') return void (location.hash = '#/alarm');
  // Um treino que ficou a meio (app fechada pelo Android, outro ecrã à frente): no Hoje pergunta-se se continua,
  // nos outros ecrãs é fechado já, porque os minutos podem fazer falta.
  const isHome = !['train', 'food', 'body', 'progress', 'reels', 'sleep', 'settings', 'search', 'workout', 'session', 'alarm', 'unlock', 'summary', 'start', 'login'].includes(page);
  const open = isHome && state.profile ? openDraft() : null;
  const resume = page === 'session' && extra === 'resume' ? openDraft() : null;
  if (!open && !resume && page !== 'alarm' && state.profile) closeDraft();
  document.querySelectorAll('.modal').forEach((m) => m.remove()); // uma folha aberta não passa para o ecrã seguinte
  switch (page) {
    case 'start':
      return onboarding();
    case 'login':
      return loginScreen();
    case 'train':
      if (arg !== 'ex') {
        setOrigin(['#/train', 'Treino']);
        setPlan('');
      }
      if (arg !== 'pause') resetTrip();
      if (arg === 'own') return ownScreen(extra ?? 'new');
      return arg === 'ex' ? exerciseScreen(extra ?? '') : trainScreen(arg);
    case 'food':
      return foodScreen(arg);
    case 'body':
      return import('./ui/body').then(({ bodyScreen }) => bodyScreen(arg));
    case 'search':
      return searchScreen();
    case 'progress':
      if (arg === 'recap') return import('./ui/recap').then((m) => m.recapScreen(extra ?? ''));
      return progressScreen(arg);
    case 'reels':
      return reelsScreen(arg);
    case 'sleep':
      return sleepScreen(arg);
    case 'settings':
      return settingsScreen(arg);
    case 'workout': {
      const kind = KINDS.includes(arg as WorkoutKind) ? (arg as WorkoutKind) : 'push';
      setPlan(`#/workout/${kind}`);
      return workoutPreview(kind);
    }
    case 'session': {
      const timed = arg === 'challenge', free = (arg === 'free' || timed) && extra ? decodeURIComponent(extra) : undefined;
      const routine = arg === 'custom' && !resume ? state.routines?.find((r) => r.id === extra) : undefined;
      if ((arg === 'custom' && !routine && !resume) || (free && !EX[free])) return void location.replace('#/train');
      const kind = arg === 'custom' ? 'custom' : free ? 'snack' : KINDS.includes(arg as WorkoutKind) ? (arg as WorkoutKind) : 'push';
      // A câmara e o MediaPipe só são carregados quando se começa um treino.
      return import('./ui/session').then(({ runSession }) =>
        runSession(kind, (s) => {
          lastSummary = s;
          // Mini-série vinda do ecrã de bloqueio: desbloqueia já com os minutos ganhos e volta à app.
          if (!free && kind === 'snack' && extra && isNative()) return import('./ui/blocker').then((b) => b.afterSnack(decodeURIComponent(extra)));
          location.replace('#/summary');
        }, free, resume, { timed, routine }),
      );
    }
    case 'alarm':
      return import('./ui/alarm').then(({ alarmScreen }) => alarmScreen());
    case 'unlock':
      return import('./ui/blocker').then(({ unlockScreen }) => unlockScreen(decodeURIComponent(arg ?? 'TikTok')));
    case 'summary':
      return lastSummary ? summaryScreen(lastSummary) : home();
    default:
      setOrigin(['#/', 'Hoje']);
      setPlan('');
      home();
      if (open) askResume(open.kind, open.logs.filter((l) => l.done > 0).length);
      return;
  }
}

// Escudos de streak gastos automaticamente ao abrir a app.
const used = applyShields(state);
if (used.length) {
  save();
  setTimeout(() => toast(`Usaste ${used.length} escudo${used.length > 1 ? 's' : ''}: a tua streak está salva`, 4000), 600);
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
window.addEventListener('hashchange', () => {
  // View Transitions: troca de ecrã com fade nativo (ignorado nos browsers sem suporte).
  if (!reduce && !isNative() && document.startViewTransition && !location.hash.startsWith('#/session')) {
    const vt = document.startViewTransition(route);
    vt.ready.catch(() => {});
    vt.finished.catch(() => {});
  }
  else route();
});
route();

window.addEventListener('error', (e) => report('erro', e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => report('promessa', e.reason));

// Botão voltar do Android: fecha o diálogo aberto, pede para sair do treino, ou volta um ecrã. Só sai da app na página inicial.
if (isNative())
  void import('@capacitor/app').then(({ App }) =>
    App.addListener('backButton', () => {
      const m = document.querySelector<HTMLElement>('.modal');
      if (m) return void m.click();
      const over = document.querySelector<HTMLElement>('.shoot [data-s=close], .recap [data-action=close]');
      if (over) return void over.click();
      if (document.querySelector('.warmup')) return goHome();
      if (document.querySelector('.alarm')) return void toast('Só pára com as flexões');
      const quit = document.querySelector<HTMLElement>('.session [data-action=quit]');
      if (quit) return void quit.click();
      const h = location.hash;
      if (!h || h === '#/' || h === '#') return void App.minimizeApp();
      // Um nível acima, sempre o mesmo caminho: página, área, Hoje, sair.
      const up = document.querySelector<HTMLAnchorElement>('a[data-back]');
      location.replace(up?.getAttribute('href') ?? '#/');
    }),
  );
