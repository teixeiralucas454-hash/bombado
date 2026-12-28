// Produtos pelo código de barras, no Open Food Facts: grátis, aberto e sem chave. Só sai do telemóvel o número do código.
export interface Product { name: string; g100: number; kcal100: number; /** Quantidade habitual, em g ou ml. */ amount: number; unit: 'g' | 'ml' }
export class ProductError extends Error {}

/** EAN-13, EAN-8 e UPC-A: o último algarismo confirma os outros. */
export function validCode(c: string) {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(c)) return false;
  const d = [...c].map(Number), last = d.pop()!;
  return (10 - (d.reverse().reduce((a, x, i) => a + x * (i % 2 ? 1 : 3), 0) % 10)) % 10 === last;
}

const num = (v: unknown) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** O produto, ou só o nome quando faltam os valores. null: não existe. */
export function readProduct(r: unknown): Product | { name: string; amount?: undefined } | null {
  const p = (r as { product?: Record<string, unknown> } | null)?.product;
  if (!p) return null;
  const title = text(p.product_name_pt) || text(p.product_name), brand = text(p.brands).split(',')[0]!.trim();
  const name = (title && brand && !title.toLowerCase().includes(brand.toLowerCase()) ? `${title} ${brand}` : title || brand || 'Produto').slice(0, 38);
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const g = num(n.proteins_100g), kj = num(n.energy_100g), kcal = num(n['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184);
  // Há fichas mal preenchidas: 100 g não podem ter mais de 100 g de proteína nem de 900 kcal.
  if (g === null || kcal === null || g < 0 || g > 100 || kcal < 0 || kcal > 905) return { name };
  const serving = num(p.serving_quantity), pack = num(p.product_quantity);
  const amount = serving && serving > 0 && serving <= 1000 ? serving : pack && pack > 0 && pack <= 250 ? pack : 100;
  const unit = [p.serving_quantity_unit, p.product_quantity_unit].some((u) => /^(ml|cl|l)$/i.test(text(u))) ? 'ml' : 'g';
  return { name, g100: g, kcal100: kcal, amount: Math.round(amount), unit };
}

export const portion = (p: Product, amount: number) => ({
  name: `${p.name} (${amount} ${p.unit})`,
  g: Math.round((p.g100 * amount) / 100),
  kcal: Math.round((p.kcal100 * amount) / 100),
});

export async function lookup(code: string) {
  const fields = 'product_name,product_name_pt,brands,nutriments,serving_quantity,serving_quantity_unit,product_quantity,product_quantity_unit';
  let r: Response;
  try {
    r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${fields}`, { signal: AbortSignal.timeout(12_000), referrerPolicy: 'no-referrer', credentials: 'omit' });
  } catch (e) {
    throw new ProductError((e as Error).name === 'TimeoutError' ? 'A lista de produtos demorou demasiado. Tenta outra vez.' : 'Sem ligação à internet.');
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new ProductError('A lista de produtos não está a responder. Tenta mais tarde.');
  return readProduct(await r.json().catch(() => null));
}
