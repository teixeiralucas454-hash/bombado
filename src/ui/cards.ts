// Cartões do ecrã Hoje: boss semanal, hábitos e banco de tempo de ecrã.
import { bossState, claimBoss, HABITS, HABIT_XP, habitStreak, screenBalance, spendScreen, toggleHabit } from '../game/extras';
import { confetti, fx } from '../game/fx';
import { dayKey } from '../data/plan';
import { save, state } from '../store';
import { modal, toast } from './dom';
import { isAndroidApp } from '../native/blocker';

export function bossCard() {
  const b = bossState(state);
  const pct = b.left / b.hp;
  return `<section class="card boss ${b.dead ? 'dead' : ''}">
    <div class="boss-head"><span class="boss-ic">${b.dead ? '💀' : b.icon}</span>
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
    toast(`💀 Boss derrotado! Baú ${c.rarity}: +${c.xp} XP${c.shield ? '<br>🛡️ Escudo extra' : ''}${c.title ? `<br>🏷️ Título: ${c.title}` : ''}`, 5000);
  }, 500);
}

export function habitsCard() {
  const done = state.habits[dayKey(new Date())] ?? [];
  const st = habitStreak(state);
  return `<section class="card habits"><div class="row-h"><b>Hábitos de hoje</b><small class="muted">${st > 1 ? `🔥 ${st} dias seguidos` : `+${HABIT_XP} XP cada`}</small></div>
    <div class="habit-row">${HABITS.map((h) => `<button class="habit ${done.includes(h.id) ? 'on' : ''}" data-action="habit" data-id="${h.id}"><span>${h.icon}</span><small>${h.label}</small></button>`).join('')}</div>
  </section>`;
}

export function screenCard() {
  const bal = screenBalance(state);
  const until = state.screenUntil ? Date.parse(state.screenUntil) : 0;
  const active = until > Date.now();
  return `${isAndroidApp() ? '<a class="card blk-warn" id="blkwarn" href="#/settings" hidden></a>' : ''}<section class="card screenbank">
    <div><small>📱 Tempo de ecrã ganho</small><b>${bal} min</b>${active ? `<small class="ok">Pausa em curso até ${new Date(until).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</small>` : `<small class="muted">1 rep bem feita = ${state.settings.minPerRep || 1} min de reels/TikTok</small>`}</div>
    <button class="btn ${bal && !isAndroidApp() ? '' : 'ghost'}" data-action="screen">${bal && !isAndroidApp() ? 'Usar' : 'Como funciona'}</button>
  </section>`;
}

export const cardActions = (rerender: () => void) => ({
  habit: (el: HTMLElement) => {
    const xp = toggleHabit(state, el.dataset.id!);
    save();
    if (xp > 0) {
      fx.rep(4);
      if ((state.habits[dayKey(new Date())]?.length ?? 0) === HABITS.length) {
        confetti(50);
        toast('✅ Hábitos do dia todos feitos!');
      }
    }
    rerender();
  },
  screen: () => {
    const bal = screenBalance(state);
    // Na app Android o tempo conta sozinho enquanto vês: não há blocos para gastar.
    const opts = isAndroidApp() ? [] : [10, 20, 30, 60].filter((m) => m <= bal);
    const m = modal(`<h2>Banco de tempo de ecrã</h2>
      <p>Tens <b>${bal} min</b>. Ganhas ${state.settings.minPerRep || 1} min por cada rep com boa forma (nota 60 ou mais), o mesmo por cada 10 s de prancha ou suspensão e 30 min por cada ida ao ginásio. Semanas seguidas a treinar dão +10% por semana. Reps contadas à mão valem um terço.</p>
      ${isAndroidApp() ? `<p>É só abrires o TikTok ou os Reels: o tempo conta ao segundo e só enquanto estás a ver. Ao saíres, o resto fica guardado (máximo ${(state.settings.maxBank || 120) / 60} h). Sem saldo, a app fecha e propõe uma série.</p>` : ''}
      ${isAndroidApp() ? '' : opts.length ? `<div class="stack">${opts.map((o) => `<button class="btn" data-spend="${o}">Usar ${o} min</button>`).join('')}</div>` : '<p class="muted">Ainda sem saldo. Faz um treino para ganhar minutos.</p>'}
      ${isAndroidApp() ? '<a class="btn ghost" href="#/settings" data-close>🔒 Configurar o bloqueio de reels e TikTok</a>' : `<details class="howto"><summary>Bloquear mesmo os reels e o TikTok</summary>
        <p class="small">Uma app web não consegue bloquear outras apps. Para ficar a sério:</p>
        <p class="small"><b>Android:</b> Definições → Bem-estar digital → Temporizadores de apps. Põe Instagram e TikTok a 5 min por dia. Quando quiseres mais, gasta minutos aqui e aumenta o limite à mão.</p>
        <p class="small"><b>iPhone:</b> Definições → Tempo de ecrã → Limites de apps, com um código que outra pessoa escolhe.</p>
        <p class="small">No Android, a app Bombado (APK) bloqueia mesmo o TikTok e os Reels até treinares.</p>
      </details>`}
      <button class="btn ghost" data-close>Fechar</button>`);
    m.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-spend]');
      if (!b) return;
      if (spendScreen(state, Number(b.dataset.spend))) {
        save();
        fx.go();
        toast(`📱 Bom scroll! Tens ${b.dataset.spend} min. Volta para treinar depois.`, 3500);
      }
      m.close();
      rerender();
    });
  },
});
