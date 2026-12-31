// Despertador: página de definições e o ecrã que só se desliga com flexões contadas pela câmara.
import { EX } from '../data/exercises';
import { dayKey } from '../data/plan';
import { clearDraft, saveDraft } from '../game/draft';
import { GOOD_FORM, sessionMinutes } from '../game/extras';
import { finishSession } from '../game/finish';
import { confetti, fx, speak } from '../game/fx';
import { daysText, hourText, MAX_ALARMS, newAlarm, parseAlarms, type Alarm } from '../game/alarms';
import { check, pickPhrase } from '../game/phrase';
import { alarm, quiet, setRinging, settleNap, stopRinging, type AlarmStatus } from '../native/alarm';
import { isAndroidApp } from '../native/blocker';
import { drawSkeleton, getLandmarker, PoseCamera } from '../pose/camera';
import { GapCounter, type Landmark } from '../pose/engine';
import { save, state } from '../store';
import type { GapSpec, SetLog } from '../types';
import { $, app, bind, esc, goHome, modal, report, toast, within } from './dom';
import { frameGuide } from './guide';
import { icon } from './icons';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const QUIET_MS = 20_000; // depois do tempo inicial, silêncio que cada movimento ou letra certa dá
const PHRASE_MS = 90_000; // tempo calado para escrever a frase
const pushMs = (reps: number) => Math.min(180_000, 60_000 + reps * 5000); // abrir a câmara, pousar o telemóvel e fazê-las
const push = (n: number) => `${n} ${n === 1 ? 'flexão' : 'flexões'}`;

/** Que alarme é este: sem isto, um esquecido na lista parecia tocar sozinho. */
function reason(s: AlarmStatus) {
  if (s.test || s.nap || !s.why || (s.whyMin ?? -1) < 0) return '';
  const own = `Alarme das ${hourText(s.whyMin!)}, ${daysText(s.whyDays ?? '').toLowerCase()}`;
  return s.why === 'adiado' ? `${own}. Foi adiado` : s.why === 'adormeceu' ? `${own}. Não disseste que estavas acordado` : own;
}

/** O ecrã do alarme está aberto e a funcionar (mudar de página fecha-o, e tem de se poder refazer). */
let live = false;

