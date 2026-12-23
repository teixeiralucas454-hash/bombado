// Redes Wi-Fi de casa: até 3. O Android guarda-as num só texto, uma por linha ("*" = qualquer Wi-Fi).
export const MAX_HOMES = 3;
export const homeList = (raw: string | null | undefined) => (raw && raw !== '*' ? raw.split('\n').filter(Boolean) : []);

/** Junta uma rede. null = já lá está ou já são 3. */
export function addHome(raw: string | null | undefined, ssid: string): string | null {
  const l = homeList(raw);
  return l.includes(ssid) || l.length >= MAX_HOMES ? null : [...l, ssid].join('\n');
}
export const removeHome = (raw: string | null | undefined, i: number) => homeList(raw).filter((_, k) => k !== i).join('\n');
