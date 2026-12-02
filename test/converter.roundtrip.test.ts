import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { CONSTRUCT_EXAMPLES, UNSUPPORTED_CONSTRUCTS } from './fixtures/converter-unsupported'
import { checkRoundTrip, snapshot } from './utils/roundtrip'

const RUNS = Number(process.env.FC_RUNS) || 1000

describe('converter round trip', () => {
  it('reports a listed unsupported construct or rebuilds an equivalent pattern', { timeout: 60_000 }, () => {
    // `safe` keeps every repetition bounded, and both sides are compared on inputs of at most 64
    // characters, so no single comparison can run long.
    const arbitrary = regexpArbitrary({ depth: 3, safe: true })

    fc.assert(fc.property(arbitrary, (pattern) => {
      const label = `/${pattern.source}/${pattern.flags}`
      const outcome = checkRoundTrip(pattern.source, pattern.flags)

      if (outcome.kind === 'unsupported') {
        expect(UNSUPPORTED_CONSTRUCTS as readonly string[], `${label} reports ${outcome.construct}`).toContain(outcome.construct)
        return
      }

      expect(outcome, label).toEqual({ kind: 'equivalent' })
    }), { numRuns: RUNS })
  })
})

describe('round trip check', () => {
  it('accepts patterns the converter supports', () => {
    for (const [source, flags] of [
      ['a+', ''],
      ['[a-z]+', 'i'],
      ['(?<x>a)(b)\\k<x>', ''],
      ['a(?=b)c', 'd'],
      ['(a|b){2}', 'g'],
      ['((?:ab)+)', ''],
      ['[\\s\\S]', ''],
      ['[^]', ''],
      ['[\\[]', 'v'],
      ['[\\/]', 'v'],
      ['[a&]', 'v'],
      ['[[a-z]&&[aeiouy]]', 'v'],
      ['[[a-z]--[aeiou]]', 'v'],
      ['[a&&b]', 'v'],
      ['[[[a-z]&&[aeiouy]]--[y]]', 'v'],
      ['[^[a]&&[b]]', 'v'],
      ['[[a]]', 'v'],
      ['[a[bc]d]', 'v'],
      ['[\\q{abc|def}]', 'v'],
      ['[xyz\\q{abc|def}]', 'v'],
      ['\\p{RGI_Emoji}', 'v'],
      ['(?i:a)', ''],
      ['(?-i:a)', ''],
      ['(?im-s:ab)', ''],
      ['(?i:ab)+', ''],
      ['(?i:(a))', ''],
      ['(?s:.)*', ''],
      ['a(?i:b)c', ''],
    ])
      expect(checkRoundTrip(source, flags), `/${source}/${flags}`).toEqual({ kind: 'equivalent' })
  })

  it('compares captures and match indices, not just whether the pattern matches', () => {
    expect(snapshot(/(?:a)/, 'a')).not.toBe(snapshot(/(a)/, 'a'))
    expect(snapshot(/a/, 'a')).not.toBe(snapshot(/a/d, 'a'))
  })
})

describe('unsupported constructs', () => {
  for (const construct of UNSUPPORTED_CONSTRUCTS) {
    it(`still reports ${construct}`, () => {
      const example = CONSTRUCT_EXAMPLES[construct]
      expect(checkRoundTrip(example.source, example.flags)).toEqual({ kind: 'unsupported', construct })
    })
  }
})
