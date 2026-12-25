// Catálogo de exercícios: instruções, deteção pela câmara e boneco de demonstração.
// Coordenadas dos bonecos em 0..120 x 0..100 (chão em y = 92).
import type { Exercise, Figure, GapSpec, Guard, Joint, Pose } from '../types';

// ---------- adereços ----------
const FLOOR = '<line class="floor" x1="4" y1="92" x2="116" y2="92"/>';
const chair = (x: number, y: number) =>
  `<g class="prop"><rect x="${x}" y="${y}" width="22" height="3" rx="1"/><line x1="${x + 2}" y1="${y + 3}" x2="${x + 2}" y2="92"/><line x1="${x + 20}" y1="${y + 3}" x2="${x + 20}" y2="92"/></g>`;
const DOOR_BAR =
  '<g class="prop"><line x1="24" y1="2" x2="24" y2="92" class="frame"/><line x1="96" y1="2" x2="96" y2="92" class="frame"/><rect x="22" y="12.5" width="76" height="3" rx="1.5"/></g>';
const WALL = '<line class="prop-line" x1="38" y1="6" x2="38" y2="92"/>';

// ---------- esqueletos ----------
const SIDE = ['~S-E2-W2', '~Hp-K2-A2', 'S-Hp', 'Hp-K-A', 'S-E-W'];
const FRONT = ['Wl-El-Sl-Sr-Er-Wr', 'N-Hp', 'Hl-Hr', 'Hl-Kl-Al', 'Hr-Kr-Ar'];

const side = (a: Pose, b: Pose, props = '', extra: Partial<Figure> = {}): Figure => ({
  view: 'side', segs: SIDE, head: 'H', poses: [a, b], props: FLOOR + props, ...extra,
});
const front = (a: Pose, b: Pose, props = '', extra: Partial<Figure> = {}): Figure => ({
  view: 'front', segs: FRONT, head: 'H', poses: [a, b], props, ...extra,
});

// Corpo de frente, em pé (base para press de ombros).
const standFront = (o: Pose): Pose => ({
  Sl: [51, 34], Sr: [69, 34], N: [60, 34], H: [60, 26], Hp: [60, 60], Hl: [55, 61], Hr: [65, 61],
  Kl: [55, 76], Kr: [65, 76], Al: [55, 91], Ar: [65, 91], ...o,
});
// Pendurado na barra (base para elevações).
const HANG: Pose = {
  Wl: [44, 14], Wr: [76, 14], El: [46, 27], Er: [74, 27], Sl: [51, 39], Sr: [69, 39], N: [60, 39],
  H: [60, 32], Hp: [60, 64], Hl: [55, 65], Hr: [65, 65], Kl: [55, 79], Kr: [65, 79], Al: [56, 91], Ar: [64, 91],
};
const CHIN_UP: Pose = {
  Wl: [44, 14], Wr: [76, 14], El: [36, 19], Er: [84, 19], Sl: [50, 20], Sr: [70, 20], N: [60, 20],
  H: [60, 10], Hp: [60, 46], Hl: [55, 47], Hr: [65, 47], Kl: [55, 61], Kr: [65, 61], Al: [56, 73], Ar: [64, 73],
};

const PUSH_TOP: Pose = { A: [18, 90], K: [36, 84], Hp: [54, 78], S: [84, 70], E: [85, 80], W: [86, 90], H: [93, 66] };
const PUSH_BOT: Pose = { A: [18, 90], K: [36, 87], Hp: [54, 84], S: [84, 83], E: [75, 80], W: [86, 90], H: [94, 80] };
const SQUAT_TOP: Pose = { A: [60, 90], K: [62, 72], Hp: [58, 54], S: [60, 30], H: [61, 22], E: [70, 36], W: [82, 36] };
const SQUAT_BOT: Pose = { A: [60, 90], K: [72, 73], Hp: [52, 74], S: [64, 50], H: [68, 42], E: [76, 50], W: [88, 50] };

