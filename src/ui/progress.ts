// Progresso: resumo, desafios com conquistas e recordes, e histórico com calendário.
import { EX, EXERCISES } from '../data/exercises';
import { dayOf } from '../data/plan';
import { strengthTests } from '../game/body';
import { ensureQuests, QUEST_XP, questLabel } from '../game/quests';
import { ACHIEVEMENTS, checkAchievements, levelInfo, nearest, rankFor, streak } from '../game/rewards';
import { exerciseLog, muscleSets, weeklyReps, weeksToGoal } from '../game/stats';
import { save, state } from '../store';
import { avatarSvg } from './avatar';
import { bossCard, monthActions, monthCard } from './cards';
import { barChart } from './charts';
import { app, bind, esc, fmtTime, repsText, toast } from './dom';
import { daySheet, discOf, sessionLine, sessionName, sessionSheet } from './day';
import { before, periodName, recap, worth } from '../game/recap';
import { icon } from './icons';
import { dayText, dec, empty, head, help, menu, monthGrid, nav, row, shift, today } from './shell';

function playerCard() {
  const lv = levelInfo(state.xp), st = streak(state);
  return `<section class="player card">
    <div class="avatar" title="O teu boneco fica mais musculado a cada nível">${avatarSvg(lv.level)}<span class="lv">${lv.level}</span></div>
    <div class="who"><b>${esc(state.title ?? rankFor(lv.level))}</b><div class="xpbar"><i style="width:${(lv.pct * 100).toFixed(1)}%"></i></div>
      <small class="muted">${lv.into} de ${lv.span} XP para o nível ${lv.level + 1}</small></div>
    <div class="streak ${st ? 'lit' : ''}"><span class="flame">${icon('flame', 22)}</span><b>${st}</b><small>${st === 1 ? 'dia' : 'dias'}</small></div>
  </section>`;
}

function questsCard() {
  const qd = ensureQuests(state);
  save();
  const all = qd.list.every((q) => q.done);
  return `<section class="card quests">
    <div class="qhead"><b>Missões de hoje</b><small class="muted">${all ? (qd.bonus ? 'Baú recebido' : '') : `+${QUEST_XP} XP cada, as 3 dão um baú`}</small></div>
    ${qd.list.map((q) => `<div class="quest ${q.done ? 'done' : ''}"><span>${questLabel(q)}</span><div class="qbar"><i style="width:${((q.progress / q.target) * 100).toFixed(0)}%"></i></div><small>${q.done ? '✓' : `${q.progress}/${q.target}`}</small></div>`).join('')}
  </section>`;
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
  const t = (r: { now: number; weeks: number } | null, what: string) => (r ? `<div class="li"><span>${what}</span><small>agora ${r.now}</small><b>${r.weeks === 0 ? 'Feito' : `~${r.weeks} sem.`}</b></div>` : '');
  const out = t(push, '30 flexões seguidas') + t(pull, '10 elevações seguidas');
  return out ? `<h3>Ao ritmo atual</h3><div class="list-card">${out}</div>` : '';
}

/** Séries por músculo nos últimos 7 dias. A escala vai até 12. */
function volumeCard() {
  const list = muscleSets(state.history), week = shift(today(), -6), gym = state.checkins.some((c) => c >= week);
  if (!list.some((x) => x.sets)) return '';
  return `<h3>Séries por músculo, 7 dias</h3><section class="card recovery">${list.map((x) => `<div class="rec rec-now"><span>${x.muscle}</span><div class="qbar"><i class="${x.sets >= 4 ? 'ok' : 'low'}" style="width:${Math.min(100, (x.sets / 12) * 100).toFixed(0)}%"></i></div><small>${dec(x.sets)}</small></div>`).join('')}
    <small class="muted">Um músculo que só ajuda conta meia série. Com umas 4 por semana já cresce; mais dão mais, cada vez menos.${gym ? ' O ginásio não entra aqui.' : ''}</small></section>`;
}

/** Os exercícios feitos há menos tempo, cada um com a sua página. */
function exercisesCard() {
  const list = EXERCISES.map((e) => ({ e, log: exerciseLog(state.history, e.id) })).filter((x) => x.log.length).sort((a, b) => b.log[b.log.length - 1]!.date.localeCompare(a.log[a.log.length - 1]!.date)).slice(0, 6);
  if (!list.length) return '';
  return `<h3>Evolução por exercício</h3><div class="list-card">${list.map(({ e, log }) => {
    const n = log[log.length - 1]!, hold = e.detect.kind === 'hold';
    return `<a class="li" href="#/train/ex/${e.id}"><span>${e.name}</span><small>${dayText(dayOf(n.date))}${log.length > 1 ? `. Começaste em ${hold ? fmtTime(log[0]!.best) : log[0]!.best}` : ', primeira vez'}</small><b>${hold ? fmtTime(n.best) : n.best}</b></a>`;
  }).join('')}</div>`;
}

