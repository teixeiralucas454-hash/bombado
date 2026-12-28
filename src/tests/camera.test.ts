// Todos os exercícios vistos como o Lucas os faz: câmara frontal, telemóvel na vertical e de frente.
// Um corpo em 3D (metros; x = lado, y = altura, z = para a câmara) é projetado por uma câmara a sério, com perspetiva e tremor.
import { describe, expect, it } from 'vitest';
import { EX, EXERCISES } from '../data/exercises';
import { GapCounter, HoldTimer, RepCounter, type Landmark } from '../pose/engine';

type V = [number, number, number];
type Body = Record<'n' | 's' | 'e' | 'w' | 'h' | 'k' | 'a', V>;
const ASPECT = 0.75; // 480 x 640
interface Cam { y: number; d: number; pitch: number }
const FLOOR: Cam = { y: 0.12, d: 1.5, pitch: 8 };
const WALL: Cam = { y: 0.12, d: 2, pitch: 18 };
const BAR: Cam = { y: 0.05, d: 2, pitch: 32 };
const SEAT: Cam = { y: 0.6, d: 1.5, pitch: 5 };
const IDS = { s: 11, e: 13, w: 15, h: 23, k: 25, a: 27 } as const;

function shoot(b: Body, c: Cam, hide: string, n: number): Landmark[] {
  const lm = Array.from({ length: 33 }, (): Landmark => ({ x: 0, y: 0, visibility: 0.05 }));
  const r = (c.pitch * Math.PI) / 180, f = 0.5 / Math.tan((37.5 * Math.PI) / 180); // 75° de altura
  const put = (i: number, p: V, vis: boolean) => {
    const z = c.d - p[2], y = p[1] - c.y;
    const depth = z * Math.cos(r) + y * Math.sin(r), up = y * Math.cos(r) - z * Math.sin(r);
    const jx = 0.004 * Math.sin(n * 2.1 + i), jy = 0.004 * Math.cos(n * 1.7 + i * 3);
    const x = 0.5 + ((f * p[0]) / depth) / ASPECT + jx, v = 0.5 - (f * up) / depth + jy;
    lm[i] = { x, y: v, visibility: vis && x > 0 && x < 1 && v > 0 && v < 1 ? 0.95 : 0.1 };
  };
  put(0, b.n, !hide.includes('n'));
  for (const [j, i] of Object.entries(IDS)) {
    const [x, y, z] = b[j as keyof Body];
    put(i, [-x, y, z], !hide.includes(j));
    put(i + 1, [x, y, z], !hide.includes(j));
  }
  return lm;
}
const mix = (a: Body, b: Body, p: number) =>
  Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.map((q, i) => q + (b[k as keyof Body][i]! - q) * p)])) as Body;

// ---------- posições ----------
const stand: Body = { n: [0, 1.68, 0.1], s: [0.19, 1.5, 0], e: [0.23, 1.21, 0], w: [0.24, 0.94, 0.03], h: [0.12, 0.98, 0], k: [0.13, 0.53, 0.02], a: [0.14, 0.08, 0] };
const squat: Body = { n: [0, 1.22, 0.35], s: [0.19, 1.05, 0.2], e: [0.2, 0.95, 0.45], w: [0.12, 1.05, 0.6], h: [0.13, 0.53, -0.3], k: [0.2, 0.5, 0.14], a: [0.14, 0.08, 0] };
const push = (o: Partial<Body> = {}): Body => ({ n: [0, 0.66, 0.2], s: [0.19, 0.6, 0], e: [0.22, 0.32, 0], w: [0.22, 0.05, 0.02], h: [0.12, 0.42, -0.5], k: [0.12, 0.26, -0.93], a: [0.12, 0.1, -1.35], ...o });
const pushLow = (o: Partial<Body> = {}): Body => push({ n: [0, 0.22, 0.2], s: [0.19, 0.18, 0], e: [0.4, 0.27, -0.1], h: [0.12, 0.2, -0.5], k: [0.12, 0.15, -0.93], ...o });
const hang: Body = { n: [0, 1.76, 0.1], s: [0.2, 1.58, 0], e: [0.24, 1.85, 0.02], w: [0.26, 2.12, 0], h: [0.12, 1.06, 0], k: [0.12, 0.61, 0], a: [0.12, 0.18, -0.05] };
const chin: Body = { n: [0, 2.2, 0.12], s: [0.2, 2.0, 0], e: [0.38, 1.88, 0.05], w: [0.26, 2.12, 0], h: [0.12, 1.48, 0.02], k: [0.12, 1.03, 0.02], a: [0.12, 0.6, -0.05] };
const lie: Body = { n: [0, 0.15, -1.5], s: [0.19, 0.08, -1.32], e: [0.28, 0.05, -1.05], w: [0.28, 0.04, -0.8], h: [0.12, 0.1, -0.8], k: [0.12, 0.12, -0.35], a: [0.12, 0.1, 0.1] };
const up = (b: Body, dy: number): Body => mix(b, Object.fromEntries(Object.entries(b).map(([k, [x, y, z]]) => [k, [x, y + dy, z]])) as Body, 1);

