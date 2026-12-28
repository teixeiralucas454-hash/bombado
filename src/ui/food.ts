// Comida: proteína e calorias de cada dia, pela lista, pelo código de barras, por foto, à mão ou a olho.
import { hasKey, photoFood, type PhotoFood } from '../ai/gemini';
import { closeGap, dishSum, FOOD, HALF, ownFoods, searchFoods } from '../data/foods';
import { targets } from '../game/body';
import { save, state } from '../store';
import { barChart } from './charts';
import { $, app, bind, esc, modal, report, toast } from './dom';
import { icon } from './icons';
import { scanSheet } from './scan';
import { dateOf, dayText, editSheet, empty, head, help, nav, shift, today, undoable } from './shell';

/** Lanches de um toque até à 1.5: ficam para os dias já registados. */
const SNACKS: Record<string, [string, number]> = {
  iog: ['Iogurte grego / skyr', 15], ovos: ['2 ovos', 13], atum: ['Lata de atum', 20], queijo: ['Queijo fresco', 12],
  aveia: ['Aveia com leite', 14], leite: ['Copo de leite', 7], pao: ['Pão com fiambre de peru', 10], grao: ['Grão ou feijão', 9],
};
const MEAL_G = [18, 30, 42], MEAL_KCAL = [400, 650, 950], MEALS = ['Almoço', 'Jantar'];

/** Proteína e calorias do dia, de todas as formas de registar. */
export function eaten(k = today()) {
  const f = state.food[k];
  let g = 0, kcal = 0;
  for (const id of f?.snacks ?? []) g += SNACKS[id]?.[1] ?? 0;
  for (const m of f?.meals ?? []) if (m != null) (g += MEAL_G[m]!), (kcal += MEAL_KCAL[m]!);
  for (const i of f?.items ?? []) (g += (FOOD[i.id]?.g ?? 0) * i.n), (kcal += (FOOD[i.id]?.kcal ?? 0) * i.n);
  for (const c of f?.custom ?? []) (g += c.g), (kcal += c.kcal);
  return { g: Math.round(g), kcal: Math.round(kcal / 10) * 10 };
}
const portions = (n: number) => (n === 0.5 ? 'meia' : String(n).replace('.', ','));
const dayFood = (k: string) => {
  // Guarda os últimos 60 dias.
  for (const old of Object.keys(state.food).sort().slice(0, -60)) if (old !== k) delete state.food[old];
  return (state.food[k] ??= { snacks: [], meals: [] });
};

function addFood(k: string, id: string, n: number) {
  const f = dayFood(k), items = f.items ?? [], it = items.find((x) => x.id === id);
  if (it) it.n = Math.round((it.n + n) * 2) / 2;
  else if (n > 0) items.push({ id, n });
  f.items = items.filter((x) => x.n > 0);
  save();
}

/** Alimento fora da lista. Meia porção leva a marca no nome, para não aparecer depois como se fosse inteira. */
function addOwn(k: string, c: { name: string; g: number; kcal: number }, n = 1) {
  const f = dayFood(k), x = { name: c.name, g: c.g, kcal: c.kcal };
  f.custom = [...(f.custom ?? []), ...(n === 0.5 ? [{ name: x.name + HALF, g: Math.round(x.g / 2), kcal: Math.round(x.kcal / 2) }] : Array.from({ length: n }, () => ({ ...x })))];
  save();
  toast(`${esc(c.name)}: +${Math.round(c.g * n)} g de proteína`, 1600);
}

