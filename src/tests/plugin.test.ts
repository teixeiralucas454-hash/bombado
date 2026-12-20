import { describe, expect, it, vi } from 'vitest';

// Imita o Proxy do Capacitor: qualquer propriedade (incluindo `then`) é uma chamada nativa que só responde se existir.
vi.mock('@capacitor/core', () => ({
  registerPlugin: () =>
    new Proxy({}, { get: (_, prop) => (prop === 'status' ? async () => ({ ok: true }) : () => new Promise(() => {})) }),
}));

describe('plugins nativos', () => {
  it('resolve sem ficar pendurado no then do Proxy', async () => {
    const { plainPlugin } = await import('../native/plugin');
    const p = await Promise.race([
      plainPlugin<{ status(): Promise<{ ok: boolean }> }>('Blocker', ['status']),
      new Promise<null>((r) => setTimeout(() => r(null), 300)),
    ]);
    expect(p).not.toBeNull();
    expect(await p!.status()).toEqual({ ok: true });
  });
});
