// Gerador de plano: divisão empurrar / puxar / pernas com sobrecarga progressiva.
// Cada "slot" tem uma escada de exercícios do mais fácil para o mais difícil.
import type { Profile, SessionLog, SetLog, SlotState, State, WorkoutKind } from '../types';
import { EX } from './exercises';
import { isHoliday } from './holidays';

export interface SlotDef {
  id: string;
  chain: string[];
  sets: number;
  dumbbells?: boolean;
}

export interface WorkoutDef {
  kind: WorkoutKind;
  name: string;
  short: string;
  slots: SlotDef[];
}

export const WORKOUTS: Record<WorkoutKind, WorkoutDef> = {
  push: {
    kind: 'push', short: 'Empurrar', name: 'Peito, ombros e tríceps',
    slots: [
      { id: 'push-main', chain: ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'decline-pushup'], sets: 4 },
      { id: 'push-vert', chain: ['pike-pushup'], sets: 3 },
      { id: 'db-press', chain: ['db-press'], sets: 3, dumbbells: true },
      { id: 'dips', chain: ['bench-dip'], sets: 3 },
      { id: 'plank', chain: ['plank'], sets: 2 },
    ],
  },
  pull: {
    kind: 'pull', short: 'Puxar', name: 'Costas, bíceps e abdominais',
    slots: [
      { id: 'pull-main', chain: ['pullup-negative', 'chinup', 'pullup'], sets: 4 },
      { id: 'db-row', chain: ['db-row'], sets: 3, dumbbells: true },
      { id: 'db-curl', chain: ['db-curl'], sets: 3, dumbbells: true },
      { id: 'hang', chain: ['dead-hang'], sets: 2 },
      { id: 'abs', chain: ['leg-raise', 'hanging-knee-raise'], sets: 3 },
    ],
  },
  legs: {
    kind: 'legs', short: 'Pernas', name: 'Pernas e glúteos',
    slots: [
      { id: 'legs-main', chain: ['squat', 'bulgarian-squat'], sets: 4 },
      { id: 'goblet', chain: ['goblet-squat'], sets: 3, dumbbells: true },
      { id: 'lunge', chain: ['lunge'], sets: 3 },
      { id: 'rdl', chain: ['rdl'], sets: 3, dumbbells: true },
      { id: 'bridge', chain: ['glute-bridge'], sets: 3 },
      { id: 'wall', chain: ['wall-sit'], sets: 2 },
    ],
  },
  // Dois dias por semana: cada músculo trabalha nos dois, com mais séries nos básicos.
  full: {
    kind: 'full', short: 'Corpo inteiro', name: 'Peito, costas, pernas e abdominais',
    slots: [
      { id: 'pull-main', chain: [], sets: 4 },
      { id: 'push-main', chain: [], sets: 4 },
      { id: 'legs-main', chain: [], sets: 4 },
      { id: 'db-row', chain: [], sets: 3, dumbbells: true },
      { id: 'push-vert', chain: [], sets: 3 },
      { id: 'db-curl', chain: [], sets: 2, dumbbells: true },
      { id: 'dips', chain: [], sets: 2 },
      { id: 'abs', chain: [], sets: 3 },
    ],
  },
  // Uns 10 minutos para dias de semana: mantém a força e ganha minutos de reels.
  quick: {
    kind: 'quick', short: 'Treino rápido', name: 'Flexões, elevações e agachamentos',
    slots: [
      { id: 'push-main', chain: [], sets: 2 },
      { id: 'pull-main', chain: [], sets: 2 },
      { id: 'legs-main', chain: [], sets: 2 },
    ],
  },
  // Uma série só, a partir do ecrã de bloqueio: ganha minutos sem contar como treino do dia.
  snack: {
    kind: 'snack', short: 'Mini-série', name: 'Uma série de flexões para ganhar minutos',
    slots: [{ id: 'push-main', chain: [], sets: 1 }],
  },
};

const ROTATION: WorkoutKind[] = ['push', 'pull', 'legs'];
// As escadas vêm dos treinos empurrar/puxar/pernas; corpo inteiro e rápido reutilizam os mesmos slots (e o progresso).
const SLOT_DEFS: Record<string, SlotDef> = Object.fromEntries(
  ROTATION.flatMap((k) => WORKOUTS[k].slots.map((s) => [s.id, s])),
);
for (const k of ['full', 'quick', 'snack'] as const)
  for (const s of WORKOUTS[k].slots) s.chain = SLOT_DEFS[s.id]!.chain;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isHold = (exId: string) => EX[exId]!.detect.kind === 'hold';

