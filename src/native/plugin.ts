// Um plugin do Capacitor é um Proxy que transforma QUALQUER propriedade numa chamada nativa, incluindo `then`.
// Resolver uma Promise com ele faz o JavaScript chamar `then` nativo, que nunca responde: a Promise fica
// pendurada para sempre (era o "Bloquear reels e TikTok" sempre a carregar). Por isso devolvemos um objeto
// simples só com os métodos que usamos.
export function plainPlugin<T extends object>(name: string, methods: readonly (keyof T & string)[]): Promise<T> {
  return import('@capacitor/core').then(({ registerPlugin }) => {
    const p = registerPlugin<T>(name) as unknown as Record<string, (...a: unknown[]) => unknown>;
    return Object.fromEntries(methods.map((m) => [m, (...a: unknown[]) => p[m]!(...a)])) as T;
  });
}
