// Avaliação do físico a partir de uma foto de frente, 100% no telemóvel.
// Usa o MediaPipe Pose com máscara de segmentação para medir a silhueta:
// ombros vs cintura (V-taper), braço e coxa relativos à cintura e inclinações (postura).
// Não mede massa muscular com precisão: serve para ver tendências e decidir onde pôr mais volume.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { modelUrl } from './model';
import type { Landmark } from './engine';

export type PhotoPart = 'upper' | 'lower';

export interface Measures {
  /** Ombros / cintura (só na foto de cima). */
  vtaper: number | null;
  /** Braço / cintura (foto de cima). */
  arm: number | null;
  /** Coxa / anca (foto de baixo). */
  thigh: number | null;
  shoulderTilt: number;
  hipTilt: number;
  /** Imagem com as linhas de medida desenhadas, para mostrar ao utilizador. */
  preview: string;
}

let imageLm: Promise<PoseLandmarker> | null = null;
function getImageLandmarker() {
  imageLm ??= (async () => {
    const fileset = await FilesetResolver.forVisionTasks(new URL('mediapipe', document.baseURI).href);
    const opts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: modelUrl('full'), delegate },
      runningMode: 'IMAGE' as const,
      numPoses: 1,
      minPoseDetectionConfidence: 0.3,
      minPosePresenceConfidence: 0.3,
      outputSegmentationMasks: true,
    });
    try {
      return await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
    } catch {
      return PoseLandmarker.createFromOptions(fileset, opts('CPU'));
    }
  })();
  imageLm.catch(() => (imageLm = null));
  return imageLm;
}

/** Reduz a foto (mais rápido e menos memória) e devolve um canvas. */
export async function loadImage(file: Blob, max = 1024): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

/** Cópia com o contraste esticado: ajuda a encontrar o corpo com pouca luz. */
export function boost(img: HTMLCanvasElement) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) hist[(px[i]! * 77 + px[i + 1]! * 150 + px[i + 2]! * 29) >> 8]!++;
  const n = px.length / 4;
  let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]!) < n * 0.01; lo++);
  acc = 0;
  for (; hi > 0 && (acc += hist[hi]!) < n * 0.01; hi--);
  const k = hi > lo + 10 ? 255 / (hi - lo) : 1;
  for (let i = 0; i < px.length; i += 4) for (let j = 0; j < 3; j++) px[i + j] = Math.max(0, Math.min(255, (px[i + j]! - lo) * k));
  g.putImageData(d, 0, 0);
  return c;
}

export class PhysiqueError extends Error {}

const VIS = 0.3;

/**
 * Foto de cima (cintura para cima): ombros, cintura e braços.
 * Foto de baixo (cintura para baixo): anca e coxas.
 * Funciona perto da câmara: o que falta na foto é estimado pelos pontos que o modelo prevê.
 */
