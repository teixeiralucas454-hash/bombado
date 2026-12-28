// Corpo: peso, medidas da fita e fotos do físico.
import { BODY_PARTS, hasKey, photoBody, type BodyPart, type BodyReview } from '../ai/gemini';
import { GOLD, latest, shoulderWaist, SLOTS, TAPE, targets, weakPoint, weeklyWeight, type Tape } from '../game/body';
import { forgetPhoto } from '../game/physiqueLog';
import { removeMeasure, removeWeight, setMeasure, setWeight } from '../game/records';
import { deletePhoto, getPhoto, savePhoto } from '../photos';
import { chooseFocus, drawLines, loadImage, measureLines, suggestLines, type PhotoPart } from '../pose/physique';
import { save, state } from '../store';
import type { PhysiqueLog } from '../types';
import { lineChart } from './charts';
import { $, app, bind, esc, report, toast } from './dom';
import { icon } from './icons';
import { canFilm, videoSheet } from './bodyvideo';
import { markPhoto } from './marker';
import { shoot } from './shoot';
import { choose, dayText, dec, editSheet, empty, head, help, nav, shift, sure, today, undoable } from './shell';
import { dayKey } from '../data/plan';

let more = false; // lista de pesagens completa
// ---------------------------------------------------------------- peso
function weight() {
  const t = targets(state), all = [...state.weights].reverse();
  const weeks = weeklyWeight(state).filter((x): x is number => x !== null);
  if (!all.length) return empty('body', 'Ainda sem pesagens', 'Pesa-te de manhã, 1 a 3 vezes por semana. A app usa a média, para não se enganar com a água de um dia.', `<button class="btn primary" data-action="weigh">${icon('plus', 18)} Registar peso</button>`);
  return `<section class="card"><div class="row-between"><b class="big">${dec(t.kg)} kg</b><span class="muted">${t.rate !== null ? `${t.rate >= 0 ? '+' : '−'}${dec(Math.abs(t.rate), 2)} kg por semana` : 'média da semana'}</span></div>
      ${weeks.length > 1 ? lineChart(weeks, ' kg') : ''}<p class="small">${t.line}</p></section>
    <button class="btn primary" data-action="weigh">${icon('plus', 18)} Registar peso</button>
    <h3>Metas de cada dia</h3><section class="stats two"><div><b>${t.protein} g</b><small>Proteína</small></div><div><b>${t.kcal ?? '–'}</b><small>kcal</small></div></section>
    ${t.kcal ? '' : '<p class="muted small"><a href="#/train/plan">Põe a altura e a idade</a> para teres a meta de calorias.</p>'}
    <h3>Pesagens</h3><div class="list-card">${all.slice(0, more ? 200 : 8).map((w, i) => {
      const d = all[i + 1] ? w.kg - all[i + 1]!.kg : 0;
      return `<button class="li" data-action="weigh" data-k="${w.date}"><span>${dayText(w.date)}</span><small>${d ? `${d > 0 ? '+' : '−'}${dec(Math.abs(d))}` : ''}</small><b>${dec(w.kg)} kg</b></button>`;
    }).join('')}</div>${all.length > 8 && !more ? '<button class="btn text" data-action="more">Ver todas</button>' : ''}`;
}
function weighSheet(date: string | undefined, done: () => void) {
  const w = state.weights.find((x) => x.date === date);
  editSheet({
    title: w ? 'Corrigir pesagem' : 'Registar peso',
    fields: [
      { name: 'kg', label: 'Peso', unit: 'kg', type: 'number', value: w?.kg ?? state.profile?.weightKg, min: 35, max: 250, step: 0.1, need: true },
      { name: 'date', label: 'Dia', type: 'date', value: w?.date ?? today(), max: today(), need: true },
    ],
    onSave: (v) => {
      const kg = Math.round(Number(v.kg) * 10) / 10;
      if (!v.date || !(kg >= 35 && kg <= 250)) return 'Escreve um peso entre 35 e 250 kg';
      if (w && v.date !== w.date) removeWeight(state, w.date);
      setWeight(state, v.date, kg);
      save();
      done();
    },
    onDelete: w ? () => undoable('Pesagem apagada', ['weights', 'profile', 'deleted'], () => removeWeight(state, w.date), done) : undefined,
  });
}

