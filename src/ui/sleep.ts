// Sono: noites e sonecas, despertador e hora de deitar.
import { dayKey, dayOf } from '../data/plan';
import { removeNight, setNight } from '../game/records';
import { addNap, fmtHours, napMin, removeNap, sleepHours } from '../game/sleep';
import { isAndroidApp } from '../native/blocker';
import { save, state } from '../store';
import { barChart } from './charts';
import { $, app, bind, modal, report, toast } from './dom';
import { icon } from './icons';
import { dateOf, dayText, editSheet, empty, head, help, nav, shift, today, undoable } from './shell';

let more = false; // lista de noites completa
const FEEL = ['Cansado', 'Normal', 'Com energia'] as const;

/** 0 a 100: sono (50), sensação (20), músculos recuperados (30, menos se treinou ontem). */
export function recoveryScore(now = new Date()) {
  const sl = state.sleep.find((x) => x.date === dayKey(now));
  if (!sl) return null;
  const sleepPts = Math.max(0, Math.min(50, (((sleepHours(state, sl.date) ?? sl.h) - 4) / 4) * 50));
  const y = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const trainedYesterday = state.history.some((h) => h.complete && dayOf(h.date) === y) || state.checkins.includes(y);
  const pain = state.pain.find((x) => x.date === dayKey(now))?.areas.length ?? 0;
  return Math.round(sleepPts + sl.feel * 10 + (trainedYesterday ? 18 : 30) - pain * 10);
}

/** De manhã, em dois toques: horas e como te sentes. */
export function morningCard(skip = false) {
  const h = Number(sessionStorage.getItem('bombado.sleepH') || 0);
  return `<section class="card morning"><b>${h ? 'E como te sentes?' : `${new Date().getHours() < 12 ? 'Bom dia. ' : ''}Quantas horas dormiste?`}</b>
    <div class="chips fill">${h ? FEEL.map((f, i) => `<button class="chip-btn" data-action="feel" data-v="${i}">${f}</button>`).join('') : [5, 6, 7, 8, 9].map((v) => `<button class="chip-btn" data-action="sleepH" data-v="${v}">${v} h</button>`).join('')}</div>
    <button class="btn text" data-action="${h ? 'sleepBack' : 'night'}">${h ? 'Mudar as horas' : 'Outro valor'}</button>${skip && !h ? '<button class="btn text" data-action="sleepSkip">Agora não</button>' : ''}</section>`;
}

function nightSheet(date: string, done: () => void) {
  const n = state.sleep.find((x) => x.date === date);
  const m = editSheet({
    title: n ? 'Corrigir a noite' : 'Registar uma noite',
    text: 'A noite conta para o dia em que acordaste.',
    fields: [
      { name: 'date', label: 'Acordei em', type: 'date', value: date, max: today(), min: shift(today(), -89), need: true },
      { name: 'h', label: 'Horas dormidas', type: 'number', value: n?.h ?? 7.5, min: 0, max: 16, step: 0.25, need: true, hint: '7,5 são 7 horas e meia' },
      { name: 'feel', label: 'Acordei', type: 'pick', value: n?.feel ?? 1, options: FEEL.map((f, i) => [String(i), f]) },
    ],
    onSave: (v) => {
      const h = Number(v.h);
      if (!v.date || !Number.isFinite(h) || h < 0 || h > 16) return 'Escreve entre 0 e 16 horas';
      if (n && v.date !== date) removeNight(state, date);
      setNight(state, v.date!, h, Number(v.feel) as 0 | 1 | 2);
      save();
      toast('Noite guardada');
      done();
    },
    onDelete: n ? () => undoable('Noite apagada', ['sleep', 'deleted'], () => removeNight(state, date), done) : undefined,
  });
  // As sonecas desse dia corrigem-se aqui, também nos dias que já passaram.
  const box = document.createElement('div');
  box.innerHTML = `<h3>Sonecas, ${dayText(date).toLowerCase()}</h3><div class="naps">${(state.naps?.[date] ?? []).map((v, i) => `<button class="chip-btn on" data-nd="${i}" aria-label="Apagar soneca de ${v} min">${v} min ✕</button>`).join('')}<button class="chip-btn" data-nadd>${icon('plus', 16)} Soneca</button></div>`;
  $('form', m.el).after(box);
  box.onclick = (e) => {
    const d = (e.target as HTMLElement).closest<HTMLElement>('[data-nd]'), a = (e.target as HTMLElement).closest('[data-nadd]');
    if (!d && !a) return;
    m.close();
    if (d) undoable('Soneca apagada', ['naps'], () => removeNap(state, Number(d.dataset.nd), date), done);
    else askNap(date, done);
  };
}