export async function analyzePhysique(img: HTMLCanvasElement, part: PhotoPart = 'upper'): Promise<Measures> {
  const det = await getImageLandmarker();
  let res = det.detect(img);
  if (!res.landmarks[0]) {
    res.segmentationMasks?.forEach((m) => m.close());
    res = det.detect(boost(img));
  }
  const lm = res.landmarks[0] as Landmark[] | undefined;
  const maskObj = res.segmentationMasks?.[0];
  if (!lm || !maskObj) {
    maskObj?.close();
    throw new PhysiqueError('Não encontrei o corpo. Tenta com mais luz à tua frente (não atrás) e o telemóvel a 1 a 1,5 m.');
  }
  const W = maskObj.width, H = maskObj.height;
  const mask = maskObj.getAsFloat32Array().slice();
  maskObj.close();
  const vis = (i: number) => (lm[i]?.visibility ?? 0) >= VIS;
  const P = (i: number) => ({ x: lm[i]!.x * W, y: lm[i]!.y * H });
  const at = (x: number, y: number) => {
    const xi = Math.round(x), yi = Math.round(y);
    return xi >= 0 && yi >= 0 && xi < W && yi < H && mask[yi * W + xi]! > 0.5;
  };
  /** Largura da silhueta ao longo da direção (dx,dy) que passa por (x,y). */
  const run = (x: number, y: number, dx: number, dy: number) => {
    if (!at(x, y)) return null;
    let a = 0, b = 0;
    while (at(x - dx * (a + 1), y - dy * (a + 1)) && a < W) a++;
    while (at(x + dx * (b + 1), y + dy * (b + 1)) && b < W) b++;
    return { w: a + b + 1, x1: x - dx * a, y1: y - dy * a, x2: x + dx * b, y2: y + dy * b };
  };
  /** Espessura de um membro a meio do segmento a→b, medida na perpendicular. */
  const limb = (a: number, b: number, max: number) => {
    const p = P(a), q = P(b);
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const r = run((p.x + q.x) / 2, (p.y + q.y) / 2, -(q.y - p.y) / len, (q.x - p.x) / len);
    return r && r.w < max ? r : null; // colado ao tronco ou à outra perna: não é fiável
  };
  const avg = (rs: { w: number }[]) => (rs.length ? rs.reduce((s, r) => s + r.w, 0) / rs.length : null);
  const tilt = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const t = Math.abs((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 180;
    return Math.min(t, 180 - t);
  };
  const g = img.getContext('2d')!;
  g.lineWidth = Math.max(3, W / 200);
  g.lineCap = 'round';
  const line = (r: { x1: number; y1: number; x2: number; y2: number } | null, color: string) => {
    if (!r) return;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo((r.x1 / W) * img.width, (r.y1 / H) * img.height);
    g.lineTo((r.x2 / W) * img.width, (r.y2 / H) * img.height);
    g.stroke();
  };

  if (part === 'upper') {
    if (!vis(11) || !vis(12)) throw new PhysiqueError('Não vejo bem os dois ombros. Fica de frente, braços um pouco afastados do corpo.');
    const sL = P(11), sR = P(12);
    const sh = { x: (sL.x + sR.x) / 2, y: (sL.y + sR.y) / 2 };
    // A anca pode estar fora da foto: o modelo prevê-a na mesma. Usa o tronco até onde a foto chega.
    const hp = { x: (P(23).x + P(24).x) / 2, y: (P(23).y + P(24).y) / 2 };
    const shoulderW = Math.hypot(sR.x - sL.x, sR.y - sL.y);
    const torso = Math.max(hp.y - sh.y, shoulderW * 1.2);
    const shoulder = run(sh.x + (hp.x - sh.x) * 0.1, sh.y + torso * 0.1, 1, 0);
    let waist: ReturnType<typeof run> = null;
    for (let k = 0.55; k <= 0.95; k += 0.01) {
      const y = sh.y + torso * k;
      if (y > H - 3) break;
      const r = run(sh.x + (hp.x - sh.x) * k, y, 1, 0);
      if (r && r.w > shoulderW * 0.5 && (!waist || r.w < waist.w)) waist = r;
    }
    if (!shoulder || !waist) throw new PhysiqueError('Preciso da foto até à cintura (umbigo incluído) e de um fundo mais liso atrás de ti.');
    const arms = [vis(13) ? limb(11, 13, waist.w * 0.75) : null, vis(14) ? limb(12, 14, waist.w * 0.75) : null].filter((r): r is NonNullable<typeof r> => !!r);
    line(shoulder, '#c6ff3d');
    line(waist, '#ff6b3d');
    arms.forEach((r) => line(r, '#3db8ff'));
    const armW = avg(arms);
    return { vtaper: shoulder.w / waist.w, arm: armW && armW / waist.w, thigh: null, shoulderTilt: tilt(sL, sR), hipTilt: 0, preview: img.toDataURL('image/jpeg', 0.8) };
  }

  if (!vis(23) || !vis(24)) throw new PhysiqueError('Não vejo bem a anca. Fica de frente, pés à largura dos ombros.');
  const hL = P(23), hR = P(24);
  const hipY = Math.max(2, (hL.y + hR.y) / 2);
  const hip = run((hL.x + hR.x) / 2, hipY, 1, 0);
  if (!hip) throw new PhysiqueError('Não consegui medir a anca. Usa calções ou roupa justa e um fundo liso.');
  const thighs = [vis(25) ? limb(23, 25, hip.w * 0.75) : null, vis(26) ? limb(24, 26, hip.w * 0.75) : null].filter((r): r is NonNullable<typeof r> => !!r);
  if (!thighs.length) throw new PhysiqueError('Preciso de ver os joelhos, com as pernas um pouco afastadas.');
  line(hip, '#ff6b3d');
  thighs.forEach((r) => line(r, '#ffd23d'));
  return { vtaper: null, arm: null, thigh: avg(thighs)! / hip.w, shoulderTilt: 0, hipTilt: tilt(hL, hR), preview: img.toDataURL('image/jpeg', 0.8) };
}

// ---------- interpretação ----------
/** Referências aproximadas para homens (medidas de silhueta de frente). */
export const REF = {
  vtaper: { avg: 1.35, good: 1.5 },
  arm: { avg: 0.3, good: 0.37 },
  /** Coxa / anca (foto de baixo). */
  thigh: { avg: 0.45, good: 0.52 },
};

export interface Focus {
  slots: string[];
  label: string;
  why: string;
}

/** Decide onde pôr mais volume: o ponto mais atrasado em relação à referência. */
export function chooseFocus(m: Pick<Measures, 'vtaper' | 'arm' | 'thigh'>): Focus[] {
  const scores: (Focus & { s: number })[] = [];
  if (m.vtaper !== null) scores.push({ s: m.vtaper / REF.vtaper.good, slots: ['pull-main', 'push-vert'], label: 'Costas largas e ombros', why: 'Aumentar a largura dos ombros e dorsais melhora o V-taper (ombros largos, cintura fina).' });
  if (m.arm !== null) scores.push({ s: m.arm / REF.arm.good, slots: ['dips', 'db-curl'], label: 'Braços', why: 'Braços abaixo da proporção do resto do corpo.' });
  if (m.thigh !== null) scores.push({ s: m.thigh / REF.thigh.good, slots: ['legs-main', 'goblet'], label: 'Pernas', why: 'Pernas abaixo da proporção do tronco.' });
  scores.sort((a, b) => a.s - b.s);
  // Sempre o mais atrasado; o segundo só se também estiver claramente abaixo.
  return scores.filter((f, i) => i === 0 || f.s < 0.85).slice(0, 2).map(({ s: _s, ...f }) => f);
}
