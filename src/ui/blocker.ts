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

/** Modo foco: fechar tudo por vontade própria durante um tempo, com saldo ou sem ele. */
export async function focusCard(el: HTMLElement) {
  const b = await blocker();
  const draw = (s: BlockerStatus) => {
    const on = s.focusUntil ?? 0;
    const left = Math.ceil((on - Date.now()) / 60_000);
    el.innerHTML = `<h3>Modo foco</h3><section class="card focus">${on ? `<b class="big">Até às ${hhmm(on)}</b><p class="muted small">Tudo fechado, em qualquer sítio. O saldo fica guardado.</p>
        <div class="row">${s.focusFix ? '<button class="btn secondary" data-focus="0">Cancelar</button>' : ''}${left <= 210 ? `<button class="btn secondary" data-focus="${left + 30}">Mais 30 min</button>` : ''}</div>`
      : !s.service || !s.enabled ? '<p class="muted small">Fecha os reels durante o tempo que quiseres. Para isso, liga primeiro o bloqueio.</p>'
      : `<p class="muted small">Para estudar, treinar ou dormir a sesta: fecha os reels mesmo com saldo e fora de casa. Tens 2 min para te arrependeres. Depois, só a emergência abre.</p>
        <div class="row">${[[30, '30 min'], [60, '1 h'], [120, '2 h'], [240, '4 h']].map(([m, t]) => `<button class="btn secondary" data-focus="${m}">${t}</button>`).join('')}</div>`}</section>`;
  };
  el.onclick = async (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-focus]')?.dataset.focus;
    if (m === undefined) return;
    const s = await within(b.focus({ minutes: Number(m) }), 4000).catch((err) => (report('modo foco', err), null));
    if (!s) return toast('O Android não respondeu. Tenta outra vez.');
    draw(s);
    void import('./home').then((h) => h.blockLine('blk2'));
    toast(s.focusUntil ? `Reels fechados até às ${hhmm(s.focusUntil)}` : m === '0' ? 'Modo foco cancelado' : 'Liga primeiro o bloqueio');
  };
  draw(await b.status());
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
    if (s.focusUntil && t) {
      app.querySelector('h1')!.textContent = `Modo foco até às ${hhmm(s.focusUntil)}`;
      app.querySelector('.lead')!.innerHTML = `Os teus <b class="bal">${bal} min</b> ficam guardados até lá.`;
      for (const x of app.querySelectorAll('.spend-grid, .muted, a[href^="#/session/snack"]')) x.remove();
    }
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

const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const hours = (sel: number) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h}h</option>`).join('');

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dias`;
};

