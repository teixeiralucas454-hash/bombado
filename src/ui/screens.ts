// Ecrãs principais: boas-vindas, hoje, pré-treino, progresso, exercícios e definições.
import { EX, EXERCISES } from '../data/exercises';
import { isAndroidApp, isNative } from '../native/blocker';
import { buildWorkout, comeback, dayKey, dayOf, initialSlots, isGymDay, isTrainingDay, nextKind, WORKOUTS } from '../data/plan';
import { isHoliday } from '../data/holidays';
import { dayStatus, gymCheckIn, logDay, MANUAL_XP, unlogDay, type DayLog } from '../game/finish';
import { ensureQuests, QUEST_XP, questLabel } from '../game/quests';
import { GROUPS, recovery } from '../game/recovery';
import { strengthTests } from '../game/body';
import { confetti, fx, primeAudio, speak, voicePlugin } from '../game/fx';
import { bankCap, screenBalance, BANK_OPTIONS, canChangeAt, changeGymMin, changeRate, cleanRate, FIX_MS, gymMinNow, stampChange } from '../game/extras';
import { ACHIEVEMENTS, BONUS, levelInfo, rankFor, streak } from '../game/rewards';
import { exportData, importData, resetAll, save, snapshot, state } from '../store';
import type { Profile, WorkoutKind, GymPart } from '../types';
import { $, $$, app, bind, esc, fmtTime, modal, toast } from './dom';
import { lockLine, watchLocks } from './lock';
import { exFigure } from './figure';
import { avatarSvg } from './avatar';
import { cloudEnabled } from '../cloud/config';
import { bossCard, payBoss } from './cards';
import { barChart, lineChart } from './charts';
import { bestSetTrend, weeklyReps, weeksToGoal } from '../game/stats';
import { coachActions, coachNotes, morningCard, napsRow, painChips, recoveryScore } from './coach';
import { fmtHours, napMin, sleepHours } from '../game/sleep';
import { icon } from './icons';
import { coach } from '../data/plan';
import { canPromptInstall, isInstalled, isIOS, promptInstall, reminderIcs, shareFile } from './pwa';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 5 separadores com o Hoje ao meio (o botão mais fácil de tocar com o polegar). */
const TAB_OF: Record<string, string> = { '#/exercises': '#/train', '#/settings': '#/profile' };
const CHART = '<path d="M4 20V11M10 20V5M16 20v-7M22 20H2"/>';
const USER = '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>';
export const nav = (active: string) => {
  const on = TAB_OF[active] ?? active;
  const tab = (href: string, label: string, ic: string, mid = false) =>
    `<a href="${href}" class="${on === href ? 'on' : ''}${mid ? ' mid' : ''}" aria-label="${label}">${mid ? `<span class="mid-btn">${icon('flame', 26)}</span>` : ic}<span>${label}</span></a>`;
  const svg = (d: string) => `<svg class="ic" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return `
  <nav class="tabbar">
    ${tab('#/train', 'Treino', icon('dumbbell', 24))}
    ${tab('#/progress', 'Progresso', svg(CHART))}
    ${tab('#/', 'Hoje', '', true)}
    ${tab('#/pt', 'Corpo', icon('body', 24))}
    ${tab('#/profile', 'Perfil', svg(USER))}
  </nav>`;
};

function playerCard() {
  const p = state.profile!;
  const lv = levelInfo(state.xp);
  const st = streak(state);
  return `
  <header class="player">
    <div class="avatar" title="O teu boneco fica mais musculado a cada nível">${avatarSvg(lv.level)}<span class="lv">${lv.level}</span></div>
    <div class="who">
      <b>${esc(p.name)}</b>
      <small>${esc(state.title ?? rankFor(lv.level))}</small>
      <div class="xpbar"><i style="width:${(lv.pct * 100).toFixed(1)}%"></i></div>
      <small class="muted">${lv.into} / ${lv.span} XP para o nível ${lv.level + 1}</small>
    </div>
    <div class="streak ${st ? 'lit' : ''}" title="Dias seguidos">
      <span class="flame">${icon('flame', 22)}</span><b>${st}</b>
      <small>${state.shields} escudo${state.shields === 1 ? '' : 's'}</small>
    </div>
  </header>`;
}

// ---------------------------------------------------------------- boas-vindas
export function onboarding() {
  const p = state.profile;
  const days = p?.days ?? [1, 2, 3, 4, 5];
  const gym = p?.gymDays ?? [6, 0];
  const chips = (name: string, sel: number[]) =>
    WEEK_ORDER.map(
      (d) => `<label class="chip"><input type="checkbox" name="${name}" value="${d}" ${sel.includes(d) ? 'checked' : ''}><span>${DAYS[d]}</span></label>`,
    ).join('');
  app.innerHTML = `
  <main class="screen onboard">
    <h1 class="brand">BOMBADO<span>.</span></h1>
    <p class="lead">Treino em casa que só conta o que fazes mesmo. A câmara verifica cada repetição.</p>
    ${!p && cloudEnabled() ? '<a class="btn secondary" href="#/login">Já tenho conta: recuperar progresso</a>' : ''}
    <form id="ob">
      <label class="field">Como te chamas?<input name="name" required maxlength="20" value="${esc(p?.name ?? '')}" autocomplete="given-name"></label>
      <div class="field">
        <span>Teste rápido: quantas <b>flexões seguidas</b> consegues fazer com boa técnica?</span>
        <div class="mini">${exFigure(EX['pushup']!)}</div>
        <input name="maxPush" type="number" inputmode="numeric" min="0" max="150" required value="${p?.maxPush ?? ''}" placeholder="ex. 12">
      </div>
      <div class="field">
        <span>E quantas <b>elevações</b> na barra da porta? (0 é normal no início)</span>
        <div class="mini">${exFigure(EX['pullup']!)}</div>
        <input name="maxPull" type="number" inputmode="numeric" min="0" max="60" required value="${p?.maxPull ?? ''}" placeholder="ex. 0">
      </div>
      <div class="field"><span>Dias de treino em casa</span><div class="chips">${chips('days', days)}</div></div>
      <div class="field"><span>Dias em que às vezes vais ao ginásio</span><div class="chips">${chips('gym', gym)}</div></div>
      <label class="field">Tipo de plano<select name="split">
        <option value="auto" ${!p?.split ? 'selected' : ''}>Automático (pelos dias escolhidos)</option>
        <option value="weekend" ${p?.split === 'weekend' ? 'selected' : ''}>Corpo inteiro nos dias de treino + treino rápido de 8 min nos outros</option>
        <option value="ppl" ${p?.split === 'ppl' ? 'selected' : ''}>Empurrar, puxar e pernas (3 ou mais dias)</option>
      </select></label>
      <label class="toggle"><input type="checkbox" name="holidays" ${p?.holidays !== false ? 'checked' : ''}><span>Feriados contam como dia de treino</span></label>
      <div class="row3">
        <label class="field">Altura (cm)<input name="h" type="number" inputmode="numeric" min="120" max="230" value="${p?.heightCm ?? ''}" placeholder="186"></label>
        <label class="field">Peso (kg)<input name="w" type="number" inputmode="decimal" step="0.1" min="35" max="250" value="${p?.weightKg ?? ''}" placeholder="85"></label>
        <label class="field">Idade<input name="a" type="number" inputmode="numeric" min="12" max="99" value="${p?.age ?? ''}"></label>
      </div>
      <label class="toggle"><input type="checkbox" name="dumbbells" ${p?.dumbbells ? 'checked' : ''}><span>Já tenho halteres</span></label>
      <button class="btn big">${p ? 'Guardar' : 'Criar o meu plano'}</button>
    </form>
  </main>`;
  $<HTMLFormElement>('#ob').onsubmit = (e) => {
    e.preventDefault();
    primeAudio();
    const f = new FormData(e.target as HTMLFormElement);
    const nums = (k: string) => f.getAll(k).map(Number);
    const profile: Profile = {
      name: String(f.get('name')).trim() || 'Atleta',
      maxPush: Math.max(0, Number(f.get('maxPush')) || 0),
      maxPull: Math.max(0, Number(f.get('maxPull')) || 0),
      days: nums('days'),
      gymDays: nums('gym'),
      dumbbells: f.get('dumbbells') === 'on',
      heightCm: Number(f.get('h')) || undefined,
      weightKg: Number(f.get('w')) || undefined,
      age: Number(f.get('a')) || undefined,
      split: f.get('split') === 'auto' ? undefined : (f.get('split') as Profile['split']),
      holidays: f.get('holidays') === 'on',
    };
    if (profile.weightKg && profile.weightKg !== p?.weightKg) {
      const today = dayKey(new Date());
      state.weights = [...state.weights.filter((x) => x.date !== today), { date: today, kg: profile.weightKg }];
    }
    if (!profile.days.length) return toast('Escolhe pelo menos um dia de treino');
    const retest = !p || p.maxPush !== profile.maxPush || p.maxPull !== profile.maxPull;
    state.profile = profile;
    if (retest) state.slots = { ...state.slots, ...initialSlots(profile) };
    const first = !p;
    save();
    location.hash = '#/';
    if (first) setTimeout(tour, 400);
  };
}

/** Visita curta na primeira vez: 3 cartões, sem mais. */
function tour() {
  const steps = [
    ['play', 'Um toque e treinas', 'No ecrã Hoje, "Começar" abre o treino do dia e a câmara. Pousa o telemóvel na vertical, de frente para ti.'],
    ['check', 'Só conta o que fazes bem', 'Cada rep leva uma nota de 0 a 100. Com 60 ou mais vale os minutos todos, abaixo disso metade. Meias reps não contam.'],
    ['lock', 'Reels custam treino', 'Em casa, o TikTok e os Reels só abrem com saldo, e o tempo conta só enquanto vês. Ativa em Perfil → Bloquear reels.'],
  ];
  let i = 0;
  const m = modal('<div id="tourBody"></div>');
  const draw = () => {
    const [ic, title, text] = steps[i]!;
    $('#tourBody', m.el).innerHTML = `<div class="tour"><div class="tour-icon">${icon(ic, 40)}</div><h2>${title}</h2><p>${text}</p>
      <div class="dots">${steps.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="btn big" id="tourNext">${i < steps.length - 1 ? 'Seguinte' : 'Bora treinar'}</button></div>`;
    $('#tourNext', m.el).onclick = () => (++i < steps.length ? draw() : m.close());
  };
  draw();
}

// ---------------------------------------------------------------- hoje
export function home() {
  const p = state.profile!;
  const today = new Date();
  const key = dayKey(today);
  const doneToday = state.history.some((h) => h.complete && dayOf(h.date) === key);
  const gymToday = state.checkins.includes(key);
  const training = isTrainingDay(p, today);
  // Dia de ginásio em que não dá para ir: escolhe-se treinar em casa (fica guardado só para hoje).
  const atHomeToday = localStorage.getItem(HOME_SWAP) === key;
  const gymDay = isGymDay(p, today) && !atHomeToday;
  const main = nextKind(state.history, p);
  // Plano de fim de semana: nos dias úteis propõe o treino rápido (opcional, dá minutos de reels).
  const quickDay = main === 'full' && !training && !isGymDay(p, today); // trocar o ginásio por casa dá o treino completo
  const kind = quickDay ? 'quick' : main;
  const w = WORKOUTS[kind];
  const items = buildWorkout(kind, state);
  const back = comeback(state, today);

  // Semana atual (segunda a domingo).
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const k = dayKey(d);
    const done = state.history.some((h) => h.complete && dayOf(h.date) === k);
    const g = state.checkins.includes(k);
    const shield = state.usedShields.includes(k);
    const cls = done ? 'd-done' : g ? 'd-gym' : shield ? 'd-shield' : isTrainingDay(p, d) ? 'd-plan' : 'd-off';
    const tag = d <= today ? `button data-action="day" data-k="${k}"` : 'div';
    return `<${tag} class="day ${cls} ${k === key ? 'today' : ''}"><small>${DAYS[d.getDay()]![0]}</small><i>${done ? icon('check', 18) : g ? icon('dumbbell', 18) : shield ? '–' : d.getDate()}</i></${tag.split(' ')[0]}>`;
  }).join('');

  const st = streak(state);
  const away = state.away && state.away.until >= key ? state.away : null;
  const notes = coach(state, today).notes;
  // Uma frase só: o aviso do treinador se houver, senão uma frase do dia.
  const line = back.factor < 1 ? `Voltas ao fim de ${back.days} dias: hoje é mais leve para entrares bem.` : notes[0] ?? MOTTO[(today.getDate() + today.getMonth()) % MOTTO.length]!;
  const mins = Math.round(items.reduce((a, i) => a + i.sets, 0) * 2.2);

  let hero: string;
  if (away) {
    hero = `<section class="hero"><p class="eyebrow">${away.why === 'doente' ? 'Modo doente' : 'Modo férias'}</p><h2>Pausa até ${away.until.slice(8, 10)}/${away.until.slice(5, 7)}</h2>
      <p class="muted">${away.why === 'doente' ? 'A streak está guardada. Quando voltares, os alvos baixam um pouco.' : `A streak está guardada e não há bloqueio à noite.${doneToday ? ' Treino de hoje feito.' : ' Se te apetecer treinar, os minutos contam na mesma.'}`}</p>
      ${away.why === 'ferias' ? `<button class="btn primary" data-action="go" data-kind="${kind}">${icon('play', 20)} ${doneToday ? 'Treinar outra vez' : 'Treinar'} (opcional)</button><button class="btn text" data-action="start" data-kind="${kind}">Ver o plano</button>` : ''}
      <a class="btn ${away.why === 'ferias' ? 'text' : 'secondary'}" href="#/profile/training">${away.why === 'ferias' ? 'Mudar ou acabar as férias' : 'Já voltei'}</a></section>`;
  } else if (doneToday) {
    hero = `<section class="hero"><p class="eyebrow ok">${icon('check', 16)} Feito hoje</p><h2>Treino feito</h2>
      <p class="muted">Próximo: ${w.short}. Agora come proteína e dorme bem.</p>
      <button class="btn secondary" data-action="go" data-kind="mobility">${icon('stretch', 18)} Mobilidade, 5 min</button></section>`;
  } else if (gymDay || gymToday) {
    hero = `<section class="hero"><p class="eyebrow">Dia de ginásio</p><h2>${gymToday ? 'Ginásio feito' : 'Hoje é no ginásio'}</h2>
      <p class="muted">${gymToday ? (state.gymParts?.[key]?.length ? `Registado: ${state.gymParts[key]!.join(', ')}. Hoje e amanhã esses músculos descansam em casa.` : 'Registado.') : `Quando voltares, regista: mantém a streak e dá ${gymMinNow(state)} min de reels.`}</p>
      ${gymToday ? `<button class="btn text" data-action="gymParts">${state.gymParts?.[key]?.length ? 'Mudar o que treinei' : 'Dizer o que treinei'}</button>` : ''}
      ${gymToday ? '' : `<button class="btn primary" data-action="gym">${icon('dumbbell', 20)} Fui ao ginásio</button><button class="btn text" data-action="swap">Hoje não dá, treino em casa</button>`}</section>`;
  } else {
    const eyebrow = atHomeToday ? 'Em casa, em vez do ginásio' : training ? (isHoliday(today) && !p.days.includes(today.getDay()) ? 'Feriado, dia de treino' : 'Treino de hoje') : quickDay ? 'Opcional' : 'Descanso';
    hero = `<section class="hero"><p class="eyebrow">${eyebrow}</p><h2>${w.short}</h2>
      <p class="meta">${items.length} exercícios · ~${mins} min</p>
      <p class="motto">${esc(line)}</p>
      <button class="btn primary" data-action="go" data-kind="${kind}">${icon('play', 20)} Começar treino</button>
      <button class="btn text" data-action="start" data-kind="${kind}">Ver o plano</button>
      ${atHomeToday ? '<button class="btn text" data-action="unswap">Afinal vou ao ginásio</button>' : ''}</section>`;
  }

  payBoss();
  const bal = screenBalance(state);
  const sl = state.sleep.find((x) => x.date === key);
  const morning = !sl && today.getHours() < 15;
  const rec = recoveryScore();
  app.innerHTML = `
  <main class="screen home">
    <header class="hello">
      <div><p class="eyebrow">${today.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>Olá, ${esc(p.name)}</h1></div>
      <a class="streak-pill ${st ? 'lit' : ''}" href="#/progress" aria-label="${st} dias seguidos">${icon('flame', 18)}<b>${st}</b></a>
    </header>
    <div id="health"></div>
    <nav class="week" aria-label="Esta semana">${week}</nav>
    ${hero}

    <h3>Minutos de reels</h3>
    <button class="row-item" data-action="screen">
      <span class="ri-icon">${icon('phone')}</span>
      <span class="ri-text"><b>${bal} min${bal >= bankCap(state) ? ' · cheio' : ''}</b><small id="blkState">${isAndroidApp() ? 'A verificar o bloqueio…' : `Cada rep bem feita vale ${state.settings.minPerRep || 1} min`}</small></span>
      ${icon('chevron')}
    </button>

    <h3>Sono</h3>
    ${morning
      ? `<section class="sleep-log">${morningCard()}</section>`
      : `<a class="row-item" href="#/profile/sleep">
          <span class="ri-icon">${icon('moon')}</span>
          <span class="ri-text"><b>${sl ? `${fmtHours(sleepHours(state, key) ?? sl.h)} dormidas` : 'Noite sem registo'}</b><small id="bedState">${rec !== null ? `Recuperação ${rec} de 100` : 'Regista amanhã de manhã, são 2 toques'}</small></span>
          ${icon('chevron')}
        </a>`}
    ${napsRow()}
    ${today.getHours() >= 21 ? `<button class="btn text" data-action="go" data-kind="mobility">${icon('stretch', 18)} Rotina antes de dormir, 3 min</button>` : ''}
  </main>${nav('#/')}`;

  bind(app, {
    start: (el) => {
      primeAudio();
      location.hash = `#/workout/${el.dataset.kind}`;
    },
    // Um toque: aquecimento (se ligado) e câmara logo a seguir.
    go: (el) => {
      primeAudio();
      const k = el.dataset.kind as WorkoutKind;
      const run = () => (location.hash = `#/session/${k}`);
      if (!state.settings.warmup || k === 'mobility') return run();
      void import('./warmup').then(({ runWarmup }) => runWarmup(k, run));
    },
    gym: () => {
      const r = gymCheckIn(state);
      save();
      if (!r) return;
      fx.setDone();
      confetti(80);
      toast(`+${r.xp} XP · ginásio registado`);
      askGymParts(key, home);
    },
    gymParts: () => askGymParts(key, home),
    swap: () => {
      localStorage.setItem(HOME_SWAP, key);
      home();
    },
    unswap: () => {
      localStorage.removeItem(HOME_SWAP);
      home();
    },
    day: (el) => dayModal(el.dataset.k!),
    ...coachActions(home),
  });
  if (isAndroidApp()) {
    void blockerState();
    void healthCard();
  }
}

