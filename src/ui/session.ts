// Ecrã de treino com câmara: cada série só avança com repetições verificadas pela pose.
import { EX } from '../data/exercises';
import { alternatives, buildWorkout, kgText, routineItems, swapped, type PlannedItem } from '../data/plan';
import { finishSession, type Summary } from '../game/finish';
import { confetti, fx, speak } from '../game/fx';
import { challengeBest } from '../game/stats';
import { comboMult, holdXpPerSec, repXp } from '../game/rewards';
import { clearDraft, resumeStep, saveDraft, type Draft } from '../game/draft';
import { halfRest, sequence, swaps } from '../game/sequence';
import { bankCap, bankRoom, GOOD_FORM, sessionMinutes } from '../game/extras';
import { countsReps, GapCounter, HandRaise, HoldTimer, RepCounter, type Grade, type Landmark, type Tracker } from '../pose/engine';
import { drawSkeleton, getLandmarker, PoseCamera } from '../pose/camera';
import { save, state } from '../store';
import type { Routine, SetLog, WorkoutKind } from '../types';
import { $, app, bind, esc, fmtTime, goHome, modal, repsText, report, toast } from './dom';
import { frameGuide } from './guide';
import { exFigure } from './figure';
import { keepAwake } from '../native/awake';
import { isNative } from '../native/blocker';
import { musicActions, musicBar, musicEnded, startMusic } from '../native/music';

type Phase = 'loading' | 'intro' | 'countdown' | 'active' | 'rest' | 'done';

const PR_XP = 25;
const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const fmtBank = (m: number) => `${m / 60} h`;
const AUTO_END_MS = 4000; // fim automático depois de atingir o alvo e parar
const IDLE_WARN_MS = 12_000, IDLE_END_MS = 17_000; // parou antes do alvo: avisa, e fecha a série sozinha
const HAND = '<p class="hand">Ou levanta uma mão durante um segundo</p>';
const GRADE_TEXT: Record<Grade, string> = { A: 'A · Perfeita', B: 'B · Boa', C: 'C · No limite' };
const GRADE_MULT: Record<Grade, number> = { A: 1.25, B: 1, C: 0.75 };
let gradeT = 0;
const GOOD = '#3ecf7a', BAD = '#ff4d4d', IDLE = 'rgba(255,255,255,.55)';

