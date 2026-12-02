import type { AST } from '@eslint-community/regexpp'

const FLAG_WORDS = {
  d: 'also reports where each match starts and ends',
  g: 'finds every match in the text',
  i: 'ignoring case',
  m: 'letting ^ and $ match at line breaks',
  s: 'letting . match line breaks',
  u: 'treating the pattern as Unicode text',
  v: 'treating the pattern as Unicode text, with set operations in character classes',
  y: 'only matching at the position where the search starts',
} as const

const MODIFIER_WORDS = {
  ignoreCase: { add: 'ignoring case', remove: 'matching case' },
  multiline: {
    add: 'letting ^ and $ match at line breaks',
    remove: 'letting ^ and $ match only at the ends of the text',
  },
  dotAll: {
    add: 'letting . match line breaks',
    remove: 'letting . stop at line breaks',
  },
} as const

/** One line naming the flags the pattern carries, or `null` when it carries none. */
export function flagsLine(flags: AST.Flags): string | null {
  const present: (keyof typeof FLAG_WORDS)[] = []
  if (flags.hasIndices)
    present.push('d')
  if (flags.global)
    present.push('g')
  if (flags.ignoreCase)
    present.push('i')
  if (flags.multiline)
    present.push('m')
  if (flags.dotAll)
    present.push('s')
  if (flags.unicode)
    present.push('u')
  if (flags.unicodeSets)
    present.push('v')
  if (flags.sticky)
    present.push('y')
  if (present.length === 0)
    return null
  return present.map(flag => FLAG_WORDS[flag]).join(', ')
}

/** Words for what a `(?ims-ims:...)` group changes. */
export function modifierWords(modifiers: AST.Modifiers): string {
  const words: string[] = []
  for (const key of ['ignoreCase', 'multiline', 'dotAll'] as const) {
    if (modifiers.add[key])
      words.push(MODIFIER_WORDS[key].add)
    if (modifiers.remove?.[key])
      words.push(MODIFIER_WORDS[key].remove)
  }
  return words.join(' and ')
}
