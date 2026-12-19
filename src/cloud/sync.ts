// Conta e sincronização na nuvem (Supabase). Só é carregado quando há conta: o arranque da app continua leve.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { onSave, replaceState, state } from '../store';
import type { State } from '../types';
import { mergeStates } from './merge';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { weekXp } from './league';
import { mondayKey } from '../game/extras';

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
  await start();
}

export async function signIn(user: string, password: string) {
  const { error } = await client().auth.signInWithPassword({ email: toEmail(user), password });
  if (error) throw new Error(friendly(error.message));
  await start();
}

export async function signOut() {
  await client().auth.signOut();
  status.email = null;
  status.at = null;
  emit();
}

let pushTimer = 0;
let started = false;

/** Arranque com sessão: puxa da nuvem, junta com o local e passa a enviar cada alteração. */
export async function start() {
  const { data } = await client().auth.getUser();
  if (!data.user) return false;
  status.email = data.user.email?.replace(/@bombado\.app$/, '') ?? null;
  await pull();
  if (!started) {
    started = true;
    onSave(() => {
      clearTimeout(pushTimer);
      pushTimer = window.setTimeout(() => void push(), 2500);
    });
    // Volta a sincronizar quando a app volta ao ecrã (ex.: treinaste noutro telemóvel).
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void pull());
  }
  emit();
  return true;
}

async function pull() {
  const c = client();
  const { data: u } = await c.auth.getUser();
  if (!u.user) return;
  const { data, error } = await c.from('progress').select('data').eq('user_id', u.user.id).maybeSingle();
  if (error) return fail(error.message);
  if (data?.data) {
    const merged = mergeStates(state, data.data as State);
    if (JSON.stringify(merged) !== JSON.stringify(state)) {
      replaceState(merged);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }
  await push();
}

export async function push() {
  const c = client();
  const { data: u } = await c.auth.getUser();
  if (!u.user) return;
  const { error } = await c.from('progress').upsert({ user_id: u.user.id, data: state, updated_at: new Date().toISOString() });
  if (error) return fail(error.message);
  if (state.league && state.profile) {
    await c.from('league_members').upsert({
      user_id: u.user.id,
      league: state.league,
      name: state.profile.name.slice(0, 24),
      week: mondayKey(),
      week_xp: weekXp(state),
      xp: state.xp,
      updated_at: new Date().toISOString(),
    });
  }
  status.at = new Date().toISOString();
  status.error = null;
  emit();
}

function fail(msg: string) {
  status.error = navigator.onLine ? msg : 'Sem internet: sincroniza quando voltares a ter rede.';
  emit();
}

