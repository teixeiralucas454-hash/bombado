// Ecrã "PT": dados do corpo, nutrição, avaliação do físico por foto e evolução.
import { dayKey } from '../data/plan';
import { chooseFocus, drawLines, loadImage, measureLines, REF, suggestLines, type PhotoPart } from '../pose/physique';
import { markPhoto } from './marker';
import { deletePhoto, getPhoto, savePhoto } from '../photos';
import { forgetPhoto } from '../game/physiqueLog';
import { save, state } from '../store';
import type { PhysiqueLog } from '../types';
import { $, app, bind, modal, report, toast } from './dom';
import { GOLD, latest, shoulderWaist, TAPE, targets, weakPoint, weeklyWeight, type Tape } from '../game/body';
import { lineChart } from './charts';
import { coachActions, proteinCard } from './coach';
import { icon } from './icons';
import { nav } from './screens';

const pct = (v: number, r: { avg: number; good: number }) => Math.max(4, Math.min(100, ((v - r.avg * 0.8) / (r.good * 1.15 - r.avg * 0.8)) * 100));
const fmt = (v: number | null, d = 2) => (v === null ? '–' : v.toFixed(d));

/** Metas de hoje e o peso em média semanal: a app acerta tudo sozinha e só diz uma frase. */
function weightCard() {
  const p = state.profile!;
  if (!p.weightKg || !p.heightCm) return '<p class="muted">Adiciona altura e peso para veres as tuas metas.</p>';
  const t = targets(state);
  const weeks = weeklyWeight(state).filter((x): x is number => x !== null);
  return `<div class="stats three">
      <div><b>${t.kg.toFixed(1).replace('.', ',')}</b><small>kg, média da semana</small></div>
      <div><b>${t.protein} g</b><small>Proteína por dia</small></div>
      <div><b>${t.kcal ?? '?'}</b><small>${t.kcal ? 'kcal por dia' : 'kcal (põe a idade)'}</small></div>
    </div>
    ${weeks.length > 1 ? lineChart(weeks, ' kg') : ''}
    <p class="small">${t.line}${t.rate !== null ? ` <span class="muted">(${t.rate >= 0 ? '+' : '−'}${Math.abs(t.rate).toFixed(2).replace('.', ',')} kg por semana)</span>` : ''}</p>`;
}

const cm = (v: number | undefined) => (v ? String(v).replace('.', ',') : '–');
let tape: Tape = 'arm'; // medida que o gráfico mostra
/** Fita métrica: valores, gráfico de uma medida de cada vez e a meta ombros/cintura. */
function measuresCard() {
  const now = latest(state), ms = state.measures;
  const last = ms[ms.length - 1];
  const days = last ? Math.floor((Date.now() - Date.parse(last.date)) / 864e5) : Infinity;
  const first = (k: Tape) => ms.find((m) => m[k])?.[k];
  const diff = (k: Tape) => {
    const d = now[k] && first(k) ? now[k]! - first(k)! : 0;
    return d ? ` ${d > 0 ? '+' : '−'}${cm(Math.abs(Math.round(d * 10) / 10))}` : '';
  };
  const r = shoulderWaist(now), goal = GOLD.shoulders;
  const series = ms.map((m) => m[tape]).filter((x): x is number => !!x).slice(-12);
  const missing = r ? Math.ceil(now.waist! * goal - now.shoulders!) : 0;
  return `<h3>Medidas</h3><section class="card">
    ${last ? `<div class="tape">${TAPE.map(([k, n]) => `<button class="${tape === k ? 'on' : ''}" data-action="tape" data-k="${k}"><b>${cm(now[k])}</b><small>${n}${diff(k)}</small></button>`).join('')}</div>
      ${series.length > 1 ? lineChart(series, ' cm') : '<p class="muted small">O gráfico aparece à segunda medição.</p>'}` : '<p class="small">Mede-te com a fita de 2 em 2 semanas, de manhã. A app vê o que está mais atrasado e dá-lhe mais séries.</p>'}
    ${r ? `<div class="goal"><div class="row-between"><b>Ombros / cintura ${r.toFixed(2).replace('.', ',')}</b><span class="muted">meta ${goal.toFixed(2).replace('.', ',')}</span></div>
      <div class="qbar"><i style="width:${Math.max(4, Math.min(100, ((r - 1.1) / (goal - 1.1)) * 100)).toFixed(0)}%"></i></div>
      <small class="muted">${missing > 0 ? `Com esta cintura faltam ${missing} cm de ombros. Baixar a cintura também conta.` : 'Meta do V cumprida.'}</small></div>` : last ? '<p class="muted small">Mede ombros e cintura para veres a meta do V.</p>' : ''}
    <details ${days >= 14 ? 'open' : ''}><summary>${days >= 14 ? 'Está na hora de medir' : `Medir outra vez (próxima daqui a ${14 - days} dias)`}</summary>
      <form id="meas" class="row2f">${TAPE.map(([k, n, how]) => `<label class="field">${n} (cm)<input name="${k}" type="number" inputmode="decimal" step="0.1" min="15" max="220"><small class="muted">${how}</small></label>`).join('')}
      <button class="btn" type="submit">Guardar medidas</button></form></details>
  </section>`;
}

