import { describe, expect, it } from 'vitest';
import { EX } from '../data/exercises';
import { angle, GapCounter, gapScore, HoldTimer, RepCounter, type Landmark } from '../pose/engine';
import type { GapSpec, HoldSpec, RepSpec } from '../types';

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
  // Contador por ângulo (vista de lado), ainda usado nas elevações e abdominais.
  const spec: RepSpec = {
    kind: 'reps', joints: ['shoulder', 'elbow', 'wrist'], side: 'best', rest: { gt: 150 }, peak: { lt: 95 },
    formGuards: [{ kind: 'torso', orient: 'horizontal', msg: 'Põe-te em posição de prancha' }, { kind: 'angle', joints: ['shoulder', 'hip', 'ankle'], range: { gt: 145 }, msg: 'Mantém o corpo direito' }],
  };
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

/**
 * Flexão vista de frente (telemóvel na vertical à tua frente). Coordenadas já em unidades iguais (aspect = 1).
 * drop = 0 em cima, 1 no fundo: os ombros descem até às mãos. handDx mexe as mãos.
 */
function frontPush(drop: number, handDx = 0, tilt = 0): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.05 }));
  const set = (i: number, x: number, y: number) => (lm[i] = { x, y, visibility: 0.99 });
  const sy = 0.4 + 0.25 * drop; // ombros: de 0,40 (cima) a 0,65 (fundo)
  set(11, 0.4, sy - tilt); set(12, 0.6, sy + tilt); // largura de ombros 0,2
  set(15, 0.38 + handDx, 0.7); set(16, 0.62 + handDx, 0.7); // mãos no chão
  set(13, 0.33, (sy + 0.7) / 2); set(14, 0.67, (sy + 0.7) / 2);
  set(0, 0.5, sy - 0.08);
  return lm;
}
function runGap(c: GapCounter, gen: (v: number) => Landmark[], vals: number[], dt = 33, t0 = 0) {
  const events: string[] = [];
  vals.forEach((v, i) => {
    const f = c.update(gen(v), t0 + i * dt);
    if (f.event) events.push(f.event.type === 'rep' ? `rep:${Math.round(f.event.quality * 100)}` : `reject:${f.event.msg}`);
  });
  return events;
}
const hold = (v: number, n: number) => Array.from({ length: n }, () => v);
const down = (to: number, n = 25) => [...sweep(0, to, n), ...sweep(to, 0, n)];

