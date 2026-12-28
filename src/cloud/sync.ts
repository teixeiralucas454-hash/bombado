// Conta e sincronização na nuvem (Supabase). Só é carregado quando há conta: o arranque da app continua leve.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { onSave, replaceState, state } from '../store';
import { refreshScreen } from '../ui/refresh';
import type { State } from '../types';
import { mergeStates, sameData } from './merge';
import { FORCE, hasSession, SUPABASE_KEY, SUPABASE_URL } from './config';

let sb: SupabaseClient | null = null;
export const client = () =>
  (sb ??= createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }));

export type SyncStatus = { email: string | null; at: string | null; error: string | null };
export const status: SyncStatus = { email: null, at: null, error: null };
const listeners: (() => void)[] = [];
export const onStatus = (cb: () => void) => void listeners.push(cb);
const emit = () => listeners.forEach((cb) => cb());

/** Contas com nome de utilizador + palavra-passe (sem emails: funciona para amigos sem configurar servidor de email). */
const toEmail = (user: string) => `${user}@bombado.app`;
export const cleanUser = (u: string) => u.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');

function friendly(msg: string) {
  if (/invalid login/i.test(msg)) return 'Nome ou palavra-passe errados.';
  if (/already registered|already exists/i.test(msg)) return 'Esse nome já existe. Escolhe outro ou entra.';
  if (/password/i.test(msg)) return 'A palavra-passe precisa de pelo menos 6 caracteres.';
  if (/rate limit|429/i.test(msg)) return 'Demasiadas tentativas. Espera um minuto.';
  if (!navigator.onLine) return 'Sem internet.';
  return msg;
}

export async function signUp(user: string, password: string) {
  const { error } = await client().auth.signUp({ email: toEmail(user), password, options: { data: { user } } });
  if (error) throw new Error(friendly(error.message));
  await fresh();
}

export async function signIn(user: string, password: string) {
  const { error } = await client().auth.signInWithPassword({ email: toEmail(user), password });
  if (error) throw new Error(friendly(error.message));
  await fresh();
}
/** Conta acabada de ligar: junta-se sempre ao que está na nuvem, nunca se escreve por cima. */
async function fresh() {
  localStorage.removeItem(FORCE);
  merged = false;
  await start();
}

export async function signOut() {
  await client().auth.signOut();
  localStorage.removeItem(FORCE);
  merged = false;
  status.email = null;
  status.at = null;
  emit();
}

let pushTimer = 0;
let wired = false;
/** Já se juntou à nuvem desde que abriu? Antes disso não se envia nada: apagava o que lá está. */
let merged = false;
let running: Promise<boolean> | null = null;

/** Quem tem a sessão guardada. Não precisa de rede enquanto a sessão não expirar. */
const who = async () => (await client().auth.getSession()).data.session?.user ?? null;

/** Puxa da nuvem, junta com o local e passa a enviar cada alteração. Sem rede, tenta outra vez quando ela voltar. */
export const start = () => (running ??= boot().finally(() => (running = null)));
async function boot() {
  if (hasSession()) wire();
  const u = await who();
  if (!u) {
    if (hasSession()) fail('Não consegui entrar na conta. Tenta outra vez.');
    return false;
  }
  status.email = u.email?.replace(/@bombado\.app$/, '') ?? null;
  await pull();
  emit();
  return true;
}

function wire() {
  if (wired) return;
  wired = true;
  onSave(() => {
    clearTimeout(pushTimer);
    pushTimer = window.setTimeout(() => void (merged ? push() : start()).catch(() => {}), 2500);
  });
  // Volta a sincronizar quando a app volta ao ecrã (ex.: treinaste noutro telemóvel) ou quando há rede outra vez.
  const again = () => document.visibilityState === 'visible' && hasSession() && void start().catch(() => {});
  document.addEventListener('visibilitychange', again);
  window.addEventListener('online', again);
}

async function pull() {
  const u = await who();
  if (!u) return;
  // Repôs uma cópia: manda a cópia, senão a nuvem trazia de volta o que ele quis desfazer.
  const force = localStorage.getItem(FORCE);
  if (!force) {
    const { data, error } = await client().from('progress').select('data').eq('user_id', u.id).maybeSingle();
    if (error) return fail(error.message);
    if (data?.data) {
      const next = mergeStates(state, data.data as State);
      if (!sameData(next, state)) {
        replaceState(next);
        refreshScreen();
      }
    }
  }
  merged = true;
  if ((await push()) && force) localStorage.removeItem(FORCE);
}

async function push() {
  const u = await who();
  if (!u) return false;
  const { error } = await client().from('progress').upsert({ user_id: u.id, data: state, updated_at: new Date().toISOString() });
  if (error) {
    fail(error.message);
    return false;
  }
  status.at = new Date().toISOString();
  status.error = null;
  emit();
  return true;
}

function fail(msg: string) {
  status.error = navigator.onLine ? msg : 'Sem internet: sincroniza quando voltares a ter rede.';
  emit();
}

