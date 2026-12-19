// Utilitários mínimos de DOM (sem framework: arranque instantâneo e bundle pequeno).
export const app = document.getElementById('app')!;

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  [...root.querySelectorAll(sel)] as T[];

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** Liga handlers por data-action: <button data-action="x"> → actions.x(el, ev). */
export function bind(root: HTMLElement, actions: Record<string, (el: HTMLElement, ev: Event) => void>) {
  root.onclick = (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (el && root.contains(el)) actions[el.dataset.action!]?.(el, ev);
  };
}

export function toast(html: string, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = html;
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, ms);
}

export function modal(html: string, onClose?: () => void) {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal-card">${html}</div>`;
  const close = () => {
    m.remove();
    onClose?.();
  };
  m.addEventListener('click', (e) => {
    if (e.target === m || (e.target as HTMLElement).closest('[data-close]')) close();
  });
  document.body.append(m);
  return { el: m, close };
}

export const fmtTime = (sec: number) => {
  const s = Math.floor(sec);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};

/** Anima um número de a até b. */
export function countUp(el: HTMLElement, a: number, b: number, ms = 900) {
  const t0 = performance.now();
  const f = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    el.textContent = String(Math.round(a + (b - a) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