// ---------------------------------------------------------------- fita
let shown: Tape = 'shoulders';
const names = Object.fromEntries(TAPE.map(([k, n]) => [k, n])) as Record<Tape, string>;
function tape() {
  const ms = state.measures, last = ms[ms.length - 1], now = latest(state), weak = weakPoint(state);
  if (!last) return empty('ruler', 'Ainda sem medidas', 'Mede-te com a fita de 2 em 2 semanas, de manhã. A app vê o que está mais atrasado e dá-lhe mais séries.', `<button class="btn primary" data-action="measure">${icon('plus', 18)} Medir agora</button>`);
  const first = (k: Tape) => ms.find((m) => m[k])?.[k];
  const diff = (k: Tape) => {
    const d = now[k] && first(k) ? Math.round((now[k]! - first(k)!) * 10) / 10 : 0;
    return d ? ` ${d > 0 ? '+' : '−'}${dec(Math.abs(d))}` : '';
  };
  const r = shoulderWaist(now), goal = GOLD.shoulders, miss = r ? Math.ceil(now.waist! * goal - now.shoulders!) : 0;
  const series = ms.map((m) => m[shown]).filter((x): x is number => !!x).slice(-12);
  const next = shift(last.date, 14);
  return `<section class="card"><div class="tape">${TAPE.map(([k, n]) => `<button class="${shown === k ? 'on' : ''}" data-action="tape" data-k="${k}"><b>${now[k] ? dec(now[k]!) : '–'}</b><small>${n}${diff(k)}</small></button>`).join('')}</div>
      ${series.length > 1 ? lineChart(series, ' cm') : `<p class="muted small">O gráfico de ${names[shown].toLowerCase()} aparece à segunda medição.</p>`}</section>
    <button class="btn ${next <= today() ? 'primary' : 'secondary'}" data-action="measure">${icon('plus', 18)} ${next <= today() ? 'Está na hora de medir' : 'Medir outra vez'}</button>
    ${next > today() ? `<p class="muted small center">A próxima é a ${dayText(next)}.</p>` : ''}
    <h3>Meta do V</h3><section class="card">${r ? `<div class="row-between"><b class="big">${dec(r, 2)}</b><span class="muted">ombros a dividir pela cintura, meta ${dec(goal, 2)}</span></div><div class="qbar"><i style="width:${Math.max(4, Math.min(100, ((r - 1.1) / (goal - 1.1)) * 100)).toFixed(0)}%"></i></div><p class="small muted">${miss > 0 ? `Com esta cintura faltam ${miss} cm de ombros. Baixar a cintura também conta.` : 'Meta cumprida.'}</p>` : '<p class="muted small">Mede ombros e cintura para veres esta meta.</p>'}
      <p class="small">O plano dá mais séries a <b>${weak.label}</b>${weak.from === 'fita' ? ', o mais atrasado nas tuas medidas' : ''}. Muda sozinho.</p></section>
    <h3>Medições</h3><div class="list-card">${[...ms].reverse().map((m) => `<button class="li" data-action="measure" data-k="${m.date}"><span>${dayText(m.date)}</span><small>${TAPE.filter(([k]) => m[k]).map(([k, n]) => `${n.toLowerCase()} ${dec(m[k]!)}`).join(' · ')}</small>${icon('chevron')}</button>`).join('')}</div>`;
}
function measureSheet(date: string | undefined, done: () => void) {
  const m = state.measures.find((x) => x.date === date);
  editSheet({
    title: m ? 'Corrigir medição' : 'Nova medição',
    text: 'Deixa em branco o que não mediste.',
    fields: [...TAPE.map(([k, n, how]) => ({ name: k, label: n, unit: 'cm', type: 'number' as const, value: m?.[k], min: 15, max: 220, step: 0.1, hint: how })), { name: 'date', label: 'Dia', type: 'date', value: m?.date ?? today(), max: today(), need: true, hint: 'de manhã é melhor' }],
    onSave: (v) => {
      const n = (k: Tape) => (v[k] ? Number(v[k]) : undefined);
      if (!v.date || !TAPE.some(([k]) => n(k))) return 'Escreve pelo menos uma medida';
      if (m && v.date !== m.date) removeMeasure(state, m.date);
      setMeasure(state, { date: v.date, arm: n('arm'), chest: n('chest'), waist: n('waist'), thigh: n('thigh'), shoulders: n('shoulders') });
      save();
      toast(`Guardado. O plano puxa agora por ${weakPoint(state).label}`, 3500);
      done();
    },
    onDelete: m ? () => undoable('Medição apagada', ['measures', 'deleted'], () => removeMeasure(state, m.date), done) : undefined,
  });
}

