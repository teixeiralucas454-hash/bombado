// Recompensas extra: boss semanal, hábitos diários e banco de tempo de ecrã.
import { EX } from '../data/exercises';
import { dayKey } from '../data/plan';
import type { SetLog, State } from '../types';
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
/** Nota mínima (0..1) para uma rep dar minutos. */
export const GOOD_FORM = 0.6;
/** Minutos por rep: qualquer valor entre 0,1 e 10 (arredondado a 0,1). */
export const RATE_MIN = 0.1, RATE_MAX = 60;
export const cleanRate = (v: number) => Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, v)) * 10) / 10;

/** Pode mudar os minutos por rep? Só uma vez a cada 24 h, para não se mexer nisso a meio de uma vontade de scroll. */
export function canChangeRate(s: State, now = new Date()) {
  return canChangeAt(s.settings.minPerRepAt, now);
}
/** Mudar de 24 em 24 h; nos 15 min a seguir a uma mudança ainda dá para corrigir um engano. */
export const FIX_MS = 15 * 60_000;
export function canChangeAt(iso: string | undefined, now = new Date()) {
  const at = iso ? Date.parse(iso) : 0;
  const d = now.getTime() - at;
  return d >= DAY || d < FIX_MS;
}
export const GYM_MIN_DEFAULT = 30;
export const gymMinNow = (s: State) => s.settings.gymMin ?? GYM_MIN_DEFAULT;
export function changeGymMin(s: State, v: number, now = new Date()) {
  if (!canChangeAt(s.settings.gymMinAt, now) || !Number.isFinite(v) || v < 0) return false;
  const fixing = s.settings.gymMinAt && now.getTime() - Date.parse(s.settings.gymMinAt) < FIX_MS;
  s.settings.gymMin = Math.min(240, Math.round(v));
  if (!fixing) s.settings.gymMinAt = now.toISOString();
  return true;
}
/** "amanhã às 14:30": quando se pode voltar a mudar. */
export const nextRateChange = (s: State) => nextChange(s.settings.minPerRepAt);
export function nextChange(iso: string | undefined) {
  const t = new Date(Date.parse(iso ?? '0') + DAY);
  const hm = t.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  return t.toDateString() === new Date().toDateString() ? hm : `amanhã às ${hm}`;
}
export function changeRate(s: State, v: number, now = new Date()) {
  if (!canChangeRate(s, now) || !Number.isFinite(v) || v <= 0) return false;
  // Uma correção nos 15 min a seguir não reinicia as 24 h.
  const fixing = s.settings.minPerRepAt && now.getTime() - Date.parse(s.settings.minPerRepAt) < FIX_MS;
  s.settings.minPerRep = cleanRate(v);
  if (!fixing) s.settings.minPerRepAt = now.toISOString();
  return true;
}

/** Semanas seguidas (antes desta) com pelo menos 2 treinos completos: cada uma dá +10% de minutos, até +50%. */
export function consistencyWeeks(s: State, now = new Date()) {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  let n = 0;
  for (let w = 1; w <= 5; w++) {
    const from = monday.getTime() - w * 7 * DAY, to = from + 7 * DAY;
    const c = s.history.filter((h) => h.complete && Date.parse(h.date) >= from && Date.parse(h.date) < to).length + s.checkins.filter((k) => { const t = Date.parse(k); return t >= from && t < to; }).length;
    if (c < 2) break;
    n++;
  }
  return n;
}

/** Ginásio hoje ou ontem: o peito e os braços estão cansados, por isso cada flexão vale mais. */
export function gymFatigue(s: State, now = new Date()) {
  const k = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const y = new Date(now.getTime() - DAY);
  return s.checkins.includes(k(now)) || s.checkins.includes(k(y));
}
const PUSH = /peito|tríceps|ombros/i;
const dk = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Minutos que um treino dá: só reps com boa forma; contadas à mão valem um terço. */
export function sessionMinutes(s: State, sets: SetLog[], now = new Date()) {
  const rate = (s.settings.minPerRep || 1) * (1 + 0.1 * consistencyWeeks(s, now));
  const tired = gymFatigue(s, now);
  const parts = tired ? s.gymParts?.[dk(now)] ?? s.gymParts?.[dk(new Date(now.getTime() - DAY))] ?? [] : [];
  const MATCH: Record<string, RegExp> = { peito: /peito/i, costas: /costas|dorsa/i, ombros: /ombro|deltoide/i, bíceps: /bíceps/i, tríceps: /tríceps/i, antebraços: /antebra|pega/i, abdómen: /abdom|core/i, pernas: /quadr|glúteo|pernas|isquio|gémeo/i, braços: /bíceps|tríceps/i };
  const sore = (muscles: string) => (parts.length ? parts.some((p) => MATCH[p]?.test(muscles)) : PUSH.test(muscles));
  let m = 0;
  for (const set of sets) {
    const ex = EX[set.ex];
    if (!ex) continue;
    if (ex.detect.kind === 'hold') m += Math.floor(set.done / 10) * rate;
    else {
      const good = set.manual ? set.done / 3 : (set.g ?? set.done) + (set.m ?? 0) / 3;
      m += good * rate * (tired && sore(ex.muscles) ? 1.5 : 1);
    }
  }
  return Math.round(m);
}

export function screenEarned(s: State) {
  let m = s.checkins.reduce((a, c) => a + (s.gymMinutes?.[c] ?? GYM_MIN_DEFAULT), 0);
  for (const h of s.history) {
    if (h.minutes !== undefined) m += h.minutes;
    else if (h.manual) m += 10;
    else for (const set of h.sets) m += EX[set.ex]?.detect.kind === 'hold' ? Math.floor(set.done / 10) : set.done;
  }
  return m;
}
export const screenBalance = (s: State) => Math.max(0, Math.floor(screenEarned(s) - s.screenSpent));

/** Teto do saldo (por defeito 2 h): o que passa do teto perde-se, para não juntar semanas de scroll. */
export const BANK_OPTIONS = [60, 120, 180, 240];
export function capBank(s: State) {
  const cap = s.settings.maxBank || 120;
  const over = screenEarned(s) - s.screenSpent - cap;
  if (over > 0) s.screenSpent += over;
  return over > 0;
}

export const NO_SCROLL_BONUS = 15;
/** Regista minutos de reels vistos hoje. */
export function logScroll(s: State, min: number, now = new Date()) {
  const k = dk(now);
  s.scrollDays = { ...(s.scrollDays ?? {}), [k]: (s.scrollDays?.[k] ?? 0) + min };
}
/** Dia sem scroll: se ontem não viste reels nenhuns (e a app já contava antes disso), +15 min. Devolve os minutos dados. */
export function noScrollBonus(s: State, now = new Date()) {
  const y = dk(new Date(now.getTime() - DAY));
  const known = Object.keys(s.scrollDays ?? {});
  if (s.noScrollPaid && s.noScrollPaid >= y) return 0;
  if (!known.some((k) => k < y) || (s.scrollDays?.[y] ?? 0) > 0) return 0;
  s.noScrollPaid = y;
  s.screenSpent -= NO_SCROLL_BONUS;
  return NO_SCROLL_BONUS;
}

export function spendScreen(s: State, min: number, now = new Date()) {
  if (screenBalance(s) < min) return false;
  s.screenSpent += min;
  const from = s.screenUntil && Date.parse(s.screenUntil) > now.getTime() ? Date.parse(s.screenUntil) : now.getTime();
  s.screenUntil = new Date(from + min * 60_000).toISOString();
  return true;
}
