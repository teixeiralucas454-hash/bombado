// Aquecimento guiado (movimentos de 30 s, com uma pausa antes de cada um), adaptado ao treino do dia.
import { EX } from '../data/exercises';
import { fx, primeAudio, speak } from '../game/fx';
import type { Figure, WorkoutKind } from '../types';
import { $, app, bind } from './dom';
import { keepAwake } from '../native/awake';
import { musicActions, musicBar, startMusic } from '../native/music';
import { state } from '../store';
import { ARM_CIRCLES, JACKS } from '../data/exercises';
import { exFigure, figureSvg } from './figure';

interface Move { name: string; cue: string; fig?: string; own?: Figure }

const COMMON: Move[] = [
  { name: 'Círculos de braços', cue: '15 s para a frente, 15 s para trás, braços esticados.', own: ARM_CIRCLES },
  { name: 'Polichinelos suaves', cue: 'Ritmo leve, só para aquecer o corpo.', own: JACKS },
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
  custom: [],
  snack: [],
  mobility: [],
};

const SEC = 30;
export const PREP_DEFAULT = 10;

export function runWarmup(kind: WorkoutKind, onDone: () => void) {
  const moves = [...COMMON, ...BY_KIND[kind]];
  const prep = state.settings.prepSec ?? PREP_DEFAULT;
  let i = 0;
  let getReady = prep > 0; // pausa para te pores em posição antes de cada exercício
  let left = getReady ? prep : SEC;
  let timer = 0;
  const release = keepAwake();
  const stop = () => {
    clearInterval(timer);
    release();
  };
  window.addEventListener('hashchange', stop, { once: true });

  const render = () => {
    const m = moves[i]!;
    const ex = m.fig ? EX[m.fig] : undefined;
    app.innerHTML = `
    <main class="screen warmup ${getReady ? 'prep' : ''}">
      <div class="wu-top"><span>Aquecimento ${i + 1} de ${moves.length}</span><button class="link" data-action="skipAll">Saltar aquecimento</button></div>
      <div class="wu-steps">${moves.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('')}</div>
      <div class="wu-fig">${ex ? exFigure(ex) : figureSvg(m.own!, '', '')}</div>
      <p class="eyebrow">${getReady ? 'Prepara-te' : 'Agora'}</p>
      <h1>${m.name}</h1>
      <p class="muted">${m.cue}</p>
      <div class="wu-ring" style="--p:1"><b id="wuLeft">${left}</b></div>
      ${getReady
        ? '<button class="btn primary" data-action="ready">Pronto</button>'
        : `<button class="btn secondary" data-action="next">${i < moves.length - 1 ? 'Próximo' : 'Começar treino'}</button>`}
      ${musicBar()}
    </main>`;
    speak(getReady ? `Prepara-te. ${m.name}` : prep ? 'Vai' : m.name);
  };

  const ready = () => {
    getReady = false;
    left = SEC;
    fx.go();
    render();
  };
  const next = () => {
    if (++i >= moves.length) {
      stop();
      fx.go();
      return onDone();
    }
    getReady = prep > 0;
    left = getReady ? prep : SEC;
    fx.setDone();
    render();
  };

  primeAudio();
  startMusic();
  render();
  timer = window.setInterval(() => {
    left--;
    const el = $('#wuLeft');
    if (el) {
      el.textContent = String(left);
      (el.parentElement as HTMLElement).style.setProperty('--p', String(left / (getReady ? prep : SEC)));
    }
    if (left <= 3 && left > 0) fx.tick();
    if (left <= 0) (getReady ? ready : next)();
  }, 1000);
  bind(app, {
    ...musicActions,
    ready,
    next,
    skipAll: () => {
      stop();
      onDone();
    },
  });
}
