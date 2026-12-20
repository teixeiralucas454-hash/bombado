// Ecrãs principais: boas-vindas, hoje, pré-treino, progresso, exercícios e definições.
import { EX, EXERCISES } from '../data/exercises';
import { isAndroidApp, isNative } from '../native/blocker';
import { buildWorkout, comeback, dayKey, initialSlots, isGymDay, isTrainingDay, nextKind, WORKOUTS } from '../data/plan';
import { isHoliday } from '../data/holidays';
import { dayStatus, gymCheckIn, logDay, MANUAL_XP, unlogDay, type DayLog } from '../game/finish';
import { ensureQuests, QUEST_XP, questLabel } from '../game/quests';
import { GROUPS, recovery } from '../game/recovery';
import { confetti, fx, primeAudio, speak, voicePlugin } from '../game/fx';
import { BANK_OPTIONS, canChangeRate, changeRate, MIN_PER_REP_OPTIONS, nextRateChange } from '../game/extras';
import { ACHIEVEMENTS, BONUS, levelInfo, rankFor, streak } from '../game/rewards';
import { exportData, importData, resetAll, save, state } from '../store';
import type { Profile, WorkoutKind } from '../types';
import { $, $$, app, bind, esc, fmtTime, modal, toast } from './dom';
import { exFigure } from './figure';
import { avatarSvg } from './avatar';
import { cloudEnabled, hasSession } from '../cloud/config';
import { bossCard, cardActions, habitsCard, payBoss, screenCard } from './cards';
import { barChart, lineChart } from './charts';
import { bestSetTrend, weeklyReps } from '../game/stats';
import { coachActions, coachNotes, morningCard, painChips, proteinCard } from './coach';
import { coach } from '../data/plan';
import { canPromptInstall, isInstalled, isIOS, promptInstall, reminderIcs, shareFile } from './pwa';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 4 separadores (como as apps de treino mais usadas): o resto vive dentro deles. */
const TAB_OF: Record<string, string> = { '#/exercises': '#/train', '#/pt': '#/profile', '#/settings': '#/profile' };
export const nav = (active: string) => {
  const on = TAB_OF[active] ?? active;
  return `
  <nav class="tabbar">
    ${[
      ['#/', 'Hoje', 'M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z'],
      ['#/train', 'Treino', 'M2 10h3V7h2v10H5v-3H2zm20 0h-3V7h-2v10h2v-3h3zM8 11h8v2H8z'],
      ['#/progress', 'Progresso', 'M4 20V10h3v10zm6 0V4h3v16zm6 0v-7h3v7z'],
      ['#/profile', 'Perfil', 'M12 2a4 4 0 110 8 4 4 0 010-8zm-7 20v-3c0-3.3 3.1-6 7-6s7 2.7 7 6v3h-3v-3h-2v3h-4v-3H8v3z'],
    ]
      .map(([href, label, d]) => `<a href="${href}" class="${on === href ? 'on' : ''}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg>${label}</a>`)
      .join('')}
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
      <span class="flame">🔥</span><b>${st}</b>
      <small>${'🛡️'.repeat(Math.min(state.shields, 3))}${state.shields > 3 ? `+${state.shields - 3}` : ''}</small>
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
    ${!p && cloudEnabled() ? '<a class="btn ghost" href="#/login">☁️ Já tenho conta: recuperar progresso</a>' : ''}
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
      focus: p?.focus ?? [],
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
    ['▶', 'Um toque e treinas', 'No ecrã Hoje, "Começar" abre o treino do dia e a câmara. Pousa o telemóvel na vertical, de frente para ti.'],
    ['🎯', 'Só conta o que fazes bem', 'Cada rep leva uma nota de 0 a 100. Com 60 ou mais vale minutos de reels. Meias reps não contam.'],
    ['🔒', 'Reels custam treino', 'Em casa, o TikTok e os Reels só abrem com saldo, e o tempo conta só enquanto vês. Ativa em Perfil → Bloquear reels.'],
  ];
  let i = 0;
  const m = modal('<div id="tourBody"></div>');
  const draw = () => {
    const [icon, title, text] = steps[i]!;
    $('#tourBody', m.el).innerHTML = `<div class="tour"><div class="tour-icon">${icon}</div><h2>${title}</h2><p>${text}</p>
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
  const doneToday = state.history.some((h) => h.complete && h.date.startsWith(key));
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
    const done = state.history.some((h) => h.complete && h.date.startsWith(k));
    const g = state.checkins.includes(k);
    const shield = state.usedShields.includes(k);
    const cls = done ? 'd-done' : g ? 'd-gym' : shield ? 'd-shield' : isTrainingDay(p, d) ? 'd-plan' : 'd-off';
    const tag = d <= today ? `button data-action="day" data-k="${k}"` : 'div';
    return `<${tag} class="day ${cls} ${k === key ? 'today' : ''}"><small>${DAYS[d.getDay()]![0]}</small><i>${done ? '✓' : g ? '🏋️' : shield ? '🛡️' : d.getDate()}</i></${tag.split(' ')[0]}>`;
  }).join('');

  let hero: string;
  if (doneToday) {
    hero = `<section class="card hero done"><h2>Treino de hoje feito ✓</h2><p>O próximo é <b>${w.short}</b>: ${w.name}. Descansa e come proteína.</p>
      <button class="btn ghost" data-action="start" data-kind="${kind}">Treinar mais na mesma</button></section>`;
  } else if (gymDay || gymToday) {
    hero = `<section class="card hero gym"><div class="tag">Dia de ginásio</div><h2>${gymToday ? 'Ginásio feito ✓' : 'Hoje é no ginásio'}</h2>
      ${gymToday ? '<p class="muted">Registado. Descansa e come proteína.</p>' : '<p class="muted">Quando voltares, regista para manter a streak e ganhar 30 min de reels.</p><button class="btn big" data-action="gym">🏋️ Fui ao ginásio (+60 XP)</button>'}
      ${gymToday ? '' : `<button class="btn ghost" data-action="swap">🏠 Hoje não dá: treinar em casa</button>`}</section>`;
  } else {
    hero = `<section class="card hero">
      <div class="tag">${atHomeToday ? 'Em casa, em vez do ginásio' : training ? (isHoliday(today) && !p.days.includes(today.getDay()) ? 'Feriado: dia de treino' : 'Treino de hoje') : quickDay ? 'Dia útil: opcional e curto' : 'Dia de descanso (opcional)'}</div>
      <h2>${w.short}</h2>
      ${coachNotes()}
      ${back.factor < 1 && !coach(state).notes.length ? `<p class="comeback">👋 Voltas ao fim de ${back.days} dias: hoje os alvos baixam ${Math.round((1 - back.factor) * 100)}% para entrares bem.</p>` : ''}
      ${quickDay ? `<p class="muted small">Mantém a força durante a semana e ganha ~${items.reduce((a, i) => a + i.sets * (i.hold ? 3 : i.target), 0)} min de reels.</p>` : ''}<p class="muted">${w.name} · ${items.length} exercícios · ~${Math.round(items.reduce((a, i) => a + i.sets, 0) * 2.2)} min</p>
      <ul class="plan">${items
        .map((i) => `<li>${exFigure(EX[i.ex]!, 'tiny')}<span>${EX[i.ex]!.name}</span><b>${i.sets}×${i.hold ? fmtTime(i.target) : i.target}</b></li>`)
        .join('')}</ul>
      ${painChips()}
      <button class="btn big pulse" data-action="go" data-kind="${kind}">▶ Começar</button>
      <button class="link" data-action="start" data-kind="${kind}">Ver o plano em detalhe</button>
      ${atHomeToday ? '<button class="link" data-action="unswap">Afinal vou ao ginásio</button>' : ''}
    </section>`;
  }

  const recent = Object.entries(state.achievements)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => ACHIEVEMENTS.find((a) => a.id === id))
    .filter(Boolean)
    .map((a) => `<div class="badge"><span>${a!.icon}</span><small>${a!.name}</small></div>`)
    .join('');

  payBoss();
  app.innerHTML = `
  <main class="screen">
    ${playerCard()}
    <section class="weekrow">${weekRing(monday)}<div class="week">${week}</div></section>
    <p class="week-hint">Treinaste fora da app ou noutro dia? Toca no dia para registar.</p>
    ${morningCard()}
    ${hero}
    ${proteinCard()}
    ${bossCard()}
    ${questsCard()}
    ${habitsCard()}
    ${screenCard()}
    ${recoveryCard(kind)}
    ${backupCard()}
    ${recent ? `<h3>Conquistas recentes</h3><section class="badges">${recent}</section>` : ''}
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
      if (r.quests.chest) toast(`🎁 Missões do dia completas! Baú ${r.quests.chest.rarity}: +${r.quests.chest.xp} XP`, 4000);
      toast(`+${r.xp} XP · Ginásio registado${r.achievements.map((a) => `<br>${a.icon} ${a.name}`).join('')}`);
      home();
    },
    backup: () => void backup().then(home),
    swap: () => {
      localStorage.setItem(HOME_SWAP, key);
      home();
    },
    unswap: () => {
      localStorage.removeItem(HOME_SWAP);
      home();
    },
    day: (el) => dayModal(el.dataset.k!),
    ...cardActions(home),
    ...coachActions(home),
  });
  if (isAndroidApp()) void warnBlocker();
}

