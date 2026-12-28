// Projeto Supabase da app. A chave "publishable" é pública por natureza: a segurança vem das regras RLS na base de dados.
export const SUPABASE_URL = 'https://jgsteezztwmldoputxpz.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_mffB9wY-d9DpnkTIr1-pAQ_LPtdKxuy';
export const cloudEnabled = () => !!SUPABASE_URL && !!SUPABASE_KEY;

/** Marca de cópia reposta com conta ligada: na próxima sincronização manda este telemóvel. */
export const FORCE = 'bombado.force';

/** Há sessão guardada? Verifica sem carregar a biblioteca do Supabase. */
export const hasSession = () => Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