describe('flexões de frente (telemóvel na vertical)', () => {
  const spec = EX['pushup']!.detect as GapSpec;
  const calibrated = () => {
    const c = new GapCounter(spec, 1);
    runGap(c, (v) => frontPush(v), hold(0, 60)); // 2 s parado em cima = calibrado
    return c;
  };
  it('calibra parado em cima antes de contar', () => {
    const c = new GapCounter(spec, 1);
    const f = c.update(frontPush(0), 0);
    expect(f.calib).toBe(0);
    runGap(c, (v) => frontPush(v), hold(0, 60));
    expect(c.update(frontPush(0), 3000).calib).toBeNull();
  });
  it('conta flexões completas e dá nota de forma', () => {
    const c = calibrated();
    const ev = runGap(c, (v) => frontPush(v), [...down(0.9), ...hold(0, 5), ...down(0.9), ...hold(0, 5)], 33, 3000);
    expect(ev).toHaveLength(2);
    expect(ev.every((e) => e.startsWith('rep:'))).toBe(true);
    expect(Number(ev[0]!.split(':')[1])).toBeGreaterThanOrEqual(60);
  });
  it('rejeita meia flexão', () => {
    const c = calibrated();
    expect(runGap(c, (v) => frontPush(v), [...down(0.35), ...hold(0, 5)], 33, 3000)).toEqual(['reject:Desce mais']);
  });
  it('ignora mexidas pequenas', () => {
    const c = calibrated();
    expect(runGap(c, (v) => frontPush(v), [...down(0.15), ...hold(0, 5)], 33, 3000)).toEqual([]);
  });
  it('mãos mal detetadas (tremem, só se vê uma, ou nenhuma) não estragam a rep', () => {
    let n = 0;
    const noisy = (v: number) => {
      const lm = frontPush(v, ((n * 7) % 5) * 0.05 - 0.1);
      n++;
      if (n % 3 === 0) lm[15]!.visibility = 0.1;
      if (n % 4 === 0) lm[16]!.visibility = 0.1;
      return lm;
    };
    const ev = runGap(calibrated(), noisy, [...down(0.9), ...hold(0, 8), ...down(0.9), ...hold(0, 8)], 33, 3000);
    expect(ev.map((x) => x.split(':')[0])).toEqual(['rep', 'rep']);
  });
  it('levantar as mãos sem baixar o corpo não conta', () => {
    const cheat = (v: number) => {
      const lm = frontPush(0);
      for (const i of [15, 16]) lm[i]!.y = 0.7 - 0.28 * v;
      return lm;
    };
    expect(runGap(calibrated(), cheat, [...down(1), ...hold(0, 5)], 33, 3000)).toEqual([]);
  });
  /** Só cabeça, ombros e pernas: mãos fora do ecrã. */
  const noHands = (v: number) => {
    const lm = frontPush(v);
    for (const i of [13, 14, 15, 16]) lm[i]!.visibility = 0.05;
    lm[23] = { x: 0.45, y: 0.45 + 0.08 * v, visibility: 0.9 };
    lm[24] = { x: 0.55, y: 0.45 + 0.08 * v, visibility: 0.9 };
    lm[25] = { x: 0.45, y: 0.55 + 0.03 * v, visibility: 0.9 };
    lm[26] = { x: 0.55, y: 0.55 + 0.03 * v, visibility: 0.9 };
    return lm;
  };
  it('conta com as mãos fora do ecrã, pelo tronco e pelas pernas', () => {
    const c = new GapCounter(spec, 1);
    runGap(c, noHands, hold(0, 60));
    const ev = runGap(c, noHands, [...down(0.9), ...hold(0, 5), ...down(0.9), ...hold(0, 5)], 33, 3000);
    expect(ev.map((x) => x.split(':')[0])).toEqual(['rep', 'rep']);
  });
  it('telemóvel a mexer (desce tudo junto) não conta', () => {
    const c = new GapCounter(spec, 1);
    runGap(c, noHands, hold(0, 60));
    const bump = (v: number) => noHands(0).map((p) => ({ ...p, y: p.y + 0.25 * v }));
    expect(runGap(c, bump, [...down(0.9), ...hold(0, 5)], 33, 3000)).toEqual([]);
  });
  it('perder os ombros no fundo: segue pela cabeça', () => {
    const c = calibrated();
    const f = (v: number) => {
      const lm = frontPush(v);
      if (v > 0.6) for (const i of [11, 12, 15, 16]) lm[i]!.visibility = 0.1;
      return lm;
    };
    expect(runGap(c, f, [...down(0.9), ...hold(0, 5)], 33, 3000).map((x) => x.split(':')[0])).toEqual(['rep']);
  });
  it('sem mãos e em pé não calibra', () => {
    const c = new GapCounter(spec, 1);
    const standing = () => {
      const lm = noHands(0);
      for (const i of [23, 24]) lm[i]!.y = 0.75;
      return lm;
    };
    for (let i = 0; i < 120; i++) c.update(standing(), i * 33);
    expect(c.update(standing(), 4000).calib).toBe(0);
  });
  it('rejeita reps despachadas', () => {
    const c = calibrated();
    expect(runGap(c, (v) => frontPush(v), [...down(0.9, 6), ...hold(0, 5)], 33, 3000)).toEqual(['reject:Demasiado rápido']);
  });
  it('em pé (sem mãos abaixo dos ombros) não calibra', () => {
    const c = new GapCounter(spec, 1);
    const standing = () => {
      const lm = frontPush(0);
      lm[15] = { x: 0.38, y: 0.3, visibility: 0.99 };
      lm[16] = { x: 0.62, y: 0.3, visibility: 0.99 };
      return lm;
    };
    for (let i = 0; i < 120; i++) c.update(standing(), i * 33);
    expect(c.update(standing(), 4000).calib).toBe(0);
  });
  it('nota: mais fundo, mais lento e simétrico dá mais', () => {
    expect(gapScore(0.3, 0.5, 1600, 0, 0).quality).toBeGreaterThan(gapScore(0.48, 0.5, 700, 0.2, 0.3).quality);
  });
});
