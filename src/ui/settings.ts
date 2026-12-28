// Definições: só o que é da app toda. O resto muda-se na área a que pertence.
import { newsPage } from './news';
import { cleanKey, hasKey, looksLikeKey, setKey, testKey } from '../ai/gemini';
import { cloudEnabled, hasSession } from '../cloud/config';
import { speak, voicePlugin } from '../game/fx';
import { isAndroidApp, isNative } from '../native/blocker';
import { exportData, importData, resetAll, save, snapshot, state } from '../store';
import { $, $$, app, bind, esc, modal, toast } from './dom';
import { icon } from './icons';
import { canPromptInstall, isInstalled, isIOS, promptInstall, reminderIcs, shareFile } from './pwa';
import { choose, head, menu, nav, row, sure, today } from './shell';
import { dayNames } from './train';

const s = () => state.settings;
const tg = (k: 'sound' | 'voice' | 'vibrate' | 'warmup' | 'water' | 'remind', label: string) => `<label class="toggle"><input type="checkbox" data-set="${k}" ${s()[k] ? 'checked' : ''}><span>${label}</span></label>`;
const sel = (k: string, label: string, opts: [string | number, string][], cur: unknown) => `<label class="field">${label}<select data-set="${k}">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;

const session = () => `<h3>Voz e sons</h3><section class="group">${tg('voice', 'Treinador por voz')}
    ${isNative() ? '<label class="field">Voz<select id="voicePick"><option>A carregar…</option></select></label>' : ''}${tg('sound', 'Sons')}${tg('vibrate', 'Vibração')}
    ${isAndroidApp() ? `<label class="toggle"><input type="checkbox" data-set="spotify" ${s().spotify === false ? '' : 'checked'}><span>Pôr o Spotify a tocar ao começar</span></label>` : ''}</section>
  <h3>Tempos</h3><section class="group">${tg('warmup', 'Aquecimento antes do treino')}
    ${sel('prepSec', 'Pausa entre exercícios do aquecimento', [0, 5, 10, 15, 20, 30].map((v) => [v, v ? `${v} s` : 'Sem pausa']), s().prepSec ?? 10)}
    ${sel('restSec', 'Descanso entre séries', [45, 60, 90, 120, 150, 180].map((v) => [v, `${v} s`]), s().restSec)}</section>
  <h3>Câmara</h3><section class="group">${sel('model', 'Deteção do corpo', [['lite', 'Rápida (recomendada)'], ['full', 'Precisa, para telemóveis potentes']], s().model)}</section>`;

const reminders = () => `<section class="group">${isNative() ? tg('remind', 'Lembrar-me de treinar') : ''}${sel('remindHour', 'Hora do lembrete de treino', [7, 8, 9, 12, 13, 17, 18, 19, 20, 21, 22].map((h) => [h, `${h}:00`]), s().remindHour)}
    <p class="muted small">Nos dias de treino: ${dayNames()}. ${isNative() ? 'Se já treinaste, ou estás de férias, não toca. ' : ''}<a href="#/train/plan">Mudar os dias</a></p>
    ${isNative() ? '' : '<button class="btn secondary" data-action="remind">Pôr no calendário</button>'}</section>
  ${isNative() ? `<section class="group">${tg('water', 'Beber água, às 11h, 15h e 18h')}</section>` : ''}`;

const ai = () => `<p>Com uma chave da Google, a app lê fotos: vê o que tens no prato e avalia o teu corpo. É opcional. Sem ela, tens a lista de alimentos, a fita métrica e as linhas à mão.</p>
  ${hasKey() ? `<section class="card on-now"><b>${icon('check', 18)} Chave guardada</b><p class="muted">Só neste telemóvel.</p><div class="row"><button class="btn secondary" data-action="keyTest">Testar</button><button class="btn danger" data-action="keyDel">Apagar chave</button></div></section>` : `
  <h3>Como arranjar a chave</h3><ol class="steps-list"><li>Abre o <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> e entra com a tua conta Google. É preciso ter 18 anos.</li><li>Toca em "Create API key" e copia a chave. Não ligues a faturação, para nunca pagares nada.</li><li>Cola-a aqui em baixo.</li></ol>
  <form id="keyForm" autocomplete="off"><label class="field">Chave do Gemini<input id="aiKey" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Cola aqui"></label><button class="btn primary">Guardar e testar</button></form>`}
  <h3>O que convém saber</h3><ul class="facts"><li>A chave não vai para a tua conta nem para as cópias. Num telemóvel novo, cola-a outra vez. Não a partilhes.</li>
    <li>Cada foto que mandas avaliar vai para a Google. Na União Europeia, os termos dizem que não a usam para melhorar os produtos deles, mas guardam registos durante algum tempo.</li>
    <li>O plano grátis tem um limite de pedidos por dia, que a Google pode mudar. Quando acaba, a app avisa e voltas no dia seguinte.</li><li>As calorias de uma foto são uma estimativa. Confirma antes de guardar.</li></ul>`;

const data = () => {
  const snap = snapshot(), auto = Number(localStorage.getItem('bombado.autobak') ?? 0);
  return `${cloudEnabled() ? '<h3>Conta</h3><section class="group" id="account"><p class="muted small">A carregar…</p></section>' : ''}
  <h3>Cópia de segurança</h3><section class="group">
    <p class="muted small">${isAndroidApp() ? `Todos os dias, ao abrires, a app guarda uma cópia em Documentos/Bombado${auto ? ` (última a ${new Date(auto).toLocaleDateString('pt-PT')})` : ''}. ` : ''}${state.backupAt ? `Última cópia enviada a ${new Date(state.backupAt).toLocaleDateString('pt-PT')}. ` : ''}As fotos do corpo não entram nas cópias.</p>
    <button class="btn secondary" data-action="export">Guardar cópia</button><button class="btn secondary" data-action="import">Repor de um ficheiro</button>
    ${snap ? `<button class="btn text" data-action="restore">Voltar aos dados de antes da ${__APP_VERSION__}</button>` : ''}</section>
  ${isInstalled() || isNative() ? '' : `<h3>Instalar</h3><section class="group">${canPromptInstall() ? '<button class="btn secondary" data-action="install">Instalar no ecrã principal</button>' : `<p class="muted small">${isIOS() ? 'No Safari: Partilhar e "Adicionar ao ecrã principal".' : 'No Chrome: menu ⋮ e "Instalar app".'}</p>`}</section>`}
  <h3>Recomeçar</h3><section class="group"><button class="btn danger" data-action="reset">Apagar tudo</button></section>`;
};

const FAQ: [string, string][] = [
  ['Onde ponho o telemóvel?', 'Na vertical, de frente para ti, com a câmara da frente. Nas flexões, encostado à parede no chão, a um metro e meio. Precisa de luz e de ver a cabeça e os ombros.'],
  ['A câmara não conta as reps', 'Afasta-te um pouco, acende a luz e espera pelo contorno. Se continuar, usa "+1 rep": vale um terço dos minutos. Podes experimentar a deteção precisa em Definições, Sessão de treino.'],
  ['Fiz a série e ganhei 0 min', 'Se o saldo está no máximo, não entram mais minutos. Vê em Reels, Saldo.'],
  ['Os reels não bloqueiam', 'Vê se há um aviso no topo do Hoje. Depois abre Reels, Bloqueio e confirma os três passos. O Diagnóstico, no fim dessa página, mostra o que falhou.'],
  ['Enganei-me num registo', 'Toca nele para o corrigir ou apagar: treinos em Progresso, Histórico; peso e medidas em Corpo; noites em Sono; comida no próprio dia.'],
  ['Vou de férias', 'Marca as datas em Treino, Férias e pausas. A streak fica guardada e escolhes se os reels ficam livres ou bloqueados nesses dias.'],
  ['Quando subo de exercício?', 'Quando cumpres todas as séries no alvo máximo. Vê onde estás em Treino, Níveis.'],
  ['Mudei de telemóvel', 'Entra com a mesma conta em Definições, Conta e dados. As fotos do corpo e a chave da Google não passam.'],
];

const PAGES: Record<string, [string, () => string]> = {
  session: ['Sessão de treino', session],
  reminders: ['Lembretes', reminders],
  ai: ['Inteligência artificial', ai],
  data: ['Conta e dados', data],
  news: ['Novidades', newsPage],
  help: ['Ajuda', () => FAQ.map(([q, a]) => `<details class="help"><summary>${q}</summary><p>${a}</p></details>`).join('')],
};

export function settingsScreen(section = '') {
  const page = PAGES[section], redraw = () => settingsScreen(section);
  app.innerHTML = `<main class="screen">${page ? `${head({ title: page[0], back: ['#/settings', 'Definições'] })}${page[1]()}` : `${head({ title: 'Definições', back: ['#/', 'Hoje'] })}
    <h3>App</h3>${menu([
      row({ ic: 'voice', href: '#/settings/session', title: 'Sessão de treino', sub: 'Voz, sons, descanso, câmara' }),
      row({ ic: 'bell', href: '#/settings/reminders', title: 'Lembretes', sub: isNative() ? 'Treino e água' : 'Treino' }),
      row({ ic: 'camera', href: '#/settings/ai', title: 'Inteligência artificial', sub: hasKey() ? 'Ligada, com a tua chave' : 'Fotos da comida e do corpo' }),
      isAndroidApp() ? row({ ic: 'phone', act: 'data-action="pinWidget"', title: 'Widget no ecrã inicial', sub: 'Treino de hoje e minutos' }) : '',
      row({ ic: 'cloud', href: '#/settings/data', title: 'Conta e dados', sub: 'Conta, cópias, apagar' }),
      row({ ic: 'bolt', href: '#/settings/news', title: 'Novidades', sub: 'O que mudou nas últimas versões' }),
      row({ ic: 'help', href: '#/settings/help', title: 'Ajuda', sub: 'Respostas rápidas' }),
    ])}
    <h3>Noutras áreas</h3>${menu([
      row({ ic: 'lock', href: isAndroidApp() ? '#/reels/block' : '#/reels', title: isAndroidApp() ? 'Bloqueio de reels' : 'Minutos de reels', sub: 'Em Reels' }),
      isAndroidApp() ? row({ ic: 'alarm', href: '#/sleep/alarm', title: 'Despertador', sub: 'Em Sono' }) : '',
      row({ ic: 'calendar', href: '#/train/plan', title: 'Dias e material', sub: 'Em Treino' }),
      row({ ic: 'sun', href: '#/train/pause', title: 'Férias e pausas', sub: 'Em Treino' }),
    ])}<p class="muted center small">Bombado ${__APP_VERSION__}</p>`}</main>${nav('')}`;

  for (const el of $$<HTMLInputElement | HTMLSelectElement>('[data-set]', app))
    el.onchange = () => {
      const k = el.dataset.set!, v = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
      (s() as unknown as Record<string, unknown>)[k] = k === 'restSec' || k === 'remindHour' || k === 'prepSec' ? Number(v) : v;
      save();
      if (k === 'remind' && v) void remind(el as HTMLInputElement);
    };
  const vp = document.querySelector<HTMLSelectElement>('#voicePick');
  if (vp) voices(vp);
  const acc = document.getElementById('account');
  if (acc) void import('./account').then((m) => m.accountCard(acc));
  const kf = document.querySelector<HTMLFormElement>('#keyForm');
  if (kf)
    kf.onsubmit = async (e) => {
      e.preventDefault();
      const k = cleanKey($<HTMLInputElement>('#aiKey').value), b = $<HTMLButtonElement>('button', kf);
      if (!looksLikeKey(k)) return toast('Isto não parece uma chave. Copia-a inteira do AI Studio.');
      b.disabled = true;
      b.textContent = 'A testar…';
      try {
        await testKey(k);
        setKey(k);
        toast('A chave funciona');
        redraw();
      } catch (err) {
        toast(esc((err as Error).message), 5000);
        b.disabled = false;
        b.textContent = 'Guardar e testar';
      }
    };

  bind(app, {
    keyTest: async () => {
      const { aiKey } = await import('../ai/gemini');
      await testKey(aiKey()).then(() => toast('A chave funciona')).catch((e: Error) => toast(esc(e.message), 5000));
    },
    keyDel: async () => {
      if (!(await sure('Apagar a chave?', 'Sai deste telemóvel. Podes colar outra quando quiseres.', 'Apagar'))) return;
      setKey('');
      redraw();
    },
    export: async () => {
      await shareFile(new File([exportData()], `bombado-${today()}.json`, { type: 'application/json' }));
      state.backupAt = new Date().toISOString();
      save();
      redraw();
    },
    pinWidget: async () => {
      const { blocker } = await import('../native/blocker');
      const r = await (await blocker()).pinWidget().catch(() => ({ ok: false }));
      if (!r.ok) modal('<h2>Adicionar o widget</h2><p>Carrega sem largar num espaço vazio do ecrã inicial, toca em <b>Widgets</b>, procura <b>Bombado</b> e arrasta o "treino de hoje" para o ecrã.</p><button class="btn primary" data-close>Percebi</button>');
    },
    remind: () => remind(),
    install: async () => {
      if (await promptInstall()) redraw();
    },
    restore: async () => {
      const old = snapshot();
      if (old && (await choose('Voltar atrás?', `Repõe os dados de ${new Date(old.at).toLocaleString('pt-PT')}. O que fizeste depois perde-se.`, [['yes', 'Repor', 'danger']]))) importData(old.data);
    },
    import: () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'application/json';
      inp.onchange = async () => {
        const text = (await inp.files?.[0]?.text()) ?? '';
        let n = 0;
        try {
          const d = JSON.parse(text) as { v?: number; history?: unknown[] };
          if (d.v !== 1) throw new Error('versão');
          n = d.history?.length ?? 0;
        } catch {
          return toast('Este ficheiro não é uma cópia da Bombado');
        }
        if (await sure('Repor esta cópia?', `Tem ${n} ${n === 1 ? 'treino' : 'treinos'}. Substitui tudo o que está agora na app.`, 'Repor')) importData(text);
      };
      inp.click();
    },
    reset: async () => {
      if (await sure('Apagar tudo?', `Sai tudo deste telemóvel: treinos, níveis, registos, fotos do corpo e a chave da Google. ${hasSession() ? 'Também sais da conta. A cópia na nuvem fica lá e volta se entrares outra vez.' : 'Não dá para desfazer.'}`, 'Apagar tudo')) resetAll();
    },
  });
}

async function remind(box?: HTMLInputElement) {
  const days = state.profile?.days ?? [], h = s().remindHour;
  if (!days.length) return toast('Escolhe primeiro os dias de treino');
  if (!isNative()) return shareFile(new File([reminderIcs(days, h, location.href.split('#')[0]!)], 'treino-bombado.ics', { type: 'text/calendar' }));
  if (await (await import('../native/device')).askNotify()) {
    save(); // marca os avisos, agora que há licença
    return toast(`Aviso às ${h}:00 nos dias de treino`, 3500);
  }
  s().remind = false;
  if (box) box.checked = false;
  save();
  toast('Autoriza as notificações nas definições do Android', 3500);
}

function voices(vp: HTMLSelectElement) {
  setTimeout(() => vp.options[0]?.textContent === 'A carregar…' && (vp.closest('label')!.hidden = true), 4000);
  void voicePlugin().then((v) => v.voices()).then(({ voices, current }) => {
    vp.innerHTML = voices.length ? voices.map((o) => `<option value="${esc(o.name)}" ${o.name === current ? 'selected' : ''}>${esc(o.label)}</option>`).join('') : '<option>Sem vozes em português (instala nas definições de voz do Android)</option>';
    vp.onchange = async () => {
      await (await voicePlugin()).setVoice({ name: vp.value });
      speak('Bora treinar. Desce devagar e sobe com força.');
    };
  }).catch(() => (vp.closest('label')!.hidden = true));
}
