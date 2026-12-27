// Sistema de recompensas: XP, níveis, combos, streaks, baús aleatórios e conquistas.
import { EX } from '../data/exercises';
import { dayKey, dayOf, isTrainingDay } from '../data/plan';
import type { SessionLog, State } from '../types';

// ---------- níveis ----------
/** XP acumulado necessário para chegar ao nível L. */
export const xpForLevel = (l: number) => Math.round(150 * Math.pow(l - 1, 1.8));

export function levelInfo(xp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, into: xp - base, span: next - base, pct: (xp - base) / (next - base) };
}

const RANKS: [number, string][] = [
  [1, 'Frango'], [3, 'Recruta'], [5, 'Aprendiz de Ferro'], [8, 'Guerreiro'], [12, 'Máquina'],
  [16, 'Besta'], [20, 'Titã'], [25, 'Monstro'], [30, 'Lenda'], [40, 'Deus Grego'], [50, 'Olimpo'],
];
export const rankFor = (level: number) => RANKS.filter(([l]) => l <= level).pop()![1];

// ---------- XP por esforço ----------
export const repXp = (exId: string) => 4 + 2 * EX[exId]!.difficulty;
export const holdXpPerSec = (exId: string) => 1 + EX[exId]!.difficulty * 0.5;
/** Multiplicador de combo: +10% a cada 5 reps válidas seguidas, até x2. */
export const comboMult = (combo: number) => 1 + Math.min(1, Math.floor(combo / 5) * 0.1);

export const BONUS = { complete: 100, perfect: 50, perStreakDay: 10, maxStreakBonus: 100, gym: 60 };

// ---------- streak ----------
function activeDays(s: State) {
  return new Set([...s.history.filter((h) => h.complete).map((h) => dayOf(h.date)), ...s.checkins, ...s.usedShields]);
}
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Dias seguidos a cumprir o plano. Dias de descanso não quebram; hoje ainda não feito também não. */
export function streak(s: State, today = new Date()): number {
  if (!s.profile) return 0;
  const active = activeDays(s);
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const d = addDays(today, -i);
    if (active.has(dayKey(d))) n++;
    else if (i > 0 && isTrainingDay(s.profile, d)) break;
  }
  return n;
}

/** Gasta escudos automaticamente para tapar dias de treino falhados desde o último dia ativo. */
export function applyShields(s: State, today = new Date()): string[] {
  if (!s.profile || s.shields <= 0) return [];
  const active = activeDays(s);
  if (active.size === 0) return [];
  const missed: string[] = [];
  for (let i = 1; i < 60; i++) {
    const d = addDays(today, -i);
    const k = dayKey(d);
    if (active.has(k)) break;
    if (isTrainingDay(s.profile, d)) missed.push(k);
  }
  if (missed.length === 0 || missed.length > s.shields) return [];
  s.shields -= missed.length;
  s.usedShields.push(...missed);
  return missed;
}

// ---------- baú (recompensa variável) ----------
export type Rarity = 'comum' | 'raro' | 'épico' | 'lendário';
export interface Chest {
  rarity: Rarity;
  xp: number;
  shield: boolean;
  title: string | null;
}

const TITLES = [
  'O Inabalável', 'Braços de Aço', 'Rei da Barra', 'Pernas de Pedra', 'Sem Desculpas', 'Máquina de Flexões',
  'Core de Titânio', 'O Disciplinado', 'Fera Noturna', 'Madrugador de Ferro', 'Lenda do Quarto', 'Gorila',
];

export function rollChest(owned: string[], rnd = Math.random): Chest {
  const r = rnd();
  const rarity: Rarity = r < 0.01 ? 'lendário' : r < 0.08 ? 'épico' : r < 0.3 ? 'raro' : 'comum';
  const xpRange: Record<Rarity, [number, number]> = { comum: [25, 75], raro: [100, 200], 'épico': [300, 400], 'lendário': [750, 1000] };
  const [lo, hi] = xpRange[rarity];
  const xp = Math.round(lo + rnd() * (hi - lo));
  const shield = rarity !== 'comum' && rnd() < (rarity === 'raro' ? 0.35 : 1);
  const free = TITLES.filter((t) => !owned.includes(t));
  const title = (rarity === 'épico' || rarity === 'lendário') && free.length ? free[Math.floor(rnd() * free.length)]! : null;
  return { rarity, xp, shield, title };
}

// ---------- conquistas ----------
export interface Ctx {
  session?: SessionLog;
  unlocked?: boolean;
  chest?: Chest;
}
interface Achievement {
  id: string;
  icon: string;
  name: string;
  desc: string;
  xp: number;
  /** As que se contam têm até onde vais e a meta; as outras só acontecem num treino. */
  count?: (s: State) => number;
  goal?: number;
  test?: (s: State, c: Ctx) => boolean;
}
const reached = (a: Achievement, s: State, c: Ctx) => (a.count ? a.count(s) >= a.goal! : a.test!(s, c));

