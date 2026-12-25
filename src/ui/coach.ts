// Cartões do treinador no ecrã Hoje: manhã (sono em 2 toques), proteína sem pesar, notas do plano e dores.
import { coach, dayKey, dayOf } from '../data/plan';
import { FOOD, searchFoods } from '../data/foods';
import { targets } from '../game/body';
import { save, state } from '../store';
import type { PainArea } from '../types';
import { addNap, fmtHours, removeNap, sleepHours } from '../game/sleep';
import { $, modal, toast } from './dom';
import { icon } from './icons';

const today = () => dayKey(new Date());

// ---------------------------------------------------------------- sono e recuperação
const FEEL = ['Cansado', 'Normal', 'Com energia'] as const;

/** 0 a 100: sono (50), sensação (20), músculos recuperados (30, menos se treinou ontem). */
export function recoveryScore(now = new Date()) {
  const sl = state.sleep.find((x) => x.date === dayKey(now));
  if (!sl) return null;
  const sleepPts = Math.max(0, Math.min(50, (((sleepHours(state, sl.date) ?? sl.h) - 4) / 4) * 50));
  const feelPts = sl.feel * 10;
  const y = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const trainedYesterday = state.history.some((h) => h.complete && dayOf(h.date) === y) || state.checkins.includes(y);
  const pain = state.pain.find((x) => x.date === dayKey(now))?.areas.length ?? 0;
  return Math.round(sleepPts + feelPts + (trainedYesterday ? 18 : 30) - pain * 10);
}

export function morningCard() {
  const sl = state.sleep.find((x) => x.date === today());
  const hour = new Date().getHours();
  if (sl) {
    const r = recoveryScore()!;
    const tone = r >= 75 ? 'Dia para puxar' : r >= 50 ? 'Dia normal' : 'Dia leve';
    return `<section class="morning done"><div><small class="muted">Recuperação de hoje</small><b class="score ${r >= 75 ? 'ok' : r >= 50 ? '' : 'low'}">${r}</b></div>
      <div><b>${tone}</b><small class="muted">${fmtHours(sleepHours(state, sl.date) ?? sl.h)} de sono · ${FEEL[sl.feel]}</small></div></section>`;
  }
  if (hour >= 15) return '';
  const pending = Number(sessionStorage.getItem('bombado.sleepH') || 0);
  return `<section class="morning"><b>Bom dia. ${pending ? 'E como te sentes?' : 'Quantas horas dormiste?'}</b>
    <div class="chips">${pending
      ? FEEL.map((f, i) => `<button class="chip-btn" data-action="feel" data-v="${i}">${f}</button>`).join('')
      : [5, 6, 7, 8, 9].map((h) => `<button class="chip-btn" data-action="sleepH" data-v="${h}">${h === 9 ? '9+' : h} h</button>`).join('')}</div></section>`;
}

/** Sonecas de hoje: cada uma soma ao sono do dia. */
export function napsRow() {
  const naps = state.naps?.[today()] ?? [];
  return `<div class="naps">${naps.map((m, i) => `<button class="chip-btn on" data-action="napDel" data-i="${i}" aria-label="Apagar soneca de ${m} min">${m} min ✕</button>`).join('')}
    <button class="chip-btn" data-action="nap">${icon('plus', 16)} Soneca</button></div>`;
}

function askNap(done: () => void) {
  const m = modal(`<h2>Quanto durou a soneca?</h2><p class="muted">Soma ao sono de hoje e à recuperação.</p>
    <div class="chips">${[10, 20, 30, 45, 60, 90].map((v) => `<button class="chip-btn" data-nap="${v}">${v < 60 ? `${v} min` : v === 60 ? '1 h' : '1 h 30'}</button>`).join('')}</div>
    <div class="rate"><input id="napMin" type="number" inputmode="numeric" min="1" max="300" placeholder="Outra" aria-label="Minutos"><span>min</span><button class="btn secondary" id="napOk">Guardar</button></div>`);
  const put = (v: number) => {
    if (!addNap(state, v)) return toast('Escreve entre 1 e 300 minutos');
    save();
    m.close();
    toast(`Soneca de ${Math.round(v)} min somada ao sono de hoje`);
    done();
  };
  m.el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-nap]');
    if (b) put(Number(b.dataset.nap));
  });
  $('#napOk', m.el).onclick = () => put(Number($<HTMLInputElement>('#napMin', m.el).value));
}

