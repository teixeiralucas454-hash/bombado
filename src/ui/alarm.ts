// Despertador: página de definições e o ecrã que só se desliga com flexões contadas pela câmara.
import { EX } from '../data/exercises';
import { clearDraft, saveDraft } from '../game/draft';
import { GOOD_FORM, sessionMinutes } from '../game/extras';
import { finishSession } from '../game/finish';
import { confetti, fx, speak } from '../game/fx';
import { matched, phraseDone, pickPhrase } from '../game/phrase';
import { alarm, setRinging, type AlarmStatus } from '../native/alarm';
import { isAndroidApp } from '../native/blocker';
import { drawSkeleton, getLandmarker, PoseCamera } from '../pose/camera';
import { GapCounter, type Landmark } from '../pose/engine';
import { save, state } from '../store';
import type { GapSpec, SetLog } from '../types';
import { $, app, bind, esc, goHome, modal, report, toast, within } from './dom';
import { frameGuide } from './guide';
import { icon } from './icons';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const QUIET_MS = 10_000; // silêncio que cada movimento dá
const push = (n: number) => `${n} ${n === 1 ? 'flexão' : 'flexões'}`;

export async function alarmScreen() {
  if (!isAndroidApp()) return goHome();
  const a = await alarm();
  const st = (await within(a.status(), 3000).catch(() => undefined)) ?? ({ reps: 3, ringing: true, test: false } as AlarmStatus);
  if (!st.ringing) {
    setRinging(false);
    return goHome();
  }
  const goal = Math.max(1, st.reps);
  let count = 0, good = 0, aCount = 0, q = 0;
  let over = false;
  let cam: PoseCamera | null = null;
  let guideKey = '';
  let loudAt = 0;
  let wasDown = false;

  app.innerHTML = `
  <main class="session alarm">
    <div class="stage mirror"><video id="vid" playsinline muted></video><canvas id="cv"></canvas></div>
    <header class="alarm-top"><b id="clock"></b><span id="state">A preparar a câmara…</span></header>
    <div class="counter"><b id="count">0</b><small>/ ${goal}</small></div>
    <div class="guide" id="guide"></div>
    <div class="hint" id="hint"></div>
    <footer class="alarm-foot">
      ${st.test ? '<button class="btn primary" data-action="endTest">Parar o teste</button>' : ''}
      <button class="btn text" data-action="phrase">Não consigo fazer flexões</button>
    </footer>
  </main>`;
  const root = app.querySelector<HTMLElement>('.alarm')!;
  const canvas = $<HTMLCanvasElement>('#cv'), video = $<HTMLVideoElement>('#vid');
  const info = $('#state'), hint = $('#hint'), guide = $('#guide'), counter = $('#count');
  const say = (t: string, cls = 'soft') => {
    hint.className = `hint show ${cls}`;
    if (hint.textContent !== t) hint.textContent = t;
  };
  const clock = () => ($('#clock').textContent = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }));
  clock();

  const hush = () => {
    loudAt = Date.now() + QUIET_MS;
    void a.quiet({ ms: QUIET_MS }).catch(() => {});
  };
  const timer = window.setInterval(() => {
    clock();
    if (over) return;
    const quiet = Date.now() < loudAt;
    info.textContent = quiet ? (count ? `Continua, faltam ${goal - count}` : 'Som baixo. Começa já') : `Faz ${push(goal - count)} para desligar`;
    root.classList.toggle('loud', !quiet);
  }, 500);
  const onVis = () => {
    if (document.visibilityState === 'visible' && !over && cam?.dead) void cam.open('user').catch((e) => report('câmara do alarme', e));
  };
  document.addEventListener('visibilitychange', onVis);
  const close = () => {
    over = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVis);
    cam?.close();
  };
  window.addEventListener('hashchange', close, { once: true });

  /** Desliga mesmo o som antes de sair do ecrã; se o Android não responder, tenta outra vez. */
  async function silence() {
    for (let i = 0; i < 3; i++) {
      try {
        await within(a.stop(), 2000);
        const s = await within(a.status(), 2000);
        if (!s || !s.ringing) break;
      } catch (e) {
        report('parar alarme', e);
      }
    }
    setRinging(false);
  }

  const log = (): SetLog => ({ ex: 'pushup', done: count, target: goal, a: aCount, g: good, q: count ? q / count : 0 });
  const items = [{ slot: 'free', ex: 'pushup', sets: 1, target: goal, hold: false, noProgress: true }];

  async function awake() {
    close();
    fx.setDone();
    confetti(120);
    speak('Bom dia! Já estás acordado.');
    await silence();
    let min = 0;
    try {
      const r = finishSession(state, 'snack', items, [log()], 0, count);
      min = r.minutes - r.lost;
      save();
      clearDraft();
    } catch (e) {
      report('flexões do alarme', e);
    }
    toast(min ? `Bom dia! +${min} min pelas flexões` : 'Bom dia! O saldo de reels já está cheio', 4000);
    goHome();
  }

  bind(root, {
    endTest: async () => {
      close();
      await silence();
      clearDraft();
      toast('O alarme funciona');
      location.replace('#/profile/alarm');
    },
    phrase: () => typePhrase(async () => {
      close();
      await silence();
      toast('Alarme desligado. As flexões ficam para logo.');
      goHome(); // as flexões que fez até aqui são recuperadas do rascunho
    }),
  });

  try {
    const detector = await getLandmarker(state.settings.model);
    if (over) return;
    cam = new PoseCamera(video, detector);
    await cam.open('user');
    if (over) return cam.close();
  } catch (e) {
    report('câmara do alarme', e);
    if (!over) say('A câmara não abriu. Usa o botão de baixo.', 'bad');
    return;
  }
  const tracker = new GapCounter(EX['pushup']!.detect as GapSpec);
  cam.onFail = () => say('A câmara não está a responder. Usa o botão de baixo.', 'bad');
  cam.start((lm: Landmark[] | null, t: number) => {
    if (over) return;
    if (video.videoWidth && canvas.width !== video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    drawSkeleton(canvas, lm, lm ? '#c6ff3d' : 'rgba(255,255,255,.55)');
    if (video.videoWidth) tracker.aspect = video.videoWidth / video.videoHeight;
    const calibrating = tracker.calibrated === false;
    const f = tracker.update(lm, t);
    const want = f.calib !== null ? frameGuide(tracker.pose) : '';
    if (want !== guideKey) guide.innerHTML = guideKey = want;
    // Baixa o som quando fica em posição e em cada descida; ficar parado em prancha não chega.
    if (calibrating && tracker.calibrated) {
      hush();
      speak('Vai');
    }
    const down = f.visible && f.calib === null && f.depth > 0.5;
    if (down && !wasDown) hush();
    wasDown = down;
    if (f.event?.type === 'rep') {
      count = f.count;
      q += f.event.quality;
      if (f.event.quality >= GOOD_FORM) good++;
      if (f.event.grade === 'A') aCount++;
      counter.textContent = String(count);
      fx.rep(count);
      hush();
      saveDraft({ kind: 'snack', items, logs: [log()], xp: 0, bestCombo: count });
      if (count >= goal) return void awake();
      speak(String(count));
      say(`Boa, mais ${sessionMinutes(state, [log()])} min`);
    } else if (f.event?.type === 'reject') say(`✕ ${f.event.msg}`, 'bad');
    else if (typeof f.calib === 'number') say(`${f.hint ?? ''} ${Math.round(f.calib * 100)}%`);
    else if (f.hint) say(f.hint);
  });
}