/** Estado inicial de cada slot com base no teste de flexões e elevações. */
export function initialSlots(p: Profile): Record<string, SlotState> {
  const slots: Record<string, SlotState> = {};
  for (const def of Object.values(SLOT_DEFS)) {
    const first = EX[def.chain[0]!]!;
    slots[def.id] = { idx: 0, target: first.range[0] };
  }
  const push = p.maxPush;
  const pushIdx = push < 3 ? 0 : push < 8 ? 1 : push < 25 ? 2 : 3;
  const pushEx = EX[SLOT_DEFS['push-main']!.chain[pushIdx]!]!;
  slots['push-main'] = {
    idx: pushIdx,
    target: pushIdx === 2 ? clamp(Math.round(push * 0.6), ...pushEx.range) : pushEx.range[0],
  };
  const pull = p.maxPull;
  const pullIdx = pull === 0 ? 0 : pull < 5 ? 1 : 2;
  const pullEx = EX[SLOT_DEFS['pull-main']!.chain[pullIdx]!]!;
  slots['pull-main'] = {
    idx: pullIdx,
    target: pullIdx === 0 ? 3 : clamp(pullIdx === 1 ? pull : Math.round(pull * 0.6), ...pullEx.range),
  };
  return slots;
}

export interface PlannedItem {
  slot: string;
  ex: string;
  sets: number;
  target: number;
  hold: boolean;
  /** Treino rápido: não mexe na progressão. */
  noProgress?: boolean;
}

/** Lista de exercícios de um treino para o estado atual. */
export function buildWorkout(kind: WorkoutKind, s: State, now = new Date()): PlannedItem[] {
  const dumbbells = s.profile?.dumbbells ?? false;
  const back = comeback(s, now).factor;
  return WORKOUTS[kind].slots
    .filter((d) => dumbbells || !d.dumbbells)
    .map((d) => {
      const st = s.slots[d.id] ?? { idx: 0, target: EX[d.chain[0]!]!.range[0] };
      const ex = d.chain[Math.min(st.idx, d.chain.length - 1)]!;
      // Músculos em foco (avaliação do físico) ganham uma série extra.
      const light = kind === 'quick' || kind === 'snack';
      const extra = !light && s.profile?.focus?.includes(d.id) ? 1 : 0;
      const [lo] = EX[ex]!.range;
      const target = back < 1 ? Math.max(lo, Math.round(st.target * back)) : st.target;
      return { slot: d.id, ex, sets: d.sets + extra, target, hold: isHold(ex), noProgress: light || undefined };
    });
}

/** Próximo treino da rotação (continua de onde ficou, mesmo que falhe dias). */
export function nextKind(history: SessionLog[], p?: Profile | null): WorkoutKind {
  // Automático: 1 ou 2 dias de treino por semana pedem corpo inteiro.
  if ((p?.split ?? (p && p.days.length <= 2 ? 'weekend' : 'ppl')) === 'weekend') return 'full';
  const last = history.findLast((h) => h.complete && ROTATION.includes(h.kind));
  if (!last) return 'push';
  return ROTATION[(ROTATION.indexOf(last.kind) + 1) % ROTATION.length]!;
}

export interface Unlock {
  from: string;
  to: string;
}

/**
 * Aplica a sobrecarga progressiva depois de um treino:
 * todas as séries cumpridas → +1 rep (ou +5 s); acima do intervalo → exercício seguinte da escada;
 * muito abaixo do alvo → alvo desce um pouco.
 */
export function progress(slots: Record<string, SlotState>, items: PlannedItem[], logs: SetLog[]): Unlock[] {
  const unlocks: Unlock[] = [];
  for (const it of items) {
    const def = SLOT_DEFS[it.slot];
    const st = slots[it.slot];
    const sets = logs.filter((l) => l.ex === it.ex);
    if (!def || !st || it.noProgress || sets.length < it.sets) continue;
    const ex = EX[it.ex]!;
    const avg = sets.reduce((a, l) => a + l.done, 0) / sets.length;
    if (sets.every((l) => l.done >= l.target)) {
      st.target += it.hold ? 5 : 1;
      const next = def.chain[st.idx + 1];
      if (st.target > ex.range[1] && next) {
        st.idx++;
        st.target = EX[next]!.range[0];
        unlocks.push({ from: it.ex, to: next });
      }
    } else if (avg < it.target * 0.6) {
      st.target = Math.max(ex.range[0], st.target - (it.hold ? 5 : 1));
    }
  }
  return unlocks;
}

// ---------- calendário ----------
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const isTrainingDay = (p: Profile, d: Date) => p.days.includes(d.getDay()) || (p.holidays !== false && isHoliday(d));

/**
 * Plano que se adapta: depois de muitos dias sem treinar, o alvo baixa um pouco
 * para voltares sem falhar séries (e a progressão continua a partir daí).
 */
export function comeback(s: State, now = new Date()) {
  const last = Math.max(
    ...s.history.filter((h) => h.complete).map((h) => Date.parse(h.date)),
    ...s.checkins.map((c) => Date.parse(c)),
    0,
  );
  if (!last) return { days: 0, factor: 1 };
  const days = Math.floor((now.getTime() - last) / 864e5);
  return { days, factor: days >= 14 ? 0.8 : days >= 9 ? 0.9 : 1 };
}
export const isGymDay = (p: Profile, d: Date) => p.gymDays.includes(d.getDay());
