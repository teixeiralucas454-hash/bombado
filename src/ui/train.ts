// Treino: começar, exercícios, níveis, dias e material, férias e pausas.
import { EX } from '../data/exercises';
import { buildWorkout, coach, dropPack, kgText, initialSlots, todayKind, WORKOUTS } from '../data/plan';
import { weakPoint } from '../game/body';
import { canChangeAt, stampChange } from '../game/extras';
import { primeAudio } from '../game/fx';
import { awayNext, awayNow, daysBetween, endAway, freeDay, setAway } from '../game/records';
import { challengeBest } from '../game/stats';
import { GROUPS, recovery } from '../game/recovery';
import { pairs, planMinutes } from '../game/sequence';
import { save, state } from '../store';
import type { PainArea, Profile, WorkoutKind } from '../types';
import { $, app, bind, esc, fmtTime, toast } from './dom';
import { exFigure } from './figure';
import { ownList } from './own';
import { icon } from './icons';
import { lockLine, watchLocks } from './lock';
import { isAndroidApp } from '../native/blocker';
import { choose, empty, getOrigin, head, menu, monthGrid, nav, row, shift, shortDay, today, undoable } from './shell';

export const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const dayNames = () => WEEK_ORDER.filter((d) => state.profile?.days.includes(d)).map((d) => DAYS[d]).join(', ') || 'nenhum dia';

