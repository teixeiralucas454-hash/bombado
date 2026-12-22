// Spotify durante o treino (só na app Android): teclas de multimédia, sem conta nem login.
import { audioOn, primeAudio } from '../game/fx';
import { state } from '../store';
import { within } from '../ui/within';
import { isAndroidApp } from './blocker';
import { plainPlugin } from './plugin';

interface MusicPlugin {
  status(): Promise<{ installed: boolean }>;
  /** Põe a tocar; se o Spotify estiver fechado, abre-o e volta à Bombado. */
  start(o: { own: boolean }): Promise<void>;
  key(o: { key: 'toggle' | 'next' }): Promise<void>;
}

const mock = (globalThis as unknown as { __bombadoMusicMock?: MusicPlugin }).__bombadoMusicMock; // só nos testes do browser
let plugin: Promise<MusicPlugin> | null = null;
const music = () => (plugin ??= mock ? Promise.resolve(mock) : plainPlugin<MusicPlugin>('Music', ['status', 'start', 'key']));

let has = false;
export const musicOn = () => has && isAndroidApp() && state.settings.spotify !== false;
export async function initMusic() {
  if (isAndroidApp()) has = !!(await within(music().then((m) => m.status()), 3000).catch(() => undefined))?.installed;
}

let startedAt = 0;
/** Uma vez por treino: o aquecimento e a primeira série não o pedem os dois. */
export function startMusic() {
  if (!musicOn() || Date.now() - startedAt < 30 * 60_000) return;
  startedAt = Date.now();
  // Liga primeiro o som da app, para o Android não o confundir com o Spotify a começar.
  primeAudio();
  setTimeout(() => void music().then((m) => m.start({ own: audioOn() })).catch(() => {}), 400);
}
export const musicEnded = () => void (startedAt = 0);
const key = (k: 'toggle' | 'next') => void music().then((m) => m.key({ key: k })).catch(() => {});
export const musicActions = { musicToggle: () => key('toggle'), musicNext: () => key('next') };

export const musicBar = () =>
  musicOn()
    ? `<div class="musicbar"><span>Spotify</span><button class="btn secondary" data-action="musicToggle" aria-label="Tocar ou pausar o Spotify">Tocar / pausa</button><button class="btn secondary" data-action="musicNext" aria-label="Música seguinte">Seguinte</button></div>`
    : '';
