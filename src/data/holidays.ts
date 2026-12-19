// Feriados nacionais de Portugal (fixos e móveis, a partir da Páscoa).
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

const cache = new Map<number, Set<string>>();
export function ptHolidays(y: number): Set<string> {
  let s = cache.get(y);
  if (s) return s;
  const fixed = ['01-01', '04-25', '05-01', '06-10', '08-15', '10-05', '11-01', '12-01', '12-08', '12-25'].map((md) => `${y}-${md}`);
  const e = easter(y);
  const shift = (n: number) => key(new Date(e.getFullYear(), e.getMonth(), e.getDate() + n));
  s = new Set([...fixed, shift(-2), key(e), shift(60)]); // Sexta-feira Santa, Páscoa, Corpo de Deus
  cache.set(y, s);
  return s;
}

export const isHoliday = (d: Date) => ptHolidays(d.getFullYear()).has(key(d));

/** Lista para o Android (este ano e o próximo). */
export const holidayList = (now = new Date()) =>
  [...ptHolidays(now.getFullYear()), ...ptHolidays(now.getFullYear() + 1)].join(',');