interface Case { cam: Cam; rest: Body; peak: Body; hide?: string; half?: number }
const REPS: Record<string, Case> = {
  'incline-pushup': { cam: SEAT, rest: push({ n: [0, 1.06, 0.2], s: [0.19, 1, 0], e: [0.22, 0.75, 0], w: [0.22, 0.47, 0.02], h: [0.12, 0.72, -0.5] }), peak: pushLow({ n: [0, 0.66, 0.2], s: [0.19, 0.6, 0], e: [0.4, 0.68, -0.1], w: [0.22, 0.47, 0.02], h: [0.12, 0.48, -0.5] }) },
  'knee-pushup': { cam: FLOOR, rest: push({ k: [0.12, 0.08, -0.85], a: [0.12, 0.35, -1.1] }), peak: pushLow({ k: [0.12, 0.08, -0.85], a: [0.12, 0.35, -1.1] }) },
  pushup: { cam: FLOOR, rest: push(), peak: pushLow() },
  'diamond-pushup': { cam: FLOOR, rest: push({ w: [0.05, 0.05, 0.02], e: [0.15, 0.32, 0] }), peak: pushLow({ w: [0.05, 0.05, 0.02] }) },
  // Arqueiro: mãos a quase o dobro dos ombros, e o corpo vai para um lado.
  'archer-pushup': { cam: { ...FLOOR, d: 2 }, rest: push({ n: [0, 0.55, 0.2], s: [0.19, 0.5, 0], e: [0.35, 0.28, 0], w: [0.5, 0.05, 0.02] }), peak: pushLow({ n: [0.05, 0.24, 0.2], e: [0.42, 0.2, -0.1], w: [0.5, 0.05, 0.02] }) },
  'decline-pushup': { cam: FLOOR, rest: push({ h: [0.12, 0.6, -0.5], k: [0.12, 0.55, -0.93], a: [0.12, 0.5, -1.35] }), peak: pushLow({ h: [0.12, 0.35, -0.5], k: [0.12, 0.44, -0.93], a: [0.12, 0.5, -1.35] }) },
  'pike-pushup': { cam: FLOOR, rest: push({ n: [0, 0.4, 0], s: [0.19, 0.55, -0.12], h: [0.12, 0.95, -0.5], k: [0.12, 0.5, -0.7], a: [0.12, 0.08, -0.85] }), peak: push({ n: [0, 0.08, 0.05], s: [0.19, 0.26, -0.05], e: [0.36, 0.28, -0.1], h: [0.12, 0.75, -0.45], k: [0.12, 0.45, -0.7], a: [0.12, 0.08, -0.85] }) },
  'bench-dip': { cam: WALL, hide: 'w', rest: { n: [0, 1.17, 0.1], s: [0.19, 1, 0], e: [0.24, 0.72, -0.1], w: [0.24, 0.47, -0.05], h: [0.12, 0.5, 0.12], k: [0.13, 0.5, 0.55], a: [0.13, 0.08, 0.7] }, peak: { n: [0, 0.92, 0.1], s: [0.19, 0.74, 0], e: [0.26, 0.74, -0.28], w: [0.24, 0.47, -0.05], h: [0.12, 0.24, 0.12], k: [0.13, 0.45, 0.5], a: [0.13, 0.08, 0.7] } },
  'pullup-negative': { cam: BAR, rest: hang, peak: chin },
  chinup: { cam: BAR, rest: { ...hang, w: [0.18, 2.12, 0], e: [0.19, 1.85, 0.03] }, peak: { ...chin, w: [0.18, 2.12, 0], e: [0.22, 1.86, 0.2] } },
  pullup: { cam: BAR, rest: { ...hang, w: [0.32, 2.12, 0], e: [0.27, 1.85, 0.02] }, peak: { ...chin, w: [0.32, 2.12, 0], e: [0.42, 1.88, 0.05] } },
  'hanging-knee-raise': { cam: { ...BAR, pitch: 26 }, rest: hang, peak: { ...hang, h: [0.12, 1.08, 0.03], k: [0.12, 1.1, 0.45], a: [0.12, 0.68, 0.4] } },
  'leg-raise': { cam: { y: 0.1, d: 1.6, pitch: 14 }, rest: lie, peak: { ...lie, k: [0.12, 0.55, -0.75], a: [0.12, 0.98, -0.7] } },
  squat: { cam: WALL, rest: stand, peak: squat },
  'goblet-squat': { cam: WALL, rest: { ...stand, w: [0.05, 1.3, 0.2] }, peak: { ...squat, w: [0.05, 0.9, 0.4] } },
  'bulgarian-squat': { cam: WALL, rest: { ...stand, s: [0.19, 1.45, 0], h: [0.12, 0.93, 0] }, peak: { ...stand, n: [0, 1.28, 0.15], s: [0.19, 1.1, 0.05], h: [0.12, 0.57, -0.05], k: [0.13, 0.5, 0.2] } },
  lunge: { cam: WALL, rest: stand, peak: { ...stand, n: [0, 1.3, -0.2], s: [0.19, 1.12, -0.3], h: [0.12, 0.6, -0.3], k: [0.13, 0.35, -0.2], a: [0.14, 0.12, -0.35] } },
  'glute-bridge': { cam: { y: 0.3, d: 1.6, pitch: -2 }, rest: { ...lie, h: [0.12, 0.1, -0.5], k: [0.13, 0.5, -0.1], a: [0.13, 0.08, 0] }, peak: { ...lie, h: [0.12, 0.36, -0.55], k: [0.13, 0.52, -0.1], a: [0.13, 0.08, 0] } },
  'db-row': { cam: WALL, rest: { n: [0, 1.32, 0.55], s: [0.19, 1.25, 0.35], e: [0.21, 0.96, 0.35], w: [0.21, 0.68, 0.36], h: [0.12, 0.92, -0.12], k: [0.13, 0.52, 0.05], a: [0.14, 0.08, 0] }, peak: { n: [0, 1.32, 0.55], s: [0.19, 1.25, 0.35], e: [0.25, 1.18, 0.06], w: [0.21, 0.98, 0.2], h: [0.12, 0.92, -0.12], k: [0.13, 0.52, 0.05], a: [0.14, 0.08, 0] } },
  'db-curl': { cam: WALL, rest: stand, peak: { ...stand, e: [0.23, 1.22, 0.04], w: [0.22, 1.42, 0.2] } },
  'db-press': { cam: { ...WALL, d: 2.3 }, rest: { ...stand, e: [0.4, 1.35, 0.05], w: [0.38, 1.62, 0.08] }, peak: { ...stand, e: [0.27, 1.78, 0], w: [0.22, 2.05, 0] } },
  rdl: { cam: WALL, rest: stand, peak: { ...stand, n: [0, 1.1, 0.62], s: [0.19, 1.05, 0.42], e: [0.2, 0.76, 0.42], w: [0.2, 0.48, 0.42], h: [0.12, 0.92, -0.2], k: [0.13, 0.52, 0.02] } },
};
const HOLDS: Record<string, { cam: Cam; body: Body }> = {
  plank: { cam: FLOOR, body: push({ n: [0, 0.42, 0.2], s: [0.19, 0.36, 0], e: [0.2, 0.05, 0], w: [0.1, 0.04, 0.25], h: [0.12, 0.3, -0.5], k: [0.12, 0.2, -0.93] }) },
  'dead-hang': { cam: BAR, body: hang },
  'wall-sit': { cam: WALL, body: { ...stand, n: [0, 1.25, 0.1], s: [0.19, 1.05, 0], e: [0.22, 0.76, 0.05], w: [0.18, 0.56, 0.3], h: [0.12, 0.53, 0], k: [0.13, 0.53, 0.45], a: [0.13, 0.08, 0.45] } },
  'deep-squat': { cam: WALL, body: squat },
  'hip-flexor': { cam: WALL, body: up(stand, -0.4) },
  'doorway-stretch': { cam: WALL, body: { ...stand, e: [0.45, 1.5, 0], w: [0.45, 1.75, 0.05] } },
};

