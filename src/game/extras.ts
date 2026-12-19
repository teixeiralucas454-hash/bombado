// Recompensas extra: boss semanal, hábitos diários e banco de tempo de ecrã.
import { EX } from '../data/exercises';
import { dayKey } from '../data/plan';
import type { State } from '../types';
import { levelInfo, rollChest, type Chest } from './rewards';

const DAY = 86_400_000;
export const mondayKey = (d = new Date()) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
const inWeek = (iso: string, mon: string) => {
  const t = Date.parse(iso.length === 10 ? iso + 'T12:00:00' : iso) - Date.parse(mon + 'T00:00:00');
  return t >= 0 && t < 7 * DAY;
};

// ---------- boss semanal ----------
const BOSSES = [
  { name: 'Sofá Gigante', icon: '🛋️' },
  { name: 'Dragão do Scroll', icon: '🐉' },
  { name: 'Rei da Preguiça', icon: '🦥' },
  { name: 'Kebab Supremo', icon: '🥙' },
  { name: 'Monstro das Desculpas', icon: '👹' },
  { name: 'Golem do Amanhã Começo', icon: '🗿' },
  { name: 'Polvo da Procrastinação', icon: '🐙' },
  { name: 'Zombie do Netflix', icon: '🧟' },
];

/** Dano: cada rep verificada = 1, cada 5 s de isometria = 1, ginásio = 40, treino manual = 15. */
export function bossState(s: State, now = new Date()) {
  const mon = mondayKey(now);
  const n = Math.floor(Date.parse(mon) / (7 * DAY));
  const b = BOSSES[((n % BOSSES.length) + BOSSES.length) % BOSSES.length]!;
  const level = levelInfo(s.xp).level;
  const hp = 120 + 15 * Math.min(level, 40);
  let dmg = 0;
  for (const h of s.history) {
    if (!inWeek(h.date, mon)) continue;
    if (h.manual) dmg += 15;
    else for (const set of h.sets) dmg += EX[set.ex]?.detect.kind === 'hold' ? Math.floor(set.done / 5) : set.done;
  }
  dmg += s.checkins.filter((c) => inWeek(c, mon)).length * 40;
  const left = Math.max(0, hp - dmg);
  return { ...b, week: mon, hp, dmg: Math.min(dmg, hp), left, dead: left === 0, claimed: s.bossClaimed.includes(mon) };
}

/** Paga o boss derrotado uma única vez: baú garantido raro ou melhor. */
export function claimBoss(s: State, now = new Date()): Chest | null {
  const b = bossState(s, now);
  if (!b.dead || b.claimed) return null;
  s.bossClaimed.push(b.week);
  let c = rollChest(s.titles);
  // Garantido raro ou melhor: um comum passa a raro.
  if (c.rarity === 'comum') c = { ...c, rarity: 'raro', xp: 100 + Math.round(Math.random() * 100) };
  s.xp += c.xp;
  if (c.shield) s.shields++;
  if (c.title) s.titles.push(c.title);
  return c;
}

// ---------- hábitos diários (o músculo cresce fora do treino) ----------
export const HABITS = [
  { id: 'protein', icon: '🥩', label: 'Proteína do dia' },
  { id: 'water', icon: '💧', label: '2 L de água' },
  { id: 'sleep', icon: '😴', label: 'Dormi 7 h ou mais' },
] as const;
export const HABIT_XP = 10;

export function toggleHabit(s: State, id: string, now = new Date()) {
  const k = dayKey(now);
  const list = (s.habits[k] ??= []);
  const i = list.indexOf(id);
  if (i >= 0) {
    list.splice(i, 1);
    s.xp = Math.max(0, s.xp - HABIT_XP);
    return -HABIT_XP;
  }
  list.push(id);
  s.xp += HABIT_XP;
  // Só guarda 60 dias de hábitos.
  for (const key of Object.keys(s.habits)) if (Date.parse(key) < now.getTime() - 60 * DAY) delete s.habits[key];
  return HABIT_XP;
}

/** Dias seguidos com os 3 hábitos feitos (hoje conta se já estiver completo). */
export function habitStreak(s: State, now = new Date()) {
  let n = 0;
  for (let i = 0; i < 60; i++) {
    const k = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
    if ((s.habits[k]?.length ?? 0) >= HABITS.length) n++;
    else if (i > 0) break;
  }
  return n;
}

// ---------- banco de tempo de ecrã (ganhar scroll com esforço) ----------
/** 1 rep verificada = 1 min, 10 s de isometria = 1 min, ginásio = 30 min, treino manual = 10 min. */
export function screenEarned(s: State) {
  let m = s.checkins.length * 30;
  for (const h of s.history) {
    if (h.manual) m += 10;
    else for (const set of h.sets) m += EX[set.ex]?.detect.kind === 'hold' ? Math.floor(set.done / 10) : set.done;
  }
  return m;
}
export const screenBalance = (s: State) => Math.max(0, screenEarned(s) - s.screenSpent);

export function spendScreen(s: State, min: number, now = new Date()) {
  if (screenBalance(s) < min) return false;
  s.screenSpent += min;
  const from = s.screenUntil && Date.parse(s.screenUntil) > now.getTime() ? Date.parse(s.screenUntil) : now.getTime();
  s.screenUntil = new Date(from + min * 60_000).toISOString();
  return true;
}