/** Secções que abrem ao toque, com o estado atual à vista. Ficam abertas quando o ecrã se redesenha. */
const opened = new Map<string, boolean>();
const fold = (k: string, title: string, value: string, body: string, first = false) =>
  `<details class="fold" data-f="${k}" ${(opened.get(k) ?? first) ? 'open' : ''}><summary><span><b>${title}</b><small>${value}</small></span>${icon('chevron')}</summary><div>${body}</div></details>`;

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
      for (const c of el.querySelectorAll<HTMLButtonElement>('[data-c],[data-where],[data-away],[data-app],[data-ig],[data-b=wifi],[data-home],[data-b=toggle].danger')) c.disabled = true;
    watchLocks(el, () => void b.status().then(draw));
  };
  const paint = (s: BlockerStatus) => {
    last = s;
    const ready = s.service;
    if (part === 'sleep') {
      el.innerHTML = `${lockLine(state.settings.blockAt)}<label class="toggle"><input type="checkbox" data-c="night" ${s.bed >= 0 ? 'checked' : ''}> Bloquear reels à noite</label>
        ${s.bed >= 0 ? `<label class="field">Deitar<select data-c="bed">${times(21 * 60, 25 * 60 + 30, s.bed)}</select></label>
        <label class="field">Reels voltam a abrir às<select data-c="wake">${times(5 * 60, 10 * 60, s.wake)}</select></label>
        <p class="muted small">Entre estas horas os reels ficam fechados em qualquer sítio, sem minutos nem emergência. Nas férias não. Recebes um aviso 30 min antes de deitar.</p>` : ''}`;
      return;
    }
    const stalled = ready && s.running === false;
    const extra = s.extra.split(','), nets = s.homeSsid === '*' ? 0 : homeList(s.homeSsid).length;
    const what = [s.tiktok ? 'TikTok' : '', s.instagram === 'all' ? 'Instagram' : s.instagram === 'reels' ? 'Reels' : '', s.shorts ? 'Shorts' : '', s.web ? 'Browser' : '', ...EXTRA_APPS.filter(([p]) => extra.includes(p)).map(([, n]) => n)].filter(Boolean);
    const away = new Set((s.awayDays ?? '1,2,3,4,5').split(',').filter(Boolean).map(Number));
    el.innerHTML = `<p class="status ${s.enabled && ready && !stalled ? 'ok' : 'bad'}">${stalled ? 'O Android parou o bloqueio' : s.enabled && ready ? 'Bloqueio ligado' : 'Bloqueio desligado'}</p>
      ${testBox(s)}
      ${stalled ? '<p class="small">Está ligado nas definições mas não está a correr. Em Acessibilidade, desliga e volta a ligar "Bombado: bloqueio de reels".</p><button class="btn primary" data-b="acc">Abrir acessibilidade</button>' : ''}
      ${ready && s.battery === false ? '<div class="warnbox"><p class="small">A poupança de bateria pode parar o bloqueio. Escolhe <b>Sem restrições</b> para a Bombado.</p><button class="btn secondary" data-b="battery">Tirar da poupança de bateria</button></div>' : ''}
      ${ready ? '' : `<div class="warnbox"><b>Falta dar acesso</b><p class="small">Acessibilidade → Apps transferidas → "Bombado: bloqueio de reels" → Ativar. Se aparecer "Definição restrita": Info da app → ⋮ → "Permitir definições restritas".</p>
          <button class="btn primary" data-b="acc">Abrir acessibilidade</button><button class="btn secondary" data-b="info">Info da app</button></div>`}
      ${lockLine(state.settings.blockAt)}
      <div class="folds">
        ${fold('where', 'Onde bloqueia', s.where === 'always' ? 'Em qualquer sítio' : nets ? `Em casa, ${nets === 1 ? '1 Wi-Fi' : `${nets} Wi-Fi`}` : s.homeSsid === '*' ? 'Em casa, com qualquer Wi-Fi' : 'Em casa. Falta dizer qual é o Wi-Fi', `
          <div class="seg"><button class="${s.where === 'home' ? 'on' : ''}" data-where="home">Só em casa</button><button class="${s.where === 'always' ? 'on' : ''}" data-where="always">Sempre</button></div>
          ${
            s.where === 'home'
              ? `<h4>Wi-Fi de casa</h4>${homesBox(s)}
                 <h4>Com o Wi-Fi desligado</h4><label class="toggle"><input type="checkbox" data-c="sched" ${s.sched ? 'checked' : ''}> Usar o horário de casa</label>
                 ${s.sched ? `<p class="small muted">Dias em que sais de casa. Nos outros e nos feriados bloqueia o dia todo.</p>
                 <div class="chips days-away">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip-btn ${away.has(d) ? 'on' : ''}" data-away="${d}" aria-label="${DAY_NAMES[d]}">${'DSTQQSS'[d]}</button>`).join('')}</div>
                 <p class="small muted">Nesses dias, só antes das <select data-c="freeFrom" class="mini" aria-label="Hora a que sais">${hours(s.freeFrom)}</select> e depois das <select data-c="freeTo" class="mini" aria-label="Hora a que chegas">${hours(s.freeTo)}</select>.</p>` : '<p class="small muted">Sem horário, desligar o Wi-Fi chega para abrir os reels.</p>'}`
              : ''
          }`, s.where === 'home' && !s.homeSsid)}
        ${fold('what', 'O que bloqueia', what.join(', ') || 'Nada escolhido', `
          <label class="toggle"><input type="checkbox" data-c="tiktok" ${s.tiktok ? 'checked' : ''}> TikTok</label>
          <label class="toggle"><input type="checkbox" data-c="shorts" ${s.shorts ? 'checked' : ''}> Shorts do YouTube</label>
          <h4>Instagram</h4><div class="seg three">${([['reels', 'Só os Reels'], ['all', 'A app toda'], ['off', 'Nada']] as const).map(([v, t]) => `<button class="${s.instagram === v ? 'on' : ''}" data-ig="${v}">${t}</button>`).join('')}</div>
          <label class="toggle"><input type="checkbox" data-c="web" ${s.web ? 'checked' : ''}> Também no browser</label>
          <p class="muted small">Bloqueia no Chrome e noutros browsers o TikTok, os Reels e os Shorts que escolheste aqui em cima. Para isso, a app lê o endereço da página aberta. Não o guarda nem o envia.</p>
          <h4>Outras apps, bloqueadas inteiras</h4>
          ${EXTRA_APPS.map(([p, n]) => `<label class="toggle"><input type="checkbox" data-app="${p}" ${extra.includes(p) ? 'checked' : ''}> ${n}</label>`).join('')}`, !what.length)}
        ${fold('pause', 'Pausa antes de abrir', s.pause ? 'Ligada, 10 s' : 'Desligada', `
          <label class="toggle"><input type="checkbox" data-c="pause" ${s.pause ? 'checked' : ''}> Esperar 10 s</label>
          <p class="small muted">Mesmo com saldo, a app pergunta se queres mesmo abrir. Só aparece se já não vias há 5 min.${s.pauseAsked ? ` Desististe ${s.pauseQuit ?? 0} de ${s.pauseAsked} vezes.` : ''}</p>`)}
        <a class="fold-link" href="#/sleep/alarm"><span><b>À noite</b><small>${s.bed >= 0 ? `Tudo fechado das ${hm(s.bed)} às ${hm(s.wake)}` : 'Sem bloqueio à noite'}</small></span>${icon('chevron')}</a>
      </div>
      ${s.testPhase ? '' : `<div class="testbox"><b>Emergência de 5 min</b>
        <p class="small muted">${s.emergUntil > Date.now() ? `Tudo aberto até às ${hhmm(s.emergUntil)}.` : s.emergUsedToday ? 'Já a usaste hoje. Volta amanhã.' : s.strict ? 'Faltaste ao treino de ontem: hoje não há.' : 'Uma vez por dia, sem gastar minutos. Não há à noite nem no dia a seguir a faltares a um treino.'}</p>
        ${s.emergencyLeft && s.emergUntil < Date.now() ? '<button class="btn secondary" data-b="emergency">Abrir 5 min</button>' : ''}</div>`}
      <button class="btn ${s.enabled ? 'danger' : 'primary'}" data-b="toggle" ${ready ? '' : 'disabled'}>${s.enabled ? 'Desligar bloqueio' : 'Ligar bloqueio'}</button>
      ${fold('diag', 'Diagnóstico', 'Para quando algo falha: manda uma captura disto', `<ul class="small">
          <li>Acesso de acessibilidade: ${s.service ? '✓ dado' : '✗ falta'} · a correr: ${s.running ? '✓' : '✗'}${s.connectedAt ? ` · arrancou ${ago(s.connectedAt)}` : ''}</li>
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
        ${s.log ? `<b class="small">O que o bloqueio fez</b><pre class="log">${esc(s.log)}</pre>` : ''}`)}`;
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
    if (where) return where === last?.where ? undefined : set({ where }); // tocar no que já está não gasta a mudança
    const ig = t.closest<HTMLElement>('[data-ig]')?.dataset.ig as BlockerStatus['instagram'] | undefined;
    if (ig) return ig === last?.instagram ? undefined : set({ instagram: ig });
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
      if (!s.ssid && !s.locationOn) {
        toast('Liga a Localização, volta aqui e carrega outra vez: sem ela o Android esconde o nome do Wi-Fi.', 5500);
        return b.openLocation();
      }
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
    if (k === 'tiktok' || k === 'shorts' || k === 'web' || k === 'sched' || k === 'pause') void set({ [k]: (t as HTMLInputElement).checked });
    if (k === 'freeFrom' || k === 'freeTo' || k === 'bed' || k === 'wake') void set({ [k]: Number(t.value) }).then(() => (k === 'bed' ? bedReminder() : undefined));
    if (k === 'night') void set({ bed: (t as HTMLInputElement).checked ? 23 * 60 + 30 : -1 }).then(bedReminder);
    const app = t.dataset.app;
    if (app) {
      const cur = new Set(Array.from(el.querySelectorAll<HTMLInputElement>('[data-app]')).filter((i) => i.checked).map((i) => i.dataset.app!));
      void set({ extra: [...cur].join(',') });
    }
  });
  el.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    if (d.dataset.f) opened.set(d.dataset.f, d.open);
  }, true);
  // Volta das definições do Android: atualiza o estado.
  const refresh = () => {
    if (!el.isConnected) return document.removeEventListener('visibilitychange', refresh);
    if (document.visibilityState === 'visible') void b.status().then(draw);
  };
  document.addEventListener('visibilitychange', refresh);
  draw(await b.status());
}