const FPS = 15; // telemóvel a meio gás
function tracker(id: string) {
  const d = EX[id]!.detect;
  return d.kind === 'gap' ? new GapCounter(d, ASPECT) : d.kind === 'hold' ? new HoldTimer(d, ASPECT) : new RepCounter(d, ASPECT);
}
/** 3 s parado e depois n reps de 2 s, até à fração `to` da amplitude. */
function play(id: string, n: number, to = 1, o: { hide?: string; startAtPeak?: boolean; wait?: number } = {}) {
  const c = REPS[id]!, t = tracker(id) as GapCounter | RepCounter;
  const ev: string[] = [];
  const wait = o.wait ?? 3, total = (o.startAtPeak ? 0 : wait) + n * 2.6;
  for (let i = 0; i < total * FPS; i++) {
    const s = i / FPS - (o.startAtPeak ? -1 : wait), k = s / 2.6;
    const p = s < 0 || k >= n + (o.startAtPeak ? 0.5 : 0) ? 0 : Math.min(1, (s % 2.6) / 2) ;
    const lm = shoot(mix(c.rest, c.peak, (to * (1 - Math.cos(2 * Math.PI * p))) / 2), c.cam, (c.hide ?? '') + (o.hide ?? ''), i);
    const f = t.update(lm, (i * 1000) / FPS);
    if (f.event) ev.push(f.event.type === 'rep' ? 'rep' : f.event.msg);
  }
  return ev;
}