const GYM_PARTS: GymPart[] = ['peito', 'costas', 'ombros', 'bíceps', 'tríceps', 'antebraços', 'abdómen', 'pernas'];

/** Depois do ginásio: que músculos treinaste? A app poupa-os em casa hoje e amanhã. */
function askGymParts(key: string, done: () => void) {
  const sel = new Set((state.gymParts?.[key] ?? []).flatMap((p): GymPart[] => (p === 'braços' ? ['bíceps', 'tríceps'] : [p])));
  const m = modal(`<h2>O que treinaste?</h2><p class="muted">Esses músculos descansam nos treinos de casa hoje e amanhã.</p>
    <div class="chips gp">${GYM_PARTS.map((p) => `<button class="chip-btn ${sel.has(p) ? 'on' : ''}" data-p="${p}">${p[0]!.toUpperCase() + p.slice(1)}</button>`).join('')}</div>
    <button class="btn primary" id="gpOk">Guardar</button>`);
  m.el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]');
    if (!b) return;
    const p = b.dataset.p as GymPart;
    if (sel.has(p)) sel.delete(p);
    else sel.add(p);
    b.classList.toggle('on', sel.has(p));
  });
  $('#gpOk', m.el).onclick = () => {
    state.gymParts = { ...(state.gymParts ?? {}), [key]: GYM_PARTS.filter((p) => sel.has(p)) };
    save();
    m.close();
    done();
  };
}

