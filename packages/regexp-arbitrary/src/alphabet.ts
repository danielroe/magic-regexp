import type { RegexpArbitraryOptions } from './options'

import { resolveOptions } from './options'

export const LETTERS = 'abcdefgxyzABCDEFGXYZ'
export const DIGITS = '0123456789'
export const NON_ASCII = ['é', 'ß', '日', 'Ω']
export const PUNCTUATION = [
  '!',
  '@',
  '#',
  '%',
  ':',
  ';',
  ',',
  '=',
  '<',
  '>',
  '~',
  '\'',
  '"',
  '`',
  '&',
  '-',
  '/',
]
export const LINE_TERMINATORS = ['\n', '\r', '\u2028', '\u2029']

/** A surrogate pair and the lone high surrogate it starts with. */
const ASTRAL = ['\u{1F600}', '\uD83D']
/** Characters that case-fold onto each other or onto ASCII letters. */
const CASE_FOLDING = [
  '\u017F',
  '\u212A',
  'ß',
  '\u1E9E',
  '\u0130',
  '\u0131',
]

/**
 * Characters a generated pattern can contain, plus the ones worth feeding back in when building
 * input strings: line terminators, a surrogate pair and a lone surrogate in unicode mode, and the
 * case folding exceptions under `i`.
 */
export function alphabet(options: RegexpArbitraryOptions = {}): string[] {
  const { features, flags } = resolveOptions(options)
  const unicode = (flags.includes('u') && features.has('flag-u')) || (flags.includes('v') && features.has('flag-v'))
  const characters = [
    ...LETTERS,
    ...DIGITS,
    '_',
    ' ',
    ...PUNCTUATION,
    ...NON_ASCII,
    ...LINE_TERMINATORS,
  ]

  if (unicode)
    characters.push(...ASTRAL)
  if (flags.includes('i') && features.has('flag-i'))
    characters.push(...CASE_FOLDING)

  return [
    ...new Set(characters),
  ]
}