export async function runSession(kind: WorkoutKind, onDone: (s: Summary) => void, only?: string, resume?: Draft | null, opts: { timed?: boolean; routine?: Routine } = {}) {
  // Treino livre: um exercício escolhido, séries à vontade (alvo = o teu recorde ou o início da gama).
  const freeEx = only && EX[only] ? EX[only] : null;
  // Desafio: uma série de 60 s, com o recorde como alvo.
  const timed = !!opts.timed && !!freeEx, toBeat = timed ? challengeBest(state.history, only!) : 0;
  const name = resume?.name ?? opts.routine?.name;
  const items: PlannedItem[] = timed
    ? [{ slot: 'free', ex: only!, sets: 1, target: toBeat + 1, hold: false, noProgress: true }]
    : opts.routine ? routineItems(state, opts.routine)
    : freeEx
    ? [{ slot: 'free', ex: only!, sets: 3, target: Math.max(freeEx.range[0], state.bests[only!] ?? 0) || freeEx.range[0], hold: freeEx.detect.kind === 'hold', noProgress: true }]
    : resume?.items ?? buildWorkout(kind, state);
  const alternate = resume ? !!resume.alternate : !freeEx && !!state.settings.alternate;
  const steps = sequence(items, alternate);
  const logs: SetLog[] = [...(resume?.logs ?? [])];
  let stepIdx = resumeStep(items, logs, alternate);
  let phase: Phase = 'loading';
  let tracker: Tracker | null = null;
  let xp = resume?.xp ?? 0, combo = 0, bestCombo = resume?.bestCombo ?? 0;
  let setQ = 0, setA = 0, setGood = 0, prShown = false;
  let lastMoveAt = 0, wasDown = false, idleSaid = 0; // última rep, tentativa ou descida
  const hand = new HandRaise();
  let lastRepAt = 0, targetHitAt = 0, holdXpSecs = 0, invalidSince = 0;
  let flash = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let release = () => {};

  app.innerHTML = `
  <main class="session ${timed ? 'timed' : ''}">
    <div class="stage"><video id="vid" playsinline muted></video><canvas id="cv"></canvas></div>
    <header class="hud">
      <button class="icon" data-action="quit" aria-label="Sair">✕</button>
      <div class="hud-title"><b id="exName"></b><small id="setInfo"></small></div>
      <button class="icon" data-action="flip" aria-label="Trocar câmara">⟲</button>
    </header>
    <div class="counter"><b id="count">0</b><small id="target"></small></div>
    <div class="depth"><i id="depth"></i></div>
    <div class="combo" id="combo"></div>
    <div class="lastrun" id="ghost"></div>
    <div class="grade" id="grade"></div>
    <div class="xp-total"><b id="mins">0</b> min<em id="full" hidden> · saldo cheio</em> <span><b id="xp">0</b> XP</span></div>
    <div class="guide" id="guide"></div>
    <div class="hint" id="hint"></div>
    <div class="demo" id="demo"></div>
    <div class="floaters" id="floaters"></div>
    <footer class="controls"><button class="btn big tap" id="tap" data-action="tap" hidden>+1 rep</button><button class="btn big tap" id="inPos" data-action="inPos" hidden>Estou em posição</button><button class="btn" id="endSet" data-action="endSet">Terminar série</button></footer>
    <div class="panel" id="panel"></div>
  </main>`;

  const root = app.querySelector<HTMLElement>('.session')!;
  const video = $<HTMLVideoElement>('#vid');
  const canvas = $<HTMLCanvasElement>('#cv');
  const stage = $('.stage');
  const el = {
    exName: $('#exName'), setInfo: $('#setInfo'), count: $('#count'), target: $('#target'),
    depth: $('#depth'), combo: $('#combo'), xp: $('#xp'), mins: $('#mins'), hint: $('#hint'), demo: $('#demo'),
    floaters: $('#floaters'), ghost: $('#ghost'), grade: $('#grade'), panel: $('#panel'), endSet: $('#endSet'),
  };
  const setText = (e: HTMLElement, t: string) => {
    if (e.textContent !== t) e.textContent = t;
  };

  const showPanel = (html: string) => {
    el.panel.innerHTML = html;
    el.panel.classList.add('open');
  };
  const hidePanel = () => el.panel.classList.remove('open');

  const cur = () => steps[stepIdx]!;
  // ---------- desafio de 1 minuto ----------
  const MINUTE = 60_000;
  let clockT0 = 0; // só começa com a calibração feita, para os 60 s serem todos de reps
  const elapsed = () => (clockT0 ? (paused ? pausedAt : performance.now()) - clockT0 : 0);
  function startClock() {
    clockT0 = performance.now();
    fx.go();
    showHint('Já! Um minuto', 1200, 'gold');
    speak('Já!');
    clearInterval(timer);
    let said = 60;
    timer = setInterval(() => {
      if (paused) return;
      const left = Math.max(0, Math.ceil((MINUTE - elapsed()) / 1000));
      setText(el.target, fmtClock(left));
      pace();
      if (left === said) return;
      said = left;
      if (left === 30) speak('Metade. Faltam trinta segundos.');
      else if (left === 10) speak('Dez segundos. Tudo o que tens.');
      else if (left <= 3 && left > 0) fx.tick();
      if (!left) endSet();
    }, 200);
  }
  /** À frente ou atrás do recorde, ao ritmo a que ele foi feito. */
  function pace() {
    if (!toBeat) return;
    const d = (manual ? manualCount : reps() + tapped) - Math.round((toBeat * elapsed()) / MINUTE);
    setText(el.ghost, `Recorde ${toBeat} · ${d > 0 ? `${d} à frente` : d < 0 ? `${-d} atrás` : 'ao mesmo ritmo'}`);
  }
  let paused = false; // diálogo aberto: nada conta e nada avança
  let pausedAt = 0;

  /** A série que está a ser feita agora, ou null se ainda não tem nada. */
  function partial(): SetLog | null {
    const p = measured();
    return p && { ...p, ...(cur().it.kg ? { w: cur().it.kg } : {}), ...(timed ? { c: true } : {}) };
  }
  function measured(): SetLog | null {
    if (stepIdx >= steps.length || !tracker || (phase !== 'active' && phase !== 'done')) return null;
    const { it } = cur();
    if (manual) {
      const done = it.hold ? Math.floor(((paused ? pausedAt : performance.now()) - manualT0) / 1000) : manualCount;
      return done > 0 ? { ex: it.ex, done, target: it.target, manual: true } : null;
    }
    if (!countsReps(tracker)) {
      const done = Math.floor(tracker.seconds);
      return done > 0 ? { ex: it.ex, done, target: it.target } : null;
    }
    const n = tracker.count, done = n + tapped;
    return done > 0 ? { ex: it.ex, done, target: it.target, a: setA, g: setGood, ...(n ? { q: setQ / n } : {}), ...(tapped ? { m: tapped } : {}) } : null;
  }
  const allSets = () => {
    const p = partial();
    return p ? [...logs, p] : logs;
  };
  /** A cada rep: minutos no ecrã e rascunho gravado, para nada se perder se a app fechar. */
  function progressSaved() {
    const sets = allSets();
    const min = sessionMinutes(state, sets), full = min >= bankRoom(state);
    setText(el.mins, String(min));
    const tag = $('#full');
    if (full && tag.hidden) showHint(`Saldo cheio: ${fmtBank(bankCap(state))}. A partir daqui ganhas só XP`, 2600, 'gold');
    tag.hidden = !full;
    if (sets.length) saveDraft({ kind, items, logs: sets, xp, bestCombo, alternate, name });
  }
  const guide = $('#guide');
  let guideKey = '';
  let hintUntil = 0;
  let restCtl = { more: () => {}, less: () => {}, skip: () => {} };

  function cleanup() {
    // Cada passo à parte: o WebView do Android não tem speechSynthesis e um erro aqui prendia a app.
    clearInterval(timer);
    clearInterval(manualTick);
    document.removeEventListener('visibilitychange', onVis);
    for (const step of [() => cam?.close(), () => release(), () => window.speechSynthesis?.cancel()])
      try {
        step();
      } catch (e) {
        report('fechar treino', e);
      }
  }
  const onVis = async () => {
    if (document.visibilityState !== 'visible' || phase === 'done') return;
    // O Android desliga a câmara quando a app vai para trás: volta a ligá-la.
    if (cam?.dead) await cam.open(cam.facing).catch((e) => report('câmara', e));
  };

  startMusic();
  // ---------- arranque: modelo + câmara ----------
  showPanel(`<div class="loading"><div class="spinner"></div><p>A preparar a visão…</p><small>Na primeira vez descarrega o modelo (~6 MB).</small></div>`);
  let cam: PoseCamera | null = null;
  // Sem câmara: conta-se à mão (toque), e as reps dão um terço dos minutos.
  let manual = false, manualCount = 0, manualT0 = 0, manualTick = 0;
  let tapped = 0; // reps acrescentadas à mão numa série com câmara
  // O ✕ funciona logo, mesmo com a câmara ou o modelo ainda a carregar.
  bind(root, { quit: () => { phase = 'done'; cleanup(); goHome(); } });
  const gone = () => (phase as Phase) === 'done' || !root.isConnected;
  try {
    const detector = await getLandmarker(state.settings.model);
    if (gone()) return;
    cam = new PoseCamera(video, detector);
    await cam.open('user');
    if (gone()) return cam.close();
  } catch (err) {
    if (gone()) return void cam?.close();
    const denied = err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    showPanel(`<div class="intro"><h2>${denied ? 'Sem acesso à câmara' : 'Não foi possível iniciar'}</h2>
      <p>${denied ? (isNative() ? 'Autoriza a câmara: Definições do Android → Apps → Bombado → Permissões.' : 'Autoriza a câmara nas definições do browser para este site e tenta de novo.') : 'Verifica a ligação e se a câmara não está a ser usada por outra app.'}</p>
      <small class="muted">${String((err as Error)?.message ?? err)}</small>
      <button class="btn big" id="manualGo">Contar à mão</button>
      <p class="small muted">Sem câmara cada rep dá só um terço dos minutos.</p>
      <a class="btn secondary" href="#/">Voltar</a></div>`);
    cam?.close();
    cam = null;
    const go = await new Promise<boolean>((res) => {
      $('#manualGo').onclick = () => res(true);
      window.addEventListener('hashchange', () => res(false), { once: true });
    });
    if (!go) return;
    manual = true;
    root.classList.add('manual');
  }
  if (cam) stage.classList.toggle('mirror', cam.facing === 'user');
  release = keepAwake();
  document.addEventListener('visibilitychange', onVis);
  // Outro ecrã à frente (bloqueio, alarme): pára tudo. O rascunho guarda o que foi feito.
  window.addEventListener('hashchange', () => { phase = 'done'; cleanup(); }, { once: true });

  if (cam) {
    cam.onFail = () => showHint('A câmara não está a responder: conta com o botão +1 rep', 5000, 'bad');
    cam.start(onFrame);
  }
  if (resume) {
    setText(el.xp, String(Math.round(xp)));
    progressSaved();
  }
  intro();

  // ---------- trocar de exercício ----------
  function order(list: PlannedItem[]) {
    return sequence(list, alternate).map((s) => `${s.it.slot}${s.set}`).join();
  }
  /** Só antes da 1.ª série, e só trocas que não baralhem a ordem de quem alterna. */
  function options() {
    const { it, set } = cur();
    if (freeEx || set > 1 || kind === 'mobility' || it.slot.startsWith('mob-')) return [];
    return alternatives(state, it, items).filter((ex) => !alternate || order(items.map((x) => (x === it ? swapped(state, it, ex) : x))) === order(items));
  }
  function change() {
    if (phase !== 'intro' || paused) return;
    const { it } = cur(), list = options();
    paused = true;
    pausedAt = performance.now();
    const m = modal(`<h2>Trocar ${EX[it.ex]!.name.toLowerCase()}</h2><p class="muted">Só neste treino. O teu nível fica como está.</p>
      <div class="list-card">${list.map((ex) => {
        const n = swapped(state, it, ex);
        return `<button class="li" data-ex="${ex}"><span>${EX[ex]!.name}</span><small>${it.sets} × ${n.hold ? fmtTime(n.target) : repsText(n.target)}${EX[ex]!.equipment === 'chair' ? ', com cadeira' : EX[ex]!.equipment === 'bar' ? ', na barra' : ''}</small></button>`;
      }).join('')}</div><button class="btn text" data-close>Cancelar</button>`, () => (paused = false));
    m.el.addEventListener('click', (e) => {
      const ex = (e.target as HTMLElement).closest<HTMLElement>('[data-ex]')?.dataset.ex;
      if (!ex) return;
      m.close();
      // O mesmo objeto, porque a ordem das séries aponta para ele.
      Object.assign(it, { kg: undefined, test: undefined, drop: undefined }, swapped(state, it, ex));
      intro();
    });
  }

  // ---------- fases ----------
  function intro() {
    phase = 'intro';
    const { it, set } = cur();
    const e = EX[it.ex]!;
    prepareHud(it, set);
    showPanel(`<div class="intro">
      <small class="tag">${timed ? 'Desafio de 1 minuto' : `${name ? `${esc(name)} · ` : ''}Exercício ${items.indexOf(it) + 1} de ${items.length}`}</small>
      <h2>${e.name}</h2>
      ${exFigure(e, 'big')}
      <p class="target">${timed ? (toBeat ? `Recorde a bater: ${toBeat}` : 'O máximo de reps em 60 s') : `${it.sets} série${it.sets > 1 ? 's' : ''} × ${it.hold ? fmtTime(it.target) : repsText(it.target)}${it.kg ? ` com ${kgText(it.kg)}` : ''}`}</p>
      ${it.kg ? '<p class="small muted">Mochila às costas, bem apertada.</p>' : ''}
      <ul>${e.cues.map((c) => `<li>${c}</li>`).join('')}</ul>
      <p class="cam">${e.camera}</p>
      ${timed ? '<p class="small muted">O relógio só arranca quando a câmara te vir em posição. Podes parar e voltar.</p>' : ''}
      <button class="btn big" data-action="ready">${timed ? 'Começar' : 'Começar série'}</button>${cam ? HAND : ''}
      ${musicBar()}
      ${timed ? '' : `<div class="row">${options().length ? '<button class="link" data-action="change">Trocar exercício</button>' : ''}<button class="link" data-action="skip">Saltar exercício</button></div>`}
    </div>`);
    // Quem já está a treinar ficou longe do telemóvel: diz em voz alta o que vem a seguir.
    if (cam && logs.length) speak(`${e.name}, ${it.hold ? `${it.target} segundos` : repsText(it.target)}${it.kg ? `, com ${kgText(it.kg).replace('kg', 'quilos')} na mochila` : ''}. Levanta uma mão quando estiveres pronto.`);
  }

  function prepareHud(it: PlannedItem, set: number) {
    const e = EX[it.ex]!;
    setText(el.exName, e.name);
    setText(el.setInfo, `Série ${set} de ${it.sets}${it.kg ? ` · ${kgText(it.kg)}` : ''}`);
    setText(el.target, it.hold ? `/ ${fmtTime(it.target)}` : `/ ${it.target}`);
    setText(el.count, it.hold ? '0s' : '0');
    if (timed) {
      setText(el.setInfo, 'Desafio de 1 minuto');
      setText(el.target, fmtClock(60));
    }
    el.demo.innerHTML = exFigure(e, 'tiny');
    el.depth.parentElement!.hidden = it.hold;
    $('#tap').hidden = it.hold;
    $('#inPos').hidden = true;
    tapped = 0;
    guide.innerHTML = guideKey = '';
    el.endSet.classList.remove('glow');
    tracker = e.detect.kind === 'hold' ? new HoldTimer(e.detect) : e.detect.kind === 'gap' ? new GapCounter(e.detect) : new RepCounter(e.detect);
    lastMoveAt = idleSaid = 0;
    wasDown = false;
    lastRepAt = targetHitAt = holdXpSecs = invalidSince = 0;
    setQ = setA = setGood = 0;
    prShown = false;
    // "Última vez": o teu próprio fantasma a bater (mecânica de Strava/jogos de corrida).
    const prev = lastTime(it.ex, set);
    const best = state.bests[it.ex];
    if (timed) return setText(el.ghost, toBeat ? `Recorde ${toBeat}` : 'Primeiro desafio');
    el.ghost.innerHTML = prev !== null
      ? `Última vez <b>${it.hold ? fmtTime(prev) : prev}</b>${best ? ` · Recorde <b>${it.hold ? fmtTime(best) : best}</b>` : ''}`
      : best ? `Recorde <b>${it.hold ? fmtTime(best) : best}</b>` : '';
  }

  /** Resultado da mesma série no último treino com este exercício. */
  function lastTime(ex: string, set: number): number | null {
    for (let i = state.history.length - 1; i >= 0; i--) {
      const sets = state.history[i]!.sets.filter((l) => l.ex === ex && !l.c);
      if (sets.length) return sets[set - 1]?.done ?? sets[sets.length - 1]!.done;
    }
    return null;
  }

  function checkRecord(it: PlannedItem, value: number) {
    const best = state.bests[it.ex] ?? 0;
    if (timed || prShown || best === 0 || value <= best) return;
    prShown = true;
    fx.unlock();
    confetti(70);
    speak('Novo recorde! Mais 25 XP');
    showHint('Novo recorde! +25 XP', 1800, 'gold');
    addXp(PR_XP, true);
  }

  function countdown() {
    phase = 'countdown';
    hidePanel();
    let n = 3;
    const tick = () => {
      if (paused) return;
      if (n === 0) {
        clearInterval(timer);
        fx.go();
        const c0 = cur();
        if (!timed) speak(c0.it.hold ? 'Vai. Aguenta firme.' : c0.it.test && c0.set === 1 ? 'Teste do mês. Faz o máximo que conseguires.' : c0.it.drop && c0.set === c0.it.sets ? 'Drop set. Quando falhares, passa para a mais fácil e continua.' : 'Vai. Desce em dois segundos, sobe com força.');
        showHint('Vai!', 900);
        phase = 'active';
        if (manual) startManual();
        return;
      }
      fx.tick();
      showHint(String(n), 900, 'big');
      n--;
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  function startManual() {
    manualCount = 0;
    manualT0 = performance.now();
    const { it } = cur();
    clearInterval(manualTick);
    if (timed) startClock();
    if (it.hold) manualTick = window.setInterval(() => !paused && setText(el.count, fmtTime(Math.floor((performance.now() - manualT0) / 1000))), 250);
  }

  /** +1 rep: conta à mão a que a câmara falhou. */
  function tapRep() {
    if (phase !== 'active' || paused || cur().it.hold) return;
    if (!manual) {
      tapped++;
      const n = reps() + tapped, t = performance.now();
      setText(el.count, String(n));
      fx.weak();
      speak(String(n));
      lastRepAt = lastMoveAt = t;
      hitTarget(n, t);
      progressSaved();
      return;
    }
    manualCount++;
    setText(el.count, String(manualCount));
    fx.rep(1);
    speak(String(manualCount));
    if (timed) hitTarget(manualCount, performance.now());
    else if (manualCount === cur().it.target) el.endSet.classList.add('glow');
    progressSaved();
  }

  const reps = () => (tracker && countsReps(tracker) ? tracker.count : 0);
  function hitTarget(count: number, t: number) {
    if (count < cur().it.target || targetHitAt) return;
    targetHitAt = t;
    if (timed) {
      if (!toBeat) return;
      fx.unlock();
      speak('Novo recorde! Continua.');
      return showHint('Novo recorde! Continua', 2000, 'gold');
    }
    el.endSet.classList.add('glow');
    showHint('Alvo! Mais uma para bónus?', 1500);
  }

  /** idle: segundos já parado quando a série se fechou sozinha, que contam como descanso. */
  function endSet(idle = 0) {
    if (phase !== 'active' || !tracker) return;
    const { it } = cur();
    clearInterval(manualTick);
    const log = partial() ?? { ex: it.ex, done: 0, target: it.target, ...(manual ? { manual: true } : {}) };
    if (it.test && cur().set === 1 && log.done) log.t = true;
    logs.push(log);
    phase = 'rest'; // a série já está em logs: não volta a contar como série em curso
    progressSaved();
    fx.setDone();
    if (timed) speak(`Tempo! ${repsText(log.done)}.`);
    else speak(log.done >= it.target ? 'Série concluída!' : 'Série terminada');
    stepIdx++;
    if (stepIdx >= steps.length) return lastEffort();
    rest(log.done >= it.target, idle);
  }

  const FELT = ['Fácil', 'Bom', 'Quase falhei'];
  /** Um toque diz como custou a série que acabou, e acerta o próximo treino. */
  const effortBar = () => {
    const l = logs[logs.length - 1];
    return kind === 'snack' || kind === 'mobility' || !l?.done ? '' : `<div class="effort"><small>Como custou?</small><div class="seg three">${FELT.map((t, i) => `<button class="${l.e === i ? 'on' : ''}" data-action="effort" data-v="${i}">${t}</button>`).join('')}</div></div>`;
  };
  /** Acerta à mão a série que acabou: a câmara pode ter contado a mais ou a menos. */
  const fixBar = () => {
    const l = logs[logs.length - 1];
    return !l || EX[l.ex]!.detect.kind === 'hold' ? '' : `<div class="stepper fix"><button class="btn secondary" data-action="fix" data-v="-1" aria-label="Tirar uma rep">−</button><span><b id="fixN">${l.done}</b> reps nesta série</span><button class="btn secondary" data-action="fix" data-v="1" aria-label="Juntar uma rep">+</button></div>`;
  };
  function fixSet(d: number) {
    const l = logs[logs.length - 1];
    if (!l || phase !== 'rest' || l.done + d < 0) return;
    l.done += d;
    if (!l.manual) {
      if (d > 0) l.m = (l.m ?? 0) + 1; // junta à mão: vale um terço, como no +1 rep
      else if (l.m) l.m--;
      const seen = l.done - (l.m ?? 0);
      if (l.g !== undefined) l.g = Math.min(l.g, seen);
      if (l.a !== undefined) l.a = Math.min(l.a, seen);
    }
    setText($('#fixN'), String(l.done));
    progressSaved();
  }
  /** Depois da última série não há descanso: pergunta aqui e fecha sozinho. */
  function lastEffort() {
    phase = 'rest';
    const bar = effortBar();
    if (!bar) return finish();
    showPanel(`<div class="rest"><small class="tag">Última série feita</small><h2>Acabaste</h2>${fixBar()}${bar}<button class="btn big" data-action="finish">Ver o resultado</button></div>`);
    waitEnd();
  }
  function waitEnd() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (paused) return;
      clearInterval(timer);
      finish();
    }, 8000);
  }

  function rest(hit: boolean, idle: number) {
    phase = 'rest';
    const next = cur();
    const ne = EX[next.it.ex]!;
    const before = steps[stepIdx - 1]!, swap = swaps(before, next);
    const known = next.set > 1; // já viu a explicação deste exercício
    const move = before.it !== next.it && EX[before.it.ex]!.camera !== ne.camera;
    // Descanso adaptado: mais quando a série falhou o alvo por muito, menos para isometrias e mobilidade.
    const prev = logs[logs.length - 1];
    const short = prev && prev.target > 0 && prev.done < prev.target * 0.7;
    const full = next.it.hold || EX[before.it.ex]!.detect.kind === 'hold' ? Math.min(60, state.settings.restSec) : state.settings.restSec + (short ? 30 : 0);
    let left = idle ? Math.max(20, (swap ? halfRest(full) : full) - idle) : swap ? halfRest(full) : full;
    const render = () =>
      showPanel(`<div class="rest">
        <small class="tag">${hit ? 'Alvo cumprido' : 'Série registada'}</small>
        <h2>Descanso</h2>
        <div class="rest-time">${fmtTime(left)}</div>
        ${fixBar()}${effortBar()}
        <div class="row"><button class="btn secondary" data-action="less" aria-label="Tirar 15 segundos">−15 s</button><button class="btn secondary" data-action="more" aria-label="Juntar 15 segundos">+15 s</button></div>
        <button class="btn big" data-action="skipRest">Começar já</button>${cam ? HAND : ''}
        <div class="next">${exFigure(ne, 'tiny')}<div><small>A seguir</small><b>${ne.name}</b><small>Série ${next.set} de ${next.it.sets} · ${next.it.hold ? fmtTime(next.it.target) : repsText(next.it.target)}${next.it.kg ? ` com ${kgText(next.it.kg)}` : ''}</small></div></div>
        ${move && known ? `<p class="small muted">${ne.camera}</p>` : ''}
        ${musicBar()}
      </div>`);
    // Conta pelo relógio: com a app atrás (no Spotify, por exemplo) o Android atrasa os temporizadores.
    let seenAt = Date.now(), endAt = seenAt + left * 1000;
    const shown = () => {
      const t = el.panel.querySelector('.rest-time');
      if (t) t.textContent = fmtTime(left);
    };
    render();
    // Descanso guiado por voz: o que vem a seguir, uma dica de técnica e a contagem final.
    const cues = ne.cues ?? [];
    const tip = cues.length ? cues[(next.set - 1) % cues.length] : '';
    const restLine = `Boa. Respira. A seguir, ${ne.name}.`;
    setTimeout(() => phase === 'rest' && speak(restLine), 1400);
    const done = () => {
      clearInterval(timer);
      if (known) {
        prepareHud(next.it, next.set);
        countdown();
      } else intro();
    };
    restCtl = {
      more: () => {
        left += 15;
        endAt += 15_000;
        shown();
      },
      // Nunca salta de repente para a série: ficam sempre 3 s de contagem.
      less: () => {
        const to = Math.max(Math.min(left, 3), left - 15);
        endAt -= (left - to) * 1000;
        left = to;
        shown();
      },
      skip: done,
    };
    timer = setInterval(() => {
      const now = Date.now();
      if (paused) endAt += now - seenAt;
      seenAt = now;
      if (paused) return;
      const was = left;
      left = Math.max(0, Math.ceil((endAt - now) / 1000));
      if (left <= 0 && document.visibilityState === 'visible') return done(); // com a app atrás, espera que ele volte
      if (left === was) return;
      if (left <= 3 && left > 0) {
        fx.tick();
        speak(String(left));
      }
      if (was > 20 && left <= 20 && left > 10 && tip) speak(`Dica: ${tip}`);
      if (was > 10 && left <= 10 && left > 3) speak('Dez segundos. Prepara-te.');
      shown();
    }, 200);
  }

  function finish() {
    if (phase === 'done') return;
    // Sair a meio de uma série também a guarda.
    const p = partial();
    if (p) logs.push(p);
    phase = 'done';
    musicEnded();
    cleanup();
    // Saída sempre à vista, e ao fim de 3 s sai sozinho se o ecrã seguinte não abrir.
    showPanel('<div class="intro"><h2>A guardar…</h2><button class="btn secondary" data-action="quit">Voltar ao início</button></div>');
    setTimeout(() => root.isConnected && goHome(), 3000);
    if (!logs.some((l) => l.done > 0)) {
      // Saltou tudo: não há nada para guardar.
      clearDraft();
      toast('Não fizeste nenhuma série: nada foi guardado');
      location.replace('#/');
      return;
    }
    const had = state.history.length;
    try {
      const summary = finishSession(state, kind, items, logs, xp, bestCombo, new Date(), name);
      save();
      clearDraft();
      onDone(summary);
    } catch (e) {
      report('acabar treino', e);
      if (state.history.length > had) clearDraft(); // já entrou no histórico; senão o rascunho recupera-o no início
      save();
      toast('Houve um erro no fim, mas as séries ficaram guardadas');
      goHome();
    }
  }

  function skipExercise() {
    const { it } = cur();
    // A alternar, as séries dele estão intercaladas com as do par.
    for (let i = steps.length - 1; i >= stepIdx; i--) if (steps[i]!.it === it) steps.splice(i, 1);
    if (stepIdx >= steps.length) return finish();
    if (cur().set === 1) return intro();
    prepareHud(cur().it, cur().set);
    countdown();
  }

  // ---------- frames ----------
  function onFrame(lm: Landmark[] | null, t: number) {
    if (phase === 'done') return;
    if (canvas.width !== video.videoWidth && video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const color = t < flash ? BAD : lm ? GOOD : IDLE;
    drawSkeleton(canvas, lm, color);
    stage.classList.toggle('seen', !!lm);
    if ((phase === 'intro' || phase === 'rest') && !paused && stepIdx < steps.length) return onHand(lm, t);
    if (phase !== 'active' || paused || !tracker) return;
    const { it } = cur();
    if (video.videoWidth) tracker.aspect = video.videoWidth / video.videoHeight;

    if (countsReps(tracker)) {
      const f = tracker.update(lm, t);
      el.depth.style.transform = `scaleY(${f.depth.toFixed(3)})`;
      // Contorno para acertar a posição, só enquanto calibra.
      const want = 'calib' in f && f.calib !== null && tracker instanceof GapCounter ? frameGuide(tracker.pose) : '';
      if (guideKey !== want) guide.innerHTML = guideKey = want;
      if (f.event?.type === 'rep') onRep(it, f.count + tapped, f.event.grade, f.event.quality, t);
      else if (f.event?.type === 'reject') onReject(f.event.msg, t);
      else if ('calib' in f && typeof f.calib === 'number') showHint(`${f.hint ?? ''} ${Math.round(f.calib * 100)}%`, 400, 'soft');
      else if (f.hint) showHint(f.hint, 400, 'soft');
      const down = f.depth > 0.5;
      if (f.event || (down && !wasDown)) lastMoveAt = t;
      wasDown = down;
      if (timed) {
        if (!clockT0 && lm && (f.count > 0 || !('calib' in f) || f.calib === null)) startClock();
        return;
      }
      if (targetHitAt && t - lastRepAt > AUTO_END_MS) return endSet();
      // Falhou antes do alvo: não tem de se levantar para tocar em "Terminar série".
      const idle = lastRepAt ? t - Math.max(lastRepAt, lastMoveAt) : 0;
      if (idle > IDLE_END_MS) return endSet(Math.round(idle / 1000));
      if (idle > IDLE_WARN_MS) {
        if (!idleSaid) speak('Paraste? Fecho a série em cinco segundos.');
        const n = Math.ceil((IDLE_END_MS - idle) / 1000);
        if (n !== idleSaid) showHint(`Série fecha em ${n}. Faz uma rep para continuar`, 1100, 'gold');
        idleSaid = n;
      } else idleSaid = 0;
    } else {
      const f = tracker.update(lm, t);
      setText(el.count, fmtTime(f.seconds));
      checkRecord(it, Math.floor(f.seconds));
      stage.classList.toggle('holding', f.valid);
      // Se a câmara não reconhecer a posição, um toque põe o tempo a contar.
      $('#inPos').hidden = f.valid;
      const want = !f.valid && f.seconds === 0 && tracker.pose ? frameGuide(tracker.pose) : '';
      if (guideKey !== want) guide.innerHTML = guideKey = want;
      if (!f.valid && f.hint) showHint(f.hint, 400, 'soft');
      while (holdXpSecs + 1 <= f.seconds) {
        holdXpSecs++;
        addXp(holdXpPerSec(it.ex), false);
        if (holdXpSecs % 10 === 0) speak(String(holdXpSecs));
        progressSaved();
      }
      if (f.seconds >= it.target && !targetHitAt) {
        targetHitAt = t;
        fx.setDone();
        speak('Alvo! Aguenta mais se conseguires');
        el.endSet.classList.add('glow');
      }
      invalidSince = f.valid ? 0 : invalidSince || t;
      if (targetHitAt && invalidSince && t - invalidSince > 1200) endSet();
    }
  }

  /** Mão no ar: o botão enche e, ao fim de um segundo, começa a série ou salta o resto do descanso. */
  function onHand(lm: Landmark[] | null, t: number) {
    if (video.videoWidth) hand.aspect = video.videoWidth / video.videoHeight;
    const p = hand.update(lm, t);
    el.panel.querySelector<HTMLElement>('[data-action=ready], [data-action=skipRest]')?.style.setProperty('--hand', String(p));
    if (p < 1) return;
    fx.go();
    if (phase === 'intro') countdown();
    else restCtl.skip();
  }

  function onRep(it: PlannedItem, count: number, grade: Grade, quality: number, t: number) {
    setQ += quality;
    if (grade === 'A') setA++;
    el.grade.className = `grade show g${grade}`;
    el.grade.textContent = `${GRADE_TEXT[grade]} · ${Math.round(quality * 100)}`;
    if (quality >= GOOD_FORM) setGood++;
    clearTimeout(gradeT);
    gradeT = window.setTimeout(() => (el.grade.className = 'grade'), 700);
    combo++;
    bestCombo = Math.max(bestCombo, combo);
    lastRepAt = t;
    setText(el.count, String(count));
    el.count.classList.remove('pop');
    void el.count.offsetWidth;
    el.count.classList.add('pop');
    // Som diferente para rep contada mas fraca (não dá minutos), e frases curtas como um treinador.
    const good = quality >= GOOD_FORM;
    if (good) fx.rep(combo);
    else fx.weak();
    const left = it.target - count;
    speak(!good ? `${count}, mais fundo` : timed ? String(count) : left === 2 ? `${count}. Só mais duas` : left === 0 ? `${count}. Boa!` : String(count));
    addXp(repXp(it.ex) * comboMult(combo) * GRADE_MULT[grade], true);
    checkRecord(it, count);
    const m = comboMult(combo);
    el.combo.innerHTML = combo >= 3 ? `<b>${combo}</b> combo${m > 1 ? ` <i>×${m.toFixed(1)}</i>` : ''}` : '';
    hitTarget(count, t);
    progressSaved();
  }

  function onReject(msg: string, t: number) {
    combo = 0;
    flash = t + 500;
    el.combo.innerHTML = '';
    fx.reject();
    speak(msg);
    showHint(`✕ ${msg}`, 1600, 'bad');
  }

  function addXp(n: number, float: boolean) {
    xp += n;
    setText(el.xp, String(Math.round(xp)));
    if (!float) return;
    const f = document.createElement('span');
    f.textContent = `+${Math.round(n)}`;
    el.floaters.append(f);
    setTimeout(() => f.remove(), 1000);
  }

  function showHint(text: string, ms: number, cls = '') {
    const now = performance.now();
    // Mensagens importantes não são tapadas por dicas suaves.
    if (cls === 'soft' && now < hintUntil) return;
    hintUntil = cls === 'soft' ? 0 : now + ms;
    el.hint.className = `hint show ${cls}`;
    setText(el.hint, text);
    clearTimeout((showHint as unknown as { t?: number }).t);
    (showHint as unknown as { t?: number }).t = window.setTimeout(() => (el.hint.className = 'hint'), ms);
  }

  // ---------- ações ----------
  bind(root, {
    ready: countdown,
    skip: skipExercise,
    change,
    endSet: () => endSet(),
    tap: tapRep,
    inPos: () => {
      if (!(tracker instanceof HoldTimer) || phase !== 'active') return;
      tracker.force();
      $('#inPos').hidden = true;
      fx.go();
    },
    effort: (b) => {
      const l = logs[logs.length - 1];
      if (!l || phase !== 'rest') return;
      l.e = Number(b.dataset.v) as 0 | 1 | 2;
      for (const x of b.parentElement!.children) x.classList.toggle('on', x === b);
      progressSaved();
      if (stepIdx >= steps.length) finish();
    },
    fix: (b) => {
      fixSet(Number(b.dataset.v));
      if (stepIdx >= steps.length) waitEnd(); // mais 8 s para acabar de acertar
    },
    finish: () => {
      clearInterval(timer);
      finish();
    },
    ...musicActions,
    more: () => restCtl.more(),
    less: () => restCtl.less(),
    skipRest: () => restCtl.skip(),
    flip: async () => {
      if (!cam) return;
      const from = cam.facing;
      try {
        await cam.open(from === 'user' ? 'environment' : 'user');
      } catch {
        toast('Não consegui abrir a outra câmara');
        await cam.open(from);
      }
      stage.classList.toggle('mirror', cam.facing === 'user');
    },
    quit: () => {
      if (phase === 'done') return goHome();
      if (paused) return;
      const sets = allSets().filter((l) => l.done > 0);
      paused = true;
      pausedAt = performance.now();
      const m = modal(`<h2>Sair do treino?</h2>
        <p>${sets.length ? `Tens <b>${sessionMinutes(state, sets)} min</b> ganhos neste treino${sessionMinutes(state, sets) > bankRoom(state) ? `, mas no saldo só cabem ${bankRoom(state)}` : ''}. Guardar mantém-nos${freeEx ? '' : ', mas só conta como treino completo com 75% das séries'}.` : 'Ainda não fizeste nenhuma rep.'}</p>
        <div class="col">
          <button class="btn" data-close>Continuar a treinar</button>
          ${stepIdx < steps.length ? '<button class="btn secondary" id="skipEx">Saltar este exercício</button>' : ''}
          ${sets.length ? '<button class="btn secondary" id="saveQuit">Guardar e sair</button>' : ''}
          <button class="btn danger" id="quit">Sair sem guardar</button>
        </div>`, () => {
        // Os relógios da série não contam o tempo do diálogo.
        const gap = performance.now() - pausedAt;
        manualT0 += gap;
        if (clockT0) clockT0 += gap;
        if (lastRepAt) lastRepAt += gap;
        if (lastMoveAt) lastMoveAt += gap;
        invalidSince = 0;
        paused = false;
      });
      $('#quit', m.el).onclick = () => {
        m.close();
        phase = 'done';
        cleanup();
        clearDraft();
        goHome();
      };
      m.el.querySelector<HTMLElement>('#skipEx')?.addEventListener('click', () => {
        m.close();
        clearInterval(timer);
        const p = partial(); // o que já fez desta série fica
        if (p) logs.push(p);
        tracker = null;
        skipExercise();
      });
      m.el.querySelector<HTMLElement>('#saveQuit')?.addEventListener('click', () => {
        m.close();
        finish();
      });
    },
  });
}
