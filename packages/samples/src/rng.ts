/** A deterministic source of numbers in `[0, 1)`. */
export type Rng = () => number

/** Mulberry32, seeded so that one seed always gives the same sequence. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** An integer in `[0, bound)`. */
export function nextInt(rng: Rng, bound: number): number {
  return Math.floor(rng() * bound)
}
