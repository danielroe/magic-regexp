import type { UnsupportedConstruct } from '../../src/converter'

export interface UnsupportedExample {
  source: string
  flags?: string
}

export const UNSUPPORTED_CONSTRUCTS = [
  'assertion-placement',
  'backreference-number',
  'class-set-operation',
  'class-string-disjunction',
  'complex-character-class',
  'lazy-quantifier',
  'meta-character-escape',
  'modifier',
  'unicode-property',
  'unicode-property-of-strings',
] as const satisfies readonly UnsupportedConstruct[]

export const CONSTRUCT_EXAMPLES: Record<(typeof UNSUPPORTED_CONSTRUCTS)[number], UnsupportedExample> = {
  'assertion-placement': { source: 'a^' },
  'backreference-number': { source: '(a)\\1' },
  'class-set-operation': { source: '[a&&b]', flags: 'v' },
  'class-string-disjunction': { source: '[\\q{ab|cd}]', flags: 'v' },
  'complex-character-class': { source: '[a\\d]' },
  'lazy-quantifier': { source: 'a+?' },
  'meta-character-escape': { source: '\\cA' },
  'modifier': { source: '(?i:a)' },
  'unicode-property': { source: '\\p{Letter}', flags: 'u' },
  'unicode-property-of-strings': { source: '\\p{RGI_Emoji}', flags: 'v' },
}
