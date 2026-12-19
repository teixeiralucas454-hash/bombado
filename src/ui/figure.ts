// Renderiza o boneco de demonstração como SVG animado (SMIL): sem JavaScript por frame.
import type { Figure, Point, Pose } from '../types';

const pt = (p: Pose, name: string): Point => p[name] ?? p[name.replace(/2$/, '')] ?? [0, 0];
const fmt = (p: Point) => `${p[0]},${p[1]}`;
const SPLINE = 'calcMode="spline" keyTimes="0;0.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"';

function anim(attr: string, a: string, b: string, dur: number) {
  return a === b ? '' : `<animate attributeName="${attr}" values="${a};${b};${a}" dur="${dur}s" ${SPLINE}/>`;
}

export function figureSvg(f: Figure, cls = ''): string {
  const [A, B] = f.poses;
  const dur = f.dur ?? 2.4;
  const lines = f.segs
    .map((raw) => {
      const far = raw.startsWith('~');
      const names = (far ? raw.slice(1) : raw).split('-');
      const pa = names.map((n) => fmt(pt(A, n))).join(' ');
      const pb = names.map((n) => fmt(pt(B, n))).join(' ');
      return `<polyline class="${far ? 'limb far' : 'limb'}" points="${pa}">${anim('points', pa, pb, dur)}</polyline>`;
    })
    .join('');
  const ha = pt(A, f.head), hb = pt(B, f.head);
  const head = `<circle class="head" r="5.5" cx="${ha[0]}" cy="${ha[1]}">${anim('cx', `${ha[0]}`, `${hb[0]}`, dur)}${anim('cy', `${ha[1]}`, `${hb[1]}`, dur)}</circle>`;
  const weights = (f.weights ?? [])
    .map((n) => {
      const a = pt(A, n), b = pt(B, n);
      return `<circle class="weight" r="3.2" cx="${a[0]}" cy="${a[1]}">${anim('cx', `${a[0]}`, `${b[0]}`, dur)}${anim('cy', `${a[1]}`, `${b[1]}`, dur)}</circle>`;
    })
    .join('');
  return `<svg class="figure ${cls}" viewBox="0 0 120 100" role="img" aria-hidden="true">${f.props ?? ''}${lines}${head}${weights}</svg>`;
}
