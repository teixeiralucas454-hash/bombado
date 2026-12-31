// Boas-vindas: criar o plano ou recuperar a conta.
import { cloudEnabled } from '../cloud/config';
import { EX } from '../data/exercises';
import { initialSlots } from '../data/plan';
import { primeAudio } from '../game/fx';
import { setWeight } from '../game/records';
import { isAndroidApp } from '../native/blocker';
import { save, state } from '../store';
import type { Profile } from '../types';
import { $, app, modal, toast } from './dom';
import { exFigure } from './figure';
import { icon } from './icons';
import { head, today } from './shell';
import { planFields, readPlan } from './train';

export function onboarding() {
  if (state.profile) return void location.replace('#/train/plan');
  app.innerHTML = `<main class="screen onboard"><h1 class="brand">BOMBADO<span>.</span></h1>
    <p class="lead">Treino em casa que só conta o que fazes mesmo. A câmara verifica cada repetição.</p>
    ${cloudEnabled() ? '<a class="btn secondary" href="#/login">Já tenho conta: recuperar progresso</a>' : ''}
    <form id="ob"><label class="field">Como te chamas?<input name="name" required maxlength="20" autocomplete="given-name"></label>
      <div class="field"><span>Quantas <b>flexões seguidas</b> consegues com boa técnica?</span><div class="mini">${exFigure(EX['pushup']!)}</div><input name="maxPush" type="number" inputmode="numeric" min="0" max="150" required placeholder="ex. 12"></div>
      <div class="field"><span>E quantas <b>elevações</b> na barra da porta? (0 é normal no início)</span><div class="mini">${exFigure(EX['pullup']!)}</div><input name="maxPull" type="number" inputmode="numeric" min="0" max="60" required placeholder="ex. 0"></div>
      ${planFields(null)}
      <div class="row3"><label class="field">Altura (cm)<input name="h" type="number" inputmode="numeric" min="120" max="230"></label><label class="field">Peso (kg)<input name="w" type="number" inputmode="decimal" step="0.1" min="35" max="250"></label><label class="field">Idade<input name="a" type="number" inputmode="numeric" min="12" max="99"></label></div>
      <button class="btn primary">Criar o meu plano</button></form></main>`;
  $<HTMLFormElement>('#ob').onsubmit = (e) => {
    e.preventDefault();
    primeAudio();
    const f = new FormData(e.target as HTMLFormElement), n = (k: string) => Number(f.get(k)) || undefined;
    const profile: Profile = { ...readPlan(f), name: String(f.get('name')).trim() || 'Atleta', maxPush: Math.max(0, n('maxPush') ?? 0), maxPull: Math.max(0, n('maxPull') ?? 0), heightCm: n('h'), weightKg: n('w'), age: n('a') };
    if (!profile.days.length) return toast('Escolhe pelo menos um dia de treino');
    state.profile = profile;
    state.slots = { ...state.slots, ...initialSlots(profile) };
    if (profile.weightKg) setWeight(state, today(), profile.weightKg);
    save();
    location.replace('#/');
    setTimeout(tour, 400);
  };
}

/** Visita curta na primeira vez: 3 cartões, sem mais. */
function tour() {
  const steps = [
    ['play', 'Dois toques e treinas', 'Em Hoje, "Começar treino" mostra o plano e pergunta se te dói alguma coisa. Depois pousa o telemóvel na vertical, de frente para ti.'],
    ['check', 'Só conta o que fazes bem', 'Cada rep leva uma nota de 0 a 100. Com 60 ou mais vale os minutos todos, abaixo disso metade.'],
    ['lock', 'Reels custam treino', isAndroidApp() ? 'Em casa, o TikTok e os Reels só abrem com saldo. Liga o bloqueio em Reels, Bloqueio.' : 'Na app Android, o TikTok e os Reels só abrem com os minutos que ganhas a treinar.'],
  ];
  let i = 0;
  const m = modal('<div id="tourBody"></div>');
  const draw = () => {
    const [ic, title, text] = steps[i]!;
    $('#tourBody', m.el).innerHTML = `<div class="tour"><div class="tour-icon">${icon(ic!, 40)}</div><h2>${title}</h2><p>${text}</p><div class="dots">${steps.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="btn primary" id="tourNext">${i < steps.length - 1 ? 'Seguinte' : 'Bora treinar'}</button></div>`;
    $('#tourNext', m.el).onclick = () => (++i < steps.length ? draw() : m.close());
  };
  draw();
}

/** Entrar numa conta num telemóvel novo, antes de criar perfil. */
export function loginScreen() {
  app.innerHTML = `<main class="screen">${head({ title: 'Recuperar progresso', back: ['#/start', 'Voltar'] })}<section class="card form" id="account"><p class="muted small">A carregar…</p></section></main>`;
  void import('./account').then(async (m) => {
    const sync = await import('../cloud/sync');
    sync.onStatus(() => {
      if (sync.status.email && state.profile && location.hash === '#/login') location.hash = '#/';
    });
    await m.accountCard($('#account'), 'in');
  });
}
