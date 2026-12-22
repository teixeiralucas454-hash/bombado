/** Espera no máximo ms: uma chamada nativa pendurada nunca pode prender o ecrã. */
export const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);
