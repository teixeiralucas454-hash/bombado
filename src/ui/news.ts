// Novidades: o que mudou nas últimas versões e onde está. A linha no Hoje só aparece até ser vista.
import { isAndroidApp } from '../native/blocker';
import { icon } from './icons';
import { menu, row } from './shell';

const KEY = 'bombado.news', NOW = '2.18';
export const newsSeen = () => {
  try {
    localStorage.setItem(KEY, NOW);
  } catch { /* sem espaço: volta a aparecer */ }
};
export const newsRow = () => (localStorage.getItem(KEY) === NOW ? '' : `<section class="news"><a href="#/settings/news">${icon('bolt', 20)}<span><b>Novidades da ${NOW}</b><small>O que mudou e onde está</small></span></a><button data-action="newsOff" aria-label="Esconder">${icon('close', 20)}</button></section>`);

export function newsPage() {
  newsSeen();
  const a = isAndroidApp();
  return `<h3>O que mudou de sítio</h3>${menu([
    row({ ic: 'phone', href: '#/reels', title: 'Reels e Sono na barra', sub: 'O que usas todos os dias fica a um toque' }),
    row({ ic: 'food', href: '#/food', title: 'Comida e Progresso', sub: 'Agora dentro do Corpo, nos separadores de cima' }),
    row({ ic: 'flame', href: '#/', title: 'Hoje com um só cartão', sub: 'A noite, o treino, os minutos e deitar, conforme a hora' }),
    ...(a ? [row({ ic: 'alarm', href: '#/sleep/alarm', title: 'Deitar e acordar', sub: 'As horas e o despertador no mesmo ecrã. Nas férias, os da semana calam-se' })] : []),
  ])}<h3>Mais fácil de encontrar</h3>${menu([
    row({ ic: 'search', href: '#/search', title: 'Procurar', sub: 'A lupa no Hoje leva-te a qualquer função' }),
    row({ ic: 'trophy', href: '#/progress/awards', title: 'Desafios num só sítio', sub: 'Missões, boss, 30 dias, conquistas e recordes' }),
  ])}<h3>Treino</h3>${menu([
    row({ ic: 'dumbbell', href: '#/train', title: 'Trocar um exercício', sub: 'Antes da 1.ª série, por outro do mesmo músculo' }),
    row({ ic: 'dumbbell', href: '#/train', title: 'Os teus treinos', sub: 'Montas com os exercícios que quiseres' }),
    row({ ic: 'trophy', href: '#/train', title: 'Desafio de 1 minuto', sub: 'Quantas reps fazes em 60 segundos' }),
    row({ ic: 'trophy', href: '#/progress/awards', title: 'Desafio de 30 dias', sub: 'Uma meta de reps, a juntar em qualquer treino' }),
  ])}<h3>Corpo e comida</h3>${menu([
    row({ ic: 'calendar', href: '#/progress', title: 'Retrospetiva', sub: 'O teu mês e o teu ano, em Corpo, Progresso' }),
    row({ ic: 'camera', href: '#/body/photos', title: 'Foto com temporizador', sub: 'Com a anterior por cima, para ficares na mesma posição' }),
    row({ ic: 'food', href: '#/food', title: 'As tuas refeições', sub: 'Guardas uma vez e juntas com um toque' }),
  ])}${a ? `<h3>Reels e sono</h3>${menu([
    row({ ic: 'lock', href: '#/reels', title: 'Modo foco', sub: 'Fecha tudo até 4 horas, mesmo com saldo' }),
    row({ ic: 'timer', href: '#/reels/block', title: 'Pausa antes dos reels', sub: '10 segundos para pensares, se a ligares' }),
    row({ ic: 'moon', href: '#/sleep', title: 'Soneca com despertador', sub: 'Acorda-te e fica registada' }),
  ])}` : ''}`;
}