function askNap(k: string, done: () => void) {
  const m = modal(`<h2>Quanto durou a soneca?</h2><p class="muted">Soma ao sono de ${dayText(k).toLowerCase()}.</p>
    <div class="chips">${[10, 20, 30, 45, 60, 90].map((v) => `<button class="chip-btn" data-nap="${v}">${v < 60 ? `${v} min` : v === 60 ? '1 h' : '1 h 30'}</button>`).join('')}</div>
    <div class="rate"><input id="napMin" type="number" inputmode="numeric" min="1" max="300" placeholder="Outra" aria-label="Minutos"><span>min</span><button class="btn secondary" id="napOk">Guardar</button></div>`);
  const put = (v: number) => {
    if (!addNap(state, v, k)) return toast('Escreve entre 1 e 300 minutos');
    save();
    m.close();
    toast(`Soneca de ${Math.round(v)} min guardada`);
    done();
  };
  m.el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-nap]');
    if (b) put(Number(b.dataset.nap));
  });
  $('#napOk', m.el).onclick = () => put(Number($<HTMLInputElement>('#napMin', m.el).value));
}

/** Ações da manhã (também usadas no Hoje). */
export const sleepActions = (redraw: () => void) => ({
  sleepH: (el: HTMLElement) => {
    sessionStorage.setItem('bombado.sleepH', el.dataset.v!);
    redraw();
  },
  sleepBack: () => {
    sessionStorage.removeItem('bombado.sleepH');
    redraw();
  },
  feel: (el: HTMLElement) => {
    const h = Number(sessionStorage.getItem('bombado.sleepH') || 7);
    sessionStorage.removeItem('bombado.sleepH');
    setNight(state, today(), h, Number(el.dataset.v) as 0 | 1 | 2);
    save();
    redraw();
  },
  night: (el: HTMLElement) => nightSheet(el.dataset.k ?? today(), redraw),
});

/** Horas de sono das últimas 2 semanas, com as sonecas. */
function chart() {
  const days = Array.from({ length: 14 }, (_, i) => shift(today(), i - 13));
  const vals = days.map((k) => Math.round(((state.sleep.find((x) => x.date === k)?.h ?? 0) + napMin(state, k) / 60) * 10) / 10);
  const got = vals.filter(Boolean);
  return got.length > 1 ? `<h3>Últimas 2 semanas</h3><section class="card"><b class="chart-t">Média de ${fmtHours(Math.round((got.reduce((a, b) => a + b, 0) / got.length) * 4) / 4)} nos dias registados</b>${barChart(vals, days.map((d) => String(dateOf(d).getDate())), 'horas')}</section>` : '';
}

function nights() {
  const k = today(), sl = state.sleep.find((x) => x.date === k), r = recoveryScore();
  const naps = state.naps?.[k] ?? [];
  const days = [...new Set([...state.sleep.map((x) => x.date), ...Object.keys(state.naps ?? {}).filter((d) => napMin(state, d))])].sort().reverse().slice(0, 30);
  return `${sl
    ? `<section class="card big-row"><div><b class="score ${r! >= 75 ? 'ok' : r! >= 50 ? '' : 'low'}">${r}</b><small>Recuperação</small></div><div class="grow"><b>${r! >= 75 ? 'Dia para puxar' : r! >= 50 ? 'Dia normal' : 'Dia leve'}</b><small class="muted">${fmtHours(sleepHours(state, k) ?? sl.h)} de sono · ${FEEL[sl.feel]}</small></div><button class="btn text" data-action="night">Corrigir</button></section>`
    : morningCard()}
    <h3>Soneca</h3>${isAndroidApp() ? '<div id="napCard"></div>' : ''}
    <div class="naps">${naps.map((m, i) => `<button class="chip-btn on" data-action="napDel" data-k="${k}" data-i="${i}" aria-label="Apagar soneca de ${m} min">${m} min ✕</button>`).join('')}
      <button class="chip-btn" data-action="nap">${icon('plus', 16)} Já dormi uma</button></div>
    ${chart()}
    <div class="h-row"><h3>Registos</h3><button class="btn text" data-action="night" data-k="${shift(k, -1)}">${icon('plus', 16)} Outra noite</button></div>
    ${days.length ? `<div class="list-card">${days.slice(0, more ? 30 : 7).map((d) => {
      const n = state.sleep.find((x) => x.date === d), nap = napMin(state, d);
      return `<button class="li" data-action="night" data-k="${d}"><span>${dayText(d)}</span><small>${n ? FEEL[n.feel] : 'Só soneca'}${nap ? ` · soneca ${nap} min` : ''}</small><b>${n ? fmtHours(n.h) : '–'}</b></button>`;
    }).join('')}</div>${days.length > 7 && !more ? '<button class="btn text" data-action="more">Ver mais noites</button>' : ''}` : empty('moon', 'Ainda sem noites', 'Regista a primeira em cima. Com uma semana já vês a tua média.')}
    ${help('Para que serve', ['Com menos de 6 h ao todo, o treino desse dia fica mais leve.', 'As sonecas somam ao sono do dia.', 'A recuperação junta as horas, como te sentes e se treinaste ontem.'])}`;
}

