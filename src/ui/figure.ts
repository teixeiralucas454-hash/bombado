// Boneco de demonstração em SVG animado (SMIL): sem JavaScript por frame.
// Membros com volume e comprimento fixo: o cotovelo e o joelho dobram de verdade em vez de encolher. O ritmo é o que
// se pede ao Lucas (desce devagar, pára no fundo, sobe com força) e os músculos que trabalham acendem a laranja.
import type { Exercise, Figure, Point, Pose } from '../types';

type Bone = 'upperArm' | 'forearm' | 'thigh' | 'shin';
type Hot = Bone | 'torso' | 'shoulder' | 'hip';
type V = [number, number];

/** Raio em cima e em baixo de cada osso. */
const R: Record<Bone, V> = { upperArm: [3.7, 2.8], forearm: [2.9, 2], thigh: [5.2, 3.6], shin: [3.6, 2.2] };
const BONES: [Bone, string, string][] = [['upperArm', 'S', 'E'], ['forearm', 'E', 'W'], ['thigh', 'H', 'K'], ['shin', 'K', 'A']];

const pt = (p: Pose, n: string): Point => p[n] ?? p[n.replace(/2$/, '')] ?? [0, 0];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixP = (a: Point, b: Point, t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const n1 = (v: number) => String(Math.round(v * 10) / 10);
const at = (p: Point) => `${n1(p[0])} ${n1(p[1])}`;
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Que partes acendem, a partir do texto "Peito, tríceps, ombros". */
function hotParts(muscles: string): Set<Hot> {
  const m = muscles.toLowerCase();
  const on: [RegExp, Hot[]][] = [
    [/peito|costas|abdominais|core|lombar/, ['torso']],
    [/ombros/, ['shoulder']],
    [/tríceps|bíceps/, ['upperArm']],
    [/antebraços/, ['forearm']],
    [/quadríceps|isquiotibiais|flexores/, ['thigh']],
    [/glúteos/, ['hip']],
  ];
  return new Set(on.flatMap(([re, parts]) => (re.test(m) ? parts : [])));
}

/** Dois círculos ligados: um membro mais grosso numa ponta. A estrutura do caminho é sempre igual, para se poder animar. */
function capsule(p: Point, q: Point, r1: number, r2: number) {
  const d = Math.max(0.01, dist(p, q));
  const base = Math.atan2(q[1] - p[1], q[0] - p[0]);
  const off = Math.acos(Math.max(-1, Math.min(1, (r1 - r2) / d)));
  const on = (c: Point, r: number, a: number): V => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
  return `M${at(on(p, r1, base + off))}L${at(on(q, r2, base + off))}A${r2} ${r2} 0 0 0 ${at(on(q, r2, base - off))}L${at(on(p, r1, base - off))}A${r1} ${r1} 0 0 0 ${at(on(p, r1, base + off))}Z`;
}

/** Posição do cotovelo ou joelho com os ossos a manter o comprimento. */
function joint(rootA: Point, midA: Point, endA: Point, rootB: Point, midB: Point, endB: Point, t: number): V {
  const root = mixP(rootA, rootB, t), end = mixP(endA, endB, t);
  const ca = cross(rootA, midA, endA), cb = cross(rootB, midB, endB);
  const straight = mixP(midA, midB, t);
  const side = Math.abs(ca) > Math.abs(cb) ? ca : cb;
  // Dobra para lados opostos nas duas poses, ou quase não dobra: a linha reta chega.
  if (Math.abs(side) < 8 || (ca * cb < 0 && Math.min(Math.abs(ca), Math.abs(cb)) > 25)) return straight;
  const l1 = mix(dist(rootA, midA), dist(rootB, midB), t), l2 = mix(dist(midA, endA), dist(midB, endB), t);
  const d = Math.max(0.01, dist(root, end));
  const x = Math.max(-l1, Math.min(l1, (d * d + l1 * l1 - l2 * l2) / (2 * d)));
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x)) * (side > 0 ? -1 : 1);
  const u: V = [(end[0] - root[0]) / d, (end[1] - root[1]) / d];
  return [root[0] + u[0] * x - u[1] * h, root[1] + u[1] * x + u[0] * h];
}

/** Ciclo: [fração do tempo, posição 0..1]. Lento a ir, pausa no fundo, mais rápido a voltar. */
function timeline(steps: number): V[] {
  const ease = (x: number) => x * x * (3 - 2 * x);
  const go = Array.from({ length: steps + 1 }, (_, i): V => [0.06 + 0.46 * (i / steps), ease(i / steps)]);
  const back = Array.from({ length: steps + 1 }, (_, i): V => [0.62 + 0.3 * (i / steps), 1 - ease(i / steps)]);
  return [[0, 0], ...go, ...back, [1, 0]];
}

