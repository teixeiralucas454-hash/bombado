// Ecrã "PT": dados do corpo, nutrição, avaliação do físico por foto e evolução.
import { FOCUS_SLOTS } from '../data/focus';
import { dayKey } from '../data/plan';
import { analyzePhysique, chooseFocus, loadImage, PhysiqueError, REF, type Measures } from '../pose/physique';
import { getPhoto, savePhoto } from '../photos';
import { save, state } from '../store';
import type { PhysiqueLog } from '../types';
import { $, app, bind, toast } from './dom';
import { nav } from './screens';

const pct = (v: number, r: { avg: number; good: number }) => Math.max(4, Math.min(100, ((v - r.avg * 0.8) / (r.good * 1.15 - r.avg * 0.8)) * 100));
const fmt = (v: number | null, d = 2) => (v === null ? '–' : v.toFixed(d));

function nutrition() {
  const p = state.profile!;
  if (!p.weightKg || !p.heightCm) return '<p class="muted">Adiciona altura e peso para veres as tuas metas.</p>';
  const bmi = p.weightKg / (p.heightCm / 100) ** 2;
  const protein = Math.round(p.weightKg * 2);
  // Mifflin-St Jeor (homem) × atividade moderada + excedente ligeiro para ganhar massa sem muita gordura.
  const kcal = p.age ? Math.round(((10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + 5) * 1.55 + 300) / 50) * 50 : null;
  return `<div class="stats three">
      <div><b>${bmi.toFixed(1)}</b><small>IMC</small></div>
      <div><b>${protein} g</b><small>Proteína/dia</small></div>
      <div><b>${kcal ?? '?'}</b><small>${kcal ? 'kcal/dia' : 'kcal (põe a idade)'}</small></div>
    </div>
    <p class="muted small">Proteína ~2 g/kg e um excedente de ~300 kcal para ganhar músculo. Pesa-te 1×/semana: o ideal é subir 0,25 a 0,5 kg por semana. O IMC não distingue músculo de gordura.</p>`;
}

function weightChart() {
  const w = state.weights.slice(-12);
  if (w.length < 2) return '';
  const min = Math.min(...w.map((x) => x.kg)) - 0.5, max = Math.max(...w.map((x) => x.kg)) + 0.5;
  const pts = w.map((x, i) => `${(i / (w.length - 1)) * 100},${40 - ((x.kg - min) / (max - min)) * 36}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 42" preserveAspectRatio="none"><polyline points="${pts}"/></svg>
    <small class="muted">${w[0]!.kg} kg → ${w[w.length - 1]!.kg} kg</small>`;
}

/** Medidas com fita métrica de 2 em 2 semanas: braço, peito e cintura. */
function measuresCard() {
  const ms = state.measures;
  const last = ms[ms.length - 1], first = ms[0];
  const days = last ? Math.floor((Date.now() - Date.parse(last.date)) / 864e5) : Infinity;
  const due = days >= 14;
  const delta = (k: 'arm' | 'chest' | 'waist') => (first && last && first !== last && first[k] && last[k] ? ` (${last[k]! - first[k]! >= 0 ? '+' : ''}${(last[k]! - first[k]!).toFixed(1)})` : '');
  return `<h3>Medidas</h3><section class="card">
    ${last ? `<div class="stats three"><div><b>${last.arm ?? '–'}</b><small>Braço${delta('arm')}</small></div><div><b>${last.chest ?? '–'}</b><small>Peito${delta('chest')}</small></div><div><b>${last.waist ?? '–'}</b><small>Cintura${delta('waist')}</small></div></div>` : ''}
    <p class="small ${due ? '' : 'muted'}">${due ? '📏 Está na hora de medir (de 2 em 2 semanas, de manhã, braço contraído).' : `Próxima medição daqui a ${14 - days} dias.`}</p>
    ${due ? `<form id="meas" class="row3">
      <label class="field">Braço (cm)<input name="arm" type="number" inputmode="decimal" step="0.5" min="20" max="60" value="${last?.arm ?? ''}"></label>
      <label class="field">Peito (cm)<input name="chest" type="number" inputmode="decimal" step="0.5" min="60" max="160" value="${last?.chest ?? ''}"></label>
      <label class="field">Cintura (cm)<input name="waist" type="number" inputmode="decimal" step="0.5" min="50" max="150" value="${last?.waist ?? ''}"></label>
      <button class="btn" type="submit">Guardar</button></form>` : ''}
  </section>`;
}

function bars(m: Pick<PhysiqueLog, 'vtaper' | 'arm' | 'thigh'>) {
  const row = (label: string, v: number | null, r: { avg: number; good: number }) =>
    `<div class="mrow"><span>${label}</span><div class="qbar ref"><i style="width:${v === null ? 0 : pct(v, r)}%"></i><em style="left:${pct(r.avg, r)}%"></em><em class="g" style="left:${pct(r.good, r)}%"></em></div><b>${fmt(v)}</b></div>`;
  return `${row('Ombros / cintura', m.vtaper, REF.vtaper)}${row('Braço / cintura', m.arm, REF.arm)}${row('Coxa / cintura', m.thigh, REF.thigh)}
    <small class="muted">Traço branco = média · traço verde = atlético. Estimativas pela silhueta: compara sobretudo contigo próprio ao longo do tempo.</small>`;
}

export function ptScreen() {
  const p = state.profile!;
  const last = state.physique[state.physique.length - 1];
  const first = state.physique[0];
  const focus = p.focus ?? [];
  app.innerHTML = `
  <main class="screen pt">
    <h1>O teu PT</h1>
    <section class="card">
      <form id="body" class="row3">
        <label class="field">Altura (cm)<input name="h" type="number" inputmode="numeric" min="120" max="230" value="${p.heightCm ?? ''}"></label>
        <label class="field">Peso (kg)<input name="w" type="number" inputmode="decimal" step="0.1" min="35" max="250" value="${p.weightKg ?? ''}"></label>
        <label class="field">Idade<input name="a" type="number" inputmode="numeric" min="12" max="99" value="${p.age ?? ''}"></label>
      </form>
      ${nutrition()}
      ${weightChart()}
    </section>

    ${measuresCard()}
    <h3>Avaliação do físico</h3>
    <section class="card">
      <p>Tira uma foto <b>de frente</b>, corpo inteiro, braços ligeiramente afastados do corpo, pés à largura dos ombros, tronco nu ou roupa justa, fundo liso e boa luz. Telemóvel à altura do peito, a ~2,5 m (usa o temporizador da câmara).</p>
      <p class="muted small">🔒 A foto é analisada e guardada só neste telemóvel.</p>
      <label class="btn big file">📸 Nova avaliação<input id="photo" type="file" accept="image/*" capture="user" hidden></label>
      <div id="result"></div>
    </section>

    ${focus.length ? `<section class="card focus"><b>Foco atual no plano</b><p>${focus.map((f) => FOCUS_SLOTS[f] ?? f).join(' · ')}</p><small class="muted">+1 série nestes exercícios.</small><button class="link" data-action="clearFocus">Remover foco</button></section>` : ''}

    ${last ? `<h3>Evolução</h3><section class="card">
      ${first && first !== last ? `<div class="compare"><figure><img data-photo="${first.photoId}" alt=""><figcaption>${first.date.slice(0, 10)}</figcaption></figure><figure><img data-photo="${last.photoId}" alt=""><figcaption>${last.date.slice(0, 10)}</figcaption></figure></div>
        <p class="delta">V-taper ${fmt(first.vtaper)} → <b>${fmt(last.vtaper)}</b> · Braço ${fmt(first.arm)} → <b>${fmt(last.arm)}</b> · Coxa ${fmt(first.thigh)} → <b>${fmt(last.thigh)}</b></p>` : `<img class="single" data-photo="${last.photoId}" alt="">`}
      ${bars(last)}
      <small class="muted">${state.physique.length} avaliações. Repete de 2 em 2 ou 4 em 4 semanas, mesma luz e posição.</small>
    </section>` : ''}
  </main>${nav('#/pt')}`;

  // Fotos guardadas localmente.
  for (const img of app.querySelectorAll<HTMLImageElement>('img[data-photo]'))
    void getPhoto(img.dataset.photo!).then((d) => d && (img.src = d));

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
      const today = dayKey(new Date());
      state.measures = state.measures.filter((m) => m.date !== today).concat({ date: today, arm: n('arm'), chest: n('chest'), waist: n('waist') });
      save();
      toast('📏 Medidas guardadas');
      ptScreen();
    };

  $<HTMLInputElement>('#photo').onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) await runAnalysis(file);
  };

  bind(app, {
    clearFocus: () => {
      p.focus = [];
      save();
      ptScreen();
    },
  });
}

