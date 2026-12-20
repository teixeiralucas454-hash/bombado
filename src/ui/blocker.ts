// Ecrãs da app Android: desbloqueio de TikTok/Reels e configuração do bloqueio.
import { buildWorkout } from '../data/plan';
import { EX } from '../data/exercises';
import { screenBalance, spendScreen } from '../game/extras';
import { fx } from '../game/fx';
import { blocker, syncUnlock, type BlockerConfig, type BlockerStatus } from '../native/blocker';
import { save, state } from '../store';
import { app, esc, toast } from './dom';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

/** Uma série de flexões agora, verificada pela câmara: cada rep vale 1 min. */
function snackBtn(primary: boolean, what: string) {
  const it = buildWorkout('snack', state)[0];
  if (!it) return '';
  const min = it.target * (state.settings.minPerRep || 1);
  return `<a class="btn ${primary ? 'ghost' : ''}" href="#/session/snack/${encodeURIComponent(what)}">⚡ ${it.target} ${EX[it.ex]!.name.toLowerCase()} agora ≈ ${min} min</a>`;
}

/**
 * Depois de uma mini-série a partir do bloqueio: gasta logo os minutos ganhos (só reps com boa forma)
 * e reabre a app. 2 reps boas = poucos minutos, por isso não compensa despachar.
 */
export async function afterSnack(what: string) {
  const last = state.history[state.history.length - 1];
  const min = last?.kind === 'snack' ? last.minutes ?? 0 : 0;
  if (min <= 0 || !spendScreen(state, min)) {
    toast('Nenhuma rep com boa forma: sem minutos desta vez. Desce até ao fim e controla a subida.', 4500);
    location.replace('#/');
    return;
  }
  save();
  fx.go();
  await syncUnlock();
  toast(`📱 +${min} min ganhos: livre até às ${hhmm(Date.parse(state.screenUntil!))}`, 3000);
  await (await blocker()).openApp({ what });
  location.replace('#/');
}

/** Aparece quando o Android bloqueia uma app: gasta minutos ganhos ou vai treinar. */
export function unlockScreen(what: string) {
  const bal = screenBalance(state);
  const opts = [5, 10, 15, 30, 60].filter((m) => m <= bal);
  app.innerHTML = `<main class="screen unlock">
    <div class="lock-ico">🔒</div>
    <h1>${esc(what)} bloqueado${/s$/.test(what) ? 's' : ''}</h1>
    <p class="lead">Tens <b class="bal">${bal} min</b> ganhos a treinar.</p>
    ${
      opts.length
        ? `<div class="spend-grid">${opts.map((m) => `<button class="btn" data-spend="${m}">${m} min</button>`).join('')}</div>`
        : `<p class="muted">Sem saldo. Cada rep verificada pela câmara vale 1 min: 20 flexões dão 20 min de reels.</p>`
    }
    ${snackBtn(opts.length > 0, what)}
    <a class="btn ghost" href="#/">💪 Treino completo</a>
    <p class="muted small center">O bloqueio só está ativo em casa. Muda isto em Definições.</p>
  </main>`;
  app.querySelector('.spend-grid')?.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-spend]');
    if (!b || !spendScreen(state, Number(b.dataset.spend))) return;
    save();
    fx.go();
    await syncUnlock();
    toast(`📱 Livre até às ${hhmm(Date.parse(state.screenUntil!))}. Bom scroll!`, 2500);
    await (await blocker()).openApp({ what });
    location.replace('#/');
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

/** Aviso 30 min antes de deitar (ou cancela, se o bloqueio à noite estiver desligado). */
async function bedReminder() {
  const s = await (await blocker()).status();
  const { notifyDaily } = await import('../native/device');
  await notifyDaily(301, 'Daqui a 30 min é hora de dormir 😴', 'Larga o telemóvel, alonga 3 min e respira fundo. O músculo cresce enquanto dormes.', s.bed < 0 ? -1 : s.bed - 30).catch(() => {});
}

const hours = (sel: number) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${h}h</option>`).join('');

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dias`;
};

const tick = (on: boolean) => (on ? '<span class="ok">✓</span>' : '<span class="todo">○</span>');

