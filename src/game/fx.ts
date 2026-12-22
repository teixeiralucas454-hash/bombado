// Feedback sensorial: sons sintetizados (sem ficheiros), vibração, voz e confetis.
import { state } from '../store';
import { isNative } from '../native/blocker';

let ctx: AudioContext | null = null;
const audio = () => (ctx ??= new AudioContext());

/** O som da app está ligado (o Android conta-o como música a tocar). */
export const audioOn = () => ctx?.state === 'running';

function tone(freq: number, dur: number, { type = 'sine' as OscillatorType, vol = 0.18, at = 0 } = {}) {
  if (!state.settings.sound) return;
  const ac = audio();
  const t = ac.currentTime + at;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

const arp = (notes: number[], step = 0.09, type: OscillatorType = 'triangle') =>
  notes.forEach((f, i) => tone(f, 0.22, { type, at: i * step }));

export const vibrate = (p: number | number[]) => state.settings.vibrate && navigator.vibrate?.(p);

let voice: SpeechSynthesisVoice | null | undefined;
export type VoiceInfo = { name: string; label: string };
type VoicePlugin = {
  speak(o: { text: string; queue?: boolean }): Promise<void>;
  voices(): Promise<{ voices: VoiceInfo[]; current: string | null }>;
  setVoice(o: { name: string }): Promise<void>;
};
let nativeVoice: Promise<VoicePlugin> | null = null;
/** Motor de voz do Android (a melhor voz portuguesa instalada; escolhe-se nas Definições). */
export const voicePlugin = () =>
  (nativeVoice ??= import('../native/plugin').then(({ plainPlugin }) => plainPlugin<VoicePlugin>('Voice', ['speak', 'voices', 'setVoice'])));
export function speak(text: string) {
  if (!state.settings.voice) return;
  // App Android: a WebView não fala, usa o motor de voz do sistema.
  if (isNative()) {
    void voicePlugin().then((v) => v.speak({ text })).catch(() => {});
    return;
  }
  if (!('speechSynthesis' in window)) return;
  const synth = speechSynthesis;
  if (voice === undefined) {
    const vs = synth.getVoices();
    voice = vs.find((v) => v.lang === 'pt-PT') ?? vs.find((v) => v.lang.startsWith('pt')) ?? null;
  }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'pt-PT';
  if (voice) u.voice = voice;
  u.rate = 1.05;
  synth.speak(u);
}

export const fx = {
  /** O tom sobe com o combo: cada rep soa melhor que a anterior. */
  rep(combo: number) {
    tone(520 * Math.pow(2, Math.min(combo, 24) / 24), 0.12, { type: 'triangle' });
    vibrate(35);
  },
  /** Rep contada mas com pouca forma: som mais grave e curto. */
  weak() {
    tone(300, 0.09, { type: 'sine' });
    vibrate(15);
  },
  reject() {
    tone(150, 0.25, { type: 'sawtooth', vol: 0.12 });
    vibrate([60, 40, 60]);
  },
  tick: () => tone(880, 0.08, { type: 'square', vol: 0.08 }),
  go: () => tone(1320, 0.25, { type: 'square', vol: 0.1 }),
  setDone() {
    arp([523, 659, 784, 1047]);
    vibrate([80, 50, 120]);
  },
  levelUp() {
    arp([523, 659, 784, 1047, 1319, 1568], 0.08);
    vibrate([100, 60, 100, 60, 250]);
  },
  chest(rarity: string) {
    const top = { comum: 784, raro: 1047, 'épico': 1319, 'lendário': 1568 }[rarity] ?? 784;
    arp([392, 523, 659, top], 0.11, 'sine');
    vibrate(rarity === 'comum' ? 80 : [80, 40, 80, 40, 200]);
  },
  unlock() {
    arp([659, 880, 1175], 0.1, 'sine');
  },
};

/** Desbloqueia o áudio num gesto do utilizador (obrigatório em iOS/Android). */
export function primeAudio() {
  if (state.settings.sound) void audio().resume();
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
}

const COLORS = ['#c6ff3d', '#3dffb5', '#ffd23d', '#ff6b3d', '#3db8ff', '#ff3dc8'];

export function confetti(n = 140) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  const dpr = Math.min(2, devicePixelRatio);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  document.body.append(c);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  const ps = Array.from({ length: n }, () => ({
    x: innerWidth / 2, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
    r: Math.random() * 6 + 3, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
    c: COLORS[(Math.random() * COLORS.length) | 0]!,
  }));
  const t0 = performance.now();
  const frame = (t: number) => {
    const life = (t - t0) / 2200;
    if (life > 1) return c.remove();
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.globalAlpha = 1 - life * life;
    for (const p of ps) {
      p.vy += 0.35;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.a += p.va;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.fillStyle = p.c;
      g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      g.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
