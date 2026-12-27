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

// ---------- banco de tempo de ecrã (ganhar scroll com esforço) ----------
/** A partir desta nota (0..1) a rep vale os minutos todos; abaixo vale metade. */
export const GOOD_FORM = 0.6;
export const WEAK_SHARE = 0.5;
export const HAND_SHARE = 1 / 3;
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
/** Hora a guardar ao mudar agora: uma correção nos 15 min a seguir não reinicia as 24 h. */
export const stampChange = (iso: string | undefined, now = new Date()) =>
  iso && now.getTime() - Date.parse(iso) < FIX_MS ? iso : now.toISOString();
export const GYM_MIN_DEFAULT = 30;
export const gymMinNow = (s: State) => s.settings.gymMin ?? GYM_MIN_DEFAULT;
export function changeGymMin(s: State, v: number, now = new Date()) {
  if (!canChangeAt(s.settings.gymMinAt, now) || !Number.isFinite(v) || v < 0) return false;
  s.settings.gymMin = Math.min(240, Math.round(v));
  s.settings.gymMinAt = stampChange(s.settings.gymMinAt, now);
  return true;
}
export function changeRate(s: State, v: number, now = new Date()) {
  if (!canChangeRate(s, now) || !Number.isFinite(v) || v <= 0) return false;
  s.settings.minPerRep = cleanRate(v);
  s.settings.minPerRepAt = stampChange(s.settings.minPerRepAt, now);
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

/** Minutos que um treino dá. Toda a rep conta: inteira com boa forma, metade se foi fraca, um terço à mão. */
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
    if (ex.detect.kind === 'hold') m += (set.done / 10) * rate;
    else {
      const hand = set.manual ? set.done : (set.m ?? 0);
      const seen = set.done - hand;
      const full = Math.min(seen, set.g ?? seen);
      const good = full + (seen - full) * WEAK_SHARE + hand * HAND_SHARE;
      m += good * rate * (tired && sore(ex.muscles) ? 1.5 : 1);
    }
  }
  return m > 0 ? Math.max(1, Math.round(m)) : 0; // quem fez alguma coisa ganha sempre alguma coisa
}

/** Minutos ganhos até agora. */
export function screenEarned(s: State) {
  let m = (s.screenBonus ?? 0) + s.checkins.reduce((a, c) => a + (s.gymMinutes?.[c] ?? GYM_MIN_DEFAULT), 0);
  for (const h of s.history) {
    if (h.minutes !== undefined) m += h.minutes;
    else if (h.manual) m += 10;
    else for (const set of h.sets) m += EX[set.ex]?.detect.kind === 'hold' ? Math.floor(set.done / 10) : set.done;
  }
  return m;
}
export const screenBalance = (s: State) => Math.max(0, Math.floor(screenEarned(s) - s.screenSpent));

/**
 * Teto do saldo (por defeito 2 h): nunca há mais do que isto, venha de hoje ou de trás.
 * Quem treina com o saldo cheio tem de ver no ecrã que está cheio, senão parece que as reps valem 0.
 */
export const BANK_OPTIONS = [60, 120, 180, 240];
export const bankCap = (s: State) => s.settings.maxBank || 120;
/** Minutos que ainda cabem no saldo. */
export const bankRoom = (s: State) => Math.max(0, bankCap(s) - screenBalance(s));
/** Corta o que passa do teto. Devolve os minutos que não couberam. */
export function capBank(s: State) {
  // Nunca há dívida: um desconto a mais não pode comer os minutos do treino seguinte.
  s.screenSpent = Math.min(s.screenSpent, screenEarned(s));
  const over = Math.max(0, screenEarned(s) - s.screenSpent - bankCap(s));
  s.screenSpent += over;
  return over;
}

/**
 * Até à 1.3 o Android descontava o mesmo tempo de reels a cada acerto, e o saldo ficava com uma dívida escondida que
 * comia todos os treinos. O gasto registado não presta: recomeça do zero, com o teto normal. Uma vez por progresso.
 */
export function fixLedger(s: State) {
  if (s.ledger) return false;
  s.ledger = 1;
  s.screenSpent = 0;
  s.scrollDays = {};
  capBank(s);
  return true;
}

/** A 1.6 meteu as flexões de arqueiro antes das declinadas: quem já estava nas declinadas fica nelas. */
export function fixChains(s: State) {
  if (s.chains) return;
  s.chains = 1;
  const p = s.slots['push-main'];
  if (p && p.idx >= 4) p.idx = 5;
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
  // Férias com os reels livres: o tempo não se mede, por isso não se sabe se houve scroll.
  if (s.away?.why === 'ferias' && !s.away.block && (s.away.from ?? '') <= y && s.away.until >= y) return 0;
  if (!known.some((k) => k < y) || (s.scrollDays?.[y] ?? 0) > 0) return 0;
  s.noScrollPaid = y;
  s.screenBonus = (s.screenBonus ?? 0) + NO_SCROLL_BONUS;
  return NO_SCROLL_BONUS;
}

export function spendScreen(s: State, min: number, now = new Date()) {
  if (screenBalance(s) < min) return false;
  s.screenSpent += min;
  const from = s.screenUntil && Date.parse(s.screenUntil) > now.getTime() ? Date.parse(s.screenUntil) : now.getTime();
  s.screenUntil = new Date(from + min * 60_000).toISOString();
  return true;
}
