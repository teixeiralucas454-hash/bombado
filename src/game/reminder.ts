// Lembretes de treino: avisos do Android, dia a dia, e evento no calendário para a versão web (puro, testável).
import { dayKey, dayOf, isTrainingDay, nextKind, WORKOUTS } from '../data/plan';
import type { State } from '../types';
import { awayNow } from './records';

/** Dias a avisar nas próximas três semanas: os de treino, sem os já feitos nem as férias e pausas. */
export function trainReminders(s: State, now = new Date()): { at: Date; body: string }[] {
  if (!s.profile || !s.settings.remind) return [];
  const out: { at: Date; body: string }[] = [], short = WORKOUTS[nextKind(s.history, s.profile)].short;
  for (let i = 0; i < 21; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, s.settings.remindHour), k = dayKey(at);
    if (at <= now || !isTrainingDay(s.profile, at) || awayNow(s, k)) continue;
    if (s.checkins.includes(k) || s.history.some((h) => h.complete && dayOf(h.date) === k)) continue;
    out.push({ at, body: `${short}: está pronto. Um toque e a câmara conta por ti.` });
  }
  return out;
}

/** A foto do mês: 4 semanas depois da última, ao sábado às 11h. Sem foto nenhuma, ou ainda cedo, não há. */
export function photoReminder(s: State, now = new Date()): Date | null {
  const last = s.physique.findLast((l) => l.photoId);
  if (!last || now.getTime() - Date.parse(last.date) <= 26 * 864e5) return null;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((6 - now.getDay() + 7) % 7), 11);
  if (d <= now) d.setDate(d.getDate() + 7);
  return d;
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Gera um .ics com um evento semanal recorrente nos dias de treino, com alarme na hora. */
export function reminderIcs(days: number[], hour: number, url: string, now = new Date()) {
  // Primeira ocorrência: o próximo dia de treino a partir de hoje.
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0);
  while (!days.includes(first.getDay()) || first < now) first.setDate(first.getDate() + 1);
  const f = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const end = new Date(first.getTime() + 40 * 60_000);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bombado//PT',
    'BEGIN:VEVENT',
    `UID:bombado-treino-${stamp}@bombado`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${f(first)}`,
    `DTEND:${f(end)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${[...days].sort().map((d) => BYDAY[d]).join(',')}`,
    'SUMMARY:💪 Treino Bombado',
    `DESCRIPTION:Hora de treinar! Abre a app: ${url}`,
    `URL:${url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Hora de treinar!',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
