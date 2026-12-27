// Ecrãs da app Android: desbloqueio de TikTok/Reels e configuração do bloqueio.
import { buildWorkout } from '../data/plan';
import { icon } from './icons';
import { EX } from '../data/exercises';
import { canChangeAt, screenBalance, spendScreen, stampChange } from '../game/extras';
import { fx } from '../game/fx';
import { addHome, homeList, MAX_HOMES, removeHome } from '../game/homes';
import { blocker, syncUnlock, type BlockerConfig, type BlockerStatus } from '../native/blocker';
import { save, state } from '../store';
import { clock, lockLine, lockState, watchLocks } from './lock';
import { sure } from './shell';
import { app, esc, goHome, report, toast, within } from './dom';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

/** Uma série de flexões agora, verificada pela câmara: cada rep vale 1 min. */
function snackBtn(primary: boolean, what: string) {
  const it = buildWorkout('snack', state)[0];
  if (!it) return '';
  const min = Math.floor(it.target * (state.settings.minPerRep || 1));
  return `<a class="btn ${primary ? 'secondary' : 'primary'}" href="#/session/snack/${encodeURIComponent(what)}">${icon('bolt', 18)} ${it.target} ${EX[it.ex]!.name.toLowerCase()} agora, até ${min} min</a>`;
}

/**
 * Depois de uma mini-série a partir do bloqueio: mostra logo o resultado (o ecrã nunca fica preso),
 * manda o saldo novo ao bloqueio e reabre a app. O tempo só desconta enquanto vês.
 */
export async function afterSnack(what: string) {
  const last = state.history[state.history.length - 1];
  const min = last?.kind === 'snack' ? Math.floor(last.minutes ?? 0) : 0;
  const bal = screenBalance(state);
  app.innerHTML = `<main class="screen unlock">
    <div class="lock-ico">${icon(min > 0 ? 'unlock' : 'lock', 40)}</div>
    <h1>${min > 0 ? `+${min} min ganhos` : 'Sem minutos desta vez'}</h1>
    <p class="lead">${min > 0 ? `Tens <b class="bal">${bal} min</b>. Só contam enquanto vês.` : 'Não contei nenhuma rep. Desce até ao fim e volta acima.'}</p>
    ${min > 0 ? `<button class="btn primary" id="goApp">Abrir ${esc(what)}</button>` : `<a class="btn primary" href="#/session/snack/${encodeURIComponent(what)}">Tentar outra vez</a>`}
    <a class="btn text" href="#/">Voltar ao início</a>
  </main>`;
  if (min <= 0) return;
  fx.go();
  await within(syncUnlock(), 4000).catch(() => {});
  const open = () => within(blocker().then((b) => b.openApp({ what })), 3000).catch(() => {});
  const btn = document.getElementById('goApp');
  if (btn) btn.onclick = () => void open();
  await open();
}

/** Aparece quando o Android bloqueia uma app: gasta minutos ganhos ou vai treinar. */
export function unlockScreen(what: string) {
  const bal = screenBalance(state);
  const opts = [5, 15, 30, 60].filter((m) => m <= bal);
  app.innerHTML = `<main class="screen unlock">
    <div class="lock-ico">${icon('lock', 40)}</div>
    <h1>${esc(what)} bloqueado${/s$/.test(what) ? 's' : ''}</h1>
    <p class="lead">Tens <b class="bal">${bal} min</b> ganhos a treinar.</p>
    ${
      opts.length
        ? `<div class="spend-grid">${opts.map((m) => `<button class="btn primary" data-spend="${m}">${m} min</button>`).join('')}</div>`
        : `<p class="muted">Sem saldo. Faz uma série: cada rep vale até ${state.settings.minPerRep || 1} min.</p>`
    }
    ${snackBtn(opts.length > 0, what)}
    <a class="btn text" href="#/">Ir para o treino completo</a>
    <button class="btn text" id="testOpen" hidden></button>
  </main>`;
  void blocker().then(async (b) => {
    const t = document.getElementById('testOpen');
    const s = await b.status();
    if (!t || (!s.testPhase && !s.emergencyLeft)) return;
    t.textContent = s.testPhase ? 'Fase de testes: abrir 30 min' : 'Emergência: 5 min (uma vez por dia)';
    t.hidden = false;
    t.onclick = async () => {
      await within(s.testPhase ? b.testUnlock({ minutes: 30 }) : b.emergency(), 3000).catch((e) => report('desbloqueio de emergência', e));
      await within(b.openApp({ what }), 3000).catch(() => {});
      goHome();
    };
  }).catch(() => {});
  let spending = false;
  app.querySelector('.spend-grid')?.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-spend]');
    if (!b || spending || !spendScreen(state, Number(b.dataset.spend))) return;
    spending = true; // dois toques seguidos não gastam duas vezes
    save();
    fx.go();
    try {
      await within(syncUnlock(), 4000);
      toast(`Livre até às ${hhmm(Date.parse(state.screenUntil!))}`, 2500);
      await within(blocker().then((n) => n.openApp({ what })), 3000);
    } catch (err) {
      report('gastar minutos', err);
      toast('Os minutos estão ativos. Abre a app à mão.', 3500);
    }
    goHome();
  });
}

