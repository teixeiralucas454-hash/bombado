// Tipos partilhados por toda a app.
import type { BodyReview } from './ai/gemini';

/** Articulação sem lado; o motor escolhe esquerda/direita conforme a visibilidade. */
export type Joint = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle';
export type Triple = readonly [Joint, Joint, Joint];

/** Limites de um ângulo em graus (lt = menor que, gt = maior que). */
export interface Range {
  lt?: number;
  gt?: number;
}

/**
 * Como combinar os dois lados do corpo:
 * best = lado mais visível (câmara de lado), avg = média (câmara de frente),
 * min = menor ângulo dos dois (exercícios alternados, ex. lunges),
 * max = maior ângulo dos dois (ex. agachamento búlgaro, perna de trás sempre dobrada).
 */
export type SideMode = 'best' | 'avg' | 'min' | 'max';

export interface AngleGuard {
  kind: 'angle';
  joints: Triple;
  range: Range;
  msg: string;
}
/** Queixo (nariz) acima das mãos: confirma elevações completas. */
export interface ChinGuard {
  kind: 'chinOverHands';
  msg: string;
}
/** Mãos acima da cabeça: confirma que está pendurado na barra. */
export interface HangGuard {
  /** handsUp = mãos acima dos ombros: continua certo com a cabeça já por cima da barra. */
  kind: 'handsOverHead' | 'handsUp';
  msg: string;
}
/** Orientação do tronco (ombro→anca): distingue deitado de pé. */
export interface TorsoGuard {
  kind: 'torso';
  orient: 'horizontal' | 'vertical';
  msg: string;
}
/** Prancha, vista de frente ou de lado, só com o que se vê (de frente, os pés e a anca ficam tapados). */
export interface PlankGuard {
  kind: 'plank';
  msg: string;
}
/** Sentado sem cadeira: de frente ou de lado, a coxa parece curta ao pé da canela. */
export interface SeatGuard {
  kind: 'seat';
  msg: string;
}
export type Guard = AngleGuard | ChinGuard | HangGuard | TorsoGuard | PlankGuard | SeatGuard;

/** Repetição = repouso → pico → repouso, medido num ângulo. */
export interface RepSpec {
  kind: 'reps';
  joints: Triple;
  side: SideMode;
  rest: Range;
  peak: Range;
  /** A rep pode começar já no pico (negativas: sobe-se para uma cadeira e só se desce). */
  fromPeak?: boolean;
  /** Condições extra que têm de se verificar no pico. */
  peakGuards?: Guard[];
  /** Condições que têm de se manter durante toda a repetição. */
  formGuards?: Guard[];
}

/** Isometria: o tempo só conta enquanto todas as condições se verificam. */
export interface HoldSpec {
  kind: 'hold';
  side: SideMode;
  guards: Guard[];
}

/**
 * Contagem de frente, com o telemóvel na vertical: mede a distância vertical entre um ponto que se move
 * (ombros, anca) e um apoio que fica quieto (mãos, pés), em larguras de ombros/ancas, calibrada em cima.
 */
export interface GapSpec {
  kind: 'gap';
  mover: Joint;
  anchor: Joint;
  /** Normalização: largura dos ombros ou das ancas (independente da distância à câmara). */
  scale: 'shoulder' | 'hip';
  /** Frações da distância calibrada em cima: repouso ≥ rest, fundo ≤ peak. */
  rest: number;
  peak: number;
  /** Distância mínima em cima (em larguras) para a posição inicial ser válida. */
  minTop: number;
  /** O que dizer enquanto espera pela posição inicial. */
  setup: string;
  /**
   * Em vez de comparar distâncias, conta quanto o ponto se desloca, em larguras de ombros: positivo desce, negativo sobe.
   * O apoio só serve para descontar a pessoa ou o telemóvel a mexer, por isso pode estar tapado.
   */
  travel?: number;
  /** O que dizer quando a rep fica curta (por defeito "Desce mais"). */
  short?: string;
  /** Contorno a mostrar enquanto calibra (por defeito, conforme o apoio). */
  guide?: 'floor' | 'stand' | 'none';
}

export type DetectSpec = RepSpec | HoldSpec | GapSpec;

export type Point = readonly [number, number];
export type Pose = Record<string, Point>;

export interface Figure {
  /** 'side' ou 'front': só informativo para o texto de posicionamento. */
  view: 'side' | 'front';
  /** Segmentos desenhados como polilinhas; prefixo '~' = membro de trás (mais ténue). */
  segs: string[];
  head: string;
  poses: readonly [Pose, Pose];
  /** SVG extra (barra, cadeira, chão…) em coordenadas 0..120 x 0..100. */
  props?: string;
  /** Pontos onde desenhar halteres. */
  weights?: string[];
  /** Duração do ciclo em segundos. */
  dur?: number;
}

