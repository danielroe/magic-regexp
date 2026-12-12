import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Rng } from './rng'

import { nextInt } from './rng'

/** Picks the text a set atom matches. */
export interface Pool {
  /**
   * A text the set at `node` accepts, or `undefined` when the pool holds none. `avoid` is the character before it, which is
   * left out when the set offers another text, so that a repetition does not read as one character repeated.
   */
  pick: (node: AST.CharacterSet | AST.CharacterClass | AST.ExpressionCharacterClass, avoid?: string) => string | undefined
  /** Candidates probed against set members so far, which {@link MAX_PROBES} bounds. */
  probes: () => number
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const CAPITALS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const DIGITS = '0123456789'
const SYMBOLS = ' -_.:/@#\'+,~!$%^&*()[]{}<>?=|\\"`;'

/** Code points a characters-of-the-world class needs and ASCII does not hold. */
const OTHER = [
  'é',
  'ü',
  'ñ',
  'ß',
  'ø',
  'α',
  'π',
  'Ж',
  'я',
  'א',
  'ا',
  'ह',
  '中',
  'あ',
  '한',
  '€',
  '£',
  '©',
  '…',
  '😀',
  '😺',
  '\u00A0',
  '\u2003',
  '\u0301',
  '\u200B',
  '\uD83D',
  '\uDE00',
]

/** Members of a set that run past one code unit, for a property of strings or a `\q{}`. */
const TEXTS = [
  '👍',
  'ab',
  '👨‍👩‍👧‍👦',
  '🇫🇷',
  '1️⃣',
]

/** How many accepted candidates a set is picked from, so that one sample does not read the whole pool. */
const MAX_ACCEPTED = 8

/** Most of the characters a pattern names that the pool keeps, so that a long pattern does not lengthen every probe. */
export const MAX_LITERALS = 64

/**
 * Most candidates probed against set members in one call. Each set keeps a cache of what it rejected, so a pattern with
 * many sets over a long pool would otherwise cost memory in proportion to the product of the two.
 */
export const MAX_PROBES = 100_000

export function createPool(parsed: ParsedRegExp, program: Program, rng: Rng): Pool {
  const literal: string[] = []
  const seen = new Set<string>()
  for (const node of parsed.nodes) {
    if (literal.length === MAX_LITERALS)
      break
    if (node.type !== 'Character')
      continue
    const text = String.fromCodePoint(node.value)
    if (seen.has(text))
      continue
    seen.add(text)
    literal.push(text)
  }

  const chars = [
    ...new Set([
      ...literal,
      ...LETTERS,
      ...CAPITALS,
      ...DIGITS,
      ...SYMBOLS,
      ...OTHER,
    ]),
  ]
  const accepted = new Map<number, string[]>()
  let probes = 0

  return {
    probes: () => probes,
    pick(node, avoid) {
      const id = parsed.ids.get(node)!
      let found = accepted.get(id)
      if (!found) {
        const set = program.sets[id]!
        found = []
        for (const text of set.strings === null
          ? chars
          : [
              ...TEXTS,
              ...chars,
            ]) {
          if (probes === MAX_PROBES)
            break
          probes++
          if (set.hasText(text))
            found.push(text)
          if (found.length === MAX_ACCEPTED)
            break
        }
        accepted.set(id, found)
      }
      const fresh = found.filter(text => text !== avoid)
      const list = fresh.length === 0
        ? found
        : fresh
      return list.length === 0
        ? undefined
        : list[nextInt(rng, list.length)]
    },
  }
}
