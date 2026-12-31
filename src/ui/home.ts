// Hoje: o treino do dia e o estado de cada área numa linha. Nada se configura aqui.
import { buildWorkout, coach, comeback, dayKey, dayOf, isGymDay, isTrainingDay, todayKind, WORKOUTS } from '../data/plan';
import { isHoliday } from '../data/holidays';
import { targets } from '../game/body';
import { bankCap, gymMinNow, screenBalance } from '../game/extras';
import { awayNow } from '../game/records';
import { streak } from '../game/rewards';
import { isAndroidApp } from '../native/blocker';
import { state } from '../store';
import { planMinutes } from '../game/sequence';
import { payBoss } from './cards';
import { app, bind, esc, toast } from './dom';
import { askGymParts, checkGym, daySheet, discOf } from './day';
import { eaten } from './food';
import { icon } from './icons';
import { newsRow, newsSeen } from './news';
import { offered, periodName } from '../game/recap';
import { menu, nav, row, shortDay } from './shell';
import { morningCard, sleepActions } from './sleep';

const INITIAL = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const HOME_SWAP = 'bombado.homeSwap';
const MOTTO = [
  'Cada rep bem feita conta. As outras não.',
  'Começa pela primeira série. O resto vem.',
  'O músculo cresce com o que repetes, não com o que planeias.',
  'Dez minutos hoje valem mais que uma hora amanhã.',
  'Desce devagar, sobe com força.',
  'Ninguém se arrepende de ter treinado.',
  'Os reels esperam. O treino não.',
];

const SKIP = 'bombado.sleepSkip', BED = 'bombado.bed';
/** Hora de deitar escolhida no bloqueio (min desde a meia-noite, até 25h30). Sem ela, 23h30. */
function nightNow(now: Date) {
  const raw = Number(localStorage.getItem(BED) ?? -1), bed = raw < 0 ? 23 * 60 + 30 : raw < 720 ? raw + 1440 : raw;
  const h = now.getHours(), t = (h < 4 ? h + 24 : h) * 60 + now.getMinutes();
  return { night: t >= bed - 90, bed: `${Math.floor(bed / 60) % 24}:${String(bed % 60).padStart(2, '0')}` };
}