export type Equipment = 'none' | 'bar' | 'chair' | 'dumbbells';

export interface Exercise {
  id: string;
  name: string;
  muscles: string;
  equipment: Equipment;
  /** 1..5, multiplica o XP. */
  difficulty: number;
  /** Intervalo de progressão: reps ou segundos. */
  range: readonly [number, number];
  cues: string[];
  camera: string;
  detect: DetectSpec;
  figure: Figure;
}

export type WorkoutKind = 'push' | 'pull' | 'legs' | 'full' | 'quick' | 'snack' | 'mobility' | 'custom';

/** Um treino montado por ele. Sem target, o alvo sai do nível em que está. */
export interface Routine {
  id: string;
  name: string;
  items: { ex: string; sets: number; target?: number }[];
}

export interface SetLog {
  ex: string;
  done: number;
  target: number;
  /** Qualidade média das reps (0..1) e quantas tiveram nota A. */
  q?: number;
  a?: number;
  /** Reps com boa forma (nota ≥ 60): só estas dão minutos. */
  g?: number;
  /** Contadas à mão (câmara falhou): dão um terço dos minutos. */
  manual?: boolean;
  /** Como custou: 0 fácil, 1 bom, 2 quase falhou. */
  e?: 0 | 1 | 2;
  /** Série máxima do teste do mês. */
  t?: boolean;
  /** Quilos na mochila. */
  w?: number;
  /** Desafio de 1 minuto: pode ter pausas, por isso não se compara com uma série normal. */
  c?: boolean;
  /** Reps acrescentadas com "+1 rep" numa série com câmara (já incluídas em done): também valem um terço. */
  m?: number;
}

export interface SessionLog {
  date: string; // ISO
  kind: WorkoutKind;
  /** Nome do treino montado por ele, na altura. */
  name?: string;
  xp: number;
  reps: number;
  sets: SetLog[];
  perfect: boolean;
  /** Todas as séries feitas (só treinos completos contam para streak e rotação). */
  complete: boolean;
  bestCombo: number;
  /** Registado à mão (sem câmara): conta para streak e rotação, não para recordes. */
  manual?: boolean;
  /** Minutos de reels ganhos, fixados no fim do treino (a taxa pode mudar depois). */
  minutes?: number;
}

export interface SlotState {
  idx: number; // posição na escada de progressão
  target: number;
  /** Quilos na mochila, no topo da escada. */
  kg?: number;
}

export interface Profile {
  name: string;
  maxPush: number;
  maxPull: number;
  days: number[]; // 0 = domingo
  gymDays: number[];
  dumbbells: boolean;
  heightCm?: number;
  weightKg?: number;
  age?: number;
  /** 'weekend': corpo inteiro nos dias de treino + treino rápido nos outros. 'ppl': empurrar/puxar/pernas. */
  split?: 'ppl' | 'weekend';
  /** Feriados contam como dia de treino. */
  holidays?: boolean;
  /** Pôr peso numa mochila quando o último exercício da escada fica fácil (por defeito, sim). */
  pack?: boolean;
}

export interface Settings {
  sound: boolean;
  voice: boolean;
  vibrate: boolean;
  model: 'lite' | 'full';
  restSec: number;
  /** Alternar dois exercícios de músculos diferentes, com metade do descanso (game/sequence.ts). */
  alternate?: boolean;
  warmup: boolean;
  /** Segundos para te preparares antes de cada exercício do aquecimento (0 = sem pausa). */
  prepSec?: number;
  /** Pôr o Spotify a tocar ao começar o treino (Android). */
  spotify?: boolean;
  /** Última mudança nas definições do bloqueio e no teto do saldo: ficam 24 h assim. */
  blockAt?: string;
  maxBankAt?: string;
  /** Lembretes de água às 11h, 15h e 18h. */
  water?: boolean;
  remindHour: number;
  /** Avisos nos dias de treino (Android). Por definir: ativados numa versão antiga, ou nunca. */
  remind?: boolean;
  /** Minutos de reels por rep verificada (1 a 3). Só pode mudar de 24 em 24 h. */
  minPerRep: number;
  minPerRepAt?: string;
  /** Minutos de reels por ida ao ginásio (30 por defeito). */
  gymMin?: number;
  gymMinAt?: string;
  /** Voz escolhida (Android). */
  voiceName?: string;
  /** Teto do saldo de minutos (por defeito 120). */
  maxBank?: number;
}

export type QuestKind = 'reps' | 'combo' | 'aReps' | 'hold' | 'complete' | 'perfect' | 'mainReps' | 'active';

export interface Quest {
  kind: QuestKind;
  target: number;
  progress: number;
  done: boolean;
}

export interface QuestDay {
  day: string;
  list: Quest[];
  bonus: boolean; // baú diário já recebido
}

