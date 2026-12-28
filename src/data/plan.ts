// Gerador de plano: divisão empurrar / puxar / pernas com sobrecarga progressiva.
// Cada "slot" tem uma escada de exercícios do mais fácil para o mais difícil.
import { weakPoint } from '../game/body';
import { fmtHours, sleepHours } from '../game/sleep';
import type { PainArea, GymPart, Profile, Routine, SessionLog, SetLog, SlotState, State, WorkoutKind } from '../types';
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
      { id: 'push-main', chain: ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup'], sets: 4 },
      { id: 'push-vert', chain: ['pike-pushup'], sets: 4 },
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
      { id: 'legs-main', chain: [], sets: 3 },
      { id: 'db-row', chain: [], sets: 3, dumbbells: true },
      { id: 'push-vert', chain: [], sets: 4 },
      { id: 'db-curl', chain: [], sets: 2, dumbbells: true },
      { id: 'dips', chain: [], sets: 3 },
      { id: 'abs', chain: [], sets: 2 },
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
    slots: [
      { id: 'push-main', chain: [], sets: 1 },
      { id: 'legs-main', chain: [], sets: 1 },
    ],
  },
  // Recuperação ativa (dias de descanso, depois do ginásio, antes de dormir). Não conta como treino.
  mobility: {
    kind: 'mobility', short: 'Mobilidade', name: 'Ancas, ombros e peito',
    slots: [
      { id: 'mob-squat', chain: ['deep-squat'], sets: 1 },
      { id: 'mob-hip', chain: ['hip-flexor'], sets: 2 },
      { id: 'mob-chest', chain: ['doorway-stretch'], sets: 2 },
      { id: 'mob-hang', chain: ['dead-hang'], sets: 1 },
    ],
  },
  // Montado por ele (state.routines): os exercícios saem de routineItems.
  custom: { kind: 'custom', short: 'O teu treino', name: 'Exercícios escolhidos por ti', slots: [] },
};