/** O mês e o ano em curso, e o mês passado. */
function recapRows() {
  const m = today().slice(0, 7), cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);
  const list = [m, before(m), m.slice(0, 4)].filter((p) => worth(recap(state, p)));
  return list.length ? `<h3>Retrospetiva</h3>${menu(list.map((p) => {
    const r = recap(state, p);
    return row({ ic: 'calendar', href: `#/progress/recap/${p}`, title: cap(periodName(p)), sub: `${r.days} ${r.days === 1 ? 'dia' : 'dias'} de treino, ${r.reps} reps` });
  }))}` : '';
}

function summary() {
  const workouts = state.history.filter((h) => h.complete).length;
  const reps = Object.values(state.totals).reduce((a, b) => a + b, 0);
  const wk = weeklyReps(state.history);
  return `${playerCard()}
    <section class="stats"><div><b>${workouts}</b><small>Treinos</small></div><div><b>${reps}</b><small>Reps boas</small></div><div><b>${state.checkins.length}</b><small>Ginásio</small></div></section>
    ${recapRows()}${volumeCard()}${exercisesCard()}
    <h3>Reps por semana</h3><section class="card">${reps ? barChart(wk.values, wk.labels, 'repetições') : '<p class="muted small">O gráfico começa com o primeiro treino.</p>'}</section>
    ${goalLine()}${testsCard()}
    ${help('XP, streak e escudos', ['Cada rep boa dá XP, e treinos completos dão um baú.', 'A streak conta os dias em que cumpres o plano. Dias de descanso não a quebram.', `Um escudo tapa sozinho um dia falhado. Tens ${state.shields}. Ganham-se nos baús.`])}`;
}

let month: [number, number] | null = null; // mês aberto no calendário
function history() {
  const now = new Date(), [y, m] = month ?? [now.getFullYear(), now.getMonth()];
  const pre = `${y}-${String(m + 1).padStart(2, '0')}`;
  const list = state.history.map((h, i) => ({ h, i })).filter(({ h }) => dayOf(h.date).startsWith(pre)).reverse();
  const done = new Set(state.history.filter((h) => h.complete).map((h) => dayOf(h.date))), some = new Set(state.history.map((h) => dayOf(h.date)));
  const gyms = state.checkins.filter((c) => c.startsWith(pre)).sort().reverse();
  return `<section class="card">${monthGrid(y, m, (k) => {
    const gym = state.checkins.includes(k), shield = state.usedShields.includes(k);
    return { off: k > today(), cls: done.has(k) ? `done ${discOf(k)}` : gym ? 'gym' : some.has(k) ? 'some' : shield ? 'shield' : '', label: done.has(k) ? 'treino' : gym ? 'ginásio' : some.has(k) ? 'só uma série' : shield ? 'dia protegido' : '' };
  })}<p class="legend">${[['k-push', 'Empurrar'], ['k-pull', 'Puxar'], ['k-legs', 'Pernas'], ['k-full', 'Corpo inteiro'], ['k-gym', 'Ginásio'], ['some', 'Só uma série'], ['shield', 'Protegido']].map(([c, t]) => `<span><i class="${c}"></i>${t}</span>`).join('')}</p>
    <p class="muted small">Toca num dia para ver, registar ou apagar.</p></section>
    ${list.length || gyms.length ? `<h3>Treinos do mês</h3><div class="list-card">${[
      ...list.map(({ h, i }) => ({ d: h.date, t: `<button class="li" data-action="session" data-i="${i}"><span class="exh k-${h.kind}">${sessionName(h)}</span><small>${sessionLine(h)}</small><b class="when">${dayText(dayOf(h.date))}</b></button>` })),
      ...gyms.map((c) => ({ d: `${c}T23`, t: `<button class="li" data-action="day" data-k="${c}"><span class="exh k-gym">Ginásio</span><small>${state.gymParts?.[c]?.join(', ') ?? ''}</small><b class="when">${dayText(c)}</b></button>` })),
    ].sort((a, b) => b.d.localeCompare(a.d)).map((x) => x.t).join('')}</div>` : empty('dumbbell', 'Nenhum treino neste mês', 'Os treinos com a câmara entram aqui sozinhos. Os outros registas tocando no dia.')}`;
}

/** Primeiro o que está quase, depois o que já ganhou; o resto fica arrumado. */
function medals() {
  const got = ACHIEVEMENTS.filter((a) => state.achievements[a.id]).sort((a, b) => state.achievements[b.id]! - state.achievements[a.id]!);
  const near = nearest(state).slice(0, 3), rest = ACHIEVEMENTS.filter((a) => !state.achievements[a.id] && !near.some((x) => x.a === a));
  const row = (a: (typeof ACHIEVEMENTS)[number], end: string, extra = '', won = false) =>
    `<div class="medal ${won ? 'won' : ''}"><span class="coin" aria-hidden="true">${won ? a.icon : icon('lock', 18)}</span><div><b>${a.name}</b><small>${a.desc}</small>${extra}</div><small class="when">${end}</small></div>`;
  return `<h3>Conquistas, ${got.length} de ${ACHIEVEMENTS.length}</h3>
    ${near.length ? `<p class="muted small">As que estão mais perto</p><div class="medals">${near.map(({ a, n, goal }) => row(a, `${n} de ${goal}`, `<div class="qbar"><i style="width:${(n / goal) * 100}%"></i></div>`)).join('')}</div>` : ''}
    ${got.length ? `<h3>Já ganhas</h3><div class="medals">${got.map((a) => row(a, dayText(dayOf(new Date(state.achievements[a.id]!).toISOString())), '', true)).join('')}</div>` : ''}
    ${rest.length ? `<details class="fold"><summary><span><b>As outras ${rest.length}</b><small>O que ainda há para ganhar</small></span>${icon('chevron')}</summary><div class="medals">${rest.map((a) => row(a, a.xp ? `${a.xp} XP` : '')).join('')}</div></details>` : ''}`;
}

function awards() {
  const lv = levelInfo(state.xp), titles = [rankFor(lv.level), ...state.titles];
  const bests = EXERCISES.filter((e) => state.bests[e.id]);
  return `<h3>Desafios</h3>${questsCard()}${bossCard()}${monthCard()}
    ${medals()}
    <h3>Recordes</h3>${bests.length ? `<div class="list-card">${bests.map((e) => `<a class="li" href="#/train/ex/${e.id}"><span>${e.name}</span><b>${e.detect.kind === 'hold' ? fmtTime(state.bests[e.id]!) : repsText(state.bests[e.id]!)}</b></a>`).join('')}</div>` : empty('trophy', 'Ainda sem recordes', 'A melhor série de cada exercício fica aqui.')}
    <h3>Título</h3><p class="muted small">Aparece ao lado do teu nível. Os baús raros dão títulos novos.</p>
    <div class="chips">${titles.map((t, i) => `<button class="chip-btn ${(state.title ?? titles[0]) === t ? 'on' : ''}" data-action="title" data-i="${i}">${esc(t)}</button>`).join('')}</div>`;
}

export function progressScreen(tab = '') {
  const redraw = () => progressScreen(tab);
  // As do ginásio e as de registos à mão não passam pelo fim de um treino: contam-se aqui.
  if (tab === 'awards') {
    const fresh = checkAchievements(state);
    if (fresh.length) {
      save();
      toast(fresh.length === 1 ? `Nova conquista: ${fresh[0]!.name}` : `${fresh.length} conquistas novas`);
    }
  }
  app.innerHTML = `<main class="screen">${head({ title: 'Progresso', tabs: [['#/progress', 'Resumo', tab !== 'history' && tab !== 'awards'], ['#/progress/awards', 'Desafios', tab === 'awards'], ['#/progress/history', 'Histórico', tab === 'history']] })}
    ${tab === 'history' ? history() : tab === 'awards' ? awards() : summary()}</main>${nav('#/progress')}`;
  bind(app, {
    ...monthActions(redraw),
    title: (el) => {
      const i = Number(el.dataset.i);
      state.title = i === 0 ? null : state.titles[i - 1]!;
      save();
      redraw();
    },
    session: (el) => sessionSheet(state.history[Number(el.dataset.i)]!, redraw),
    day: (el) => daySheet(el.dataset.k!, redraw),
  });
  app.querySelector('.cal')?.addEventListener('click', (e) => {
    const t = e.target as Element, mv = t.closest<HTMLElement>('[data-month]'), d = t.closest<HTMLElement>('[data-k]');
    if (mv) {
      const now = new Date(), [y, m] = month ?? [now.getFullYear(), now.getMonth()];
      const n = new Date(y, m + Number(mv.dataset.month), 1);
      if (n > now) return;
      month = [n.getFullYear(), n.getMonth()];
      redraw();
    } else if (d) daySheet(d.dataset.k!, redraw);
  });
}