// ---------------------------------------------------------------- comida sem pesar
/** Lanches de um toque até à 1.5: ficam para os dias já registados. */
const SNACKS: { id: string; name: string; g: number }[] = [
  { id: 'iog', name: 'Iogurte grego / skyr', g: 15 },
  { id: 'ovos', name: '2 ovos', g: 13 },
  { id: 'atum', name: 'Lata de atum', g: 20 },
  { id: 'queijo', name: 'Queijo fresco', g: 12 },
  { id: 'aveia', name: 'Aveia com leite', g: 14 },
  { id: 'leite', name: 'Copo de leite', g: 7 },
  { id: 'pao', name: 'Pão com fiambre de peru', g: 10 },
  { id: 'grao', name: 'Grão ou feijão', g: 9 },
];
const MEAL_G = [18, 30, 42], MEAL_KCAL = [400, 650, 950];
const MEALS = ['Almoço', 'Jantar'];

export const proteinGoal = () => targets(state).protein;
/** Proteína e calorias do dia: refeições a olho, alimentos da lista e lanches de versões antigas. */
export function eaten(k = today()) {
  const f = state.food[k];
  let g = 0, kcal = 0;
  for (const id of f?.snacks ?? []) g += SNACKS.find((s) => s.id === id)?.g ?? 0;
  for (const m of f?.meals ?? []) if (m != null) (g += MEAL_G[m]!), (kcal += MEAL_KCAL[m]!);
  for (const i of f?.items ?? []) (g += (FOOD[i.id]?.g ?? 0) * i.n), (kcal += (FOOD[i.id]?.kcal ?? 0) * i.n);
  return { g: Math.round(g), kcal: Math.round(kcal / 10) * 10 };
}
export const proteinToday = (k = today()) => eaten(k).g;
const portions = (n: number) => (n === 0.5 ? 'meia' : String(n).replace('.', ','));

export function proteinCard() {
  const k = today();
  const f = state.food[k] ?? { snacks: [], meals: [] };
  const { g, kcal } = eaten(k), t = targets(state), goal = t.protein;
  const items = f.items ?? [];
  // Os que mais usa ficam a um toque.
  const used = new Map<string, number>();
  for (const d of Object.values(state.food)) for (const i of d.items ?? []) used.set(i.id, (used.get(i.id) ?? 0) + 1);
  const quick = [...new Set([...[...used].sort((a, b) => b[1] - a[1]).map(([id]) => id), 'skyr', 'ovos', 'atum', 'leite', 'frango', 'queijof'])].filter((id) => FOOD[id]).slice(0, 6);
  return `<section class="card protein">
    <div class="row-between"><b class="big">${g} g</b><span class="muted">meta ${goal} g</span></div>
    <div class="qbar"><i style="width:${Math.min(100, (g / goal) * 100)}%"></i></div>
    ${kcal ? `<small class="muted">Cerca de ${kcal} kcal${t.kcal ? ` de ${t.kcal}` : ''}</small>` : ''}
    ${items.map((i, n) => (FOOD[i.id] ? `<div class="food-row"><span>${FOOD[i.id]!.name}<small class="muted">${portions(i.n)} × ${FOOD[i.id]!.portion} · ${Math.round(FOOD[i.id]!.g * i.n)} g</small></span><button class="btn secondary" data-action="foodLess" data-i="${n}" aria-label="Menos ${FOOD[i.id]!.name}">−</button><button class="btn secondary" data-action="foodMore" data-i="${n}" aria-label="Mais ${FOOD[i.id]!.name}">+</button></div>` : '')).join('')}
    <div class="chips">${quick.map((id) => `<button class="chip-btn" data-action="foodAdd" data-id="${id}">+ ${FOOD[id]!.name}</button>`).join('')}</div>
    <button class="btn secondary" data-action="foodList">${icon('plus', 18)} Procurar alimento</button>
    <small class="muted">Refeições da avó, se preferires a olho</small>
    ${MEALS.map((m, i) => `<div class="meal"><span>${m}</span>${['Pouco', 'Normal', 'Muito'].map((l, v) => `<button class="chip-btn ${f.meals[i] === v ? 'on' : ''}" data-action="meal" data-i="${i}" data-v="${v}">${l}</button>`).join('')}</div>`).join('')}
    ${g < goal * 0.6 && new Date().getHours() >= 17 ? `<p class="small">Faltam ${goal - g} g: um skyr e uma lata de atum ajudam muito.</p>` : ''}
  </section>`;
}

/** Soma (ou tira) porções de um alimento ao dia de hoje. */
function addFood(id: string, n: number) {
  const f = (state.food[today()] ??= { snacks: [], meals: [] });
  const items = f.items ?? [];
  const it = items.find((x) => x.id === id);
  if (it) it.n = Math.round((it.n + n) * 2) / 2;
  else if (n > 0) items.push({ id, n });
  f.items = items.filter((x) => x.n > 0);
  pruneFood();
  save();
}