const ROTATION: WorkoutKind[] = ['push', 'pull', 'legs'];
// As escadas vêm dos treinos empurrar/puxar/pernas; corpo inteiro e rápido reutilizam os mesmos slots (e o progresso).
export const SLOT_DEFS: Record<string, SlotDef> = Object.fromEntries(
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

/** Exercícios do topo de uma escada que levam mochila às costas sem tapar o corpo à câmara, e o máximo de quilos. */
const PACK: Record<string, number> = { 'decline-pushup': 20, 'bulgarian-squat': 20, lunge: 20, pullup: 10 }; // muitas barras de porta aguentam 100 a 130 kg
export const kgText = (kg?: number) => (kg ? `${String(kg).replace('.', ',')} kg` : '');
/** O bloco em que este exercício já leva mochila (está no topo e é o que se faz agora). */
export function packSlot(s: State, ex: string): { id: string; max: number } | null {
  const def = Object.values(SLOT_DEFS).find((d) => d.chain[d.chain.length - 1] === ex);
  return PACK[ex] && def && s.profile?.pack !== false && s.slots[def.id]?.idx === def.chain.length - 1 ? { id: def.id, max: PACK[ex]! } : null;
}
/** Desligar a mochila: volta às reps do topo sem peso. */
export function dropPack(s: State) {
  for (const [id, st] of Object.entries(s.slots)) {
    if (!st.kg) continue;
    const chain = SLOT_DEFS[id]?.chain;
    if (chain) st.target = Math.max(st.target, EX[chain[Math.min(st.idx, chain.length - 1)]!]!.range[1]);
    delete st.kg;
  }
}

export interface PlannedItem {
  slot: string;
  ex: string;
  sets: number;
  target: number;
  hold: boolean;
  /** Treino rápido: não mexe na progressão. */
  noProgress?: boolean;
  /** Última série em drop set (estagnado 6 semanas). */
  drop?: boolean;
  /** Teste de força do mês: 1.ª série ao máximo. */
  test?: boolean;
  /** Quilos na mochila. */
  kg?: number;
}

/**
 * Mini-série: a app escolhe o que precisa. Depois do ginásio (peito cansado) ou se as flexões foram
 * mais treinadas nos últimos 3 dias, vão agachamentos; senão, flexões.
 */
export function snackSlot(s: State, now = new Date()): 'push-main' | 'legs-main' {
  const day = 86_400_000;
  const tired = gymRecent(s, now);
  if (tired) {
    // Poupa o que se treinou no ginásio. Sem registo do que foi (versões antigas), assume peito.
    if (!tired.length || tired.some((p) => p === 'peito' || p === 'ombros' || p === 'tríceps' || p === 'braços')) return tired.includes('pernas') ? 'push-main' : 'legs-main';
    if (tired.includes('pernas')) return 'push-main';
  }
  const since = now.getTime() - 3 * day;
  const chain = (id: string) => new Set(SLOT_DEFS[id]!.chain);
  const push = chain('push-main'), legs = chain('legs-main');
  let p = 0, l = 0;
  for (const h of s.history) {
    if (Date.parse(h.date) < since) continue;
    for (const set of h.sets) {
      if (push.has(set.ex)) p += set.done;
      if (legs.has(set.ex)) l += set.done;
    }
  }
  return p > l * 1.5 ? 'legs-main' : 'push-main';
}

/** Músculos treinados no ginásio hoje ou ontem (null se não houve ginásio). */
export function gymRecent(s: State, now = new Date()): GymPart[] | null {
  const days = [0, 1].map((d) => dayKey(new Date(now.getTime() - d * 86_400_000))).filter((k) => s.checkins.includes(k));
  if (!days.length) return null;
  return [...new Set(days.flatMap((k) => s.gymParts?.[k] ?? []))];
}

/** Blocos a tirar do treino em casa conforme o que já se treinou no ginásio. */
export const GYM_SKIP: Record<GymPart, string[]> = {
  peito: ['push-main', 'dips', 'db-press'],
  ombros: ['push-vert', 'db-press'],
  costas: ['pull-main', 'db-row'],
  bíceps: ['db-curl'],
  tríceps: ['dips'],
  antebraços: ['hang', 'mob-hang'],
  abdómen: ['abs', 'plank'],
  braços: ['dips', 'db-curl'], // registos antigos
  pernas: ['legs-main', 'goblet', 'lunge', 'rdl', 'wall'],
};

/** Como tornar mais difícil sem material de ginásio. */
const HARDER: Record<string, string> = {
  'decline-pushup': 'desce em 4 s.',
  'diamond-pushup': 'põe uma mochila com livros às costas.',
  'archer-pushup': 'desce em 4 s para cada lado.',
  pushup: 'põe uma mochila com livros às costas.',
  'bulgarian-squat': 'desce em 4 s.',
  squat: 'segura uma mochila cheia ao peito.',
  pullup: 'faz a descida em 5 s.',
  chinup: 'pendura uma mochila com livros.',
  'dead-hang': 'pendura-te numa toalha dobrada sobre a barra para treinar a pega.',
  'glute-bridge': 'faz numa perna só ou com a mochila na anca.',
  plank: 'põe a mochila nas costas.',
};

/** Exercícios que se evitam com dores numa zona. */
const PAIN_SKIP: Record<PainArea, string[]> = {
  ombros: ['push-vert', 'db-press', 'dips'],
  pulsos: ['push-main', 'push-vert', 'dips', 'plank'],
  costas: ['rdl', 'abs'],
  joelhos: ['legs-main', 'lunge', 'wall', 'goblet'],
};
const weekKey = (d: Date) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));

/**
 * O treinador decide sozinho: descarga a cada 6.ª semana, menos intensidade com pouco sono,
 * exercícios trocados com dores, e +1 série onde estagnaste 3 semanas. Com `kind`, só fala do que esse treino tem.
 */
