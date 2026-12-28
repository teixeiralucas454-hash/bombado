// Alimentos comuns em Portugal, por porção do dia a dia. Valores aproximados: servem para acertar o dia, não para pesar comida.
import type { Dish, State } from '../types';

export interface Food { id: string; name: string; portion: string; g: number; kcal: number; group: string }
const G = (group: string, l: [string, string, string, number, number][]): Food[] => l.map(([id, name, portion, g, kcal]) => ({ id, name, portion, g, kcal, group }));

export const FOODS: Food[] = [
  ...G('Carne e peixe', [
    ['frango', 'Frango grelhado', '1 bife ou perna', 32, 190],
    ['peru', 'Bife de peru', '1 bife', 30, 160],
    ['vaca', 'Bife de vaca', '1 bife', 33, 260],
    ['porco', 'Costeleta ou febra de porco', '1 unidade', 30, 260],
    ['carnepicada', 'Carne picada ou almôndegas', '1 porção', 26, 300],
    ['bacalhau', 'Bacalhau cozido ou assado', '1 posta', 34, 170],
    ['bacbras', 'Bacalhau à Brás', '1 prato', 28, 560],
    ['bacnatas', 'Bacalhau com natas', '1 prato', 27, 650],
    ['sardinhas', 'Sardinhas assadas', '4 unidades', 32, 300],
    ['salmao', 'Salmão', '1 posta', 28, 290],
    ['pescada', 'Pescada ou dourada', '1 posta', 28, 160],
    ['atum', 'Lata de atum', '1 lata', 20, 130],
    ['sardlata', 'Lata de sardinhas', '1 lata', 20, 200],
    ['fiambre', 'Fiambre de peru ou frango', '3 fatias', 10, 60],
    ['presunto', 'Presunto', '3 fatias', 12, 110],
    ['chourico', 'Chouriço', '5 rodelas', 8, 150],
  ]),
  ...G('Ovos e laticínios', [
    ['ovos', 'Ovos', '2 ovos', 13, 150],
    ['skyr', 'Skyr', '1 copo', 17, 95],
    ['iog', 'Iogurte grego', '1 copo', 8, 130],
    ['iogprot', 'Iogurte proteico', '1 unidade', 20, 130],
    ['iognat', 'Iogurte normal', '1 unidade', 5, 90],
    ['leite', 'Leite meio-gordo', '1 copo', 8, 115],
    ['queijof', 'Queijo fresco', '1 unidade', 9, 120],
    ['quark', 'Queijo quark', 'meia embalagem', 24, 150],
    ['queijo', 'Queijo flamengo', '2 fatias', 10, 130],
    ['requeijao', 'Requeijão', '3 colheres', 8, 130],
    ['whey', 'Proteína em pó', '1 dose', 24, 120],
  ]),
  ...G('Pratos e acompanhamentos', [
    ['arroz', 'Arroz', '1 porção', 4, 200],
    ['massa', 'Massa', '1 porção', 7, 220],
    ['batata', 'Batatas cozidas', '2 médias', 4, 160],
    ['fritas', 'Batatas fritas', '1 porção', 4, 350],
    ['feijao', 'Feijão', '1 porção', 11, 170],
    ['grao', 'Grão', '1 porção', 11, 200],
    ['lentilhas', 'Lentilhas', '1 porção', 13, 170],
    ['sopa', 'Sopa de legumes', '1 prato', 3, 120],
    ['caldov', 'Caldo verde', '1 prato', 6, 180],
    ['cozido', 'Cozido à portuguesa', '1 prato', 38, 750],
    ['feijoada', 'Feijoada', '1 prato', 34, 680],
    ['arrozpato', 'Arroz de pato', '1 prato', 30, 650],
    ['francesinha', 'Francesinha', '1 unidade', 50, 1100],
    ['bifana', 'Bifana', '1 unidade', 22, 380],
    ['pizza', 'Pizza', '3 fatias', 30, 780],
    ['hamburguer', 'Hambúrguer no pão', '1 unidade', 26, 520],
    ['salada', 'Salada ou legumes', '1 porção', 2, 60],
  ]),
  ...G('Pão e pequeno-almoço', [
    ['pao', 'Pão (carcaça)', '1 unidade', 5, 150],
    ['paoforma', 'Pão de forma', '2 fatias', 5, 140],
    ['tosta', 'Tosta mista', '1 unidade', 20, 380],
    ['paofiambre', 'Pão com fiambre e queijo', '1 unidade', 16, 300],
    ['aveia', 'Aveia com leite', '1 taça', 14, 310],
    ['cereais', 'Cereais com leite', '1 taça', 9, 250],
    ['manteigaam', 'Manteiga de amendoim', '1 colher', 5, 125],
    ['nata', 'Pastel de nata', '1 unidade', 3, 220],
    ['croissant', 'Croissant', '1 unidade', 5, 280],
  ]),
  ...G('Fruta e lanches', [
    ['banana', 'Banana', '1 unidade', 1, 105],
    ['maca', 'Maçã ou pera', '1 unidade', 0, 80],
    ['laranja', 'Laranja', '1 unidade', 1, 65],
    ['nozes', 'Frutos secos', '1 mão cheia', 6, 180],
    ['tremocos', 'Tremoços', '1 pires', 8, 60],
    ['amendoins', 'Amendoins', '1 mão cheia', 8, 180],
    ['barra', 'Barra proteica', '1 unidade', 20, 210],
    ['chocolate', 'Chocolate', '4 quadrados', 2, 160],
    ['bolachas', 'Bolachas', '4 unidades', 2, 180],
    ['cerveja', 'Cerveja', '1 garrafa', 1, 140],
    ['refri', 'Refrigerante', '1 lata', 0, 140],
  ]),
];
export const FOOD: Record<string, Food> = Object.fromEntries(FOODS.map((f) => [f.id, f]));

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** O que ele escreveu, leu ou fotografou nos últimos dias, uma vez cada, do mais usado para o menos. */
export function ownFoods(food: State['food'], q = '') {
  const m = new Map<string, { name: string; g: number; kcal: number; n: number; day: string; i: number }>();
  let i = 0;
  for (const [day, d] of Object.entries(food))
    for (const c of d.custom ?? []) {
      if (c.name.endsWith(HALF)) continue;
      const k = plain(c.name), old = m.get(k);
      // Se corrigiu os valores, contam os últimos.
      m.set(k, { ...(old && old.day > day ? old : { name: c.name, g: c.g, kcal: c.kcal, day, i: i++ }), n: (old?.n ?? 0) + 1 });
    }
  return [...m.entries()].filter(([k]) => plain(q).split(/\s+/).every((w) => k.includes(w))).map(([, v]) => v).sort((a, b) => b.n - a.n || b.day.localeCompare(a.day) || b.i - a.i);
}
/** Proteína e calorias de uma refeição guardada. */
export const dishSum = (d: Dish) => ({
  g: Math.round(d.items.reduce((a, i) => a + (FOOD[i.id]?.g ?? 0) * i.n, 0) + d.custom.reduce((a, c) => a + c.g, 0)),
  kcal: Math.round(d.items.reduce((a, i) => a + (FOOD[i.id]?.kcal ?? 0) * i.n, 0) + d.custom.reduce((a, c) => a + c.kcal, 0)),
});