export async function alarmScreen() {
  if (!isAndroidApp()) return goHome();
  const a = await alarm();
  const st = (await within(a.status(), 3000).catch(() => undefined)) ?? ({ reps: 3, ringing: true, test: false, snoozeLeft: 0 } as AlarmStatus);
  if (live && document.querySelector('.alarm')) return; // já está aberto: dois ecrãs disputavam a câmara
  live = true;
  if (!st.ringing) {
    setRinging(false);
    return goHome();
  }
  const goal = Math.max(1, st.reps);
  let count = 0, good = 0, aCount = 0, q = 0;
  let over = false;
  let cam: PoseCamera | null = null;
  let started = false, typing = false;
  let frame: (lm: Landmark[] | null, t: number) => void = () => {};
  let guideKey = '';
  let loudAt = 0;
  let wasDown = false, lastY = 9;

  app.innerHTML = `
  <main class="session alarm">
    <div class="stage mirror"><video id="vid" playsinline muted></video><canvas id="cv"></canvas></div>
    <section class="ring" id="ring">
      <p class="eyebrow">${new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <b class="ring-time" id="bigClock"></b>
      <p class="lead">${st.nap ? 'Acabou a soneca' : st.test ? 'Isto é um teste' : `Acorda${state.profile?.name ? `, ${esc(state.profile.name)}` : ''}`}</p>
      ${reason(st) ? `<p class="muted">${reason(st)}</p>` : ''}
      <button class="btn big" data-action="begin">${icon('play', 20)} Começar: ${push(goal)}</button>
      ${st.snoozeLeft > 0 && !st.test ? `<button class="btn secondary" data-action="snooze">Adiar 5 min (${st.snoozeLeft === 1 ? 'última vez' : `mais ${st.snoozeLeft}`})</button>` : ''}
    </section>
    <header class="alarm-top"><b id="clock"></b><span id="state">A preparar a câmara…</span></header>
    <div class="counter"><b id="count">0</b><small>/ ${goal}</small></div>
    <div class="guide" id="guide"></div>
    <div class="hint" id="hint"></div>
    <footer class="alarm-foot">
      ${st.test ? `<button class="btn primary" data-action="endTest">${st.nap ? 'Já acordei' : 'Parar o teste'}</button>` : ''}
      ${st.nap ? '' : '<button class="btn text" data-action="phrase">Não consigo fazer flexões</button>'}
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
  const big = $('#bigClock');
  big.textContent = $('#clock').textContent;

  /** Cala já. Nunca encurta o tempo que ele ainda tem. */
  const hush = (ms = QUIET_MS) => {
    loudAt = Math.max(loudAt, Date.now() + ms);
    quiet(loudAt - Date.now());
  };
  /** Escolher flexões ou frase cala logo e dá tempo para as fazer. Repetir a escolha dá pouco, para não ser um adiar sem fim. */
  const given = new Set<string>();
  const giveTime = (what: 'push' | 'phrase', ms: number) => {
    hush(given.has(what) ? QUIET_MS : ms);
    given.add(what);
  };
  const timer = window.setInterval(() => {
    clock();
    big.textContent = $('#clock').textContent;
    if (over) return;
    const quiet = Date.now() < loudAt;
    const left = Math.ceil((loudAt - Date.now()) / 1000);
    info.textContent = quiet ? `${count ? `Faltam ${goal - count}` : 'Põe-te em posição'}. Volta a tocar em ${left} s` : `Faz ${push(goal - count)} para desligar`;
    const p = document.querySelector('#phrLeft');
    if (p) p.textContent = quiet ? `Volta a tocar em ${left} s` : 'Acabou o tempo. Continua a escrever para o calar.';
    root.classList.toggle('loud', !quiet);
  }, 500);
  const onVis = () => {
    if (document.visibilityState === 'visible' && !over && !typing && cam?.dead) void cam.open('user').catch((e) => report('câmara do alarme', e));
  };
  document.addEventListener('visibilitychange', onVis);
  const close = () => {
    over = true;
    live = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVis);
    cam?.close();
  };
  window.addEventListener('hashchange', close, { once: true });

  /** Primeiro cala o som, só depois o resto. Se o Android não confirmar, fica aqui com um botão para insistir. */
  async function silence() {
    over = true;
    if (await stopRinging()) return true;
    report('parar alarme', new Error('o Android não confirmou'));
    return new Promise<boolean>((ok) => {
      const m = document.createElement('div');
      m.className = 'ring stuck';
      m.innerHTML = '<h2>Já está feito, mas o som não parou</h2><button class="btn big">Desligar o som</button>';
      root.append(m);
      m.querySelector('button')!.onclick = async () => {
        if (await stopRinging()) ok(true);
        else toast('O Android não responde. Fecha a app nas recentes e volta a abrir.', 5000);
      };
    });
  }

  const log = (): SetLog => ({ ex: 'pushup', done: count, target: goal, a: aCount, g: good, q: count ? q / count : 0 });
  const items = [{ slot: 'free', ex: 'pushup', sets: 1, target: goal, hold: false, noProgress: true }];

  async function awake() {
    if (over) return;
    await silence();
    let min = 0;
    if (st.nap) await settleNap().catch((e) => report('soneca', e));
    try {
      const r = finishSession(state, 'snack', items, [log()], 0, count);
      min = r.minutes - r.lost;
      save();
      clearDraft();
    } catch (e) {
      report('flexões do alarme', e);
    }
    // A festa vem no fim: um erro aqui já não deixa o alarme a tocar.
    for (const step of [close, () => fx.setDone(), () => confetti(120), () => speak('Bom dia! Já estás acordado.')])
      try {
        step();
      } catch (e) {
        report('fim do alarme', e);
      }
    toast(min ? `Bom dia! +${min} min pelas flexões` : 'Bom dia! O saldo de reels já está cheio', 4000);
    goHome();
  }

  bind(root, {
    endTest: async () => {
      await silence();
      close();
      clearDraft();
      if (st.nap) {
        const min = await settleNap().catch((e) => (report('soneca', e), 0));
        if (min) toast(`Soneca de ${min} min registada`);
        return void location.replace('#/sleep');
      }
      toast('O alarme funciona');
      location.replace('#/sleep/alarm');
    },
    snooze: async () => {
      const r = await within(a.snooze(), 3000).catch(() => undefined);
      if (!r?.ok) return toast('Não deu para adiar');
      close();
      setRinging(false);
      toast('Volta a tocar daqui a 5 minutos');
      goHome();
    },
    begin: () => void begin(),
    // A câmara pára enquanto escreve: a deteção a correr por trás atrasava o teclado.
    phrase: () => {
      typing = true;
      cam?.close();
      giveTime('phrase', PHRASE_MS);
      typePhrase(() => hush(), async () => {
        if (over) return;
        await silence();
        close();
        toast('Alarme desligado. As flexões ficam para logo.');
        goHome(); // as flexões que fez até aqui são recuperadas do rascunho
      }, () => {
        typing = false;
        if (over) return;
        if (!started) return void begin(); // "Afinal faço as flexões" já é escolher: não volta ao ecrã a tocar
        giveTime('push', pushMs(goal - count));
        if (cam) void cam.open('user').then(() => cam!.start(frame)).catch((e) => report('câmara do alarme', e));
      });
    },
  });

  async function begin() {
    if (started) return;
    started = true;
    $('#ring').remove();
    giveTime('push', pushMs(goal));
    const slack = Date.now() + 120_000;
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
    frame = (lm: Landmark[] | null, t: number) => {
      if (over) return;
      if (video.videoWidth && canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      drawSkeleton(canvas, lm, lm ? '#3ecf7a' : 'rgba(255,255,255,.55)');
      if (video.videoWidth) tracker.aspect = video.videoWidth / video.videoHeight;
      const calibrating = tracker.calibrated === false;
      const f = tracker.update(lm, t);
      const want = f.calib !== null ? frameGuide(tracker.pose) : '';
      if (want !== guideKey) guide.innerHTML = guideKey = want;
      // Mais tempo calado quando fica em posição e em cada descida; ficar parado em prancha não chega.
      if (calibrating && tracker.calibrated) {
        hush();
        speak('Vai');
      }
      // Qualquer movimento a sério conta como estar a tentar, mesmo que a câmara ainda não conte a rep.
      const y = lm ? (lm[11]!.y + lm[12]!.y) / 2 : null;
      if (y !== null && Math.abs(y - lastY) > 0.04) {
        lastY = y;
        if (!calibrating || Date.now() < slack) hush();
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
    };
    if (!typing) cam.start(frame);
    else cam.close();
  }
}

/** Emergência: a frase inteira, por ordem, sem colar e sem trocar letras. Abrir cala logo o som; depois do tempo, cada letra certa cala-o mais um pouco. */
function typePhrase(moved: () => void, done: () => void, cancel: () => void) {
  const phrase = pickPhrase();
  let ok = false;
  const m = modal(`<h2>Escreve isto sem erros</h2>
    <p class="phrase" id="phr"></p>
    <textarea id="phrIn" rows="4" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Escreve a frase"></textarea>
    <p class="small muted" id="phrErr"></p>
    <p class="small" id="phrLeft"></p>
    <button class="btn secondary" data-close>Afinal faço as flexões</button>`, () => !ok && cancel());
  m.el.classList.add('phrase-modal');
  const inp = $<HTMLTextAreaElement>('#phrIn', m.el);
  const draw = () => {
    const c = check(phrase, inp.value);
    $('#phr', m.el).innerHTML = `<b>${esc(phrase.slice(0, c.at))}</b>${esc(phrase.slice(c.at))}`;
    $('#phrErr', m.el).textContent = c.wrong ? 'Há um erro. Apaga até à parte verde.' : inp.value ? `${Math.round((c.at / phrase.length) * 100)}% feito` : 'Acentos, vírgulas e maiúsculas não contam. Não dá para colar.';
    inp.classList.toggle('bad', c.wrong);
    return c.done;
  };
  let before = '', best = 0;
  inp.addEventListener('paste', (e) => e.preventDefault());
  inp.addEventListener('drop', (e) => e.preventDefault());
  inp.addEventListener('input', () => {
    if (ok) return;
    // O teclado pode colar sem evento "paste": um salto grande de letras é recusado.
    if (inp.value.length - before.length > 25) inp.value = before;
    before = inp.value;
    const at = check(phrase, inp.value).at;
    if (at > best) {
      best = at;
      moved();
    }
    if (draw()) {
      ok = true;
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
  return h >= 7 * 24 ? `Toca a ${new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}` : `Toca ${new Date(t).toLocaleDateString('pt-PT', { weekday: 'long' })}, daqui a ${h ? `${h} h ` : ''}${m % 60} min`;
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

const SOUNDS: [AlarmStatus['sound'], string][] = [['sirene', 'Sirene'], ['sino', 'Sino'], ['digital', 'Digital']];

export async function alarmCard(el: HTMLElement) {
  const a = await alarm();
  let s = await a.status();
  const list = () => parseAlarms(s.alarms);
  const draw = () => {
    const missing = [
      !s.notifications && ['notifications', 'As notificações estão desligadas. Sem elas o alarme pode tocar sem abrir o ecrã.', 'Ligar notificações'],
      !s.exact && ['exact', 'O Android não deixa a app marcar alarmes à hora certa.', 'Permitir alarmes'],
      !s.fullScreen && ['fullScreen', 'Falta deixar o alarme abrir com o telemóvel bloqueado.', 'Permitir ecrã inteiro'],
    ].filter(Boolean) as [string, string, string][];
    const l = list();
    el.innerHTML = `
      <p class="alarm-next ${s.next ? 'ok' : 'muted'}">${s.next ? when(s.next) : 'Nenhum alarme ligado'}</p>
      ${s.on ? missing.map(([k, t, b]) => `<div class="warnbox"><p class="small">${t}</p><button class="btn secondary" data-fix="${k}">${b}</button></div>`).join('') : ''}
      ${l.map((x) => `<div class="alarm-row ${x.on ? '' : 'off'}">
        <button class="alarm-open" data-edit="${x.id}" aria-label="Mudar o alarme das ${hourText(x.minutes)}"><b>${hourText(x.minutes)}</b><small>${daysText(x.days)} · ${push(x.reps)}</small></button>
        <label class="toggle"><input type="checkbox" data-on="${x.id}" ${x.on ? 'checked' : ''} aria-label="Ligar o alarme das ${hourText(x.minutes)}"><span></span></label></div>`).join('')}
      ${l.length < MAX_ALARMS ? `<button class="btn ${l.length ? 'secondary' : 'primary'}" data-new>${icon('plus', 18)} Novo alarme</button>` : ''}
      ${s.awayTo && s.awayTo >= dayKey(new Date()) ? `<label class="toggle"><input type="checkbox" data-opt="awayRing" ${s.awayRing ? 'checked' : ''}><span>Tocar também nas férias</span></label><p class="small muted">${s.awayRing ? 'Os alarmes da semana tocam como sempre.' : 'Nas férias marcadas, os alarmes da semana ficam calados. Os de uma vez tocam na mesma.'}</p>` : ''}
      <h3>Como toca</h3>
      <div class="seg three">${SOUNDS.map(([k, n]) => `<button class="${s.sound === k ? 'on' : ''}" data-sound="${k}">${n}</button>`).join('')}</div>
      <label class="toggle"><input type="checkbox" data-opt="ramp" ${s.ramp ? 'checked' : ''}><span>Começa baixo e sobe em 30 s</span></label>
      <label class="toggle"><input type="checkbox" data-opt="check" ${s.check ? 'checked' : ''}><span>Confirmar que fiquei acordado, 5 min depois</span></label>
      <label class="field">Adiar 5 minutos
        <select data-opt="snoozes">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${s.snoozes === n ? 'selected' : ''}>${n ? `Até ${n} ${n === 1 ? 'vez' : 'vezes'}` : 'Nunca'}</option>`).join('')}</select></label>
      <button class="btn secondary" data-al-test>${icon('alarm', 18)} Testar daqui a 15 segundos</button>`;
  };
  const set = async (c: Parameters<typeof a.configure>[0]) => {
    s = await a.configure(c);
    draw();
  };
  const put = (l: Alarm[]) => set({ alarms: JSON.stringify(l) });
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
  /** Folha para criar ou mudar um alarme. */
  const edit = (x: Alarm, isNew: boolean) => {
    const v = { ...x };
    const days = new Set(v.days.split(',').filter(Boolean).map(Number));
    const m = modal(`<h2>${isNew ? 'Novo alarme' : 'Mudar alarme'}</h2>
      <label class="alarm-time"><input type="time" id="alTime" aria-label="Hora" value="${hourText(v.minutes)}"></label>
      <div class="chips days-away">${WEEK.map((d) => `<button class="chip-btn ${days.has(d) ? 'on' : ''}" data-day="${d}" aria-pressed="${days.has(d)}">${'DSTQQSS'[d]}</button>`).join('')}</div>
      <p class="small muted" id="alDays">${daysText(v.days)}</p>
      <div class="stepper"><span>Flexões para desligar</span><button class="btn secondary" data-step="-1" aria-label="Menos">−</button><b id="alReps">${v.reps}</b><button class="btn secondary" data-step="1" aria-label="Mais">+</button></div>
      <button class="btn primary" id="alSave">Guardar</button>
      ${isNew ? '<button class="btn text" data-close>Cancelar</button>' : '<button class="btn danger" id="alDel">Apagar alarme</button>'}`);
    m.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const day = t.closest<HTMLElement>('[data-day]'), step = t.closest<HTMLElement>('[data-step]')?.dataset.step;
      if (day) {
        const d = Number(day.dataset.day);
        if (!days.delete(d)) days.add(d);
        day.classList.toggle('on', days.has(d));
        day.setAttribute('aria-pressed', String(days.has(d)));
        v.days = [...days].sort().join(',');
        $('#alDays', m.el).textContent = daysText(v.days);
      }
      if (step) $('#alReps', m.el).textContent = String((v.reps = Math.max(1, Math.min(50, v.reps + Number(step)))));
    });
    $('#alSave', m.el).onclick = () => {
      const [h, mi] = $<HTMLInputElement>('#alTime', m.el).value.split(':').map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(mi)) return toast('Escolhe a hora');
      v.minutes = h! * 60 + mi!;
      v.on = true;
      m.close();
      void ready().then(() => put([...list().filter((y) => y.id !== v.id), v])).then(() => toast(s.next ? when(s.next) : 'Guardado', 3500)).catch(fail);
    };
    m.el.querySelector<HTMLElement>('#alDel')?.addEventListener('click', () => {
      m.close();
      void put(list().filter((y) => y.id !== v.id)).catch(fail);
    });
  };
  el.onchange = (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const id = Number(t.dataset.on);
    if (id) {
      const on = (t as HTMLInputElement).checked;
      void (on ? ready() : Promise.resolve()).then(() => put(list().map((x) => (x.id === id ? { ...x, on } : x)))).catch(fail);
    }
    if (t.dataset.opt === 'snoozes') void set({ snoozes: Number(t.value) }).catch(fail);
    else if (t.dataset.opt) void set({ [t.dataset.opt]: (t as HTMLInputElement).checked }).catch(fail);
  };
  el.onclick = (e) => {
    const t = e.target as HTMLElement;
    const id = Number(t.closest<HTMLElement>('[data-edit]')?.dataset.edit);
    const fix = t.closest<HTMLElement>('[data-fix]')?.dataset.fix;
    const sound = t.closest<HTMLElement>('[data-sound]')?.dataset.sound;
    const x = id && list().find((y) => y.id === id);
    if (x) edit(x, false);
    if (t.closest('[data-new]')) edit(newAlarm(list()), true);
    if (sound) void set({ sound: sound as AlarmStatus['sound'] }).catch(fail);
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
