// Tarefas da app Android depois de cada gravação: widget, resumo do dia, e o "compromisso" do bloqueio.
import { EX } from '../data/exercises';
import { buildWorkout, dayKey, dayOf, isTrainingDay, nextKind, WORKOUTS } from '../data/plan';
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
  for (const h of s.history.filter((h) => dayOf(h.date) === k))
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
  return !s.history.some((h) => h.complete && dayOf(h.date) === k) && !s.checkins.includes(k) && !s.usedShields.includes(k);
}

/** Texto do widget: treino de hoje (ou feito) e minutos ganhos. */
export function widgetText(s: State, now = new Date()) {
  const k = dayKey(now);
  const done = s.history.some((h) => h.complete && dayOf(h.date) === k) || s.checkins.includes(k);
  const kind = s.profile ? nextKind(s.history, s.profile) : 'full';
  const items = s.profile ? buildWorkout(kind, s, now) : [];
  const st = streak(s, now);
  return {
    title: done ? 'Treino de hoje feito' : `Hoje: ${WORKOUTS[kind].short}`,
    line: `${done ? 'Descansa e come proteína' : items.length ? `${items.length} exercícios · toca para começar` : 'Toca para treinar'}${st ? ` · ${st} dia${st === 1 ? '' : 's'} seguidos` : ''}`,
    minutes: screenBalance(s),
  };
}

const AUTO_KEY = 'bombado.autobak';
/** Cópia automática semanal em Documentos/Bombado (fica no telemóvel mesmo que apagues a app). */
async function autoBackup() {
  const last = Number(localStorage.getItem(AUTO_KEY) ?? 0);
  if (Date.now() - last < 7 * 864e5) return;
  const [{ Filesystem, Directory, Encoding }, { exportData }] = await Promise.all([import('@capacitor/filesystem'), import('../store')]);
  try {
    await Filesystem.writeFile({ path: 'Bombado/bombado-copia.json', data: exportData(), directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    localStorage.setItem(AUTO_KEY, String(Date.now()));
  } catch {
    /* sem acesso à pasta: fica a cópia manual e a conta */
  }
}

let timer = 0;
/** Chamado em cada gravação (com atraso, para juntar várias seguidas). */
export function scheduleDaily(s: State) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void run(s).catch(() => {}), 1500);
}

async function run(s: State) {
  const [{ blocker }, { notifyAt, notifyDaily }] = await Promise.all([import('./blocker'), import('./device')]);
  const b = await blocker();
  await b.setWidget(widgetText(s));
  await b.configure({ strict: missedYesterday(s) });
  // Resumo às 21h com o que se fez hoje (só se houve treino).
  const m = musclesToday(s);
  const today = s.history.filter((h) => dayOf(h.date) === dayKey(new Date()));
  const min = today.reduce((a, h) => a + (h.minutes ?? 0), 0);
  const at = new Date();
  at.setHours(21, 0, 0, 0);
  await autoBackup();
  // Água às 11h, 15h e 18h (as horas em que é mais fácil esquecer).
  const water = !!s.settings.water;
  for (const [i, h] of [11, 15, 18].entries()) await notifyDaily(310 + i, 'Bebe um copo de água', 'Músculo é 75% água. Um copo agora.', water ? h * 60 : -1).catch(() => {});
  // Foto do mês: 4 semanas depois da última, no sábado seguinte às 11h.
  const lastPhoto = [...s.physique].reverse().find((l) => l.photoId);
  if (lastPhoto && Date.now() - Date.parse(lastPhoto.date) > 26 * 864e5) {
    const d = new Date();
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
    d.setHours(11, 0, 0, 0);
    await notifyAt(320, 'Foto do mês', 'Tira as fotos do físico (Perfil, Corpo) para veres o antes e depois.', d).catch(() => {});
  }
  if (today.length) await notifyAt(300, 'Resumo de hoje', `Hoje: ${min} min ganhos${m ? `, ${m}` : ''}. Descansa e come proteína.`, at);
}
