// Peças comuns a todos os ecrãs: barra de baixo, cabeçalho, separadores, folhas de escolha e de edição, anular e calendário.
import { dayKey } from '../data/plan';
import { save, state } from '../store';
import type { State } from '../types';
import { $, app, esc, modal, toast, toasts } from './dom';
import { icon } from './icons';

// ---------------------------------------------------------------- navegação
/** O que se usa todos os dias. A Comida e o Progresso ficam dentro do Corpo. */
const TABS: [string, string, string][] = [
  ['#/', 'Hoje', 'flame'],
  ['#/train', 'Treino', 'dumbbell'],
  ['#/reels', 'Reels', 'phone'],
  ['#/sleep', 'Sono', 'moon'],
  ['#/body', 'Corpo', 'body'],
];
export const nav = (on: string) => `<nav class="tabbar">${TABS.map(([href, label, ic]) => `<a href="${href}" class="${on === href ? 'on' : ''}" ${on === href ? 'aria-current="page"' : ''}>${icon(ic, 24)}<span>${label}</span></a>`).join('')}</nav>`;

type Tab = [href: string, label: string, on: boolean];
/** Cabeçalho de um ecrã: voltar (se não for uma área principal), título, ação e separadores. */
export function head(o: { title: string; back?: [string, string]; action?: string; tabs?: Tab[] }) {
  return `<header class="head">${o.back ? `<a class="back" data-back href="${o.back[0]}">${icon('back', 18)} ${o.back[1]}</a>` : ''}
    <div class="head-row"><h1>${o.title}</h1>${o.action ?? ''}</div>
    ${o.tabs ? `<nav class="tabs">${o.tabs.map(([h, l, on]) => `<a href="${h}" data-tab class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>` : ''}</header>`;
}
/** Os três lados do Corpo: o mesmo cabeçalho em todos, e por baixo as páginas de cada um. */
export const bodyHead = (on: 'body' | 'food' | 'progress', pages: Tab[] = []) => head({
  title: 'Corpo',
  tabs: [['#/body', 'Medidas', on === 'body'], ['#/food', 'Comida', on === 'food'], ['#/progress', 'Progresso', on === 'progress']],
}) + (pages.length ? `<nav class="subtabs">${pages.map(([h, l, here]) => `<a href="${h}" data-tab class="${here ? 'on' : ''}" ${here ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>` : '');

/** De onde se abriu o plano de um treino, para o voltar ir dar ao mesmo sítio. */
let origin: [string, string] = ['#/', 'Hoje'];
export const setOrigin = (o: [string, string]) => void (origin = o);
export const getOrigin = () => origin;
/** O plano aberto, para se poder ver um exercício e voltar a ele. */
let plan = '';
export const setPlan = (href: string) => void (plan = href);
export const getPlan = () => plan;

// Mudar de separador não enche o histórico: o botão voltar sai do ecrã à primeira.
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[data-tab], a[data-back]');
  if (!a) return;
  e.preventDefault();
  location.replace(a.getAttribute('href')!);
});

/** Linha de lista que leva a outro sítio ou abre uma folha. */
export function row(o: { ic: string; title: string; sub?: string; subId?: string; href?: string; act?: string }) {
  const inner = `<span class="ri-icon">${icon(o.ic)}</span><span class="ri-text"><b>${o.title}</b>${o.sub !== undefined ? `<small ${o.subId ? `id="${o.subId}"` : ''}>${o.sub}</small>` : ''}</span>${icon('chevron')}`;
  return o.href ? `<a class="row-item" href="${o.href}">${inner}</a>` : `<button class="row-item" ${o.act}>${inner}</button>`;
}
export const menu = (rows: string[]) => `<nav class="menu">${rows.filter(Boolean).join('')}</nav>`;
export const empty = (ic: string, title: string, text: string, button = '') => `<section class="empty">${icon(ic, 32)}<b>${title}</b><p>${text}</p>${button}</section>`;
export const help = (title: string, lines: string[]) => `<details class="help"><summary>${title}</summary><ul class="facts">${lines.map((l) => `<li>${l}</li>`).join('')}</ul></details>`;

// ---------------------------------------------------------------- texto
export const today = () => dayKey(new Date());
export const dateOf = (k: string) => new Date(`${k.slice(0, 10)}T12:00:00`);
export const shift = (k: string, n: number) => {
  const d = dateOf(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
/** "hoje", "ontem" ou "qua, 23 de dez". */
export function dayText(k: string) {
  if (k === today()) return 'Hoje';
  if (k === shift(today(), -1)) return 'Ontem';
  const d = dateOf(k);
  return d.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }).replace(/\./g, '');
}
export const shortDay = (k: string) => dateOf(k).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
export const dec = (v: number, n = 1) => v.toFixed(n).replace(/\.0+$/, '').replace('.', ',');

// ---------------------------------------------------------------- folhas
/** Pergunta com botões. Fechar sem escolher devolve null. */
export function choose<T extends string>(title: string, text: string, options: [T, string, string][]): Promise<T | null> {
  return new Promise((done) => {
    let v: T | null = null;
    const m = modal(`<h2>${title}</h2><p class="muted">${text}</p><div class="stack">${options.map(([id, l, cls]) => `<button class="btn ${cls}" data-opt="${id}">${l}</button>`).join('')}<button class="btn text" data-close>Cancelar</button></div>`, () => done(v));
    m.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-opt]');
      if (!b) return;
      v = b.dataset.opt as T;
      m.close();
    });
  });
}
export const sure = async (title: string, text: string, yes: string) => (await choose(title, text, [['yes', yes, 'danger']])) === 'yes';

