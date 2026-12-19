// Lembretes: evento semanal no calendário do telemóvel (puro, testável).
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
