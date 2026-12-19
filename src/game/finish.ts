// Fecho de um treino: grava o histórico, aplica progressão e distribui recompensas.
import { EX } from '../data/exercises';
import { dayKey, progress, type PlannedItem, type Unlock } from '../data/plan';
import type { Quest, SetLog, State, WorkoutKind } from '../types';
import { updateQuests } from './quests';
import { BONUS, checkAchievements, levelInfo, rollChest, streak, type Chest } from './rewards';

export interface Summary {
  kind: WorkoutKind;
  reps: number;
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
  /** Qualidade média das reps (0..1), ou null se só houve isometrias. */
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
): Summary {
  const xpBefore = s.xp;
  const isHold = (id: string) => EX[id]!.detect.kind === 'hold';
  const setsOf = (it: PlannedItem) => logs.filter((l) => l.ex === it.ex);
  // Completo = pelo menos 75% das séries planeadas (permite saltar um exercício sem cadeira, por ex.).
  const planned = items.reduce((a, it) => a + it.sets, 0);
  const complete = logs.length >= planned * 0.75;
  const perfect = items.every((it) => {
    const sets = setsOf(it);
    return sets.length >= it.sets && sets.every((l) => l.done >= l.target);
  });
  let reps = 0;
  for (const l of logs) {
    s.bests[l.ex] = Math.max(s.bests[l.ex] ?? 0, l.done);
    if (!isHold(l.ex)) {
      reps += l.done;
      s.totals[l.ex] = (s.totals[l.ex] ?? 0) + l.done;
    }
  }
  const session = { date: now.toISOString(), kind, xp: 0, reps, sets: logs, perfect, complete, bestCombo };
  s.history.push(session);

  const bonuses: Summary['bonuses'] = [];
  const st = streak(s, now);
  if (complete) {
    bonuses.push({ label: 'Treino completo', xp: BONUS.complete });
    if (perfect) bonuses.push({ label: 'Treino perfeito', xp: BONUS.perfect });
    if (st > 1) bonuses.push({ label: `Streak de ${st} dias`, xp: Math.min(BONUS.maxStreakBonus, st * BONUS.perStreakDay) });
  }
  const gained = Math.round(repXp) + bonuses.reduce((a, b) => a + b.xp, 0);
  s.xp += gained;

  const unlocks = complete ? progress(s.slots, items, logs) : [];
  let chest: Chest | null = null;
  if (complete) {
    chest = rollChest(s.titles);
    s.xp += chest.xp;
    if (chest.shield) s.shields++;
    if (chest.title) s.titles.push(chest.title);
  }
  const repLogs = logs.filter((l) => !isHold(l.ex) && l.done > 0);
  const quality = reps ? repLogs.reduce((a, l) => a + (l.q ?? 0) * l.done, 0) / reps : null;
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
  const achievements = checkAchievements(s, { session, unlocked: unlocks.length > 0, chest: chest ?? undefined });
  session.xp = s.xp - xpBefore;
  return {
    kind, reps, repXp: Math.round(repXp), bonuses, xpBefore, xpAfter: s.xp, unlocks,
    achievements: achievements.map(({ icon, name, desc, xp }) => ({ icon, name, desc, xp })),
    chest, streak: st, complete, perfect, quality, quests: qs.done, dailyChest: qs.chest,
  };
}

/** Registo de ida ao ginásio (honestidade: não é verificado pela câmara, por isso vale menos). */
export function gymCheckIn(s: State, now = new Date()) {
  const k = dayKey(now);
  if (s.checkins.includes(k)) return null;
  const before = levelInfo(s.xp).level;
  s.checkins.push(k);
  s.xp += BONUS.gym;
  const quests = updateQuests(s, { active: true }, now);
  const achievements = checkAchievements(s);
  return { xp: BONUS.gym, achievements, quests, levelUp: levelInfo(s.xp).level > before };
}
