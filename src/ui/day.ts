// O que se fez num dia: ver, registar à mão e apagar. Usado pela semana do Hoje e pelo Histórico.
import { EX } from '../data/exercises';
import { dayOf, WORKOUTS } from '../data/plan';
import { dayStatus, gymCheckIn, logDay, MANUAL_XP, unlogDay, type DayLog } from '../game/finish';
import { confetti, fx } from '../game/fx';
import { removeSession } from '../game/records';
import { BONUS } from '../game/rewards';
import { save, state } from '../store';
import type { GymPart, SessionLog } from '../types';
import { $, esc, fmtTime, modal, toast, repsText } from './dom';
import { icon } from './icons';
import { dateOf, shortDay, today, undoable } from './shell';

const PART: GymPart[] = ['peito', 'costas', 'ombros', 'bíceps', 'tríceps', 'antebraços', 'abdómen', 'pernas'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Depois do ginásio: que músculos treinaste? A app poupa-os em casa hoje e amanhã. */
export function askGymParts(key: string, done: () => void) {
  const sel = new Set((state.gymParts?.[key] ?? []).flatMap((p): GymPart[] => (p === 'braços' ? ['bíceps', 'tríceps'] : [p])));
  const m = modal(`<h2>O que treinaste?</h2><p class="muted">Esses músculos descansam nos treinos de casa hoje e amanhã.</p>
    <div class="chips gp">${PART.map((p) => `<button class="chip-btn ${sel.has(p) ? 'on' : ''}" data-p="${p}">${cap(p)}</button>`).join('')}</div>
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
    state.gymParts = { ...(state.gymParts ?? {}), [key]: PART.filter((p) => sel.has(p)) };
    save();
    m.close();
    done();
  };
}

export function checkGym(done: () => void) {
  const r = gymCheckIn(state);
  save();
  if (!r) return;
  fx.setDone();
  confetti(80);
  toast(`+${r.xp} XP · ginásio registado`);
  askGymParts(today(), done);
}

/** A cor do disco desse dia: a do treino completo, ou giz se foi ginásio. */
export const discOf = (k: string) => {
  const h = state.history.filter((x) => x.complete && dayOf(x.date) === k).pop();
  return h ? `k-${h.kind}` : state.checkins.includes(k) ? 'k-gym' : '';
};
export const sessionsOf = (k: string) => state.history.filter((h) => dayOf(h.date) === k);
export const sessionName = (h: SessionLog) => (h.kind === 'snack' && h.sets[0] ? (EX[h.sets[0].ex]?.name ?? 'Série') + (h.sets[0].c ? ', 1 minuto' : '') : h.name ? esc(h.name) : WORKOUTS[h.kind].short);
export const sessionLine = (h: SessionLog) => (h.manual ? 'Registado à mão' : [h.reps ? repsText(h.reps) : '', h.minutes ? `${h.minutes} min` : '', h.complete || h.kind === 'snack' || h.kind === 'mobility' ? '' : 'incompleto'].filter(Boolean).join(' · ') || 'Feito');

const EFFORT = ['fácil', 'bom', 'quase falhou'];
/** Detalhe de um treino, série a série, com a opção de o apagar. */
export function sessionSheet(h: SessionLog, done: () => void) {
  const by = new Map<string, SessionLog['sets']>();
  for (const s of h.sets) by.set(s.ex, [...(by.get(s.ex) ?? []), s]);
  const time = h.manual ? '' : `, ${new Date(h.date).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
  const m = modal(`<h2>${sessionName(h)}</h2><p class="muted">${shortDay(dayOf(h.date))}${time}</p>
    <div class="stats"><div><b>${h.reps}</b><small>Reps</small></div><div><b>${h.minutes ?? 0}</b><small>Min ganhos</small></div><div><b>${h.xp}</b><small>XP</small></div></div>
    ${[...by].map(([ex, sets]) => `<div class="set-line"><a href="#/train/ex/${ex}">${EX[ex]?.name ?? ex}</a><span>${sets.map((s) => `${EX[ex]?.detect.kind === 'hold' ? fmtTime(s.done) : s.done}${s.t ? ' (teste)' : ''}`).join(' · ')}</span>${sets.some((s) => s.e !== undefined) ? `<small class="muted">${sets.filter((s) => s.e !== undefined).map((s) => EFFORT[s.e!]).join(', ')}</small>` : ''}</div>`).join('') || '<p class="muted small">Registado à mão, sem séries.</p>'}
    <button class="btn danger" id="sDel">Apagar treino</button><button class="btn text" data-close>Fechar</button>`);
  $('#sDel', m.el).onclick = () => {
    m.close();
    undoable('Treino apagado, com o XP e os minutos dele', ['history', 'xp', 'totals', 'bests', 'screenSpent', 'deleted'], () => (h.manual ? unlogDay(state, dayOf(h.date), 'manual') : removeSession(state, h.date, h.kind)), done);
  };
}

/** Tudo o que há num dia, e registar o que falta. */
export function daySheet(k: string, done: () => void) {
  const st = dayStatus(state, k), list = sessionsOf(k), date = dateOf(k);
  const m = modal(`<h2>${date.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${list.length || st.gym ? `<div class="menu">${list.map((h, i) => `<button class="row-item" data-s="${i}"><span class="ri-icon">${icon(h.manual ? 'check' : 'dumbbell')}</span><span class="ri-text"><b>${sessionName(h)}</b><small>${sessionLine(h)}</small></span>${icon('chevron')}</button>`).join('')}
      ${st.gym ? `<button class="row-item" data-parts><span class="ri-icon">${icon('trophy')}</span><span class="ri-text"><b>Ginásio</b><small>${state.gymParts?.[k]?.join(', ') || 'Toca para dizer o que treinaste'}</small></span>${icon('chevron')}</button>` : ''}</div>` : '<p class="muted">Nada registado neste dia.</p>'}
    ${st.gym ? '<button class="btn text" data-ungym>Tirar o ginásio</button>' : `<button class="btn secondary" data-log="gym">Fui ao ginásio (+${BONUS.gym} XP)</button>`}
    ${st.manual || st.camera ? '' : `<p class="muted small">Treinaste em casa sem a câmara? Conta para a streak, com menos XP (+${MANUAL_XP}).</p>
    <div class="grid2">${(['full', 'push', 'pull', 'legs'] as const).map((w) => `<button class="btn secondary" data-log="${w}">${WORKOUTS[w].short}</button>`).join('')}</div>`}
    <button class="btn text" data-close>Fechar</button>`);
  m.el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const s = t.closest<HTMLElement>('[data-s]'), log = t.closest<HTMLElement>('[data-log]');
    if (s) return m.close(), sessionSheet(list[Number(s.dataset.s)]!, done);
    if (t.closest('[data-parts]')) return m.close(), askGymParts(k, done);
    if (t.closest('[data-ungym]')) {
      m.close();
      return undoable('Ginásio tirado deste dia', ['checkins', 'xp', 'gymMinutes', 'screenSpent', 'deleted'], () => unlogDay(state, k, 'gym'), done);
    }
    if (!log) return;
    const r = logDay(state, date, log.dataset.log as DayLog);
    save();
    if (r) {
      fx.setDone();
      confetti(60);
      toast(`+${r.xp} XP · registado${r.refunded ? '<br>Escudo devolvido' : ''}${r.achievements.map((a) => `<br>${a.icon} ${a.name}`).join('')}`, 3500);
      if (r.quests?.chest) toast(`Missões do dia completas! Baú ${r.quests.chest.rarity}: +${r.quests.chest.xp} XP`, 4000);
    }
    m.close();
    done();
  });
}
