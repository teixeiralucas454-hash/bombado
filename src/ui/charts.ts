// Gráficos SVG minimalistas (sem bibliotecas: zero KB extra e desenho instantâneo).
import { esc } from './dom';

/** Barras verticais com rótulos; a última barra (semana atual) fica destacada. */
export function barChart(values: number[], labels: string[], unit = '') {
  const W = 320, H = 120, pad = 18, n = values.length;
  const max = Math.max(1, ...values);
  const bw = (W - pad) / n;
  const bars = values
    .map((v, i) => {
      const h = Math.round((v / max) * (H - 34));
      const x = pad / 2 + i * bw + bw * 0.15;
      const y = H - 16 - h;
      const cls = i === n - 1 ? 'bar now' : 'bar';
      return `<rect class="${cls}" x="${x.toFixed(1)}" y="${y}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(h, 2)}" rx="4"/>
        ${v ? `<text class="val" x="${(x + bw * 0.35).toFixed(1)}" y="${y - 4}">${String(v).replace('.', ',')}</text>` : ''}
        <text class="lab" x="${(x + bw * 0.35).toFixed(1)}" y="${H - 3}">${esc(labels[i] ?? '')}</text>`;
    })
    .join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico${unit ? ' de ' + unit : ''}">${bars}</svg>`;
}

/** Linha com área por baixo e o último valor marcado. */
export function lineChart(values: number[], unit = '', ends?: [string, string]) {
  if (values.length < 2) return '<p class="muted small">Faz mais 1 treino deste tipo para veres a linha.</p>';
  const W = 320, H = 110, p = 14, foot = ends ? 16 : 0;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [p + (i * (W - 2 * p)) / (values.length - 1), H - p - ((v - min) / span) * (H - 2 * p - 10)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const [lx, ly] = pts[pts.length - 1]!;
  return `<svg class="chart" viewBox="0 0 ${W} ${H + foot}" role="img" aria-label="Evolução${unit ? ' em ' + unit : ''}">
    <path class="area" d="${d}L${lx.toFixed(1)} ${H - p}L${p} ${H - p}Z"/>
    <path class="line" d="${d}"/>
    <circle class="dot" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4.5"/>
    <text class="val" x="${Math.min(lx, W - 20).toFixed(1)}" y="${(ly - 9).toFixed(1)}">${String(values[values.length - 1]).replace('.', ',')}${unit}</text>
    ${ends ? `<text class="val" x="${p}" y="${(pts[0]![1] - 9).toFixed(1)}" style="text-anchor:start">${String(values[0]).replace('.', ',')}</text><text class="lab" x="${p}" y="${H + 10}" style="text-anchor:start">${esc(ends[0])}</text><text class="lab" x="${W - p}" y="${H + 10}" style="text-anchor:end">${esc(ends[1])}</text>` : ''}
  </svg>`;
}