const MOTTO = [
  'Cada rep bem feita conta. As outras não.',
  'Começa pela primeira série. O resto vem.',
  'O músculo cresce com o que repetes, não com o que planeias.',
  'Dez minutos hoje valem mais que uma hora amanhã.',
  'Desce devagar, sobe com força.',
  'Ninguém se arrepende de ter treinado.',
  'Os reels esperam. O treino não.',
];

/** No topo do Hoje: cada acesso que falta, com o botão que o resolve. Volta a ver quando se regressa das definições. */
async function healthCard() {
  const { problems } = await import('../native/health');
  const el = document.getElementById('health');
  const draw = async () => {
    const list = await problems().catch(() => []);
    if (!el?.isConnected) return document.removeEventListener('visibilitychange', back);
    el.innerHTML = list.length ? `<section class="health"><b>${list.length === 1 ? 'Falta uma coisa' : `Faltam ${list.length} coisas`}</b>${list.map((p, i) => `<p>${p.text}</p><button class="btn secondary" data-fix="${i}">${p.button}</button>`).join('')}</section>` : '';
    for (const b of el.querySelectorAll<HTMLElement>('[data-fix]'))
      b.onclick = () => void list[Number(b.dataset.fix)]!.fix().then(draw).catch(() => toast('Não consegui abrir. Vai às definições do Android.'));
  };
  const back = () => {
    if (document.visibilityState === 'visible') void draw();
  };
  document.addEventListener('visibilitychange', back);
  await draw();
}

