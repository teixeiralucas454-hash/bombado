// Retrospetiva em ecrãs: toca à direita para avançar, à esquerda para voltar, ou passa com o dedo.
import { EX } from '../data/exercises';
import { dayKey } from '../data/plan';
import { periodName, recap, worth, type Recap } from '../game/recap';
import { fmtHours } from '../game/sleep';
import { state } from '../store';
import { app, bind, countUp, fmtTime, toast } from './dom';
import { icon } from './icons';
import { dec } from './shell';

const SEEN = 'bombado.recap';
const val = (ex: string, n: number) => (EX[ex]!.detect.kind === 'hold' ? fmtTime(n) : String(n));
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const hours = (min: number) => (min < 60 ? `${min} min` : `${dec(min / 60)} h`);

interface Slide { cls: string; top: string; big: string; n?: number; text: string; extra?: string }

/** Os dias do período, um quadrado por dia, com os de treino cheios. */
function grid(r: Recap) {
  const [y, m] = r.period.split('-').map(Number) as [number, number | undefined];
  const d = new Date(y, m ? m - 1 : 0, 1, 12), end = m ? new Date(y, m, 1) : new Date(y + 1, 0, 1), out: string[] = [];
  for (; d < end; d.setDate(d.getDate() + 1)) out.push(`<i class="${r.active.has(dayKey(d)) ? 'on' : ''}"></i>`);
  return `<div class="rc-days ${m ? '' : 'year'}" aria-hidden="true">${out.join('')}</div>`;
}

function slides(r: Recap): Slide[] {
  const year = r.period.length === 4, name = periodName(r.period), what = year ? 'ano' : 'mês';
  const out: Slide[] = [{ cls: '', top: 'A tua retrospetiva', big: name, text: `O que fizeste neste ${what}, em menos de um minuto.` }];
  if (r.days) {
    const d = r.days - r.daysBefore;
    out.push({ cls: 'k-push', top: 'Dias de treino', big: String(r.days), n: r.days, extra: grid(r),
      text: `${r.run > 1 ? `O máximo seguido foi de ${r.run} dias. ` : ''}${r.daysBefore && d ? (d > 0 ? `Mais ${d} do que no ${what} anterior.` : `Menos ${-d} do que no ${what} anterior.`) : r.gym ? `${many(r.workouts, 'treino', 'treinos')} em casa e ${many(r.gym, 'ida', 'idas')} ao ginásio.` : ''}` });
  }
  if (r.reps) out.push({ cls: 'k-pull', top: 'Repetições', big: String(r.reps), n: r.reps, text: r.top ? `O que mais fizeste: ${EX[r.top.ex]!.name.toLowerCase()}, ${r.top.n} vezes.` : '' });
  if (r.up) out.push({ cls: 'k-full', top: 'Onde mais subiste', big: `${val(r.up.ex, r.up.from)} → ${val(r.up.ex, r.up.to)}`, text: `${EX[r.up.ex]!.name}, numa só série.` });
  if (r.muscles.length) out.push({ cls: 'k-legs', top: 'Músculo do ' + what, big: r.muscles[0]!.muscle, text: `${dec(r.muscles[0]!.sets)} séries.${r.muscles.length > 1 ? ` A seguir: ${r.muscles.slice(1).map((x) => x.muscle.toLowerCase()).join(' e ')}.` : ''}` });
  if (r.earned) out.push({ cls: '', top: 'Reels pagos com treino', big: hours(r.earned), text: r.seen ? `Viste ${hours(r.seen)}.` : 'Ganhos com treinos e ginásio.' });
  if (r.sleep) out.push({ cls: 'k-pull', top: 'Sono', big: fmtHours(Math.round(r.sleep.avg * 4) / 4), text: `A média de ${r.sleep.n} noites registadas.${r.sleep.avg < 7 ? ' Com 7 a 9 h recuperas melhor.' : ''}` });
  if (r.kg) {
    const d = Math.round((r.kg.to - r.kg.from) * 10) / 10;
    out.push({ cls: 'k-push', top: 'Peso', big: `${d > 0 ? '+' : d < 0 ? '−' : ''}${dec(Math.abs(d))} kg`, text: `De ${dec(r.kg.from)} para ${dec(r.kg.to)} kg.` });
  }
  return out;
}

