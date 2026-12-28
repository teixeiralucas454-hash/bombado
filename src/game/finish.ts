// Fecho de um treino: grava o histórico, aplica progressão e distribui recompensas.
import { EX } from '../data/exercises';
import { dayKey, dayOf, progress, type PlannedItem, type Unlock } from '../data/plan';
import type { Quest, SetLog, State, WorkoutKind } from '../types';
import { capBank, screenBalance, screenEarned, sessionMinutes } from './extras';
import { buryGym, burySession, reviveGym, reviveSession } from './records';
import { MONTH, MONTH_XP, monthState, payMonth } from './month';
import { challengeBest, compareLast, type ExLine } from './stats';
import { updateQuests } from './quests';
import { BONUS, checkAchievements, levelInfo, rollChest, streak, type Chest } from './rewards';

export interface Summary {
  kind: WorkoutKind;
  name?: string;
  /** Desafio de 1 minuto: o que fez e o recorde que havia. */
  /** Como ficou o desafio de 30 dias, se este treino contou para ele. */
  month?: { name: string; done: number; n: number; won: boolean; today: number };
  challenge?: { ex: string; done: number; before: number; manual: boolean };
  reps: number;
  /** Minutos de reels ganhos e o saldo com que se fica. */
  minutes: number;
  balance: number;
  /** Dos minutos ganhos, os que não couberam no saldo (estava cheio). */
  lost: number;
  repXp: number;
  bonuses: { label: string; xp: number }[];
  xpBefore: number;
  xpAfter: number;
  unlocks: Unlock[];
  achievements: { icon: string; name: string; desc: string; xp: number }[];
  chest: Chest | null;
  streak: number;
  complete: boolean;
  perfect: boolean;
  /** Alvos que subiram para a próxima vez, por exercício. */
  goals: Record<string, { target: number; kg?: number }>;
  /** O que se fez em cada exercício, comparado com a última vez. */
  lines: ExLine[];
  /** Qualidade média das reps vistas pela câmara (0..1), ou null se não viu nenhuma. */
  quality: number | null;
  quests: Quest[];
  dailyChest: Chest | null;
}

export function finishSession(
  s: State,
  kind: WorkoutKind,
  items: PlannedItem[],
  logs: SetLog[],
  repXp: number,
  bestCombo: number,
  now = new Date(),
  name?: string,
): Summary {
  const xpBefore = s.xp;
  const isHold = (id: string) => EX[id]!.detect.kind === 'hold';
  const setsOf = (it: PlannedItem) => logs.filter((l) => l.ex === it.ex);
  // Completo = pelo menos 75% das séries planeadas (permite saltar um exercício sem cadeira, por ex.).
  const planned = items.reduce((a, it) => a + it.sets, 0);
  const complete = kind !== 'snack' && kind !== 'mobility' && !(kind === 'custom' && planned < 6) && logs.filter((l) => l.done > 0).length >= planned * 0.75; // mini-série e mobilidade não contam como treino do dia
  const perfect = items.every((it) => {
    const sets = setsOf(it);
    return sets.length >= it.sets && sets.every((l) => l.done >= l.target);
  });
  let reps = 0;
  for (const l of logs) {
    if (!l.manual && !l.c) s.bests[l.ex] = Math.max(s.bests[l.ex] ?? 0, l.done - (l.m ?? 0)); // contadas à mão não batem recordes
    if (!isHold(l.ex)) {
      reps += l.done;
      s.totals[l.ex] = (s.totals[l.ex] ?? 0) + l.done;
    }
  }
  const minutes = sessionMinutes(s, logs, now);
  const session = { date: now.toISOString(), kind, xp: 0, reps, sets: logs, perfect, complete, bestCombo, minutes, ...(name ? { name } : {}) };
  const lines = compareLast(s.history, logs), ch = logs.find((l) => l.c);
  const challenge = ch && { ex: ch.ex, done: ch.done, before: challengeBest(s.history, ch.ex), manual: !!ch.manual };
  s.history.push(session);
  const lost = Math.round(capBank(s));

  const bonuses: Summary['bonuses'] = [];
  const st = streak(s, now);
  if (complete) {
    bonuses.push({ label: 'Treino completo', xp: BONUS.complete });
    if (perfect) bonuses.push({ label: 'Treino perfeito', xp: BONUS.perfect });
    if (st > 1) bonuses.push({ label: `Streak de ${st} dias`, xp: Math.min(BONUS.maxStreakBonus, st * BONUS.perStreakDay) });
  }
  const gained = Math.round(repXp) + bonuses.reduce((a, b) => a + b.xp, 0);
  s.xp += gained;

  const was = Object.fromEntries(items.map((it) => [it.slot, { target: s.slots[it.slot]?.target ?? 0, kg: s.slots[it.slot]?.kg ?? 0 }]));
  const unlocks = complete ? progress(s.slots, items, logs, s.profile?.pack !== false) : [];
  const goals = Object.fromEntries(items.filter((it) => ((s.slots[it.slot]?.target ?? 0) > was[it.slot]!.target || (s.slots[it.slot]?.kg ?? 0) > was[it.slot]!.kg) && !unlocks.some((u) => u.from === it.ex)).map((it) => [it.ex, { target: s.slots[it.slot]!.target, kg: s.slots[it.slot]!.kg }]));
  let chest: Chest | null = null;
  if (complete) {
    chest = rollChest(s.titles);
    s.xp += chest.xp;
    if (chest.shield) s.shields++;
    if (chest.title) s.titles.push(chest.title);
  }
  // Só as reps que a câmara viu têm nota: as contadas à mão não a podem baixar.
  const seen = logs.filter((l) => !isHold(l.ex) && l.q !== undefined).map((l) => ({ q: l.q!, n: l.done - (l.m ?? 0) })), nSeen = seen.reduce((a, x) => a + x.n, 0);
  const quality = nSeen > 0 ? seen.reduce((a, x) => a + x.q * x.n, 0) / nSeen : null;
  const qs = updateQuests(s, {
    reps,
    combo: bestCombo,
    aReps: logs.reduce((a, l) => a + (l.a ?? 0), 0),
    hold: logs.filter((l) => isHold(l.ex)).reduce((a, l) => a + l.done, 0),
    mainReps: logs.filter((l) => l.ex === items[0]?.ex).reduce((a, l) => a + l.done, 0),
    complete,
    perfect: complete && perfect,
    active: complete,
  }, now);
  const paid = payMonth(s, now), m = monthState(s, now), ran = m && (paid || (!m.over && !m.paid)) && logs.some((l) => l.done > 0 && MONTH[m.g].ids.includes(l.ex));
  if (paid) bonuses.push({ label: 'Desafio de 30 dias', xp: MONTH_XP });
  const achievements = checkAchievements(s, { session, unlocked: unlocks.length > 0, chest: chest ?? undefined });
  session.xp = s.xp - xpBefore;
  return {
    kind, name, challenge, month: ran ? { name: m.name, done: m.done, n: m.n, won: m.won, today: Math.max(0, m.perDay - m.todayReps) } : undefined, reps, minutes, balance: screenBalance(s), lost, repXp: Math.round(repXp), bonuses, xpBefore, xpAfter: s.xp, unlocks,
    achievements: achievements.map(({ icon, name, desc, xp }) => ({ icon, name, desc, xp })),
    chest, streak: st, complete, perfect, quality, quests: qs.done, dailyChest: qs.chest, lines, goals,
  };
}