function foodSheet(k: string, done: () => void) {
  let n = 1, own: ReturnType<typeof ownFoods> = [];
  const m = modal(`<h2>O que comeste?</h2>
    <label class="field"><input id="fq" type="search" placeholder="Procurar" aria-label="Procurar alimento" autocomplete="off"></label>
    <div class="seg three">${[0.5, 1, 2].map((v) => `<button class="${v === 1 ? 'on' : ''}" data-n="${v}">${v === 0.5 ? 'Meia' : v === 1 ? '1 porção' : '2 porções'}</button>`).join('')}</div>
    <div class="food-list" id="fl"></div><button class="btn primary" data-close>Pronto</button>`, done);
  const draw = () => {
    let group = '';
    const q = $<HTMLInputElement>('#fq', m.el).value.trim();
    own = ownFoods(state.food, q).slice(0, q ? 20 : 8);
    $('#fl', m.el).innerHTML = `${own.length ? `<h3>Os teus</h3>${own.map((c, i) => `<button class="food-item" data-own="${i}"><span>${esc(c.name)}<small class="muted">${c.kcal} kcal</small></span><b>${c.g} g</b></button>`).join('')}` : ''}${searchFoods(q).map((f) => `${f.group !== group ? `<h3>${(group = f.group)}</h3>` : ''}<button class="food-item" data-f="${f.id}"><span>${f.name}<small class="muted">${f.portion} · ${f.kcal} kcal</small></span><b>${f.g} g</b></button>`).join('')}
      <button class="food-item" data-other><span>${q ? `Escrever "${esc(q)}" à mão` : 'Escrever outro alimento'}<small class="muted">com a proteína e as calorias do rótulo</small></span>${icon('plus')}</button>`;
  };
  $('#fq', m.el).oninput = draw;
  m.el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const p = t.closest<HTMLElement>('[data-n]'), f = t.closest<HTMLElement>('[data-f]'), o = t.closest<HTMLElement>('[data-own]');
    if (t.closest('[data-other]')) {
      const q = $<HTMLInputElement>('#fq', m.el).value.trim();
      m.close();
      return customSheet(k, null, done, q);
    }
    if (p) {
      n = Number(p.dataset.n);
      for (const b of m.el.querySelectorAll('[data-n]')) b.classList.toggle('on', b === p);
    }
    if (o) {
      addOwn(k, own[Number(o.dataset.own)]!, n);
      o.classList.add('added');
    }
    if (f) {
      addFood(k, f.dataset.f!, n);
      f.classList.add('added');
      toast(`${FOOD[f.dataset.f!]!.name}: +${Math.round(FOOD[f.dataset.f!]!.g * n)} g de proteína`, 1600);
    }
  });
  draw();
}

/** Alimento escrito à mão ou vindo de uma foto. */
function customSheet(k: string, i: number | null, done: () => void, name = '') {
  const c = i === null ? null : state.food[k]?.custom?.[i];
  editSheet({
    title: c ? 'Corrigir alimento' : 'Outro alimento',
    fields: [
      { name: 'name', label: 'Nome', type: 'text', value: c?.name ?? name, need: true },
      { name: 'g', label: 'Proteína', unit: 'g', type: 'number', value: c?.g, min: 0, max: 300, step: 0.1, need: true },
      { name: 'kcal', label: 'Calorias', unit: 'kcal', type: 'number', value: c?.kcal, min: 0, max: 5000, step: 1 },
    ],
    onSave: (v) => {
      const x = { name: v.name!.slice(0, 50), g: Math.round(Number(v.g) || 0), kcal: Math.round(Number(v.kcal) || 0) };
      if (!x.name) return 'Escreve o nome';
      const f = dayFood(k);
      f.custom = c ? f.custom!.map((y, j) => (j === i ? x : y)) : [...(f.custom ?? []), x];
      save();
      done();
    },
    onDelete: c ? () => undoable(`${c.name} apagado`, ['food'], () => (state.food[k]!.custom = state.food[k]!.custom!.filter((_, j) => j !== i)), done) : undefined,
  });
}