export function coach(s: State, now = new Date(), kind?: WorkoutKind) {
  const has = (id: string) => !kind || WORKOUTS[kind].slots.some((d) => d.id === id);
  const today = dayKey(now);
  const notes: string[] = [];
  let factor = comeback(s, now).factor;
  let setsDelta = 0;
  // Descarga: semanas com treino antes desta; a 6.ª é mais leve.
  const weeks = new Set(s.history.filter((h) => h.complete && dayOf(h.date) < weekKey(now)).map((h) => weekKey(new Date(h.date))));
  const deload = weeks.size > 0 && (weeks.size + 1) % 6 === 0;
  if (deload) {
    setsDelta = -1;
    factor *= 0.85;
    notes.push('Semana de descarga: menos uma série e reps mais leves. É aqui que o músculo recupera e cresce.');
  }
  const sl = (s.sleep ?? []).find((x) => x.date === today);
  const slept = sleepHours(s, today) ?? 0; // noite mais sonecas
  if (sl && (slept < 6 || sl.feel === 0)) {
    factor *= 0.85;
    notes.push(slept < 6 ? `Dormiste pouco (${fmtHours(slept)}): hoje o treino é mais leve.` : 'Acordaste cansado: hoje o treino é mais leve.');
  } else {
    // Dívida de sono: o que faltou para 7,5 h nas últimas 7 noites registadas.
    const week = (s.sleep ?? []).filter((x) => x.date < today && Date.parse(x.date) > now.getTime() - 8 * 864e5);
    const debt = week.reduce((a, x) => a + Math.max(0, 7.5 - (sleepHours(s, x.date) ?? x.h)), 0);
    if (debt >= 5) {
      factor *= 0.9;
      notes.push(`Dívida de sono de ${Math.round(debt)} h esta semana: treino um pouco mais leve até recuperares.`);
    }
  }
  // Sobretreino: os seis dias antes de hoje, todos com treino (casa ou ginásio). Um plano de cinco dias não conta.
  const active = new Set([...s.history.filter((h) => h.complete && !['snack', 'mobility'].includes(h.kind)).map((h) => dayOf(h.date)), ...s.checkins]);
  if ([1, 2, 3, 4, 5, 6].every((i) => active.has(dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i))))) {
    factor *= 0.9;
    notes.push('Seis dias seguidos sem descanso: hoje mais leve. O músculo cresce quando paras.');
  }
  const pain = (s.pain ?? []).find((x) => x.date === today)?.areas ?? [];
  const skip = new Set(pain.flatMap((a) => PAIN_SKIP[a]));
  const gp = gymRecent(s, now);
  if (gp?.length) {
    gp.forEach((p) => GYM_SKIP[p].forEach((id) => skip.add(id)));
    notes.push(`Fizeste ${gp.join(', ')} no ginásio: hoje esses descansam.`);
  }
  // Teste de força mensal: a 1.ª vez que flexões e barras calham no mês. Num dia leve fica para o treino seguinte.
  const test = new Set<string>();
  if (factor >= 1 && !deload && s.history.some((h) => h.complete))
    for (const id of ['push-main', 'pull-main']) {
      const chain = SLOT_DEFS[id]!.chain;
      if (has(id) && !skip.has(id) && !s.history.some((h) => dayOf(h.date).startsWith(today.slice(0, 7)) && h.sets.some((x) => x.t && chain.includes(x.ex)))) test.add(id);
    }
  if (test.size) notes.push(`Teste de força do mês: na 1.ª série de ${test.size > 1 ? 'flexões e na de barra' : test.has('push-main') ? 'flexões' : 'barra'} faz o máximo que conseguires.`);
  if (pain.length) notes.push(`Dores em ${pain.join(' e ')}: tirámos os exercícios que puxam por aí e juntámos mobilidade.`);
  // Estagnação: o melhor das últimas 3 semanas não passa o das 3 anteriores.
  const extra = new Set<string>();
  const drop = new Set<string>();
  const t = now.getTime(), W3 = 21 * 864e5;
  for (const [id, st] of Object.entries(s.slots)) {
    const def = SLOT_DEFS[id];
    if (!def || !def.chain.length || !has(id)) continue;
    const ex = def.chain[Math.min(st.idx, def.chain.length - 1)]!;
    const best = (from: number, to: number) => {
      const xs = s.history.filter((h) => h.complete && Date.parse(h.date) >= from && Date.parse(h.date) < to).flatMap((h) => h.sets.filter((l) => l.ex === ex && !l.manual && (l.w ?? 0) === (st.kg ?? 0)).map((l) => l.done));
      return xs.length >= 2 ? Math.max(...xs) : null;
    };
    const recent = best(t - W3, t + 1), before = best(t - 2 * W3, t - W3);
    if (recent !== null && before !== null && recent <= before) {
      extra.add(id);
      // 6 semanas parado: muda o método (drop set na última série).
      const older = best(t - 3 * W3, t - 2 * W3);
      if (older !== null && recent <= older) {
        drop.add(id);
        notes.push(`${EX[ex]!.name} parado há 6 semanas: última série em drop set. Quando falhares, passa à variante mais fácil e continua.`);
      } else notes.push(`${EX[ex]!.name} parado há 3 semanas: +1 série para desbloquear.`);
    }
    // No topo da escada e com o alvo no máximo: sobe a carga em casa.
    if (st.kg && !skip.has(id) && !test.has(id)) notes.push(`${EX[ex]!.name} com ${kgText(st.kg)} na mochila, às costas e bem apertada.`);
    else if (st.idx >= def.chain.length - 1 && st.target >= EX[ex]!.range[1] && HARDER[ex] && !packSlot(s, ex)) notes.push(`${EX[ex]!.name} está fácil: ${HARDER[ex]}`);
  }
  return { factor, setsDelta, skip, extra, drop, test, pain, notes, deload };
}

