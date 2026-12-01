import { describe, expect, it } from 'vitest'
import { convert } from '../src/converter'

function constructOf(regex: RegExp): string {
  try {
    convert(regex)
  }
  catch (error) {
    return (error as { construct?: string }).construct ?? 'none'
  }
  throw new Error(`/${regex.source}/${regex.flags} converted without throwing`)
}

const cases: Array<{ source: string, flags?: string, construct: string }> = [
  { source: '[\\b]', construct: 'complex-character-class' },
  { source: '[\\f]', construct: 'complex-character-class' },
  { source: '[\\v]', construct: 'complex-character-class' },
  { source: '[\\cA]', construct: 'complex-character-class' },
  { source: '[\\t-z]', construct: 'complex-character-class' },
  { source: '[a\\t-z]', construct: 'complex-character-class' },
  { source: '(a)\\1', construct: 'backreference-number' },
  { source: '(a)|\\1', construct: 'backreference-number' },
  { source: '(?i:a)', construct: 'modifier' },
  { source: 'a^', construct: 'assertion-placement' },
  { source: '$a', construct: 'assertion-placement' },
  { source: '(?=a)b', construct: 'assertion-placement' },
  { source: 'a(?<=b)', construct: 'assertion-placement' },
  { source: '\\f', construct: 'meta-character-escape' },
  { source: '\\v', construct: 'meta-character-escape' },
  { source: '\\cA', construct: 'meta-character-escape' },
]

describe('unsupported constructs', () => {
  it.each(cases)('/$source/$flags is reported as $construct', ({ source, flags, construct }) => {
    expect(constructOf(new RegExp(source, flags))).toBe(construct)
  })
})