// ---------------------------------------------------------------- refeições guardadas
/** Guarda o que está no dia (ou parte) como uma refeição com nome. */
function saveDish(k: string, done: () => void) {
  const f = state.food[k]!, items = f.items ?? [], custom = f.custom ?? [];
  const m = modal(`<h2>Guardar refeição</h2><p class="muted">Tira o que não faz parte dela.</p>
    ${items.map((i, n) => (FOOD[i.id] ? `<label class="toggle"><input type="checkbox" data-it="${n}" checked> ${FOOD[i.id]!.name}${i.n === 1 ? '' : `, ${portions(i.n)} porções`}</label>` : '')).join('')}
    ${custom.map((c, n) => `<label class="toggle"><input type="checkbox" data-cu="${n}" checked> ${esc(c.name)}</label>`).join('')}
    <label class="field">Nome<input id="dn" maxlength="30" placeholder="Pequeno-almoço" autocomplete="off"></label>
    <button class="btn primary" id="dOk">Guardar</button><button class="btn text" data-close>Cancelar</button>`);
  $('#dOk', m.el).onclick = () => {
    const on = (a: string) => new Set([...m.el.querySelectorAll<HTMLInputElement>(`[data-${a}]:checked`)].map((x) => Number(x.dataset[a])));
    const a = on('it'), b = on('cu'), name = $<HTMLInputElement>('#dn', m.el).value.trim();
    if (!name) return toast('Dá um nome à refeição');
    if (!a.size && !b.size) return toast('Escolhe pelo menos um alimento');
    state.dishes = [...(state.dishes ?? []), { id: Date.now().toString(36), name, items: structuredClone(items.filter((_, i) => a.has(i))), custom: structuredClone(custom.filter((_, i) => b.has(i))) }];
    save();
    m.close();
    toast('Refeição guardada');
    done();
  };
}

/** Mudar o nome ou apagar. O que já foi registado nos dias não muda. */
function dishSheet(id: string, done: () => void) {
  const d = state.dishes?.find((x) => x.id === id);
  if (!d) return;
  editSheet({
    title: 'Corrigir refeição',
    fields: [{ name: 'name', label: 'Nome', type: 'text', value: d.name, need: true }],
    onSave: (v) => {
      if (!v.name!.trim()) return 'Escreve o nome';
      d.name = v.name!.trim().slice(0, 30);
      save();
      done();
    },
    onDelete: () => undoable(`${d.name} apagada`, ['dishes'], () => (state.dishes = state.dishes!.filter((x) => x.id !== id)), done),
  });
}

