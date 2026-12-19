// Motor de verificação: transforma landmarks de pose em repetições ou segundos válidos.
// Puro (sem DOM), para ser testado com landmarks sintéticos.
import type { Guard, HoldSpec, Joint, Range, RepSpec, SideMode, Triple } from '../types';

export interface Landmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

const IDX: Record<Joint, readonly [number, number]> = {
  shoulder: [11, 12],
  elbow: [13, 14],
  wrist: [15, 16],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
};
const NOSE = 0;
const MIN_VIS = 0.5;

const vis = (l: Landmark | undefined) => (l ? l.visibility ?? 1 : 0);

/** Ângulo ABC em graus, no plano da imagem. */
export function angle(a: Landmark, b: Landmark, c: Landmark): number {
  const v1x = a.x - b.x, v1y = a.y - b.y;
  const v2x = c.x - b.x, v2y = c.y - b.y;
  const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Ângulo de uma articulação num lado (0 = esquerdo, 1 = direito) e visibilidade mínima dos 3 pontos. */
function sideAngle(lm: Landmark[], t: Triple, s: 0 | 1): { a: number; v: number } {
  const p = t.map((j) => lm[IDX[j][s]]);
  const v = Math.min(vis(p[0]), vis(p[1]), vis(p[2]));
  return { a: v > 0 ? angle(p[0]!, p[1]!, p[2]!) : NaN, v };
}

/** Combina os dois lados conforme o modo. Devolve null se não houver visibilidade suficiente. */
export function jointAngle(lm: Landmark[], t: Triple, mode: SideMode): number | null {
  const l = sideAngle(lm, t, 0);
  const r = sideAngle(lm, t, 1);
  const lOk = l.v >= MIN_VIS, rOk = r.v >= MIN_VIS;
  if (!lOk && !rOk) return null;
  if (mode === 'best' || !lOk || !rOk) return (lOk && (!rOk || l.v >= r.v) ? l : r).a;
  if (mode === 'avg') return (l.a + r.a) / 2;
  return mode === 'min' ? Math.min(l.a, r.a) : Math.max(l.a, r.a);
}

export const inRange = (v: number, r: Range) =>
  (r.lt === undefined || v < r.lt) && (r.gt === undefined || v > r.gt);

function visiblePoints(lm: Landmark[], j: Joint) {
  return IDX[j].map((i) => lm[i]).filter((p): p is Landmark => vis(p) >= MIN_VIS);
}

/** Avalia uma condição. null = não é possível avaliar (pontos invisíveis). */
export function checkGuard(lm: Landmark[], g: Guard, mode: SideMode): boolean | null {
  switch (g.kind) {
    case 'angle': {
      const a = jointAngle(lm, g.joints, mode);
      return a === null ? null : inRange(a, g.range);
    }
    case 'chinOverHands':
    case 'handsOverHead': {
      const nose = lm[NOSE];
      const wrists = visiblePoints(lm, 'wrist');
      if (vis(nose) < MIN_VIS || wrists.length === 0) return null;
      const handY = Math.min(...wrists.map((w) => w.y));
      // y cresce para baixo; pequena margem para o queixo estar abaixo do nariz.
      return g.kind === 'chinOverHands' ? nose!.y < handY + 0.03 : handY < nose!.y;
    }
    case 'torso': {
      const sh = visiblePoints(lm, 'shoulder');
      const hp = visiblePoints(lm, 'hip');
      if (!sh.length || !hp.length) return null;
      const mean = (ps: Landmark[], k: 'x' | 'y') => ps.reduce((s, p) => s + p[k], 0) / ps.length;
      const dx = Math.abs(mean(sh, 'x') - mean(hp, 'x'));
      const dy = Math.abs(mean(sh, 'y') - mean(hp, 'y'));
      const tilt = (Math.atan2(dy, dx) * 180) / Math.PI;
      return g.orient === 'horizontal' ? tilt < 40 : tilt > 50;
    }
  }
}

/** Primeira condição que falha (ignora as que não se conseguem avaliar). */
function failing(lm: Landmark[], guards: Guard[] | undefined, mode: SideMode): Guard | null {
  if (guards) for (const g of guards) if (checkGuard(lm, g, mode) === false) return g;
  return null;
}

export type RepEvent =
  | { type: 'rep'; count: number; grade: Grade; quality: number }
  | { type: 'reject'; msg: string }
  | null;

/** Nota de uma repetição: A = perfeita, B = boa, C = válida mas no limite. */
export type Grade = 'A' | 'B' | 'C';
export const gradeOf = (q: number): Grade => (q >= 0.85 ? 'A' : q >= 0.7 ? 'B' : 'C');

export interface RepFrame {
  visible: boolean;
  angle: number | null;
  /** 0 = repouso, 1 = pico; útil para uma barra de amplitude. */
  depth: number;
  count: number;
  hint: string | null;
  event: RepEvent;
}

type Phase = 'idle' | 'rest' | 'moving';

const SMOOTH = 0.5;
const MIN_REP_MS = 450;
const MAX_REP_MS = 12000;
const LOST_MS = 1500;
const MAX_FORM_FAIL = 0.3;
const SLOW_REP_MS = 1100; // abaixo disto a rep perde pontos de controlo

/** Conta repetições: só conta repouso → pico (com condições válidas) → repouso. */
export class RepCounter {
  count = 0;
  private phase: Phase = 'idle';
  private smooth: number | null = null;
  private t0 = 0;
  private lastSeen = 0;
  private peaked = false;
  private peakFail: string | null = null;
  private frames = 0;
  private formFails = 0;
  private formMsg: string | null = null;
  private maxDepth = 0;
  private rawMax = 0;
  private readonly restEdge: number;
  private readonly peakEdge: number;

  constructor(private readonly spec: RepSpec) {
    // Pontos de referência para a barra de amplitude.
    this.restEdge = spec.rest.gt ?? spec.rest.lt ?? 180;
    this.peakEdge = spec.peak.lt ?? spec.peak.gt ?? 90;
  }

  update(lm: Landmark[] | null, t: number): RepFrame {
    const s = this.spec;
    const raw = lm ? jointAngle(lm, s.joints, s.side) : null;
    if (raw === null || !lm) {
      if (this.phase === 'moving' && t - this.lastSeen > LOST_MS) this.phase = 'idle';
      return this.frame(false, 'Afasta-te: preciso de ver o corpo todo', null);
    }
    this.lastSeen = t;
    this.smooth = this.smooth === null ? raw : this.smooth + SMOOTH * (raw - this.smooth);
    const a = this.smooth;
    const atRest = inRange(a, s.rest);
    let event: RepEvent = null;
    let hint: string | null = null;

    switch (this.phase) {
      case 'idle':
        if (atRest) this.phase = 'rest';
        else hint = 'Vai para a posição inicial';
        break;
      case 'rest':
        if (!atRest) this.startRep(t);
        break;
      case 'moving': {
        this.frames++;
        this.maxDepth = Math.max(this.maxDepth, this.depthOf(a));
        this.rawMax = Math.max(this.rawMax, this.rawDepth(a));
        const bad = failing(lm, s.formGuards, s.side);
        if (bad) {
          this.formFails++;
          this.formMsg = bad.msg;
          hint = bad.msg;
        }
        if (inRange(a, s.peak)) {
          const pg = failing(lm, s.peakGuards, s.side);
          if (pg) this.peakFail = pg.msg;
          else this.peaked = true;
        }
        if (atRest) {
          event = this.finishRep(t);
          this.phase = 'rest';
        } else if (t - this.t0 > MAX_REP_MS) {
          this.phase = 'idle';
        }
        break;
      }
    }
    return this.frame(true, hint, event);
  }

  private startRep(t: number) {
    this.phase = 'moving';
    this.t0 = t;
    this.peaked = false;
    this.peakFail = null;
    this.frames = 0;
    this.formFails = 0;
    this.formMsg = null;
    this.maxDepth = 0;
    this.rawMax = 0;
  }

  private finishRep(t: number): RepEvent {
    if (!this.peaked) {
      // Pequenas oscilações perto do repouso não são tentativas: ignorar em silêncio.
      if (this.maxDepth < 0.4 && !this.peakFail) return null;
      return { type: 'reject', msg: this.peakFail ?? 'Amplitude incompleta' };
    }
    if (this.frames > 0 && this.formFails / this.frames > MAX_FORM_FAIL)
      return { type: 'reject', msg: this.formMsg ?? 'Técnica inválida' };
    if (t - this.t0 < MIN_REP_MS) return { type: 'reject', msg: 'Demasiado rápido' };
    return { type: 'rep', count: ++this.count, ...this.score(t - this.t0) };
  }

  /**
   * Qualidade 0..1: amplitude além do mínimo exigido, técnica mantida e controlo (não despachar).
   * Inspirado nas notas por rep das apps de treino com câmara.
   */
  private score(ms: number) {
    const depth = Math.min(1, 0.7 + Math.max(0, this.rawMax - 1) * 1.5);
    const form = this.frames ? 1 - this.formFails / this.frames : 1;
    const tempo = ms >= SLOW_REP_MS ? 1 : 0.85 + (0.15 * (ms - MIN_REP_MS)) / (SLOW_REP_MS - MIN_REP_MS);
    const quality = Math.max(0, Math.min(1, depth * (0.6 + 0.4 * form) * tempo));
    return { quality, grade: gradeOf(quality) };
  }

  private rawDepth(a: number) {
    return (a - this.restEdge) / (this.peakEdge - this.restEdge);
  }

  private depthOf(a: number) {
    return Math.max(0, Math.min(1, this.rawDepth(a)));
  }

  private frame(visible: boolean, hint: string | null, event: RepEvent): RepFrame {
    const a = this.smooth;
    return { visible, angle: a, depth: a === null ? 0 : this.depthOf(a), count: this.count, hint, event };
  }
}

export interface HoldFrame {
  visible: boolean;
  valid: boolean;
  seconds: number;
  hint: string | null;
}

const MAX_DT = 0.25;

/** Cronómetro de isometria: só avança com a posição correta. */
export class HoldTimer {
  seconds = 0;
  private last: number | null = null;

  constructor(private readonly spec: HoldSpec) {}

  update(lm: Landmark[] | null, t: number): HoldFrame {
    const dt = this.last === null ? 0 : Math.min(MAX_DT, (t - this.last) / 1000);
    this.last = t;
    if (!lm) return { visible: false, valid: false, seconds: this.seconds, hint: 'Afasta-te: preciso de ver o corpo todo' };
    let unknown = false;
    for (const g of this.spec.guards) {
      const ok = checkGuard(lm, g, this.spec.side);
      if (ok === false) return { visible: true, valid: false, seconds: this.seconds, hint: g.msg };
      if (ok === null) unknown = true;
    }
    if (unknown)
      return { visible: false, valid: false, seconds: this.seconds, hint: 'Afasta-te: preciso de ver o corpo todo' };
    this.seconds += dt;
    return { visible: true, valid: true, seconds: this.seconds, hint: null };
  }
}

export type Tracker = RepCounter | HoldTimer;
