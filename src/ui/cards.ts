// Boss da semana (ecrã Progresso).
import { bossState, claimBoss } from '../game/extras';
import { confetti, fx } from '../game/fx';
import { save, state } from '../store';
import { toast } from './dom';

export function bossCard() {
  const b = bossState(state);
  const pct = b.left / b.hp;
  return `<section class="card boss ${b.dead ? 'dead' : ''}">
    <div class="boss-head"><span class="boss-ic">${b.icon}</span>
      <div><small>Boss da semana</small><b>${b.name}</b></div>
      <em>${b.dead ? 'Derrotado!' : `${b.left} HP`}</em></div>
    <div class="hpbar"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>
    <small class="muted">${b.dead ? 'Ganhaste um baú garantido raro ou melhor. Volta na segunda para o próximo.' : 'Cada rep verificada tira 1 HP, ginásio tira 40. Derrota-o até domingo para ganhar um baú raro.'}</small>
  </section>`;
}

/** Paga o boss se foi derrotado (chamado ao abrir o ecrã Hoje). */
export function payBoss() {
  const c = claimBoss(state);
  if (!c) return;
  save();
  setTimeout(() => {
    fx.chest(c.rarity);
    confetti(200);
    toast(`Boss derrotado! Baú ${c.rarity}: +${c.xp} XP${c.shield ? '<br>Escudo extra' : ''}${c.title ? `<br>Título: ${c.title}` : ''}`, 5000);
  }, 500);
}