/** Na app Android: avisa no ecrã Hoje se o bloqueio de reels ainda não está a funcionar. */
async function warnBlocker() {
  const { blocker } = await import('../native/blocker');
  const st = await (await blocker()).status().catch(() => null);
  const slot = document.getElementById('blkwarn');
  if (!st || !slot || (st.service && st.enabled)) return;
  slot.hidden = false;
  slot.innerHTML = `⚠️ <b>O bloqueio de reels está desligado.</b> ${st.service ? 'Liga-o' : 'Falta dar acesso de acessibilidade'} em Definições →`;
}

const HOME_SWAP = 'bombado.homeSwap';

/** Registar o que se fez num dia da semana (treino fora do plano, ginásio, ou engano). */
function dayModal(k: string) {
  const [y, mo, d] = k.split('-').map(Number) as [number, number, number];
  const date = new Date(y, mo - 1, d);
  const st = dayStatus(state, k);
  const label = date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  const kinds = (['full', 'push', 'pull', 'legs'] as const).map((w) => `<button class="btn ghost" data-log="${w}" ${st.manual || st.camera ? 'disabled' : ''}>🏠 ${WORKOUTS[w].short} em casa (+${MANUAL_XP} XP)</button>`).join('');
  const m = modal(`<h2 class="cap">${label}</h2>
    ${st.camera ? '<p class="ok">✓ Treino com câmara feito neste dia</p>' : ''}
    ${st.manual ? `<p class="ok">✓ ${WORKOUTS[st.manual.kind].short} registado à mão · <button class="link inline" data-undo="manual">desfazer</button></p>` : ''}
    ${st.gym ? '<p class="ok">✓ Ginásio registado · <button class="link inline" data-undo="gym">desfazer</button></p>' : ''}
    <p class="muted small">O que fizeste neste dia? Conta para a streak e a rotação avança. Treinos sem câmara dão menos XP porque não são verificados.</p>
    <div class="stack">
      <button class="btn" data-log="gym" ${st.gym ? 'disabled' : ''}>🏋️ Fui ao ginásio (+${BONUS.gym} XP)</button>
      ${kinds}
      <button class="btn ghost" data-close>Fechar</button>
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
        toast(`+${r.xp} XP · registado${r.refunded ? '<br>🛡️ Escudo devolvido' : ''}${r.achievements.map((a) => `<br>${a.icon} ${a.name}`).join('')}`, 3500);
        if (r.quests?.chest) toast(`🎁 Missões do dia completas! Baú ${r.quests.chest.rarity}: +${r.quests.chest.xp} XP`, 4000);
      }
    }
    m.close();
    home();
  });
}

/** Lembra a cópia de segurança a cada 14 dias, quando já há progresso que valha a pena guardar. */
function backupCard() {
  const done = state.history.filter((h) => h.complete).length;
  const last = state.backupAt ? Date.parse(state.backupAt) : 0;
  if (hasSession() || done < 3 || Date.now() - last < 14 * 86_400_000) return '';
  return `<section class="card backup"><div><b>💾 Guarda o teu progresso</b><p class="muted small">Se mudares de telemóvel ou apagares a app sem conta, perdes tudo. Envia uma cópia para ti (WhatsApp, Drive…).</p></div>
    <button class="btn" data-action="backup">Guardar cópia</button></section>`;
}

function questsCard() {
  const qd = ensureQuests(state);
  save();
  const all = qd.list.every((q) => q.done);
  return `<section class="card quests">
    <div class="qhead"><b>Missões de hoje</b><small class="muted">${all ? (qd.bonus ? 'Baú recebido 🎁' : '') : `+${QUEST_XP} XP cada · as 3 dão um baú`}</small></div>
    ${qd.list
      .map(
        (q) => `<div class="quest ${q.done ? 'done' : ''}"><span>${questLabel(q)}</span>
          <div class="qbar"><i style="width:${((q.progress / q.target) * 100).toFixed(0)}%"></i></div>
          <small>${q.done ? '✓' : `${q.progress}/${q.target}`}</small></div>`,
      )
      .join('')}
  </section>`;
}

/** Anel semanal (ideia dos anéis do Apple Fitness): treinos feitos vs planeados. */
function weekRing(monday: Date) {
  const p = state.profile!;
  const from = monday.getTime();
  const done =
    state.history.filter((h) => h.complete && new Date(h.date).getTime() >= from).length +
    state.checkins.filter((c) => new Date(c + 'T12:00').getTime() >= from).length;
  const goal = Math.max(1, p.days.length);
  const pct = Math.min(1, done / goal);
  const C = 2 * Math.PI * 22;
  return `<div class="ring ${pct >= 1 ? 'full' : ''}" title="Treinos desta semana">
    <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="22" class="track"/><circle cx="26" cy="26" r="22" class="prog" stroke-dasharray="${(pct * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
    <b>${done}/${goal}</b></div>`;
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
    <a href="#/" class="back">← Voltar</a>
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
          <p class="target">${i.sets} série${i.sets > 1 ? 's' : ''} × ${i.hold ? fmtTime(i.target) : `${i.target} reps`}</p>
          <p class="cam">📱 ${e.camera}</p></div>
        </article>`;
      })
      .join('')}
    <div class="sticky stack">${
      state.settings.warmup && kind !== 'mobility'
        ? '<button class="btn big" data-action="warm">🔥 Aquecer 2 min e começar</button><button class="btn ghost" data-action="go">Começar sem aquecer</button>'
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
  for (const h of state.history) xpByDay.set(h.date.slice(0, 10), (xpByDay.get(h.date.slice(0, 10)) ?? 0) + h.xp);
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
    <section class="stats">
      <div><b>${lv.level}</b><small>Nível</small></div>
      <div><b>${workouts}</b><small>Treinos</small></div>
      <div><b>${reps}</b><small>Reps verificadas</small></div>
      <div><b>${streak(state)}</b><small>Streak</small></div>
    </section>
    <h3>Reps verificadas por semana</h3>
    <section class="card">${barChart(wk.values, wk.labels, 'repetições')}</section>
    ${trend.length ? `<h3>Melhor série por treino</h3>${trend.map((t) => `<section class="card"><b class="chart-t">${WORKOUTS[t.k].short}</b>${lineChart(t.v, ' reps')}</section>`).join('')}` : ''}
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

/** Escadas de progressão como árvore de skills (ideia das apps de calistenia tipo Thenx). */
function skillPaths() {
  return Object.values(WORKOUTS)
    .flatMap((w) => w.slots.filter((d) => d.chain.length > 1))
    .map((d) => {
      const st = state.slots[d.id] ?? { idx: 0, target: 0 };
      const cur = EX[d.chain[st.idx]!]!;
      const pct = Math.min(1, st.target / cur.range[1]);
      return `<section class="card path">${d.chain
        .map((id, i) => {
          const e = EX[id]!;
          const cls = i < st.idx ? 'got' : i === st.idx ? 'cur' : 'lock';
          return `<div class="node ${cls}">${exFigure(e, 'tiny')}<small>${e.name}</small>${i === st.idx && d.chain[i + 1] ? `<div class="qbar"><i style="width:${(pct * 100).toFixed(0)}%"></i></div><em>${st.target}/${e.range[1]} para desbloquear</em>` : i < st.idx ? '<em>✓ dominado</em>' : i > st.idx ? '<em>🔒</em>' : '<em>nível máximo</em>'}</div>`;
        })
        .join('<span class="arrow">›</span>')}</section>`;
    })
    .join('');
}

// ---------------------------------------------------------------- biblioteca
export function exercisesScreen() {
  const groups: [string, string[]][] = [
    ['Empurrar', ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'decline-pushup', 'pike-pushup', 'bench-dip', 'plank']],
    ['Puxar (barra da porta)', ['pullup-negative', 'chinup', 'pullup', 'dead-hang', 'hanging-knee-raise', 'leg-raise']],
    ['Pernas', ['squat', 'bulgarian-squat', 'lunge', 'glute-bridge', 'wall-sit']],
    ['Mobilidade', ['deep-squat', 'hip-flexor', 'doorway-stretch']],
    ['Halteres', ['goblet-squat', 'db-row', 'db-curl', 'db-press', 'rdl']],
  ];
  app.innerHTML = `
  <main class="screen">
    <h1>Treino</h1>
    <section class="grid2 starts">
      <a class="card start-tile" href="#/session/${state.profile ? nextKind(state.history, state.profile) : 'full'}"><b>▶ Treino de hoje</b><small class="muted">o que o plano escolheu</small></a>
      <a class="card start-tile" href="#/session/quick"><b>⏱ Só tenho 15 min</b><small class="muted">corpo inteiro, curto</small></a>
      <a class="card start-tile" href="#/session/snack"><b>⚡ 5 min</b><small class="muted">uma série para ganhar minutos</small></a>
      <a class="card start-tile" href="#/session/mobility"><b>🧘 Mobilidade</b><small class="muted">ombros, ancas e costas</small></a>
    </section>
    <h3>Caminhos de progressão</h3>
    ${skillPaths()}
    ${groups
      .map(
        ([g, ids]) => `<h3>${g}</h3>${ids
          .map((id) => {
            const e = EX[id]!;
            return `<details class="card ex"><summary>${exFigure(e, 'tiny')}<span>${e.name}<small class="muted">${e.muscles}</small></span></summary>
              ${exFigure(e)}<ul>${e.cues.map((c) => `<li>${c}</li>`).join('')}</ul><p class="cam">📱 ${e.camera}</p></details>`;
          })
          .join('')}`,
      )
      .join('')}
  </main>${nav('#/train')}`;
}

