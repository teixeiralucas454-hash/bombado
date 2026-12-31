// Procurar: todas as funções e exercícios da app, com o sítio onde estão. Uma função nova entra aqui.
import { EXERCISES } from '../data/exercises';
import { dayKey } from '../data/plan';
import { isAndroidApp } from '../native/blocker';
import { app } from './dom';
import { icon } from './icons';
import { empty, head, menu, nav, row } from './shell';

/** título, onde está, endereço, ícone, outras palavras com que se procura, só Android */
type Item = [string, string, string, string, string, boolean?];
const ITEMS: Item[] = [
  ['Começar o treino do dia', 'Treino', '#/train', 'play', 'treinar plano empurrar puxar pernas'],
  ['Treino de 15 ou 5 minutos', 'Treino', '#/train', 'timer', 'rapido curto pouco tempo mini serie'],
  ['Desafio de 1 minuto', 'Treino', '#/train', 'trophy', 'recorde 60 segundos maximo'],
  ['Os teus treinos', 'Treino', '#/train', 'dumbbell', 'criar montar personalizado proprio rotina'],
  ['Alternar exercícios', 'Treino, no plano do dia', '#/train', 'timer', 'superserie menos tempo par'],
  ['Mobilidade', 'Treino', '#/train', 'stretch', 'alongar esticar alongamentos'],
  ['Recuperação muscular', 'Treino', '#/train', 'body', 'cansado dores descansar musculos'],
  ['Níveis dos exercícios', 'Treino, Níveis', '#/train/levels', 'chart', 'progressao escada mais dificil facil'],
  ['Dias de treino e material', 'Treino', '#/train/plan', 'calendar', 'plano halteres mochila altura idade nome feriados ginasio'],
  ['Férias ou doente', 'Treino', '#/train/pause', 'sun', 'pausa parar viagem ausente'],
  ['Registar comida', 'Corpo, Comida', '#/food', 'food', 'proteina calorias kcal alimentos comer almoco jantar'],
  ['Código de barras', 'Corpo, Comida', '#/food', 'barcode', 'ler produto embalagem scan'],
  ['Foto da comida', 'Corpo, Comida', '#/food', 'camera', 'ia prato calorias'],
  ['Refeições guardadas', 'Corpo, Comida', '#/food', 'food', 'repetir pequeno almoco favoritas'],
  ['Peso', 'Corpo', '#/body', 'body', 'pesar pesagem balanca kg quilos'],
  ['Medidas da fita', 'Corpo, Fita', '#/body/tape', 'ruler', 'cintura ombros braco peito coxa cm medir'],
  ['Fotos do corpo', 'Corpo, Fotos', '#/body/photos', 'camera', 'fisico avaliacao ia temporizador antes depois video evolucao'],
  ['Retrospetiva do mês', 'Corpo, Progresso', '#/progress/recap', 'calendar', 'resumo ano wrapped balanco'],
  ['Desafio de 30 dias', 'Corpo, Progresso, Desafios', '#/progress/awards', 'trophy', 'meta mensal mes'],
  ['Missões e boss da semana', 'Corpo, Progresso, Desafios', '#/progress/awards', 'bolt', 'bau golem xp'],
  ['Conquistas e título', 'Corpo, Progresso, Desafios', '#/progress/awards', 'trophy', 'medalhas'],
  ['Recordes', 'Corpo, Progresso, Desafios', '#/progress/awards', 'trophy', 'melhor maximo'],
  ['Calendário e registar ginásio', 'Corpo, Progresso, Histórico', '#/progress/history', 'calendar', 'treinos passados apagar corrigir dia esqueci'],
  ['Saldo de minutos', 'Reels', '#/reels', 'phone', 'tiktok instagram ganhar tempo ecra'],
  ['Modo foco', 'Reels', '#/reels', 'lock', 'estudar fechar tudo concentrar', true],
  ['Bloqueio de reels', 'Reels, Bloqueio', '#/reels/block', 'lock', 'tiktok instagram facebook browser desligar', true],
  ['Desbloqueio de emergência', 'Reels, Bloqueio', '#/reels/block', 'unlock', 'abrir preso urgente', true],
  ['Wi-Fi de casa', 'Reels, Bloqueio', '#/reels/block', 'lock', 'wifi rede onde bloqueia horario', true],
  ['Pausa antes dos reels', 'Reels, Bloqueio', '#/reels/block', 'timer', '10 segundos', true],
  ['Quanto vale cada rep', 'Reels, Quanto vale', '#/reels/rules', 'phone', 'minutos por repeticao limite maximo saldo'],
  ['Registar a noite', 'Sono', '#/sleep', 'moon', 'dormir horas sono recuperacao'],
  ['Soneca', 'Sono', '#/sleep', 'moon', 'sesta dormir 20 minutos'],
  ['Despertador', 'Sono, Deitar e acordar', '#/sleep/alarm', 'alarm', 'alarme acordar manha flexoes', true],
  ['Hora de deitar', 'Sono, Deitar e acordar', '#/sleep/alarm', 'moon', 'noite bloqueio dormir', true],
  ['Voz, sons e descanso', 'Definições', '#/settings/session', 'voice', 'spotify musica aquecimento segundos camara vibrar som'],
  ['Lembretes', 'Definições', '#/settings/reminders', 'bell', 'avisos notificacoes agua'],
  ['Chave da inteligência artificial', 'Definições', '#/settings/ai', 'camera', 'gemini google ia api key'],
  ['Conta, cópias e apagar tudo', 'Definições', '#/settings/data', 'cloud', 'backup dados exportar nuvem telemovel novo'],
  ['Novidades', 'Definições', '#/settings/news', 'bolt', 'versao mudou atualizacao novo'],
  ['Ajuda', 'Definições', '#/settings/help', 'help', 'perguntas duvidas'],
];
export const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/-/g, '');

