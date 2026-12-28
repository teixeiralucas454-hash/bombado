// Persistência local (localStorage). Tudo fica no telemóvel; não há servidor.
import { capBank, fixChains, fixLedger } from './game/extras';
import { cleanState } from './game/clean';
import { FORCE, hasSession } from './cloud/config';
import type { State } from './types';

const KEY = 'bombado.v1';

export const defaultState = (): State => ({
  v: 1,
  profile: null,
  settings: { sound: true, voice: true, vibrate: true, model: 'lite', restSec: 90, warmup: true, remindHour: 19, minPerRep: 2, water: true },
  xp: 0,
  slots: {},
  bests: {},
  totals: {},
  history: [],
  checkins: [],
  achievements: {},
  shields: 1,
  usedShields: [],
  titles: [],
  title: null,
  quests: null,
  physique: [],
  weights: [],
  backupAt: null,
  habits: {},
  bossClaimed: [],
  screenSpent: 0,
  ledger: 1,
  chains: 1,
  screenUntil: null,
  sleep: [],
  pain: [],
  food: {},
  measures: [],
  away: null,
  updatedAt: null,
});

const SNAP = 'bombado.snap', VER = 'bombado.ver';
export interface Snapshot { v: string; at: string; data: string }
/** Cópia dos dados tal como estavam antes da última atualização da app. */
export function snapshot(): Snapshot | null {
  try {
    return JSON.parse(localStorage.getItem(SNAP) ?? 'null') as Snapshot | null;
  } catch {
    return null;
  }
}
/** Primeira abertura de uma versão nova: guarda os dados antes de lhes mexer. */
function keepBefore(raw: string) {
  const was = localStorage.getItem(VER);
  if (was === __APP_VERSION__) return;
  try {
    localStorage.setItem(SNAP, JSON.stringify({ v: was ?? 'anterior', at: new Date().toISOString(), data: raw } satisfies Snapshot));
  } catch {
    /* sem espaço: a cópia em Documentos continua */
  }
}

function keepBad(raw: string) {
  try {
    localStorage.setItem('bombado.bad', raw);
  } catch {
    /* sem espaço */
  }
}

function load(): State {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as unknown;
      if (typeof s !== 'object' || s === null || Array.isArray(s)) throw new Error('dados estragados');
      keepBefore(raw);
      const { state: st, dropped } = cleanState(s, defaultState());
      if (dropped) keepBad(raw); // o original fica guardado, caso faça falta
      // 1.1: valores de teste pedidos pelo Lucas (10 min por rep, 45 min por ginásio). Uma vez só.
      if (!localStorage.getItem('bombado.mig11')) {
        st.settings.minPerRep = 10;
        st.settings.gymMin = 45;
        localStorage.setItem('bombado.mig11', '1');
      }
      fixLedger(st);
      fixChains(st);
      capBank(st);
      localStorage.setItem(VER, __APP_VERSION__);
      return st;
    }
    localStorage.setItem(VER, __APP_VERSION__);
  } catch {
    // Dados corrompidos: guarda-os à parte, em vez de os escrever por cima, e volta à cópia de antes da atualização.
    try {
      if (raw) keepBad(raw);
      const s = JSON.parse(snapshot()?.data ?? 'null') as unknown;
      if (s) return cleanState(s, defaultState()).state;
    } catch {
      /* sem cópia: começa do zero */
    }
  }
  return defaultState();
}

export const state: State = load();

const listeners: (() => void)[] = [];
/** Avisa quem precisa (ex.: sincronização na nuvem) sempre que o estado é gravado. */
export const onSave = (cb: () => void) => void listeners.push(cb);

let warnFull: (() => void) | null = null;
/** Avisa quando já não há espaço para gravar. */
export const onFull = (cb: () => void) => void (warnFull = cb);

/** Grava sem nunca rebentar: um erro aqui prendia a app no fim do treino. Sem espaço, abdica primeiro das cópias antigas. */
function write(data: string) {
  try {
    localStorage.setItem(KEY, data);
  } catch {
    try {
      localStorage.removeItem('bombado.bad');
      localStorage.removeItem(SNAP);
      localStorage.setItem(KEY, data);
    } catch {
      warnFull?.();
    }
  }
}

export function save(touch = true) {
  if (touch) state.updatedAt = new Date().toISOString();
  capBank(state);
  write(JSON.stringify(state));
  for (const cb of listeners) cb();
}

/** Substitui o estado em memória (ex.: progresso vindo da nuvem) sem recarregar a página. */
export function replaceState(next: State) {
  Object.assign(state, cleanState(next, defaultState()).state);
  fixLedger(state);
  fixChains(state);
  save(false);
}

/** Apaga tudo neste telemóvel. Também sai da conta: com ela ligada, a nuvem trazia logo tudo de volta. */
export function resetAll() {
  for (const k of Object.keys(localStorage)) if ((k.startsWith('bombado.') && k !== 'bombado.mig11') || k.startsWith('sb-')) localStorage.removeItem(k);
  indexedDB.deleteDatabase('bombado-photos');
  location.hash = '';
  location.reload();
}

export function exportData(): string {
  return JSON.stringify(state);
}

export function importData(json: string) {
  const s = JSON.parse(json) as State | null;
  if (s?.v !== 1) throw new Error('Formato inválido');
  write(json);
  localStorage.removeItem('bombado.draft'); // o treino a meio era dos dados que saíram
  if (hasSession()) localStorage.setItem(FORCE, '1');
  location.reload();
}
