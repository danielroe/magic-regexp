import type { UnsupportedConstruct } from '../../src/converter'

export interface UnsupportedExample {
  source: string
  flags?: string
}

export const CONSTRUCT_EXAMPLES: Record<UnsupportedConstruct, UnsupportedExample> = {
  'assertion-placement': { source: 'a^' },
  'backreference-number': { source: '(a)\\1' },
  'complex-character-class': { source: '[\\b]' },
  'meta-character-escape': { source: '\\cA' },
  'modifier': { source: '(?i:a)' },
}

export const UNSUPPORTED_CONSTRUCTS: readonly UnsupportedConstruct[] = Object.keys(CONSTRUCT_EXAMPLES) as UnsupportedConstruct[]
