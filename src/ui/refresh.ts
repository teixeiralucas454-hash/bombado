/**
 * Redesenha o ecrã atual com dados novos (nuvem, saldo gasto). Nunca a meio de um treino, de uma folha aberta
 * ou de um campo a ser escrito: redesenhar aí apagava o que se estava a fazer.
 */
export function refreshScreen() {
  if (document.querySelector('.session, .warmup, .marker, .modal, .alarm, .summary, .onboard, .unlock, .shoot, .recap')) return;
  if (document.activeElement instanceof HTMLInputElement) return;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
