// Lê o código de barras de uma imagem. A WebView do Android não tem BarcodeDetector: usa-se a ZXing, carregada só aqui.
import BarcodeFormat from '@zxing/library/esm/core/BarcodeFormat';
import BinaryBitmap from '@zxing/library/esm/core/BinaryBitmap';
import DecodeHintType from '@zxing/library/esm/core/DecodeHintType';
import HybridBinarizer from '@zxing/library/esm/core/common/HybridBinarizer';
import MultiFormatUPCEANReader from '@zxing/library/esm/core/oned/MultiFormatUPCEANReader';
import RGBLuminanceSource from '@zxing/library/esm/core/RGBLuminanceSource';

const hints = new Map<DecodeHintType, unknown>([
  [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]],
  [DecodeHintType.TRY_HARDER, true],
]);
const reader = new MultiFormatUPCEANReader(hints);

/** turn: lê a imagem de lado, para o código na vertical. */
export function readCode({ data, width: w, height: h }: { data: Uint8ClampedArray; width: number; height: number }, turn = false): string | null {
  const W = turn ? h : w, H = turn ? w : h, raw = new Uint8ClampedArray(w * h), lum = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      raw[turn ? x * h + (h - 1 - y) : y * w + x] = (data[i]! * 77 + data[i + 1]! * 151 + data[i + 2]! * 28) >> 8;
    }
  // Junta 4 linhas seguidas: as barras são iguais nelas, o ruído da câmara não.
  for (let i = 0; i < lum.length; i++) {
    const n = Math.min(4, H - Math.floor(i / W));
    let s = 0;
    for (let j = 0; j < n; j++) s += raw[i + j * W]!;
    lum[i] = s / n;
  }
  try {
    return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(lum, W, H))), hints).getText();
  } catch {
    return null; // nada nesta imagem
  }
}
