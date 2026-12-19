// Ecrãs principais: boas-vindas, hoje, pré-treino, progresso, exercícios e definições.
import { EX, EXERCISES } from '../data/exercises';
import { buildWorkout, dayKey, initialSlots, isGymDay, isTrainingDay, nextKind, WORKOUTS } from '../data/plan';
import { gymCheckIn } from '../game/finish';
import { confetti, fx, primeAudio } from '../game/fx';
import { ACHIEVEMENTS, levelInfo, rankFor, streak } from '../game/rewards';
import { exportData, importData, resetAll, save, state } from '../store';
import type { Profile, WorkoutKind } from '../types';
import { $, $$, app, bind, esc, fmtTime, modal, toast } from './dom';
import { figureSvg } from './figure';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const nav = (active: string) => `
  <nav class="tabbar">
    ${[
      ['#/', 'Hoje', 'M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z'],
      ['#/progress', 'Progresso', 'M4 20V10h3v10zm6 0V4h3v16zm6 0v-7h3v7z'],
      ['#/exercises', 'Exercícios', 'M2 10h3V7h2v10H5v-3H2zm20 0h-3V7h-2v10h2v-3h3zM8 11h8v2H8z'],
      ['#/settings', 'Definições', 'M12 8a4 4 0 100 8 4 4 0 000-8zm8.9 5.5l2-1.6-2-3.4-2.4.9a8 8 0 00-1.7-1L16.4 6h-4l-.4 2.4a8 8 0 00-1.7 1l-2.4-.9-2 3.4 2 1.6a8 8 0 000 2l-2 1.6 2 3.4 2.4-.9a8 8 0 001.7 1l.4 2.4h4l.4-2.4a8 8 0 001.7-1l2.4.9 2-3.4-2-1.6a8 8 0 000-2z'],
    ]
      .map(
        ([href, label, d]) =>
          `<a href="${href}" class="${active === href ? 'on' : ''}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg>${label}</a>`,
      )
      .join('')}
  </nav>`;

function playerCard() {
  const p = state.profile!;
  const lv = levelInfo(state.xp);
  const st = streak(state);
  return `
  <header class="player">
    <div class="avatar">${esc(p.name.slice(0, 1).toUpperCase())}<span class="lv">${lv.level}</span></div>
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
    <form id="ob">
      <label class="field">Como te chamas?<input name="name" required maxlength="20" value="${esc(p?.name ?? '')}" autocomplete="given-name"></label>
      <div class="field">
        <span>Teste rápido: quantas <b>flexões seguidas</b> consegues fazer com boa técnica?</span>
        <div class="mini">${figureSvg(EX['pushup']!.figure)}</div>
        <input name="maxPush" type="number" inputmode="numeric" min="0" max="150" required value="${p?.maxPush ?? ''}" placeholder="ex. 12">
      </div>
      <div class="field">
        <span>E quantas <b>elevações</b> na barra da porta? (0 é normal no início)</span>
        <div class="mini">${figureSvg(EX['pullup']!.figure)}</div>
        <input name="maxPull" type="number" inputmode="numeric" min="0" max="60" required value="${p?.maxPull ?? ''}" placeholder="ex. 0">
      </div>
      <div class="field"><span>Dias de treino em casa</span><div class="chips">${chips('days', days)}</div></div>
      <div class="field"><span>Dias em que às vezes vais ao ginásio</span><div class="chips">${chips('gym', gym)}</div></div>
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
    };
    if (!profile.days.length) return toast('Escolhe pelo menos um dia de treino');
    const retest = !p || p.maxPush !== profile.maxPush || p.maxPull !== profile.maxPull;
    state.profile = profile;
    if (retest) state.slots = { ...state.slots, ...initialSlots(profile) };
    save();
    location.hash = '#/';
  };
}

