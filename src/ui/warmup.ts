// Aquecimento guiado de 2 minutos (4 movimentos × 30 s), adaptado ao treino do dia.
import { EX } from '../data/exercises';
import { fx, primeAudio, speak } from '../game/fx';
import type { WorkoutKind } from '../types';
import { $, app, bind } from './dom';
import { exFigure } from './figure';

interface Move { name: string; cue: string; fig?: string; icon?: string }

const COMMON: Move[] = [
  { name: 'Círculos de braços', cue: '15 s para a frente, 15 s para trás, braços esticados.', icon: '🔄' },
  { name: 'Polichinelos suaves', cue: 'Ritmo leve, só para aquecer o corpo.', icon: '⭐' },
];
const BY_KIND: Record<WorkoutKind, Move[]> = {
  push: [
    { name: 'Flexões inclinadas lentas', cue: 'Mãos numa mesa ou cama, 3 s a descer.', fig: 'incline-pushup' },
    { name: 'Prancha com toques nos ombros', cue: 'Anca parada, toca no ombro oposto.', fig: 'plank' },
  ],
  pull: [
    { name: 'Suspensão na barra', cue: 'Pendura-te relaxado, respira fundo.', fig: 'dead-hang' },
    { name: 'Retrações de omoplatas', cue: 'Na barra, braços esticados, puxa as omoplatas para baixo.', fig: 'dead-hang' },
  ],
  legs: [
    { name: 'Agachamentos lentos', cue: 'Desce devagar, peito alto, sem contar reps.', fig: 'squat' },
    { name: 'Ponte de glúteos', cue: 'Aperta os glúteos 1 s em cima.', fig: 'glute-bridge' },
  ],
  full: [
    { name: 'Suspensão na barra', cue: 'Pendura-te relaxado, respira fundo.', fig: 'dead-hang' },
    { name: 'Flexões inclinadas lentas', cue: 'Mãos numa mesa ou cama, 3 s a descer.', fig: 'incline-pushup' },
    { name: 'Agachamentos lentos', cue: 'Desce devagar, peito alto, sem contar reps.', fig: 'squat' },
  ],
  quick: [],
  snack: [],
  mobility: [],
};

const SEC = 30;

export function runWarmup(kind: WorkoutKind, onDone: () => void) {
  const moves = [...COMMON, ...BY_KIND[kind]];
  let i = 0;
  let left = SEC;
  let timer = 0;
  const stop = () => clearInterval(timer);
  window.addEventListener('hashchange', stop, { once: true });

  const render = () => {
    const m = moves[i]!;
    const ex = m.fig ? EX[m.fig] : undefined;
    app.innerHTML = `
    <main class="screen warmup">
      <div class="wu-top"><span>Aquecimento ${i + 1}/${moves.length}</span><button class="link" data-action="skipAll">Saltar aquecimento</button></div>
      <div class="wu-steps">${moves.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('')}</div>
      <div class="wu-fig">${ex ? exFigure(ex) : `<span class="wu-icon">${m.icon}</span>`}</div>
      <h1>${m.name}</h1>
      <p class="muted">${m.cue}</p>
      <div class="wu-ring" style="--p:${left / SEC}"><b id="wuLeft">${left}</b></div>
      <button class="btn secondary" data-action="next">${i < moves.length - 1 ? 'Próximo' : 'Começar treino'}</button>
    </main>`;
    speak(m.name);
  };

  const next = () => {
    if (++i >= moves.length) {
      stop();
      fx.go();
      return onDone();
    }
    left = SEC;
    fx.setDone();
    render();
  };

  primeAudio();
  render();
  timer = window.setInterval(() => {
    left--;
    const el = $('#wuLeft');
    if (el) {
      el.textContent = String(left);
      (el.parentElement as HTMLElement).style.setProperty('--p', String(left / SEC));
    }
    if (left <= 3 && left > 0) fx.tick();
    if (left <= 0) next();
  }, 1000);
  bind(app, {
    next,
    skipAll: () => {
      stop();
      onDone();
    },
  });
}