// ---------------------------------------------------------------- foto
function photoSheet(k: string, done: () => void) {
  if (!hasKey()) {
    modal(`<h2>Foto da comida</h2><p>A app pode ver o que está no prato e estimar a proteína e as calorias. Para isso usa uma chave grátis da Google, que crias em 2 minutos e fica só neste telemóvel.</p>
      <a class="btn primary" href="#/settings/ai">Pôr a chave</a><button class="btn text" data-close>Agora não</button>`);
    return;
  }
  const m = modal(`<div id="ph"><h2>Foto da comida</h2><p class="muted">A foto é enviada à Google para ser lida. A app não a guarda. Mostra o prato todo, visto de cima e com luz.</p>
    <label class="btn primary file">Tirar foto<input type="file" accept="image/*" capture="environment" hidden></label>
    <label class="btn secondary file">Escolher da galeria<input type="file" accept="image/*" hidden></label>
    <button class="btn text" data-close>Cancelar</button></div>`);
  const box = $('#ph', m.el);
  for (const inp of box.querySelectorAll('input'))
    inp.onchange = async () => {
      const file = inp.files?.[0];
      if (!file) return;
      box.innerHTML = '<div class="loading inline"><div class="spinner"></div><p>A ver o que está no prato…</p></div><button class="btn text" data-close>Cancelar</button>';
      try {
        const img = await (await import('../pose/physique')).loadImage(file);
        const list = await photoFood(img.toDataURL('image/jpeg', 0.8));
        if (box.isConnected) review(list);
      } catch (e) {
        report('foto da comida', e);
        if (box.isConnected) box.innerHTML = `<h2>Não deu</h2><p>${esc((e as Error).message)}</p><button class="btn primary" id="phList">Usar a lista</button><button class="btn text" data-close>Fechar</button>`;
        const b = box.querySelector<HTMLElement>('#phList');
        if (b) b.onclick = () => (m.close(), foodSheet(k, done));
      }
    };
  /** Nada entra no dia sem ser visto: dá para corrigir os números e tirar o que não é. */
  function review(list: PhotoFood[]) {
    if (!list.length) return void (box.innerHTML = '<h2>Não vi comida</h2><p>Tenta com mais luz e o prato inteiro na foto.</p><button class="btn primary" data-close>Fechar</button>');
    box.innerHTML = `<h2>É isto?</h2><p class="muted">São estimativas: corrige o que não bater certo.</p>
      <div class="ph-list">${list.map((f, i) => `<div class="ph-row" data-i="${i}"><input class="ph-n" value="${esc(f.name)}" maxlength="50" aria-label="Alimento"><label><input class="ph-g" type="number" inputmode="numeric" min="0" max="300" value="${f.g}"> g prot.</label><label><input class="ph-k" type="number" inputmode="numeric" min="0" max="5000" value="${f.kcal}"> kcal</label><button class="ph-x" aria-label="Tirar ${esc(f.name)}">${icon('close', 18)}</button></div>`).join('')}</div>
      <button class="btn primary" id="phOk">Juntar ao dia</button><button class="btn text" data-close>Cancelar</button>`;
    for (const x of box.querySelectorAll<HTMLElement>('.ph-x')) x.onclick = () => x.parentElement!.remove();
    $('#phOk', box).onclick = () => {
      const val = (r: Element, c: string, max: number) => Math.min(max, Math.max(0, Math.round(Number(r.querySelector<HTMLInputElement>(c)!.value) || 0)));
      const add = [...box.querySelectorAll('.ph-row')].map((r) => ({ name: r.querySelector<HTMLInputElement>('.ph-n')!.value.trim() || 'Alimento', g: val(r, '.ph-g', 300), kcal: val(r, '.ph-k', 5000) }));
      m.close();
      if (!add.length) return;
      const f = dayFood(k);
      f.custom = [...(f.custom ?? []), ...add];
      save();
      toast(`+${add.reduce((a, x) => a + x.g, 0)} g de proteína`);
      done();
    };
  }
}

