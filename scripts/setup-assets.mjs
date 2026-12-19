// Copia o runtime WASM do MediaPipe e descarrega o modelo de pose para /public,
// para a app funcionar offline e sem depender de CDNs.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDst = join(root, 'public/mediapipe');
const modelDst = join(root, 'public/models');

mkdirSync(wasmDst, { recursive: true });
mkdirSync(modelDst, { recursive: true });

for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(join(wasmSrc, f), join(wasmDst, f));
}

const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
};

for (const [name, url] of Object.entries(MODELS)) {
  const out = join(modelDst, `pose_${name}.task`);
  if (existsSync(out)) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha a descarregar ${url}: ${res.status}`);
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  console.log(`modelo ${name} descarregado`);
}
console.log('assets MediaPipe prontos');