describe('todos os exercícios, de frente e com o telemóvel na vertical', () => {
  it('nenhum fica por testar e nenhum pede o telemóvel de lado', () => {
    expect(EXERCISES.filter((e) => !REPS[e.id] && !HOLDS[e.id]).map((e) => e.id)).toEqual([]);
    for (const e of EXERCISES) {
      expect(e.camera, e.id).toMatch(/na vertical/);
      expect(e.camera, e.id).not.toMatch(/de lado/);
    }
  });
  for (const id of Object.keys(REPS)) {
    it(`${id}: conta 3 em 3`, () => expect(play(id, 3)).toEqual(['rep', 'rep', 'rep']));
    it(`${id}: um terço do movimento não conta`, () => expect(play(id, 2, 0.33)).not.toContain('rep'));
    it(`${id}: parado não conta`, () => expect(play(id, 2, 0)).toEqual([]));
  }
  for (const id of ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup'])
    it(`${id}: conta com as mãos tapadas`, () => expect(play(id, 3, 1, { hide: 'we' })).toEqual(['rep', 'rep', 'rep']));
  // Começar sem esperar pela calibração: era preciso ficar parado, e as primeiras reps perdiam-se.
  for (const id of ['incline-pushup', 'knee-pushup', 'pushup', 'diamond-pushup', 'archer-pushup', 'decline-pushup', 'squat', 'goblet-squat']) {
    it(`${id}: começar logo conta desde a primeira`, () => expect(play(id, 5, 1, { wait: 0.2 })).toEqual(Array(5).fill('rep')));
    it(`${id}: começar logo com um terço do movimento não conta`, () => expect(play(id, 4, 0.33, { wait: 0.2 })).not.toContain('rep'));
  }
  it('pôr-se em posição não conta como rep', () => {
    const kneel = push({ n: [0, 0.95, -0.1], s: [0.19, 0.85, -0.3], e: [0.22, 0.6, -0.2], w: [0.22, 0.45, -0.1], h: [0.12, 0.5, -0.6], k: [0.12, 0.08, -0.6], a: [0.12, 0.1, -1] });
    for (const [id, path, cam] of [['pushup', [stand, kneel, push()], FLOOR], ['pushup', [stand, kneel, pushLow(), push()], FLOOR], ['squat', [kneel, stand], WALL]] as const) {
      const t = tracker(id) as GapCounter;
      let n = 0;
      for (let i = 0; i < 6 * FPS; i++) {
        const p = Math.min(path.length - 1.001, i / FPS / 1.2), k = Math.floor(p);
        if (t.update(shoot(mix(path[k]!, path[k + 1]!, p - k), cam, '', i), (i * 1000) / FPS).event?.type === 'rep') n++;
      }
      expect(n, id).toBe(0);
    }
  });
  it('negativas: a primeira conta mesmo a começar em cima da cadeira', () => expect(play('pullup-negative', 2, 1, { startAtPeak: true })).toEqual(['rep', 'rep']));
  it('negativas: ficar 3 s com a cabeça acima da barra não estraga a rep', () => {
    const t = tracker('pullup-negative') as RepCounter;
    let n = 0;
    for (let i = 0; i < 12 * FPS; i++) {
      const s = i / FPS;
      const p = s < 1 ? 0 : s < 2 ? s - 1 : s < 5 ? 1 : Math.max(0, 1 - (s - 5) / 4);
      if (t.update(shoot(mix(hang, chin, p), BAR, '', i), s * 1000).event?.type === 'rep') n++;
    }
    expect(n).toBe(1);
  });
  for (const id of Object.keys(HOLDS))
    it(`${id}: o tempo conta`, () => {
      const t = tracker(id) as HoldTimer, h = HOLDS[id]!;
      for (let i = 0; i <= 3 * FPS; i++) t.update(shoot(h.body, h.cam, '', i), (i * 1000) / FPS);
      expect(t.seconds).toBeCloseTo(3, 0);
    });
  it('em pé não conta como prancha nem como cadeira na parede', () => {
    for (const id of ['plank', 'wall-sit']) {
      const t = tracker(id) as HoldTimer;
      for (let i = 0; i <= 3 * FPS; i++) t.update(shoot(stand, WALL, '', i), (i * 1000) / FPS);
      expect(t.seconds, id).toBe(0);
    }
  });
});
