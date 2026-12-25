// Fotos avaliadas pelo Gemini, com a chave grátis do Lucas. A chave vive só neste telemóvel: fora do estado,
// por isso não vai para a nuvem, para as cópias nem para os registos de erros.
const KEY = 'bombado.gemini';
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
/** O Lite tem mais pedidos grátis por dia; o outro vê melhor. Se um estiver cheio ou acabar, tenta o seguinte. */
const FOOD_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-flash-latest'];
const BODY_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite'];

export const aiKey = () => localStorage.getItem(KEY) ?? '';
export const hasKey = () => !!aiKey();
export const cleanKey = (k: string) => k.trim().replace(/\s+/g, '');
export const looksLikeKey = (k: string) => /^[\w.-]{20,300}$/.test(k);
export function setKey(k: string) {
  if (k) localStorage.setItem(KEY, k);
  else localStorage.removeItem(KEY);
}

export class AiError extends Error {}
interface ApiError { code?: number | string; message?: string; status?: string }

/** Mensagem para o ecrã. next = vale a pena tentar outro modelo. */
export function explain(status: number, e: ApiError = {}): { text: string; next: boolean } {
  const msg = e.message ?? '';
  if (/api key|api_key/i.test(msg) || status === 401) return { text: 'A Google não aceitou a chave. Confirma-a em Definições, Inteligência artificial. Se a criaste agora, espera um minuto.', next: false };
  if (/location/i.test(msg)) return { text: 'A Google não oferece o plano grátis nesta zona.', next: false };
  if (status === 403 || status === 402) return { text: 'A Google recusou esta chave. Cria outra no AI Studio.', next: false };
  if (status === 429) return { text: 'Já gastaste os pedidos grátis por agora. Tenta mais tarde.', next: true };
  if (status === 404) return { text: 'Este modelo da Google já não existe. É preciso atualizar a app.', next: true };
  if (status >= 500) return { text: 'A Google está com muitos pedidos. Tenta daqui a um minuto.', next: true };
  return { text: 'A Google não conseguiu ler esta foto.', next: false };
}

async function call(path: string, key: string, body?: unknown, ms = 45_000) {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(API + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: stop.signal,
      referrerPolicy: 'no-referrer',
    });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    throw new AiError(stop.signal.aborted ? 'A Google demorou demasiado. Tenta outra vez.' : 'Sem ligação à internet.');
  } finally {
    clearTimeout(t);
  }
}

/** Pergunta só se a chave funciona, sem mandar nada. */
export async function testKey(key: string) {
  const { status, json } = await call(FOOD_MODELS[0]!, key, undefined, 15_000);
  if (status === 200 || status === 404) return; // 404: chave boa, modelo mudou de nome
  throw new AiError(explain(status, json.error as ApiError).text);
}

async function look(models: string[], prompt: string, photo: string, schema: unknown): Promise<unknown> {
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: photo.slice(photo.indexOf(',') + 1) } }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
    store: false,
  };
  let last = 'A Google não respondeu.';
  for (const m of models) {
    const { status, json } = await call(`${m}:generateContent`, aiKey(), body);
    if (status !== 200) {
      const e = explain(status, json.error as ApiError);
      last = e.text;
      if (e.next) continue;
      throw new AiError(last);
    }
    const r = json as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]; promptFeedback?: { blockReason?: string } };
    if (r.promptFeedback?.blockReason) throw new AiError('A Google recusou avaliar esta foto.');
    const text = (r.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    try {
      return JSON.parse(text);
    } catch {
      last = 'A resposta da Google veio incompleta. Tenta outra vez.';
    }
  }
  throw new AiError(last);
}

const num = (v: unknown, max: number) => Math.round(Math.min(max, Math.max(0, Number(v) || 0)));
const str = (v: unknown, max: number) => String(v ?? '').replace(/\s*[—–]\s*/g, ', ').trim().slice(0, max);

