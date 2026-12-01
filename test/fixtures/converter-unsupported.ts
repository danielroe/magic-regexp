import type { UnsupportedConstruct } from '../../src/converter'

export interface UnsupportedExample {
  source: string
  flags?: string
}

export const CONSTRUCT_EXAMPLES: Record<UnsupportedConstruct, UnsupportedExample> = {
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

export const UNSUPPORTED_CONSTRUCTS: readonly UnsupportedConstruct[] = Object.keys(CONSTRUCT_EXAMPLES) as UnsupportedConstruct[]