/** Lista de exercícios de um treino para o estado atual. */
export function buildWorkout(kind: WorkoutKind, s: State, now = new Date()): PlannedItem[] {
  const dumbbells = s.profile?.dumbbells ?? false;
  const light = kind === 'quick' || kind === 'snack' || kind === 'mobility';
  const c = kind === 'mobility' ? null : coach(s, now, kind);
  const back = c?.factor ?? 1;
  const weak = new Set(weakPoint(s).slots);
  let pick = kind === 'snack' ? snackSlot(s, now) : null;
  // A mini-série desbloqueia minutos: há sempre uma. Com dores na zona escolhida, vai a outra.
  if (pick && c?.skip.has(pick)) {
    const other = pick === 'push-main' ? 'legs-main' : 'push-main';
    if (!c.skip.has(other)) pick = other;
  }
  let slots = WORKOUTS[kind].slots.filter((d) => (dumbbells || !d.dumbbells) && (pick ? d.id === pick : !c?.skip.has(d.id)));
  // Com dores, a mobilidade entra no fim (só nos treinos normais).
  if (c?.pain.length && !light) slots.push(...WORKOUTS.mobility.slots.filter((m) => m.id !== 'mob-hang' || !c.pain.includes('ombros')));
  if (!slots.length) slots = WORKOUTS.mobility.slots; // tudo a descansar: solta o corpo
  return slots
    .map((d) => {
      const st = s.slots[d.id] ?? { idx: 0, target: EX[d.chain[0]!]!.range[0] };
      const ex = d.chain[Math.min(st.idx, d.chain.length - 1)]!;
      // O ponto fraco (fita ou foto, ver game/body.ts) e exercícios estagnados ganham uma série extra.
      const mob = d.id.startsWith('mob-');
      const extra = light || mob ? 0 : (weak.has(d.id) ? 1 : 0) + (c?.extra.has(d.id) ? 1 : 0);
      const sets = light || mob ? d.sets : Math.max(1, d.sets + extra + (c?.setsDelta ?? 0));
      const [lo] = EX[ex]!.range;
      const target = back < 1 && !mob ? Math.max(lo, Math.round(st.target * back)) : st.target;
      const test = (!light && c?.test.has(d.id)) || undefined;
      return { slot: d.id, ex, sets, target, hold: isHold(ex), noProgress: light || mob || undefined, drop: c?.drop.has(d.id) || undefined, test,
        // O teste do mês e a mini-série são sem peso, para se compararem e para começarem já.
        kg: (!test && kind !== 'snack' && packSlot(s, ex) && st.kg) || undefined };
    });
}

