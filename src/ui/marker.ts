// Marcação das medidas na foto: o modelo sugere as linhas e tu arrastas as pontas para o sítio certo.
// Funciona em qualquer quarto, sem fundo liso: quem decide onde está o ombro e a cintura és tu.
import { LINE_COLOR, PART_LINES, measureLines, type LineKey, type Lines, type PhotoPart } from '../pose/physique';

const LABEL: Record<LineKey, string> = {
  shoulder: 'Ombros: de ponta a ponta, por fora dos deltoides',
  waist: 'Cintura: na parte mais fina, perto do umbigo',
  arm: 'Braço: largura do braço a meio, de lado a lado',
  hip: 'Anca: de lado a lado, na parte mais larga',
  thigh: 'Coxa: largura de uma coxa a meio',
};

/** Mostra a foto com as linhas e devolve as linhas confirmadas (ou null se cancelar). */
export function markPhoto(img: HTMLCanvasElement, part: PhotoPart, start: Lines, how: string): Promise<Lines | null> {
  const keys = PART_LINES[part];
  const lines: Lines = JSON.parse(JSON.stringify(start));
  const ar = img.width / img.height;
  return new Promise((done) => {
    const box = document.createElement('div');
    box.className = 'marker';
    box.innerHTML = `
      <header><b>Confirma as medidas</b><small>${how === 'manual' ? 'Não encontrei o corpo sozinho: arrasta as pontas das linhas para o sítio.' : 'Ajusta as pontas se alguma linha não estiver bem.'}</small></header>
      <div class="mk-stage" style="aspect-ratio:${ar};width:min(100%, calc(62vh * ${ar.toFixed(3)}))">
        <img src="${img.toDataURL('image/jpeg', 0.85)}" alt="">
        <svg viewBox="0 0 1000 ${Math.round(1000 / ar)}" preserveAspectRatio="none"></svg>
      </div>
      <ul class="mk-legend">${keys.map((k) => `<li><i style="background:${LINE_COLOR[k]}"></i>${LABEL[k]}</li>`).join('')}</ul>
      <p class="mk-read" id="mkRead"></p>
      <div class="row"><button class="btn secondary" data-mk="cancel">Cancelar</button><button class="btn primary" data-mk="ok">Guardar medidas</button></div>`;
    document.body.append(box);
    const svg = box.querySelector('svg')!;
    const H = 1000 / ar;
    const read = box.querySelector<HTMLElement>('#mkRead')!;
    const draw = () => {
      svg.innerHTML = keys
        .map((k) => {
          const s = lines[k]!;
          const c = LINE_COLOR[k];
          return `<line x1="${s.x1 * 1000}" y1="${s.y1 * H}" x2="${s.x2 * 1000}" y2="${s.y2 * H}" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
            <circle data-k="${k}" data-e="1" cx="${s.x1 * 1000}" cy="${s.y1 * H}" r="26" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="5"/>
            <circle data-k="${k}" data-e="2" cx="${s.x2 * 1000}" cy="${s.y2 * H}" r="26" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="5"/>`;
        })
        .join('');
      const m = measureLines(lines, img.width, img.height);
      read.textContent = part === 'upper' ? `Ombros / cintura ${m.vtaper?.toFixed(2) ?? '–'} · Braço / cintura ${m.arm?.toFixed(2) ?? '–'}` : `Coxa / anca ${m.thigh?.toFixed(2) ?? '–'}`;
    };
    draw();
    let drag: { k: LineKey; e: '1' | '2' } | null = null;
    const pos = (ev: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      return { x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) };
    };
    svg.addEventListener('pointerdown', (ev) => {
      const t = (ev.target as Element).closest('circle');
      if (!t) return;
      drag = { k: t.getAttribute('data-k') as LineKey, e: t.getAttribute('data-e') as '1' | '2' };
      svg.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const p = pos(ev);
      const s = lines[drag.k]!;
      if (drag.e === '1') Object.assign(s, { x1: p.x, y1: p.y });
      else Object.assign(s, { x2: p.x, y2: p.y });
      draw();
    });
    const up = () => (drag = null);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    box.addEventListener('click', (ev) => {
      const a = (ev.target as HTMLElement).closest<HTMLElement>('[data-mk]')?.dataset.mk;
      if (!a) return;
      box.remove();
      window.removeEventListener('hashchange', gone);
      done(a === 'ok' ? lines : null);
    });
    const gone = () => {
      box.remove();
      done(null);
    };
    window.addEventListener('hashchange', gone, { once: true });
  });
}