export interface Field {
  name: string;
  label: string;
  type: 'number' | 'date' | 'text' | 'pick';
  value?: string | number;
  hint?: string;
  unit?: string;
  min?: number | string;
  max?: number | string;
  step?: number;
  need?: boolean;
  options?: [string, string][];
}
type Values = Record<string, string>;
/** Folha para criar ou corrigir um registo. onSave devolve um texto se houver algo errado. */
export function editSheet(o: { title: string; text?: string; fields: Field[]; save?: string; onSave: (v: Values) => string | void; onDelete?: () => void }) {
  const input = (f: Field) =>
    f.type === 'pick'
      ? `<div class="field"><span>${f.label}</span><div class="seg" style="grid-template-columns:repeat(${f.options!.length},1fr)">${f.options!.map(([v, l]) => `<button type="button" data-pick="${f.name}" data-v="${v}" class="${String(f.value) === v ? 'on' : ''}">${l}</button>`).join('')}</div><input type="hidden" name="${f.name}" value="${esc(String(f.value ?? ''))}"></div>`
      : `<label class="field">${f.label}${f.unit ? ` (${f.unit})` : ''}<input name="${f.name}" type="${f.type}" value="${esc(String(f.value ?? ''))}" ${f.type === 'number' ? 'inputmode="decimal"' : ''} ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${f.need ? 'required' : ''} ${f.type === 'text' ? 'maxlength="50" autocomplete="off"' : ''}>${f.hint ? `<small class="muted">${f.hint}</small>` : ''}</label>`;
  const m = modal(`<h2>${o.title}</h2>${o.text ? `<p class="muted">${o.text}</p>` : ''}<form class="edit ${o.fields.length > 4 ? 'two' : ''}">${o.fields.map(input).join('')}
    <button class="btn primary">${o.save ?? 'Guardar'}</button></form>${o.onDelete ? '<button class="btn danger" id="shDel">Apagar</button>' : ''}<button class="btn text" data-close>Cancelar</button>`);
  const form = $<HTMLFormElement>('form', m.el);
  form.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-pick]');
    if (!b) return;
    $<HTMLInputElement>(`input[name=${b.dataset.pick}]`, form).value = b.dataset.v!;
    for (const x of form.querySelectorAll(`[data-pick=${b.dataset.pick}]`)) x.classList.toggle('on', x === b);
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    const wrong = o.onSave(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()])));
    if (wrong) return toast(esc(wrong));
    m.close();
  };
  const del = m.el.querySelector<HTMLElement>('#shDel');
  if (del)
    del.onclick = () => {
      m.close();
      o.onDelete!();
    };
  return m;
}

/** Faz a mudança, grava e deixa anular durante uns segundos. Só repõe as partes indicadas. */
export function undoable(msg: string, keys: (keyof State)[], change: () => void, redraw: () => void) {
  const old = structuredClone(Object.fromEntries(keys.map((k) => [k, state[k]])));
  const where = location.hash;
  change();
  save();
  redraw();
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.className = 'toast undo show';
  t.innerHTML = `<span>${esc(msg)}</span><button>Anular</button>`;
  toasts().append(t);
  const gone = setTimeout(() => t.remove(), 6000);
  t.querySelector('button')!.onclick = () => {
    clearTimeout(gone);
    t.remove();
    Object.assign(state, old);
    save();
    if (location.hash === where) redraw();
  };
}

// ---------------------------------------------------------------- calendário
const INITIALS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
/** Um mês, com a segunda à esquerda. cell decide a classe, o conteúdo e se o dia se toca. */
export function monthGrid(y: number, m: number, cell: (k: string) => { cls?: string; off?: boolean; label?: string; body?: string }) {
  const first = new Date(y, m, 1), n = new Date(y, m + 1, 0).getDate();
  const title = first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  const days = Array.from({ length: n }, (_, i) => {
    const k = dayKey(new Date(y, m, i + 1));
    const c = cell(k);
    return `<button class="cal-d ${c.cls ?? ''} ${k === today() ? 'today' : ''}" data-k="${k}" ${c.off ? 'disabled' : ''} aria-label="${shortDay(k)}${c.label ? `, ${c.label}` : ''}">${c.body ?? i + 1}</button>`;
  }).join('');
  return `<div class="cal"><div class="cal-top"><button class="cal-nav" data-month="-1" aria-label="Mês anterior">${icon('back')}</button><b>${title}</b><button class="cal-nav" data-month="1" aria-label="Mês seguinte">${icon('chevron')}</button></div>
    <div class="cal-g">${INITIALS.map((d) => `<small>${d}</small>`).join('')}${'<i></i>'.repeat((first.getDay() + 6) % 7)}${days}</div></div>`;
}

export { app };