/** Emergência: a frase inteira, letra a letra, sem colar e sem erros. O alarme continua a tocar. */
function typePhrase(done: () => void) {
  const phrase = pickPhrase();
  const m = modal(`<h2>Escreve isto sem erros</h2>
    <p class="phrase" id="phr"></p>
    <textarea id="phrIn" rows="4" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Escreve a frase"></textarea>
    <p class="small muted" id="phrErr">Maiúsculas, acentos e vírgulas contam. Não dá para colar.</p>
    <button class="btn secondary" data-close>Afinal faço as flexões</button>`);
  m.el.classList.add('phrase-modal');
  const inp = $<HTMLTextAreaElement>('#phrIn', m.el);
  const draw = () => {
    const ok = matched(phrase, inp.value);
    const bad = ok < inp.value.trimEnd().length;
    $('#phr', m.el).innerHTML = `<b>${esc(phrase.slice(0, ok))}</b>${esc(phrase.slice(ok))}`;
    $('#phrErr', m.el).textContent = bad ? `Erro na letra ${ok + 1}. Apaga até aí.` : inp.value ? `${ok} de ${phrase.length} letras` : 'Maiúsculas, acentos e vírgulas contam. Não dá para colar.';
    inp.classList.toggle('bad', bad);
  };
  let before = '';
  inp.addEventListener('paste', (e) => e.preventDefault());
  inp.addEventListener('drop', (e) => e.preventDefault());
  inp.addEventListener('input', () => {
    // O teclado pode colar sem evento "paste": um salto grande de letras é recusado.
    if (inp.value.length - before.length > 20) inp.value = before;
    before = inp.value;
    draw();
    if (phraseDone(phrase, inp.value)) {
      m.close();
      done();
    }
  });
  draw();
  inp.focus();
}