// Aquecimento (não são exercícios do plano).
export const ARM_CIRCLES: Figure = front(
  standFront({ El: [37, 34], Er: [83, 34], Wl: [23, 34], Wr: [97, 34] }),
  standFront({ El: [45, 21], Er: [75, 21], Wl: [40, 8], Wr: [80, 8] }), FLOOR, { dur: 2 });
export const JACKS: Figure = front(
  standFront({ El: [47, 47], Er: [73, 47], Wl: [45, 60], Wr: [75, 60] }),
  standFront({ El: [42, 22], Er: [78, 22], Wl: [50, 10], Wr: [70, 10], Kl: [49, 75], Kr: [71, 75], Al: [42, 90], Ar: [78, 90] }), FLOOR, { dur: 1.4 });

// ---------- condições reutilizáveis ----------
const STANDING: Guard = { kind: 'torso', orient: 'vertical', msg: 'Mantém o tronco direito' };
const ON_BAR: Guard = { kind: 'handsUp', msg: 'Agarra a barra' };
const CHIN: Guard = { kind: 'chinOverHands', msg: 'Queixo acima da barra!' };

const pullSpec = {
  kind: 'reps' as const, joints: ['shoulder', 'elbow', 'wrist'] as const, side: 'best' as const,
  rest: { gt: 140 }, peak: { lt: 100 }, peakGuards: [CHIN], formGuards: [ON_BAR],
};

// De frente, telemóvel na vertical: cabe num quarto pequeno.
const CAM_FRONT_FLOOR = 'Telemóvel na vertical, no chão a ~1,5 m à tua frente, encostado a algo e apontado para ti. Cabeça, ombros e mãos no ecrã.';
const CAM_FRONT_STAND = 'Telemóvel na vertical, encostado à parede a ~2 m, de frente para ti. Corpo todo no ecrã.';
const frontPush = (setup = 'Põe-te em prancha, de frente para o telemóvel') => ({
  kind: 'gap' as const, mover: 'shoulder' as const, anchor: 'wrist' as const, scale: 'shoulder' as const,
  rest: 0.82, peak: 0.5, minTop: 0.45, setup,
});
const frontSquat = (peak = 0.62, rest = 0.88) => ({
  kind: 'gap' as const, mover: 'hip' as const, anchor: 'ankle' as const, scale: 'shoulder' as const,
  rest, peak, minTop: 1.3, setup: 'Fica de pé, de frente para o telemóvel, pés à largura dos ombros',
});
const CAM_FRONT_LYING = 'Telemóvel na vertical, encostado à parede a ~1,5 m dos teus pés. Pés, ancas e ombros no ecrã.';
/** Deslocamento de um ponto, visto de frente. up = sobe. w = quanto tem de se mexer, em larguras de ombros (ou de ancas). */
const frontTravel = (mover: Joint, anchor: Joint, w: number, setup: string, extra: Partial<GapSpec> = {}): GapSpec => ({
  kind: 'gap', mover, anchor, scale: 'shoulder', rest: 0.8, peak: 0.5, minTop: -Infinity, travel: w, setup, guide: 'none', ...extra,
});
const CAM_FRONT_WEIGHTS = 'Telemóvel na vertical, encostado à parede a ~2 m, de frente para ti. Da cabeça aos joelhos no ecrã.';
const CAM_BAR = 'Telemóvel na vertical, no chão a 2 m da porta, de frente para ti e inclinado para cima. Mãos, cabeça e anca no ecrã.';