async function runAnalysis(file: File) {
  const out = $('#result');
  out.innerHTML = '<div class="loading inline"><div class="spinner"></div><p>A analisar…</p></div>';
  let m: Measures;
  try {
    m = await analyzePhysique(await loadImage(file));
  } catch (err) {
    out.innerHTML = `<p class="bad">${err instanceof PhysiqueError ? err.message : 'Erro a analisar a foto.'}</p>`;
    return;
  }
  const focus = chooseFocus(m);
  const posture: string[] = [];
  if (m.shoulderTilt > 3) posture.push(`ombros desnivelados ${m.shoulderTilt.toFixed(1)}°`);
  if (m.hipTilt > 3) posture.push(`anca desnivelada ${m.hipTilt.toFixed(1)}°`);
  const log: PhysiqueLog = {
    date: new Date().toISOString(),
    vtaper: m.vtaper, arm: m.arm, thigh: m.thigh,
    shoulderTilt: m.shoulderTilt, hipTilt: m.hipTilt,
    focus: focus.flatMap((f) => f.slots),
    photoId: `p${Date.now()}`,
  };
  await savePhoto(log.photoId, m.preview);
  state.physique.push(log);
  save();
  out.innerHTML = `
    <img class="single" src="${m.preview}" alt="Foto com medidas">
    ${bars(m)}
    ${posture.length ? `<p class="warn">⚠️ Postura: ${posture.join(', ')}. Pode ser da foto; se se repetir, trabalha cada lado em separado (lunges, búlgaro) e não compenses.</p>` : '<p class="ok">✓ Ombros e anca nivelados.</p>'}
    <div class="rec-focus">${focus.map((f) => `<div><b>🎯 ${f.label}</b><small>${f.why}</small></div>`).join('')}</div>
    <button class="btn" id="apply">Aplicar foco ao plano (+1 série)</button>
`;
  $('#apply', out).onclick = () => {
    state.profile!.focus = [...new Set(log.focus)];
    save();
    toast('🎯 Plano ajustado');
    ptScreen();
  };
}