function bars(m: Pick<PhysiqueLog, 'vtaper' | 'arm' | 'thigh'>) {
  const row = (label: string, v: number | null, r: { avg: number; good: number }) =>
    `<div class="mrow"><span>${label}</span><div class="qbar ref"><i style="width:${v === null ? 0 : pct(v, r)}%"></i><em style="left:${pct(r.avg, r)}%"></em><em class="g" style="left:${pct(r.good, r)}%"></em></div><b>${fmt(v)}</b></div>`;
  return `${row('Ombros / cintura', m.vtaper, REF.vtaper)}${row('Braço / cintura', m.arm, REF.arm)}${row('Coxa / anca', m.thigh, REF.thigh)}
    <small class="muted">Traço branco = média · traço verde = atlético. Estimativas pela silhueta: compara sobretudo contigo próprio ao longo do tempo.</small>`;
}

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

const dayOf = (l: PhysiqueLog) => new Date(l.date).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });
function gallery() {
  const one = (l: PhysiqueLog, part: PhotoPart, id?: string) =>
    id
      ? `<figure class="shot">${veiled(id)}<figcaption>${dayOf(l)} · ${part === 'upper' ? 'de cima' : 'de baixo'}</figcaption>
        <div class="shot-act"><label class="btn secondary file">Substituir<input data-part="${part}" data-replace="${id}" type="file" accept="image/*" capture="user" hidden></label><button class="btn danger" data-action="delPhoto" data-id="${id}">Apagar</button></div></figure>`
      : '';
  const all = [...state.physique].reverse().map((l) => one(l, 'upper', l.photoId) + one(l, 'lower', l.photoIdLower)).join('');
  return all ? `<h3>As tuas fotos</h3><p class="muted small">Escondidas por defeito. Toca no olho para ver.</p><section class="shots">${all}</section>` : '';
}

let pick: [string, string] | null = null; // as duas fotos escolhidas para comparar
/** Antes e depois lado a lado: por defeito a primeira e a última, mas dá para escolher qualquer mês. */
function beforeAfter(shots: PhysiqueLog[]) {
  if (shots.length < 2) return shots.length ? '<h3>Antes e depois</h3><section class="card"><p class="small muted">Já tens a primeira foto. Daqui a 4 semanas a app lembra-te da próxima e mostra as duas lado a lado.</p></section>' : '';
  const find = (id: string | undefined) => shots.find((l) => l.photoId === id);
  const a = find(pick?.[0]) ?? shots[0]!, b = find(pick?.[1]) ?? shots[shots.length - 1]!;
  const sel = (i: number, cur: PhysiqueLog) => `<select data-cmp="${i}" aria-label="${i ? 'Foto de depois' : 'Foto de antes'}">${shots.map((l) => `<option value="${l.photoId}" ${l === cur ? 'selected' : ''}>${dayOf(l)}</option>`).join('')}</select>`;
  const months = Math.round((Date.parse(b.date) - Date.parse(a.date)) / (30.4 * 864e5));
  return `<h3>Antes e depois</h3><section class="card"><div class="compare"><figure>${veiled(a.photoId)}${sel(0, a)}</figure><figure>${veiled(b.photoId)}${sel(1, b)}</figure></div>
    <button class="btn secondary" data-action="eyeBoth">${icon('eye', 18)} Mostrar as duas</button>
    <p class="small muted">${months >= 1 ? `${months} ${months === 1 ? 'mês' : 'meses'} entre as duas.` : 'Menos de um mês entre as duas.'}${a.vtaper && b.vtaper ? ` Ombros/cintura na foto: ${fmt(a.vtaper)} para ${fmt(b.vtaper)}.` : ''}</p></section>`;
}

