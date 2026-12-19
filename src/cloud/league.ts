// Liga semanal entre amigos: ranking por XP ganho desde segunda-feira.
import { mondayKey } from '../game/extras';
import { BONUS } from '../game/rewards';
import type { State } from '../types';

/** XP desta semana: treinos + ginásio (o resto do XP, como baús e conquistas, não entra para ser justo). */
export function weekXp(s: State, now = new Date()) {
  const mon = mondayKey(now);
  const end = new Date(Date.parse(mon + 'T00:00:00') + 7 * 86_400_000).toISOString().slice(0, 10);
  const inWeek = (d: string) => d.slice(0, 10) >= mon && d.slice(0, 10) < end;
  return (
    s.history.filter((h) => inWeek(h.date)).reduce((a, h) => a + h.xp, 0) + s.checkins.filter(inWeek).length * BONUS.gym
  );
}

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newLeagueCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b % ALPHA.length]).join('');
export const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
