// Reels: saldo de minutos, bloqueio e regras do que cada treino vale.
import { EX } from '../data/exercises';
import { buildWorkout } from '../data/plan';
import { bankCap, BANK_OPTIONS, canChangeAt, changeGymMin, changeRate, cleanRate, FIX_MS, gymMinNow, screenBalance, stampChange } from '../game/extras';
import { isAndroidApp } from '../native/blocker';
import { save, state } from '../store';
import { barChart } from './charts';
import { $, app, bind, toast } from './dom';
import { blockLine } from './home';
import { icon } from './icons';
import { lockLine, lockState, watchLocks } from './lock';
import { choose, dateOf, dec, head, help, nav, shift, today } from './shell';

/** Diz já que exercício vai pedir: a câmara abre logo a seguir. */
const snackText = () => {
  const it = buildWorkout('snack', state)[0];
  if (!it) return 'Ganhar minutos';
  const min = Math.min(Math.floor(it.target * (state.settings.minPerRep || 1)), bankCap(state) - screenBalance(state));
  return `${it.target} ${EX[it.ex]!.name.toLowerCase()}${min > 0 ? `, até ${min} min` : ''}`;
};

function balance() {
  const bal = screenBalance(state), cap = bankCap(state), rate = state.settings.minPerRep || 1;
  const days = Array.from({ length: 7 }, (_, i) => shift(today(), i - 6)), seen = days.map((d) => Math.round(state.scrollDays?.[d] ?? 0));
  return `<section class="hero bal"><p class="eyebrow">Tens para gastar</p><h2>${bal} min</h2><div class="qbar"><i style="width:${Math.min(100, (bal / cap) * 100)}%"></i></div>
      <p class="muted">${bal >= cap ? 'Saldo cheio: treinar agora dá XP, mas não junta minutos.' : `Cabem mais ${cap - bal} min até ao máximo de ${cap / 60} h.`}</p>
      <a class="btn primary" href="#/session/snack">${icon('bolt', 20)} ${snackText()}</a></section>
    ${isAndroidApp() ? `<a class="row-item" href="#/reels/block" data-tab><span class="ri-icon">${icon('lock')}</span><span class="ri-text"><b>Bloqueio</b><small id="blk2">A verificar…</small></span>${icon('chevron')}</a>` : ''}
    ${isAndroidApp() ? '<div id="focus"></div>' : ''}
    <h3>Vistos nos últimos 7 dias</h3>
    <section class="card">${seen.some(Boolean) ? `<b class="chart-t">${seen[6]} min hoje, ${seen.reduce((a, b) => a + b, 0)} na semana</b>${barChart(seen, days.map((d) => String(dateOf(d).getDate())), 'minutos')}` : `<p class="muted small">${isAndroidApp() ? 'Ainda não viste reels esta semana.' : 'O tempo visto só se mede na app Android.'}</p>`}</section>
    ${help('Como se ganham minutos', [`Cada rep com nota 60 ou mais vale ${dec(rate)} min. Abaixo disso vale metade, e contada à mão um terço.`, `Uma ida ao ginásio vale ${gymMinNow(state)} min.`, 'Cada semana seguida a treinar dá mais 10%, até 50%.', 'Um dia inteiro sem reels dá mais 15 min.', 'O saldo só desce enquanto estás a ver.'])}`;
}