/** O alvo certo para um exercício escolhido à mão: o do plano, se é o que se faz agora; senão sai do nível e do recorde. */
export function autoTarget(s: State, ex: string): number {
  const [lo, hi] = EX[ex]!.range;
  for (const d of Object.values(SLOT_DEFS)) {
    const st = s.slots[d.id], i = d.chain.indexOf(ex);
    if (!st || i < 0) continue;
    if (i === st.idx) return st.target;
    if (i < st.idx) return hi; // já dominado
  }
  const best = s.bests[ex] ?? 0;
  return clamp(isHold(ex) ? Math.round((best * 0.7) / 5) * 5 : Math.round(best * 0.7), lo, hi);
}

/** Por que exercícios se pode trocar este, a meio do treino: o mesmo músculo principal, sem repetir nem puxar pelo que dói. */
export function alternatives(s: State, it: PlannedItem, items: PlannedItem[], now = new Date()): string[] {
  const main = (ex: string) => EX[ex]!.muscles.split(/[ ,]/)[0], skip = coach(s, now).skip;
  const defs = Object.values(SLOT_DEFS).filter((d) => !d.id.startsWith('mob-'));
  return Object.keys(EX).filter((ex) => {
    if (main(ex) !== main(it.ex) || items.some((x) => x.ex === ex)) return false;
    if (EX[ex]!.equipment === 'dumbbells' && !s.profile?.dumbbells) return false;
    const own = defs.filter((d) => d.chain.includes(ex));
    // Variantes muito acima do nível dele ficam de fora.
    return own.length > 0 && !own.every((d) => skip.has(d.id)) && own.some((d) => d.chain.indexOf(ex) <= (s.slots[d.id]?.idx ?? 0) + 1);
  });
}
/** Troca só neste treino: não mexe nos níveis do plano. */
export const swapped = (s: State, it: PlannedItem, ex: string): PlannedItem => ({ slot: it.slot, ex, sets: it.sets, target: autoTarget(s, ex), hold: isHold(ex), noProgress: true });

/** Os exercícios de um treino montado por ele. Não mexe nos níveis do plano. */
export const routineItems = (s: State, r: Routine): PlannedItem[] =>
  r.items.filter((i) => EX[i.ex]).map((i) => {
    const pack = i.target === undefined ? packSlot(s, i.ex) : null;
    return { slot: `own-${i.ex}`, ex: i.ex, sets: i.sets, target: i.target ?? autoTarget(s, i.ex), hold: isHold(i.ex), noProgress: true, kg: (pack && s.slots[pack.id]?.kg) || undefined };
  });

/** A que parte do plano pertence um exercício. */
export const partOf = (ex: string) => ROTATION.find((k) => WORKOUTS[k].slots.some((d) => d.chain.includes(ex)));

/** Próximo treino da rotação (continua de onde ficou, mesmo que falhe dias). */
export function nextKind(history: SessionLog[], p?: Profile | null): WorkoutKind {
  // Automático: 1 ou 2 dias de treino por semana pedem corpo inteiro.
  if ((p?.split ?? (p && p.days.length <= 2 ? 'weekend' : 'ppl')) === 'weekend') return 'full';
  const last = history.findLast((h) => h.complete && ROTATION.includes(h.kind));
  if (!last) return 'push';
  return ROTATION[(ROTATION.indexOf(last.kind) + 1) % ROTATION.length]!;
}

/**
 * O treino a propor nesse dia: o próximo da rotação, ou o seguinte se o exercício principal está a descansar
 * (ginásio de ontem, dores de hoje). O que ficou para trás volta logo depois.
 */
