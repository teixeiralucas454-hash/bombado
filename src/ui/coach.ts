// Cartões do treinador no ecrã Hoje: manhã (sono em 2 toques), proteína sem pesar, notas do plano e dores.
import { coach, dayKey, dayOf } from '../data/plan';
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

// ---------------------------------------------------------------- proteína sem pesar
export const SNACKS: { id: string; name: string; g: number }[] = [
  { id: 'iog', name: 'Iogurte grego / skyr', g: 15 },
  { id: 'ovos', name: '2 ovos', g: 13 },
  { id: 'atum', name: 'Lata de atum', g: 20 },
  { id: 'queijo', name: 'Queijo fresco', g: 12 },
  { id: 'aveia', name: 'Aveia com leite', g: 14 },
  { id: 'leite', name: 'Copo de leite', g: 7 },
  { id: 'pao', name: 'Pão com fiambre de peru', g: 10 },
  { id: 'grao', name: 'Grão ou feijão', g: 9 },
];
const MEAL_G = [18, 30, 42];
const MEALS = ['Almoço', 'Jantar'];

export const proteinGoal = () => Math.round((state.profile?.weightKg ?? 80) * 1.8 / 5) * 5;
export function proteinToday(k = today()) {
  const f = state.food[k];
  if (!f) return 0;
  return f.snacks.reduce((a, id) => a + (SNACKS.find((s) => s.id === id)?.g ?? 0), 0) + f.meals.reduce<number>((a, m) => a + (m == null ? 0 : MEAL_G[m]!), 0);
}

export function proteinCard() {
  const k = today();
  const f = state.food[k] ?? { snacks: [], meals: [] };
  const g = proteinToday(k), goal = proteinGoal();
  const trained = state.history.some((h) => dayOf(h.date) === k);
  const post = trained ? SNACKS.find((s) => !f.snacks.includes(s.id) && s.g >= 12) : null;
  return `<section class="card protein">
    <div class="row-between"><b class="big">${g} g</b><span class="muted">meta ${goal} g</span></div>
    <div class="qbar"><i style="width:${Math.min(100, (g / goal) * 100)}%"></i></div>
    <small class="muted">Refeições da avó: quanto comeste?</small>
    ${MEALS.map((m, i) => `<div class="meal"><span>${m}</span>${['Pouco', 'Normal', 'Muito'].map((l, v) => `<button class="chip-btn ${f.meals[i] === v ? 'on' : ''}" data-action="meal" data-i="${i}" data-v="${v}">${l}</button>`).join('')}</div>`).join('')}
    <small class="muted">Lanches (toca no que comeste)</small>
    <div class="chips">${SNACKS.map((s) => `<button class="chip-btn ${f.snacks.includes(s.id) ? 'on' : ''}" data-action="snackFood" data-id="${s.id}">${s.name}</button>`).join('')}</div>
    ${post ? `<p class="small">Pós-treino: <b>${post.name.toLowerCase()}</b> (+${post.g} g).</p>` : g < goal * 0.6 && new Date().getHours() >= 17 ? `<p class="small">Faltam ${goal - g} g: um iogurte grego e uma lata de atum resolvem.</p>` : ''}
    <details class="small"><summary>Lista de compras da semana</summary><p>12 ovos · 6 iogurtes gregos ou skyr · 4 latas de atum · 2 queijos frescos · 1 kg de aveia · 6 L de leite · 1 frasco de grão. Dá ~40 g de proteína por dia além das refeições.</p></details>
  </section>`;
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
  snackFood: (el: HTMLElement) => {
    const f = (state.food[today()] ??= { snacks: [], meals: [] });
    const id = el.dataset.id!;
    f.snacks = f.snacks.includes(id) ? f.snacks.filter((x) => x !== id) : [...f.snacks, id];
    pruneFood();
    save();
    rerender();
  },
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