// ---------------------------------------------------------------- comida
export interface PhotoFood { name: string; g: number; kcal: number }
const T = { s: { type: 'STRING' }, n: { type: 'NUMBER' }, b: { type: 'BOOLEAN' } };
const FOOD_SCHEMA = {
  type: 'OBJECT',
  properties: { items: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: T.s, grams: T.n, protein_g: T.n, kcal: T.n }, required: ['name', 'grams', 'protein_g', 'kcal'] } } },
  required: ['items'],
};
export function readFood(r: unknown): PhotoFood[] {
  const l = (r as { items?: Record<string, unknown>[] } | null)?.items;
  return (Array.isArray(l) ? l : [])
    .slice(0, 12)
    .map((i) => ({ name: `${str(i.name, 40)}${num(i.grams, 3000) ? ` (${num(i.grams, 3000)} g)` : ''}`, g: num(i.protein_g, 250), kcal: num(i.kcal, 4000) }))
    .filter((i) => i.name && (i.g || i.kcal));
}
export const photoFood = async (photo: string) =>
  readFood(await look(FOOD_MODELS, 'Identifica cada alimento ou bebida desta foto, de comida portuguesa caseira. Para cada um diz o nome em português de Portugal, curto, o peso estimado em gramas da porção que se vê, a proteína em gramas e as calorias dessa porção. Conta com o azeite ou o molho que for provável. Se não houver comida, devolve a lista vazia.', photo, FOOD_SCHEMA));

// ---------------------------------------------------------------- corpo
export const BODY_PARTS = { shoulders: 'Ombros', chest: 'Peito', arm: 'Braços', abs: 'Abdómen' } as const;
export type BodyPart = keyof typeof BODY_PARTS;
export interface BodyReview { scores: Record<BodyPart, number>; weak: Exclude<BodyPart, 'abs'>; summary: string; tips: string[] }
const BODY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    usable: T.b, problem: T.s, shoulders: T.n, chest: T.n, arm: T.n, abs: T.n,
    weak: { type: 'STRING', enum: ['shoulders', 'chest', 'arm'] }, summary: T.s, tips: { type: 'ARRAY', items: T.s },
  },
  required: ['usable', 'problem', 'shoulders', 'chest', 'arm', 'abs', 'weak', 'summary', 'tips'],
};
/** A avaliação, ou o motivo de a foto não servir. */
export function readBody(r: unknown): BodyReview | string {
  const x = (r ?? {}) as Record<string, unknown>;
  if (x.usable !== true) return str(x.problem, 160) || 'Não dá para avaliar esta foto.';
  const score = (v: unknown) => Math.max(1, num(v, 10));
  const scores = { shoulders: score(x.shoulders), chest: score(x.chest), arm: score(x.arm), abs: score(x.abs) };
  const weak = x.weak === 'shoulders' || x.weak === 'chest' || x.weak === 'arm' ? x.weak : (['shoulders', 'chest', 'arm'] as const).reduce((a, b) => (scores[b] < scores[a] ? b : a));
  return { scores, weak, summary: str(x.summary, 300), tips: (Array.isArray(x.tips) ? x.tips : []).slice(0, 3).map((t) => str(t, 160)).filter(Boolean) };
}
export const photoBody = async (photo: string) =>
  readBody(await look(BODY_MODELS, `És treinador de força. Avalia o desenvolvimento muscular do adulto nesta foto de frente, para ajustar o treino em casa (peso do corpo e barra de porta). O objetivo é um físico em V.
Aceita qualquer fundo e fotos só da cintura para cima. usable é false apenas se o tronco não se vir, estiver tapado por roupa larga, ou a foto estiver demasiado escura ou tremida; nesse caso explica em problem, numa frase, o que mudar.
Dá notas de 1 a 10 a ombros, peito, braços e abdómen: 3 é sem treino, 5 é algum treino, 7 é atlético, 9 é de competição. Usa sempre a mesma régua. weak é o que está mais atrasado.
summary: duas frases diretas e respeitadoras sobre o que se destaca e o que falta. tips: duas dicas de treino concretas. Não estimes gordura corporal, peso nem idade, não fales de saúde nem do rosto. Escreve em português de Portugal, trata por tu.`, photo, BODY_SCHEMA));
