// Cartão de treino em imagem para partilhar (Instagram, WhatsApp…). Desenhado em canvas, sem servidor.
import { shareFile } from './pwa';

interface Card { title: string; sub: string; xp: number; reps: number; streak: number; level: number; rank: string; grade: string | null }

export async function shareCard(c: Card) {
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d')!;
  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0b0d10');
  bg.addColorStop(1, '#1b2a0b');
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#c6ff3d';
  x.globalAlpha = 0.08;
  x.beginPath();
  x.arc(W * 0.85, H * 0.15, 420, 0, Math.PI * 2);
  x.fill();
  x.globalAlpha = 1;

  const font = (w: number, s: number) => `${w} ${s}px system-ui, -apple-system, Segoe UI, sans-serif`;
  x.textAlign = 'left';
  x.fillStyle = '#c6ff3d';
  x.font = font(900, 54);
  x.fillText('💪 BOMBADO', 80, 130);
  x.fillStyle = '#f2f5f8';
  x.font = font(900, 96);
  x.fillText(c.title, 80, 300);
  x.fillStyle = '#8b95a3';
  x.font = font(500, 44);
  x.fillText(c.sub, 80, 370);

  x.fillStyle = '#c6ff3d';
  x.font = font(900, 260);
  x.fillText(`+${c.xp}`, 70, 680);
  x.font = font(800, 64);
  x.fillText('XP', 80, 760);

  const stats: [string, string][] = [
    [String(c.reps), 'reps verificadas'],
    [`🔥 ${c.streak}`, 'dias seguidos'],
    [String(c.level), c.rank],
  ];
  if (c.grade) stats.push([c.grade, 'nota de técnica']);
  stats.forEach(([v, l], i) => {
    const bx = 80 + (i % 2) * 470, by = 860 + Math.floor(i / 2) * 210;
    x.fillStyle = '#161b22';
    x.beginPath();
    x.roundRect(bx, by, 440, 180, 36);
    x.fill();
    x.fillStyle = '#f2f5f8';
    x.font = font(900, 80);
    x.fillText(v, bx + 36, by + 100);
    x.fillStyle = '#8b95a3';
    x.font = font(500, 34);
    x.fillText(l, bx + 36, by + 150);
  });
  x.fillStyle = '#8b95a3';
  x.font = font(500, 32);
  x.fillText('Reps contadas pela câmara: só contam as bem feitas.', 80, H - 70);

  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'));
  if (blob) await shareFile(new File([blob], 'treino-bombado.png', { type: 'image/png' }));
}