function foodSheet(done: () => void) {
  let n = 1;
  const m = modal(`<h2>O que comeste?</h2>
    <label class="field"><input id="fq" type="search" placeholder="Procurar" aria-label="Procurar alimento" autocomplete="off"></label>
    <div class="seg three" id="fn">${[0.5, 1, 2].map((v) => `<button class="${v === 1 ? 'on' : ''}" data-n="${v}">${v === 0.5 ? 'Meia porção' : v === 1 ? '1 porção' : '2 porções'}</button>`).join('')}</div>
    <div class="food-list" id="fl"></div><button class="btn primary" data-close>Pronto</button>`, done);
  const draw = () => {
    let group = '';
    const l = searchFoods($<HTMLInputElement>('#fq', m.el).value);
    $('#fl', m.el).innerHTML = l.map((f) => `${f.group !== group ? `<h3>${(group = f.group)}</h3>` : ''}<button class="food-item" data-f="${f.id}"><span>${f.name}<small class="muted">${f.portion}</small></span><b>${f.g} g</b></button>`).join('') || '<p class="muted">Não tenho esse alimento. Escolhe o mais parecido, ou marca a refeição a olho.</p>';
  };
  $('#fq', m.el).oninput = draw;
  m.el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const p = t.closest<HTMLElement>('[data-n]'), f = t.closest<HTMLElement>('[data-f]');
    if (p) {
      n = Number(p.dataset.n);
      for (const b of m.el.querySelectorAll('[data-n]')) b.classList.toggle('on', b === p);
    }
    if (f) {
      addFood(f.dataset.f!, n);
      f.classList.add('added');
      toast(`${FOOD[f.dataset.f!]!.name}: +${Math.round(FOOD[f.dataset.f!]!.g * n)} g de proteína`, 1600);
    }
  });
  draw();
}

// ---------------------------------------------------------------- notas do treinador e dores
export function coachNotes() {
  const c = coach(state);
  return c.notes.length ? `<ul class="coach-notes">${c.notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : '';
}

const AREAS: PainArea[] = ['ombros', 'pulsos', 'costas', 'joelhos'];
export function painChips() {
  const cur = state.pain.find((x) => x.date === today())?.areas ?? [];
  return `<div class="pain"><small class="muted">Dói alguma coisa hoje? A app troca os exercícios.</small>
    <div class="chips">${AREAS.map((a) => `<button class="chip-btn ${cur.includes(a) ? 'on warn' : ''}" data-action="pain" data-a="${a}">${a}</button>`).join('')}</div></div>`;
}

/** Ações dos cartões acima (juntar ao bind do ecrã). */
export const coachActions = (rerender: () => void) => ({
  sleepH: (el: HTMLElement) => {
    sessionStorage.setItem('bombado.sleepH', el.dataset.v!);
    rerender();
  },
  feel: (el: HTMLElement) => {
    const h = Number(sessionStorage.getItem('bombado.sleepH') || 7);
    sessionStorage.removeItem('bombado.sleepH');
    state.sleep = state.sleep.filter((x) => x.date !== today()).concat({ date: today(), h, feel: Number(el.dataset.v) as 0 | 1 | 2 }).slice(-90);
    save();
    rerender();
  },
  nap: () => askNap(rerender),
  napDel: (el: HTMLElement) => {
    removeNap(state, Number(el.dataset.i));
    save();
    rerender();
  },
  meal: (el: HTMLElement) => {
    const f = (state.food[today()] ??= { snacks: [], meals: [] });
    const i = Number(el.dataset.i), v = Number(el.dataset.v) as 0 | 1 | 2;
    f.meals = MEALS.map((_, j) => (j !== i ? (f.meals[j] ?? null) : f.meals[i] === v ? null : v));
    pruneFood();
    save();
    rerender();
  },
  foodAdd: (el: HTMLElement) => {
    addFood(el.dataset.id!, 1);
    rerender();
  },
  foodMore: (el: HTMLElement) => {
    addFood(state.food[today()]!.items![Number(el.dataset.i)]!.id, 0.5);
    rerender();
  },
  foodLess: (el: HTMLElement) => {
    addFood(state.food[today()]!.items![Number(el.dataset.i)]!.id, -0.5);
    rerender();
  },
  foodList: () => foodSheet(rerender),
  pain: (el: HTMLElement) => {
    const a = el.dataset.a as PainArea;
    const cur = state.pain.find((x) => x.date === today())?.areas ?? [];
    const areas = cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a];
    state.pain = state.pain.filter((x) => x.date !== today()).concat(areas.length ? [{ date: today(), areas }] : []).slice(-60);
    save();
    rerender();
  },
});

/** Guarda só os últimos 60 dias de comida. */
function pruneFood() {
  const keys = Object.keys(state.food).sort();
  for (const k of keys.slice(0, -60)) delete state.food[k];
}