export function find(q: string, android: boolean) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const all = [
    ...ITEMS.filter((i) => android || !i[5]).map(([title, where, href, ic, more]) => ({ title, where, href, ic, more })),
    ...EXERCISES.map((e) => ({ title: e.name, where: `Exercício. ${e.muscles}`, href: `#/train/ex/${e.id}`, ic: 'dumbbell', more: 'exercicio' })),
  ];
  if (!words.length) return [];
  return all.map((i) => {
    const t = plain(i.title), rest = plain(`${i.where} ${i.more}`);
    // No título vale mais, e no início de uma palavra mais ainda.
    const pts = words.map((w): number => (t.startsWith(w) ? 4 : ` ${t}`.includes(` ${w}`) ? 3 : ` ${rest}`.includes(` ${w}`) ? 2 : t.includes(w) ? 1 : 0));
    return { i, pts: pts.includes(0) ? 0 : pts.reduce((a, b) => a + b, 0) };
  }).filter((x) => x.pts).sort((a, b) => b.pts - a.pts).slice(0, 12).map((x) => x.i);
}

let last = '';
export function searchScreen() {
  const android = isAndroidApp(), areas: [string, string[]][] = [];
  for (const [title, where, , , , only] of ITEMS) {
    if (only && !android) continue;
    const a = where.replace('Corpo, ', '').split(',')[0]!.replace(/^(Fita|Fotos)$/, 'Corpo'), g = areas.find((x) => x[0] === a);
    if (g) g[1].push(title);
    else areas.push([a, [title]]);
  }
  app.innerHTML = `<main class="screen">${head({ title: 'Procurar', back: ['#/', 'Hoje'] })}
    <label class="find">${icon('search')}<input id="q" type="search" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" placeholder="Soneca, flexões, peso…" aria-label="Procurar na app" value="${last.replace(/["<&]/g, '')}"></label>
    <div id="found" aria-live="polite"></div></main>${nav('#/')}`;
  const q = document.querySelector<HTMLInputElement>('#q')!, out = document.getElementById('found')!;
  const go = (href: string) => (href === '#/progress/recap' ? `${href}/${dayKey(new Date()).slice(0, 7)}` : href);
  const draw = () => {
    last = q.value;
    const hits = find(q.value, android);
    out.innerHTML = hits.length ? menu(hits.map((i) => row({ ic: i.ic, href: go(i.href), title: i.title, sub: i.where })))
      : q.value.trim() ? empty('search', 'Não encontrei', 'Tenta outra palavra, por exemplo "minutos" ou "alarme".')
      : areas.map(([a, titles]) => `<h3>${a}</h3><div class="chips">${titles.map((t) => `<a class="chip-btn" href="${go(ITEMS.find((i) => i[0] === t)![2])}">${t}</a>`).join('')}</div>`).join('');
  };
  q.oninput = draw;
  q.onkeydown = (e) => {
    if (e.key === 'Enter') q.blur();
  };
  draw();
  if (!last) q.focus({ preventScroll: true });
}