// ---------------------------------------------------------------- fotos
/** Foto tapada: só aparece quando se toca no olho, e volta a tapar-se ao sair do ecrã. */
const veiled = (id: string) => `<div class="veil" data-veil="${id}"><button class="veil-eye" data-action="eye" aria-label="Mostrar foto">${icon('eye', 26)}</button></div>`;
function cover(v: HTMLElement) {
  v.querySelector('img')?.remove();
  v.classList.remove('shown');
  const eye = v.querySelector<HTMLElement>('.veil-eye')!;
  eye.innerHTML = icon('eye', 26);
  eye.setAttribute('aria-label', 'Mostrar foto');
}
async function uncover(v: HTMLElement) {
  const src = await getPhoto(v.dataset.veil!);
  if (!src) return toast('Esta foto não está neste telemóvel');
  if (v.querySelector('img')) return;
  const img = new Image();
  img.src = src;
  img.alt = 'Foto do físico';
  v.prepend(img);
  v.classList.add('shown');
  const eye = v.querySelector<HTMLElement>('.veil-eye')!;
  eye.innerHTML = icon('eyeoff', 26);
  eye.setAttribute('aria-label', 'Esconder foto');
}
// Ao sair da app as fotos voltam a ficar tapadas (também na lista de apps recentes).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) document.querySelectorAll<HTMLElement>('.veil.shown').forEach(cover);
});