/** Cartão das Definições para ligar e afinar o bloqueio. */
export async function blockerCard(el: HTMLElement) {
  const b = await blocker();
  const draw = (s: BlockerStatus) => {
    const ready = s.service;
    el.innerHTML = `<b>🔒 Bloquear reels e TikTok</b>
      <p class="muted small">Abres o TikTok ou os Reels sem minutos ganhos e a app manda-te treinar. ${
        s.enabled && ready ? `<span class="ok">Ativo${s.unlockUntil > Date.now() ? `, livre até às ${hhmm(s.unlockUntil)}` : ''}.</span>` : ''
      }</p>
      <div class="steps">
        <div class="step">${tick(ready)}<div><b>1. Dar acesso ao bloqueio</b>
          <p class="small muted">Acessibilidade → Apps transferidas → "Bombado: bloqueio de reels" → Ativar. Se aparecer "Definição restrita", toca em "Info da app", depois ⋮ no canto e "Permitir definições restritas", e tenta outra vez.</p>
          <div class="row2"><button class="btn ${ready ? 'ghost' : ''}" data-b="acc">Acessibilidade</button><button class="btn ghost" data-b="info">Info da app</button></div></div></div>
        <div class="step">${tick(s.where === 'always' || !!s.homeSsid)}<div><b>2. Onde bloquear</b>
          <div class="seg"><button class="${s.where === 'home' ? 'on' : ''}" data-where="home">Só em casa</button><button class="${s.where === 'always' ? 'on' : ''}" data-where="always">Sempre</button></div>
          ${
            s.where === 'home'
              ? `<p class="small muted">Conta como casa: o teu Wi-Fi <b>ou</b> o horário de casa, para que desligar o Wi-Fi não chegue.</p>
                 <label class="toggle"><input type="checkbox" data-c="sched" ${s.sched ? 'checked' : ''}> Horário de casa</label>
                 ${s.sched ? `<p class="small muted">Fins de semana e feriados o dia todo. Dias úteis antes das <select data-c="freeFrom" class="mini">${hours(s.freeFrom)}</select> e depois das <select data-c="freeTo" class="mini">${hours(s.freeTo)}</select>.</p>` : ''}
                 <p class="small muted">${s.homeSsid === '*' ? 'Casa = qualquer Wi-Fi (o Android esconde o nome da rede).' : s.homeSsid ? `Casa = Wi-Fi <b>${esc(s.homeSsid)}</b>.` : 'Ainda sem Wi-Fi de casa: por agora conta qualquer Wi-Fi.'} ${s.atHome ? 'Estás em casa agora.' : ''}</p>
                 <button class="btn ghost" data-b="wifi">📶 Usar o Wi-Fi atual como casa</button>`
              : ''
          }</div></div>
        <div class="step">${tick(s.tiktok || s.instagram !== 'off' || s.shorts)}<div><b>3. O que bloquear</b>
          <label class="toggle"><input type="checkbox" data-c="tiktok" ${s.tiktok ? 'checked' : ''}> TikTok</label>
          <label class="field small">Instagram<select data-c="instagram">
            <option value="reels" ${s.instagram === 'reels' ? 'selected' : ''}>Só os Reels</option>
            <option value="all" ${s.instagram === 'all' ? 'selected' : ''}>A app toda</option>
            <option value="off" ${s.instagram === 'off' ? 'selected' : ''}>Não bloquear</option></select></label>
          <label class="toggle"><input type="checkbox" data-c="shorts" ${s.shorts ? 'checked' : ''}> Shorts do YouTube</label>
          <details class="more-apps"><summary>Outras apps (bloqueadas inteiras)</summary>
            ${EXTRA_APPS.map(([p, n]) => `<label class="toggle"><input type="checkbox" data-app="${p}" ${s.extra.split(',').includes(p) ? 'checked' : ''}> ${n}</label>`).join('')}
          </details></div></div>
        <div class="step">${tick(s.bed >= 0)}<div><b>4. À noite</b>
          <label class="toggle"><input type="checkbox" data-c="night" ${s.bed >= 0 ? 'checked' : ''}> Bloquear depois da hora de deitar</label>
          ${s.bed >= 0 ? `<p class="small muted">Deitar às <select data-c="bed" class="mini">${times(21 * 60, 25 * 60 + 30, s.bed)}</select>, acordar às <select data-c="wake" class="mini">${times(5 * 60, 10 * 60, s.wake)}</select>. Nesse tempo os reels ficam fechados, sem minutos nem emergência, em qualquer sítio.</p>` : '<p class="small muted">Dormir bem é quando o músculo cresce.</p>'}
        </div></div>
      </div>
      <p class="small muted">No ecrã de bloqueio tens um botão de <b>emergência de 5 min</b>, uma vez por dia${s.emergUsedToday ? ' (já usado hoje)' : ''}. Se faltares a um treino marcado, no dia seguinte não há emergência.</p>
      <button class="btn ${s.enabled ? 'ghost' : ''}" data-b="toggle" ${ready ? '' : 'disabled'}>${s.enabled ? 'Desligar bloqueio' : 'Ligar bloqueio'}</button>
      <details class="diag"><summary>Diagnóstico (manda print se algo falhar)</summary>
        <ul class="small">
          <li>Acesso de acessibilidade: ${s.service ? '✓ dado' : '✗ falta (passo 1)'}${s.connectedAt ? ` · serviço arrancou ${ago(s.connectedAt)}` : ''}</li>
          <li>Bloqueio: ${s.enabled ? '✓ ligado' : '✗ desligado'}</li>
          <li>Agora conta como casa: ${s.where === 'always' ? 'sempre' : s.homeNow ? '✓ sim' : '✗ não'} · Wi-Fi: ${s.onWifi ? esc(s.ssid ?? 'nome escondido') : 'não'}</li>
          <li>Minutos livres: ${s.unlockUntil > Date.now() ? `até às ${hhmm(s.unlockUntil)}` : 'nenhum, está a bloquear'}</li>
          <li>Última app vista: ${s.lastSeen ? `${esc(s.lastSeen)} ${ago(s.lastSeenAt)}` : 'nenhuma (abre o TikTok ou o Instagram e volta aqui)'}</li>
          <li>Último bloqueio: ${s.lastBlockedAt ? ago(s.lastBlockedAt) : 'nenhum'}</li>
          <li>Localização do telemóvel: ${s.locationOn ? '✓ ligada' : '✗ desligada (sem ela o Android esconde o nome do Wi-Fi)'} · permissão: ${s.location ? '✓' : '✗'}</li>
          <li>Hora de dormir agora: ${s.bedtimeNow ? 'sim, tudo bloqueado' : 'não'}${s.strict ? ' · compromisso ativo (sem emergência hoje)' : ''}</li>
          ${s.igIds ? `<li>Ecrãs do Instagram: <code>${esc(s.igIds.slice(0, 300))}</code></li>` : ''}
        </ul>
      </details>`;
  };
  const set = async (c: BlockerConfig) => draw(await b.configure(c));
  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>('[data-b]')?.dataset.b;
    const where = t.closest<HTMLElement>('[data-where]')?.dataset.where as BlockerStatus['where'] | undefined;
    if (where) return set({ where });
    if (act === 'acc') return b.openAccessibility();
    if (act === 'info') return b.openAppSettings();
    if (act === 'toggle') {
      const s = await b.status();
      if (s.enabled && !confirm('Desligar o bloqueio? Os reels voltam a ser grátis. O teu eu de amanhã agradece se treinares antes.')) return;
      await set({ enabled: !s.enabled });
      if (!s.enabled) toast('🔒 Bloqueio ligado. Agora os reels custam treino!');
      return;
    }
    if (act === 'wifi') {
      const s = await b.requestLocation();
      if (!s.onWifi) return toast('Não estás ligado a nenhum Wi-Fi agora. Liga-te ao de casa e tenta outra vez.', 4000);
      if (!s.location) return toast('Falta a permissão de localização: o Android só diz o nome do Wi-Fi com ela. Info da app → Permissões.', 5000);
      if (!s.ssid && !s.locationOn) return toast('Liga a Localização do telemóvel (barra rápida) e tenta outra vez: sem ela o Android esconde o nome do Wi-Fi.', 5500);
      if (!s.ssid) {
        await set({ homeSsid: '*' });
        return toast('O Android não mostra o nome desta rede, por isso qualquer Wi-Fi conta como casa. O horário de casa continua ativo.', 5500);
      }
      await set({ homeSsid: s.ssid });
      toast(`🏠 Casa = ${esc(s.ssid)}`);
    }
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const k = t.dataset.c;
    if (k === 'tiktok' || k === 'shorts' || k === 'sched') void set({ [k]: (t as HTMLInputElement).checked });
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
