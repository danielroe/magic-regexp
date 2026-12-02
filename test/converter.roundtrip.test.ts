import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { checkRoundTrip, compareRoundTrip, snapshot } from './utils/roundtrip'

const RUNS = Number(process.env.FC_RUNS) || 1000

describe('converter round trip', () => {
  it('rebuilds an equivalent pattern', {
    timeout: Math.max(60_000, RUNS * 10),
  }, () => {
    // `safe` keeps every repetition bounded, and both sides are compared on inputs of at most 64
    // characters, so no single comparison can run long.
    const arbitrary = regexpArbitrary({ depth: 3, safe: true })

    fc.assert(fc.property(arbitrary, (pattern) => {
      const label = `/${pattern.source}/${pattern.flags}`
      expect(checkRoundTrip(pattern.source, pattern.flags), label).toEqual({ kind: 'equivalent' })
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

  it('accepts a pattern whose rebuilt form disagrees only where the v8 modifier leak strikes', () => {
    expect(checkRoundTrip('(?m-i:a){0,0}\\d|(?:)[a-z]', 'iu')).toEqual({ kind: 'equivalent' })
  })

  it('reports a mismatch between patterns with modifier groups that restating does not explain', () => {
    expect(compareRoundTrip(/(?i:a)/, /(?i:b)/)).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('gives'),
    })
  })
})