export function recapScreen(p: string) {
  const back = () => location.replace('#/progress');
  if (!/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(p)) return back();
  const r = recap(state, p);
  if (!worth(r)) {
    toast('Ainda não há treinos nesse período');
    return back();
  }
  try {
    localStorage.setItem(SEEN, p);
  } catch { /* sem espaço: volta a oferecer-se */ }
  const list = slides(r), total = list.length + 1;
  let at = 0;
  const draw = () => {
    const s = list[at], end = !s;
    app.innerHTML = `<main class="recap ${s?.cls ?? ''}">
      <div class="rc-bar" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</div>
      <button class="icon rc-x" data-action="close" aria-label="Fechar">${icon('close', 22)}</button>
      <button class="rc-side" data-action="prev" aria-label="Anterior" ${at ? '' : 'disabled'}></button><button class="rc-side next" data-action="next" aria-label="Seguinte" ${end ? 'disabled' : ''}></button>
      ${s ? `<section aria-live="polite"><p class="rc-top">${s.top}</p><h1 class="${s.big.length > 6 ? 'long' : ''}">${s.big}</h1><p>${s.text}</p>${s.extra ?? ''}</section>`
        : `<section class="rc-end"><p class="rc-top">Em resumo</p><h1 class="long">${periodName(p)}</h1><dl>${facts(r).map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <button class="btn primary" data-action="share">Partilhar imagem</button><button class="btn text" data-action="again">Ver outra vez</button></section>`}</main>`;
    const h = app.querySelector<HTMLElement>('.recap h1');
    if (h && s?.n && !matchMedia('(prefers-reduced-motion: reduce)').matches) countUp(h, 0, s.n, 700);
  };
  const go = (d: number) => {
    const n = Math.max(0, Math.min(total - 1, at + d));
    if (n === at) return;
    at = n;
    draw();
  };
  draw();
  bind(app, { close: back, next: () => go(1), prev: () => go(-1), again: () => go(-total), share: () => shareRecap(r) });
  let x0 = 0;
  const main = app;
  main.ontouchstart = (e) => (x0 = e.touches[0]!.clientX);
  main.ontouchend = (e) => {
    if (!app.querySelector('.recap')) return void (main.ontouchstart = main.ontouchend = null);
    const d = e.changedTouches[0]!.clientX - x0;
    if (Math.abs(d) < 50) return;
    e.preventDefault(); // senão contava também como toque
    go(d < 0 ? 1 : -1);
  };
}

/** O peso e o sono ficam de fora: esta lista é a que vai na imagem. */
const facts = (r: Recap): [string, string][] => [
  [String(r.days), r.days === 1 ? 'dia de treino' : 'dias de treino'],
  [String(r.reps), 'repetições'],
  ...(r.up ? [[`${val(r.up.ex, r.up.from)} → ${val(r.up.ex, r.up.to)}`, EX[r.up.ex]!.name.toLowerCase()] as [string, string]] : []),
  ...(r.muscles.length ? [[r.muscles[0]!.muscle, 'músculo mais treinado'] as [string, string]] : []),
];

async function shareRecap(r: Recap) {
  const W = 1080, H = 1920, cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d')!, font = (w: number, s: number) => (x.font = `${w} ${s}px 'Barlow Condensed', system-ui, sans-serif`);
  x.fillStyle = '#1c1e22';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#2b2f35';
  for (const [rad, w] of [[90, 18], [250, 18], [540, 24]] as const) {
    x.lineWidth = w;
    x.beginPath();
    x.arc(W - 60, 330, rad, 0, Math.PI * 2);
    x.stroke();
  }
  x.fillStyle = '#f3f1ea';
  font(800, 60);
  x.fillText('Bombado', 90, 210);
  const name = periodName(r.period);
  font(800, 220);
  x.fillText(name[0]!.toUpperCase() + name.slice(1), 82, 520, W - 170);
  facts(r).forEach(([v, l], i) => {
    const y = 800 + i * 250;
    x.fillStyle = '#f3f1ea';
    font(800, 150);
    x.fillText(v, 86, y, W - 170);
    x.fillStyle = '#a9adb5';
    font(600, 50);
    x.fillText(l, 90, y + 66);
  });
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
  if (blob) await import('./pwa').then((m) => m.shareFile(new File([blob], `bombado-${r.period}.png`, { type: 'image/png' })));
}