const DISC = ['k-push', 'k-pull', 'k-legs', 'k-mobility', 'k-gym'];
export const LIB: [string, string[]][] = [
  ['Empurrar', ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup', 'pike-pushup', 'bench-dip', 'plank']],
  ['Puxar, na barra da porta', ['pullup-negative', 'chinup', 'pullup', 'dead-hang', 'hanging-knee-raise', 'leg-raise']],
  ['Pernas', ['squat', 'bulgarian-squat', 'lunge', 'glute-bridge', 'wall-sit']],
  ['Mobilidade', ['deep-squat', 'hip-flexor', 'doorway-stretch']],
  ['Halteres', ['goblet-squat', 'db-row', 'db-curl', 'db-press', 'rdl']],
];

/** Desafio de 1 minuto: os exercícios que se fazem depressa e que a câmara conta bem de frente. */
export const CHALLENGES = ['pushup', 'squat', 'pullup', 'lunge', 'bench-dip'];
async function challenge() {
  const ex = await choose('Desafio de 1 minuto', 'Quantas reps fazes em 60 segundos? Podes parar e voltar. Todas dão minutos.', CHALLENGES.map((id) => {
    const best = challengeBest(state.history, id);
    return [id, `${EX[id]!.name}${best ? ` · recorde ${best}` : ''}`, 'secondary'];
  }));
  if (!ex) return;
  primeAudio();
  location.hash = `#/session/challenge/${ex}`;
}

function start() {
  const kind = todayKind(state), weak = weakPoint(state), a = awayNow(state), next = awayNext(state);
  const link = (k: WorkoutKind, ic: string, t: string, s: string) => `<a class="card start-tile" href="#/workout/${k}"><b>${icon(ic, 18)} ${t}</b><small class="muted">${s}</small></a>`;
  const tile = (attr: string, ic: string, t: string, s: string) => `<button class="card start-tile" ${attr}><b>${icon(ic, 18)} ${t}</b><small class="muted">${s}</small></button>`;
  const r = recovery(state);
  const one = buildWorkout('snack', state)[0];
  return `<a class="next-up k-${kind}" href="#/workout/${kind}"><span><small>O próximo do plano</small><b>${WORKOUTS[kind].short}</b><small>${WORKOUTS[kind].name}</small></span>${icon('chevron')}</a>
    <h3>Outros treinos</h3>
    <section class="starts four">${link('quick', 'timer', '15 min', 'corpo inteiro')}${tile('data-action="snack"', 'bolt', '5 min', one ? `${one.target} ${EX[one.ex]!.name.toLowerCase()}` : 'uma série')}${tile('data-action="challenge"', 'trophy', '1 min', 'desafio de reps')}${link('mobility', 'stretch', 'Mobilidade', 'soltar o corpo')}</section>
    <h3>Os teus treinos</h3>${ownList()}
    <h3>O teu plano</h3>
    ${menu([
      row({ ic: 'calendar', href: '#/train/plan', title: 'Dias e material', sub: dayNames() }),
      row({ ic: 'sun', href: '#/train/pause', title: 'Férias e pausas', sub: a ? `${a.why === 'ferias' ? 'De férias' : 'Doente'} até ${shortDay(a.until)}` : next ? `Marcadas para ${shortDay(next.from!)}` : 'Nada marcado' }),
      row({ ic: 'body', href: '#/body/tape', title: `Mais séries para ${weak.label}`, sub: weak.from === 'fita' ? 'É o mais atrasado nas tuas medidas' : weak.from === 'foto' ? 'É o mais atrasado na última foto' : 'Mede-te e a app escolhe o teu ponto fraco' }),
    ])}
    ${state.history.some((h) => h.complete) ? `<h3>Recuperação muscular</h3><section class="card recovery">${r.map((g) => `<div class="rec ${g.kind === kind || kind === 'full' || kind === 'quick' ? 'rec-now' : ''}"><span>${g.group}</span><div class="qbar"><i class="${g.pct >= 1 ? 'ok' : g.pct > 0.5 ? 'mid' : 'low'}" style="width:${(g.pct * 100).toFixed(0)}%"></i></div><small>${g.pct >= 1 ? 'Pronto' : `${Math.round(g.pct * 100)}%`}</small></div>`).join('')}
      <small class="muted">${kind === 'push' || kind === 'pull' || kind === 'legs' ? `O próximo treino usa ${GROUPS[kind].join(', ')}.` : 'O próximo treino usa o corpo todo.'}</small></section>` : ''}`;
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let query = ''; // a procura mantém-se ao voltar da página de um exercício
function library(q: string) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const out = LIB.map(([g, ids], gi) => {
    const hit = ids.filter((id) => words.every((w) => plain(`${EX[id]!.name} ${EX[id]!.muscles} ${g}`).includes(w)));
    return hit.length ? `<h3 class="exh ${DISC[gi]}">${g}</h3>${hit.map((id) => {
      const e = EX[id]!, best = state.bests[id];
      return `<div class="card ex"><a class="ex-open" href="#/train/ex/${id}">${exFigure(e, 'tiny')}<span>${e.name}<small class="muted">${best ? `Recorde: ${e.detect.kind === 'hold' ? fmtTime(best) : best}` : e.muscles}</small></span></a><a class="ex-go" href="#/session/free/${id}" aria-label="Fazer ${e.name} agora">${icon('play', 18)}</a></div>`;
    }).join('')}` : '';
  }).join('');
  return out || empty('dumbbell', 'Nenhum exercício', 'Procura pelo nome ou pelo músculo, por exemplo "peito".');
}

/** Escadas de progressão: o que já dominas, onde estás e o que vem a seguir. */
function levels() {
  const paths = Object.values(WORKOUTS).flatMap((w) => w.slots.filter((d) => d.chain.length > 1)).filter((d, i, all) => all.findIndex((x) => x.chain.join() === d.chain.join()) === i);
  return `<p class="muted">Quando fazes todas as séries no alvo máximo, a app sobe-te de exercício sozinha.</p>${paths.map((d) => {
    const st = state.slots[d.id] ?? { idx: 0, target: 0 }, max = EX[d.chain[st.idx]!]!.range[1];
    return `<section class="card path">${d.chain.map((id, i) => {
      const e = EX[id]!, cls = i < st.idx ? 'got' : i === st.idx ? 'cur' : 'lock';
      return `<div class="node ${cls}">${exFigure(e, 'tiny')}<small>${e.name}</small>${i < st.idx ? `<em>${icon('check', 12)} dominado</em>` : i > st.idx ? `<em>${icon('lock', 14)}</em>` : d.chain[i + 1] ? `<div class="qbar"><i style="width:${(Math.min(1, st.target / max) * 100).toFixed(0)}%"></i></div><em>${st.target} de ${max}</em>` : `<em>${st.kg ? `mochila, ${kgText(st.kg)}` : 'nível máximo'}</em>`}</div>`;
    }).join('<span class="arrow">›</span>')}</section>`;
  }).join('')}`;
}

export function trainScreen(tab = '') {
  if (tab === 'plan') return planScreen();
  if (tab === 'pause') return pauseScreen();
  const lib = tab === 'exercises', lev = tab === 'levels';
  app.innerHTML = `<main class="screen">${head({ title: 'Treino', tabs: [['#/train', 'Começar', !lib && !lev], ['#/train/exercises', 'Exercícios', lib], ['#/train/levels', 'Níveis', lev]] })}
    ${lib ? `<label class="search">${icon('search')}<input id="exq" type="search" placeholder="Nome ou músculo" aria-label="Procurar exercício" autocomplete="off" value="${esc(query)}"></label><div id="lib">${library(query)}</div>` : lev ? levels() : start()}
  </main>${nav('#/train')}`;
  const q = document.querySelector<HTMLInputElement>('#exq');
  if (q) q.oninput = () => ($('#lib').innerHTML = library((query = q.value)));
  bind(app, {
    challenge,
    snack: () => {
      primeAudio();
      location.hash = '#/session/snack';
    },
  });
}

// ---------------------------------------------------------------- dias e material
/** Os campos do plano: iguais nas boas-vindas e na edição. */
export function planFields(p: Profile | null) {
  const chips = (name: string, sel: number[]) => WEEK_ORDER.map((d) => `<label class="chip"><input type="checkbox" name="${name}" value="${d}" ${sel.includes(d) ? 'checked' : ''}><span>${DAYS[d]}</span></label>`).join('');
  return `<div class="field"><span>Dias de treino em casa</span><div class="chips">${chips('days', p?.days ?? [1, 2, 3, 4, 5])}</div></div>
    <div class="field"><span>Dias em que às vezes vais ao ginásio</span><div class="chips">${chips('gym', p?.gymDays ?? [6, 0])}</div></div>
    <label class="field">Tipo de plano<select name="split">
      <option value="auto" ${!p?.split ? 'selected' : ''}>Automático, pelos dias escolhidos</option>
      <option value="weekend" ${p?.split === 'weekend' ? 'selected' : ''}>Corpo inteiro, e treino rápido nos outros dias</option>
      <option value="ppl" ${p?.split === 'ppl' ? 'selected' : ''}>Empurrar, puxar e pernas (3 ou mais dias)</option></select></label>
    <label class="toggle"><input type="checkbox" name="holidays" ${p?.holidays !== false ? 'checked' : ''}><span>Feriados contam como dia de treino</span></label>
    <label class="toggle"><input type="checkbox" name="dumbbells" ${p?.dumbbells ? 'checked' : ''}><span>Tenho halteres</span></label>
    <label class="toggle"><input type="checkbox" name="pack" ${p?.pack !== false ? 'checked' : ''}><span>Juntar peso numa mochila quando ficar fácil</span></label>`;
}
export function readPlan(f: FormData) {
  const nums = (k: string) => f.getAll(k).map(Number);
  return { days: nums('days'), gymDays: nums('gym'), dumbbells: f.get('dumbbells') === 'on', split: f.get('split') === 'auto' ? undefined : (f.get('split') as Profile['split']), holidays: f.get('holidays') === 'on', pack: f.get('pack') === 'on' };
}

function planScreen() {
  const p = state.profile!;
  app.innerHTML = `<main class="screen">${head({ title: 'Dias e material', back: ['#/train', 'Treino'] })}
    <form id="plan">${planFields(p)}
      <h3>Sobre ti</h3>
      <label class="field">Nome<input name="name" required maxlength="20" value="${esc(p.name)}" autocomplete="given-name"></label>
      <div class="row2f"><label class="field">Altura (cm)<input name="h" type="number" inputmode="numeric" min="120" max="230" value="${p.heightCm ?? ''}"></label>
      <label class="field">Idade<input name="a" type="number" inputmode="numeric" min="12" max="99" value="${p.age ?? ''}"></label></div>
      <p class="muted small">A altura e a idade servem para a meta de calorias. O peso regista-se em Corpo.</p>
      <h3>Ponto de partida</h3>
      <div class="row2f"><label class="field">Flexões seguidas<input name="maxPush" type="number" inputmode="numeric" min="0" max="150" required value="${p.maxPush}"></label>
      <label class="field">Elevações seguidas<input name="maxPull" type="number" inputmode="numeric" min="0" max="60" required value="${p.maxPull}"></label></div>
      <p class="muted small">Mudar estes números recomeça os níveis dos exercícios a partir deles.</p>
      <button class="btn primary">Guardar</button></form></main>${nav('#/train')}`;
  $<HTMLFormElement>('#plan').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement), plan = readPlan(f);
    if (!plan.days.length) return toast('Escolhe pelo menos um dia de treino');
    const next: Profile = { ...p, ...plan, name: String(f.get('name')).trim() || p.name, heightCm: Number(f.get('h')) || undefined, age: Number(f.get('a')) || undefined, maxPush: Math.max(0, Number(f.get('maxPush')) || 0), maxPull: Math.max(0, Number(f.get('maxPull')) || 0) };
    if (next.maxPush !== p.maxPush || next.maxPull !== p.maxPull) {
      if ((await choose('Recomeçar os níveis?', 'Os exercícios e os alvos passam a sair dos novos números. O histórico e o XP ficam.', [['yes', 'Recomeçar', 'primary']])) !== 'yes') return;
      state.slots = { ...state.slots, ...initialSlots(next) };
    }
    state.profile = next;
    if (!next.pack) dropPack(state);
    save();
    toast('Plano guardado');
    location.replace('#/train');
  };
}