/** Registo de ida ao ginásio (honestidade: não é verificado pela câmara, por isso vale menos). */
export function gymCheckIn(s: State, now = new Date()) {
  const k = dayKey(now);
  if (s.checkins.includes(k)) return null;
  const before = levelInfo(s.xp).level;
  s.checkins.push(k);
  reviveGym(s, k);
  s.gymMinutes = { ...(s.gymMinutes ?? {}), [k]: s.gymMinutes?.[k] ?? s.settings.gymMin ?? 30 };
  s.xp += BONUS.gym;
  const quests = updateQuests(s, { active: true }, now);
  const achievements = checkAchievements(s);
  return { xp: BONUS.gym, achievements, quests, levelUp: levelInfo(s.xp).level > before };
}

export const MANUAL_XP = 40;
export type DayLog = 'gym' | WorkoutKind;

/** O que ficou registado num dia (para o calendário). */
export function dayStatus(s: State, k: string) {
  const sessions = s.history.filter((h) => h.complete && dayOf(h.date) === k);
  return { gym: s.checkins.includes(k), camera: sessions.some((h) => !h.manual), manual: sessions.find((h) => h.manual) ?? null };
}

/**
 * Regista um treino feito noutro dia (ou hoje sem câmara). Ginásio dá o bónus normal;
 * treino em casa sem câmara dá menos XP porque não foi verificado. Devolve o escudo se esse dia o tinha gasto.
 */
export function logDay(s: State, date: Date, what: DayLog, now = new Date()) {
  const k = dayKey(date);
  const st = dayStatus(s, k);
  if (what === 'gym' ? st.gym : st.manual || st.camera) return null;
  const before = levelInfo(s.xp).level;
  let xp: number;
  if (what === 'gym') {
    s.checkins.push(k);
    reviveGym(s, k);
    s.gymMinutes = { ...(s.gymMinutes ?? {}), [k]: s.gymMinutes?.[k] ?? s.settings.gymMin ?? 30 };
    xp = BONUS.gym;
  } else {
    const iso = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).toISOString();
    const log = { date: iso, kind: what, xp: MANUAL_XP, reps: 0, sets: [], perfect: false, complete: true, bestCombo: 0, manual: true };
    // Mantém o histórico por ordem cronológica: a rotação de treinos usa o último.
    const i = s.history.findIndex((h) => h.date > iso);
    s.history.splice(i < 0 ? s.history.length : i, 0, log);
    reviveSession(s, log);
    xp = MANUAL_XP;
  }
  s.xp += xp;
  const sh = s.usedShields.indexOf(k);
  if (sh >= 0) {
    s.usedShields.splice(sh, 1);
    s.shields++;
  }
  const quests = dayKey(now) === k ? updateQuests(s, { active: true }, now) : null;
  const achievements = checkAchievements(s);
  return { xp, refunded: sh >= 0, quests, achievements, levelUp: levelInfo(s.xp).level > before };
}

/** Desfaz um registo manual (enganos acontecem). */
export function unlogDay(s: State, k: string, what: 'gym' | 'manual') {
  if (what === 'gym') {
    const i = s.checkins.indexOf(k);
    if (i < 0) return false;
    s.checkins.splice(i, 1);
    buryGym(s, k);
    // Minutos deste ginásio que já foram gastos não voltam se o registares outra vez.
    const debt = Math.max(0, s.screenSpent - screenEarned(s));
    if (debt) s.gymMinutes = { ...(s.gymMinutes ?? {}), [k]: Math.max(0, (s.gymMinutes?.[k] ?? 30) - debt) };
    else if (s.gymMinutes) delete s.gymMinutes[k];
    s.xp = Math.max(0, s.xp - BONUS.gym);
  } else {
    const i = s.history.findIndex((h) => h.manual && dayOf(h.date) === k);
    if (i < 0) return false;
    burySession(s, s.history.splice(i, 1)[0]!);
    s.xp = Math.max(0, s.xp - MANUAL_XP);
  }
  return true;
}