/** Uma a três coisas que chegam para a proteína que falta, a começar pelo que ele costuma comer. */
export function closeGap(food: State['food'], missing: number): Food[] {
  const used = new Map<string, number>();
  for (const d of Object.values(food)) for (const i of d.items ?? []) used.set(i.id, (used.get(i.id) ?? 0) + 1);
  const rich = (f: Food | undefined): f is Food => !!f && f.g >= 7 && f.kcal / f.g <= 20;
  const pool = [...new Set([...[...used].sort((a, b) => b[1] - a[1]).map(([id]) => id), 'skyr', 'atum', 'frango', 'ovos', 'leite'])].map((id) => FOOD[id]).filter(rich).slice(0, 7);
  let best: Food[] = [], cost = Infinity;
  const walk = (from: number, pick: Food[], g: number) => {
    // Faltar custa mais do que passar, e quanto menos coisas melhor.
    const c = pick.length ? (g < missing ? (missing - g) * 3 : g - missing) + pick.length * 4 : Infinity;
    if (c < cost) (cost = c), (best = pick);
    if (pick.length < 3) for (let i = from; i < pool.length; i++) walk(i + 1, [...pick, pool[i]!], g + pool[i]!.g);
  };
  walk(0, [], 0);
  return best;
}

export const HALF = ', meia';
export const searchFoods = (q: string) => FOODS.filter((f) => plain(q).split(/\s+/).every((w) => plain(`${f.name} ${f.group}`).includes(w)));
