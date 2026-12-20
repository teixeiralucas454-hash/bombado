// Tarefas da app Android depois de cada gravação: widget, resumo do dia, e o "compromisso" do bloqueio.
import { EX } from '../data/exercises';
import { buildWorkout, dayKey, isTrainingDay, nextKind, WORKOUTS } from '../data/plan';
import { screenBalance } from '../game/extras';
import { streak } from '../game/rewards';
import type { State } from '../types';

const GROUPS: [RegExp, string][] = [
  [/peito/i, 'peito'],
  [/costas/i, 'costas'],
  [/tríceps|bíceps|antebraços/i, 'braços'],
  [/ombros/i, 'ombros'],
  [/quadríceps|glúteos|isquiotibiais/i, 'pernas'],
  [/abdominais|core/i, 'abdominais'],
];

/** "peito e braços": músculos trabalhados hoje. */
export function musclesToday(s: State, now = new Date()) {
  const k = dayKey(now);
  const hit = new Set<string>();
  for (const h of s.history.filter((h) => h.date.startsWith(k)))
    for (const set of h.sets) for (const [re, n] of GROUPS) if (re.test(EX[set.ex]?.muscles ?? '')) hit.add(n);
  const list = [...hit];
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}` : list[0] ?? '';
}

/** Ontem era dia de treino e não houve treino, ginásio nem escudo: hoje o bloqueio fica mais rígido. */
export function missedYesterday(s: State, now = new Date()) {
  if (!s.profile) return false;
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const k = dayKey(y);
  if (!isTrainingDay(s.profile, y)) return false;
  return !s.history.some((h) => h.complete && h.date.startsWith(k)) && !s.checkins.includes(k) && !s.usedShields.includes(k);
}

/** Texto do widget: treino de hoje (ou feito) e minutos ganhos. */
export function widgetText(s: State, now = new Date()) {
  const k = dayKey(now);
  const done = s.history.some((h) => h.complete && h.date.startsWith(k)) || s.checkins.includes(k);
  const kind = s.profile ? nextKind(s.history, s.profile) : 'full';
  const items = s.profile ? buildWorkout(kind, s, now) : [];
  const st = streak(s, now);
  return {
    title: done ? 'Treino de hoje feito ✓' : `Hoje: ${WORKOUTS[kind].short}`,
    line: `${screenBalance(s)} min de reels ganhos${st ? ` · 🔥 ${st}` : ''}${done || !items.length ? '' : ` · ${items.length} exercícios`}`,
  };
}

let timer = 0;
/** Chamado em cada gravação (com atraso, para juntar várias seguidas). */
export function scheduleDaily(s: State) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void run(s).catch(() => {}), 1500);
}

async function run(s: State) {
  const [{ blocker }, { notifyAt }] = await Promise.all([import('./blocker'), import('./device')]);
  const b = await blocker();
  await b.setWidget(widgetText(s));
  await b.configure({ strict: missedYesterday(s) });
  // Resumo às 21h com o que se fez hoje (só se houve treino).
  const m = musclesToday(s);
  const today = s.history.filter((h) => h.date.startsWith(dayKey(new Date())));
  const min = today.reduce((a, h) => a + (h.minutes ?? 0), 0);
  const at = new Date();
  at.setHours(21, 0, 0, 0);
  if (today.length) await notifyAt(300, 'Resumo de hoje 💪', `Hoje: ${min} min ganhos${m ? `, ${m}` : ''}. Descansa e come proteína.`, at);
}