/** Soneca com despertador: marca-se, e ao acordar fica registada. */
async function napCard(el: HTMLElement, redraw: () => void) {
  const { alarm, settleNap } = await import('../native/alarm');
  if (await settleNap()) return redraw();
  const a = await alarm(), s = await a.status(), on = (s.napAt ?? 0) > Date.now();
  if (!el.isConnected) return;
  el.innerHTML = `<section class="card focus">${on
    ? `<b class="big">Acordas às ${new Date(s.napAt!).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</b><p class="muted small">Pousa o telemóvel. Ao acordares, a soneca fica registada.</p><div class="row"><button class="btn secondary" data-nap-end>Já acordei</button></div>`
    : `<p class="muted small">Escolhe e dorme: o telemóvel acorda-te e regista-a. Com 20 min acordas leve; 90 min são um ciclo inteiro.</p><div class="row">${[15, 20, 30, 90].map((m) => `<button class="btn secondary" data-nap-go="${m}">${m} min</button>`).join('')}</div>`}</section>`;
  el.onclick = async (e) => {
    const t = e.target as HTMLElement, go = t.closest<HTMLElement>('[data-nap-go]')?.dataset.napGo;
    try {
      if (go) {
        await a.nap({ minutes: Number(go) });
        toast(s.notifications ? 'Dorme bem' : 'Dorme bem. Liga as notificações, senão o alarme pode não abrir o ecrã.', 3500);
        await napCard(el, redraw);
      } else if (t.closest('[data-nap-end]')) {
        const min = await settleNap(true);
        toast(min ? `Soneca de ${min} min registada` : 'Soneca cancelada');
        redraw();
      }
    } catch (err) {
      report('soneca', err);
      toast('Não consegui marcar o despertador. Vê os acessos em Sono, Deitar e acordar.', 4000);
    }
  };
}

export function sleepScreen(tab = '') {
  const on = isAndroidApp() ? tab : '';
  const redraw = () => sleepScreen(tab);
  app.innerHTML = `<main class="screen">${head({
    title: 'Sono',
    tabs: isAndroidApp() ? [['#/sleep', 'Noites', !on], ['#/sleep/alarm', 'Deitar e acordar', !!on]] : undefined,
  })}
    ${on ? `<h3>Acordar</h3><section class="group" id="alarmCard"><p class="muted small">A carregar…</p></section>
      ${help('Como funciona', ['O som cala-se quando começas as flexões ou a escrever a frase. Se parares 10 segundos, volta a tocar alto.', 'Pousa o telemóvel no chão, de pé e virado para ti, com luz acesa: a câmara precisa de te ver.', 'As flexões também dão minutos de reels.', 'Em emergência escreves uma frase comprida sem erros. Sem resposta, pára ao fim de 45 minutos.'])}
      <h3>Deitar</h3><section class="group" id="sleepNative"><p class="muted small">A carregar…</p></section>`
    : nights()}
  </main>${nav('#/sleep')}`;
  const nc = document.getElementById('napCard');
  if (nc) void napCard(nc, redraw).catch((e) => report('soneca', e));
  const al = document.getElementById('alarmCard'), sn = document.getElementById('sleepNative');
  if (al) void import('./alarm').then((m) => m.alarmCard(al)).catch(() => (al.innerHTML = '<p class="bad small">Não consegui abrir o despertador. Fecha a app e volta a abrir.</p>'));
  if (sn) void import('./blocker').then((m) => m.blockerCard(sn, 'sleep')).catch(() => (sn.innerHTML = '<p class="bad small">O Android não respondeu. Fecha a app e volta a abrir.</p>'));
  bind(app, {
    ...sleepActions(redraw),
    more: () => {
      const y = window.scrollY;
      more = true;
      redraw();
      window.scrollTo(0, y);
    },
    nap: () => askNap(today(), redraw),
    napDel: (el) => undoable('Soneca apagada', ['naps'], () => removeNap(state, Number(el.dataset.i), el.dataset.k), redraw),
  });
}
