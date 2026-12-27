// Vídeo com as fotos mensais do corpo. É feito aqui no telemóvel e só sai se o Lucas o partilhar.
import { getPhoto } from '../photos';
import type { PhysiqueLog } from '../types';
import { $, modal, report, toast } from './dom';
import { shareFile } from './pwa';

const W = 720, H = 1280, HOLD = 1300, FADE = 450;

/** Uma foto por mês (a última de cada um). Com menos de dois meses, entram todas. */
export function monthly(shots: PhysiqueLog[]) {
  const by = new Map(shots.map((l) => [l.date.slice(0, 7), l]));
  return by.size > 1 ? [...by.values()] : shots;
}

const format = () => ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
export const canFilm = () => typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && !!format();

async function film(shots: PhysiqueLog[], stop: () => boolean, onProgress: (p: number) => void) {
  const frames: { img: HTMLImageElement; label: string }[] = [];
  for (const l of shots) {
    const src = await getPhoto(l.photoId);
    if (!src) continue; // tirada noutro telemóvel
    const img = new Image();
    img.src = src;
    await img.decode();
    frames.push({ img, label: new Date(l.date).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' }) });
  }
  if (frames.length < 2) throw new Error('São precisas pelo menos duas fotos neste telemóvel');
  await document.fonts.load("800 64px 'Barlow Condensed'").catch(() => {});
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = W;
  c.height = H;
  const draw = (f: (typeof frames)[number], alpha: number) => {
    const k = Math.max(W / f.img.width, H / f.img.height), w = f.img.width * k, h = f.img.height * k;
    x.globalAlpha = alpha;
    x.drawImage(f.img, (W - w) / 2, (H - h) / 2, w, h);
    x.fillStyle = '#1c1e22';
    x.fillRect(0, H - 130, W, 130);
    x.fillStyle = '#f4f2ed';
    x.font = "800 64px 'Barlow Condensed', sans-serif";
    x.textAlign = 'center';
    x.fillText(f.label[0]!.toUpperCase() + f.label.slice(1), W / 2, H - 45);
    x.globalAlpha = 1;
  };
  draw(frames[0]!, 1);
  const type = format()!, chunks: Blob[] = [];
  const stream = c.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const ended = new Promise<void>((ok, ko) => {
    rec.onstop = () => ok();
    rec.onerror = () => ko(new Error('O telemóvel não conseguiu gravar o vídeo'));
  });
  rec.start();
  const total = frames.length * HOLD + 700, t0 = performance.now(); // a última fica um pouco mais
  const whole = await new Promise<boolean>((res) => {
    const step = (now: number) => {
      if (stop() || document.hidden) return res(false);
      const t = Math.max(0, now - t0), i = Math.min(frames.length - 1, Math.floor(t / HOLD)), into = t - i * HOLD;
      draw(frames[i]!, 1);
      if (i + 1 < frames.length && into > HOLD - FADE) draw(frames[i + 1]!, (into - HOLD + FADE) / FADE);
      onProgress(Math.min(1, t / total));
      if (t >= total) return res(true);
      requestAnimationFrame(step);
    };
    const hid = () => document.hidden && res(false); // com a app atrás não há fotogramas
    document.addEventListener('visibilitychange', hid, { once: true });
    requestAnimationFrame(step);
  });
  rec.stop();
  await ended;
  stream.getTracks().forEach((t) => t.stop());
  const mime = type.split(';')[0]!;
  return whole ? new File(chunks, `bombado-evolucao.${mime.endsWith('mp4') ? 'mp4' : 'webm'}`, { type: mime }) : null;
}

export async function videoSheet(shots: PhysiqueLog[]) {
  let closed = false, url = '';
  const m = modal('<h2>A fazer o vídeo</h2><p class="muted">Deixa este ecrã aberto uns segundos.</p><div class="qbar"><i id="vdBar" style="width:0"></i></div><button class="btn text" data-close>Cancelar</button>', () => {
    closed = true;
    if (url) URL.revokeObjectURL(url);
  });
  try {
    const file = await film(monthly(shots), () => closed, (p) => ($('#vdBar', m.el).style.width = `${Math.round(p * 100)}%`));
    if (closed) return;
    if (!file) {
      m.close();
      return toast('O vídeo parou porque saíste da app. Tenta outra vez.', 3500);
    }
    url = URL.createObjectURL(file);
    $('.modal-card', m.el).innerHTML = `<h2>O teu vídeo</h2><video class="bodyvid" src="${url}" controls playsinline muted loop></video><p class="small muted">Não fica guardado na app. Só sai do telemóvel se o partilhares.</p><button class="btn primary" id="vdShare">Guardar ou partilhar</button><button class="btn text" data-close>Fechar</button>`;
    $('#vdShare', m.el).onclick = () => void shareFile(file).catch((e) => report('partilhar vídeo', e));
  } catch (e) {
    report('vídeo do corpo', e);
    if (!closed) m.close();
    toast((e as Error).message, 3500);
  }
}
