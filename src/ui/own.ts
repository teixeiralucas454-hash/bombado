// Os teus treinos: juntas exercícios, escolhes séries e reps, e começas com um toque. Tudo se grava logo.
import { EX } from '../data/exercises';
import { autoTarget, routineItems } from '../data/plan';
import { primeAudio } from '../game/fx';
import { planMinutes } from '../game/sequence';
import { save, state } from '../store';
import type { Routine } from '../types';
import { $, app, bind, esc, fmtTime, modal } from './dom';
import { exFigure } from './figure';
import { icon } from './icons';
import { empty, head, menu, nav, row, undoable } from './shell';
import { LIB, trainScreen } from './train';

const isHold = (ex: string) => EX[ex]!.detect.kind === 'hold';
const about = (r: Routine) => {
  const items = routineItems(state, r);
  return `${items.length} ${items.length === 1 ? 'exercício' : 'exercícios'}, cerca de ${planMinutes(items, false, state.settings.restSec)} min`;
};

/** Em Treino, Começar: a lista e o botão para criar. */
export const ownList = () => menu([
  ...(state.routines ?? []).map((r) => row({ ic: 'dumbbell', href: `#/train/own/${r.id}`, title: esc(r.name), sub: about(r) })),
  row({ ic: 'plus', href: '#/train/own/new', title: 'Criar um treino', sub: 'Com os exercícios que quiseres' }),
]);

function begin(r: Routine) {
  primeAudio();
  const go = () => (location.hash = `#/session/custom/${r.id}`);
  if (!state.settings.warmup) return go();
  void import('../pose/camera').then(({ getLandmarker }) => getLandmarker(state.settings.model)).catch(() => {});
  void import('./warmup').then(({ runWarmup }) => runWarmup('custom', go));
}

export function ownScreen(id: string) {
  const r = state.routines?.find((x) => x.id === id);
  if (!r && id !== 'new') return void location.replace('#/train');
  const items = r ? routineItems(state, r) : [], sets = items.reduce((a, i) => a + i.sets, 0);
  const step = (what: string, i: number, v: string, label: string, less: boolean, more: boolean) =>
    `<div class="own-step"><small>${label}</small><button data-action="${what}" data-i="${i}" data-d="-1" aria-label="Menos ${label}" ${less ? '' : 'disabled'}>−</button><b>${v}</b><button data-action="${what}" data-i="${i}" data-d="1" aria-label="Mais ${label}" ${more ? '' : 'disabled'}>+</button></div>`;
  app.innerHTML = `<main class="screen">${head({ title: r ? esc(r.name) : 'Novo treino', back: ['#/train', 'Treino'] })}
    ${r ? `<button class="btn primary" data-action="go">${icon('play', 20)} Começar</button>
    <label class="field">Nome<input id="ownName" maxlength="30" autocomplete="off" value="${esc(r.name)}"></label>` : ''}
    ${items.map((it, i) => {
      const e = EX[it.ex]!, own = r!.items[i]!.target !== undefined;
      return `<article class="card own-ex"><div class="own-top">${exFigure(e, 'tiny')}<div><b>${e.name}</b><small class="muted">${own ? 'Alvo escolhido por ti' : 'Alvo escolhido pelo teu nível'}</small></div>
        ${i ? `<button class="own-ic up" data-action="up" data-i="${i}" aria-label="Pôr ${e.name} mais cedo">${icon('chevron')}</button>` : ''}<button class="own-ic" data-action="drop" data-i="${i}" aria-label="Tirar ${e.name}">${icon('close')}</button></div>
        <div class="own-steps">${step('sets', i, String(it.sets), 'séries', it.sets > 1, it.sets < 8)}${step('target', i, it.hold ? fmtTime(it.target) : String(it.target), it.hold ? 'tempo' : 'reps', it.target > (it.hold ? 5 : 1), it.target < (it.hold ? 300 : 100))}</div>
        ${own ? `<button class="btn text" data-action="auto" data-i="${i}">Voltar ao alvo automático</button>` : ''}</article>`;
    }).join('') || empty('dumbbell', 'Escolhe os exercícios', 'Depois acertas as séries e as reps de cada um.')}
    <button class="btn ${r ? 'secondary' : 'primary'}" data-action="add">${icon('plus', 18)} ${r ? 'Juntar ou tirar exercícios' : 'Escolher exercícios'}</button>
    ${r ? `<p class="muted small">${sets >= 6 ? 'Conta como treino do dia.' : 'Com 6 séries ou mais, conta como treino do dia.'} Os minutos contam sempre.</p>
      <button class="btn text danger" data-action="del">Apagar este treino</button>` : ''}
  </main>${nav('#/train')}`;

  if (!r) pick(null);
  const redraw = () => ownScreen(r!.id), at = (el: HTMLElement) => r!.items[Number(el.dataset.i)]!;
  const keep = () => {
    const y = window.scrollY;
    save();
    redraw();
    window.scrollTo(0, y);
  };
  const name = document.querySelector<HTMLInputElement>('#ownName');
  if (name)
    name.onchange = () => {
      r!.name = name.value.trim() || r!.name;
      keep();
    };
  bind(app, {
    add: () => pick(r ?? null),
    go: () => begin(r!),
    sets: (el) => {
      const it = at(el);
      it.sets = Math.max(1, Math.min(8, it.sets + Number(el.dataset.d)));
      keep();
    },
    target: (el) => {
      const it = at(el), hold = isHold(it.ex), d = Number(el.dataset.d) * (hold ? 5 : 1);
      it.target = Math.max(hold ? 5 : 1, Math.min(hold ? 300 : 100, (it.target ?? autoTarget(state, it.ex)) + d));
      keep();
    },
    auto: (el) => {
      delete at(el).target;
      keep();
    },
    up: (el) => {
      const i = Number(el.dataset.i);
      r!.items.splice(i - 1, 0, ...r!.items.splice(i, 1));
      keep();
    },
    drop: (el) => {
      if (r!.items.length === 1) return remove(r!);
      undoable('Exercício tirado', ['routines'], () => void r!.items.splice(Number(el.dataset.i), 1), redraw);
    },
    del: () => remove(r!),
  });
}

