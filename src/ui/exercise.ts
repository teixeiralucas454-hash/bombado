// Página de um exercício: começar, recorde, evolução, últimas vezes e técnica.
import { EX } from '../data/exercises';
import { dayOf, kgText, packSlot } from '../data/plan';
import { challengeBest, exerciseLog } from '../game/stats';
import { save, state } from '../store';
import { lineChart } from './charts';
import { app, bind, fmtTime } from './dom';
import { sessionSheet } from './day';
import { exFigure } from './figure';
import { icon } from './icons';
import { CHALLENGES } from './train';
import { dayText, empty, head, nav, shortDay, getPlan } from './shell';

export function exerciseScreen(id: string) {
  const e = EX[id];
  if (!e) return void location.replace('#/train/exercises');
  const hold = e.detect.kind === 'hold', show = (n: number) => (hold ? fmtTime(n) : String(n));
  const log = exerciseLog(state.history, id), best = state.bests[id], last = log[log.length - 1];
  const recent = log.slice(-12), first = recent[0];
  const chal = challengeBest(state.history, id);
  const pack = packSlot(state, id), st = pack && state.slots[pack.id]!;
  app.innerHTML = `<main class="screen">${head({ title: e.name, back: getPlan() ? [getPlan(), 'Plano'] : ['#/train/exercises', 'Exercícios'] })}
    <p class="muted">${e.muscles}</p>
    ${exFigure(e, 'big')}
    <a class="btn primary" href="#/session/free/${id}">${icon('play', 20)} Fazer agora</a>
    ${CHALLENGES.includes(id) ? `<a class="btn secondary" href="#/session/challenge/${id}">${icon('timer', 18)} Desafio de 1 minuto${chal ? `, recorde ${chal}` : ''}</a>` : ''}
    ${pack && st ? `<section class="card"><div class="stepper"><span>Peso na mochila<small class="muted">No plano: ${st.target} reps por série</small></span><button class="btn secondary" data-action="kg" data-d="-2.5" aria-label="Menos 2,5 kg" ${st.kg ? '' : 'disabled'}>−</button><b>${st.kg ? String(st.kg).replace('.', ',') : 0}</b><button class="btn secondary" data-action="kg" data-d="2.5" aria-label="Mais 2,5 kg" ${(st.kg ?? 0) >= pack.max ? 'disabled' : ''}>+</button></div>
      <p class="muted small">Em quilos, às costas e bem apertada. O plano junta peso sozinho quando chegas a ${e.range[1]} reps.${id === 'pullup' ? ' Vê antes quanto aguenta a tua barra, contigo e com a mochila.' : ''}</p></section>` : ''}
    ${log.length
      ? `<section class="stats"><div><b>${best ? show(best) : '–'}</b><small>Recorde</small></div><div><b>${show(last!.best)}</b><small>Última vez</small></div><div><b>${log.length}</b><small>${log.length === 1 ? 'Treino' : 'Treinos'}</small></div></section>
        ${recent.length > 1 ? `<h3>Melhor série de cada treino</h3><section class="card">${lineChart(recent.map((x) => x.best), hold ? ' s' : ' reps', [shortDay(dayOf(first!.date)), shortDay(dayOf(last!.date))])}</section>` : ''}
        <h3>Últimas vezes</h3><div class="list-card">${[...log].reverse().slice(0, 6).map((x) => `<button class="li" data-action="session" data-d="${x.date}"><span>${dayText(dayOf(x.date))}</span><small>${x.sets.length} ${x.sets.length === 1 ? 'série' : 'séries'}${x.kg ? ` com ${kgText(x.kg)}` : ''}</small><b>${x.sets.map(show).join(' · ')}</b></button>`).join('')}</div>`
      : ''}
    <h3>Como se faz</h3><section class="card"><ul class="cues">${e.cues.map((c) => `<li>${c}</li>`).join('')}</ul></section>
    <h3>Onde pôr o telemóvel</h3><section class="card"><p class="cam">${e.camera}</p></section>
    ${log.length ? '' : empty('chart', 'Ainda não o fizeste', 'O recorde e a evolução aparecem depois da primeira série.')}</main>${nav('#/train')}`;
  bind(app, {
    kg: (el) => {
      if (!pack || !st) return;
      st.kg = Math.max(0, Math.min(pack.max, (st.kg ?? 0) + Number(el.dataset.d))) || undefined;
      save();
      // Só muda o número: redesenhar o ecrã a cada toque fazia-o piscar.
      const [less, more] = app.querySelectorAll<HTMLButtonElement>('[data-action=kg]');
      less!.disabled = !st.kg;
      more!.disabled = (st.kg ?? 0) >= pack.max;
      less!.nextElementSibling!.textContent = String(st.kg ?? 0).replace('.', ',');
    },
    session: (el) => {
      const h = state.history.find((x) => x.date === el.dataset.d);
      if (h) sessionSheet(h, () => exerciseScreen(id));
    },
  });
}