export function figureSvg(f: Figure, cls = '', muscles = ''): string {
  const [A, B] = f.poses;
  const front = f.view === 'front';
  const line = timeline(cls.includes('tiny') ? 4 : 8);
  const dur = (f.dur ?? 2.4) * 1.25;
  const times = line.map(([t]) => String(Math.round(t * 1000) / 1000)).join(';');
  const hot = hotParts(muscles);

  /** Desenha uma forma e anima-a se mudar ao longo do ciclo. */
  const shape = (c: string, make: (t: number) => string) => {
    const frames = line.map(([, p]) => make(p));
    const moves = frames.some((x) => x !== frames[0]);
    return `<path class="${c}" d="${frames[0]}">${moves ? `<animate attributeName="d" dur="${dur}s" repeatCount="indefinite" keyTimes="${times}" values="${frames.join(';')}"/>` : ''}</path>`;
  };
  const disc = (c: string, r: number, p: (t: number) => Point) => shape(c, (t) => capsule(p(t), [p(t)[0], p(t)[1] + 0.1], r, r));

  /** Pontos de um lado do corpo: sufixo '' (perto), '2' (longe), 'l' e 'r' (de frente). */
  const limbs = (sx: string) => {
    const nm = (j: string) => (front ? j + sx : `${j === 'H' ? 'Hp' : j}${sx}`);
    const get = (p: Pose, j: string) => pt(p, nm(j));
    const P = (j: string) => (t: number): V => {
      if (j === 'E') return joint(get(A, 'S'), get(A, 'E'), get(A, 'W'), get(B, 'S'), get(B, 'E'), get(B, 'W'), t);
      if (j === 'K') return joint(get(A, 'H'), get(A, 'K'), get(A, 'A'), get(B, 'H'), get(B, 'K'), get(B, 'A'), t);
      return mixP(get(A, j), get(B, j), t);
    };
    return P;
  };
  const foot = (P: ReturnType<typeof limbs>, sx: string) => (t: number) => {
    const a = P('A')(t), k = P('K')(t);
    const d = Math.max(0.01, dist(k, a));
    const down: V = [(a[0] - k[0]) / d, (a[1] - k[1]) / d];
    // De lado o pé aponta para a frente da canela; assente no chão fica plano. De frente só se vê a ponta.
    let dir: V = [down[1], -down[0]];
    if (front) dir = [sx === 'l' ? -0.35 : 0.35, 0.8];
    else if (a[1] > 86 && down[1] > 0.3) dir = [1, 0];
    const len = front ? 3 : 6.5;
    const tip: V = [a[0] + dir[0] * len, a[1] + dir[1] * len];
    const floor = 90.2;
    return capsule([a[0], Math.min(a[1], floor)], [tip[0], Math.min(tip[1], floor)], 2.3, 1.7);
  };

  const limb = (P: ReturnType<typeof limbs>, sx: string, arm: boolean) => {
    const far = sx === '2' ? ' far' : '';
    const bones = BONES.filter(([b]) => arm === (b === 'upperArm' || b === 'forearm'));
    let out = '';
    for (const [b, i, j] of bones) {
      const [r1, r2] = R[b];
      out += shape(`skin${far}`, (t) => capsule(P(i)(t), P(j)(t), r1, r2));
      if (b === 'thigh') out += shape(`cloth${far}`, (t) => capsule(P(i)(t), mixP(P(i)(t), P(j)(t), 0.5), r1 + 0.5, r1 - 0.2));
      // O músculo é uma faixa dentro do membro, não o membro todo.
      if (hot.has(b) && !far) {
        const [from, to] = b === 'thigh' ? [0.5, 0.86] : [0.16, 0.8];
        out += shape('hot', (t) => capsule(mixP(P(i)(t), P(j)(t), from), mixP(P(i)(t), P(j)(t), to), r1 * 0.62, r2 * 0.66));
      }
    }
    return out + (arm ? disc(`skin${far}`, 2.4, P('W')) : shape(`shoe${far}`, foot(P, sx)));
  };

  const head = (t: number) => mixP(pt(A, f.head), pt(B, f.head), t);
  const S = (t: number): V => mixP(pt(A, front ? 'N' : 'S'), pt(B, front ? 'N' : 'S'), t);
  const Hp = (t: number): V => mixP(pt(A, 'Hp'), pt(B, 'Hp'), t);
  const neck = shape('skin', (t) => capsule(S(t), head(t), 2.8, 2.5));
  // Cabeça com cabelo do lado de trás, para se perceber para onde olha.
  const up = (t: number): V => {
    const s = S(t), h = head(t), d = Math.max(0.01, dist(s, h));
    return [(h[0] - s[0]) / d, (h[1] - s[1]) / d];
  };
  const face = disc('skin', 5.4, head);
  const hair = shape('hair', (t) => {
    const h = head(t), u = up(t);
    const back: V = front ? [0, 0] : [u[1], -u[0]]; // costas do boneco: ele olha sempre para a direita
    const c: V = [h[0] + u[0] * 2.3 + back[0] * 1.5, h[1] + u[1] * 2.3 + back[1] * 1.5];
    const side: V = [-u[1], u[0]];
    const w = 2.3;
    return capsule([c[0] - side[0] * w, c[1] - side[1] * w], [c[0] + side[0] * w, c[1] + side[1] * w], 3, 3);
  });

  let torso: string;
  if (front) {
    const q = (n: string) => (t: number) => mixP(pt(A, n), pt(B, n), t);
    const [sl, sr, hl, hr] = ['Sl', 'Sr', 'Hl', 'Hr'].map(q) as [(t: number) => V, (t: number) => V, (t: number) => V, (t: number) => V];
    const trunk = (grow: number, end: number) => (t: number) => {
      const a = sl(t), b = sr(t), c = mixP(b, hr(t), end), d = mixP(a, hl(t), end);
      return `M${at([a[0] - grow, a[1]])}Q${at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 3.5])} ${at([b[0] + grow, b[1]])}Q${at([mix(b[0], c[0], 0.6) + 1, mix(b[1], c[1], 0.55)])} ${at([c[0] + grow, c[1]])}L${at([d[0] - grow, d[1]])}Q${at([mix(a[0], d[0], 0.6) - 1, mix(a[1], d[1], 0.55)])} ${at([a[0] - grow, a[1]])}Z`;
    };
    torso = shape('skin', trunk(2.2, 1))
      + (hot.has('torso') ? shape('hot', trunk(-1.6, 0.62)) : '')
      + shape('cloth', (t) => capsule([hl(t)[0], hl(t)[1] - 1.5], [hr(t)[0], hr(t)[1] - 1.5], 4, 4))
      + (hot.has('shoulder') ? disc('hot', 2.7, sl) + disc('hot', 2.7, sr) : '');
  } else {
    const mid = (t: number) => mixP(S(t), Hp(t), 0.58);
    torso = shape('skin', (t) => capsule(mid(t), Hp(t), 4.7, 5))
      + shape('skin', (t) => capsule(mixP(S(t), Hp(t), 0.14), mid(t), 6.3, 4.7))
      + (hot.has('torso') ? shape('hot', (t) => capsule(mixP(S(t), Hp(t), 0.2), mixP(S(t), Hp(t), 0.62), 4, 2.8)) : '')
      + shape('cloth', (t) => capsule(mixP(S(t), Hp(t), 0.88), Hp(t), 5, 5.4))
      + (hot.has('hip') ? disc('hot', 3.2, (t) => { const h = Hp(t), s = S(t), d = Math.max(0.01, dist(h, s)); return [h[0] - (h[1] - s[1]) / d * 2, h[1] + (h[0] - s[0]) / d * 2]; }) : '');
  }

  const near = limbs(front ? 'l' : ''), other = limbs(front ? 'r' : '2');
  const weights = (f.weights ?? []).map((n) => {
    const w = (t: number) => mixP(pt(A, n), pt(B, n), t);
    return shape('weight', (t) => { const p = w(t); return capsule([p[0] - 4, p[1]], [p[0] + 4, p[1]], 2.6, 2.6); });
  }).join('');
  const shadow = front ? '' : shape('shadow', (t) => {
    const xs = [near('A')(t)[0], Hp(t)[0], S(t)[0], near('W')(t)[0]];
    const lo = Math.max(6, Math.min(...xs)), hi = Math.min(114, Math.max(...xs));
    return capsule([lo, 93.4], [Math.max(hi, lo + 1), 93.4], 1.1, 1.1);
  });
  // De lado: braço e perna de trás, tronco, perna e braço da frente. De frente: pernas, tronco, braços.
  const body = front
    ? limb(near, 'l', false) + limb(other, 'r', false) + neck + torso + limb(near, 'l', true) + limb(other, 'r', true) + face + hair
    : limb(other, '2', true) + limb(other, '2', false) + neck + face + hair + limb(near, '', false) + torso + limb(near, '', true);
  const shoulderHot = !front && hot.has('shoulder') ? disc('hot', 2.8, S) : '';

  return `<svg class="figure ${cls}" viewBox="0 0 120 100" role="img" aria-hidden="true">${f.props ?? ''}${shadow}<g class="body">${body}${shoulderHot}${weights}</g></svg>`;
}

/** Boneco de um exercício, com os músculos trabalhados realçados. */
export const exFigure = (e: Exercise, cls = '') => figureSvg(e.figure, cls, e.muscles);
