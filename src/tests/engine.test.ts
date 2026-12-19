import { describe, expect, it } from 'vitest';
import { EX } from '../data/exercises';
import { angle, HoldTimer, RepCounter, type Landmark } from '../pose/engine';
import type { HoldSpec, RepSpec } from '../types';

type P = [number, number];
/** Pose sintética: lado esquerdo visível, direito quase invisível. */
function pose(j: { s: P; e: P; w: P; h: P; k: P; a: P; nose?: P }): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.05 }));
  const set = (i: number, p: P) => (lm[i] = { x: p[0], y: p[1], visibility: 0.99 });
  set(11, j.s); set(13, j.e); set(15, j.w); set(23, j.h); set(25, j.k); set(27, j.a);
  set(0, j.nose ?? [j.s[0] + 0.05, j.s[1] - 0.05]);
  return lm;
}
const rot = (o: P, len: number, deg: number): P => {
  const r = (deg * Math.PI) / 180;
  return [o[0] + len * Math.sin(r), o[1] - len * Math.cos(r)];
};

/** Flexão de lado: corpo horizontal, ângulo do cotovelo = theta. */
function pushup(theta: number, standing = false): Landmark[] {
  if (standing) {
    const s: P = [0.5, 0.3], e: P = [0.5, 0.42];
    return pose({ s, e, w: rot(e, 0.12, theta), h: [0.5, 0.6], k: [0.5, 0.75], a: [0.5, 0.9] });
  }
  const s: P = [0.6, 0.5], e: P = [0.6, 0.6];
  return pose({ s, e, w: rot(e, 0.12, theta), h: [0.4, 0.52], k: [0.3, 0.53], a: [0.2, 0.54] });
}

/** Elevação: mãos fixas na barra, ângulo do cotovelo = theta. */
function pullup(theta: number, chin = true): Landmark[] {
  const w: P = [0.5, 0.1], e: P = [0.5, 0.22];
  const s = rot(e, 0.12, theta);
  return pose({ s, e, w, h: [s[0], s[1] + 0.25], k: [s[0], s[1] + 0.4], a: [s[0], s[1] + 0.55], nose: chin ? [s[0], s[1] - 0.05] : [s[0], s[1] + 0.05] });
}

/** Corre uma sequência de ângulos a 30 fps e devolve os eventos. */
function run(c: RepCounter, gen: (a: number) => Landmark[], angles: number[], dt = 33) {
  const events: string[] = [];
  angles.forEach((a, i) => {
    const f = c.update(gen(a), i * dt);
    if (f.event) events.push(f.event.type === 'rep' ? 'rep' : `reject:${f.event.msg}`);
  });
  return events;
}
const sweep = (from: number, to: number, n = 15) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
const rep = (top: number, bottom: number, n = 15) => [...sweep(top, top, 5), ...sweep(top, bottom, n), ...sweep(bottom, top, n), ...sweep(top, top, 5)];

describe('geometria', () => {
  it('ângulo reto', () => {
    expect(angle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90);
  });
});

describe('flexões', () => {
  const spec = EX['pushup']!.detect as RepSpec;
  it('conta repetições completas', () => {
    const c = new RepCounter(spec);
    expect(run(c, pushup, [...rep(175, 75), ...rep(175, 75), ...rep(175, 75)])).toEqual(['rep', 'rep', 'rep']);
    expect(c.count).toBe(3);
  });
  it('rejeita meia repetição', () => {
    const c = new RepCounter(spec);
    expect(run(c, pushup, rep(175, 115))).toEqual(['reject:Amplitude incompleta']);
    expect(c.count).toBe(0);
  });
  it('ignora pequenas oscilações perto do topo', () => {
    const c = new RepCounter(spec);
    expect(run(c, pushup, rep(175, 140))).toEqual([]);
  });
  it('não conta "flexões" feitas de pé', () => {
    const c = new RepCounter(spec);
    const ev = run(c, (a) => pushup(a, true), rep(175, 75));
    expect(c.count).toBe(0);
    expect(ev[0]).toMatch(/^reject:/);
  });
  it('rejeita repetições demasiado rápidas', () => {
    const c = new RepCounter(spec);
    expect(run(c, pushup, rep(175, 75, 3), 33)).toEqual(['reject:Demasiado rápido']);
  });
  it('não conta sem pessoa visível', () => {
    const c = new RepCounter(spec);
    const f = c.update(null, 0);
    expect(f.visible).toBe(false);
    expect(c.count).toBe(0);
  });
});

describe('elevações', () => {
  const spec = EX['pullup']!.detect as RepSpec;
  it('conta com o queixo acima da barra', () => {
    const c = new RepCounter(spec);
    expect(run(c, (a) => pullup(a), rep(175, 55))).toEqual(['rep']);
  });
  it('rejeita se o queixo não passa a barra', () => {
    const c = new RepCounter(spec);
    expect(run(c, (a) => pullup(a, false), rep(175, 55))).toEqual(['reject:Queixo acima da barra!']);
  });
});

describe('prancha', () => {
  const spec = EX['plank']!.detect as HoldSpec;
  // Antebraços: cotovelo a 90°, corpo horizontal e direito.
  const plank = (sag = 0) =>
    pose({ s: [0.6, 0.5], e: [0.6, 0.6], w: [0.72, 0.6], h: [0.4, 0.52 + sag], k: [0.3, 0.53], a: [0.2, 0.54] });
  it('só conta tempo em posição correta', () => {
    const t = new HoldTimer(spec);
    for (let i = 0; i <= 60; i++) t.update(plank(), i * 50); // 3 s válidos
    for (let i = 61; i <= 100; i++) t.update(plank(0.12), i * 50); // anca caída
    expect(t.seconds).toBeGreaterThan(2.9);
    expect(t.seconds).toBeLessThan(3.1);
  });
});
