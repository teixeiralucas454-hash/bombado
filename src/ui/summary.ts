// Ecrã de fim de treino: XP a subir, baú para abrir, conquistas e subidas de nível.
import { EX } from '../data/exercises';
import { kgText, WORKOUTS } from '../data/plan';
import type { Summary } from '../game/finish';
import { confetti, fx } from '../game/fx';
import { questLabel, QUEST_XP } from '../game/quests';
import { levelInfo, rankFor } from '../game/rewards';
import { gradeOf } from '../pose/engine';
import { $, app, bind, countUp, esc, fmtTime } from './dom';
import { exFigure } from './figure';

const RARITY_CLS: Record<string, string> = { comum: 'common', raro: 'rare', 'épico': 'epic', 'lendário': 'legendary' };

const challengeTitle = (c: NonNullable<Summary['challenge']>) => (c.manual || c.done < c.before ? 'Desafio feito' : c.done === c.before ? 'Igual ao recorde' : 'Novo recorde!');

export function summaryScreen(s: Summary) {
  const before = levelInfo(s.xpBefore);
  const chestXp = s.chest?.xp ?? 0;
  const what = s.challenge ? `${EX[s.challenge.ex]!.name}, desafio de 1 minuto` : s.name ? esc(s.name) : WORKOUTS[s.kind].short;
  const achXp = s.achievements.reduce((a, b) => a + b.xp, 0);

  app.innerHTML = `
  <main class="screen summary k-${s.kind}">
    <h1>${s.challenge ? challengeTitle(s.challenge) : s.complete ? (s.perfect ? 'Treino perfeito!' : 'Treino completo!') : 'Treino guardado'}</h1>
    <p class="muted">${what} · ${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}${s.streak > 1 ? ` · ${s.streak} dias seguidos` : ''}</p>
    ${s.challenge ? `<section class="grade-card chal"><b>${s.challenge.done}</b><div><small>Num minuto</small><span>${s.challenge.manual ? 'Contado à mão, não entra nos recordes' : !s.challenge.before ? 'É o teu primeiro recorde' : s.challenge.done > s.challenge.before ? `O recorde era ${s.challenge.before}` : `O recorde é ${s.challenge.before}`}</span></div></section>` : ''}
    ${s.quality !== null ? `<section class="grade-card g${gradeOf(s.quality)}"><b>${gradeOf(s.quality)}</b><div><small>Nota de técnica</small><span>${Math.round(s.quality * 100)}% de qualidade média</span></div></section>` : ''}
    <section class="mins-card"><div><b>+${s.minutes - s.lost}</b><span>min de reels</span></div><small>Saldo: ${s.balance} min</small></section>
    ${s.lost ? `<p class="small muted bankfull">Ganhaste ${s.minutes} min, mas o saldo está cheio. O máximo muda-se em Reels, Quanto vale.</p>` : ''}
    ${s.month ? `<section class="card"><div class="row-between"><b>${s.month.name} em 30 dias</b><span class="muted">${s.month.done} de ${s.month.n}</span></div><div class="qbar"><i style="width:${Math.min(100, (s.month.done / s.month.n) * 100)}%"></i></div><small class="${s.month.won || !s.month.today ? 'ok' : 'muted'}">${s.month.won ? 'Desafio ganho!' : s.month.today ? `Hoje ainda faltam ${s.month.today}` : 'O de hoje está feito'}</small></section>` : ''}
    ${s.lines.length ? `<h3>Comparado com a última vez</h3><div class="list-card">${s.lines.map((l) => {
      const hold = EX[l.ex]!.detect.kind === 'hold', d = l.diff, g = s.goals[l.ex];
      return `<a class="li" href="#/train/ex/${l.ex}"><span>${EX[l.ex]!.name}</span><small>${l.sets.map((n) => (hold ? fmtTime(n) : n)).join(' · ')}${l.kg ? ` com ${kgText(l.kg)}` : ''}${g ? `. Próximo alvo: ${hold ? fmtTime(g.target) : g.target}${g.kg ? ` com ${kgText(g.kg)} na mochila` : ''}` : ''}</small><b class="${l.dkg > 0 || (!l.dkg && d && d > 0) ? 'up' : ''}">${d === null ? '1.ª vez' : l.dkg ? `${l.dkg > 0 ? '+' : '−'}${kgText(Math.abs(l.dkg))}` : d === 0 ? 'igual' : `${d > 0 ? '+' : '−'}${Math.abs(d)}${hold ? ' s' : ''}`}</b></a>`;
    }).join('')}</div>` : ''}
    <section class="card xpcard">
      <div class="big-xp">+<b id="xpGain">0</b> XP</div>
      <ul class="list">
        <li><span>Repetições e isometrias</span><b>+${s.repXp}</b></li>
        ${s.bonuses.map((b) => `<li><span>${b.label}</span><b>+${b.xp}</b></li>`).join('')}
        ${s.quests.length ? `<li><span>Missões (${s.quests.length})</span><b>+${s.quests.length * QUEST_XP}</b></li>` : ''}
        ${s.dailyChest ? `<li><span>Baú das missões (${s.dailyChest.rarity})</span><b>+${s.dailyChest.xp}</b></li>` : ''}
        ${achXp ? `<li><span>Conquistas</span><b>+${achXp}</b></li>` : ''}
        ${s.chest ? `<li class="chest-line" hidden><span>Baú ${s.chest.rarity}</span><b>+${chestXp}</b></li>` : ''}
      </ul>
      <div class="lvl"><span>Nível <b id="lvlNum">${before.level}</b></span><div class="xpbar"><i id="lvlBar" style="width:${before.pct * 100}%"></i></div></div>
    </section>
    ${s.chest ? `<section class="chest-wrap"><button class="chest ${RARITY_CLS[s.chest.rarity]}" data-action="open" aria-label="Abrir baú"><span class="lid"></span><span class="box"></span></button><p class="muted">Toca para abrir o baú</p></section>` : ''}
    ${s.quests.length ? `<h3>Missões cumpridas</h3><section class="card">${s.quests.map((q) => `<div class="quest done"><span>${questLabel(q)}</span><small>✓</small></div>`).join('')}${s.dailyChest ? `<p class="ok">As 3 missões de hoje completas! Baú ${s.dailyChest.rarity}: +${s.dailyChest.xp} XP${s.dailyChest.shield ? ' e um escudo' : ''}</p>` : ''}</section>` : ''}
    ${s.unlocks.map((u) => `<section class="card unlock">${exFigure(EX[u.to]!, 'tiny')}<div><small>Novo exercício desbloqueado</small><b>${EX[u.to]!.name}</b><small class="muted">Dominaste ${EX[u.from]!.name}</small></div></section>`).join('')}
    ${s.achievements.length ? `<h3>Conquistas desbloqueadas</h3><section class="badges">${s.achievements.map((a) => `<div class="badge new"><span>${a.icon}</span><small>${a.name}</small><em>+${a.xp} XP</em></div>`).join('')}</section>` : ''}
    ${s.reps ? '<button class="btn secondary" data-action="share">Partilhar treino</button>' : ''}
    <div class="sticky stack"><a class="btn big" href="#/">Continuar</a></div>
  </main>`;

  const gain = s.xpAfter - s.xpBefore - chestXp;
  countUp($('#xpGain'), 0, gain, 1200);
  fx.setDone();
  if (s.complete || (s.challenge && !s.challenge.manual && s.challenge.done > s.challenge.before)) confetti();
  animateLevel(s.xpBefore, s.xpAfter - chestXp);
  if (s.achievements.length || s.unlocks.length) setTimeout(() => fx.unlock(), 1300);

  bind(app, {
    share: () => {
      const lv = levelInfo(s.xpAfter);
      void import('./share').then(({ shareCard }) =>
        shareCard({
          title: s.challenge ? `${s.challenge.done} em 1 minuto` : s.perfect ? 'Treino perfeito' : s.complete ? 'Treino completo' : 'Treino feito',
          sub: `${s.name ?? (s.challenge ? `${EX[s.challenge.ex]!.name}${!s.challenge.manual && s.challenge.done > s.challenge.before ? ', recorde' : ''}` : WORKOUTS[s.kind].short)} · ${new Date().toLocaleDateString('pt-PT')}`,
          xp: s.xpAfter - s.xpBefore,
          reps: s.reps,
          color: getComputedStyle($('.summary')).getPropertyValue('--k').trim(),
          ink: getComputedStyle($('.summary')).getPropertyValue('--on').trim(),
          streak: s.streak,
          level: lv.level,
          rank: `nível · ${rankFor(lv.level)}`,
          grade: s.quality !== null ? gradeOf(s.quality) : null,
        }),
      );
    },
    open: (el) => {
      if (el.classList.contains('opened') || !s.chest) return;
      const c = s.chest;
      el.classList.add('shake');
      setTimeout(() => {
        el.classList.remove('shake');
        el.classList.add('opened');
        fx.chest(c.rarity);
        confetti(c.rarity === 'comum' ? 60 : 200);
        el.parentElement!.querySelector('p')!.innerHTML = `<b class="rarity ${RARITY_CLS[c.rarity]}">${c.rarity.toUpperCase()}</b><br>+${c.xp} XP${c.shield ? '<br>Escudo de streak (protege um dia falhado)' : ''}${c.title ? `<br>Novo título: <b>${esc(c.title)}</b>` : ''}`;
        const line = app.querySelector<HTMLElement>('.chest-line');
        if (line) line.hidden = false;
        countUp($('#xpGain'), gain, gain + c.xp, 800);
        animateLevel(s.xpAfter - c.xp, s.xpAfter);
      }, 900);
    },
  });

  // Sobe a barra de nível, com explosão a cada nível novo.
  function animateLevel(from: number, to: number) {
    const bar = $('#lvlBar'), num = $('#lvlNum');
    const t0 = performance.now(), ms = 1400;
    let shown = levelInfo(from).level;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const xp = from + (to - from) * (1 - Math.pow(1 - k, 3));
      const li = levelInfo(xp);
      bar.style.width = `${(li.pct * 100).toFixed(1)}%`;
      if (li.level > shown) {
        shown = li.level;
        num.textContent = String(li.level);
        levelUpBanner(li.level);
      }
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

function levelUpBanner(level: number) {
  fx.levelUp();
  confetti(220);
  const b = document.createElement('div');
  b.className = 'levelup';
  b.innerHTML = `<small>SUBISTE DE NÍVEL</small><b>${level}</b><span>${rankFor(level)}</span>`;
  document.body.append(b);
  setTimeout(() => b.remove(), 2600);
}
