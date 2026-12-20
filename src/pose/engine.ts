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

export type Tracker = RepCounter | GapCounter | HoldTimer;

// ---------------------------------------------------------------------------------------------
// Contagem de frente (telemóvel na vertical, apontado para ti).
// Mede a distância vertical mover→apoio (ex.: ombros→mãos nas flexões) em larguras de ombros,
// calibrada na posição de cima. Só conta se o apoio ficar quieto (mãos/pés no chão), se descer
// até ao fundo e voltar acima, e dá uma nota de forma 0..100 por rep.

const CALIB_MS = 1500; // tempo parado em cima para calibrar
const CALIB_MAX_MS = 10_000;
const GAP_MIN_REP_MS = 550;
const GAP_MAX_REP_MS = 8000;
const ANCHOR_DRIFT = 0.6; // em larguras: mais do que isto = mexeste as mãos/pés

const mid = (lm: Landmark[], j: Joint): Landmark | null => {
  const ps = visiblePoints(lm, j);
  if (!ps.length) return null;
  return { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };
};
/** Largura entre os dois lados de uma articulação, em unidades de x (aspect = largura/altura do vídeo). */
const width = (lm: Landmark[], j: Joint, aspect: number) => {
  const [a, b] = IDX[j].map((i) => lm[i]);
  return vis(a) >= MIN_VIS && vis(b) >= MIN_VIS ? Math.hypot(a!.x - b!.x, (a!.y - b!.y) / aspect) : null;
};

export interface GapFrame extends RepFrame {
  /** 0..1 enquanto calibra; null depois. */
  calib: number | null;
}

export class GapCounter {
  count = 0;
  private top: number | null = null; // distância em cima (larguras)
  private anchor0: Landmark | null = null;
  private calibStart = 0;
  private calibFrom = 0;
  private calibSamples: number[] = [];
  private moving = false;
  private t0 = 0;
  private minR = 1;
  private drift = 0;
  private asym = 0;
  private frames = 0;
  private smooth: number | null = null;
  private lastSeen = 0;
  private scaleW = 0;

  /** aspect = largura/altura do vídeo (telemóvel na vertical ≈ 0,75): as coordenadas vêm normalizadas por eixo. */
  constructor(
    private readonly spec: import('../types').GapSpec,
    public aspect = 0.75,
  ) {}

  /** Recomeça a calibração (ex.: mudou de posição). */
  recalibrate() {
    this.top = null;
    this.anchor0 = null;
    this.calibSamples = [];
    this.calibStart = 0;
    this.moving = false;
  }

  /** Distância normalizada e o apoio, ou null se não se vê o suficiente. */
  private measure(lm: Landmark[]) {
    const s = this.spec;
    const m = mid(lm, s.mover);
    const a = mid(lm, s.anchor);
    const w = width(lm, s.scale, this.aspect) ?? (this.scaleW || null);
    if (!m || !a || !w) return null;
    // Assimetria: diferença entre o lado esquerdo e o direito do ponto que se move.
    const [l, r] = IDX[s.mover].map((i) => lm[i]);
    const asym = vis(l) >= MIN_VIS && vis(r) >= MIN_VIS ? Math.abs(l!.y - r!.y) / this.aspect / w : 0;
    return { gap: (a.y - m.y) / this.aspect / w, anchor: { x: a.x, y: a.y / this.aspect }, w, asym };
  }

