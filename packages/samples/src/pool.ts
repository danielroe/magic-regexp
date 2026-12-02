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

export function createPool(parsed: ParsedRegExp, program: Program, rng: Rng): Pool {
  const literal: string[] = []
  for (const node of parsed.nodes) {
    if (node.type === 'Character') {
      const char = String.fromCodePoint(node.value)
      if (LETTERS.includes(char) || CAPITALS.includes(char) || DIGITS.includes(char))
        literal.push(char)
    }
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

  return {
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
