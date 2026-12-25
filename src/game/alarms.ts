// Lista de despertadores. O Android guarda-a em JSON e toca mesmo com a app fechada.
export interface Alarm {
  id: number;
  on: boolean;
  /** Desde a meia-noite. */
  minutes: number;
  /** "1,2,3" (0 = domingo); vazio = toca só uma vez. */
  days: string;
  reps: number;
}
export const MAX_ALARMS = 8;
export const newAlarm = (l: Alarm[]): Alarm => ({ id: Math.max(0, ...l.map((a) => a.id)) + 1, on: true, minutes: 450, days: '1,2,3,4,5', reps: 3 });

export function parseAlarms(json: string | undefined): Alarm[] {
  try {
    const l = JSON.parse(json || '[]') as Alarm[];
    return Array.isArray(l) ? l.filter((a) => a && Number.isFinite(a.id) && Number.isFinite(a.minutes)).sort((a, b) => a.minutes - b.minutes) : [];
  } catch {
    return [];
  }
}

const NAMES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export function daysText(days: string) {
  const d = days.split(',').filter(Boolean).map(Number);
  if (!d.length) return 'Só uma vez';
  if (d.length === 7) return 'Todos os dias';
  const key = [...d].sort().join();
  if (key === '1,2,3,4,5') return 'Dias úteis';
  if (key === '0,6') return 'Fim de semana';
  return d.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((x) => NAMES[x]).join(', ');
}
export const hourText = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