export function ptScreen() {
  const p = state.profile!;
  const shots = state.physique.filter((l) => l.photoId);
  const last = shots[shots.length - 1];
  const weak = weakPoint(state);
  app.innerHTML = `
  <main class="screen pt">
    <h1>O teu PT</h1>
    <section class="card">
      <form id="body" class="row3">
        <label class="field">Altura (cm)<input name="h" type="number" inputmode="numeric" min="120" max="230" value="${p.heightCm ?? ''}"></label>
        <label class="field">Peso (kg)<input name="w" type="number" inputmode="decimal" step="0.1" min="35" max="250" value="${p.weightKg ?? ''}"></label>
        <label class="field">Idade<input name="a" type="number" inputmode="numeric" min="12" max="99" value="${p.age ?? ''}"></label>
      </form>
      ${weightCard()}
    </section>

    <h3>Comida de hoje</h3>
    ${proteinCard()}
    ${measuresCard()}
    <h3>Avaliação do físico</h3>
    <section class="card">
      <p>Tira a foto em qualquer sítio da casa: a app sugere as linhas e tu acertas as pontas com o dedo.</p>
      <ul class="facts">
        <li><b>De cima:</b> de frente, da cabeça ao umbigo, tronco nu, braços um pouco afastados do corpo.</li>
        <li><b>De baixo</b> (opcional): da cintura aos joelhos, de calções.</li>
        <li>Para comparar ao longo do tempo: mesmo sítio, mesma luz, mesma distância.</li>
      </ul>
      <label class="btn primary file">${icon('body', 20)} Foto de cima<input data-part="upper" type="file" accept="image/*" capture="user" hidden></label>
      <label class="btn secondary file">Foto de baixo<input data-part="lower" type="file" accept="image/*" capture="user" hidden></label>
      <p class="muted small">As fotos ficam só neste telemóvel.</p>
      <div id="result"></div>
    </section>

    <section class="card focus"><b>O plano está a puxar por ${weak.label}</b><p class="small muted">${weak.from === 'fita' ? 'É o que as tuas medidas mostram mais atrasado.' : weak.from === 'foto' ? 'É o que a última foto mostra mais atrasado. Com a fita fica mais certo.' : 'É o que mais faz o V. Quando te medires, a app escolhe pelo teu ponto fraco.'} Leva +1 série, e muda sozinho.</p></section>

    ${beforeAfter(shots)}
    ${last && [last.vtaper, last.arm, last.thigh].some((v) => v !== null) ? `<h3>Medidas da foto</h3><section class="card">${bars(last)}</section>` : ''}
    ${gallery()}
  </main>${nav('#/pt')}`;

  const body = $<HTMLFormElement>('#body');
  body.onchange = () => {
    const f = new FormData(body);
    const num = (k: string) => (f.get(k) ? Number(f.get(k)) : undefined);
    const w = num('w');
    if (w && w !== p.weightKg) {
      const today = dayKey(new Date());
      state.weights = state.weights.filter((x) => x.date !== today);
      state.weights.push({ date: today, kg: w });
    }
    Object.assign(p, { heightCm: num('h'), weightKg: w, age: num('a') });
    save();
    ptScreen();
  };

  const meas = document.querySelector<HTMLFormElement>('#meas');
  if (meas)
    meas.onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(meas);
      const n = (k: string) => (f.get(k) ? Number(f.get(k)) : undefined);
      if (!TAPE.some(([k]) => n(k))) return toast('Escreve pelo menos uma medida');
      const today = dayKey(new Date());
      state.measures = state.measures.filter((m) => m.date !== today).concat({ date: today, arm: n('arm'), chest: n('chest'), waist: n('waist'), thigh: n('thigh'), shoulders: n('shoulders') });
      save();
      toast(`Medidas guardadas. O plano puxa agora por ${weakPoint(state).label}`, 3500);
      ptScreen();
    };

  for (const inp of app.querySelectorAll<HTMLInputElement>('input[data-part]'))
    inp.onchange = async () => {
      const file = inp.files?.[0];
      inp.value = '';
      if (file) await runAnalysis(file, inp.dataset.part as PhotoPart, inp.dataset.replace).catch((e) => {
        report('foto', e);
        $('#result').innerHTML = '<p class="bad">Não consegui abrir esta foto. Tenta tirar outra.</p>';
      });
    };

  for (const s of app.querySelectorAll<HTMLSelectElement>('[data-cmp]'))
    s.onchange = () => {
      const [x, y] = [...app.querySelectorAll<HTMLSelectElement>('[data-cmp]')].map((e) => e.value);
      pick = [x!, y!];
      ptScreen();
    };

  bind(app, {
    ...coachActions(ptScreen),
    tape: (b) => {
      tape = b.dataset.k as Tape;
      ptScreen();
    },
    eyeBoth: () => {
      const v = [...app.querySelectorAll<HTMLElement>('.compare .veil')];
      const all = v.every((x) => x.classList.contains('shown'));
      v.forEach((x) => (all ? cover(x) : void uncover(x)));
    },
    eye: (b) => {
      const v = b.closest<HTMLElement>('.veil')!;
      return v.classList.contains('shown') ? cover(v) : uncover(v);
    },
    delPhoto: (b) => {
      const id = b.dataset.id!;
      const m = modal('<h2>Apagar a foto?</h2><p class="muted">Sai deste telemóvel, com as medidas tiradas dela. Não dá para recuperar.</p><div class="row"><button class="btn secondary" data-close>Cancelar</button><button class="btn danger" id="delYes">Apagar</button></div>');
      $('#delYes', m.el).onclick = async () => {
        m.close();
        await deletePhoto(id).catch((e) => report('apagar foto', e));
        forgetPhoto(state, id);
        save();
        toast('Foto apagada');
        ptScreen();
      };
    },
  });
}