export const EXERCISES: Exercise[] = [
  // ===== EMPURRAR =====
  {
    id: 'incline-pushup', name: 'Flexões inclinadas', muscles: 'Peito, tríceps, ombros', equipment: 'chair',
    difficulty: 1, range: [8, 20],
    cues: ['Mãos numa cadeira encostada de lado à parede', 'Corpo em linha reta', 'Peito até à cadeira'],
    camera: 'Telemóvel na vertical, do outro lado da cadeira, a ~1,5 m e um pouco acima do assento, de frente para ti. Cabeça, ombros e mãos no ecrã.',
    detect: frontPush(),
    figure: side(
      { A: [14, 90], K: [30, 82], Hp: [45, 73], S: [76, 56], E: [79, 61], W: [82, 66], H: [84, 52] },
      { A: [14, 90], K: [30, 84], Hp: [45, 77], S: [77, 63], E: [70, 62], W: [82, 66], H: [85, 59] },
      chair(78, 66),
    ),
  },
  {
    id: 'knee-pushup', name: 'Flexões de joelhos', muscles: 'Peito, tríceps, ombros', equipment: 'none',
    difficulty: 1, range: [8, 20],
    cues: ['Joelhos no chão, anca alinhada', 'Mãos à largura dos ombros', 'Peito quase a tocar no chão'],
    camera: CAM_FRONT_FLOOR,
    detect: frontPush('Prancha de joelhos, de frente para o telemóvel'),
    figure: side(
      { K: [42, 90], A: [26, 84], Hp: [58, 80], S: [84, 70], E: [85, 80], W: [86, 90], H: [93, 66] },
      { K: [42, 90], A: [26, 84], Hp: [58, 86], S: [84, 83], E: [75, 80], W: [86, 90], H: [94, 80] },
    ),
  },
  {
    id: 'pushup', name: 'Flexões', muscles: 'Peito, tríceps, ombros', equipment: 'none',
    difficulty: 2, range: [8, 20],
    cues: ['Mãos à largura dos ombros', 'Abdominal contraído, corpo em prancha', 'Desce até o cotovelo passar os 90°'],
    camera: CAM_FRONT_FLOOR,
    detect: frontPush(),
    figure: side(PUSH_TOP, PUSH_BOT),
  },
  {
    id: 'diamond-pushup', name: 'Flexões diamante', muscles: 'Tríceps, peito', equipment: 'none',
    difficulty: 3, range: [6, 18],
    cues: ['Mãos juntas debaixo do peito (polegares e indicadores em diamante)', 'Cotovelos junto ao corpo'],
    camera: CAM_FRONT_FLOOR,
    detect: frontPush(),
    figure: side(
      { ...PUSH_TOP, S: [82, 70], E: [81, 80], W: [80, 90], H: [91, 66] },
      { ...PUSH_BOT, S: [82, 83], E: [72, 82], W: [80, 90], H: [92, 80] },
    ),
  },
  {
    id: 'archer-pushup', name: 'Flexões de arqueiro', muscles: 'Peito, tríceps, ombros', equipment: 'none',
    difficulty: 4, range: [6, 16],
    cues: ['Mãos bem afastadas, quase o dobro dos ombros', 'Desce para um lado, com o outro braço esticado', 'Alterna os lados (conta o total)'],
    camera: 'Telemóvel na vertical, no chão a ~2 m à tua frente, encostado a algo e apontado para ti. Cabeça e ombros sempre no ecrã.',
    detect: frontPush('Prancha de mãos bem afastadas, de frente para o telemóvel'),
    figure: front(
      { Wl: [28, 88], Wr: [92, 88], El: [39, 74], Er: [81, 74], Sl: [49, 60], Sr: [71, 60], N: [60, 60], H: [60, 50], Hp: [60, 72], Hl: [54, 73], Hr: [66, 73], Kl: [55, 81], Kr: [65, 81], Al: [56, 88], Ar: [64, 88] },
      { Wl: [28, 88], Wr: [92, 88], El: [23, 77], Er: [74, 85], Sl: [35, 79], Sr: [57, 82], N: [46, 80], H: [45, 70], Hp: [54, 82], Hl: [49, 83], Hr: [60, 83], Kl: [53, 86], Kr: [63, 86], Al: [56, 89], Ar: [64, 89] },
      FLOOR,
    ),
  },
  {
    id: 'decline-pushup', name: 'Flexões declinadas', muscles: 'Peito superior, ombros, tríceps', equipment: 'chair',
    difficulty: 4, range: [6, 18],
    cues: ['Pés em cima de uma cadeira', 'Corpo em linha reta', 'Desce controlado'],
    camera: CAM_FRONT_FLOOR,
    detect: frontPush(),
    figure: side(
      { A: [16, 68], K: [32, 70], Hp: [50, 73], S: [82, 74], E: [84, 82], W: [86, 90], H: [91, 72] },
      { A: [16, 68], K: [32, 72], Hp: [50, 77], S: [82, 84], E: [74, 82], W: [86, 90], H: [92, 84] },
      chair(6, 70),
    ),
  },
  {
    id: 'pike-pushup', name: 'Flexões pike', muscles: 'Ombros, tríceps', equipment: 'none',
    difficulty: 3, range: [5, 15],
    cues: ['Anca bem alta, corpo em V invertido', 'Cabeça desce entre as mãos', 'Empurra de volta para cima'],
    camera: CAM_FRONT_FLOOR,
    detect: frontPush('Pés e mãos no chão, anca bem alta, de frente para o telemóvel'),
    figure: side(
      { A: [34, 90], K: [44, 72], Hp: [54, 54], S: [74, 72], E: [78, 81], W: [82, 90], H: [80, 78] },
      { A: [34, 90], K: [44, 74], Hp: [54, 58], S: [72, 78], E: [68, 84], W: [82, 90], H: [79, 86] },
    ),
  },
  {
    id: 'bench-dip', name: 'Dips na cadeira', muscles: 'Tríceps, peito', equipment: 'chair',
    difficulty: 2, range: [8, 20],
    cues: ['Mãos na borda da cadeira, dedos para a frente', 'Desce até os cotovelos a 90°', 'Costas perto da cadeira'],
    camera: CAM_FRONT_STAND,
    // As mãos ficam escondidas atrás do corpo: conta só quanto os ombros descem. Rabo no chão passa bem do mínimo.
    detect: frontTravel('shoulder', 'ankle', 0.42, 'Mãos na cadeira atrás de ti, braços esticados, de frente para o telemóvel'),
    figure: side(
      { W: [40, 66], E: [40, 57], S: [41, 48], H: [42, 40], Hp: [48, 68], K: [72, 72], A: [94, 90] },
      { W: [40, 66], E: [30, 64], S: [42, 62], H: [44, 54], Hp: [48, 82], K: [72, 80], A: [94, 90] },
      chair(30, 66),
    ),
  },
  {
    id: 'plank', name: 'Prancha', muscles: 'Abdominais, core', equipment: 'none',
    difficulty: 2, range: [20, 90],
    cues: ['Antebraços no chão, cotovelos debaixo dos ombros', 'Corpo em linha reta, não deixes a anca cair'],
    camera: 'Telemóvel na vertical, no chão a ~1,5 m à tua frente, encostado a algo e apontado para ti. Basta ver a cabeça, os ombros e os cotovelos.',
    detect: { kind: 'hold', side: 'best', guards: [{ kind: 'plank', msg: 'Põe-te em prancha, ou toca em "Estou em posição"' }] },
    figure: side(
      { A: [18, 90], K: [36, 85], Hp: [54, 80], S: [84, 74], E: [84, 90], W: [98, 90], H: [92, 70] },
      { A: [18, 90], K: [36, 85], Hp: [54, 79], S: [84, 73.5], E: [84, 90], W: [98, 90], H: [92, 69.5] },
      '', { dur: 3 },
    ),
  },

  // ===== PUXAR (barra de porta) =====
  {
    id: 'pullup-negative', name: 'Elevações negativas', muscles: 'Costas, bíceps', equipment: 'bar',
    difficulty: 2, range: [3, 8],
    cues: ['Salta ou usa uma cadeira para ficar com o queixo acima da barra', 'Desce o mais devagar possível (3 a 5 s)'],
    camera: CAM_BAR,
    detect: { ...pullSpec, fromPeak: true },
    figure: front(HANG, CHIN_UP, DOOR_BAR, { dur: 4 }),
  },
  {
    id: 'chinup', name: 'Elevações supinadas', muscles: 'Bíceps, costas', equipment: 'bar',
    difficulty: 3, range: [3, 12],
    cues: ['Palmas viradas para ti', 'Parte de braços esticados', 'Queixo acima da barra'],
    camera: CAM_BAR,
    detect: pullSpec,
    figure: front(HANG, CHIN_UP, DOOR_BAR),
  },
  {
    id: 'pullup', name: 'Elevações', muscles: 'Costas, bíceps', equipment: 'bar',
    difficulty: 4, range: [3, 15],
    cues: ['Palmas viradas para a frente, mãos mais abertas que os ombros', 'Braços esticados em baixo', 'Queixo acima da barra'],
    camera: CAM_BAR,
    detect: pullSpec,
    figure: front(
      { ...HANG, Wl: [40, 14], Wr: [80, 14], El: [43, 27], Er: [77, 27] },
      { ...CHIN_UP, Wl: [40, 14], Wr: [80, 14], El: [33, 20], Er: [87, 20] },
      DOOR_BAR,
    ),
  },
  {
    id: 'dead-hang', name: 'Suspensão na barra', muscles: 'Antebraços, costas, ombros', equipment: 'bar',
    difficulty: 1, range: [20, 60],
    cues: ['Pendura-te de braços esticados', 'Ombros ativos, sem balançar'],
    camera: CAM_BAR,
    detect: { kind: 'hold', side: 'best', guards: [ON_BAR, { kind: 'angle', joints: ['shoulder', 'elbow', 'wrist'], range: { gt: 140 }, msg: 'Estica os braços' }] },
    figure: front(HANG, { ...HANG, Hp: [61, 64], Hl: [56, 65], Hr: [66, 65], Kl: [56.5, 79], Kr: [66.5, 79], Al: [58, 91], Ar: [66, 91] }, DOOR_BAR, { dur: 3 }),
  },
  {
    id: 'hanging-knee-raise', name: 'Elevação de joelhos na barra', muscles: 'Abdominais, flexores da anca', equipment: 'bar',
    difficulty: 3, range: [6, 15],
    cues: ['Pendurado, sobe os joelhos até à altura da anca', 'Desce controlado, sem balançar'],
    camera: 'Telemóvel na vertical, no chão a 2 m da porta, de frente para ti. Dos ombros aos pés no ecrã.',
    detect: frontTravel('knee', 'hip', -0.75, 'Pendura-te de pernas esticadas, de frente para o telemóvel', { short: 'Sobe mais os joelhos' }),
    figure: front(HANG, { ...HANG, Kl: [54, 52], Kr: [66, 52], Al: [55, 66], Ar: [65, 66] }, DOOR_BAR),
  },
  {
    id: 'leg-raise', name: 'Elevação de pernas', muscles: 'Abdominais', equipment: 'none',
    difficulty: 2, range: [8, 20],
    cues: ['Deitado de costas, pernas esticadas', 'Sobe as pernas até 90°', 'Desce sem tocar no chão'],
    camera: CAM_FRONT_LYING,
    detect: frontTravel('ankle', 'hip', -2, 'Deita-te com os pés virados para o telemóvel, pernas esticadas', { scale: 'hip', short: 'Sobe mais as pernas' }),
    figure: side(
      { H: [16, 86], S: [26, 88], Hp: [58, 88], K: [76, 88], A: [96, 88], E: [36, 90], W: [48, 90] },
      { H: [16, 86], S: [26, 88], Hp: [58, 88], K: [68, 72], A: [76, 54], E: [36, 90], W: [48, 90] },
    ),
  },

  // ===== PERNAS =====
  {
    id: 'squat', name: 'Agachamentos', muscles: 'Quadríceps, glúteos', equipment: 'none',
    difficulty: 1, range: [12, 30],
    cues: ['Pés à largura dos ombros', 'Anca para trás e para baixo', 'Desce até as coxas ficarem paralelas ao chão'],
    camera: CAM_FRONT_STAND,
    detect: frontSquat(),
    figure: side(SQUAT_TOP, SQUAT_BOT),
  },
  {
    id: 'bulgarian-squat', name: 'Agachamento búlgaro', muscles: 'Quadríceps, glúteos', equipment: 'chair',
    difficulty: 3, range: [8, 20],
    cues: ['Pé de trás em cima de uma cadeira', 'Desce na vertical até o joelho de trás quase tocar no chão', 'Faz metade das reps com cada perna'],
    camera: CAM_FRONT_STAND,
    detect: frontSquat(0.68),
    figure: side(
      { A: [72, 90], K: [70, 72], Hp: [60, 54], K2: [46, 70], A2: [28, 64], S: [60, 30], H: [60, 22], E: [61, 42], W: [62, 54] },
      { A: [74, 90], K: [76, 72], Hp: [58, 72], K2: [44, 86], A2: [28, 64], S: [60, 48], H: [60, 40], E: [60, 60], W: [61, 72] },
      chair(14, 64),
    ),
  },
  {
    id: 'lunge', name: 'Lunges alternados', muscles: 'Quadríceps, glúteos', equipment: 'none',
    difficulty: 2, range: [10, 24],
    cues: ['Passo largo atrás, para não sair do ecrã', 'Os dois joelhos a 90°', 'Alterna as pernas (conta o total)'],
    camera: CAM_FRONT_STAND,
    detect: frontSquat(0.76, 0.9),
    figure: side(
      { A: [76, 90], K: [74, 72], Hp: [62, 54], A2: [46, 90], K2: [52, 72], S: [62, 30], H: [62, 22], E: [63, 42], W: [64, 54] },
      { A: [78, 90], K: [80, 70], Hp: [60, 70], A2: [38, 90], K2: [52, 88], S: [60, 46], H: [60, 38], E: [60, 58], W: [61, 70] },
    ),
  },
  {
    id: 'glute-bridge', name: 'Ponte de glúteos', muscles: 'Glúteos, isquiotibiais', equipment: 'none',
    difficulty: 1, range: [12, 25],
    cues: ['Deitado, joelhos dobrados', 'Sobe a anca até ombros, anca e joelhos ficarem alinhados', 'Aperta os glúteos em cima'],
    camera: CAM_FRONT_LYING,
    detect: frontTravel('hip', 'ankle', -0.6, 'Deitado de joelhos dobrados, pés virados para o telemóvel', { scale: 'hip', short: 'Sobe mais a anca' }),
    figure: side(
      { H: [16, 86], S: [26, 88], Hp: [54, 88], K: [70, 72], A: [80, 90], E: [38, 90], W: [48, 90] },
      { H: [16, 86], S: [26, 88], Hp: [52, 74], K: [72, 70], A: [80, 90], E: [38, 90], W: [48, 90] },
    ),
  },
  {
    id: 'wall-sit', name: 'Cadeira na parede', muscles: 'Quadríceps', equipment: 'none',
    difficulty: 2, range: [30, 90],
    cues: ['Costas na parede', 'Joelhos a 90°, coxas paralelas ao chão'],
    camera: CAM_FRONT_STAND,
    detect: { kind: 'hold', side: 'best', guards: [STANDING, { kind: 'seat', msg: 'Desce até os joelhos ficarem a 90°' }] },
    figure: side(
      { S: [44, 38], H: [44, 30], Hp: [44, 62], K: [66, 62], A: [66, 90], E: [52, 50], W: [60, 60] },
      { S: [44, 38.5], H: [44, 30.5], Hp: [44, 62], K: [66, 62], A: [66, 90], E: [52, 50.5], W: [60, 60] },
      WALL, { dur: 3 },
    ),
  },

  // ===== MOBILIDADE (sem contagem de forma: só tempo com o corpo à vista) =====
  {
    id: 'deep-squat', name: 'Agachamento profundo parado', muscles: 'Ancas, tornozelos, lombar', equipment: 'none',
    difficulty: 1, range: [30, 60],
    cues: ['Desce o mais fundo que conseguires, calcanhares no chão', 'Cotovelos empurram os joelhos para fora', 'Respira devagar'],
    camera: CAM_FRONT_STAND,
    detect: { kind: 'hold', side: 'best', guards: [] },
    figure: side(
      { H: [50, 42], S: [50, 50], Hp: [44, 74], K: [64, 70], A: [56, 90], E: [60, 60], W: [64, 66] },
      { H: [50, 43], S: [50, 51], Hp: [44, 75], K: [64, 70], A: [56, 90], E: [60, 61], W: [64, 67] },
      '', { dur: 4 },
    ),
  },
  {
    id: 'hip-flexor', name: 'Alongamento da anca (joelho no chão)', muscles: 'Flexores da anca, quadríceps', equipment: 'none',
    difficulty: 1, range: [30, 45],
    cues: ['Um joelho no chão, o outro pé à frente', 'Aperta o glúteo de trás e leva a anca à frente', 'Troca de perna a meio'],
    camera: CAM_FRONT_STAND,
    detect: { kind: 'hold', side: 'best', guards: [] },
    figure: side(
      { H: [44, 26], S: [44, 34], Hp: [44, 62], K: [66, 62], A: [66, 90], K2: [40, 87], A2: [20, 89], E: [46, 48], W: [50, 60] },
      { H: [47, 26], S: [47, 34], Hp: [48, 64], K: [68, 62], A: [66, 90], K2: [40, 87], A2: [20, 89], E: [49, 48], W: [53, 60] },
      '', { dur: 4 },
    ),
  },
  {
    id: 'doorway-stretch', name: 'Alongamento de peito na porta', muscles: 'Peito, ombros', equipment: 'none',
    difficulty: 1, range: [30, 45],
    cues: ['Antebraço no batente da porta, cotovelo à altura do ombro', 'Dá um passo à frente até sentires o peito', 'Ombros em baixo, longe das orelhas'],
    camera: CAM_FRONT_STAND,
    detect: { kind: 'hold', side: 'best', guards: [] },
    figure: side(
      { H: [50, 22], S: [50, 30], Hp: [50, 58], K: [50, 74], A: [50, 90], E: [38, 30], W: [38, 18] },
      { H: [53, 22], S: [53, 30], Hp: [52, 58], K: [51, 74], A: [50, 90], E: [38, 30], W: [38, 18] },
      '', { dur: 4 },
    ),
  },

  // ===== HALTERES (desbloqueia nas definições) =====
  {
    id: 'goblet-squat', name: 'Agachamento goblet', muscles: 'Quadríceps, glúteos', equipment: 'dumbbells',
    difficulty: 2, range: [8, 15],
    cues: ['Halter junto ao peito', 'Desce até às coxas paralelas', 'Peito aberto'],
    camera: CAM_FRONT_STAND,
    detect: frontSquat(),
    figure: side({ ...SQUAT_TOP, E: [66, 40], W: [64, 32] }, { ...SQUAT_BOT, E: [70, 56], W: [70, 48] }, '', { weights: ['W'] }),
  },
  {
    id: 'db-row', name: 'Remada com halteres', muscles: 'Costas, bíceps', equipment: 'dumbbells',
    difficulty: 2, range: [8, 15],
    cues: ['Tronco inclinado à frente, costas direitas', 'Puxa os halteres até à anca', 'Cotovelos junto ao corpo'],
    camera: CAM_FRONT_WEIGHTS,
    // De frente os cotovelos vão para trás e não se veem dobrar: conta quanto as mãos sobem em relação aos ombros.
    detect: frontTravel('wrist', 'shoulder', -0.5, 'Tronco inclinado, braços esticados para baixo, de frente para o telemóvel', { short: 'Puxa até à anca' }),
    figure: side(
      { A: [54, 90], K: [58, 74], Hp: [50, 58], S: [76, 46], H: [84, 42], E: [77, 58], W: [78, 70] },
      { A: [54, 90], K: [58, 74], Hp: [50, 58], S: [76, 46], H: [84, 42], E: [63, 46], W: [68, 56] },
      '', { weights: ['W'] },
    ),
  },
  {
    id: 'db-curl', name: 'Curl de bíceps', muscles: 'Bíceps', equipment: 'dumbbells',
    difficulty: 1, range: [8, 15],
    cues: ['Os dois braços ao mesmo tempo, cotovelos colados ao corpo', 'Sobe até ao ombro', 'Desce até esticar'],
    camera: CAM_FRONT_WEIGHTS,
    detect: frontTravel('wrist', 'shoulder', -0.85, 'De pé, braços esticados ao lado do corpo, de frente para o telemóvel', { short: 'Sobe até ao ombro' }),
    figure: side(
      { S: [60, 30], Hp: [60, 56], K: [60, 73], A: [60, 90], H: [61, 22], E: [60, 44], W: [61, 58] },
      { S: [60, 30], Hp: [60, 56], K: [60, 73], A: [60, 90], H: [61, 22], E: [60, 44], W: [63, 31] },
      '', { weights: ['W'] },
    ),
  },
  {
    id: 'db-press', name: 'Press de ombros', muscles: 'Ombros, tríceps', equipment: 'dumbbells',
    difficulty: 2, range: [8, 15],
    cues: ['Halteres à altura dos ombros', 'Empurra até esticar os braços', 'Não arquear as costas'],
    camera: 'Telemóvel na vertical, encostado à parede a ~2 m, de frente para ti. Da anca até às mãos lá em cima, tudo no ecrã.',
    detect: { kind: 'reps', joints: ['shoulder', 'elbow', 'wrist'], side: 'avg', rest: { lt: 105 }, peak: { gt: 145 }, peakGuards: [{ kind: 'handsOverHead', msg: 'Braços bem esticados' }] },
    figure: front(
      standFront({ Wl: [44, 24], Wr: [76, 24], El: [42, 36], Er: [78, 36] }),
      standFront({ Wl: [48, 6], Wr: [72, 6], El: [46, 20], Er: [74, 20] }),
      FLOOR, { weights: ['Wl', 'Wr'] },
    ),
  },
  {
    id: 'rdl', name: 'Peso morto romeno', muscles: 'Isquiotibiais, glúteos, lombar', equipment: 'dumbbells',
    difficulty: 2, range: [8, 15],
    cues: ['Joelhos ligeiramente fletidos, halteres junto às pernas', 'Anca para trás, costas direitas, até passares os joelhos', 'Sente o alongamento atrás da coxa'],
    camera: CAM_FRONT_STAND,
    // De frente, com o telemóvel em baixo, o ombro que desce também se aproxima e quase não muda no ecrã. As mãos sim.
    detect: frontTravel('wrist', 'ankle', 0.45, 'De pé, direito, braços esticados, de frente para o telemóvel', { short: 'Leva os halteres abaixo dos joelhos' }),
    figure: side(
      { A: [58, 90], K: [59, 72], Hp: [58, 54], S: [60, 30], H: [61, 22], E: [61, 42], W: [62, 54] },
      { A: [58, 90], K: [61, 73], Hp: [52, 56], S: [76, 44], H: [84, 42], E: [76, 56], W: [76, 68] },
      '', { weights: ['W'] },
    ),
  },
];

export const EX: Record<string, Exercise> = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