// ---------------------------------------------------------------- ecrã
export function foodScreen(day?: string) {
  const k = day && /^\d{4}-\d\d-\d\d$/.test(day) && day <= today() ? day : today();
  const redraw = () => foodScreen(k);
  const f = state.food[k] ?? { snacks: [], meals: [] };
  const { g, kcal } = eaten(k), t = targets(state), goal = t.protein;
  const items = f.items ?? [], custom = f.custom ?? [];
  // Os que mais usa ficam a um toque.
  const own = ownFoods(state.food).filter((c) => c.n > 1).slice(0, 4), used = new Map<string, number>();
  for (const d of Object.values(state.food)) for (const i of d.items ?? []) used.set(i.id, (used.get(i.id) ?? 0) + 1);
  const quick = [...new Set([...[...used].sort((a, b) => b[1] - a[1]).map(([id]) => id), 'skyr', 'ovos', 'atum', 'leite', 'frango', 'queijof'])].filter((id) => FOOD[id]).slice(0, 6);
  const scan = () => scanSheet((c) => (addOwn(k, c), redraw()), (name) => customSheet(k, null, redraw, name));
  const prev = shift(k, -1), before = state.food[prev];
  const canCopy = !items.length && !custom.length && (before?.items?.length || before?.custom?.length);
  const week = Array.from({ length: 7 }, (_, i) => shift(k, i - 6)), vals = week.map((d) => eaten(d).g);
  const link = (d: string) => (d === today() ? '#/food' : `#/food/${d}`);
  const dishes = state.dishes ?? [];
  // A partir da tarde, ou com o dia começado, diz com que é que se chega à meta.
  const gap = k === today() && g < goal && (g > 0 || new Date().getHours() >= 15) ? closeGap(state.food, goal - g) : [];
  const names = gap.map((x) => x.name.toLowerCase());
  app.innerHTML = `<main class="screen">${head({ title: 'Comida' })}
    <nav class="day-nav"><a href="${link(prev)}" data-tab aria-label="Dia anterior">${icon('back')}</a><b>${dayText(k)}</b>${k < today() ? `<a href="${link(shift(k, 1))}" data-tab aria-label="Dia seguinte">${icon('chevron')}</a>` : '<span></span>'}</nav>
    <section class="card protein"><div class="row-between"><b class="big">${g} g</b><span class="muted">de ${goal} g de proteína</span></div>
      <div class="qbar"><i style="width:${Math.min(100, (g / goal) * 100)}%"></i></div>
      <small class="muted">${kcal ? `Cerca de ${kcal} kcal${t.kcal ? ` de ${t.kcal}` : ''}` : t.kcal ? `Meta de ${t.kcal} kcal` : '<a href="#/train/plan">Põe a altura e a idade</a> para teres a meta de calorias'}</small>
      ${gap.length ? `<p class="small gap">${gap.reduce((a, x) => a + x.g, 0) >= goal - g ? `Faltam ${goal - g} g. Chega com ${names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]}.` : `Faltam ${goal - g} g. Começa por ${names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]}.`}</p>` : ''}</section>
    <button class="btn primary" data-action="list">${icon('plus', 18)} Juntar</button>
    <div class="grid2"><button class="btn secondary" data-action="scan">${icon('barcode', 18)} Código</button><button class="btn secondary" data-action="photo">${icon('camera', 18)} Foto</button></div>
    ${dishes.length ? `<h3>As tuas refeições</h3><div class="list-card dishes">${dishes.map((d) => `<div class="food-row"><span>${esc(d.name)}<small class="muted">${dishSum(d).g} g · ${dishSum(d).kcal} kcal</small></span><button class="btn text" data-action="dishEdit" data-id="${esc(d.id)}" aria-label="Corrigir ${esc(d.name)}">Corrigir</button><button class="btn secondary" data-action="dish" data-id="${esc(d.id)}" aria-label="Juntar ${esc(d.name)}">+</button></div>`).join('')}</div>` : ''}
    <h3>De um toque</h3>
    <div class="chips">${own.map((c, i) => `<button class="chip-btn" data-action="own" data-i="${i}">${esc(c.name)}</button>`).join('')}${quick.map((id) => `<button class="chip-btn" data-action="add" data-id="${id}">${FOOD[id]!.name}</button>`).join('')}</div>
    <h3>${k === today() ? 'O que comeste' : 'O que comeste neste dia'}</h3>
    ${items.length || custom.length || f.snacks.length ? `<section class="card foods">
      ${items.map((i, n) => (FOOD[i.id] ? `<div class="food-row"><span>${FOOD[i.id]!.name}<small class="muted">${portions(i.n)} × ${FOOD[i.id]!.portion} · ${Math.round(FOOD[i.id]!.g * i.n)} g</small></span><button class="btn secondary" data-action="less" data-i="${n}" aria-label="Menos ${FOOD[i.id]!.name}">−</button><button class="btn secondary" data-action="more" data-i="${n}" aria-label="Mais ${FOOD[i.id]!.name}">+</button></div>` : '')).join('')}
      ${custom.map((c, n) => `<div class="food-row"><span>${esc(c.name)}<small class="muted">${c.g} g · ${c.kcal} kcal</small></span><button class="btn text" data-action="custom" data-i="${n}">Corrigir</button></div>`).join('')}
      ${f.snacks.map((id, n) => (SNACKS[id] ? `<div class="food-row"><span>${SNACKS[id][0]}<small class="muted">${SNACKS[id][1]} g</small></span><button class="btn text" data-action="snack" data-i="${n}">Tirar</button></div>` : '')).join('')}
    </section>${items.length + custom.length > 1 ? '<button class="btn text" data-action="saveDish">Guardar como refeição</button>' : ''}` : empty('food', 'Ainda nada', 'Junta da lista, lê o código de barras, tira uma foto ao prato ou marca a refeição a olho.', canCopy ? `<button class="btn secondary" data-action="copy">Repetir ${dayText(prev).toLowerCase()}</button>` : '')}
    <h3>Refeições a olho</h3>
    <section class="card"><p class="muted small">Para as refeições que não queres descrever. Não marques aqui o que já juntaste em cima.</p>
      ${MEALS.map((m, i) => `<div class="meal"><span>${m}</span><div class="seg three">${['Pouco', 'Normal', 'Muito'].map((l, v) => `<button class="${f.meals[i] === v ? 'on' : ''}" data-action="meal" data-i="${i}" data-v="${v}">${l}</button>`).join('')}</div></div>`).join('')}</section>
    ${vals.filter(Boolean).length > 1 ? `<h3>Proteína em 7 dias</h3><section class="card">${barChart(vals, week.map((d) => String(dateOf(d).getDate())), 'gramas')}</section>` : ''}
    ${help('De onde vêm as metas', [`${t.line}`, 'A meta de proteína sai do teu peso médio da semana e do ritmo a que ele muda.', 'Os valores da lista são aproximados, por porção.'])}
  </main>${nav('#/food')}`;

  bind(app, {
    list: () => foodSheet(k, redraw),
    scan,
    photo: () => photoSheet(k, redraw),
    own: (el) => {
      addOwn(k, own[Number(el.dataset.i)]!);
      redraw();
    },
    add: (el) => {
      addFood(k, el.dataset.id!, 1);
      redraw();
    },
    more: (el) => {
      addFood(k, items[Number(el.dataset.i)]!.id, 0.5);
      redraw();
    },
    less: (el) => {
      const it = items[Number(el.dataset.i)]!;
      if (it.n <= 0.5) return undoable(`${FOOD[it.id]!.name} tirado`, ['food'], () => addFood(k, it.id, -0.5), redraw);
      addFood(k, it.id, -0.5);
      redraw();
    },
    saveDish: () => saveDish(k, redraw),
    dishEdit: (el) => dishSheet(el.dataset.id!, redraw),
    dish: (el) => {
      const d = dishes.find((x) => x.id === el.dataset.id);
      if (!d) return;
      undoable(`${d.name}: +${dishSum(d).g} g de proteína`, ['food'], () => {
        for (const i of d.items) addFood(k, i.id, i.n);
        const x = dayFood(k);
        if (d.custom.length) x.custom = [...(x.custom ?? []), ...structuredClone(d.custom)];
      }, redraw);
    },
    custom: (el) => customSheet(k, Number(el.dataset.i), redraw),
    snack: (el) => undoable('Tirado', ['food'], () => (state.food[k]!.snacks = f.snacks.filter((_, j) => j !== Number(el.dataset.i))), redraw),
    copy: () =>
      undoable('Copiado do dia anterior', ['food'], () => {
        const d = dayFood(k);
        d.items = structuredClone(before?.items);
        d.custom = structuredClone(before?.custom);
      }, redraw),
    meal: (el) => {
      const d = dayFood(k), i = Number(el.dataset.i), v = Number(el.dataset.v) as 0 | 1 | 2;
      d.meals = MEALS.map((_, j) => (j !== i ? (d.meals[j] ?? null) : d.meals[i] === v ? null : v));
      save();
      redraw();
    },
  });
}
