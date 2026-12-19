// PT virtual com IA (opcional): envia a foto ao Claude com visão e recebe uma avaliação estruturada.
// Só corre quando o utilizador carrega no botão, com a chave da API dele guardada neste telemóvel.
import type Anthropic from '@anthropic-ai/sdk';
import { EX } from '../data/exercises';
import { buildWorkout, nextKind } from '../data/plan';
import type { AiReview, State } from '../types';

const KEY = 'bombado.apiKey';
export const getApiKey = () => localStorage.getItem(KEY) ?? '';
export const setApiKey = (k: string) => (k ? localStorage.setItem(KEY, k.trim()) : localStorage.removeItem(KEY));

/** Slots do plano que a IA pode pôr em foco (uma série extra cada). */
export const FOCUS_SLOTS: Record<string, string> = {
  'pull-main': 'Costas e bíceps (elevações)',
  'push-main': 'Peito e tríceps (flexões)',
  'push-vert': 'Ombros (flexões pike / press)',
  dips: 'Tríceps (dips)',
  abs: 'Abdominais',
  'legs-main': 'Quadríceps e glúteos (agachamento)',
  lunge: 'Pernas unilateral (lunges)',
  bridge: 'Glúteos e posteriores (ponte)',
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['resumo', 'pontos_fortes', 'a_melhorar', 'foco', 'postura', 'nutricao'],
  properties: {
    resumo: { type: 'string', description: 'Avaliação geral em 2-3 frases, português de Portugal.' },
    pontos_fortes: { type: 'array', items: { type: 'string' } },
    a_melhorar: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['musculo', 'porque'],
        properties: { musculo: { type: 'string' }, porque: { type: 'string' } },
      },
    },
    foco: { type: 'array', items: { type: 'string', enum: Object.keys(FOCUS_SLOTS) } },
    postura: { type: 'string' },
    nutricao: { type: 'string' },
  },
};

export async function aiReview(s: State, photoDataUrl: string, measures: string): Promise<AiReview> {
  const key = getApiKey();
  if (!key) throw new Error('Falta a chave da API nas definições.');
  // O SDK só é carregado quando esta funcionalidade é usada.
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk');
  const client = new AnthropicSDK({ apiKey: key, dangerouslyAllowBrowser: true });
  const p = s.profile!;
  const plan = (nextKind(s.history, p) === 'full' ? (['full', 'quick'] as const) : (['push', 'pull', 'legs'] as const))
    .map((k) => `${k}: ${buildWorkout(k, s).map((i) => `${EX[i.ex]!.name} ${i.sets}x${i.target}`).join(', ')}`)
    .join('\n');

  const system = `És um personal trainer experiente em hipertrofia e calistenia. Avalias fotos de físico com honestidade e respeito, sem exageros nem comentários sobre aparência que não sirvam o treino. Escreves em português de Portugal, de forma direta. Não fazes diagnósticos médicos. Se a foto não permitir avaliar algo, dizes isso.`;
  const text = `Objetivo: ganhar massa muscular ("ficar bombado") a treinar em casa.
Dados: ${p.heightCm ?? '?'} cm, ${p.weightKg ?? '?'} kg${p.age ? `, ${p.age} anos` : ''}. Equipamento: peso corporal, barra de porta${p.dumbbells ? ', halteres' : ''}. Treina em casa ${p.days.length} dia(s) por semana (sobretudo fins de semana e feriados) e vai ao ginásio às vezes.
Medidas automáticas da silhueta (estimativas): ${measures}
Plano atual:
${plan}

Avalia o físico na foto: pontos fortes, grupos musculares mais atrasados e porquê, postura visível, e uma dica de nutrição para ganhar massa com estes dados. Em "foco" escolhe 1 a 2 slots do plano que mais beneficiam de volume extra.`;

  const [meta, data] = photoDataUrl.split(',');
  const media = (meta?.match(/data:(image\/\w+)/)?.[1] ?? 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp';
  const params: Anthropic.Beta.MessageCreateParamsNonStreaming = {
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: media, data: data! } },
          { type: 'text', text },
        ],
      },
    ],
  };

  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await client.beta.messages.create(params);
  } catch (e) {
    if (e instanceof AnthropicSDK.AuthenticationError) throw new Error('Chave da API inválida.');
    if (e instanceof AnthropicSDK.RateLimitError) throw new Error('Limite de pedidos atingido. Tenta daqui a pouco.');
    if (e instanceof AnthropicSDK.APIConnectionError) throw new Error('Sem ligação à internet.');
    if (e instanceof AnthropicSDK.APIError) throw new Error(`Erro da API (${e.status}): ${e.message}`);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error('A IA recusou analisar esta foto. Tenta outra foto.');
  const out = res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text');
  if (!out) throw new Error('Resposta vazia da IA.');
  const review = JSON.parse(out.text) as AiReview;
  review.foco = review.foco.filter((f) => f in FOCUS_SLOTS);
  return review;
}