/** O prazo só aparece depois de mudar: antes disso basta a frase do topo. */
const shut = (iso: string | undefined) => (lockState(iso).phase === 'open' ? '' : lockLine(iso));
function rules() {
  const s = state.settings;
  const editor = (id: string, label: string, val: number, step: string, iso: string | undefined) => {
    const open = canChangeAt(iso);
    return `<div class="num-edit"><span class="ne-label">${label}</span>
      <div class="rate"><input id="${id}" type="number" inputmode="decimal" min="0" step="${step}" value="${val}" ${open ? '' : 'disabled'} aria-label="${label}"><span>min</span>${open ? `<button class="btn secondary" data-action="num" data-id="${id}">Guardar</button>` : ''}</div>${shut(iso)}</div>`;
  };
  return `<p class="muted">Cada valor só muda uma vez por dia, para não mexeres nisto com vontade de ver reels. Depois de mudares tens 15 min para corrigir.</p><section class="group">
    ${editor('minRate', 'Por cada rep bem feita', s.minPerRep || 1, '0.1', s.minPerRepAt)}${editor('gymMin', 'Por cada ida ao ginásio', gymMinNow(state), '1', s.gymMinAt)}
    <div class="num-edit"><span class="ne-label">Máximo no saldo</span><div class="seg" style="grid-template-columns:repeat(4,1fr)">${BANK_OPTIONS.map((v) => `<button class="${bankCap(state) === v ? 'on' : ''}" data-action="cap" data-v="${v}" ${canChangeAt(s.maxBankAt) ? '' : 'disabled'}>${v / 60} h</button>`).join('')}</div>${shut(s.maxBankAt)}</div></section>`;
}

export function reelsScreen(tab = '') {
  const block = tab === 'block' && isAndroidApp(), rul = tab === 'rules', redraw = () => reelsScreen(tab);
  app.innerHTML = `<main class="screen">${head({ title: 'Reels', tabs: [['#/reels', 'Saldo', !block && !rul], ...(isAndroidApp() ? [['#/reels/block', 'Bloqueio', block] as [string, string, boolean]] : []), ['#/reels/rules', 'Quanto vale', rul]] })}
    ${block ? '<section class="group" id="blocker"><p class="muted small">A carregar…</p></section>' : rul ? rules() : balance()}</main>${nav('#/reels')}`;
  const s = state.settings;
  const ask = (iso: string | undefined, title: string) =>
    choose(title, iso && Date.now() - Date.parse(iso) < FIX_MS ? 'É uma correção: o prazo de 24 h não recomeça.' : 'Tens 15 min para corrigir. Depois fica 24 h assim.', [['yes', 'Confirmar', 'primary']]);
  bind(app, {
    num: async (el) => {
      const isRate = el.dataset.id === 'minRate';
      const raw = Number($<HTMLInputElement>(`#${el.dataset.id}`).value.replace(',', '.'));
      if (!Number.isFinite(raw) || raw < 0 || (isRate && raw <= 0)) return toast('Escreve um número, por exemplo 1,5');
      const v = isRate ? cleanRate(raw) : Math.min(240, Math.round(raw));
      if (v === (isRate ? s.minPerRep || 1 : gymMinNow(state))) return toast('Já está assim');
      if ((await ask(isRate ? s.minPerRepAt : s.gymMinAt, `${dec(v)} min ${isRate ? 'por rep' : 'por ginásio'}?`)) !== 'yes') return;
      if (!(isRate ? changeRate(state, v) : changeGymMin(state, v))) return toast('Só dá para mudar 1 vez a cada 24 h');
      save();
      toast('Guardado');
      redraw();
    },
    cap: async (el) => {
      const v = Number(el.dataset.v);
      if (v === bankCap(state) || !canChangeAt(s.maxBankAt)) return;
      const lose = screenBalance(state) - v;
      if ((await ask(s.maxBankAt, `Máximo de ${v / 60} h?${lose > 0 ? ` Perdes ${lose} min` : ''}`)) !== 'yes') return;
      s.maxBank = v;
      s.maxBankAt = stampChange(s.maxBankAt);
      save();
      redraw();
    },
  });
  if (rul) watchLocks(app, redraw);
  if (isAndroidApp() && !block && !rul) {
    void blockLine('blk2');
    void import('./blocker').then((m) => m.focusCard($('#focus'))).catch(() => {});
  }
  const blk = document.getElementById('blocker');
  if (blk) void import('./blocker').then((m) => m.blockerCard(blk, 'block')).catch(() => (blk.innerHTML = '<p class="bad small">O Android não respondeu. Fecha a app e volta a abrir.</p>'));
}