/** Junta as fotos do mesmo dia (de cima e de baixo) numa só avaliação. */
function todayLog(): PhysiqueLog {
  const k = dayKey(new Date());
  let log = state.physique.find((l) => dayKey(new Date(l.date)) === k);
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
  // As medidas da foto antiga não ficam agarradas à nova.
  if (part === 'upper') Object.assign(log, { vtaper: null, arm: null, shoulderTilt: 0 });
  else Object.assign(log, { thigh: null, hipTilt: 0 });
  log[key] = id;
  if (old) {
    await deletePhoto(old).catch((e) => report('apagar foto', e));
    forgetPhoto(state, old);
  }
  return { log, id };
}

async function runAnalysis(file: File, part: PhotoPart, replace?: string) {
  const out = $('#result');
  out.innerHTML = '<div class="loading inline"><div class="spinner"></div><p>A procurar o corpo…</p></div>';
  const img = await loadImage(file);
  const { lines: guess, how } = await suggestLines(img, part);
  out.innerHTML = '';
  const lines = await markPhoto(img, part, guess, how);
  if (!lines) {
    out.innerHTML = `<p class="muted">Sem medidas desta vez.</p>
      <button class="btn secondary" id="keep">Guardar só a foto</button>
      <small class="muted">Entra na comparação de antes e depois.</small>`;
    $('#keep', out).onclick = async () => {
      await storePhoto(part, img.toDataURL('image/jpeg', 0.8), replace);
      save();
      toast('Foto guardada');
      ptScreen();
    };
    return;
  }
  const m = { ...measureLines(lines, img.width, img.height), preview: drawLines(img, lines) };
  const { log, id } = await storePhoto(part, m.preview, replace);
  if (part === 'upper') Object.assign(log, { vtaper: m.vtaper, arm: m.arm, shoulderTilt: m.shoulderTilt });
  else Object.assign(log, { thigh: m.thigh, hipTilt: m.hipTilt });
  const focus = chooseFocus(log);
  log.focus = focus.flatMap((f) => f.slots);
  save();
  const posture: string[] = [];
  if (log.shoulderTilt > 3) posture.push(`ombros desnivelados ${log.shoulderTilt.toFixed(1)}°`);
  if (log.hipTilt > 3) posture.push(`anca desnivelada ${log.hipTilt.toFixed(1)}°`);
  out.innerHTML = `
    <p class="ok">Foto e medidas guardadas</p>
    ${veiled(id)}
    ${bars(log)}
    ${posture.length ? `<p class="warn">Postura: ${posture.join(', ')}. Pode ser da foto; se se repetir, trabalha cada lado em separado (lunges, búlgaro).</p>` : ''}
    ${part === 'upper' && log.thigh === null ? '<p class="muted small">Tira agora a foto de baixo para medir também as pernas.</p>' : ''}
    <div class="rec-focus">${focus.map((f) => `<div><b>${f.label}</b><small>${f.why}</small></div>`).join('')}</div>
    <p class="small muted">${latest(state).waist ? 'As medidas da fita mandam no plano; a foto serve para comparares.' : 'O plano já dá mais uma série a isto.'}</p>
`;
}
