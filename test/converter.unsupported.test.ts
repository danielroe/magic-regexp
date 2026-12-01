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
  { source: '[\\t-z]', construct: 'complex-character-class' },
  { source: '[a\\t-z]', construct: 'complex-character-class' },
  { source: '[[a]]', flags: 'v', construct: 'complex-character-class' },
  { source: '(a)\\1', construct: 'backreference-number' },
  { source: '(a)|\\1', construct: 'backreference-number' },
  { source: '\\p{Letter}', flags: 'u', construct: 'unicode-property' },
  { source: '[\\p{Letter}]', flags: 'u', construct: 'unicode-property' },
  { source: '[[\\p{Letter}]]', flags: 'v', construct: 'unicode-property' },
  { source: '\\p{RGI_Emoji}', flags: 'v', construct: 'unicode-property-of-strings' },
  { source: '[a&&b]', flags: 'v', construct: 'class-set-operation' },
  { source: '[a--b]', flags: 'v', construct: 'class-set-operation' },
  { source: '[[a&&b]]', flags: 'v', construct: 'class-set-operation' },
  { source: '[\\q{ab|cd}]', flags: 'v', construct: 'class-string-disjunction' },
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
