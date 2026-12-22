// Paragem de emergência do despertador: copiar uma frase comprida sem um único erro.
const PHRASES = [
  'Hoje escolho ficar na cama em vez de fazer umas simples flexões, e sei muito bem que logo à noite vou olhar para trás e arrepender-me desta decisão.',
  'Eu, que quero ganhar músculo a sério, prefiro escrever esta frase enorme às sete da manhã do que encostar o peito ao chão meia dúzia de vezes.',
  'O despertador fez o trabalho dele, a câmara estava pronta para contar, e mesmo assim decidi treinar os polegares em vez de treinar o peito e os braços.',
];

export const pickPhrase = (now = new Date()) => PHRASES[now.getDate() % PHRASES.length]!;

/** Quantas letras estão certas desde o início (a escrita pára de contar no primeiro erro). */
export function matched(phrase: string, typed: string) {
  let i = 0;
  while (i < typed.length && typed[i] === phrase[i]) i++;
  return i;
}
export const phraseDone = (phrase: string, typed: string) => typed.trimEnd() === phrase;
