// Fotos do físico no histórico: apagar uma foto tira também as medidas que vieram dela.
import type { PhysiqueLog, State } from '../types';

/** Tira das avaliações as fotos apagadas (e as medidas delas). Uma avaliação sem nada desaparece. */
export function scrubPhotos(logs: PhysiqueLog[], deleted: string[]): PhysiqueLog[] {
  if (!deleted.length) return logs;
  const gone = new Set(deleted);
  return logs
    .map((l) => {
      const up = !!l.photoId && gone.has(l.photoId), low = !!l.photoIdLower && gone.has(l.photoIdLower);
      if (!up && !low) return l;
      const n = { ...l };
      if (up) Object.assign(n, { photoId: '', vtaper: null, arm: null, shoulderTilt: 0, ai: undefined, focus: [] });
      if (low) Object.assign(n, { photoIdLower: undefined, thigh: null, hipTilt: 0 });
      return n;
    })
    .filter((l) => l.photoId || l.photoIdLower || l.vtaper !== null || l.arm !== null || l.thigh !== null);
}

export function forgetPhoto(s: State, id: string) {
  s.photosDeleted = [...new Set([...(s.photosDeleted ?? []), id])].slice(-200);
  s.physique = scrubPhotos(s.physique, [id]);
}
