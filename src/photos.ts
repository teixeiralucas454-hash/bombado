// Fotos do físico guardadas só no telemóvel (IndexedDB). Nunca saem do dispositivo
// a não ser que o utilizador peça explicitamente a análise por IA.
const DB = 'bombado-photos';
const STORE = 'photos';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export const savePhoto = (id: string, dataUrl: string) => tx('readwrite', (s) => s.put(dataUrl, id));
export const getPhoto = (id: string) => tx<string | undefined>('readonly', (s) => s.get(id));
export const deletePhoto = (id: string) => tx('readwrite', (s) => s.delete(id));
