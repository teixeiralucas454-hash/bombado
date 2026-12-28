// O corpo ao longo do tempo: proporções e ponto fraco, tendência do peso, e as metas de proteína e calorias que saem daí.
import { dayOf } from '../data/plan';
import type { State } from '../types';

export type Part = 'shoulders' | 'chest' | 'arm' | 'thigh';
export type Tape = 'arm' | 'chest' | 'waist' | 'thigh' | 'shoulders';
export const TAPE: [Tape, string, string][] = [
  ['shoulders', 'Ombros', 'à volta, na parte mais larga'],
  ['chest', 'Peito', 'pela linha dos mamilos'],
  ['arm', 'Braço', 'contraído, na parte mais grossa'],
  ['waist', 'Cintura', 'pelo umbigo, sem encolher'],
  ['thigh', 'Coxa', 'na parte mais grossa'],
];
/** Proporções de um físico em V, em relação à cintura. São referências estéticas comuns, não regras de saúde. */
export const GOLD: Record<Part, number> = { shoulders: 1.6, chest: 1.3, arm: 0.46, thigh: 0.7 };
export const SLOTS: Record<Part, { label: string; slots: string[] }> = {
  shoulders: { label: 'ombros e costas', slots: ['push-vert', 'pull-main'] },
  chest: { label: 'peito', slots: ['push-main', 'db-press'] },
  arm: { label: 'braços', slots: ['dips', 'db-curl', 'pull-main'] },
  thigh: { label: 'pernas', slots: ['legs-main', 'goblet'] },
};
const DAY = 864e5;

/** Última medida de cada zona. */
export function latest(s: State) {
  const out: Partial<Record<Tape, number>> = {};
  for (const m of s.measures) for (const [k] of TAPE) if (m[k]) out[k] = m[k];
  return out;
}
export const shoulderWaist = (m: { shoulders?: number; waist?: number }) => (m.shoulders && m.waist ? m.shoulders / m.waist : null);

/**
 * O que está mais atrasado em relação às proporções: primeiro pela fita, senão pela última foto medida.
 * Sem dados, ombros e costas, que são o que mais faz o V. As pernas só passam à frente se estiverem bem abaixo.
 */
export function weakPoint(s: State): { label: string; slots: string[]; from: 'fita' | 'foto' | null } {
  const m = latest(s);
  if (m.waist) {
    const r = (Object.keys(GOLD) as Part[]).filter((k) => m[k]).map((k) => ({ k, v: m[k]! / m.waist! / GOLD[k] + (k === 'thigh' ? 0.08 : 0) }));
    if (r.length >= 2) return { ...SLOTS[r.sort((a, b) => a.v - b.v)[0]!.k], from: 'fita' };
  }
  const f = [...s.physique].reverse().find((l) => l.focus?.length);
  if (f) return { ...(Object.values(SLOTS).find((x) => x.slots.includes(f.focus[0]!)) ?? SLOTS.shoulders), from: 'foto' };
  return { ...SLOTS.shoulders, from: null };
}

// ---------- peso ----------
const at = (d: string) => Date.parse(`${d}T12:00:00`);
/** Média de cada semana (7 dias a contar de hoje para trás), da mais antiga para a mais recente. */
export function weeklyWeight(s: State, now = new Date(), weeks = 12) {
  const end = now.getTime();
  return Array.from({ length: weeks }, (_, i) => {
    const to = end - (weeks - 1 - i) * 7 * DAY;
    const w = s.weights.filter((x) => at(x.date) > to - 7 * DAY && at(x.date) <= to + DAY / 2);
    return w.length ? Math.round((w.reduce((a, x) => a + x.kg, 0) / w.length) * 10) / 10 : null;
  });
}

/** Quilos por semana nas últimas 4 a 5 semanas (reta pelas pesagens), ou null sem dados que cheguem. */
export function weightRate(s: State, now = new Date()) {
  const pts = s.weights.filter((x) => now.getTime() - at(x.date) < 35 * DAY).map((x) => [at(x.date) / (7 * DAY), x.kg] as const);
  if (pts.length < 3 || pts[pts.length - 1]![0] - pts[0]![0] < 1.9) return null;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return den ? pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / den : null;
}

/** Peso de referência: a média da última semana com pesagens, que não salta com a água de um dia. */
export const trendKg = (s: State, now = new Date()) => weeklyWeight(s, now).filter((x) => x !== null).pop() ?? s.profile?.weightKg ?? 80;

/** Metas do dia, acertadas pelo ritmo a que o peso muda, e uma frase com o que isso quer dizer. */
export function targets(s: State, now = new Date()) {
  const kg = trendKg(s, now), r = weightRate(s, now), p = s.profile;
  let perKg = 1.8, extra = 300, line = 'Pesa-te 1 a 3 vezes por semana e a app acerta as metas sozinha.';
  if (r !== null) {
    const pct = (r / kg) * 100;
    const waists = s.measures.filter((m) => m.waist && now.getTime() - at(m.date) < 60 * DAY); // as antigas já não dizem nada
    const w = waists.length > 1 ? waists[waists.length - 1]!.waist! - waists[waists.length - 2]!.waist! : 0;
    if (pct < -0.1) {
      perKg = 2.2;
      extra = 500;
      line = 'Estás a perder peso: come mais, com mais proteína, para não perderes músculo.';
    } else if (pct < 0.1) {
      perKg = 2;
      extra = 450;
      line = 'Peso parado: junta um lanche por dia para o músculo ter com que crescer.';
    } else if (pct > 0.6 || w >= 2) {
      extra = 100;
      line = w >= 2 ? 'O peso sobe e a cintura também: parte é gordura. Corta um pouco nos doces e no pão.' : 'Estás a subir depressa: parte será gordura. Come um pouco menos, mantém a proteína.';
    } else line = 'Bom ritmo: é assim que se ganha sobretudo músculo.';
  }
  const protein = Math.round((kg * perKg) / 5) * 5;
  // Mifflin-St Jeor (homem) x atividade moderada.
  const kcal = p?.age && p.heightCm ? Math.round(((10 * kg + 6.25 * p.heightCm - 5 * p.age + 5) * 1.55 + extra) / 50) * 50 : null;
  return { kg, rate: r, protein, kcal, line };
}

// ---------- teste de força do mês ----------
const TESTS: [string, string[]][] = [
  ['Flexões', ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup']],
  ['Barra', ['pullup-negative', 'chinup', 'pullup']],
];
/** O resultado de cada mês, com o exercício em que foi feito (mudar de exercício não se compara). */
export function strengthTests(s: State) {
  return TESTS.map(([name, ids]) => ({
    name,
    list: s.history.flatMap((h) => h.sets.filter((x) => x.t && ids.includes(x.ex)).map((x) => ({ month: dayOf(h.date).slice(0, 7), ex: x.ex, reps: x.done }))).slice(-6),
  })).filter((t) => t.list.length);
}
