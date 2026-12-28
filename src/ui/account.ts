// Ecrã da conta (nome de utilizador + palavra-passe). Carregado só quando necessário.
import { hasSession } from '../cloud/config';
import { cleanUser, onStatus, signIn, signOut, signUp, start, status } from '../cloud/sync';
import { state } from '../store';
import { $, esc, toast } from './dom';

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '');

export async function accountCard(el: HTMLElement, initial: 'in' | 'up' = 'up') {
  let mode = initial;
  const draw = () => {
    if (status.email) {
      el.innerHTML = `<b>Conta</b>
        <p>Entras com <b class="ok">${esc(status.email)}</b>. O nome que aparece na app é o do teu perfil (${esc(state.profile?.name ?? '')}).</p>
        <p class="muted small">${status.error ? esc(status.error) : status.at ? `Progresso guardado na nuvem às ${fmt(status.at)}. Entra com este nome noutro telemóvel e continuas de onde paraste.` : 'A sincronizar…'}</p>
        <div class="row"><button class="btn secondary" data-acc="sync">Sincronizar agora</button><button class="btn secondary" data-acc="out">Sair</button></div>`;
      return;
    }
    if (hasSession()) {
      el.innerHTML = `<b>Conta</b><p>Tens conta ligada neste telemóvel.</p><p class="muted small">${status.error ? esc(status.error) : 'A sincronizar…'}</p>
        <div class="row"><button class="btn secondary" data-acc="sync">Tentar agora</button><button class="btn secondary" data-acc="out">Sair</button></div>`;
      return;
    }
    el.innerHTML = `<b>Conta (grátis)</b>
      <p class="muted small">Guarda o progresso na nuvem para não o perderes ao trocar de telemóvel.</p>
      <p class="muted small">O nome de utilizador fica em minúsculas, sem espaços nem acentos (ex.: "Lucas T" fica "lucast").</p>
      <div class="seg"><button class="${mode === 'up' ? 'on' : ''}" data-acc="up">Criar conta</button><button class="${mode === 'in' ? 'on' : ''}" data-acc="in">Já tenho conta</button></div>
      <input id="user" aria-label="Nome de utilizador" autocomplete="username" autocapitalize="none" maxlength="20" placeholder="nome de utilizador">
      <input id="pass" aria-label="Palavra-passe" type="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" placeholder="palavra-passe (mín. 6)">
      <button class="btn" data-acc="go">${mode === 'up' ? 'Criar conta' : 'Entrar'}</button>
      ${mode === 'up' ? '<p class="muted small">Guarda bem a palavra-passe: não há recuperação por email.</p>' : ''}`;
  };
  onStatus(draw);
  draw();
  el.onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-acc]');
    if (!b) return;
    const act = b.dataset.acc!;
    if (act === 'up' || act === 'in') {
      mode = act;
      return draw();
    }
    b.disabled = true;
    try {
      if (act === 'go') {
        const user = cleanUser($<HTMLInputElement>('#user', el).value);
        const pass = $<HTMLInputElement>('#pass', el).value;
        if (user.length < 3) throw new Error('O nome precisa de 3 a 20 letras ou números.');
        if (pass.length < 6) throw new Error('A palavra-passe precisa de pelo menos 6 caracteres.');
        await (mode === 'up' ? signUp(user, pass) : signIn(user, pass));
        toast('Conta ligada. O progresso fica guardado.');
      } else if (act === 'sync') await start();
      else if (act === 'out') await signOut();
    } catch (err) {
      toast(esc((err as Error).message), 3500);
    }
    b.disabled = false;
    draw();
  };
  if (!status.email) await start().catch(() => false);
}
