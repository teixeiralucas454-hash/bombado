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

/** Ângulo ABC em graus, no plano da imagem. aspect = largura/altura: na vertical, sem ele, os ângulos saem deformados. */
export function angle(a: Landmark, b: Landmark, c: Landmark, aspect = 1): number {
  const v1x = a.x - b.x, v1y = (a.y - b.y) / aspect;
  const v2x = c.x - b.x, v2y = (c.y - b.y) / aspect;
  const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Ângulo de uma articulação num lado (0 = esquerdo, 1 = direito) e visibilidade mínima dos 3 pontos. */
function sideAngle(lm: Landmark[], t: Triple, s: 0 | 1, aspect: number): { a: number; v: number } {
  const p = t.map((j) => lm[IDX[j][s]]);
  const v = Math.min(vis(p[0]), vis(p[1]), vis(p[2]));
  return { a: v > 0 ? angle(p[0]!, p[1]!, p[2]!, aspect) : NaN, v };
}

/** Combina os dois lados conforme o modo. Devolve null se não houver visibilidade suficiente. */
export function jointAngle(lm: Landmark[], t: Triple, mode: SideMode, aspect = 1): number | null {
  const l = sideAngle(lm, t, 0, aspect);
  const r = sideAngle(lm, t, 1, aspect);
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
export function checkGuard(lm: Landmark[], g: Guard, mode: SideMode, aspect = 0.75): boolean | null {
  switch (g.kind) {
    case 'angle': {
      const a = jointAngle(lm, g.joints, mode, aspect);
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
    case 'handsUp': {
      const sh = visiblePoints(lm, 'shoulder'), wr = visiblePoints(lm, 'wrist');
      return sh.length && wr.length ? Math.min(...wr.map((p) => p.y)) < Math.max(...sh.map((p) => p.y)) : null;
    }
    case 'torso': {
      const sh = visiblePoints(lm, 'shoulder');
      const hp = visiblePoints(lm, 'hip');
      if (!sh.length || !hp.length) return null;
      const mean = (ps: Landmark[], k: 'x' | 'y') => ps.reduce((s, p) => s + p[k], 0) / ps.length;
      const dx = Math.abs(mean(sh, 'x') - mean(hp, 'x'));
      const dy = Math.abs(mean(sh, 'y') - mean(hp, 'y')) / aspect;
      const tilt = (Math.atan2(dy, dx) * 180) / Math.PI;
      return g.orient === 'horizontal' ? tilt < 40 : tilt > 50;
    }
    case 'plank': {
      const sh = visiblePoints(lm, 'shoulder');
      if (!sh.length) return null;
      const y = (ps: Landmark[]) => ps.reduce((s, p) => s + p.y, 0) / ps.length / aspect;
      // De frente a largura dos ombros é grande; de lado quase desaparece e manda a inclinação do tronco.
      const w = sh.length === 2 ? width(lm, 'shoulder', aspect)! : 0;
      const hip = visiblePoints(lm, 'hip'), knee = visiblePoints(lm, 'knee'), elbow = visiblePoints(lm, 'elbow');
      if (hip.length) {
        const dy = Math.abs(y(hip) - y(sh));
        const dx = Math.abs(hip.reduce((s, p) => s + p.x, 0) / hip.length - sh.reduce((s, p) => s + p.x, 0) / sh.length);
        return dy < 0.9 * w || dy < dx * 0.84;
      }
      if (knee.length) return Math.abs(y(knee) - y(sh)) < 1.8 * w;
      // Só cabeça, ombros e braços à vista: chega ver os cotovelos no chão, abaixo dos ombros.
      return elbow.length ? y(elbow) - y(sh) > 0.3 * w : null;
    }
    case 'seat': {
      const [h, k, a] = (['hip', 'knee', 'ankle'] as const).map((j) => visiblePoints(lm, j));
      if (!h!.length || !k!.length || !a!.length) return null;
      const y = (ps: Landmark[]) => ps.reduce((s, p) => s + p.y, 0) / ps.length;
      const shin = y(a!) - y(k!);
      return shin > 0.03 && y(k!) - y(h!) < 0.6 * shin && y(k!) - y(h!) > -0.6 * shin;
    }
  }
}

/** Primeira condição que falha (ignora as que não se conseguem avaliar). */
function failing(lm: Landmark[], guards: Guard[] | undefined, mode: SideMode, aspect: number): Guard | null {
  if (guards) for (const g of guards) if (checkGuard(lm, g, mode, aspect) === false) return g;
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

  constructor(
    private readonly spec: RepSpec,
    public aspect = 1,
  ) {
    // Pontos de referência para a barra de amplitude.
    this.restEdge = spec.rest.gt ?? spec.rest.lt ?? 180;
    this.peakEdge = spec.peak.lt ?? spec.peak.gt ?? 90;
  }

  update(lm: Landmark[] | null, t: number): RepFrame {
    const s = this.spec;
    const raw = lm ? jointAngle(lm, s.joints, s.side, this.aspect) : null;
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
        else if (s.fromPeak && inRange(a, s.peak) && !failing(lm, [...(s.formGuards ?? []), ...(s.peakGuards ?? [])], s.side, this.aspect)) {
          this.startRep(t);
          this.peaked = true;
        } else hint = 'Vai para a posição inicial';
        break;
      case 'rest':
        if (!atRest) this.startRep(t);
        break;
      case 'moving': {
        this.frames++;
        this.maxDepth = Math.max(this.maxDepth, this.depthOf(a));
        this.rawMax = Math.max(this.rawMax, this.rawDepth(a));
        const bad = failing(lm, s.formGuards, s.side, this.aspect);
        if (bad) {
          this.formFails++;
          this.formMsg = bad.msg;
          hint = bad.msg;
        }
        if (inRange(a, s.peak)) {
          const pg = failing(lm, s.peakGuards, s.side, this.aspect);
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
const GRACE_MS = 500; // a deteção falha frames soltos: só pára ao fim de meio segundo fora da posição
const LEFT_MS = 900;

/** Cronómetro de isometria: só avança com a posição correta. */
export class HoldTimer {
  seconds = 0;
  private last: number | null = null;
  private okAt = -Infinity;
  /** "Estou em posição": conta sem exigir a pose, até os ombros saírem do sítio. */
  private forced = false;
  private ref: { x: number; y: number; w: number } | null = null;
  private leftAt = 0;

  constructor(
    private readonly spec: HoldSpec,
    public aspect = 0.75,
  ) {}

  /** Mostrar o contorno do chão enquanto a prancha não é reconhecida. */
  get pose(): 'floor' | null {
    return this.spec.guards.some((g) => g.kind === 'plank') ? 'floor' : null;
  }

  force() {
    this.forced = true;
    this.ref = null;
    this.leftAt = 0;
  }

  /** Com a posição confirmada à mão: ainda lá está? Sem ver ninguém, confia. */
  private still(lm: Landmark[] | null, t: number) {
    const sh = lm ? visiblePoints(lm, 'shoulder') : [];
    if (!lm || sh.length < 2) return true;
    const now = { x: (sh[0]!.x + sh[1]!.x) / 2, y: (sh[0]!.y + sh[1]!.y) / 2 / this.aspect, w: width(lm, 'shoulder', this.aspect)! };
    this.ref ??= now;
    const moved = Math.hypot(now.x - this.ref.x, now.y - this.ref.y) > 0.9 * Math.max(this.ref.w, 0.08);
    this.leftAt = moved ? this.leftAt || t : 0;
    return !moved || t - this.leftAt < LEFT_MS;
  }

  update(lm: Landmark[] | null, t: number): HoldFrame {
    const dt = this.last === null ? 0 : Math.min(MAX_DT, (t - this.last) / 1000);
    this.last = t;
    const go = (visible: boolean): HoldFrame => {
      this.seconds += dt;
      return { visible, valid: true, seconds: this.seconds, hint: null };
    };
    if (this.forced) {
      if (this.still(lm, t)) return go(!!lm);
      this.forced = false;
      this.okAt = -Infinity;
    }
    const lost = 'Não te vejo bem: ajusta o telemóvel ou toca em "Estou em posição"';
    // Só dá folga a quem já estava na posição.
    const slack = t - this.okAt < GRACE_MS;
    if (!lm) return slack ? go(false) : { visible: false, valid: false, seconds: this.seconds, hint: lost };
    let unknown = false;
    for (const g of this.spec.guards) {
      const ok = checkGuard(lm, g, this.spec.side, this.aspect);
      if (ok === false) return slack ? go(true) : { visible: true, valid: false, seconds: this.seconds, hint: g.msg };
      if (ok === null) unknown = true;
    }
    if (unknown) return slack ? go(false) : { visible: false, valid: false, seconds: this.seconds, hint: lost };
    this.okAt = t;
    return go(true);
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
const ANCHOR_DRIFT = 0.6; // em larguras: mais do que isto = mexeste os pés
const EARLY_DRIFT = 0.35; // antes de calibrar é mais apertado
const DRIFT_FRAMES = 6; // um salto de 1 ou 2 frames é ruído da deteção
const ARM_WIDTHS = 1.4; // braço esticado ≈ 1,4 larguras de ombros

/** Largura entre os dois lados de uma articulação, em unidades de x (aspect = largura/altura do vídeo). */
const width = (lm: Landmark[], j: Joint, aspect: number) => {
  const [a, b] = IDX[j].map((i) => lm[i]);
  return vis(a) >= MIN_VIS && vis(b) >= MIN_VIS ? Math.hypot(a!.x - b!.x, (a!.y - b!.y) / aspect) : null;
};

export interface GapFrame extends RepFrame {
  /** 0..1 enquanto calibra; null depois. */
  calib: number | null;
}

/**
 * Depois de calibrar, o apoio (mãos ou pés) fica guardado: não precisa de continuar a ser visto.
 * O que conta é o corpo descer e subir em relação a esse ponto, por isso mãos tapadas, fora do ecrã
 * ou a tremer na deteção não estragam a rep, e levantar as mãos sem baixar o corpo não conta.
 */
export class GapCounter {
  count = 0;
  /** Distância em cima (em unidades de x do vídeo), apoio e largura de referência. */
  private top: number | null = null;
  private anchor: { x: number; y: number } | null = null;
  private scaleW = 0;
  /** Sem mãos à vista: apoio estimado pela largura dos ombros. */
  private virtual = false;
  private calibStart = 0;
  private calibFrom = 0;
  private calibSamples: number[] = [];
  private moving = false;
  private needTop = false;
  private t0 = 0;
  private minR = 1;
  private drift = 0;
  private driftRun = 0;
  private asym = 0;
  private frames = 0;
  private smooth: number | null = null;
  private lastSeen = 0;
  /** Meia distância entre o lado esquerdo e o direito: com um só lado visível, o meio não salta. */
  private half: Partial<Record<Joint, { x: number; y: number }>> = {};
  /** Nariz → ombros, para seguir o corpo quando os ombros deixam de se ver. */
  private noseOff: number | null = null;
  /** Alturas em cima: servem para perceber se foi o telemóvel (ou a pessoa toda) que se mexeu. */
  private restY: { mover: number; legs: number | null; hands: number | null } | null = null;
  private shake = 0;
  /** Rep feita antes de acabar a calibração (ver early). */
  private first: { hi: number; w: number; x: number; y: number; lo: number; t0: number; seen: number; asym: number; n: number; g: number; mover: number; legs: number | null } | null = null;

  /** aspect = largura/altura do vídeo (telemóvel na vertical ≈ 0,75): as coordenadas vêm normalizadas por eixo. */
  constructor(
    private readonly spec: import('../types').GapSpec,
    public aspect = 0.75,
  ) {}

  /** Posição inicial, para desenhar o contorno certo. */
  get pose(): 'floor' | 'stand' | 'none' {
    return this.spec.guide ?? this.base;
  }
  private get base(): 'floor' | 'stand' {
    return this.spec.anchor === 'wrist' ? 'floor' : 'stand';
  }

  /** Já sabe onde é a posição de cima. */
  get calibrated() {
    return this.top !== null;
  }

  /** Recomeça a calibração (ex.: mudou de posição). */
  recalibrate() {
    this.top = null;
    this.anchor = null;
    this.virtual = false;
    this.restCalib();
    this.moving = this.needTop = false;
    this.restY = null;
    this.first = null;
  }
  private restCalib() {
    this.calibSamples = [];
    this.calibStart = this.calibFrom = 0;
  }

  /** Meio de uma articulação em unidades de x; both = viram-se os dois lados. */
  private centre(lm: Landmark[], j: Joint): { x: number; y: number; both: boolean } | null {
    const [l, r] = IDX[j].map((i) => lm[i]);
    const lo = vis(l) >= MIN_VIS, ro = vis(r) >= MIN_VIS;
    const Y = (p: Landmark) => p.y / this.aspect;
    if (lo && ro) {
      const h = { x: (r!.x - l!.x) / 2, y: (Y(r!) - Y(l!)) / 2 };
      const o = this.half[j];
      this.half[j] = o ? { x: o.x + 0.2 * (h.x - o.x), y: o.y + 0.2 * (h.y - o.y) } : h;
      return { x: (l!.x + r!.x) / 2, y: (Y(l!) + Y(r!)) / 2, both: true };
    }
    if (!lo && !ro) return null;
    const h = this.half[j] ?? { x: 0, y: 0 };
    return lo ? { x: l!.x + h.x, y: Y(l!) + h.y, both: false } : { x: r!.x - h.x, y: Y(r!) - h.y, both: false };
  }

  /** Altura média do que se vê das pernas (joelhos e pés). */
  private legs(lm: Landmark[]) {
    const ps = [this.centre(lm, 'knee'), this.centre(lm, 'ankle')].filter((p) => p !== null);
    return ps.length ? ps.reduce((n, p) => n + p.y, 0) / ps.length : null;
  }

  private measure(lm: Landmark[]) {
    const s = this.spec;
    const w = width(lm, s.scale, this.aspect) ?? (this.scaleW || null);
    let mover = this.centre(lm, s.mover);
    if (s.mover === 'shoulder') {
      const nose = lm[NOSE];
      const ny = vis(nose) >= MIN_VIS ? nose!.y / this.aspect : null;
      if (mover && ny !== null) this.noseOff = this.noseOff === null ? mover.y - ny : this.noseOff + 0.1 * (mover.y - ny - this.noseOff);
      else if (!mover && ny !== null && this.noseOff !== null) mover = { x: nose!.x, y: ny + this.noseOff, both: false };
    }
    if (!mover || !w) return null;
    // Assimetria: diferença entre o lado esquerdo e o direito do ponto que se move.
    const [l, r] = IDX[s.mover].map((i) => lm[i]);
    const asym = mover.both ? Math.abs(l!.y - r!.y) / this.aspect / w : 0;
    return { mover, w, asym, seen: this.centre(lm, s.anchor), legs: this.legs(lm) };
  }

  /** Em prancha de frente, a anca e os joelhos aparecem perto da altura dos ombros; em pé ficam muito abaixo. */
  private plank(lm: Landmark[], shoulderY: number, w: number) {
    const hip = this.centre(lm, 'hip');
    if (hip) return Math.abs(hip.y - shoulderY) / w < 0.9;
    const knee = this.centre(lm, 'knee');
    return knee ? Math.abs(knee.y - shoulderY) / w < 1.6 : false;
  }

  update(lm: Landmark[] | null, t: number): GapFrame {
    const me = lm ? this.measure(lm) : null;
    if (!lm || !me) {
      if (this.moving && t - this.lastSeen > LOST_MS) {
        this.moving = false;
        this.needTop = true;
      }
      return this.frame(false, this.top === null ? this.spec.setup : 'Não te vejo bem: ajusta o telemóvel', null);
    }
    this.lastSeen = t;
    if (this.top === null) return this.calibrate(lm, me, t);

    const tv = this.spec.travel;
    // Nos exercícios por deslocamento o apoio segue-se ao vivo, para descontar o balanço (ex.: anca na barra).
    if (tv && me.seen && !this.virtual) this.anchor = me.seen;
    const gap = this.anchor!.y - me.mover.y;
    this.smooth = this.smooth === null ? gap : this.smooth + SMOOTH * (gap - this.smooth);
    const g = this.smooth;
    const r = this.ratio(g);
    // Só os pés (agachamentos) têm de ficar no sítio, e só com os dois à vista durante vários frames.
    if (!tv && this.base === 'stand' && me.seen?.both) {
      const d = Math.hypot(me.seen.x - this.anchor!.x, me.seen.y - this.anchor!.y) / this.scaleW;
      this.driftRun = d > ANCHOR_DRIFT ? this.driftRun + 1 : 0;
      if (this.moving && (d <= ANCHOR_DRIFT || this.driftRun >= DRIFT_FRAMES)) this.drift = Math.max(this.drift, d);
    }
    let event: RepEvent = null;
    let hint: string | null = null;

    if (!this.moving) {
      if (r >= this.spec.rest) this.needTop = false;
      // Em cima: ajusta devagar as referências (a pessoa acomoda-se).
      // Só perto do topo (±4%), para uma descida lenta não arrastar a referência com ela.
      if (Math.abs(r - 1) < 0.04) this.settle(me, g);
      // Calibrou já a meio do movimento: a posição de partida é a mais afastada do fim.
      else if (tv && r > 1.1) this.top += 0.1 * (g - this.top);
      if (this.needTop) {
        hint = 'Volta à posição de cima';
        // Ficou muito tempo fora da posição (mexeu-se o telemóvel?): calibra de novo.
        if (t - this.t0 > (this.virtual ? 15_000 : 6000)) this.recalibrate();
      } else if (r < this.spec.rest - 0.06) {
        this.moving = true;
        this.t0 = t;
        this.minR = r;
        this.drift = this.driftRun = this.shake = 0;
        this.asym = me.asym;
        this.frames = 1;
      }
    } else {
      this.frames++;
      this.asym += me.asym;
      if (r < this.minR) {
        this.minR = r;
        this.shake = this.together(me);
      }
      if (this.drift > ANCHOR_DRIFT) hint = 'Pés fixos no chão';
      if (r >= this.spec.rest) {
        this.moving = false;
        event = this.finish(t);
      } else if (t - this.t0 > GAP_MAX_REP_MS) {
        this.moving = false;
        this.needTop = true;
        this.t0 = t;
      }
    }
    return this.frame(true, hint, event, null);
  }

  /** Calibração: parado em cima, com o apoio abaixo do ponto que se move. */
  private calibrate(lm: Landmark[], me: NonNullable<ReturnType<GapCounter['measure']>>, t: number): GapFrame {
    if (this.spec.travel) return this.calibrateTravel(me, t);
    const quick = this.early(me, t);
    if (quick) return this.frame(true, null, quick, null);
    const floor = this.pose === 'floor';
    // Sem mãos no ecrã: aceita a prancha pelo tronco e pelas pernas, e estima onde está o chão.
    const virtual = floor && !me.seen;
    const ready = me.seen ? (me.seen.y - me.mover.y) / me.w >= this.spec.minTop : virtual && this.plank(lm, me.mover.y, me.w);
    if (!ready) {
      this.restCalib();
      return this.frame(true, floor && !me.seen ? `${this.spec.setup}. Mostra as mãos ou as pernas` : this.spec.setup, null, 0);
    }
    if (!this.calibStart || virtual !== this.virtual) {
      this.calibSamples = [];
      this.calibStart = t;
      if (!this.calibFrom) this.calibFrom = t;
      this.virtual = virtual;
      this.anchor = virtual ? { x: me.mover.x, y: me.mover.y + ARM_WIDTHS * me.w } : { x: me.seen!.x, y: me.seen!.y };
    }
    if (me.seen) this.anchor = { x: this.anchor!.x + 0.2 * (me.seen.x - this.anchor!.x), y: this.anchor!.y + 0.2 * (me.seen.y - this.anchor!.y) };
    const g = this.anchor!.y - me.mover.y;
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
      this.smooth = g;
      this.scaleW = me.w;
      this.restY = { mover: me.mover.y, legs: me.legs, hands: me.seen?.y ?? null };
      return this.frame(true, 'Pronto! Começa', null, null);
    }
    return this.frame(true, 'Fica quieto em cima: a calibrar…', null, p);
  }

  /**
   * Quem começa logo a fazer reps nunca está parado, e a calibração recomeçava sempre: as primeiras reps perdiam-se.
   * Uma descida e subida completas, com as mãos (ou os pés) no mesmo sítio, mostram onde é o topo e já contam.
   * Só com os dois apoios à vista e quietos, para não apanhar quem ainda se está a pôr em posição.
   */
  private early(me: NonNullable<ReturnType<GapCounter['measure']>>, t: number): RepEvent {
    const s = this.spec, f = this.first;
    if (!me.seen?.both || !me.mover.both) {
      if (f && t - f.seen > 700) this.first = null;
      return null;
    }
    const raw = me.seen.y - me.mover.y;
    const begin = () => {
      const ok = raw / me.w >= s.minTop;
      this.first = ok ? { hi: raw, w: me.w, x: me.seen!.x, y: me.seen!.y, lo: raw, t0: t, seen: t, asym: 0, n: 0, g: raw, mover: me.mover.y, legs: me.legs } : null;
      return null;
    };
    if (!f || Math.hypot(me.seen.x - f.x, me.seen.y - f.y) > EARLY_DRIFT * f.w) return begin();
    f.seen = t;
    f.g += SMOOTH * (raw - f.g);
    if (f.g >= f.hi) Object.assign(f, { hi: f.g, w: me.w, mover: me.mover.y, legs: me.legs });
    const r = f.g / f.hi;
    if (r >= s.rest - 0.06 && f.lo / f.hi >= s.rest - 0.06) {
      Object.assign(f, { t0: t, asym: 0, n: 0 }); // ainda em cima
      return null;
    }
    f.lo = Math.min(f.lo, f.g);
    f.asym += me.asym;
    f.n++;
    const ms = t - f.t0;
    if (ms > GAP_MAX_REP_MS) return begin();
    if (r < s.rest) return null;
    if (f.lo / f.hi > s.peak || ms < GAP_MIN_REP_MS) return begin(); // não foi uma rep inteira
    this.top = f.hi;
    this.smooth = f.g;
    this.scaleW = f.w;
    this.virtual = false;
    this.anchor = { x: f.x, y: f.y };
    this.restY = { mover: f.mover, legs: f.legs, hands: f.y };
    this.first = null;
    return { type: 'rep', count: ++this.count, ...gapScore(f.lo / f.hi, s.peak, ms, f.asym / f.n, 0) };
  }

  /** Quanto falta para o fim da rep: 1 na posição de partida, spec.peak quando já conta. */
  private ratio(g: number) {
    const tv = this.spec.travel;
    if (!tv) return g / this.top!;
    return 1 - ((1 - this.spec.peak) * (this.top! - g)) / (tv * this.scaleW);
  }

  /** Por deslocamento: basta ficar quieto na posição de partida. O apoio, se se vir, ajuda. */
  private calibrateTravel(me: NonNullable<ReturnType<GapCounter['measure']>>, t: number): GapFrame {
    const s = this.spec;
    const g = (me.seen?.y ?? 0) - me.mover.y;
    // Sem o apoio à vista não se sabe se a posição está certa: só se exige quando ela faz falta (minTop).
    if (s.minTop > -Infinity && me.seen && g / me.w < s.minTop) {
      this.restCalib();
      return this.frame(true, s.setup, null, 0);
    }
    const seen = !!me.seen;
    const avg = this.calibSamples.length ? this.calibSamples.reduce((a, b) => a + b, 0) / this.calibSamples.length : g;
    if (!this.calibStart || seen === this.virtual || Math.abs(g - avg) > 0.12 * me.w) {
      this.calibSamples = [];
      this.calibStart = t;
      this.virtual = !seen;
    }
    this.calibSamples.push(g);
    this.anchor = me.seen ?? { x: me.mover.x, y: 0 };
    const p = Math.min(1, (t - this.calibStart) / CALIB_MS);
    if (p < 1) return this.frame(true, `${s.setup}. Fica quieto`, null, p);
    this.top = this.calibSamples.reduce((a, b) => a + b, 0) / this.calibSamples.length;
    this.smooth = g;
    this.scaleW = me.w;
    this.restY = { mover: me.mover.y, legs: me.legs, hands: null };
    return this.frame(true, 'Pronto! Começa', null, null);
  }

  private settle(me: NonNullable<ReturnType<GapCounter['measure']>>, g: number) {
    const k = 0.05;
    this.top! += k * (g - this.top!);
    this.scaleW += k * (me.w - this.scaleW);
    if (this.spec.travel) return void (this.top! += 0.05 * (g - this.top!));
    const near = me.seen && Math.hypot(me.seen.x - this.anchor!.x, me.seen.y - this.anchor!.y) / this.scaleW < ANCHOR_DRIFT;
    if (me.seen?.both && near && !this.virtual) {
      this.anchor!.x += k * (me.seen.x - this.anchor!.x);
      this.anchor!.y += k * (me.seen.y - this.anchor!.y);
    }
    const q = this.restY!;
    q.mover += k * (me.mover.y - q.mover);
    q.legs = me.legs === null ? q.legs : q.legs === null ? me.legs : q.legs + k * (me.legs - q.legs);
    q.hands = !me.seen ? q.hands : q.hands === null ? me.seen.y : q.hands + k * (me.seen.y - q.hands);
  }

  /** Quanto desceu o resto (pernas, mãos) em relação ao corpo: perto de 1 = mexeu-se tudo, não foi uma rep. */
  private together(me: NonNullable<ReturnType<GapCounter['measure']>>) {
    if (this.spec.travel) return 0; // o apoio ao vivo já desconta o telemóvel a mexer
    const q = this.restY!;
    const drop = me.mover.y - q.mover;
    if (drop <= 0) return 0;
    const parts: number[] = [];
    if (this.base === 'floor' && me.seen?.both && q.hands !== null) parts.push((me.seen.y - q.hands) / drop);
    if (this.base === 'floor' && me.legs !== null && q.legs !== null) parts.push((me.legs - q.legs) / drop);
    // Basta uma parte ter ficado quieta para ser o corpo a descer.
    return parts.length ? Math.min(...parts) : 0;
  }

  private finish(t: number): RepEvent {
    const ms = t - this.t0;
    const s = this.spec;
    if (this.shake > 0.8) return null;
    if (this.drift > ANCHOR_DRIFT) return { type: 'reject', msg: 'Mexeste os pés: não conta' };
    if (this.minR > s.peak) {
      // Mexidas pequenas não são tentativas.
      if (this.minR > s.rest - 0.08) return null;
      return { type: 'reject', msg: s.short ?? 'Desce mais' };
    }
    if (ms < GAP_MIN_REP_MS) return { type: 'reject', msg: 'Demasiado rápido' };
    return { type: 'rep', count: ++this.count, ...gapScore(this.minR, s.peak, ms, this.asym / this.frames, this.drift) };
  }

  private frame(visible: boolean, hint: string | null, event: RepEvent, calib: number | null = null): GapFrame {
    const r = this.top !== null && this.smooth !== null ? this.ratio(this.smooth) : 1;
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

const RAISE_MS = 1000;
/**
 * Mão no ar para começar sem ir ao telemóvel: uma só mão acima da cabeça durante um segundo. As duas no ar são
 * a barra ou um alongamento. Depois de disparar, só volta a contar quando a mão desce.
 */
export class HandRaise {
  private since = 0;
  private lost = 0;
  private spent = true; // começa por exigir a mão em baixo: não apanha um movimento que já vinha de trás
  aspect = 0.75;

  /** 0..1 enquanto a mão está no ar; 1 uma única vez, quando dispara. */
  update(lm: Landmark[] | null, t: number): number {
    const up = lm ? this.raised(lm) : null;
    // Um ou dois frames sem ver a mão não estragam o gesto.
    if (!up) {
      if (up === false) this.spent = false;
      if (this.since && (this.lost ||= t) && t - this.lost < 200) return Math.min(0.99, (t - this.since) / RAISE_MS);
      this.since = this.lost = 0;
      return 0;
    }
    this.lost = 0;
    if (this.spent) return 0;
    this.since ||= t;
    const p = (t - this.since) / RAISE_MS;
    if (p < 1) return p;
    this.spent = true;
    this.since = 0;
    return 1;
  }

  /** null = não dá para saber (cabeça ou ombros fora do ecrã). */
  private raised(lm: Landmark[]): boolean | null {
    const w = width(lm, 'shoulder', this.aspect), nose = lm[NOSE];
    if (!w || vis(nose) < MIN_VIS) return null;
    const shoulderY = (lm[11]!.y + lm[12]!.y) / 2;
    if (nose!.y >= shoulderY) return false; // deitado ou de cabeça para baixo
    const high = IDX.wrist.map((i) => vis(lm[i]) >= MIN_VIS && lm[i]!.y < nose!.y - (0.35 * w * this.aspect));
    return high[0] !== high[1];
  }
}

/** Trackers que contam repetições (os de isometria contam segundos). */
export const countsReps = (t: Tracker): t is RepCounter | GapCounter => !(t instanceof HoldTimer);
