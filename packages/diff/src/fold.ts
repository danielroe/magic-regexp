import type { Interval, IntervalSet } from './intervals'

import { at, has, merge } from './intervals'

/** The `i` flag, as the closure it puts on a set of characters. */
export interface Fold {
  /** `set` plus every character the flag matches with a character of `set`. */
  close: (set: IntervalSet) => IntervalSet
}

const folds = new Map<string, Fold>()

/**
 * The folding of one pattern mode: code points under `u` or `v`, code units otherwise. `astral` says whether any set reaches past
 * the Basic Multilingual Plane, above which characters only ever fold with each other.
 */
export function createFold(unicode: boolean, astral: boolean): Fold {
  const key = `${unicode ? 'u' : 'bmp'}${astral ? '!' : ''}`
  const known = folds.get(key)
  if (known)
    return known
  const fold = buildFold(unicode, astral)
  folds.set(key, fold)
  return fold
}

function buildFold(unicode: boolean, astral: boolean): Fold {
  const fixed = createCaseFolder(unicode)
  const max = unicode && astral
    ? 0x10FFFF
    : 0xFFFF
  const affected: number[] = []
  for (let codePoint = 0; codePoint <= max; codePoint++) {
    if (isCased(codePoint))
      affected.push(codePoint)
  }

  const orbits = new Map<number, number[]>()
  function orbit(codePoint: number): number[] {
    const known = orbits.get(codePoint)
    if (known)
      return known
    const members = affected.filter(other => fixed(codePoint, other))
    orbits.set(codePoint, members)
    return members
  }

  return {
    close(set) {
      const added: Interval[] = []
      for (const codePoint of affected) {
        if (!has(set, codePoint))
          continue
        for (const other of orbit(codePoint))
          added.push(at(other))
      }
      return added.length === 0
        ? set
        : merge([
            ...set,
            ...added,
          ])
    },
  }
}

function isCased(codePoint: number): boolean {
  const character = String.fromCodePoint(codePoint)
  return character.toLowerCase() !== character || character.toUpperCase() !== character
}

/**
 * Whether two characters are the same under the `i` flag, decided by one anchored one-character `RegExp` built from `a` in the
 * pattern's mode. This is the only native `RegExp` the diff builds.
 */
function createCaseFolder(unicode: boolean): (a: number, b: number) => boolean {
  const flags = `${unicode ? 'u' : ''}i`
  const tests = new Map<number, RegExp>()

  function testOf(codePoint: number): RegExp {
    const known = tests.get(codePoint)
    if (known)
      return known
    const hex = codePoint.toString(16)
    const source = unicode
      ? `\\u{${hex}}`
      : `\\u${hex.padStart(4, '0')}`
    const regexp = new RegExp(`^(?:${source})$`, flags)
    tests.set(codePoint, regexp)
    return regexp
  }

  return (a, b) => a === b || testOf(a).test(String.fromCodePoint(b))
}
