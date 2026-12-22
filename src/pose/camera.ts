// Câmara + MediaPipe Pose Landmarker. Corre tudo no telemóvel (WASM/GPU), nada sai do dispositivo.
import { report } from '../ui/dom';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark } from './engine';
import { modelUrl } from './model';

let cached: { model: string; lm: Promise<PoseLandmarker> } | null = null;

async function create(model: 'lite' | 'full'): Promise<PoseLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(new URL('mediapipe', document.baseURI).href);
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: modelUrl(model), delegate },
    runningMode: 'VIDEO' as const,
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    return await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
  } catch {
    return PoseLandmarker.createFromOptions(fileset, opts('CPU'));
  }
}

/** Pose simulada, só nos testes do browser. */
const mock = (globalThis as unknown as { __bombadoPoseMock?: PoseLandmarker }).__bombadoPoseMock;

/** Carrega o modelo uma vez e reutiliza entre sessões. */
export function getLandmarker(model: 'lite' | 'full') {
  if (mock) return Promise.resolve(mock);
  if (cached?.model !== model) {
    void cached?.lm.then((l) => l.close());
    cached = { model, lm: create(model) };
    cached.lm.catch(() => (cached = null));
  }
  return cached.lm;
}

export type FrameCb = (lm: Landmark[] | null, t: number) => void;

export class PoseCamera {
  facing: 'user' | 'environment' = 'user';
  private stream: MediaStream | null = null;
  private running = false;
  private gen = 0;
  private cb: FrameCb | null = null;
  private fails = 0;
  /** Chamado quando a deteção falha muitas vezes seguidas. */
  onFail: (() => void) | null = null;
  /** A câmara foi desligada pelo sistema (ex.: a app foi para trás). */
  get dead() {
    return !this.stream || this.stream.getTracks().some((t) => t.readyState === 'ended');
  }
  private lastTs = -1;

  constructor(readonly video: HTMLVideoElement, private readonly detector: PoseLandmarker) {}

  async open(facing = this.facing) {
    const cb = this.cb;
    this.close();
    const gen = this.gen;
    this.facing = facing;
    this.cb = cb; // se falhar a abrir, a próxima tentativa continua a contar
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    });
    if (gen !== this.gen) {
      // Saiu-se do treino enquanto a câmara abria: não a deixa ligada.
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();
    if (cb && gen === this.gen) this.start(cb); // trocar de câmara não para a deteção
  }

  start(cb: FrameCb) {
    this.running = true;
    this.cb = cb;
    const gen = this.gen;
    const v = this.video as HTMLVideoElement & {
      requestVideoFrameCallback?: (f: () => void) => number;
    };
    const schedule = () => {
      if (!this.running || gen !== this.gen) return;
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step);
      else requestAnimationFrame(step);
    };
    const step = () => {
      if (!this.running || gen !== this.gen) return;
      const t = performance.now();
      // O MediaPipe exige timestamps estritamente crescentes.
      if (v.readyState >= 2 && t > this.lastTs) {
        this.lastTs = t;
        // Um frame que falhe não pode parar a contagem.
        try {
          const res = this.detector.detectForVideo(v, t);
          cb((res.landmarks[0] as Landmark[] | undefined) ?? null, t);
          this.fails = 0;
        } catch (e) {
          if (++this.fails === 1) report('frame', e);
          if (this.fails === 30) this.onFail?.();
        }
      }
      schedule();
    };
    schedule();
  }

  stop() {
    this.running = false;
  }

  close() {
    this.stop();
    this.gen++;
    this.cb = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}

const CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

/** Desenha o esqueleto detetado por cima do vídeo. */
export function drawSkeleton(c: HTMLCanvasElement, lm: Landmark[] | null, color: string) {
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  if (!lm) return;
  const W = c.width, H = c.height;
  g.lineWidth = Math.max(3, W / 160);
  g.lineCap = 'round';
  g.strokeStyle = color;
  g.fillStyle = color;
  g.beginPath();
  for (const [a, b] of CONNECTIONS) {
    const p = lm[a], q = lm[b];
    if (!p || !q || (p.visibility ?? 1) < 0.5 || (q.visibility ?? 1) < 0.5) continue;
    g.moveTo(p.x * W, p.y * H);
    g.lineTo(q.x * W, q.y * H);
  }
  g.stroke();
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const p = lm[i];
    if (!p || (p.visibility ?? 1) < 0.5) continue;
    g.beginPath();
    g.arc(p.x * W, p.y * H, g.lineWidth * 1.3, 0, Math.PI * 2);
    g.fill();
  }
}