// ---------------------------------------------------------------- hoje
export function home() {
  const p = state.profile!;
  const today = new Date();
  const key = dayKey(today);
  const doneToday = state.history.some((h) => h.complete && h.date.startsWith(key));
  const gymToday = state.checkins.includes(key);
  const kind = nextKind(state.history);
  const w = WORKOUTS[kind];
  const items = buildWorkout(kind, state);
  const training = isTrainingDay(p, today);
  const gymDay = isGymDay(p, today);

  // Semana atual (segunda a domingo).
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const k = dayKey(d);
    const done = state.history.some((h) => h.complete && h.date.startsWith(k));
    const g = state.checkins.includes(k);
    const shield = state.usedShields.includes(k);
    const cls = done ? 'd-done' : g ? 'd-gym' : shield ? 'd-shield' : isTrainingDay(p, d) ? 'd-plan' : 'd-off';
    return `<div class="day ${cls} ${k === key ? 'today' : ''}"><small>${DAYS[d.getDay()]![0]}</small><i>${done ? '✓' : g ? '🏋️' : shield ? '🛡️' : d.getDate()}</i></div>`;
  }).join('');

  let hero: string;
  if (doneToday) {
    hero = `<section class="card hero done"><h2>Treino de hoje feito ✓</h2><p>O próximo é <b>${w.short}</b>: ${w.name}. Descansa e come proteína.</p>
      <button class="btn ghost" data-action="start" data-kind="${kind}">Treinar mais na mesma</button></section>`;
  } else if (gymDay && !training) {
    hero = `<section class="card hero gym"><h2>Dia de ginásio</h2>
      <p>Foste ao ginásio hoje? Regista para manter a streak.</p>
      ${gymToday ? '<p class="ok">Ginásio registado ✓</p>' : '<button class="btn big" data-action="gym">Fui ao ginásio (+60 XP)</button>'}
      <button class="btn ghost" data-action="start" data-kind="${kind}">Treinar em casa: ${w.short}</button></section>`;
  } else {
    hero = `<section class="card hero">
      <div class="tag">${training ? 'Treino de hoje' : 'Dia de descanso (opcional)'}</div>
      <h2>${w.short}</h2><p class="muted">${w.name} · ${items.length} exercícios · ~${Math.round(items.reduce((a, i) => a + i.sets, 0) * 2.2)} min</p>
      <ul class="plan">${items
        .map((i) => `<li>${figureSvg(EX[i.ex]!.figure, 'tiny')}<span>${EX[i.ex]!.name}</span><b>${i.sets}×${i.hold ? fmtTime(i.target) : i.target}</b></li>`)
        .join('')}</ul>
      <button class="btn big pulse" data-action="start" data-kind="${kind}">Começar treino</button>
    </section>`;
  }

  const recent = Object.entries(state.achievements)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([id]) => ACHIEVEMENTS.find((a) => a.id === id))
    .filter(Boolean)
    .map((a) => `<div class="badge"><span>${a!.icon}</span><small>${a!.name}</small></div>`)
    .join('');

  app.innerHTML = `
  <main class="screen">
    ${playerCard()}
    <section class="week">${week}</section>
    ${hero}
    ${recent ? `<h3>Conquistas recentes</h3><section class="badges">${recent}</section>` : ''}
  </main>${nav('#/')}`;

  bind(app, {
    start: (el) => {
      primeAudio();
      location.hash = `#/workout/${el.dataset.kind}`;
    },
    gym: () => {
      const r = gymCheckIn(state);
      save();
      if (!r) return;
      fx.setDone();
      confetti(80);
      toast(`+${r.xp} XP · Ginásio registado${r.achievements.map((a) => `<br>${a.icon} ${a.name}`).join('')}`);
      home();
    },
  });
}