const totalReps = (s: State) => Object.values(s.totals).reduce((a, b) => a + b, 0);
const workouts = (s: State) => s.history.filter((h) => h.complete).length;
const bestOf = (s: State, ...ids: string[]) => Math.max(0, ...ids.map((i) => s.bests[i] ?? 0));
const hour = (c: Ctx) => (c.session?.complete ? new Date(c.session.date).getHours() : -1);

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', icon: '🩸', name: 'Primeiro sangue', desc: 'Completa o primeiro treino', xp: 50, count: (s) => workouts(s), goal: 1 },
  { id: 'w5', icon: '🔥', name: 'A aquecer', desc: '5 treinos completos', xp: 100, count: (s) => workouts(s), goal: 5 },
  { id: 'w25', icon: '⚙️', name: 'Engrenado', desc: '25 treinos completos', xp: 300, count: (s) => workouts(s), goal: 25 },
  { id: 'w100', icon: '🏛️', name: 'Centurião', desc: '100 treinos completos', xp: 1000, count: (s) => workouts(s), goal: 100 },
  { id: 'r100', icon: '💯', name: 'Cem', desc: '100 repetições verificadas', xp: 50, count: (s) => totalReps(s), goal: 100 },
  { id: 'r1k', icon: '🧱', name: 'Mil', desc: '1000 repetições verificadas', xp: 250, count: (s) => totalReps(s), goal: 1000 },
  { id: 'r10k', icon: '🗿', name: 'Dez mil', desc: '10 000 repetições verificadas', xp: 1500, count: (s) => totalReps(s), goal: 10000 },
  { id: 's3', icon: '📅', name: 'Hábito', desc: 'Streak de 3 dias', xp: 75, count: (s) => streak(s), goal: 3 },
  { id: 's7', icon: '🛡️', name: 'Semana de ferro', desc: 'Streak de 7 dias', xp: 200, count: (s) => streak(s), goal: 7 },
  { id: 's30', icon: '👑', name: 'Mês imparável', desc: 'Streak de 30 dias', xp: 1000, count: (s) => streak(s), goal: 30 },
  { id: 'l5', icon: '⭐', name: 'Nível 5', desc: 'Chega ao nível 5', xp: 100, count: (s) => levelInfo(s.xp).level, goal: 5 },
  { id: 'l10', icon: '🌟', name: 'Nível 10', desc: 'Chega ao nível 10', xp: 250, count: (s) => levelInfo(s.xp).level, goal: 10 },
  { id: 'l20', icon: '💫', name: 'Nível 20', desc: 'Chega ao nível 20', xp: 600, count: (s) => levelInfo(s.xp).level, goal: 20 },
  { id: 'perfect', icon: '🎯', name: 'Perfeição', desc: 'Cumpre todas as séries de um treino', xp: 100, test: (_, c) => !!c.session?.perfect },
  { id: 'c25', icon: '⚡', name: 'Combo x25', desc: '25 reps válidas seguidas', xp: 100, test: (_, c) => (c.session?.bestCombo ?? 0) >= 25 },
  { id: 'c50', icon: '🌩️', name: 'Combo x50', desc: '50 reps válidas seguidas', xp: 250, test: (_, c) => (c.session?.bestCombo ?? 0) >= 50 },
  { id: 'pull1', icon: '🧗', name: 'Primeira elevação', desc: 'Faz uma elevação completa', xp: 150, count: (s) => bestOf(s, 'pullup', 'chinup'), goal: 1 },
  { id: 'pull10', icon: '🦍', name: 'Dez na barra', desc: '10 elevações numa série', xp: 400, count: (s) => bestOf(s, 'pullup', 'chinup'), goal: 10 },
  { id: 'push20', icon: '💪', name: 'Vinte seguidas', desc: '20 flexões numa série', xp: 200, count: (s) => bestOf(s, 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup'), goal: 20 },
  { id: 'plank60', icon: '🪵', name: 'Prancha de aço', desc: 'Prancha de 60 s', xp: 150, count: (s) => (s.bests['plank'] ?? 0), goal: 60 },
  { id: 'early', icon: '🌅', name: 'Madrugador', desc: 'Treina antes das 8h', xp: 75, test: (_, c) => hour(c) >= 0 && hour(c) < 8 },
  { id: 'night', icon: '🦉', name: 'Coruja', desc: 'Treina depois das 22h', xp: 75, test: (_, c) => hour(c) >= 22 },
  { id: 'gym5', icon: '🏋️', name: 'Rato de ginásio', desc: '5 idas ao ginásio', xp: 150, count: (s) => s.checkins.length, goal: 5 },
  { id: 'evolve', icon: '🧬', name: 'Evolução', desc: 'Desbloqueia um exercício mais difícil', xp: 150, test: (_, c) => !!c.unlocked },
  { id: 'legend', icon: '🐉', name: 'Lendário', desc: 'Abre um baú lendário', xp: 0, test: (_, c) => c.chest?.rarity === 'lendário' },
];

/** As que faltam e se contam, da mais perto para a mais longe. */
export function nearest(s: State): { a: Achievement; n: number; goal: number }[] {
  return ACHIEVEMENTS.filter((a) => a.count && !s.achievements[a.id])
    .map((a) => ({ a, n: Math.min(a.goal!, a.count!(s)), goal: a.goal! }))
    .sort((x, y) => y.n / y.goal - x.n / x.goal || x.goal - y.goal);
}

/** Verifica conquistas novas, regista-as e soma o XP. Devolve as desbloqueadas agora. */
export function checkAchievements(s: State, c: Ctx = {}): Achievement[] {
  const fresh: Achievement[] = [];
  // Repete porque o XP de uma conquista pode desbloquear uma de nível.
  for (let changed = true; changed; ) {
    changed = false;
    for (const a of ACHIEVEMENTS) {
      if (s.achievements[a.id] || !reached(a, s, c)) continue;
      s.achievements[a.id] = Date.now();
      s.xp += a.xp;
      fresh.push(a);
      changed = true;
    }
  }
  return fresh;
}
