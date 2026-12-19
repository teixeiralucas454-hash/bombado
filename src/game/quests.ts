// Missões diárias (inspiradas nas quests do Duolingo/StreakQuest): 3 por dia, renovam à meia-noite.
// Completar as 3 dá um baú extra. Os alvos crescem com o nível.
import { dayKey } from '../data/plan';
import type { Quest, QuestKind, State } from '../types';
import { levelInfo, rollChest, type Chest } from './rewards';

export const QUEST_XP = 50;

export interface QuestStats {
  reps?: number;
  combo?: number;
  aReps?: number;
  hold?: number;
  complete?: boolean;
  perfect?: boolean;
  mainReps?: number;
  active?: boolean;
}

const KINDS: Record<QuestKind, { label: (t: number) => string; icon: string; target: (lvl: number) => number }> = {
  active: { icon: '✅', label: () => 'Treina ou vai ao ginásio hoje', target: () => 1 },
  complete: { icon: '🏁', label: () => 'Completa um treino', target: () => 1 },
  perfect: { icon: '🎯', label: () => 'Faz um treino perfeito', target: () => 1 },
  reps: { icon: '💪', label: (t) => `Faz ${t} reps verificadas`, target: (l) => 30 + 5 * Math.min(l, 14) },
  aReps: { icon: '🅰️', label: (t) => `${t} reps com nota A`, target: (l) => 12 + 2 * Math.min(l, 14) },
  combo: { icon: '⚡', label: (t) => `Combo de ${t} reps seguidas`, target: (l) => 10 + Math.min(l, 15) },
  hold: { icon: '⏱️', label: (t) => `${t} s de prancha, suspensão ou cadeira`, target: (l) => 45 + 5 * Math.min(l, 15) },
  mainReps: { icon: '🔥', label: (t) => `${t} reps no 1.º exercício do treino`, target: (l) => 20 + 2 * Math.min(l, 15) },
};
const MAX_KINDS: QuestKind[] = ['combo'];
const BOOL_KINDS: QuestKind[] = ['active', 'complete', 'perfect'];

export const questLabel = (q: Quest) => `${KINDS[q.kind].icon} ${KINDS[q.kind].label(q.target)}`;

/** Gerador pseudoaleatório com semente (as missões do dia são sempre as mesmas). */
function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export function ensureQuests(s: State, now = new Date()) {
  const day = dayKey(now);
  if (s.quests?.day === day) return s.quests;
  const rnd = seeded(day);
  const lvl = levelInfo(s.xp).level;
  // Uma missão fácil garantida + duas difíceis diferentes.
  const easy: QuestKind = rnd() < 0.5 ? 'active' : 'complete';
  const pool: QuestKind[] = ['reps', 'aReps', 'combo', 'hold', 'mainReps', 'perfect'];
  const picks: QuestKind[] = [easy];
  while (picks.length < 3) {
    const k = pool.splice(Math.floor(rnd() * pool.length), 1)[0]!;
    picks.push(k);
  }
  s.quests = {
    day,
    bonus: false,
    list: picks.map((kind) => ({ kind, target: KINDS[kind].target(lvl), progress: 0, done: false })),
  };
  return s.quests;
}

/** Atualiza o progresso. Devolve as missões completadas agora e o baú diário, se ganho. */
export function updateQuests(s: State, st: QuestStats, now = new Date()): { done: Quest[]; chest: Chest | null } {
  const qd = ensureQuests(s, now);
  const done: Quest[] = [];
  for (const q of qd.list) {
    if (q.done) continue;
    const v = st[q.kind];
    if (v === undefined || v === false) continue;
    if (BOOL_KINDS.includes(q.kind)) q.progress = 1;
    else if (MAX_KINDS.includes(q.kind)) q.progress = Math.max(q.progress, Number(v));
    else q.progress += Number(v);
    if (q.progress >= q.target) {
      q.progress = q.target;
      q.done = true;
      s.xp += QUEST_XP;
      done.push(q);
    }
  }
  let chest: Chest | null = null;
  if (!qd.bonus && qd.list.every((q) => q.done)) {
    qd.bonus = true;
    chest = rollChest(s.titles);
    s.xp += chest.xp;
    if (chest.shield) s.shields++;
    if (chest.title) s.titles.push(chest.title);
  }
  return { done, chest };
}