/** Linha de estado do bloqueio no ecrã Hoje (só na app Android). */
async function blockerState() {
  const { blocker } = await import('../native/blocker');
  const b = await blocker();
  const st = await b.status().catch(() => null);
  const el = document.getElementById('blkState');
  if (!st || !el) return;
  const stalled = st.service && st.running === false;
  const off = !st.service || !st.enabled || stalled || st.battery === false;
  el.classList.toggle('bad', off);
  el.textContent = stalled ? 'O Android parou o bloqueio: toca para corrigir' : !st.service ? 'Bloqueio desligado: falta dar acesso' : st.enabled && st.battery === false ? 'Toca para tirar a poupança de bateria: pode parar o bloqueio' : !st.enabled ? 'Bloqueio desligado' : (st.testUntil ?? 0) > Date.now() ? `Emergência: tudo aberto até às ${new Date(st.testUntil!).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` : st.bedtimeNow ? 'Hora de dormir: tudo bloqueado' : st.homeNow || st.where === 'always' ? 'Bloqueio ligado · só conta enquanto vês' : 'Fora de casa: sem bloqueio';
  if (off) el.closest('.row-item')?.setAttribute('data-action', 'goBlock');
  app.querySelector<HTMLElement>('[data-action=goBlock]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    location.hash = '#/profile/block';
  });
  const bed = document.getElementById('bedState');
  if (bed && st.bed >= 0 && !bed.textContent?.startsWith('Recuperação')) bed.textContent = `Deitar às ${Math.floor(st.bed / 60) % 24}:${String(st.bed % 60).padStart(2, '0')}`;
}



const HOME_SWAP = 'bombado.homeSwap';

/** Registar o que se fez num dia da semana (treino fora do plano, ginásio, ou engano). */
function dayModal(k: string) {
  const [y, mo, d] = k.split('-').map(Number) as [number, number, number];
  const date = new Date(y, mo - 1, d);
  const st = dayStatus(state, k);
  const label = date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const kinds = (['full', 'push', 'pull', 'legs'] as const).map((w) => `<button class="btn secondary" data-log="${w}" ${st.manual || st.camera ? 'disabled' : ''}>${WORKOUTS[w].short} em casa (+${MANUAL_XP} XP)</button>`).join('');
  const m = modal(`<h2 class="cap">${label}</h2>
    ${st.camera ? '<p class="ok">✓ Treino com câmara feito neste dia</p>' : ''}
    ${st.manual ? `<p class="ok">✓ ${WORKOUTS[st.manual.kind].short} registado à mão · <button class="link inline" data-undo="manual">desfazer</button></p>` : ''}
    ${st.gym ? '<p class="ok">✓ Ginásio registado · <button class="link inline" data-undo="gym">desfazer</button></p>' : ''}
    <p class="muted small">O que fizeste neste dia? Conta para a streak e a rotação avança. Treinos sem câmara dão menos XP porque não são verificados.</p>
    <div class="stack">
      <button class="btn" data-log="gym" ${st.gym ? 'disabled' : ''}>Fui ao ginásio (+${BONUS.gym} XP)</button>
      ${kinds}
      <button class="btn secondary" data-close>Fechar</button>
    </div>`);
  m.el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-log],[data-undo]');
    if (!b || b.disabled) return;
    if (b.dataset.undo) {
      unlogDay(state, k, b.dataset.undo as 'gym' | 'manual');
      save();
      toast('Registo removido');
    } else {
      const r = logDay(state, date, b.dataset.log as DayLog);
      save();
      if (r) {
        fx.setDone();
        confetti(60);
        toast(`+${r.xp} XP · registado${r.refunded ? '<br>Escudo devolvido' : ''}${r.achievements.map((a) => `<br>${a.icon} ${a.name}`).join('')}`, 3500);
        if (r.quests?.chest) toast(`Missões do dia completas! Baú ${r.quests.chest.rarity}: +${r.quests.chest.xp} XP`, 4000);
      }
    }
    m.close();
    home();
  });
}

/** Lembra a cópia de segurança a cada 14 dias, quando já há progresso que valha a pena guardar. */
function questsCard() {
  const qd = ensureQuests(state);
  save();
  const all = qd.list.every((q) => q.done);
  return `<section class="card quests">
    <div class="qhead"><b>Missões de hoje</b><small class="muted">${all ? (qd.bonus ? 'Baú recebido' : '') : `+${QUEST_XP} XP cada · as 3 dão um baú`}</small></div>
    ${qd.list
      .map(
        (q) => `<div class="quest ${q.done ? 'done' : ''}"><span>${questLabel(q)}</span>
          <div class="qbar"><i style="width:${((q.progress / q.target) * 100).toFixed(0)}%"></i></div>
          <small>${q.done ? '✓' : `${q.progress}/${q.target}`}</small></div>`,
      )
      .join('')}
  </section>`;
}

function recoveryCard(next: WorkoutKind) {
  const r = recovery(state);
  if (!state.history.some((h) => h.complete)) return '';
  return `<h3>Recuperação muscular</h3><section class="card recovery">${r
    .map(
      (g) => `<div class="rec ${g.kind === next || next === 'full' || next === 'quick' ? 'rec-now' : ''}"><span>${g.group}</span><div class="qbar"><i class="${g.pct >= 1 ? 'ok' : g.pct > 0.5 ? 'mid' : 'low'}" style="width:${(g.pct * 100).toFixed(0)}%"></i></div><small>${g.pct >= 1 ? 'Pronto' : `${Math.round(g.pct * 100)}%`}</small></div>`,
    )
    .join('')}<small class="muted">${next === 'push' || next === 'pull' || next === 'legs' ? `O treino de hoje (${GROUPS[next].join(', ')}) está destacado.` : 'Corpo inteiro: todos os grupos trabalham hoje.'}</small></section>`;
}

// ---------------------------------------------------------------- pré-treino
export function workoutPreview(kind: WorkoutKind, onStart: () => void) {
  const w = WORKOUTS[kind];
  const items = buildWorkout(kind, state);
  app.innerHTML = `
  <main class="screen">
    <a href="#/" class="back">${icon('back', 18)} Voltar</a>
    <h1>${w.short}</h1><p class="muted">${w.name}</p>
    ${kind === 'mobility' || kind === 'snack' ? '' : `<section class="card">${painChips()}${coachNotes()}</section>`}
    <div class="tips card">
      <b>Como funciona</b>
      <p>Pousa o telemóvel como indicado em cada exercício, afasta-te até a app ver o corpo todo e começa. Só contam repetições completas e com boa técnica.</p>
    </div>
    ${items
      .map((i) => {
        const e = EX[i.ex]!;
        return `<article class="card ex">
          ${exFigure(e)}
          <div><h3>${e.name}</h3><p class="muted">${e.muscles}</p>
          <p class="target">${i.sets} série${i.sets > 1 ? 's' : ''} × ${i.hold ? fmtTime(i.target) : `${i.target} reps`}${i.test ? ' · <b class="acc">1.ª série: máximo (teste do mês)</b>' : ''}${i.drop ? ' · <b class="acc">última em drop set</b>' : ''}</p>
          <p class="cam">${icon('phone', 16)} ${e.camera}</p></div>
        </article>`;
      })
      .join('')}
    <div class="sticky stack">${
      state.settings.warmup && kind !== 'mobility'
        ? '<button class="btn big" data-action="warm">Aquecer 2 min e começar</button><button class="btn secondary" data-action="go">Começar sem aquecer</button>'
        : '<button class="btn big" data-action="go">Estou pronto</button>'
    }</div>
  </main>`;
  bind(app, {
    go: onStart,
    warm: () => void import('./warmup').then(({ runWarmup }) => runWarmup(kind, onStart)),
    ...coachActions(() => workoutPreview(kind, onStart)),
  });
  // Pré-carrega o modelo de pose enquanto se lê o plano: o treino arranca logo.
  const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 300));
  idle(() => void import('../pose/camera').then(({ getLandmarker }) => getLandmarker(state.settings.model)).catch(() => {}));
}