function remove(r: Routine) {
  location.replace('#/train');
  window.addEventListener('hashchange', () => setTimeout(() => undoable('Treino apagado', ['routines'], () => (state.routines = state.routines!.filter((x) => x.id !== r.id)), () => trainScreen())), { once: true });
}

/** Folha com todos os exercícios: toca-se para juntar ou tirar. */
function pick(r: Routine | null) {
  const chosen = r?.items.map((i) => i.ex) ?? [];
  const groups = LIB.filter(([g]) => g !== 'Halteres' || state.profile?.dumbbells);
  const m = modal(`<h2>Escolhe os exercícios</h2><div class="own-pick">${groups.map(([g, ids]) => `<h4>${g}</h4><div class="chips">${ids.map((id) => `<button class="chip-btn ${chosen.includes(id) ? 'on' : ''}" data-ex="${id}" aria-pressed="${chosen.includes(id)}">${EX[id]!.name}</button>`).join('')}</div>`).join('')}</div>
    <div class="own-done"><button class="btn primary" id="ownOk"></button></div>`);
  const ok = $<HTMLButtonElement>('#ownOk', m.el);
  const label = () => {
    ok.disabled = !chosen.length;
    ok.textContent = chosen.length ? `Usar ${chosen.length} ${chosen.length === 1 ? 'exercício' : 'exercícios'}` : 'Escolhe pelo menos um';
  };
  label();
  m.el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-ex]');
    if (!b) return;
    const id = b.dataset.ex!, i = chosen.indexOf(id);
    if (i < 0) chosen.push(id);
    else chosen.splice(i, 1);
    b.classList.toggle('on', i < 0);
    b.setAttribute('aria-pressed', String(i < 0));
    label();
  });
  ok.onclick = () => {
    m.close();
    const items = chosen.map((ex) => r?.items.find((x) => x.ex === ex) ?? { ex, sets: 3 });
    if (r) {
      r.items = items;
      save();
      return ownScreen(r.id);
    }
    const all = (state.routines ??= []), names = new Set(all.map((x) => x.name));
    let n = all.length + 1;
    while (names.has(`O meu treino ${n}`)) n++;
    const made: Routine = { id: Date.now().toString(36), name: `O meu treino ${n}`, items };
    all.push(made);
    save();
    location.replace(`#/train/own/${made.id}`);
  };
}