/** Outras apps que se podem bloquear inteiras (iguais às do serviço Android). */
const EXTRA_APPS: [string, string][] = [
  ['com.facebook.katana', 'Facebook'],
  ['com.snapchat.android', 'Snapchat'],
  ['com.twitter.android', 'X (Twitter)'],
  ['com.kwai.video', 'Kwai'],
  ['com.reddit.frontpage', 'Reddit'],
];
const hm = (m: number) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
const times = (from: number, to: number, sel: number) => {
  const out: string[] = [];
  for (let m = from; m <= to; m += 30) out.push(`<option value="${m % 1440}" ${m % 1440 === sel ? 'selected' : ''}>${hm(m)}</option>`);
  return out.join('');
};

async function bedReminder() {
  const s = await (await blocker()).status();
  await (await import('../native/daily')).bedReminder(s.bed);
}

const hours = (sel: number) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h}h</option>`).join('');

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dias`;
};

const tick = (on: boolean) => (on ? '<span class="ok">✓</span>' : '<span class="todo">○</span>');

/** Fase de testes: abre tudo sem gastar minutos. Fica fora das 24 h de propósito. */
function testBox(s: BlockerStatus) {
  if (!s.testPhase) return '';
  const on = (s.testUntil ?? 0) > Date.now();
  return `<div class="testbox"><b>Desbloqueio de emergência</b>
    <p class="small muted">${on ? `Tudo aberto até às ${hhmm(s.testUntil!)}.` : 'Só na fase de testes, para um erro da app não te deixar preso. Abre tudo, mesmo à noite, sem gastar minutos.'}</p>
    ${on ? '<button class="btn secondary" data-test="0">Voltar a bloquear</button>' : `<div class="row">${[15, 30, 60].map((m) => `<button class="btn secondary" data-test="${m}">${m} min</button>`).join('')}</div>`}</div>`;
}

/** Redes de casa: até 3, e qualquer uma delas bloqueia. */
function homesBox(s: BlockerStatus) {
  const l = homeList(s.homeSsid);
  const here = s.atHome ? ' Estás em casa agora.' : '';
  return `<p class="small muted">${s.homeSsid === '*' ? 'Casa é qualquer Wi-Fi: o Android esconde o nome da rede.' : l.length ? 'Bloqueia em qualquer um destes Wi-Fi.' : 'Ainda sem Wi-Fi de casa: por agora conta qualquer Wi-Fi.'}${here}</p>
    ${l.map((n, i) => `<div class="home-net"><span>${esc(n)}${n === s.ssid ? ' <small>ligado agora</small>' : ''}</span><button class="btn text" data-home="${i}" aria-label="Tirar ${esc(n)}">Tirar</button></div>`).join('')}
    ${l.length < MAX_HOMES ? `<button class="btn secondary" data-b="wifi">Adicionar o Wi-Fi atual (${l.length} de ${MAX_HOMES})</button>` : `<p class="small muted">Tens as ${MAX_HOMES} redes. Para trocar, tira uma primeiro.</p>`}`;
}