  update(lm: Landmark[] | null, t: number): GapFrame {
    const me = lm ? this.measure(lm) : null;
    if (!me) {
      if (this.moving && t - this.lastSeen > LOST_MS) this.moving = false;
      return this.frame(false, this.top === null ? this.spec.setup : 'Não te vejo bem: ajusta o telemóvel', null);
    }
    this.lastSeen = t;
    this.smooth = this.smooth === null ? me.gap : this.smooth + SMOOTH * (me.gap - this.smooth);
    const g = this.smooth;

    // 1) Calibração: parado em cima, com o apoio abaixo do ponto que se move.
    if (this.top === null) {
      if (g < this.spec.minTop) {
        this.calibSamples = [];
        this.calibStart = 0;
        return this.frame(true, this.spec.setup, null, 0);
      }
      if (!this.calibStart) {
        this.calibStart = t;
        if (!this.calibFrom) this.calibFrom = t;
      }
      this.calibSamples.push(g);
      const avg = this.calibSamples.reduce((a, b) => a + b, 0) / this.calibSamples.length;
      if (Math.abs(g - avg) > 0.12 * avg) {
        // mexeu-se: recomeça a contar o tempo parado
        this.calibSamples = [g];
        this.calibStart = t;
      }
      const p = Math.min(1, (t - this.calibStart) / CALIB_MS);
      if (p >= 1 || t - this.calibFrom > CALIB_MAX_MS) {
        this.top = avg;
        this.anchor0 = me.anchor;
        this.scaleW = me.w;
        return this.frame(true, 'Pronto! Começa', null, null);
      }
      return this.frame(true, 'Fica quieto em cima: a calibrar…', null, p);
    }

    const r = g / this.top;
    const drift = Math.hypot(me.anchor.x - this.anchor0!.x, me.anchor.y - this.anchor0!.y) / me.w;
    let event: RepEvent = null;
    let hint: string | null = null;

    if (!this.moving) {
      // Em cima: ajusta devagar a referência (a pessoa acomoda-se) e o apoio.
      // Só perto do topo (±4%), para uma descida lenta não arrastar a referência com ela.
      if (Math.abs(r - 1) < 0.04) {
        if (drift < ANCHOR_DRIFT) this.top += 0.05 * (g - this.top);
        this.anchor0 = { x: this.anchor0!.x + 0.05 * (me.anchor.x - this.anchor0!.x), y: this.anchor0!.y + 0.05 * (me.anchor.y - this.anchor0!.y) };
      }
      if (r < this.spec.rest - 0.06) {
        this.moving = true;
        this.t0 = t;
        this.minR = r;
        this.drift = drift;
        this.asym = me.asym;
        this.frames = 1;
      }
    } else {
      this.frames++;
      this.minR = Math.min(this.minR, r);
      this.drift = Math.max(this.drift, drift);
      this.asym += me.asym;
      if (this.drift > ANCHOR_DRIFT) hint = this.spec.anchor === 'wrist' ? 'Mãos fixas no chão' : 'Pés fixos no chão';
      if (r >= this.spec.rest) {
        this.moving = false;
        event = this.finish(t);
      } else if (t - this.t0 > GAP_MAX_REP_MS) {
        this.moving = false;
      }
    }
    return this.frame(true, hint, event, null);
  }

  private finish(t: number): RepEvent {
    const ms = t - this.t0;
    const s = this.spec;
    if (this.drift > ANCHOR_DRIFT) return { type: 'reject', msg: s.anchor === 'wrist' ? 'Mexeste as mãos: não conta' : 'Mexeste os pés: não conta' };
    if (this.minR > s.peak) {
      // Mexidas pequenas não são tentativas.
      if (this.minR > s.rest - 0.08) return null;
      return { type: 'reject', msg: 'Desce mais' };
    }
    if (ms < GAP_MIN_REP_MS) return { type: 'reject', msg: 'Demasiado rápido' };
    return { type: 'rep', count: ++this.count, ...gapScore(this.minR, s.peak, ms, this.asym / this.frames, this.drift) };
  }

  private frame(visible: boolean, hint: string | null, event: RepEvent, calib: number | null = null): GapFrame {
    const r = this.top && this.smooth !== null ? this.smooth / this.top : 1;
    const depth = Math.max(0, Math.min(1, (1 - r) / (1 - this.spec.peak)));
    return { visible, angle: null, depth, count: this.count, hint, event, calib: this.top === null ? (calib ?? 0) : null };
  }
}

/**
 * Nota de forma 0..1 (mostrada como 0..100): amplitude (50), controlo/ritmo (25), simetria (15), apoio fixo (10).
 * Exportada para ser testada.
 */
export function gapScore(minR: number, peak: number, ms: number, asym: number, drift: number) {
  const depth = Math.min(1, 0.75 + Math.max(0, peak - minR) * 2.5); // chegar ao fundo = 0.75; mais fundo até 1
  const tempo = ms >= 1400 ? 1 : ms <= GAP_MIN_REP_MS ? 0.4 : 0.4 + (0.6 * (ms - GAP_MIN_REP_MS)) / (1400 - GAP_MIN_REP_MS);
  const sym = Math.max(0, 1 - asym / 0.25);
  const still = Math.max(0, 1 - drift / ANCHOR_DRIFT);
  const quality = Math.max(0, Math.min(1, 0.5 * depth + 0.25 * tempo + 0.15 * sym + 0.1 * still));
  return { quality, grade: gradeOf(quality) };
}

/** Trackers que contam repetições (os de isometria contam segundos). */
export const countsReps = (t: Tracker): t is RepCounter | GapCounter => !(t instanceof HoldTimer);
