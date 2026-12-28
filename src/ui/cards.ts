// Boss da semana (ecrã Progresso).
import { bossState, claimBoss } from '../game/extras';
import { confetti, fx } from '../game/fx';
import { MONTH, MONTH_XP, monthState, startMonth, type MonthGroup } from '../game/month';
import { save, state } from '../store';
import { modal, toast } from './dom';
import { dayText, shortDay, undoable } from './shell';

/** Desafio de 30 dias: escolhe-se a meta e ela enche-se com os treinos. */
export function monthCard() {
  const m = monthState(state);
  if (!m) return `<section class="card"><b>Desafio de 30 dias</b><p class="muted small">Uma meta de flexões, elevações ou agachamentos, a juntar em qualquer treino. Ganhas ${MONTH_XP} XP e um escudo.</p><button class="btn secondary" data-action="month">Escolher a meta</button></section>`;
  const head = `<div class="row-between"><b>${m.name} em 30 dias</b><span class="muted">${m.done} de ${m.n}</span></div><div class="qbar"><i style="width:${Math.min(100, (m.done / m.n) * 100)}%"></i></div>`;
  if (m.won || m.over) return `<section class="card">${head}<p class="small ${m.won ? 'ok' : 'muted'}">${m.won ? `Ganhaste! +${MONTH_XP} XP e um escudo.` : `Acabou ${dayText(m.until).toLowerCase()}. Ficaram ${m.done} feitas.`}</p><button class="btn secondary" data-action="month">Novo desafio</button></section>`;
  const today = m.perDay - m.todayReps;
  return `<section class="card">${head}<p class="small muted">Dia ${m.day} de 30, até ${shortDay(m.until)}. ${today > 0 ? `Hoje faltam ${today}.` : 'O de hoje está feito.'} Contam as que a câmara vê.</p><button class="btn text" data-action="monthOff">Desistir</button></section>`;
}

export const monthActions = (redraw: () => void) => ({
  month: () => {
    const m = modal(`<h2>Desafio de 30 dias</h2><p class="muted">Conta todas as variantes, em qualquer treino. Começa hoje.</p>
      ${(Object.keys(MONTH) as MonthGroup[]).map((g) => `<h3>${MONTH[g].name}</h3><div class="seg three">${MONTH[g].per.map((n) => `<button data-g="${g}" data-n="${n}">${n * 30}<small>${n} por dia</small></button>`).join('')}</div>`).join('')}
      <button class="btn text" data-close>Cancelar</button>`);
    m.el.classList.add('month-pick');
    m.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
      if (!b) return;
      m.close();
      startMonth(state, b.dataset.g as MonthGroup, Number(b.dataset.n));
      save();
      toast('Começou. As de hoje já contam.');
      redraw();
    });
  },
  monthOff: () => undoable('Desafio terminado', ['month'], () => (state.month = undefined), redraw),
});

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