// ---------------------------------------------------------------- progresso
export function progressScreen() {
  const workouts = state.history.filter((h) => h.complete).length;
  const reps = Object.values(state.totals).reduce((a, b) => a + b, 0);
  const lv = levelInfo(state.xp);
  // Mapa de calor das últimas 12 semanas.
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 83 - ((today.getDay() + 6) % 7));
  const xpByDay = new Map<string, number>();
  for (const h of state.history) xpByDay.set(dayOf(h.date), (xpByDay.get(dayOf(h.date)) ?? 0) + h.xp);
  for (const c of state.checkins) xpByDay.set(c, (xpByDay.get(c) ?? 0) + 60);
  const cells = Array.from({ length: 84 + ((today.getDay() + 6) % 7) + 1 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const x = xpByDay.get(dayKey(d)) ?? 0;
    const lvl = x === 0 ? 0 : x < 300 ? 1 : x < 700 ? 2 : 3;
    return `<i class="h${lvl}" title="${dayKey(d)}"></i>`;
  }).join('');
  const bests = EXERCISES.filter((e) => state.bests[e.id])
    .map((e) => `<li><span>${e.name}</span><b>${e.detect.kind === 'hold' ? fmtTime(state.bests[e.id]!) : state.bests[e.id]}</b></li>`)
    .join('');
  const badges = ACHIEVEMENTS.map((a) => {
    const got = state.achievements[a.id];
    return `<div class="badge ${got ? '' : 'locked'}" title="${a.desc}"><span>${a.icon}</span><small>${a.name}</small><em>${a.desc}</em></div>`;
  }).join('');
  const titles = [rankFor(lv.level), ...state.titles];
  const wk = weeklyReps(state.history);
  const trend = (['full', 'push', 'pull', 'legs', 'quick'] as const)
    .map((k) => ({ k, v: bestSetTrend(state.history, k) }))
    .filter((t) => t.v.length);
  app.innerHTML = `
  <main class="screen">
    <h1>Progresso</h1>
    ${playerCard()}
    <h3>Esta semana</h3>
    ${bossCard()}
    ${questsCard()}
    <section class="stats">
      <div><b>${workouts}</b><small>Treinos</small></div>
      <div><b>${reps}</b><small>Reps boas</small></div>
      <div><b>${Object.keys(state.bests).length}</b><small>Recordes</small></div>
    </section>
    ${testsCard()}
    ${goalLine()}
    <h3>Reps verificadas por semana</h3>
    <section class="card">${barChart(wk.values, wk.labels, 'repetições')}</section>
    ${trend.length ? `<h3>Melhor série por treino</h3>${trend.map((t) => `<section class="card"><b class="chart-t">${WORKOUTS[t.k].short}</b>${lineChart(t.v, ' reps')}</section>`).join('')}` : ''}
    ${sleepChart()}
    ${recoveryCard(state.profile ? nextKind(state.history, state.profile) : 'full')}
    <h3>Últimas 12 semanas</h3>
    <section class="heat">${cells}</section>
    <h3>Título</h3>
    <section class="chips titles">${titles
      .map((t, i) => `<button class="chip-btn ${(state.title ?? titles[0]) === t ? 'on' : ''}" data-action="title" data-i="${i}">${esc(t)}</button>`)
      .join('')}</section>
    ${bests ? `<h3>Recordes</h3><ul class="list">${bests}</ul>` : ''}
    <h3>Conquistas ${Object.keys(state.achievements).length}/${ACHIEVEMENTS.length}</h3>
    <section class="badges grid">${badges}</section>
  </main>${nav('#/progress')}`;
  bind(app, {
    title: (el) => {
      const i = Number(el.dataset.i);
      state.title = i === 0 ? null : titles[i]!;
      save();
      progressScreen();
    },
  });
}

/** Teste do mês: a série máxima do 1.º treino de cada mês. */
function testsCard() {
  const t = strengthTests(state);
  const month = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '');
  return `<h3>Teste de força do mês</h3>${t.length ? t.map((x) => {
    const last = x.list[x.list.length - 1]!, prev = x.list[x.list.length - 2];
    const d = prev && prev.ex === last.ex ? last.reps - prev.reps : null;
    return `<section class="card"><b class="chart-t">${x.name}: ${last.reps} seguidas${d !== null ? ` (${d >= 0 ? '+' : '−'}${Math.abs(d)})` : ''}</b><small class="muted">${EX[last.ex]!.name}</small>${barChart(x.list.map((r) => r.reps), x.list.map((r) => month(r.month)), 'repetições')}</section>`;
  }).join('') : '<section class="card"><p class="small muted">No 1.º treino de cada mês, a primeira série de flexões e a de barra são ao máximo. O resultado aparece aqui e acerta os teus alvos.</p></section>'}`;
}

/** Previsão: ao ritmo atual, quando chegas a 30 flexões e 10 elevações seguidas. */
function goalLine() {
  const per = state.profile?.days.length || 2;
  const push = weeksToGoal(state.history, ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup'], 30, per);
  const pull = weeksToGoal(state.history, ['pullup-negative', 'chinup', 'pullup'], 10, per);
  const t = (r: { now: number; weeks: number } | null, what: string) =>
    r ? `<li>${r.weeks === 0 ? `Já chegaste a ${what}!` : `<b>${what}</b> daqui a ~${r.weeks} semana${r.weeks === 1 ? '' : 's'} (agora ${r.now})`}</li>` : '';
  const out = t(push, '30 flexões seguidas') + t(pull, '10 elevações seguidas');
  return out ? `<h3>Ao ritmo atual</h3><ul class="facts">${out}</ul>` : '';
}

/** Horas de sono das últimas 2 semanas. */
function sleepChart() {
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 13 + i);
    return d;
  });
  const vals = days.map((d) => Math.round(((state.sleep.find((x) => x.date === dayKey(d))?.h ?? 0) + napMin(state, dayKey(d)) / 60) * 10) / 10);
  if (!vals.some(Boolean)) return '';
  return `<h3>Sono</h3><section class="card">${barChart(vals, days.map((d) => String(d.getDate())), 'horas')}</section>`;
}

/** Escadas de progressão como árvore de skills (ideia das apps de calistenia tipo Thenx). */
function skillPaths() {
  return Object.values(WORKOUTS)
    .flatMap((w) => w.slots.filter((d) => d.chain.length > 1))
    .filter((d, i, all) => all.findIndex((x) => x.chain.join() === d.chain.join()) === i) // o mesmo caminho entra em vários treinos
    .map((d) => {
      const st = state.slots[d.id] ?? { idx: 0, target: 0 };
      const cur = EX[d.chain[st.idx]!]!;
      const pct = Math.min(1, st.target / cur.range[1]);
      return `<section class="card path">${d.chain
        .map((id, i) => {
          const e = EX[id]!;
          const cls = i < st.idx ? 'got' : i === st.idx ? 'cur' : 'lock';
          return `<div class="node ${cls}">${exFigure(e, 'tiny')}<small>${e.name}</small>${i === st.idx && d.chain[i + 1] ? `<div class="qbar"><i style="width:${(pct * 100).toFixed(0)}%"></i></div><em>${st.target}/${e.range[1]} para desbloquear</em>` : i < st.idx ? `<em>${icon('check', 12)} dominado</em>` : i > st.idx ? `<em>${icon('lock', 14)}</em>` : '<em>nível máximo</em>'}</div>`;
        })
        .join('<span class="arrow">›</span>')}</section>`;
    })
    .join('');
}

