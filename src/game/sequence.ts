// Ordem das séries num treino: seguidas, ou a alternar dois exercícios que não usam os mesmos músculos.
import { EX } from '../data/exercises';
import type { PlannedItem } from '../data/plan';

export interface Step {
  it: PlannedItem;
  set: number;
  /** Par a que pertence, quando se alterna. */
  pair?: number;
}

const muscles = (it: PlannedItem) => EX[it.ex]!.muscles.toLowerCase().split(', ').map((m) => m.split(' ')[0]!);
/** O teste do mês faz-se descansado, a mobilidade não precisa, e dois exercícios na barra cansam as mesmas mãos. */
const fits = (a: PlannedItem, b: PlannedItem) =>
  ![a, b].some((x) => x.test || x.slot.startsWith('mob-')) &&
  !(EX[a.ex]!.equipment === 'bar' && EX[b.ex]!.equipment === 'bar') &&
  !muscles(a).some((m) => muscles(b).includes(m));

/** Pares para alternar: cada exercício com o primeiro que vem depois e não puxa pelos mesmos músculos. */
export function pairs(items: PlannedItem[]): [PlannedItem, PlannedItem][] {
  const used = new Set<PlannedItem>(), out: [PlannedItem, PlannedItem][] = [];
  items.forEach((a, i) => {
    if (used.has(a)) return;
    const b = items.slice(i + 1).find((x) => !used.has(x) && fits(a, x));
    if (!b) return;
    used.add(a).add(b);
    out.push([a, b]);
  });
  return out;
}

export function sequence(items: PlannedItem[], alternate = false): Step[] {
  const all = (it: PlannedItem, pair?: number): Step[] => Array.from({ length: it.sets }, (_, i) => ({ it, set: i + 1, pair }));
  const ps = alternate ? pairs(items) : [];
  return items.flatMap((it) => {
    const n = ps.findIndex((p) => p.includes(it));
    if (n < 0) return all(it);
    const [a, b] = ps[n]!;
    if (it === b) return []; // já entrou com o par
    const x = all(a, n), y = all(b, n);
    return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => [x[i], y[i]]).flat().filter((s): s is Step => !!s);
  });
}

/** Passar de um exercício para o par: o músculo que trabalhou descansa durante a série do outro. */
export const swaps = (a: Step | undefined, b: Step | undefined) => !!a && !!b && a.pair !== undefined && a.pair === b.pair && a.it !== b.it;
export const halfRest = (sec: number) => Math.max(30, Math.round(sec / 2));

/** Duração prevista, em minutos. */
export function planMinutes(items: PlannedItem[], alternate: boolean | undefined, restSec: number) {
  const st = sequence(items, alternate), short = st.filter((s, i) => swaps(st[i - 1], s)).length;
  return Math.round(st.length * 2.2 - (short * (restSec - halfRest(restSec))) / 60);
}
