// Paragem de emergência do despertador: copiar uma frase comprida sem um único erro.
const PHRASES = [
  'Hoje escolho ficar na cama em vez de fazer umas simples flexões, e sei muito bem que logo à noite vou olhar para trás e arrepender-me desta decisão.',
  'Eu, que quero ganhar músculo a sério, prefiro escrever esta frase enorme às sete da manhã do que encostar o peito ao chão meia dúzia de vezes.',
  'O despertador fez o trabalho dele, a câmara estava pronta para contar, e mesmo assim decidi treinar os polegares em vez de treinar o peito e os braços.',
];

export const pickPhrase = (now = new Date()) => PHRASES[now.getDate() % PHRASES.length]!;

// O teclado do telemóvel mete maiúsculas, espaços a dobrar e aspas à sua maneira: só contam as letras e a ordem delas.
const simple = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Quantas letras da frase estão certas desde o início, e se já há um erro. */
export function check(phrase: string, typed: string) {
  const p = simple(phrase), t = simple(typed);
  let n = 0;
  while (n < t.length && t[n] === p[n]) n++;
  // Até onde vai isso na frase original, para a pintar.
  let at = 0;
  for (let k = 0; at < phrase.length && k < n; at++) if (simple(phrase[at]!)) k++;
  while (n > 0 && at < phrase.length && !simple(phrase[at]!)) at++; // vírgulas e espaços vão com a palavra
  return { at, wrong: n < t.length, done: t === p };
}
