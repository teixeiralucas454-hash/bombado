// Cartão de treino em imagem para partilhar (Instagram, WhatsApp…). Desenhado em canvas, sem servidor.
import { shareFile } from './pwa';

interface Card { title: string; sub: string; xp: number; reps: number; streak: number; level: number; rank: string; grade: string | null; color: string; ink: string }

export async function shareCard(c: Card) {
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d')!;
  x.fillStyle = c.color;
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#0003';
  for (const [r, w] of [[70, 14], [190, 14], [420, 18]] as const) {
    x.lineWidth = w;
    x.beginPath();
    x.arc(W - 40, 330, r, 0, Math.PI * 2);
    x.stroke();
  }

  const font = (w: number, s: number) => `${w} ${s}px 'Barlow Condensed', system-ui, sans-serif`;
  x.textAlign = 'left';
  x.fillStyle = c.ink;
  x.font = font(800, 54);
  x.fillText('Bombado', 80, 130);
  x.fillStyle = c.ink;
  x.font = font(800, 96);
  x.fillText(c.title, 80, 300);
  x.fillStyle = c.ink;
  x.font = font(600, 44);
  x.fillText(c.sub, 80, 370);

  x.fillStyle = c.ink;
  x.font = font(800, 260);
  x.fillText(`+${c.xp}`, 70, 680);
  x.font = font(800, 64);
  x.fillText('XP', 80, 760);

  const stats: [string, string][] = [
    [String(c.reps), 'reps verificadas'],
    [String(c.streak), 'dias seguidos'],
    [String(c.level), c.rank],
  ];
  if (c.grade) stats.push([c.grade, 'nota de técnica']);
  stats.forEach(([v, l], i) => {
    const bx = 80 + (i % 2) * 470, by = 860 + Math.floor(i / 2) * 210;
    x.fillStyle = '#0002';
    x.beginPath();
    x.roundRect(bx, by, 440, 180, 36);
    x.fill();
    x.fillStyle = c.ink;
    x.font = font(800, 80);
    x.fillText(v, bx + 36, by + 100);
    x.fillStyle = c.ink;
    x.font = font(600, 34);
    x.fillText(l, bx + 36, by + 150);
  });
  x.fillStyle = c.ink;
  x.font = font(600, 32);
  x.fillText('Reps contadas pela câmara: só contam as bem feitas.', 80, H - 70);

  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'));
  if (blob) await shareFile(new File([blob], 'treino-bombado.png', { type: 'image/png' }));
}