/** Página para ligar e afinar o bloqueio. */
export async function blockerCard(el: HTMLElement, part: 'block' | 'sleep' = 'block') {
  const b = await blocker();
  let last: BlockerStatus | null = null;
  const draw = (s: BlockerStatus) => {
    paint(s);
    // Fechado durante 24 h: vê-se tudo, mas só dá para voltar a ligar, dar acessos ou usar a emergência.
    if (!canChangeAt(state.settings.blockAt))
      for (const c of el.querySelectorAll<HTMLButtonElement>('[data-c],[data-where],[data-away],[data-app],[data-b=wifi],[data-home],[data-b=toggle].danger')) c.disabled = true;
    watchLocks(el, () => void b.status().then(draw));
  };
  const paint = (s: BlockerStatus) => {
    last = s;
    const ready = s.service;
    if (part === 'sleep') {
      el.innerHTML = `${lockLine(state.settings.blockAt)}<label class="toggle"><input type="checkbox" data-c="night" ${s.bed >= 0 ? 'checked' : ''}> Bloquear reels à noite</label>
        ${s.bed >= 0 ? `<label class="field">Deitar<select data-c="bed">${times(21 * 60, 25 * 60 + 30, s.bed)}</select></label>
        <label class="field">Acordar<select data-c="wake">${times(5 * 60, 10 * 60, s.wake)}</select></label>
        <p class="muted small">Entre estas horas os reels ficam fechados em qualquer sítio, sem minutos nem emergência. Nas férias não. Recebes um aviso 30 min antes de deitar.</p>` : ''}`;
      return;
    }
    const stalled = ready && s.running === false;
    const away = new Set((s.awayDays ?? '1,2,3,4,5').split(',').filter(Boolean).map(Number));
    el.innerHTML = `<p class="status ${s.enabled && ready && !stalled ? 'ok' : 'bad'}">${stalled ? 'O Android parou o bloqueio' : s.enabled && ready ? 'Bloqueio ligado' : 'Bloqueio desligado'}</p>
      ${testBox(s)}
      ${stalled ? '<p class="small">Está ligado nas definições mas não está a correr. Em Acessibilidade, desliga e volta a ligar "Bombado: bloqueio de reels".</p><button class="btn primary" data-b="acc">Abrir acessibilidade</button>' : ''}
      ${ready && s.battery === false ? '<div class="warnbox"><p class="small">A poupança de bateria pode parar o bloqueio. Escolhe <b>Sem restrições</b> para a Bombado.</p><button class="btn secondary" data-b="battery">Tirar da poupança de bateria</button></div>' : ''}
      ${lockLine(state.settings.blockAt)}
      <div class="steps">
        <div class="step">${tick(ready)}<div><b>1. Acesso</b>
          ${ready ? '<p class="small muted">Dado.</p>' : `<p class="small muted">Acessibilidade → Apps transferidas → "Bombado: bloqueio de reels" → Ativar. Se aparecer "Definição restrita": Info da app → ⋮ → "Permitir definições restritas".</p>
          <div class="row2"><button class="btn primary" data-b="acc">Abrir acessibilidade</button><button class="btn secondary" data-b="info">Info da app</button></div>`}</div></div>
        <div class="step">${tick(s.where === 'always' || !!s.homeSsid)}<div><b>2. Onde</b>
          <div class="seg"><button class="${s.where === 'home' ? 'on' : ''}" data-where="home">Só em casa</button><button class="${s.where === 'always' ? 'on' : ''}" data-where="always">Sempre</button></div>
          ${
            s.where === 'home'
              ? `<p class="small muted">Quem manda é o Wi-Fi: numa das redes de casa bloqueia, fora delas não. O horário só conta com o Wi-Fi desligado, para que desligá-lo não chegue.</p>
                 <label class="toggle"><input type="checkbox" data-c="sched" ${s.sched ? 'checked' : ''}> Horário de casa</label>
                 ${s.sched ? `<p class="small muted">Dias em que sais de casa (toca para mudar). Nos outros e nos feriados bloqueia o dia todo.</p>
                 <div class="chips days-away">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip-btn ${away.has(d) ? 'on' : ''}" data-away="${d}">${'DSTQQSS'[d]}</button>`).join('')}</div>
                 <p class="small muted">Nesses dias, só antes das <select data-c="freeFrom" class="mini">${hours(s.freeFrom)}</select> e depois das <select data-c="freeTo" class="mini">${hours(s.freeTo)}</select>.</p>` : ''}
                 ${homesBox(s)}`
              : ''
          }</div></div>
        <div class="step">${tick(s.tiktok || s.instagram !== 'off' || s.shorts)}<div><b>3. O quê</b>
          <label class="toggle"><input type="checkbox" data-c="tiktok" ${s.tiktok ? 'checked' : ''}> TikTok</label>
          <label class="field small">Instagram<select data-c="instagram">
            <option value="reels" ${s.instagram === 'reels' ? 'selected' : ''}>Só os Reels</option>
            <option value="all" ${s.instagram === 'all' ? 'selected' : ''}>A app toda</option>
            <option value="off" ${s.instagram === 'off' ? 'selected' : ''}>Não bloquear</option></select></label>
          <label class="toggle"><input type="checkbox" data-c="shorts" ${s.shorts ? 'checked' : ''}> Shorts do YouTube</label>
          <details class="more-apps"><summary>Outras apps (bloqueadas inteiras)</summary>
            ${EXTRA_APPS.map(([p, n]) => `<label class="toggle"><input type="checkbox" data-app="${p}" ${s.extra.split(',').includes(p) ? 'checked' : ''}> ${n}</label>`).join('')}
          </details></div></div>
        <div class="step">${tick(!!s.pause)}<div><b>4. Pausa antes de abrir</b>
          <label class="toggle"><input type="checkbox" data-c="pause" ${s.pause ? 'checked' : ''}> Esperar 10 s</label>
          <p class="small muted">Mesmo com saldo, a app pergunta se queres mesmo abrir. Só aparece se já não vias há 5 min.${s.pauseAsked ? ` Desististe ${s.pauseQuit ?? 0} de ${s.pauseAsked} vezes.` : ''}</p></div></div>
      </div>
      ${s.testPhase ? '' : `<div class="testbox"><b>Emergência de 5 min</b>
        <p class="small muted">${s.emergUntil > Date.now() ? `Tudo aberto até às ${hhmm(s.emergUntil)}.` : s.emergUsedToday ? 'Já a usaste hoje. Volta amanhã.' : s.strict ? 'Faltaste ao treino de ontem: hoje não há.' : 'Uma vez por dia, sem gastar minutos. Não há à noite nem no dia a seguir a faltares a um treino.'}</p>
        ${s.emergencyLeft && s.emergUntil < Date.now() ? '<button class="btn secondary" data-b="emergency">Abrir 5 min</button>' : ''}</div>`}
      <button class="btn ${s.enabled ? 'danger' : 'primary'}" data-b="toggle" ${ready ? '' : 'disabled'}>${s.enabled ? 'Desligar bloqueio' : 'Ligar bloqueio'}</button>
      <details class="diag"><summary>Diagnóstico</summary>
        <ul class="small">
          <li>Acesso de acessibilidade: ${s.service ? '✓ dado' : '✗ falta (passo 1)'} · a correr: ${s.running ? '✓' : '✗'}${s.connectedAt ? ` · arrancou ${ago(s.connectedAt)}` : ''}</li>
          <li>Poupança de bateria: ${s.battery ? '✓ sem restrições' : '✗ pode parar o bloqueio'}</li>
          <li>Bloqueio: ${s.enabled ? '✓ ligado' : '✗ desligado'}</li>
          <li>Agora conta como casa: ${s.where === 'always' ? 'sempre' : s.homeNow ? '✓ sim' : '✗ não'} · Wi-Fi: ${s.onWifi ? esc(s.ssid ?? 'nome escondido') : 'não'}</li>
          <li>Minutos livres: ${s.unlockUntil > Date.now() ? `até às ${hhmm(s.unlockUntil)}` : 'nenhum, está a bloquear'}</li>
          <li>Última app vista: ${s.lastSeen ? `${esc(s.lastSeen)} ${ago(s.lastSeenAt)}` : 'nenhuma (abre o TikTok ou o Instagram e volta aqui)'}</li>
          <li>Último bloqueio: ${s.lastBlockedAt ? ago(s.lastBlockedAt) : 'nenhum'}</li>
          <li>Localização do telemóvel: ${s.locationOn ? '✓ ligada' : '✗ desligada (sem ela o Android esconde o nome do Wi-Fi)'} · permissão: ${s.location ? '✓' : '✗'}</li>
          <li>Hora de dormir agora: ${s.bedtimeNow ? 'sim, tudo bloqueado' : 'não'}${s.strict ? ' · compromisso ativo (sem emergência hoje)' : ''}</li>
          ${s.igIds ? `<li>Ecrãs do Instagram: <code>${esc(s.igIds.slice(0, 300))}</code></li>` : ''}
        </ul>
        ${localStorage.getItem('bombado.err') ? `<b class="small">Erros da app</b><pre class="log">${esc(localStorage.getItem('bombado.err')!)}</pre>` : ''}
        ${s.log ? `<b class="small">O que o bloqueio fez</b><pre class="log">${esc(s.log)}</pre>` : ''}
      </details>`;
  };
  const set = async (c: BlockerConfig) => {
    const tighten = Object.keys(c).length === 1 && c.enabled === true; // voltar a ligar é sempre permitido
    if (!tighten) {
      if (!canChangeAt(state.settings.blockAt)) {
        toast(`Só podes mudar daqui a ${clock(lockState(state.settings.blockAt).left)}`);
        return draw(await b.status());
      }
      state.settings.blockAt = stampChange(state.settings.blockAt);
      save();
    }
    draw(await b.configure(c));
  };
  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>('[data-b]')?.dataset.b;
    const where = t.closest<HTMLElement>('[data-where]')?.dataset.where as BlockerStatus['where'] | undefined;
    if (where) return set({ where });
    const ad = t.closest<HTMLElement>('[data-away]')?.dataset.away;
    if (ad !== undefined) {
      const cur = new Set((last?.awayDays ?? '1,2,3,4,5').split(',').filter(Boolean));
      if (cur.has(ad)) cur.delete(ad);
      else cur.add(ad);
      return set({ awayDays: [...cur].sort().join(',') });
    }
    const tm = t.closest<HTMLElement>('[data-test]')?.dataset.test;
    if (tm !== undefined) {
      draw(await b.testUnlock({ minutes: Number(tm) }));
      return toast(tm === '0' ? 'Bloqueio de volta' : `Tudo aberto durante ${tm} min`);
    }
    const net = t.closest<HTMLElement>('[data-home]')?.dataset.home;
    if (net !== undefined) return set({ homeSsid: removeHome(last?.homeSsid, Number(net)) });
    if (act === 'emergency') return draw(await b.emergency());
    if (act === 'acc') return b.openAccessibility();
    if (act === 'battery') return b.requestBattery();
    if (act === 'info') return b.openAppSettings();
    if (act === 'toggle') {
      const s = await b.status();
      if (s.enabled && !(await sure('Desligar o bloqueio?', 'Os reels voltam a ser grátis. O teu eu de amanhã agradece se treinares antes.', 'Desligar'))) return;
      await set({ enabled: !s.enabled });
      if (!s.enabled) toast('Bloqueio ligado');
      return;
    }
    if (act === 'wifi') {
      const s = await b.requestLocation();
      if (!s.onWifi) return toast('Não estás ligado a nenhum Wi-Fi agora. Liga-te ao de casa e tenta outra vez.', 4000);
      if (!s.location) return toast('Falta a permissão de localização: o Android só diz o nome do Wi-Fi com ela. Info da app → Permissões.', 5000);
      if (!s.ssid && !s.locationOn) return toast('Liga a Localização do telemóvel (barra rápida) e tenta outra vez: sem ela o Android esconde o nome do Wi-Fi.', 5500);
      if (!s.ssid && homeList(s.homeSsid).length) return toast('O Android não está a mostrar o nome desta rede. Tenta outra vez daqui a uns segundos.', 4500);
      if (!s.ssid) {
        await set({ homeSsid: '*' });
        return toast('O Android não mostra o nome desta rede, por isso qualquer Wi-Fi conta como casa. O horário de casa continua ativo.', 5500);
      }
      const next = addHome(s.homeSsid, s.ssid);
      if (next === null) return toast(homeList(s.homeSsid).includes(s.ssid) ? `${esc(s.ssid)} já está na lista. Liga-te a outra rede de casa para a juntar.` : `Já tens ${MAX_HOMES} redes`, 4000);
      const was = canChangeAt(state.settings.blockAt);
      await set({ homeSsid: next });
      if (was) toast(`${esc(s.ssid)} adicionado. Nesta rede os reels ficam bloqueados.`, 3500);
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const k = t.dataset.c;
    if (k === 'tiktok' || k === 'shorts' || k === 'sched' || k === 'pause') void set({ [k]: (t as HTMLInputElement).checked });
    if (k === 'freeFrom' || k === 'freeTo' || k === 'bed' || k === 'wake') void set({ [k]: Number(t.value) }).then(() => (k === 'bed' ? bedReminder() : undefined));
    if (k === 'night') void set({ bed: (t as HTMLInputElement).checked ? 23 * 60 + 30 : -1 }).then(bedReminder);
    const app = t.dataset.app;
    if (app) {
      const cur = new Set(Array.from(el.querySelectorAll<HTMLInputElement>('[data-app]')).filter((i) => i.checked).map((i) => i.dataset.app!));
      void set({ extra: [...cur].join(',') });
    }
    if (k === 'instagram') void set({ instagram: t.value as BlockerStatus['instagram'] });
  });
  // Volta das definições do Android: atualiza o estado.
  const refresh = () => document.visibilityState === 'visible' && el.isConnected && void b.status().then(draw);
  document.addEventListener('visibilitychange', refresh);
  draw(await b.status());
}
