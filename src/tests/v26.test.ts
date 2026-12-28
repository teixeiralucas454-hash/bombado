// 2.6: mão no ar, e dias leves que não sobem o alvo.
import { describe, expect, it } from 'vitest';
import { progress, type PlannedItem } from '../data/plan';
import { HandRaise, type Landmark } from '../pose/engine';
import { defaultState } from '../store';
import type { SetLog } from '../types';

/** Pessoa de pé, de frente. l e r: altura dos pulsos. */
const person = (l: number, r: number, noseY = 0.25): Landmark[] => {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.05 }));
  const set = (i: number, x: number, y: number) => (lm[i] = { x, y, visibility: 0.99 });
  set(0, 0.5, noseY); set(11, 0.4, 0.35); set(12, 0.6, 0.35); set(15, 0.35, l); set(16, 0.65, r);
  return lm;
};
const DOWN = person(0.6, 0.6), UP = person(0.6, 0.08);
/** Corre os frames a 30 por segundo e diz quantas vezes disparou. */
const run = (h: HandRaise, frames: [Landmark[] | null, number][], t0 = 0) => {
  let n = 0, t = t0;
  for (const [lm, ms] of frames) for (const end = t + ms; t < end; t += 33) if (h.update(lm, t) === 1) n++;
  return n;
};

describe('mão no ar', () => {
  it('uma mão durante um segundo dispara uma vez, e só volta a disparar depois de a baixar', () => {
    expect(run(new HandRaise(), [[DOWN, 300], [UP, 4000]])).toBe(1);
    expect(run(new HandRaise(), [[DOWN, 300], [UP, 1500], [DOWN, 300], [UP, 1500]])).toBe(2);
  });
  it('não dispara com um aceno curto, com as duas mãos, deitado ou já com a mão no ar', () => {
    expect(run(new HandRaise(), [[DOWN, 300], [UP, 700], [DOWN, 300]])).toBe(0);
    expect(run(new HandRaise(), [[DOWN, 300], [person(0.08, 0.08), 3000]])).toBe(0);
    expect(run(new HandRaise(), [[DOWN, 300], [person(0.6, 0.08, 0.4), 3000]])).toBe(0);
    expect(run(new HandRaise(), [[UP, 3000]])).toBe(0);
  });
  it('aguenta um frame perdido a meio, mas não um desaparecimento', () => {
    expect(run(new HandRaise(), [[DOWN, 300], [UP, 600], [null, 60], [UP, 600]])).toBe(1);
    expect(run(new HandRaise(), [[DOWN, 300], [UP, 600], [null, 500], [UP, 600]])).toBe(0);
  });
});

describe('dia leve', () => {
  const after = (planned: number, done: number) => {
    const s = defaultState();
    s.slots['push-main'] = { idx: 2, target: 12 };
    const it = { slot: 'push-main', ex: 'pushup', sets: 2, target: planned, hold: false } as PlannedItem;
    progress(s.slots, [it], [1, 2].map((): SetLog => ({ ex: 'pushup', done, target: planned })));
    return s.slots['push-main']!.target;
  };
  it('cumprir o alvo reduzido não sobe; chegar ao normal sobe', () => {
    expect(after(10, 10)).toBe(12);
    expect(after(10, 12)).toBe(13);
    expect(after(12, 12)).toBe(13);
  });
});
