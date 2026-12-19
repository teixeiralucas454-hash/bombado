// Avaliação do físico a partir de uma foto de frente, 100% no telemóvel.
// Usa o MediaPipe Pose com máscara de segmentação para medir a silhueta:
// ombros vs cintura (V-taper), braço e coxa relativos à cintura e inclinações (postura).
// Não mede massa muscular com precisão: serve para ver tendências e decidir onde pôr mais volume.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark } from './engine';

export interface Measures {
  vtaper: number;
  arm: number | null;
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
      baseOptions: { modelAssetPath: new URL('models/pose_full.task', document.baseURI).href, delegate },
      runningMode: 'IMAGE' as const,
      numPoses: 1,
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

export class PhysiqueError extends Error {}

export async function analyzePhysique(img: HTMLCanvasElement): Promise<Measures> {
  const det = await getImageLandmarker();
  const res = det.detect(img);
  const lm = res.landmarks[0] as Landmark[] | undefined;
  const maskObj = res.segmentationMasks?.[0];
  if (!lm || !maskObj) {
    maskObj?.close();
    throw new PhysiqueError('Não encontrei o corpo na foto. Fica de frente, corpo inteiro, boa luz.');
  }
  const W = maskObj.width, H = maskObj.height;
  const mask = maskObj.getAsFloat32Array().slice();
  maskObj.close();

  const need = [11, 12, 13, 14, 23, 24, 25, 26];
  if (need.some((i) => (lm[i]?.visibility ?? 0) < 0.5))
    throw new PhysiqueError('Preciso de ver ombros, cotovelos, anca e joelhos. Afasta-te mais da câmara.');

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

  const sL = P(11), sR = P(12), hL = P(23), hR = P(24);
  const sh = { x: (sL.x + sR.x) / 2, y: (sL.y + sR.y) / 2 };
  const hp = { x: (hL.x + hR.x) / 2, y: (hL.y + hR.y) / 2 };
  const torso = hp.y - sh.y;
  if (torso < H * 0.08) throw new PhysiqueError('Foto demasiado afastada ou de lado. Fica de frente e mais perto.');

  // Ombros: um pouco abaixo do acrómio, onde está o deltoide.
  const shoulderY = sh.y + torso * 0.1;
  const shoulder = run(sh.x + (hp.x - sh.x) * 0.1, shoulderY, 1, 0);
  // Cintura: a parte mais estreita entre 55% e 92% do tronco.
  let waist: ReturnType<typeof run> = null;
  for (let k = 0.55; k <= 0.92; k += 0.01) {
    const y = sh.y + torso * k;
    const r = run(sh.x + (hp.x - sh.x) * k, y, 1, 0);
    if (r && (!waist || r.w < waist.w)) waist = r;
  }
  if (!shoulder || !waist) throw new PhysiqueError('Não consegui medir a silhueta. Usa um fundo liso e roupa justa ou tronco nu.');

  /** Espessura de um membro a meio do segmento a→b, medida na perpendicular. */
  const limb = (a: number, b: number) => {
    const p = P(a), q = P(b);
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const r = run((p.x + q.x) / 2, (p.y + q.y) / 2, -(q.y - p.y) / len, (q.x - p.x) / len);
    // Se colou ao tronco ou à outra perna, a medida não é fiável.
    return r && r.w < waist!.w * 0.75 ? r : null;
  };
  const arms = [limb(11, 13), limb(12, 14)].filter((r): r is NonNullable<typeof r> => !!r);
  const thighs = [limb(23, 25), limb(24, 26)].filter((r): r is NonNullable<typeof r> => !!r);
  const avg = (rs: { w: number }[]) => (rs.length ? rs.reduce((s, r) => s + r.w, 0) / rs.length : null);
  const armW = avg(arms), thighW = avg(thighs);

  const tilt = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.abs((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 180;
  const fixTilt = (t: number) => Math.min(t, 180 - t);

  // Pré-visualização com as linhas medidas.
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
  line(shoulder, '#c6ff3d');
  line(waist, '#ff6b3d');
  arms.forEach((r) => line(r, '#3db8ff'));
  thighs.forEach((r) => line(r, '#ffd23d'));

  return {
    vtaper: shoulder.w / waist.w,
    arm: armW && armW / waist.w,
    thigh: thighW && thighW / waist.w,
    shoulderTilt: fixTilt(tilt(sL, sR)),
    hipTilt: fixTilt(tilt(hL, hR)),
    preview: img.toDataURL('image/jpeg', 0.8),
  };
}

// ---------- interpretação ----------
/** Referências aproximadas para homens (medidas de silhueta de frente). */
export const REF = {
  vtaper: { avg: 1.35, good: 1.5 },
  arm: { avg: 0.3, good: 0.37 },
  thigh: { avg: 0.5, good: 0.58 },
};

export interface Focus {
  slots: string[];
  label: string;
  why: string;
}

/** Decide onde pôr mais volume: o ponto mais atrasado em relação à referência. */
export function chooseFocus(m: Pick<Measures, 'vtaper' | 'arm' | 'thigh'>): Focus[] {
  const scores: (Focus & { s: number })[] = [
    { s: m.vtaper / REF.vtaper.good, slots: ['pull-main', 'push-vert'], label: 'Costas largas e ombros', why: 'Aumentar a largura dos ombros e dorsais melhora o V-taper (ombros largos, cintura fina).' },
  ];
  if (m.arm !== null) scores.push({ s: m.arm / REF.arm.good, slots: ['dips', 'db-curl'], label: 'Braços', why: 'Braços abaixo da proporção do resto do corpo.' });
  if (m.thigh !== null) scores.push({ s: m.thigh / REF.thigh.good, slots: ['legs-main', 'goblet'], label: 'Pernas', why: 'Pernas abaixo da proporção do tronco.' });
  scores.sort((a, b) => a.s - b.s);
  // Sempre o mais atrasado; o segundo só se também estiver claramente abaixo.
  return scores.filter((f, i) => i === 0 || f.s < 0.85).slice(0, 2).map(({ s: _s, ...f }) => f);
}