// ---------------------------------------------------------------- definições
const when = (t: number) => {
  const m = Math.round((t - Date.now()) / 60_000);
  const h = Math.floor(m / 60);
  return `Toca ${new Date(t).toLocaleDateString('pt-PT', { weekday: 'long' })}, daqui a ${h ? `${h} h ` : ''}${m % 60} min`;
};

/** A câmara tem de estar autorizada de véspera: às 7 da manhã não é hora de pedir permissões. */
async function askCamera() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

export async function alarmCard(el: HTMLElement) {
  const a = await alarm();
  let s = await a.status();
  const draw = () => {
    const days = new Set(s.days.split(',').filter(Boolean).map(Number));
    const missing = [
      !s.notifications && ['notifications', 'As notificações estão desligadas. Sem elas o alarme pode tocar sem abrir o ecrã.', 'Ligar notificações'],
      !s.exact && ['exact', 'O Android não deixa a app marcar alarmes à hora certa.', 'Permitir alarmes'],
      !s.fullScreen && ['fullScreen', 'Falta deixar o alarme abrir com o telemóvel bloqueado.', 'Permitir ecrã inteiro'],
    ].filter(Boolean) as [string, string, string][];
    el.innerHTML = `
      <label class="toggle"><input type="checkbox" data-al="on" ${s.on ? 'checked' : ''}><span>Despertador</span></label>
      <label class="alarm-time"><input type="time" data-al="time" aria-label="Hora" value="${String(Math.floor(s.minutes / 60)).padStart(2, '0')}:${String(s.minutes % 60).padStart(2, '0')}"></label>
      <p class="small ${s.on ? 'ok' : 'muted'}">${s.on && s.next ? when(s.next) : 'Desligado'}</p>
      <div class="chips days-away">${WEEK.map((d) => `<button class="chip-btn ${days.has(d) ? 'on' : ''}" data-day="${d}" aria-pressed="${days.has(d)}">${'DSTQQSS'[d]}</button>`).join('')}</div>
      <p class="small muted">${days.size ? 'Repete nestes dias.' : 'Sem dias escolhidos toca só uma vez.'}</p>
      <div class="stepper"><span>Flexões para desligar</span><button class="btn secondary" data-step="-1" aria-label="Menos">−</button><b>${s.reps}</b><button class="btn secondary" data-step="1" aria-label="Mais">+</button></div>
      ${s.on ? missing.map(([k, t, b]) => `<div class="warnbox"><p class="small">${t}</p><button class="btn secondary" data-fix="${k}">${b}</button></div>`).join('') : ''}
      <button class="btn secondary" data-al-test>${icon('alarm', 18)} Testar daqui a 15 segundos</button>`;
  };
  const set = async (c: Parameters<typeof a.configure>[0]) => {
    s = await a.configure(c);
    draw();
  };
  const fail = (e: unknown) => {
    report('alarme', e);
    toast('Não consegui guardar o alarme. Tenta outra vez.');
    draw();
  };
  const ready = async () => {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await within(LocalNotifications.requestPermissions(), 60_000).catch(() => {});
    if (!(await askCamera())) toast('Autoriza a câmara: sem ela só desligas o alarme a escrever a frase.', 5000);
  };
  el.onchange = (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.al === 'on') void (async () => {
      const on = t.checked;
      if (on) await ready();
      await set({ on });
    })().catch(fail);
    if (t.dataset.al === 'time' && t.value) {
      const [h, m] = t.value.split(':').map(Number) as [number, number];
      void set({ minutes: h * 60 + m }).catch(fail);
    }
  };
  el.onclick = (e) => {
    const t = e.target as HTMLElement;
    const day = t.closest<HTMLElement>('[data-day]')?.dataset.day;
    const step = t.closest<HTMLElement>('[data-step]')?.dataset.step;
    const fix = t.closest<HTMLElement>('[data-fix]')?.dataset.fix;
    if (day !== undefined) {
      const d = new Set(s.days.split(',').filter(Boolean));
      if (!d.delete(day)) d.add(day);
      void set({ days: [...d].sort().join(',') }).catch(fail);
    }
    if (step) void set({ reps: Math.max(1, Math.min(50, s.reps + Number(step))) }).catch(fail);
    if (fix) void a.openSettings({ what: fix as 'notifications' }).catch(fail);
    if (t.closest('[data-al-test]')) void ready().then(() => a.test({ ms: 15_000 })).then(() => toast('Bloqueia o telemóvel agora. Toca daqui a 15 segundos.', 5000)).catch(fail);
  };
  const refresh = () => {
    if (!el.isConnected) return document.removeEventListener('visibilitychange', refresh);
    if (document.visibilityState === 'visible') void a.status().then((n) => { s = n; draw(); }).catch(() => {});
  };
  document.addEventListener('visibilitychange', refresh);
  draw();
}