// ---------------------------------------------------------------- férias e pausas
let trip: { why: 'ferias' | 'doente'; from: string | null; until: string | null; block: boolean; month: [number, number] } | null = null;
function pauseScreen() {
  const t = today(), cur = state.away && state.away.until >= t ? state.away : null;
  const now = new Date();
  const d = (trip ??= { why: cur?.why ?? 'ferias', from: cur ? (cur.from ?? t) : null, until: cur?.until ?? null, block: !!cur?.block, month: [now.getFullYear(), now.getMonth()] });
  const n = d.from && d.until ? daysBetween(d.from, d.until).length : 0;
  const active = cur && (cur.from ?? '') <= t;
  const changed = !cur || cur.why !== d.why || (cur.from ?? t) !== d.from || cur.until !== d.until || (d.why === 'ferias' && !!cur.block !== d.block);
  // Abrir os reels já hoje é mudar o bloqueio: segue a regra das 24 h. Voltar a bloquear pode-se sempre.
  const frees = isAndroidApp() && d.why === 'ferias' && !d.block && !!d.from && d.from <= t && !freeDay(state);
  const shut = frees && !canChangeAt(state.settings.blockAt);
  app.innerHTML = `<main class="screen">${head({ title: 'Férias e pausas', back: ['#/train', 'Treino'] })}
    ${cur ? `<section class="card on-now"><b>${active ? (cur.why === 'ferias' ? 'Estás de férias' : 'Estás doente') : cur.why === 'ferias' ? 'Férias marcadas' : 'Pausa marcada'}</b><p class="muted">${active ? '' : `De ${shortDay(cur.from!)} `}${active ? 'Até' : 'a'} ${shortDay(cur.until)}</p><button class="btn secondary" data-action="end">${active ? 'Acabar hoje' : 'Desmarcar'}</button></section>` : ''}
    <div class="seg"><button class="${d.why === 'ferias' ? 'on' : ''}" data-action="why" data-v="ferias">Férias</button><button class="${d.why === 'doente' ? 'on' : ''}" data-action="why" data-v="doente">Doente</button></div>
    <section class="card"><div class="range"><div class="${d.from && !d.until ? '' : 'on'}"><small>Primeiro dia</small><b>${d.from ? shortDay(d.from) : 'Escolhe'}</b></div><div class="${d.from && !d.until ? 'on' : ''}"><small>Último dia</small><b>${d.until ? shortDay(d.until) : d.from ? 'Escolhe' : '–'}</b></div></div>
      ${monthGrid(...d.month, (k) => ({ off: k < shift(t, -14), cls: k === d.from || k === d.until ? 'edge' : d.from && d.until && k > d.from && k < d.until ? 'in' : '', label: k === d.from ? 'primeiro dia' : k === d.until ? 'último dia' : '' }))}</section>
    ${d.why === 'ferias' ? `<section class="group"><label class="toggle"><input type="checkbox" id="tripBlock" ${d.block ? 'checked' : ''}><span>Bloquear reels nestes dias</span></label>
      <p class="muted small">${d.block ? 'Em casa e sem minutos, os reels ficam bloqueados. À noite não.' : 'Reels livres de dia e de noite, sem gastar minutos.'}</p>${frees && n ? lockLine(state.settings.blockAt) : ''}</section>` : ''}
    <button class="btn primary" data-action="save" ${n && changed && !shut ? '' : 'disabled'}>${cur && n && cur.from === d.from && cur.until === d.until && cur.why === d.why ? 'Guardar' : n ? `${cur ? 'Mudar para' : 'Marcar'} ${n} ${n === 1 ? 'dia' : 'dias'}` : d.from ? 'Toca no último dia' : 'Toca no primeiro dia'}</button>
    <ul class="facts">${(d.why === 'ferias' ? ['A streak fica guardada.', 'Podes treinar na mesma, e os minutos contam.'] : ['A streak fica guardada e não há treino marcado.', 'Quando voltares, os alvos baixam um pouco.', 'O bloqueio de reels continua igual.']).map((x) => `<li>${x}</li>`).join('')}</ul>
  </main>${nav('#/train')}`;
  bind(app, {
    why: (el) => {
      d.why = el.dataset.v as 'ferias' | 'doente';
      pauseScreen();
    },
    save: () => {
      if (!d.from || !d.until) return;
      if (shut) return;
      if (!setAway(state, d.from, d.until, d.why, t, d.block)) return toast('O último dia já passou');
      if (frees) state.settings.blockAt = stampChange(state.settings.blockAt);
      save();
      trip = null;
      toast(d.from > t ? `Marcado a partir de ${shortDay(d.from)}` : d.why === 'ferias' ? 'Boas férias. A streak fica guardada.' : 'Descansa. A streak fica guardada.');
      location.replace('#/');
    },
    end: () => {
      trip = null;
      undoable(active ? 'Bem-vindo de volta' : 'Pausa desmarcada', ['away', 'usedShields'], () => endAway(state), () => ((trip = null), pauseScreen()));
    },
  });
  const box = document.getElementById('tripBlock') as HTMLInputElement | null;
  if (box) box.onchange = () => ((d.block = box.checked), pauseScreen());
  if (frees) watchLocks(app, pauseScreen);
  $('.cal').addEventListener('click', (e) => {
    const el = e.target as Element, mv = el.closest<HTMLElement>('[data-month]'), day = el.closest<HTMLElement>('[data-k]')?.dataset.k;
    if (mv) {
      const x = new Date(d.month[0], d.month[1] + Number(mv.dataset.month), 1);
      d.month = [x.getFullYear(), x.getMonth()];
    } else if (day) {
      // Primeiro toque: início. Segundo: fim. Um dia antes do início, ou um terceiro toque, recomeça.
      if (!d.from || d.until || day < d.from) (d.from = day), (d.until = null);
      else if (day < t) return toast('O último dia tem de ser hoje ou depois');
      else if (daysBetween(d.from, day).length > 120) return toast('No máximo 120 dias de cada vez');
      else d.until = day;
    } else return;
    pauseScreen();
  });
}
/** Entrar de novo no ecrã começa com o que está guardado. */
export const resetTrip = () => (trip = null);

