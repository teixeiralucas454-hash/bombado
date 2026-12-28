import { describe, expect, it } from 'vitest';
import { HALF, ownFoods } from '../data/foods';
import { portion, readProduct, validCode, type Product } from '../data/product';
import { cleanState } from '../game/clean';
import { readCode } from '../pose/barcode';
import { defaultState } from '../store';

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const R = (d: number) => [...L[d]!].map((b) => (b === '1' ? '0' : '1')).join('');
const G = (d: number) => [...R(d)].reverse().join('');
const bars = (c: string) => {
  const d = [...c].map(Number);
  return `101${d.slice(1, 7).map((x, i) => (PAR[d[0]!]![i] === 'L' ? L[x]! : G(x))).join('')}01010${d.slice(7).map(R).join('')}101`;
};
/** Fotografia simulada: barras com ruído, pouca luz e desfoque de um píxel. */
function photo(code: string, o: { vertical?: boolean; px?: number; tilt?: number } = {}) {
  const b = bars(code), px = o.px ?? 3, w = 640, h = 480, data = new Uint8ClampedArray(w * h * 4);
  const [W, H] = o.vertical ? [h, w] : [w, h], x0 = (W - b.length * px) / 2;
  const ink = (x: number, y: number) => (y > H * 0.25 && y < H * 0.75 && b[Math.floor((x + (y - H / 2) * (o.tilt ?? 0) - x0) / px)] === '1' ? 50 : 190);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [a, c] = o.vertical ? [y, x] : [x, y];
      const v = (ink(a - 0.5, c) + ink(a + 0.5, c)) / 2 + 12 * Math.sin(x * 12.9 + y * 78.2);
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
  return { data, width: w, height: h };
}

describe('código de barras', () => {
  it('confere o algarismo de controlo', () => {
    expect(['5601049132995', '3017620422003', '96385074'].every(validCode)).toBe(true);
    expect(['5601049132996', '560104913299', '', 'abc'].some(validCode)).toBe(false);
  });
  it('lê o código com ruído, inclinado e na vertical', () => {
    expect(readCode(photo('5601049132995'))).toBe('5601049132995');
    expect(readCode(photo('3017620422003', { px: 3.5 }))).toBe('3017620422003');
    expect(readCode(photo('5601049132995', { tilt: 0.15 }))).toBe('5601049132995');
    expect(readCode(photo('5601049132995', { vertical: true }), true)).toBe('5601049132995');
  });
  it('sem código não inventa nada', () => {
    const p = photo('5601049132995');
    for (let i = 0; i < p.data.length; i++) p.data[i] = i % 4 === 3 ? 255 : 120 + 60 * Math.sin(i * 7.7);
    expect([readCode(p), readCode(p, true)]).toEqual([null, null]);
  });
});

describe('produtos do Open Food Facts', () => {
  const milk = { product: { product_name_pt: 'Leite Meio-Gordo', brands: 'Mimosa,Lactogal', serving_quantity: 250, serving_quantity_unit: 'ml', product_quantity: 1000, nutriments: { proteins_100g: 3.3, 'energy-kcal_100g': 48 } } };
  it('nome, marca, dose e valores da dose', () => {
    const p = readProduct(milk) as Product;
    expect(p).toMatchObject({ name: 'Leite Meio-Gordo Mimosa', amount: 250, unit: 'ml' });
    expect(portion(p, 250)).toEqual({ name: 'Leite Meio-Gordo Mimosa (250 ml)', g: 8, kcal: 120 });
  });
  it('sem dose usa a embalagem pequena, senão 100 g; e converte kJ', () => {
    const p = (q: number) => readProduct({ product: { product_name: 'X', product_quantity: String(q), nutriments: { proteins_100g: '10', energy_100g: 418.4 } } }) as Product;
    expect([p(150).amount, p(400).amount]).toEqual([150, 100]);
    expect(p(150).kcal100).toBeCloseTo(100);
  });
  it('fichas vazias ou impossíveis dão só o nome', () => {
    expect(readProduct({ status: 0 })).toBeNull();
    expect(readProduct(null)).toBeNull();
    expect(readProduct({ product: { product_name: 'Bolacha', nutriments: { proteins_100g: 7 } } })).toEqual({ name: 'Bolacha' });
    expect(readProduct({ product: { product_name: 'Bolacha', nutriments: { proteins_100g: 700, 'energy-kcal_100g': 400 } } })).toEqual({ name: 'Bolacha' });
  });
});

describe('os teus alimentos', () => {
  const day = (custom: { name: string; g: number; kcal: number }[]) => ({ snacks: [], meals: [], custom });
  const food = {
    '2026-12-01': day([{ name: 'Barra X', g: 20, kcal: 200 }, { name: 'Sopa da avó', g: 5, kcal: 120 }]),
    '2026-12-03': day([{ name: 'barra x', g: 21, kcal: 210 }, { name: `Barra X${HALF}`, g: 10, kcal: 100 }]),
  };
  it('uma vez cada, com os últimos valores e o mais usado primeiro', () => {
    expect(ownFoods(food).map((f) => [f.name, f.g, f.n])).toEqual([['barra x', 21, 2], ['Sopa da avó', 5, 1]]);
    expect(ownFoods(food, 'avo').map((f) => f.name)).toEqual(['Sopa da avó']);
  });
  it('um alimento partido não estraga o dia', () => {
    const s = cleanState({ ...defaultState(), food: { '2026-12-01': { ...day([]), custom: [null, { name: 'A', g: 1, kcal: 2 }, { g: 3 }], items: [{ id: 'skyr' }] } } }, defaultState());
    expect(s.dropped).toBe(3);
    expect(s.state.food['2026-12-01']).toMatchObject({ custom: [{ name: 'A', g: 1, kcal: 2 }], items: [] });
  });
});