export function todayKind(s: State, now = new Date()): WorkoutKind {
  const first = nextKind(s.history, s.profile), at = ROTATION.indexOf(first);
  if (at < 0) return first;
  const skip = new Set([
    ...(gymRecent(s, now) ?? []).flatMap((p) => GYM_SKIP[p]),
    ...((s.pain ?? []).find((x) => x.date === dayKey(now))?.areas ?? []).flatMap((a) => PAIN_SKIP[a]),
  ]);
  return [0, 1, 2].map((i) => ROTATION[(at + i) % 3]!).find((k) => !skip.has(WORKOUTS[k].slots[0]!.id)) ?? first;
}

export interface Unlock {
  from: string;
  to: string;
}

/**
 * Aplica a sobrecarga progressiva depois de um treino:
 * todas as séries cumpridas → +1 rep (ou +5 s), +2 se foi fácil, igual se quase falhou; acima do intervalo → exercício
 * seguinte da escada, ou, no topo, mais quilos na mochila; num dia leve só sobe se chegou ao alvo normal; muito abaixo do alvo → alvo desce um pouco. O teste do mês sobe o alvo para 65% do máximo.
 */
export function progress(slots: Record<string, SlotState>, items: PlannedItem[], logs: SetLog[], pack = true): Unlock[] {
  const unlocks: Unlock[] = [];
  for (const it of items) {
    const def = SLOT_DEFS[it.slot];
    const st = slots[it.slot];
    const sets = logs.filter((l) => l.ex === it.ex);
    if (!def || !st || it.noProgress || sets.length < it.sets) continue;
    if (st.kg && !it.kg) continue; // feito sem a mochila: não diz nada sobre o alvo com peso
    const ex = EX[it.ex]!;
    const avg = sets.reduce((a, l) => a + l.done, 0) / sets.length;
    const felt = sets.filter((l) => l.e !== undefined).map((l) => l.e!);
    const effort = felt.length ? felt.reduce<number>((a, b) => a + b, 0) / felt.length : 1;
    const max = sets.find((l) => l.t && !l.manual)?.done ?? 0, tested = Math.min(ex.range[1] + 1, Math.round(max * 0.65));
    if (sets.every((l) => l.done >= l.target)) {
      // Dia leve (pouco sono, descarga, regresso): cumprir um alvo reduzido não é sinal de estar mais forte.
      if (it.target < st.target && !sets.every((l) => l.done >= st.target)) continue;
      const easy = effort < 0.5;
      st.target += (it.hold ? 5 : 1) * (easy ? 2 : effort > 1.5 ? 0 : 1);
      st.target = Math.max(st.target, tested);
      const next = def.chain[st.idx + 1];
      // Fácil e já perto do topo: passa à seguinte sem esperar pelas últimas reps.
      if (next && (st.target > ex.range[1] || (easy && st.target >= ex.range[1] * 0.85))) {
        st.idx++;
        st.target = EX[next]!.range[0];
        unlocks.push({ from: it.ex, to: next });
      } else if (!next && pack && PACK[it.ex] && st.target > ex.range[1]) {
        const kg = Math.min(PACK[it.ex]!, st.kg ? st.kg + 2.5 : 5);
        // Mais peso pede menos reps; com o máximo de quilos, fica-se pelo topo.
        st.target = kg === st.kg ? ex.range[1] : Math.max(ex.range[0], Math.round(ex.range[1] * 0.75));
        st.kg = kg;
      }
    } else if (max) {
      // Depois de uma série ao máximo, as outras saem mais fracas: o teste sobe o alvo, nunca o desce.
      st.target = Math.max(st.target, Math.min(ex.range[1], tested));
    } else if (avg < it.target * 0.6) {
      st.target = Math.max(ex.range[0], st.target - (it.hold ? 5 : 1));
    }
  }
  return unlocks;
}

// ---------- calendário ----------
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Dia local de uma data guardada (os treinos ficam em UTC: entre a meia-noite e a 1h, no verão, o texto diz o dia anterior). */
export const dayOf = (iso: string) => (iso.length === 10 ? iso : dayKey(new Date(iso)));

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