// ---------------------------------------------------------------- biblioteca
export function exercisesScreen() {
  const groups: [string, string[]][] = [
    ['Empurrar', ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup', 'pike-pushup', 'bench-dip', 'plank']],
    ['Puxar (barra da porta)', ['pullup-negative', 'chinup', 'pullup', 'dead-hang', 'hanging-knee-raise', 'leg-raise']],
    ['Pernas', ['squat', 'bulgarian-squat', 'lunge', 'glute-bridge', 'wall-sit']],
    ['Mobilidade', ['deep-squat', 'hip-flexor', 'doorway-stretch']],
    ['Halteres', ['goblet-squat', 'db-row', 'db-curl', 'db-press', 'rdl']],
  ];
  app.innerHTML = `
  <main class="screen">
    <h1>Treino</h1>
    <section class="grid2 starts">
      <a class="card start-tile" href="#/session/${state.profile ? nextKind(state.history, state.profile) : 'full'}"><b>${icon('play', 18)} Treino de hoje</b><small class="muted">o que o plano escolheu</small></a>
      <a class="card start-tile" href="#/session/quick"><b>${icon('timer', 18)} Só tenho 15 min</b><small class="muted">corpo inteiro, curto</small></a>
      <a class="card start-tile" href="#/session/snack"><b>${icon('bolt', 18)} 5 min</b><small class="muted">uma série para ganhar minutos</small></a>
      <a class="card start-tile" href="#/session/mobility"><b>${icon('stretch', 18)} Mobilidade</b><small class="muted">ombros, ancas e costas</small></a>
    </section>
    <h3>Caminhos de progressão</h3>
    ${skillPaths()}
    ${groups
      .map(
        ([g, ids]) => `<h3>${g}</h3>${ids
          .map((id) => {
            const e = EX[id]!;
            return `<details class="card ex"><summary>${exFigure(e, 'tiny')}<span>${e.name}<small class="muted">${e.muscles}</small></span><a class="ex-go" href="#/session/free/${id}" aria-label="Fazer ${e.name} agora">${icon('play', 18)}</a></summary>
              ${exFigure(e)}<ul>${e.cues.map((c) => `<li>${c}</li>`).join('')}</ul><p class="cam">${icon('phone', 16)} ${e.camera}</p><a class="btn primary" href="#/session/free/${id}">${icon('play', 18)} Fazer agora com a câmara</a></details>`;
          })
          .join('')}`,
      )
      .join('')}
  </main>${nav('#/train')}`;
}

// ---------------------------------------------------------------- definições
const PROFILE_PAGES: { id: string; title: string; sub: string; ic: string; android?: boolean; href?: string }[] = [
  { id: 'sleep', title: 'Sono', sub: 'Hora de deitar e registos', ic: 'moon' },
  { id: 'alarm', title: 'Despertador', sub: 'Só pára com flexões', ic: 'alarm', android: true },
  { id: 'block', title: 'Bloqueio de reels', sub: 'TikTok, Reels, onde e quando', ic: 'lock', android: true },
  { id: 'minutes', title: 'Minutos de reels', sub: 'Quanto vale cada rep', ic: 'phone' },
  { id: 'training', title: 'Treino', sub: 'Dias, voz, descanso, férias', ic: 'dumbbell' },
  { id: 'data', title: 'Conta e dados', sub: 'Cópia de segurança, conta', ic: 'cloud' },
  { id: 'widget', title: 'Widget no ecrã inicial', sub: 'Treino de hoje e minutos', ic: 'phone', android: true, href: '#widget' },
];

const autoBackupText = () => {
  const t = Number(localStorage.getItem('bombado.autobak') ?? 0);
  return t ? ` (última: ${new Date(t).toLocaleDateString('pt-PT')})` : '';
};

// ---------------------------------------------------------------- perfil (menu + uma página por tema)
export function settingsScreen(section?: string) {
  const s = state.settings;
  const page = PROFILE_PAGES.find((p) => p.id === section && !p.href);
  const tg = (k: 'sound' | 'voice' | 'vibrate' | 'warmup' | 'water', label: string) =>
    `<label class="toggle"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><span>${label}</span></label>`;
  const awayOn = state.away && state.away.until >= dayKey(new Date());
  const snap = snapshot();
  const body: Record<string, () => string> = {
    sleep: () => `
      ${isAndroidApp() ? '<section class="group" id="sleepNative"><p class="muted small">A carregar…</p></section>' : '<p class="muted">O bloqueio à noite e o aviso antes de dormir só existem na app Android.</p>'}
      <h3>Sonecas de hoje</h3>
      ${napsRow()}
      ${sleepChart()}
      <p class="muted small">De manhã, o ecrã Hoje pergunta quantas horas dormiste. As sonecas somam. Com menos de 6 h ao todo, o treino desse dia fica mais leve.</p>`,
    alarm: () => `<section class="group" id="alarmCard"><p class="muted small">A carregar…</p></section>
      <ul class="facts"><li>O som baixa enquanto fazes as flexões. Se parares 10 segundos, volta a tocar alto.</li><li>Pousa o telemóvel no chão, de pé e virado para ti, com luz acesa: a câmara precisa de te ver.</li><li>As flexões também dão minutos de reels.</li><li>Em emergência podes escrever uma frase comprida sem erros. Sem resposta, pára ao fim de 45 minutos.</li></ul>`,
    block: () => '<section class="group" id="blocker"><p class="muted small">A carregar…</p></section>',
    minutes: () => {
      const editor = (id: string, label: string, val: number, unit: string, step: string, iso: string | undefined) => {
        const open = canChangeAt(iso);
        return `<div class="num-edit">
          <span class="ne-label">${label}</span>
          <div class="rate"><input id="${id}" type="number" inputmode="decimal" min="0" step="${step}" value="${val}" ${open ? '' : 'disabled'}><span>${unit}</span>
          ${open ? `<button class="btn secondary" data-save="${id}">Guardar</button>` : ''}</div>
          ${lockLine(iso)}
        </div>`;
      };
      return `<section class="group">
      ${editor('minRate', 'Por cada rep bem feita', s.minPerRep || 1, 'min', '0.1', s.minPerRepAt)}
      ${editor('gymMin', 'Por cada ida ao ginásio', gymMinNow(state), 'min', '1', s.gymMinAt)}
      <label class="field">Máximo de minutos no saldo
        <select id="maxBank" ${canChangeAt(s.maxBankAt) ? '' : 'disabled'}>${BANK_OPTIONS.map((v) => `<option value="${v}" ${(s.maxBank || 120) === v ? 'selected' : ''}>${v / 60} h</option>`).join('')}</select>
      </label>
      ${lockLine(s.maxBankAt)}
      </section>
      <ul class="facts">
        <li>Todas as reps contam em todos os treinos. Com nota 60 ou mais valem tudo, abaixo disso metade, e à mão um terço.</li>
        <li>O tempo só conta enquanto o TikTok ou os Reels estão abertos. O resto fica guardado.</li>
        <li>Com o saldo no máximo, treinar dá XP mas não junta mais minutos.</li>
        <li>Cada semana seguida a treinar: +10%.</li>
      </ul>`;
    },
    training: () => `<button class="row-item" data-action="profile"><span class="ri-icon">${icon('dumbbell')}</span><span class="ri-text"><b>Dias e material</b><small>${(state.profile?.days ?? []).map((d) => DAYS[d]).join(', ') || 'nenhum dia'}</small></span>${icon('chevron')}</button>
      <section class="group">
      ${tg('voice', 'Treinador por voz')}
      ${isNative() ? '<label class="field">Voz<select id="voicePick"><option>A carregar…</option></select></label>' : ''}
      ${tg('sound', 'Sons')}
      ${tg('vibrate', 'Vibração')}
      ${tg('warmup', 'Aquecimento antes do treino')}
      <label class="field">Pausa para te preparares no aquecimento
        <select data-set="prepSec">${[0, 5, 10, 15, 20, 30].map((v) => `<option value="${v}" ${(s.prepSec ?? 10) === v ? 'selected' : ''}>${v ? `${v} s` : 'Sem pausa'}</option>`).join('')}</select>
      </label>
      ${isAndroidApp() ? `<label class="toggle"><input type="checkbox" data-set="spotify" ${s.spotify === false ? '' : 'checked'}><span>Pôr o Spotify a tocar ao começar</span></label>` : ''}
      <label class="field">Descanso entre séries
        <select data-set="restSec">${[45, 60, 90, 120, 150, 180].map((v) => `<option value="${v}" ${s.restSec === v ? 'selected' : ''}>${v} s</option>`).join('')}</select>
      </label>
      <label class="field">Deteção
        <select data-set="model">
          <option value="lite" ${s.model === 'lite' ? 'selected' : ''}>Rápida (recomendado)</option>
          <option value="full" ${s.model === 'full' ? 'selected' : ''}>Precisa (telemóveis potentes)</option>
        </select>
      </label>
      </section>
      <h3>Lembrete</h3>
      <section class="group">
      <label class="field">Hora
        <select data-set="remindHour">${[7, 8, 9, 12, 13, 17, 18, 19, 20, 21, 22].map((h) => `<option value="${h}" ${s.remindHour === h ? 'selected' : ''}>${h}:00</option>`).join('')}</select>
      </label>
      <button class="btn secondary" data-action="remind">${isNative() ? 'Ativar lembretes' : 'Adicionar ao calendário'}</button>
      ${isNative() ? tg('water', 'Lembrete de água (11h, 15h, 18h)') : ''}
      <p class="muted small">Nos dias de treino (${(state.profile?.days ?? []).map((d) => DAYS[d]).join(', ') || 'nenhum'}).</p>
      </section>
      <h3>Pausa</h3>
      <section class="group">
      ${awayOn
        ? `<p>${state.away!.why === 'doente' ? 'Modo doente' : 'Modo férias'} até ${state.away!.until.slice(8, 10)}/${state.away!.until.slice(5, 7)}.</p>${state.away!.why === 'ferias' ? '<p class="muted small">Sem bloqueio de reels à noite. De dia, em casa, continua a contar.</p><button class="btn secondary" data-action="away" data-why="ferias">Mudar a duração</button>' : ''}<button class="btn secondary" data-action="awayEnd">Já voltei</button>`
        : '<p class="muted small">O plano pára e a streak fica guardada. Nas férias não há bloqueio de reels à noite e podes treinar na mesma.</p><div class="row"><button class="btn secondary" data-action="away" data-why="ferias">Férias</button><button class="btn secondary" data-action="away" data-why="doente">Doente</button></div>'}
      </section>`,
    data: () => `
      ${cloudEnabled() ? '<section class="group" id="account"><p class="muted small">A carregar…</p></section>' : ''}
      <h3>Cópia de segurança</h3>
      <section class="group">
      <p class="muted small">${isAndroidApp() ? `Todos os dias, ao abrires, a app guarda uma cópia em Documentos/Bombado${autoBackupText()}. ` : ''}${state.backupAt ? `Última cópia enviada: ${state.backupAt.slice(8, 10)}/${state.backupAt.slice(5, 7)}.` : ''}</p>
      <button class="btn secondary" data-action="export">Guardar cópia</button>
      <button class="btn text" data-action="import">Importar cópia</button>
      ${snap ? `<p class="muted small">A app guardou os teus dados antes da última atualização (versão ${esc(snap.v)}, ${new Date(snap.at).toLocaleDateString('pt-PT')}).</p><button class="btn text" data-action="restore">Voltar a esses dados</button>` : ''}
      </section>
      ${isInstalled() || isNative() ? '' : `<h3>Instalar</h3><section class="group">${canPromptInstall() ? '<button class="btn secondary" data-action="install">Instalar no ecrã principal</button>' : `<p class="muted small">${isIOS() ? 'No Safari: Partilhar e "Adicionar ao ecrã principal".' : 'No Chrome: menu ⋮ e "Instalar app".'}</p>`}</section>`}
      <section class="group"><button class="btn danger" data-action="reset">Apagar tudo</button></section>
      <p class="muted center small">Bombado v${__APP_VERSION__}</p>`,
  };
  const menu = PROFILE_PAGES.filter((p) => !p.android || isAndroidApp())
    .map((p) => p.id === 'widget' ? `<button class="row-item" data-action="pinWidget"><span class="ri-icon">${icon(p.ic)}</span><span class="ri-text"><b>${p.title}</b><small>${p.sub}</small></span>${icon('chevron')}</button>` : `<a class="row-item" href="${p.href ?? `#/profile/${p.id}`}"><span class="ri-icon">${icon(p.ic)}</span><span class="ri-text"><b>${p.title}</b><small>${p.sub}</small></span>${icon('chevron')}</a>`)
    .join('');
  app.innerHTML = `
  <main class="screen">
    ${page ? `<a href="#/profile" class="back">${icon('back', 18)} Perfil</a><h1>${page.title}</h1>${body[page.id]!()}` : `<h1>Perfil</h1>
      <header class="me"><b>${esc(state.profile?.name ?? '')}</b><small class="muted">${state.profile?.heightCm ? `${state.profile.heightCm} cm · ` : ''}${state.profile?.weightKg ? `${state.profile.weightKg} kg` : ''}</small></header>
      <nav class="menu">${menu}</nav>`}
  </main>${nav('#/profile')}`;
  for (const el of $$<HTMLInputElement | HTMLSelectElement>('[data-set]', app)) {
    el.onchange = () => {
      const k = el.dataset.set as keyof typeof s;
      const v = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
      (s as unknown as Record<string, unknown>)[k] = k === 'restSec' || k === 'remindHour' || k === 'prepSec' ? Number(v) : v;
      save();
    };
  }
  const bank = document.querySelector<HTMLSelectElement>('#maxBank');
  if (bank)
    bank.onchange = () => {
      if (!canChangeAt(s.maxBankAt)) return settingsScreen('minutes');
      s.maxBank = Number(bank.value);
      s.maxBankAt = stampChange(s.maxBankAt);
      save();
      settingsScreen('minutes');
    };
  if (section === 'minutes') watchLocks(app, () => settingsScreen('minutes'));
  for (const btn of app.querySelectorAll<HTMLButtonElement>('[data-save]'))
    btn.onclick = () => {
      const id = btn.dataset.save!;
      const inp = $<HTMLInputElement>(`#${id}`);
      const raw = Number(inp.value.replace(',', '.'));
      if (!Number.isFinite(raw) || raw < 0 || (id === 'minRate' && raw <= 0)) return toast('Escreve um número, por exemplo 1,5');
      const isRate = id === 'minRate';
      const v = isRate ? cleanRate(raw) : Math.min(240, Math.round(raw));
      if (v === (isRate ? s.minPerRep || 1 : gymMinNow(state))) return toast('Já está assim');
      const iso = isRate ? s.minPerRepAt : s.gymMinAt;
      const fixing = iso && Date.now() - Date.parse(iso) < FIX_MS;
      const m = modal(`<h2>${v} min ${isRate ? 'por rep' : 'por ginásio'}?</h2><p class="muted">${fixing ? 'É uma correção: o prazo de 24 h não recomeça.' : 'Depois tens 15 min para corrigir; a seguir fica 24 h assim.'}</p><div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn primary" id="numYes">Confirmar</button></div>`);
      $('#numYes', m.el).onclick = () => {
        const ok = isRate ? changeRate(state, v) : changeGymMin(state, v);
        m.close();
        if (!ok) return toast('Só dá para mudar 1 vez a cada 24 h');
        save();
        toast(isRate ? `Cada rep bem feita vale ${v} min` : `Cada ida ao ginásio vale ${v} min`);
        settingsScreen('minutes');
      };
    };
  const vp = document.querySelector<HTMLSelectElement>('#voicePick');
  if (vp) setTimeout(() => vp.options[0]?.textContent === 'A carregar…' && (vp.closest('label')!.hidden = true), 4000);
  if (vp)
    void voicePlugin()
      .then((v) => v.voices())
      .then(({ voices, current }) => {
        vp.innerHTML = voices.length
          ? voices.map((o) => `<option value="${esc(o.name)}" ${o.name === current ? 'selected' : ''}>${esc(o.label)}</option>`).join('')
          : '<option>Sem vozes em português (instala em Definições do Android → Voz)</option>';
        vp.onchange = async () => {
          await (await voicePlugin()).setVoice({ name: vp.value });
          speak('Bora treinar. Desce devagar e sobe com força.');
        };
      })
      .catch(() => (vp.closest('label')!.hidden = true));
  const acc = $('#account');
  if (acc) void import('./account').then((m) => m.accountCard(acc));
  const al = $('#alarmCard');
  if (al) void import('./alarm').then((m) => m.alarmCard(al)).catch(() => (al.innerHTML = '<p class="bad small">Não consegui abrir o despertador. Fecha a app e volta a abrir.</p>'));
  const blk = $('#blocker');
  if (blk) void import('./blocker').then((m) => m.blockerCard(blk, 'block')).catch(() => (blk.innerHTML = '<p class="bad small">O Android não respondeu. Fecha a app e volta a abrir.</p>'));
  const sn = $('#sleepNative');
  if (sn) void import('./blocker').then((m) => m.blockerCard(sn, 'sleep')).catch(() => (sn.innerHTML = '<p class="bad small">O Android não respondeu. Fecha a app e volta a abrir.</p>'));
  bind(app, {
    ...coachActions(() => settingsScreen(section)),
    profile: () => (location.hash = '#/start'),
    away: (el) => {
      const why = el.dataset.why as 'ferias' | 'doente';
      const m = modal(`<h2>${why === 'doente' ? 'Melhoras rápidas' : 'Boas férias'}</h2><p>Quantos dias?</p>
        <div class="chips">${[3, 5, 7, 10, 14].map((d) => `<button class="chip-btn" data-days="${d}">${d} dias</button>`).join('')}</div>
        <div class="rate"><input id="awayN" type="number" inputmode="numeric" min="1" max="90" placeholder="Outro" aria-label="Número de dias"><span>dias</span><button class="btn secondary" id="awayOk">Guardar</button></div>
        <p class="muted small">A contar de hoje, hoje incluído.</p>`);
      const start = (days: number) => {
        if (!Number.isInteger(days) || days < 1 || days > 90) return toast('Escreve entre 1 e 90 dias');
        const now = new Date();
        endAway(); // mudar a duração recomeça a contagem
        const dates = Array.from({ length: days }, (_, i) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));
        state.away = { until: dates[dates.length - 1]!, why };
        state.usedShields = [...new Set([...state.usedShields, ...dates])].sort(); // a streak fica protegida
        save();
        m.close();
        toast(why === 'doente' ? 'Descansa. A streak fica guardada.' : 'Aproveita! A streak fica guardada.');
        settingsScreen('training');
      };
      m.el.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('[data-days]');
        if (b) start(Number(b.dataset.days));
      });
      $('#awayOk', m.el).onclick = () => start(Number($<HTMLInputElement>('#awayN', m.el).value));
    },
    awayEnd: () => {
      endAway();
      save();
      toast('Bem-vindo de volta');
      settingsScreen('training');
    },
    export: () => void backup(),
    pinWidget: async () => {
      const { blocker } = await import('../native/blocker');
      const r = await (await blocker()).pinWidget().catch(() => ({ ok: false }));
      if (!r.ok) modal('<h2>Adicionar o widget</h2><p>Carrega sem largar num espaço vazio do ecrã inicial, toca em <b>Widgets</b>, procura <b>Bombado</b> e arrasta o "treino de hoje" para o ecrã.</p><button class="btn primary" data-close>Percebi</button>');
    },
    remind: () => {
      const days = state.profile?.days ?? [];
      if (!days.length) return toast('Escolhe primeiro os dias de treino no perfil');
      if (isNative())
        return void import('../native/device')
          .then((d) => d.scheduleReminders(days, s.remindHour))
          .then((ok) => toast(ok ? `Lembretes às ${s.remindHour}:00 nos dias de treino` : 'Autoriza as notificações nas definições do Android', 3500));
      const ics = reminderIcs(days, s.remindHour, location.href.split('#')[0]!);
      void shareFile(new File([ics], 'treino-bombado.ics', { type: 'text/calendar' }));
    },
    install: async () => {
      if (await promptInstall()) settingsScreen('data');
    },
    restore: () => {
      const old = snapshot();
      if (old && confirm(`Voltar aos dados de ${new Date(old.at).toLocaleString('pt-PT')}? O que fizeste depois disso perde-se.`)) importData(old.data);
    },
    import: () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'application/json';
      inp.onchange = async () => {
        try {
          importData(await inp.files![0]!.text());
        } catch {
          toast('Ficheiro inválido');
        }
      };
      inp.click();
    },
    reset: () => {
      const m = modal(`<h2>Apagar tudo?</h2><p>Perdes XP, níveis, conquistas e histórico. Não dá para desfazer.</p>
        <div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn danger" id="yes">Apagar</button></div>`);
      $('#yes', m.el).onclick = resetAll;
    },
  });
}

/** Tira os dias de pausa que ainda não passaram. */
function endAway() {
  const t = dayKey(new Date());
  if (state.away) state.usedShields = state.usedShields.filter((d) => d <= t || d > state.away!.until);
  state.away = null;
}

/** Cópia de segurança: partilha o JSON (WhatsApp, Drive, email…) e regista a data. */
async function backup() {
  const file = new File([exportData()], `bombado-${dayKey(new Date())}.json`, { type: 'application/json' });
  await shareFile(file);
  state.backupAt = new Date().toISOString();
  save();
}

/** Entrar numa conta num telemóvel novo, antes de criar perfil. */
export function loginScreen() {
  app.innerHTML = `<main class="screen"><a href="#/start" class="back">${icon('back', 18)} Voltar</a><h1>Recuperar progresso</h1>
    <section class="card form" id="account"><p class="muted small">A carregar…</p></section></main>`;
  void import('./account').then(async (m) => {
    const sync = await import('../cloud/sync');
    sync.onStatus(() => {
      if (sync.status.email && state.profile && location.hash === '#/login') location.hash = '#/';
    });
    await m.accountCard($('#account'), 'in');
  });
}