const when = (l: PhysiqueLog) => new Date(l.date).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');
const PARTS = Object.keys(BODY_PARTS) as BodyPart[];
/** Notas da IA, com a diferença para a avaliação anterior. */
function reviewCard(ai: BodyReview, prev?: BodyReview) {
  return `${PARTS.map((k) => {
    const d = prev ? ai.scores[k] - prev.scores[k] : 0;
    return `<div class="mrow"><span>${BODY_PARTS[k]}</span><div class="qbar"><i style="width:${ai.scores[k] * 10}%"></i></div><b>${ai.scores[k]}${d ? `<small class="${d > 0 ? 'ok' : 'warn'}"> ${d > 0 ? '+' : '−'}${Math.abs(d)}</small>` : ''}</b></div>`;
  }).join('')}<p>${esc(ai.summary)}</p>${ai.tips.length ? `<ul class="facts">${ai.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`;
}
const linesText = (l: PhysiqueLog) => [l.vtaper ? `ombros/cintura ${dec(l.vtaper, 2)}` : '', l.arm ? `braço/cintura ${dec(l.arm, 2)}` : '', l.thigh ? `coxa/anca ${dec(l.thigh, 2)}` : ''].filter(Boolean).join(' · ');

let pick: [string, string] | null = null; // as duas fotos escolhidas para comparar
function beforeAfter(shots: PhysiqueLog[]) {
  if (shots.length < 2) return '';
  const find = (id: string | undefined) => shots.find((l) => l.photoId === id);
  const a = find(pick?.[0]) ?? shots[0]!, b = find(pick?.[1]) ?? shots[shots.length - 1]!;
  const sel = (i: number, cur: PhysiqueLog) => `<select data-cmp="${i}" aria-label="${i ? 'Foto de depois' : 'Foto de antes'}">${shots.map((l) => `<option value="${l.photoId}" ${l === cur ? 'selected' : ''}>${when(l)}</option>`).join('')}</select>`;
  return `<h3>Antes e depois</h3><section class="card"><div class="compare"><figure>${veiled(a.photoId)}${sel(0, a)}</figure><figure>${veiled(b.photoId)}${sel(1, b)}</figure></div><button class="btn secondary" data-action="eyeBoth">${icon('eye', 18)} Mostrar as duas</button>${canFilm() ? `<button class="btn secondary" data-action="video">${icon('play', 18)} Vídeo da evolução</button>` : ''}</section>`;
}

const pickers = (part: PhotoPart) => `<button class="btn ${part === 'upper' ? 'primary' : 'secondary'}" data-action="shoot" data-part="${part}">${icon('camera', 18)} Tirar foto</button><label class="btn secondary file">Da galeria<input data-part="${part}" type="file" accept="image/*" hidden></label><input data-part="${part}" data-cam type="file" accept="image/*" capture="user" hidden>`;
function photos() {
  const shots = state.physique.filter((l) => l.photoId), rated = state.physique.filter((l) => l.ai);
  const last = rated[rated.length - 1], prev = rated[rated.length - 2]?.ai;
  const one = (l: PhysiqueLog, part: PhotoPart, id?: string) => (id ? `<figure class="shot">${veiled(id)}<figcaption>${when(l)}${part === 'lower' ? ', pernas' : ''}</figcaption><div class="shot-act"><button class="btn secondary" data-action="swapPhoto" data-id="${id}" data-part="${part}">Substituir</button><button class="btn danger" data-action="delPhoto" data-id="${id}">Apagar</button></div></figure>` : '');
  const all = [...state.physique].reverse().map((l) => one(l, 'upper', l.photoId) + one(l, 'lower', l.photoIdLower)).join('');
  return `<section class="card"><b>Nova avaliação</b><p class="small muted">Tronco nu, de frente, da cintura para cima, braços um pouco afastados. Qualquer fundo serve. A cara não é precisa. ${hasKey() ? 'Antes de enviar a foto, a app pergunta.' : ''}</p>
      <div class="grid2">${pickers('upper')}</div><input id="swap" type="file" accept="image/*" hidden>
      ${hasKey() ? '' : '<p class="small muted">Sem a chave da Google, acertas tu as linhas na foto. <a href="#/settings/ai">Ligar a avaliação por IA</a></p>'}
      <div id="result"></div></section>
    ${last ? `<h3>Última avaliação, ${when(last)}</h3><section class="card">${reviewCard(last.ai!, prev)}<p class="muted small">Notas de 1 a 10 dadas pela IA. Servem para comparar contigo próprio. ${latest(state).waist ? 'No plano, manda a fita.' : 'O plano puxa pela mais baixa.'}</p></section>` : ''}
    ${beforeAfter(shots)}
    ${all ? `<h3>As tuas fotos</h3><p class="muted small">Tapadas por defeito e guardadas só neste telemóvel.</p><section class="shots">${all}</section>` : empty('camera', 'Ainda sem fotos', 'Uma por mês, no mesmo sítio e com a mesma luz, mostra o que o espelho esconde.')}
    ${help('Foto das pernas', ['Opcional: da cintura aos joelhos, de calções. As linhas acertam-se à mão, e a foto não sai do telemóvel.']).replace('</ul>', `</ul><div class="grid2">${pickers('lower')}</div>`)}`;
}

/** Junta as fotos do mesmo dia numa só avaliação. */
function todayLog(): PhysiqueLog {
  let log = state.physique.find((l) => dayKey(new Date(l.date)) === today());
  if (!log) {
    log = { date: new Date().toISOString(), vtaper: null, arm: null, thigh: null, shoulderTilt: 0, hipTilt: 0, focus: [], photoId: '' };
    state.physique.push(log);
  }
  return log;
}
/** Guarda a foto na avaliação certa: a de hoje, ou a que está a ser substituída. A antiga só sai depois de a nova estar guardada. */
async function storePhoto(part: PhotoPart, dataUrl: string, replace?: string) {
  const id = `p${Date.now()}`;
  await savePhoto(id, dataUrl);
  const key = part === 'upper' ? 'photoId' : 'photoIdLower';
  const log = (replace && state.physique.find((l) => l[key] === replace)) || todayLog();
  const old = log[key];
  // As medidas e as notas da foto antiga não ficam agarradas à nova.
  if (part === 'upper') Object.assign(log, { vtaper: null, arm: null, shoulderTilt: 0, ai: undefined, focus: [] });
  else Object.assign(log, { thigh: null, hipTilt: 0 });
  log[key] = id;
  if (old) {
    await deletePhoto(old).catch((e) => report('apagar foto', e));
    forgetPhoto(state, old);
  }
  return log;
}

async function newPhoto(file: Blob, part: PhotoPart, replace?: string) {
  const out = $('#result'), busy = (t: string) => (out.innerHTML = `<div class="loading inline"><div class="spinner"></div><p>${t}</p></div>`);
  busy('A abrir a foto…');
  const img = await loadImage(file);
  const plain = () => img.toDataURL('image/jpeg', 0.85);
  let way: 'ai' | 'hand' | 'keep' | null = 'hand';
  if (part === 'upper' && hasKey())
    way = await choose('Enviar a foto à Google?', 'Para a IA avaliar o teu corpo, esta foto sai do telemóvel e vai para a Google. Na União Europeia, os termos dizem que não a usam para melhorar os produtos deles, mas guardam registos durante algum tempo.', [['ai', 'Enviar e avaliar', 'primary'], ['hand', 'Não enviar, acerto as linhas', 'secondary'], ['keep', 'Não enviar, guardar só a foto', 'secondary']]);
  if (!out.isConnected) return;
  if (!way) return void (out.innerHTML = '');
  if (way === 'ai') {
    busy('A avaliar…');
    let bad: string;
    try {
      const r = await photoBody(plain());
      if (typeof r !== 'string') {
        const log = await storePhoto(part, plain(), replace);
        log.ai = r;
        log.focus = SLOTS[r.weak].slots;
        save();
        toast('Avaliação guardada');
        if (location.hash.startsWith('#/body')) bodyScreen('photos');
        return;
      }
      bad = r;
    } catch (e) {
      report('avaliação do corpo', e);
      bad = (e as Error).message;
    }
    if (!out.isConnected) return;
    out.innerHTML = `<div class="warnbox"><p>${esc(bad)}</p><button class="btn secondary" id="byHand">Acertar as linhas à mão</button></div>`;
    $('#byHand', out).onclick = () => void lines(img, part, replace).catch(failed);
    return;
  }
  if (way === 'keep') {
    await storePhoto(part, plain(), replace);
    save();
    toast('Foto guardada');
    return bodyScreen('photos');
  }
  await lines(img, part, replace);
}
/** Sem IA: a app sugere as linhas e o Lucas acerta as pontas. */
async function lines(img: HTMLCanvasElement, part: PhotoPart, replace?: string) {
  $('#result').innerHTML = '<div class="loading inline"><div class="spinner"></div><p>A procurar o corpo…</p></div>';
  const { lines: guess, how } = await suggestLines(img, part);
  const got = await markPhoto(img, part, guess, how);
  const out = document.getElementById('result');
  if (!got) {
    if (out) out.innerHTML = '';
    return;
  }
  const m = measureLines(got, img.width, img.height);
  const log = await storePhoto(part, drawLines(img, got), replace);
  Object.assign(log, part === 'upper' ? { vtaper: m.vtaper, arm: m.arm, shoulderTilt: m.shoulderTilt } : { thigh: m.thigh, hipTilt: m.hipTilt });
  if (!log.ai) log.focus = chooseFocus(log).flatMap((f) => f.slots);
  save();
  bodyScreen('photos');
  $('#result').innerHTML = `<p class="ok saved">Foto e medidas guardadas</p><p class="small muted">${linesText(log)}</p>`;
}
const failed = (e: unknown) => {
  report('foto', e);
  const out = document.getElementById('result');
  if (out) out.innerHTML = '<p class="bad">Não consegui abrir esta foto. Tenta outra.</p>';
};

export function bodyScreen(tab = '') {
  const redraw = () => bodyScreen(tab), isTape = tab === 'tape', isPhoto = tab === 'photos';
  app.innerHTML = `<main class="screen">${head({ title: 'Corpo', tabs: [['#/body', 'Peso', !isTape && !isPhoto], ['#/body/tape', 'Medidas', isTape], ['#/body/photos', 'Fotos', isPhoto]] })}${isTape ? tape() : isPhoto ? photos() : weight()}</main>${nav('#/body')}`;
  let swap: { id: string; part: PhotoPart } | null = null;
  for (const inp of app.querySelectorAll<HTMLInputElement>('input[type=file]'))
    inp.onchange = () => {
      const file = inp.files?.[0], part = (inp.dataset.part ?? swap?.part ?? 'upper') as PhotoPart;
      inp.value = '';
      if (!file) return;
      $('#result').scrollIntoView({ block: 'center' });
      void newPhoto(file, part, inp.id === 'swap' ? swap?.id : undefined).catch(failed);
    };
  for (const s of app.querySelectorAll<HTMLSelectElement>('[data-cmp]'))
    s.onchange = () => {
      const [x, y] = [...app.querySelectorAll<HTMLSelectElement>('[data-cmp]')].map((e) => e.value);
      pick = [x!, y!];
      redraw();
    };
  bind(app, {
    weigh: (b) => weighSheet(b.dataset.k, redraw),
    more: () => {
      more = true;
      redraw();
    },
    measure: (b) => measureSheet(b.dataset.k, redraw),
    tape: (b) => {
      shown = b.dataset.k as Tape;
      redraw();
    },
    shoot: async (b) => {
      const part = b.dataset.part as PhotoPart, key = part === 'upper' ? 'photoId' : 'photoIdLower';
      const shot = await shoot(part === 'lower', state.physique.findLast((l) => l[key])?.[key], () => app.querySelector<HTMLInputElement>(`[data-cam][data-part=${part}]`)?.click());
      if (!shot || !document.getElementById('result')) return;
      $('#result').scrollIntoView({ block: 'center' });
      await newPhoto(shot, part).catch(failed);
    },
    swapPhoto: (b) => {
      swap = { id: b.dataset.id!, part: b.dataset.part as PhotoPart };
      $<HTMLInputElement>('#swap').click();
    },
    video: () => videoSheet(state.physique.filter((l) => l.photoId)),
    eyeBoth: () => {
      const v = [...app.querySelectorAll<HTMLElement>('.compare .veil')], all = v.every((x) => x.classList.contains('shown'));
      v.forEach((x) => (all ? cover(x) : void uncover(x)));
    },
    eye: (b) => {
      const v = b.closest<HTMLElement>('.veil')!;
      return v.classList.contains('shown') ? cover(v) : uncover(v);
    },
    delPhoto: async (b) => {
      if (!(await sure('Apagar a foto?', 'Sai deste telemóvel, com as medidas e as notas dela. Não dá para recuperar.', 'Apagar'))) return;
      await deletePhoto(b.dataset.id!).catch((e) => report('apagar foto', e));
      forgetPhoto(state, b.dataset.id!);
      save();
      toast('Foto apagada');
      redraw();
    },
  });
}