// ---------------------------------------------------------------- antes do treino
const AREAS: PainArea[] = ['ombros', 'pulsos', 'costas', 'joelhos'];
export function workoutPreview(kind: WorkoutKind) {
  const w = WORKOUTS[kind], items = buildWorkout(kind, state), notes = coach(state, new Date(), kind).notes;
  const sore = state.pain.find((x) => x.date === today())?.areas ?? [];
  const light = kind === 'mobility' || kind === 'snack';
  const go = () => (location.hash = `#/session/${kind}`);
  const ps = light ? [] : pairs(items), alt = !!state.settings.alternate, saved = planMinutes(items, false, state.settings.restSec) - planMinutes(items, true, state.settings.restSec);
  const mate = (i: (typeof items)[number]) => (alt ? ps.find((p) => p.includes(i))?.find((x) => x !== i) : undefined);
  app.innerHTML = `<main class="screen">${head({ title: w.short, back: getOrigin() })}<p class="muted">${w.name}. ${items.length} exercícios, cerca de ${planMinutes(items, alt, state.settings.restSec)} min.</p>
    ${notes.length && !light ? `<ul class="coach-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
    ${light ? '' : `<h3>Dói alguma coisa hoje?</h3><div class="chips fill">${AREAS.map((a) => `<button class="chip-btn ${sore.includes(a) ? 'on warn' : ''}" data-action="pain" data-a="${a}">${a}</button>`).join('')}</div><p class="muted small">A app troca os exercícios que usam essa zona.</p>`}
    <h3>O que vais fazer</h3><div class="list-card">
    ${items.map((i) => {
      const e = EX[i.ex]!, m = mate(i);
      const more = [i.kg ? `com ${kgText(i.kg)}` : '', i.test ? '1.ª série ao máximo, é o teste do mês' : i.drop ? 'última série em drop set' : '', m ? `A alternar com ${EX[m.ex]!.name}` : ''].filter(Boolean).join(' · ');
      return `<a class="li" href="#/train/ex/${i.ex}"><span>${e.name}</span><small>${more || e.muscles}</small><b>${i.sets} × ${i.hold ? fmtTime(i.target) : i.target}</b></a>`;
    }).join('')}</div>
    ${ps.length ? `<label class="toggle"><input type="checkbox" id="alt" ${alt ? 'checked' : ''}> Alternar exercícios</label><p class="muted small">Uma série de cada, com metade do descanso, porque usam músculos diferentes. ${saved > 0 ? `Poupa cerca de ${saved} min. ` : ''}Tens de mudar o telemóvel de sítio mais vezes.</p>` : ''}
    <div class="sticky stack">${state.settings.warmup && kind !== 'mobility'
      ? '<button class="btn primary" data-action="warm">Aquecer 2 min e começar</button><button class="btn secondary" data-action="go">Começar sem aquecer</button>'
      : '<button class="btn primary" data-action="go">Começar</button>'}</div>
  </main>`;
  bind(app, {
    go: () => (primeAudio(), go()),
    warm: () => {
      primeAudio();
      // O modelo da câmara carrega durante o aquecimento, para o treino abrir logo.
      void import('../pose/camera').then(({ getLandmarker }) => getLandmarker(state.settings.model)).catch(() => {});
      void import('./warmup').then(({ runWarmup }) => runWarmup(kind, go));
    },
    pain: (el) => {
      const a = el.dataset.a as PainArea, areas = sore.includes(a) ? sore.filter((x) => x !== a) : [...sore, a];
      state.pain = state.pain.filter((x) => x.date !== today()).concat(areas.length ? [{ date: today(), areas }] : []).slice(-60);
      save();
      workoutPreview(kind);
    },
  });
  const sw = document.querySelector<HTMLInputElement>('#alt');
  if (sw)
    sw.onchange = () => {
      state.settings.alternate = sw.checked;
      save();
      workoutPreview(kind);
    };
  // Pré-carrega o modelo de pose enquanto se lê o plano: o treino arranca logo.
  const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 300));
  idle(() => void import('../pose/camera').then(({ getLandmarker }) => getLandmarker(state.settings.model)).catch(() => {}));
}