// ---------------------------------------------------------------- definições
export function settingsScreen() {
  const s = state.settings;
  const tg = (k: 'sound' | 'voice' | 'vibrate' | 'warmup', label: string) =>
    `<label class="toggle"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><span>${label}</span></label>`;
  app.innerHTML = `
  <main class="screen">
    <h1>Perfil</h1>
    <a class="card row-link" href="#/pt"><span><b>🧍 O teu PT</b><small class="muted">peso, medidas, fotos e proteína</small></span><span>›</span></a>
    ${isAndroidApp() ? '<section class="card form" id="blocker"><b>🔒 Bloquear reels e TikTok</b><p class="muted small">A carregar…</p></section>' : ''}
    ${cloudEnabled() ? '<section class="card form" id="account"><b>☁️ Conta</b><p class="muted small">A carregar…</p></section>' : ''}
    <section class="card form">
      ${tg('sound', 'Sons')}
      ${tg('voice', 'Contagem por voz')}
      ${tg('vibrate', 'Vibração')}
      ${tg('warmup', 'Aquecimento guiado antes do treino')}
      ${isNative() ? '<label class="field">Voz do treinador<select id="voicePick"><option>A carregar…</option></select></label>' : ''}
      <label class="field">Descanso entre séries
        <select data-set="restSec">${[45, 60, 90, 120, 150, 180].map((v) => `<option value="${v}" ${s.restSec === v ? 'selected' : ''}>${v} s</option>`).join('')}</select>
      </label>
      <label class="field">Precisão da deteção
        <select data-set="model">
          <option value="lite" ${s.model === 'lite' ? 'selected' : ''}>Rápida (recomendado)</option>
          <option value="full" ${s.model === 'full' ? 'selected' : ''}>Precisa (telemóveis potentes)</option>
        </select>
      </label>
    </section>
    <section class="card form" id="rewardsSet">
      <b>📱 Minutos de reels</b>
      <label class="field">Minutos por rep bem feita
        <select id="minRate" ${canChangeRate(state) ? '' : 'disabled'}>${MIN_PER_REP_OPTIONS.map((v) => `<option value="${v}" ${(s.minPerRep || 1) === v ? 'selected' : ''}>${v} min</option>`).join('')}</select>
      </label>
      <p class="muted small">${canChangeRate(state) ? 'Só dá para mudar 1 vez a cada 24 h, para não mexeres a meio de uma vontade de scroll.' : `Mudaste há pouco. Volta a dar ${nextRateChange(state).startsWith("amanhã") ? "" : "às "}${nextRateChange(state)}.`}</p>
      <label class="field">Máximo guardado
        <select data-set="maxBank">${BANK_OPTIONS.map((v) => `<option value="${v}" ${(s.maxBank || 120) === v ? 'selected' : ''}>${v / 60} h</option>`).join('')}</select>
      </label>
      <p class="muted small">O tempo só conta enquanto o TikTok ou os Reels estão abertos. Ao saires, o que sobra fica guardado. Acima do máximo, os minutos novos perdem-se.</p>
    </section>
    <section class="card form">
      <b>${state.away && state.away.until >= dayKey(new Date()) ? `${state.away.why === 'doente' ? '🤒 Modo doente' : '🏖️ Modo férias'} até ${state.away.until.slice(8, 10)}/${state.away.until.slice(5, 7)}` : '🏖️ Férias ou doente'}</b>
      ${state.away && state.away.until >= dayKey(new Date())
        ? '<button class="btn ghost" data-action="awayEnd">Já voltei</button>'
        : '<p class="muted small">Pausa o plano sem perder a streak. Quando voltares, os alvos baixam um pouco para entrares bem.</p><div class="row"><button class="btn ghost" data-action="away" data-why="ferias">Férias</button><button class="btn ghost" data-action="away" data-why="doente">Doente</button></div>'}
    </section>
    <section class="card form">
      <b>Lembretes de treino</b>
      <label class="field">Hora do lembrete
        <select data-set="remindHour">${[7, 8, 9, 12, 13, 17, 18, 19, 20, 21, 22].map((h) => `<option value="${h}" ${s.remindHour === h ? 'selected' : ''}>${h}:00</option>`).join('')}</select>
      </label>
      <button class="btn ghost" data-action="remind">${isNative() ? '🔔 Ativar notificações de treino' : '📅 Adicionar lembretes ao calendário'}</button>
      <p class="muted small">${isNative() ? 'Uma notificação' : 'Um evento semanal com alarme'} nos teus dias de treino (${(state.profile?.days ?? []).map((d) => DAYS[d]).join(', ') || 'nenhum'}). Funciona mesmo com a app fechada.</p>
    </section>
    ${isInstalled() || isNative() ? '' : `<section class="card form"><b>Instalar a app</b>
      ${canPromptInstall() ? '<button class="btn" data-action="install">📲 Instalar no ecrã principal</button>' : `<p class="muted small">${isIOS() ? 'No Safari: botão Partilhar e depois "Adicionar ao ecrã principal".' : 'No Chrome: menu ⋮ e depois "Instalar app".'} Fica com ícone, ecrã inteiro e funciona sem internet.</p>`}
    </section>`}
    <section class="card form">
      <button class="btn ghost" data-action="profile">Editar perfil, dias e halteres</button>
      <button class="btn ghost" data-action="export">Exportar progresso</button>
      <button class="btn ghost" data-action="import">Importar progresso</button>
      <button class="btn danger" data-action="reset">Apagar tudo</button>
    </section>
    <p class="muted center">Bombado v${__APP_VERSION__} · ${cloudEnabled() ? 'com conta, o progresso fica também na nuvem' : 'os dados ficam só neste telemóvel'}</p>
  </main>${nav('#/profile')}`;
  for (const el of $$<HTMLInputElement | HTMLSelectElement>('[data-set]', app)) {
    el.onchange = () => {
      const k = el.dataset.set as keyof typeof s;
      const v = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
      (s as unknown as Record<string, unknown>)[k] = k === 'restSec' || k === 'remindHour' || k === 'maxBank' ? Number(v) : v;
      save();
    };
  }
  const rate = $<HTMLSelectElement>('#minRate');
  rate.onchange = () => {
    if (!changeRate(state, Number(rate.value))) return toast('Só dá para mudar 1 vez a cada 24 h');
    save();
    toast(`📱 Agora cada rep bem feita vale ${rate.value} min`);
    settingsScreen();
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
  const blk = $('#blocker');
  if (blk) void import('./blocker').then((m) => m.blockerCard(blk));
  bind(app, {
    profile: () => (location.hash = '#/start'),
    away: (el) => {
      const why = el.dataset.why as 'ferias' | 'doente';
      const m = modal(`<h2>${why === 'doente' ? 'Melhoras rápidas 🤒' : 'Boas férias 🏖️'}</h2><p>Quantos dias?</p>
        <div class="row wrap">${[3, 5, 7, 10, 14].map((d) => `<button class="btn ghost" data-days="${d}">${d} dias</button>`).join('')}</div>`);
      m.el.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('[data-days]');
        if (!b) return;
        const days = Number(b.dataset.days);
        const now = new Date();
        const dates = Array.from({ length: days }, (_, i) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));
        state.away = { until: dates[dates.length - 1]!, why };
        state.usedShields = [...new Set([...state.usedShields, ...dates])].sort(); // a streak fica protegida
        save();
        m.close();
        toast(why === 'doente' ? 'Descansa. A streak fica guardada.' : 'Aproveita! A streak fica guardada.');
        settingsScreen();
      });
    },
    awayEnd: () => {
      const t = dayKey(new Date());
      if (state.away) state.usedShields = state.usedShields.filter((d) => d <= t || d > state.away!.until);
      state.away = null;
      save();
      toast('Bem-vindo de volta 💪');
      settingsScreen();
    },
    export: () => void backup(),
    remind: () => {
      const days = state.profile?.days ?? [];
      if (!days.length) return toast('Escolhe primeiro os dias de treino no perfil');
      if (isNative())
        return void import('../native/device')
          .then((d) => d.scheduleReminders(days, s.remindHour))
          .then((ok) => toast(ok ? `🔔 Lembretes às ${s.remindHour}:00 nos dias de treino` : 'Autoriza as notificações nas definições do Android', 3500));
      const ics = reminderIcs(days, s.remindHour, location.href.split('#')[0]!);
      void shareFile(new File([ics], 'treino-bombado.ics', { type: 'text/calendar' }));
    },
    install: async () => {
      if (await promptInstall()) settingsScreen();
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
        <div class="row"><button class="btn ghost" data-close>Cancelar</button><button class="btn danger" id="yes">Apagar</button></div>`);
      $('#yes', m.el).onclick = resetAll;
    },
  });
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
  app.innerHTML = `<main class="screen"><a href="#/start" class="back">← Voltar</a><h1>Recuperar progresso</h1>
    <section class="card form" id="account"><p class="muted small">A carregar…</p></section></main>`;
  void import('./account').then(async (m) => {
    const sync = await import('../cloud/sync');
    sync.onStatus(() => {
      if (sync.status.email && state.profile && location.hash === '#/login') location.hash = '#/';
    });
    await m.accountCard($('#account'), 'in');
  });
}