// ---------------------------------------------------------------- pré-treino
export function workoutPreview(kind: WorkoutKind, onStart: () => void) {
  const w = WORKOUTS[kind];
  const items = buildWorkout(kind, state);
  app.innerHTML = `
  <main class="screen">
    <a href="#/" class="back">← Voltar</a>
    <h1>${w.short}</h1><p class="muted">${w.name}</p>
    <div class="tips card">
      <b>Como funciona</b>
      <p>Pousa o telemóvel como indicado em cada exercício, afasta-te até a app ver o corpo todo e começa. Só contam repetições completas e com boa técnica.</p>
    </div>
    ${items
      .map((i) => {
        const e = EX[i.ex]!;
        return `<article class="card ex">
          ${figureSvg(e.figure)}
          <div><h3>${e.name}</h3><p class="muted">${e.muscles}</p>
          <p class="target">${i.sets} séries × ${i.hold ? fmtTime(i.target) : `${i.target} reps`}</p>
          <p class="cam">📱 ${e.camera}</p></div>
        </article>`;
      })
      .join('')}
    <button class="btn big sticky" data-action="go">Estou pronto</button>
  </main>`;
  bind(app, { go: onStart });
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
  app.innerHTML = `
  <main class="screen">
    <h1>Progresso</h1>
    <section class="stats">
      <div><b>${lv.level}</b><small>Nível</small></div>
      <div><b>${workouts}</b><small>Treinos</small></div>
      <div><b>${reps}</b><small>Reps verificadas</small></div>
      <div><b>${streak(state)}</b><small>Streak</small></div>
    </section>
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

// ---------------------------------------------------------------- biblioteca
export function exercisesScreen() {
  const groups: [string, string[]][] = [
    ['Empurrar', ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'decline-pushup', 'pike-pushup', 'bench-dip', 'plank']],
    ['Puxar (barra da porta)', ['pullup-negative', 'chinup', 'pullup', 'dead-hang', 'hanging-knee-raise', 'leg-raise']],
    ['Pernas', ['squat', 'bulgarian-squat', 'lunge', 'glute-bridge', 'wall-sit']],
    ['Halteres', ['goblet-squat', 'db-row', 'db-curl', 'db-press', 'rdl']],
  ];
  app.innerHTML = `
  <main class="screen">
    <h1>Exercícios</h1>
    ${groups
      .map(
        ([g, ids]) => `<h3>${g}</h3>${ids
          .map((id) => {
            const e = EX[id]!;
            return `<details class="card ex"><summary>${figureSvg(e.figure, 'tiny')}<span>${e.name}<small class="muted">${e.muscles}</small></span></summary>
              ${figureSvg(e.figure)}<ul>${e.cues.map((c) => `<li>${c}</li>`).join('')}</ul><p class="cam">📱 ${e.camera}</p></details>`;
          })
          .join('')}`,
      )
      .join('')}
  </main>${nav('#/exercises')}`;
}

// ---------------------------------------------------------------- definições
export function settingsScreen() {
  const s = state.settings;
  const tg = (k: 'sound' | 'voice' | 'vibrate', label: string) =>
    `<label class="toggle"><input type="checkbox" data-set="${k}" ${s[k] ? 'checked' : ''}><span>${label}</span></label>`;
  app.innerHTML = `
  <main class="screen">
    <h1>Definições</h1>
    <section class="card form">
      ${tg('sound', 'Sons')}
      ${tg('voice', 'Contagem por voz')}
      ${tg('vibrate', 'Vibração')}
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
    <section class="card form">
      <button class="btn ghost" data-action="profile">Editar perfil, dias e halteres</button>
      <button class="btn ghost" data-action="export">Exportar progresso</button>
      <button class="btn ghost" data-action="import">Importar progresso</button>
      <button class="btn danger" data-action="reset">Apagar tudo</button>
    </section>
    <p class="muted center">Bombado v${__APP_VERSION__} · os dados ficam só neste telemóvel</p>
  </main>${nav('#/settings')}`;
  for (const el of $$<HTMLInputElement | HTMLSelectElement>('[data-set]', app)) {
    el.onchange = () => {
      const k = el.dataset.set as keyof typeof s;
      const v = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
      (s as unknown as Record<string, unknown>)[k] = k === 'restSec' ? Number(v) : v;
      save();
    };
  }
  bind(app, {
    profile: () => (location.hash = '#/start'),
    export: async () => {
      const data = exportData();
      const file = new File([data], `bombado-${dayKey(new Date())}.json`, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => {});
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
      }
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
