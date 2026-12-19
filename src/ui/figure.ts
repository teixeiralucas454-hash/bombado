// Boneco de demonstração em SVG animado (SMIL): sem JavaScript por frame.
// Cada osso tem espessura própria (tronco, coxa, braço…), contorno e brilho para dar volume,
// e os músculos que o exercício trabalha aparecem a laranja.
import type { Exercise, Figure, Point, Pose } from '../types';

const pt = (p: Pose, name: string): Point => p[name] ?? p[name.replace(/2$/, '')] ?? [0, 0];
const SPLINE = 'calcMode="spline" keyTimes="0;0.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"';
const anim = (attr: string, a: number | string, b: number | string, dur: number) =>
  a === b ? '' : `<animate attributeName="${attr}" values="${a};${b};${a}" dur="${dur}s" ${SPLINE}/>`;

type Part = 'torso' | 'neck' | 'shoulders' | 'hips' | 'upperArm' | 'forearm' | 'thigh' | 'shin';
const WIDTH: Record<Part, number> = { torso: 11, neck: 4.5, shoulders: 7.5, hips: 8, upperArm: 6.2, forearm: 5, thigh: 8.2, shin: 5.8 };

/** Nome base da articulação: Sl/Sr/S2 → S; Hl/Hr (anca de frente) → Hp. */
const base = (n: string) => (n === 'Hl' || n === 'Hr' ? 'Hp' : n.replace(/2$/, '').replace(/^([SEWKA])[lr]$/, '$1'));

function part(a: string, b: string): Part | null {
  const k = [base(a), base(b)].sort().join('-');
  return (
    ({ 'Hp-S': 'torso', 'Hp-N': 'torso', 'E-S': 'upperArm', 'E-W': 'forearm', 'S-S': 'shoulders', 'Hp-Hp': 'hips', 'Hp-K': 'thigh', 'A-K': 'shin' } as Record<string, Part>)[k] ?? null
  );
}

/** Que partes do corpo acendem, a partir do texto "Peito, tríceps, ombros". */
function hotParts(muscles: string): Set<Part | 'shoulderJ' | 'hipJ'> {
  const m = muscles.toLowerCase();
  const hot = new Set<Part | 'shoulderJ' | 'hipJ'>();
  if (/peito|costas|abdominais|core|lombar/.test(m)) hot.add('torso');
  if (/ombros/.test(m)) (hot.add('shoulderJ'), hot.add('shoulders'));
  if (/tríceps|bíceps/.test(m)) hot.add('upperArm');
  if (/antebraços/.test(m)) hot.add('forearm');
  if (/quadríceps|isquiotibiais|flexores/.test(m)) hot.add('thigh');
  if (/glúteos/.test(m)) (hot.add('hipJ'), hot.add('thigh'));
  return hot;
}

interface Bone { a: string; b: string; part: Part; far: boolean }

export function figureSvg(f: Figure, cls = '', muscles = ''): string {
  const [A, B] = f.poses;
  const dur = f.dur ?? 2.4;
  const hot = hotParts(muscles);
  const bones: Bone[] = [];
  for (const raw of f.segs) {
    const far = raw.startsWith('~');
    const names = (far ? raw.slice(1) : raw).split('-');
    for (let i = 0; i < names.length - 1; i++) {
      const p = part(names[i]!, names[i + 1]!);
      if (p) bones.push({ a: names[i]!, b: names[i + 1]!, part: p, far });
    }
  }
  // De frente, o tronco é um trapézio (ombros largos, cintura estreita) em vez de uma linha.
  const frontTorso = f.view === 'front' && ['Sl', 'Sr', 'Hl', 'Hr'].every((n) => A[n]);
  const line = (bn: Bone, cl: string, w: number) => {
    const a1 = pt(A, bn.a), a2 = pt(A, bn.b), b1 = pt(B, bn.a), b2 = pt(B, bn.b);
    return `<line class="${cl}" stroke-width="${w}" x1="${a1[0]}" y1="${a1[1]}" x2="${a2[0]}" y2="${a2[1]}">${anim('x1', a1[0], b1[0], dur)}${anim('y1', a1[1], b1[1], dur)}${anim('x2', a2[0], b2[0], dur)}${anim('y2', a2[1], b2[1], dur)}</line>`;
  };
  const dot = (n: string, r: number, cl: string) => {
    const a = pt(A, n), b = pt(B, n);
    return `<circle class="${cl}" r="${r}" cx="${a[0]}" cy="${a[1]}">${anim('cx', a[0], b[0], dur)}${anim('cy', a[1], b[1], dur)}</circle>`;
  };
  const drawn = bones.filter((b) => !(frontTorso && b.part === 'torso'));
  const order = [...drawn.filter((b) => b.far), ...drawn.filter((b) => !b.far)];
  const tone = (b: Bone) => `${b.far ? 'far' : 'near'}${hot.has(b.part) ? ' hot' : ''}`;

  let torso = '';
  if (frontTorso) {
    const poly = (p: Pose) => ['Sl', 'Sr', 'Hr', 'Hl'].map((n) => pt(p, n).join(',')).join(' ');
    const pa = poly(A), pb = poly(B);
    torso = `<polygon class="torso near${hot.has('torso') ? ' hot' : ''}" points="${pa}">${anim('points', pa, pb, dur)}</polygon>`;
  }
  const shoulders = [...new Set(bones.filter((b) => !b.far).flatMap((b) => [b.a, b.b]))].filter((n) => base(n) === 'S');
  const shoulderJ = hot.has('shoulderJ') ? shoulders.map((n) => dot(n, 4.4, 'joint hot')).join('') : '';
  const hipNames = f.view === 'front' ? ['Hl', 'Hr'] : ['Hp'];
  const hipJ = hot.has('hipJ') ? hipNames.filter((n) => A[n]).map((n) => dot(n, 5, 'joint hot')).join('') : '';
  const hands = bones.filter((b) => base(b.b) === 'W').map((b) => dot(b.b, 2.6, b.far ? 'hand far' : 'hand'));
  const feet = bones.filter((b) => base(b.b) === 'A').map((b) => dot(b.b, 2.8, b.far ? 'hand far' : 'hand'));
  const neck = A['N'] ? line({ a: 'N', b: f.head, part: 'neck', far: false }, 'near', WIDTH.neck) : '';
  const weights = (f.weights ?? []).map((n) => dot(n, 3.4, 'weight')).join('');

  return `<svg class="figure ${cls}" viewBox="0 0 120 100" role="img" aria-hidden="true">${f.props ?? ''}
    <g class="body">
      <g class="ol">${order.map((b) => line(b, '', WIDTH[b.part] + 2.6)).join('')}${frontTorso ? torso.replace('class="torso', 'class="torso-ol') : ''}</g>
      ${torso}${neck}
      ${order.map((b) => line(b, tone(b), WIDTH[b.part])).join('')}
      ${order.map((b) => line(b, 'shine', Math.max(1.2, WIDTH[b.part] * 0.28))).join('')}
      ${shoulderJ}${hipJ}${hands.join('')}${feet.join('')}
      ${dot(f.head, 6.6, 'head')}
    </g>${weights}</svg>`;
}

/** Boneco de um exercício, com os músculos trabalhados realçados. */
export const exFigure = (e: Exercise, cls = '') => figureSvg(e.figure, cls, e.muscles);