export interface PhysiqueLog {
  date: string;
  /** Largura ombros / cintura (silhueta de frente); null se não deu para medir. */
  vtaper: number | null;
  /** Braço / cintura (foto de cima) e coxa / anca (foto de baixo). */
  arm: number | null;
  thigh: number | null;
  /** Foto de cintura para baixo (opcional). */
  photoIdLower?: string;
  /** Inclinação dos ombros e da anca em graus (postura). */
  shoulderTilt: number;
  hipTilt: number;
  focus: string[];
  photoId: string;
  /** Avaliação da IA (só o texto e as notas; a foto fica no telemóvel). */
  ai?: BodyReview;
}

export interface State {
  v: 1;
  profile: Profile | null;
  settings: Settings;
  xp: number;
  slots: Record<string, SlotState>;
  /** Desafio de 30 dias em curso: grupo de exercícios, primeiro dia e meta de reps. */
  month?: { g: 'push' | 'pull' | 'legs'; from: string; n: number; paid?: boolean };
  /** Treinos montados por ele. */
  routines?: Routine[];
  bests: Record<string, number>;
  totals: Record<string, number>;
  history: SessionLog[];
  checkins: string[]; // datas YYYY-MM-DD de ginásio
  /** O que se treinou no ginásio em cada dia (para poupar esses músculos em casa). */
  gymParts?: Record<string, GymPart[]>;
  /** Minutos que cada ida ao ginásio deu (o valor da altura). */
  gymMinutes?: Record<string, number>;
  achievements: Record<string, number>;
  shields: number;
  usedShields: string[]; // datas protegidas
  titles: string[];
  title: string | null;
  quests: QuestDay | null;
  physique: PhysiqueLog[];
  /** Fotos apagadas (ids), para a cópia na nuvem não as trazer de volta. */
  photosDeleted?: string[];
  weights: { date: string; kg: number }[];
  backupAt: string | null;
  /** Hábitos cumpridos por dia (YYYY-MM-DD → ids). */
  habits: Record<string, string[]>;
  /** Semanas (YYYY-MM-DD da segunda) cujo boss já foi derrotado e pago. */
  bossClaimed: string[];
  /** Minutos de ecrã já gastos do banco. */
  screenSpent: number;
  /** 1 = saldo já corrigido do desconto repetido da 1.3 (ver fixLedger). */
  ledger?: number;
  /** 1 = escada das flexões já com as de arqueiro (ver fixChains). */
  chains?: number;
  /** Minutos de bónus (dias sem scroll). */
  screenBonus?: number;
  /** Minutos de reels vistos por dia (para o bónus de dia sem scroll). */
  scrollDays?: Record<string, number>;
  /** Último dia sem scroll já premiado. */
  noScrollPaid?: string;
  /** Fim da pausa de ecrã em curso (ISO). */
  screenUntil: string | null;
  /** Última alteração (para a sincronização escolher o mais recente). */
  updatedAt: string | null;
  /** Registo da manhã: horas dormidas e como te sentes (0 = mal, 1 = ok, 2 = bem). */
  sleep: { date: string; h: number; feel: 0 | 1 | 2 }[];
  /** Sonecas: minutos por dia (YYYY-MM-DD). */
  naps?: Record<string, number[]>;
  /** Dores registadas antes do treino (só valem nesse dia). */
  pain: { date: string; areas: PainArea[] }[];
  /** Proteína sem pesar: lanches marcados e quanto comeste das refeições (0 pouco, 1 normal, 2 muito). */
  food: Record<string, { snacks: string[]; meals: (0 | 1 | 2 | null)[]; items?: { id: string; n: number }[]; /** Fora da lista: escritos à mão ou vistos numa foto. */ custom?: { name: string; g: number; kcal: number }[] }>;
  /** Refeições guardadas por ele, para juntar tudo com um toque. */
  dishes?: Dish[];
  /** Medidas de 2 em 2 semanas (cm). */
  measures: { date: string; arm?: number; chest?: number; waist?: number; thigh?: number; shoulders?: number }[];
  /** Férias ou doente: entre estas datas (YYYY-MM-DD) não há treino marcado nem streak perdida. */
  away: { from?: string; until: string; why: 'ferias' | 'doente'; /** Só nas férias: continua a bloquear os reels de dia (por defeito ficam livres). */ block?: boolean } | null;
  /** Registos apagados ("w:2026-12-24" → quando), para a nuvem não os trazer de volta. */
  deleted?: Record<string, number>;
}

export interface Dish { id: string; name: string; items: { id: string; n: number }[]; custom: { name: string; g: number; kcal: number }[] }

export type PainArea = 'ombros' | 'pulsos' | 'costas' | 'joelhos';
export type GymPart = 'peito' | 'costas' | 'ombros' | 'bíceps' | 'tríceps' | 'antebraços' | 'abdómen' | 'pernas' | 'braços';
