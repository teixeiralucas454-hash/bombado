// Ecrãs de conta (código por email) e liga de amigos. Carregado só quando necessário.
import { cleanUser, client, onStatus, push, signIn, signOut, signUp, start, status } from '../cloud/sync';
import { cleanCode, newLeagueCode, weekXp } from '../cloud/league';
import { mondayKey } from '../game/extras';
import { save, state } from '../store';
import { $, esc, toast } from './dom';

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' }) : '');

export async function accountCard(el: HTMLElement, initial: 'in' | 'up' = 'up') {
  let mode = initial;
  const draw = () => {
    if (status.email) {
      el.innerHTML = `<b>☁️ Conta</b>
        <p class="ok">@${esc(status.email)}</p>
        <p class="muted small">${status.error ? `⚠️ ${esc(status.error)}` : status.at ? `Progresso guardado na nuvem às ${fmt(status.at)}. Entra com este nome noutro telemóvel e continuas de onde paraste.` : 'A sincronizar…'}</p>
        <div class="row"><button class="btn ghost" data-acc="sync">Sincronizar agora</button><button class="btn ghost" data-acc="out">Sair</button></div>`;
      return;
    }
    el.innerHTML = `<b>☁️ Conta (grátis)</b>
      <p class="muted small">Guarda o progresso na nuvem para não o perderes ao trocar de telemóvel e entra na liga com amigos.</p>
      <div class="seg"><button class="${mode === 'up' ? 'on' : ''}" data-acc="up">Criar conta</button><button class="${mode === 'in' ? 'on' : ''}" data-acc="in">Já tenho conta</button></div>
      <input id="user" autocomplete="username" autocapitalize="none" maxlength="20" placeholder="nome de utilizador">
      <input id="pass" type="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" placeholder="palavra-passe (mín. 6)">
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
        toast('☁️ Conta ligada! O teu progresso fica guardado.');
      } else if (act === 'sync') await push();
      else if (act === 'out') await signOut();
    } catch (err) {
      toast(`⚠️ ${esc((err as Error).message)}`, 3500);
    }
    b.disabled = false;
    draw();
  };
  if (!status.email) await start().catch(() => false);
}

export async function leagueCard(el: HTMLElement) {
  const loggedIn = status.email || (await start().catch(() => false));
  if (!loggedIn) {
    el.innerHTML = `<b>🏆 Liga dos amigos</b><p class="muted small">Compete com amigos pelo XP da semana. Cria conta nas <a href="#/settings">Definições</a> para entrar.</p>`;
    return;
  }
  if (!state.league) {
    el.innerHTML = `<b>🏆 Liga dos amigos</b>
      <p class="muted small">Ranking semanal de XP (recomeça à segunda). Cria uma liga e manda o código aos amigos, ou entra numa.</p>
      <button class="btn" data-lg="new">Criar liga</button>
      <div class="row"><input id="lgCode" maxlength="6" placeholder="Código" autocapitalize="characters"><button class="btn ghost" data-lg="join">Entrar</button></div>`;
  } else {
    el.innerHTML = `<b>🏆 Liga ${esc(state.league)}</b><p class="muted small">A carregar o ranking…</p>`;
    await push();
    const { data, error } = await client()
      .from('league_members')
      .select('user_id,name,week_xp,week')
      .eq('league', state.league)
      .order('week_xp', { ascending: false })
      .limit(50);
    const me = (await client().auth.getUser()).data.user?.id;
    const week = mondayKey();
    const rows = (data ?? []).map((r) => ({ ...r, week_xp: r.week === week ? r.week_xp : 0 })).sort((a, b) => b.week_xp - a.week_xp);
    const medal = ['🥇', '🥈', '🥉'];
    el.innerHTML = `<div class="row-h"><b>🏆 Liga ${esc(state.league)}</b><small class="muted">XP desta semana</small></div>
      ${error ? `<p class="muted small">⚠️ ${esc(error.message)}</p>` : ''}
      <ol class="league">${rows.map((r, i) => `<li class="${r.user_id === me ? 'me' : ''}"><span>${medal[i] ?? i + 1}</span><b>${esc(r.name)}</b><em>${r.week_xp}</em></li>`).join('') || `<li><span>1</span><b>Tu</b><em>${weekXp(state)}</em></li>`}</ol>
      ${rows.length < 2 ? '<p class="muted small">Ainda estás sozinho. Convida amigos!</p>' : ''}
      <div class="row"><button class="btn" data-lg="invite">Convidar amigos</button><button class="btn ghost" data-lg="leave">Sair</button></div>`;
  }
  el.onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-lg]');
    if (!b) return;
    switch (b.dataset.lg) {
      case 'new':
        state.league = newLeagueCode();
        break;
      case 'join': {
        const c = cleanCode($<HTMLInputElement>('#lgCode', el).value);
        if (c.length !== 6) return toast('O código tem 6 letras/números');
        state.league = c;
        break;
      }
      case 'leave':
        await client().from('league_members').delete().eq('user_id', (await client().auth.getUser()).data.user!.id);
        state.league = null;
        break;
      case 'invite': {
        const url = location.href.split('#')[0]!;
        const text = `Junta-te à minha liga no Bombado 💪 Instala a app em ${url} , cria conta em Definições e entra na liga com o código ${state.league}`;
        if (navigator.share) await navigator.share({ text }).catch(() => {});
        else {
          await navigator.clipboard?.writeText(text);
          toast('Convite copiado');
        }
        return;
      }
    }
    save();
    void leagueCard(el);
  };
}
