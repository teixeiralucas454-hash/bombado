// Onde estão os modelos de pose. Na app Android o modelo "full" (9 MB) não vai no APK
// para o ficheiro caber nos limites de partilha: é descarregado do site na primeira vez.
import { isNative } from '../native/blocker';

const SITE = 'https://teixeiralucas454-hash.github.io/bombado/';
export const modelUrl = (m: 'lite' | 'full') =>
  new URL(`models/pose_${m}.task`, isNative() && m === 'full' ? SITE : document.baseURI).href;