export function home() {
  const p = state.profile!, now = new Date(), key = dayKey(now);
  const doneToday = state.history.some((h) => h.complete && dayOf(h.date) === key);
  const gymToday = state.checkins.includes(key);
  const training = isTrainingDay(p, now);
  // Dia de ginásio em que não dá para ir: escolhe-se treinar em casa (fica guardado só para hoje).
  const atHomeToday = localStorage.getItem(HOME_SWAP) === key;
  const gymDay = isGymDay(p, now) && !atHomeToday;
  const main = todayKind(state, doneToday ? new Date(now.getTime() + 864e5) : now);
  // Plano de fim de semana: nos dias úteis propõe o treino rápido (opcional, dá minutos de reels).
  const quickDay = main === 'full' && !training && !isGymDay(p, now);
  const kind = quickDay ? 'quick' : main;
  const w = WORKOUTS[kind], items = buildWorkout(kind, state), back = comeback(state, now);
  const away = awayNow(state);

  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i), k = dayKey(d);
    const done = state.history.some((h) => h.complete && dayOf(h.date) === k);
    const g = state.checkins.includes(k), shield = state.usedShields.includes(k);
    const cls = done ? 'd-done' : g ? 'd-gym' : shield ? 'd-shield' : isTrainingDay(p, d) ? 'd-plan' : 'd-off';
    const inner = `<small>${INITIAL[d.getDay()]}</small><i>${done ? icon('check', 18) : g ? icon('dumbbell', 18) : shield ? '–' : d.getDate()}</i>`;
    return d <= now ? `<button data-action="day" data-k="${k}" class="day ${cls} ${discOf(k)} ${k === key ? 'today' : ''}" aria-label="${shortDay(k)}">${inner}</button>` : `<div class="day ${cls}">${inner}</div>`;
  }).join('');

  // Uma frase só: o aviso do treinador se houver, senão uma frase do dia.
  const line = back.factor < 1 ? `Voltas ao fim de ${back.days} dias: hoje é mais leve para entrares bem.` : coach(state, now, kind).notes[0] ?? MOTTO[(now.getDate() + now.getMonth()) % MOTTO.length]!;
  const mins = planMinutes(items, state.settings.alternate, state.settings.restSec);
  // Um só caminho para treinar: o plano, com a pergunta das dores, e daí começa-se.
  const go = (label: string, cls = 'primary') => `<a class="btn ${cls}" href="#/workout/${kind}">${icon('play', 20)} ${label}</a>`;
  const gymBtn = `<button class="btn primary" data-action="gym">${icon('dumbbell', 20)} Fui ao ginásio</button>`;
  const sl = state.sleep.find((x) => x.date === key), { night, bed } = nightNow(now);
  // Um cartão de cada vez, conforme a hora: a noite, o treino, os minutos ganhos, e deitar.
  const asks = !away && !night && !sl && now.getHours() < 15 && !doneToday && localStorage.getItem(SKIP) !== key;
  const won = Math.round(state.history.filter((h) => dayOf(h.date) === key).reduce((a, h) => a + (h.minutes ?? 0), 0));

  let hero: string;
  if (away) {
    const trip = away.why === 'ferias';
    hero = `<section class="hero"><p class="eyebrow">${trip ? 'Férias' : 'Doente'}</p><h2>Até ${shortDay(away.until)}</h2>
      <p class="muted">A streak está guardada. ${trip ? `${away.block ? 'Sem bloqueio à noite.' : 'Reels livres.'}${doneToday ? ' Treino de hoje feito.' : ' Se treinares, os minutos contam na mesma.'}` : 'Quando voltares, os alvos baixam um pouco.'}</p>
      ${trip ? go(doneToday ? 'Treinar outra vez' : 'Treinar (opcional)') : ''}
      <a class="btn text" href="#/train/pause">${trip ? 'Mudar as datas' : 'Já estou melhor'}</a></section>`;
  } else if (asks) {
    hero = morningCard(true);
  } else if (night) {
    const late = doneToday || gymToday ? '' : gymDay ? gymBtn.replace('primary', 'text') : training ? go('Ainda vou treinar', 'text') : '';
    hero = `<section class="hero night"><p class="eyebrow">${doneToday || gymToday ? `${icon('check', 16)} Treino feito` : 'O dia está a acabar'}</p><h2>Deitar às ${bed}</h2>
      <p class="muted" id="nightAlarm">${isAndroidApp() ? 'A ver o despertador…' : 'Dormir 7 a 9 horas é quando o músculo cresce.'}</p>
      <a class="btn secondary" href="#/workout/mobility">${icon('stretch', 18)} Soltar o corpo, 3 min</a>${isAndroidApp() ? '<a class="btn text" href="#/sleep/alarm">Deitar e acordar</a>' : ''}${late}</section>`;
  } else if (doneToday) {
    hero = `<section class="hero"><p class="eyebrow ok">${icon('check', 16)} Treino feito</p><h2>${won ? `+${won} min` : 'Boa'}</h2>
      <p class="muted">${won ? 'Ganhos hoje, para gastar em reels. ' : ''}A seguir no plano: ${w.short}.</p>
      <a class="btn secondary" href="#/workout/mobility">${icon('stretch', 18)} Mobilidade, 5 min</a></section>`;
  } else if (gymToday) {
    const parts = state.gymParts?.[key];
    hero = `<section class="hero"><p class="eyebrow ok">${icon('check', 16)} Feito hoje</p><h2>Ginásio feito</h2>
      <p class="muted">${parts?.length ? `${parts.join(', ')}. Descansam em casa hoje e amanhã.` : 'Diz o que treinaste, para o plano de casa poupar esses músculos.'}</p>
      <button class="btn ${parts?.length ? 'text' : 'secondary'}" data-action="gymParts">${parts?.length ? 'Mudar o que treinei' : 'Dizer o que treinei'}</button></section>`;
  } else if (gymDay) {
    hero = `<section class="hero k-gym"><p class="eyebrow">Dia de ginásio</p><h2>Hoje é no ginásio</h2>
      <p class="muted">Quando voltares, regista: mantém a streak e dá ${gymMinNow(state)} min de reels.</p>
      ${gymBtn}<button class="btn text" data-action="swap">Hoje não dá, treino em casa</button></section>`;
  } else {
    const eyebrow = atHomeToday ? 'Em casa, em vez do ginásio' : training ? (isHoliday(now) && !p.days.includes(now.getDay()) ? 'Feriado, dia de treino' : 'Treino de hoje') : quickDay ? 'Opcional' : 'Descanso';
    hero = `<section class="hero k-${kind}"><p class="eyebrow">${eyebrow}</p><h2>${w.short}</h2>
      <p class="meta">${items.length} exercícios, cerca de ${mins} min</p><p class="motto">${esc(line)}</p>
      ${go('Começar treino')}${atHomeToday ? '<button class="btn text" data-action="unswap">Afinal vou ao ginásio</button>' : ''}</section>`;
  }

  payBoss();
  const st = streak(state), bal = screenBalance(state), cap = bankCap(state);
  const f = eaten(key), goal = targets(state).protein;
  const past = offered(state, now);
  const bar = (pct: number) => `<i class="ri-bar"><i style="width:${Math.min(100, Math.max(0, pct))}%"></i></i>`;
  app.innerHTML = `
  <main class="screen home">
    <header class="hello">
      <div><p class="eyebrow">${now.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>Olá, ${esc(p.name)}</h1></div>
      <a class="streak-pill ${st ? 'lit' : ''}" href="#/progress" aria-label="${st} dia${st === 1 ? '' : 's'} seguido${st === 1 ? '' : 's'}">${icon('flame', 18)}<b>${st}</b></a>
      <a class="gear" href="#/search" aria-label="Procurar">${icon('search', 22)}</a>
      <a class="gear" href="#/settings" aria-label="Definições">${icon('gear', 22)}</a>
    </header>
    <div id="health"></div>
    <nav class="week" aria-label="Esta semana">${week}</nav>
    ${hero}
    ${menu([
      past && localStorage.getItem('bombado.recap') !== past ? row({ ic: 'calendar', href: `#/progress/recap/${past}`, title: past.length === 4 ? `O teu ano de ${past}` : `O teu mês de ${periodName(past)}`, sub: 'A retrospetiva está pronta' }) : '',
      row({ ic: 'phone', href: '#/reels', title: `<span id="bal">${bal}</span> min de reels${bal >= cap ? ', cheio' : ''}`, sub: isAndroidApp() ? 'A verificar o bloqueio…' : `Cada rep bem feita vale ${String(state.settings.minPerRep || 1).replace('.', ',')} min`, subId: 'blkState' }),
      row({ ic: 'food', href: '#/food', title: `${f.g} g de proteína`, sub: `${f.g >= goal ? 'Meta cumprida' : `Faltam ${goal - f.g} g`}${bar((f.g / goal) * 100)}` }),
    ])}
    ${newsRow()}
  </main>${nav('#/')}`;

  bind(app, {
    sleepSkip: () => {
      localStorage.setItem(SKIP, key);
      home();
    },
    newsOff: () => {
      newsSeen();
      home();
    },
    gym: () => checkGym(home),
    gymParts: () => askGymParts(key, home),
    swap: () => {
      localStorage.setItem(HOME_SWAP, key);
      home();
    },
    unswap: () => {
      localStorage.removeItem(HOME_SWAP);
      home();
    },
    day: (el) => daySheet(el.dataset.k!, home),
    ...sleepActions(home),
  });
  if (isAndroidApp()) {
    void blockLine('blkState');
    void healthCard();
    if (document.getElementById('nightAlarm')) void nightLine();
  }
}

/** À noite: a que horas toca o despertador. */
async function nightLine() {
  const { alarm } = await import('../native/alarm');
  const s = await (await alarm()).status().catch(() => null), el = document.getElementById('nightAlarm');
  if (!el) return;
  el.textContent = s?.next && s.next - Date.now() < 24 * 36e5 ? `O despertador toca às ${new Date(s.next).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}.` : 'Nenhum despertador ligado para amanhã.';
}

/** No topo do Hoje: cada acesso que falta, com o botão que o resolve. Volta a ver quando se regressa das definições. */
async function healthCard() {
  const { problems } = await import('../native/health');
  const el = document.getElementById('health');
  const draw = async () => {
    const list = await problems().catch(() => []);
    if (!el?.isConnected) return document.removeEventListener('visibilitychange', back);
    el.innerHTML = list.length ? `<section class="health"><b>${list.length === 1 ? 'Falta uma coisa' : `Faltam ${list.length} coisas`}</b>${list.map((p, i) => `<p>${p.text}</p><button class="btn secondary" data-fix="${i}">${p.button}</button>${p.hide ? `<button class="btn text" data-hide="${i}">Esconder por uma semana</button>` : ''}`).join('')}</section>` : '';
    for (const b of el.querySelectorAll<HTMLElement>('[data-fix]'))
      b.onclick = () => void list[Number(b.dataset.fix)]!.fix().then(draw).catch(() => toast('Não consegui abrir. Vai às definições do Android.'));
  };
  el?.addEventListener('click', (e) => {
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-hide]')?.dataset.hide;
    if (i === undefined) return;
    void problems().then((l) => (l.find((p) => p.hide)?.hide?.(), draw())).catch(() => {});
  });
  const back = () => {
    if (document.visibilityState === 'visible') void draw();
  };
  document.addEventListener('visibilitychange', back);
  await draw();
}

/** Uma linha com o estado do bloqueio (só na app Android). */
export async function blockLine(id: string) {
  const { blocker } = await import('../native/blocker');
  const st = await (await blocker()).status().catch(() => null);
  const el = document.getElementById(id);
  if (st) {
    try {
      localStorage.setItem(BED, String(st.bed));
    } catch { /* sem espaço: fica a hora de antes */ }
  }
  if (!st || !el) return;
  const stalled = st.service && st.running === false;
  const off = !st.service || !st.enabled || stalled;
  el.classList.toggle('bad', off);
  el.textContent = stalled ? 'O Android parou o bloqueio' : !st.service ? 'Bloqueio desligado: falta dar acesso' : !st.enabled ? 'Bloqueio desligado' : (st.testUntil ?? 0) > Date.now() ? `Emergência: tudo aberto até às ${new Date(st.testUntil!).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` : st.focusUntil ? `Modo foco até às ${new Date(st.focusUntil).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` : st.freeTrip ? 'Férias: reels livres' : st.bedtimeNow ? 'Hora de dormir: tudo bloqueado' : st.homeNow || st.where === 'always' ? 'Bloqueio ligado' : 'Fora de casa: sem bloqueio';
}
