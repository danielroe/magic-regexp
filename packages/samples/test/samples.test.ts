import type { SamplesOptions } from '../src'

import { compile, createCoverage, exec, parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, samples } from '../src'
import { axes, plans } from '../src/plan'
import { createPool, MAX_LITERALS, MAX_PROBES } from '../src/pool'
import { createRng } from '../src/rng'
import { alternativeHits, check, distance } from './support'

/** A pattern of `sets` sets that accept none of the pool, followed by `literals` characters that no symbol in it matches. */
function longPattern(sets: number, literals: number): string {
  return '\\p{Script=Cherokee}'.repeat(sets) + Array.from({ length: literals }, (_, index) => `\\u${(0x2600 + index).toString(16)}`).join('')
}

const CASES: [source: string, flags?: string][] = [
  ['\\d+'],
  ['(?:cat|dog)'],
  ['a{2,4}'],
  ['a{0}'],
  ['(?:(?:a|b)c)+'],
  ['^\\w+$'],
  ['\\bfoo\\b'],
  ['\\d{4}-\\d{2}'],
  ['\\w+\\s\\w+'],
  ['[abc]+'],
  ['[^abc]+'],
  ['(?=\\d)\\w+'],
  ['(?!x)\\w+'],
  ['(?<=a)b'],
  ['(?<!a)b'],
  ['a(?=b)'],
  ['a(?=b)*'],
  ['(a)\\1'],
  ['(a)\\1+'],
  ['\\1(a)'],
  ['(?<x>a)\\k<x>'],
  ['(?<x>a)|(?<x>b)\\k<x>'],
  ['[\\q{ab|c}]', 'v'],
  ['[a&&[b-d]]', 'v'],
  ['[[a-z]--[aeiou]]', 'v'],
  ['\\p{L}+', 'u'],
  ['\\p{Basic_Emoji}', 'v'],
  ['(?i:ab)+'],
  ['.', 's'],
  ['^$', 'm'],
  ['[\\s\\S]'],
  ['\\S+'],
  ['\\W+'],
  ['\\D+'],
  ['\\s+'],
  ['\\w+'],
  ['\\n+'],
  ['(?:ab)+'],
  ['😀+'],
  ['[\\uD800-\\uDBFF]'],
  [''],
  ['a(?=b)c'],
  ['\\p{Script=Cherokee}', 'u'],
]

describe('the invariants hold for a pattern', () => {
  for (const [source, flags = ''] of CASES)
    it(`/${source}/${flags}`, { timeout: 30_000 }, () => void check(source, flags))
})

describe('the options', () => {
  it('defaults to six of each, seeds itself and keeps both', { timeout: 30_000 }, () => {
    const parsed = parse('(?<month>0\\d|10|11|12)-(?<day>0\\d|1\\d|30|31)')
    const result = samples(parsed)
    expect(result.matches).toHaveLength(6)
    expect(result.nearMisses).toHaveLength(6)
    expect(samples(parsed, { seed: DEFAULT_SEED })).toEqual(result)
  })

  it('takes a seed that changes the strings', { timeout: 30_000 }, () => {
    const parsed = parse('\\d{6}')
    expect(samples(parsed, { seed: 1 }).matches.map(match => match.text))
      .not
      .toEqual(samples(parsed, { seed: 2 }).matches.map(match => match.text))
  })

  it('returns nothing at all for a limit of zero', () => {
    expect(samples(parse('\\d+'), { limit: 0 })).toEqual({ matches: [], nearMisses: [] })
  })

  for (const limit of [1, 3, 10]) {
    it(`gives at most ${limit} of each`, { timeout: 30_000 }, () => {
      const result = samples(parse('\\d{4}-\\d{2}-\\d{2}'), { limit })
      expect(result.matches.length).toBeLessThanOrEqual(limit)
      expect(result.nearMisses.length).toBeLessThanOrEqual(limit)
      expect(result.matches.length).toBeGreaterThan(0)
    })
  }

  it('drops strings longer than maxLength', { timeout: 30_000 }, () => {
    expect(samples(parse('\\w{5}'), { maxLength: 3 })).toEqual({ matches: [], nearMisses: [] })
    const kept = samples(parse('\\w{5}'), { maxLength: 5 })
    expect(kept.matches.map(match => match.text.length)).toEqual([5])
  })

  it('keeps a near miss inside maxLength', { timeout: 30_000 }, () => {
    const result = check('\\d{3}', '', { maxLength: 3 })
    expect(result.nearMisses.map(miss => miss.text.length)).toEqual([2, 2])
  })

  it('gives up on a lookahead that does not fit', { timeout: 30_000 }, () => {
    expect(samples(parse('(?=abc)'), { maxLength: 2 })).toEqual({ matches: [], nearMisses: [] })
    expect(samples(parse('(?=abc)'), { maxLength: 3 }).matches.map(match => match.text)).toEqual(['abc'])
  })

  it('gives up on a huge repetition count instead of running it', { timeout: 30_000 }, () => {
    expect(samples(parse('(?:){4294967295}'))).toEqual({ matches: [], nearMisses: [] })
    expect(samples(parse('(?:abcdefgh|i){4294967295}'))).toEqual({ matches: [], nearMisses: [] })
  })

  it('stops building plans at the limit', { timeout: 30_000 }, () => {
    const wide = parse(`(?:${Array.from({ length: 200 }, (_, index) => `a${index}|`).join('')}z)`)
    expect(plans(axes(wide))).toHaveLength(48)
    expect(plans(axes(parse('(?:a|b)'.repeat(100))))).toHaveLength(48)
  })

  it('keeps the pool small however many characters a pattern names', { timeout: 30_000 }, () => {
    const source = longPattern(1, 1000)
    const parsed = parse(source, 'u')
    const pool = createPool(parsed, compile(parsed), createRng(DEFAULT_SEED))
    for (const node of parsed.nodes) {
      if (node.type === 'CharacterSet' || node.type === 'CharacterClass' || node.type === 'ExpressionCharacterClass')
        pool.pick(node)
    }
    expect(pool.probes()).toBeLessThanOrEqual(MAX_LITERALS + 200)
  })

  it('stops probing once the pool has spent its budget', { timeout: 30_000 }, () => {
    const parsed = parse(longPattern(1000, 1), 'u')
    const pool = createPool(parsed, compile(parsed), createRng(DEFAULT_SEED))
    for (const node of parsed.nodes) {
      if (node.type === 'CharacterSet' || node.type === 'CharacterClass' || node.type === 'ExpressionCharacterClass')
        pool.pick(node)
    }
    expect(pool.probes()).toBe(MAX_PROBES)
    expect(samples(parsed)).toEqual({ matches: [], nearMisses: [] })
  })

  it('rounds a fractional limit down', () => {
    expect(samples(parse('\\d+'), { limit: 1.5 }).matches).toHaveLength(1)
  })
})

describe('the matches', () => {
  it('takes every alternative of an alternation', { timeout: 30_000 }, () => {
    const options: SamplesOptions = { limit: 12 }
    const result = check('a|b|c|d|e|f|g|h|i|j|k|l', '', options)
    expect(result.matches.map(match => match.text)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
      'i',
      'j',
      'k',
      'l',
    ])
  })

  it('reaches every alternative and repetition count it has room for', { timeout: 30_000 }, () => {
    const parsed = parse('(?<month>0\\d|10|11|12)-\\d{2,4}')
    const program = compile(parsed)
    const result = samples(parsed, { limit: 8 })
    const coverage = createCoverage(program)
    for (const match of result.matches)
      coverage.exec(match.text)
    const report = coverage.report()
    const alternation = report.units.find(unit => unit.kind === 'alternation')!
    expect(alternation.slots.every(slot => slot.hits > 0)).toBe(true)
    const counts = report.units.filter(unit => unit.kind === 'quantifier' && unit.end === parsed.source.length)
    expect(counts[0]!.slots.filter(slot => slot.hits > 0).length).toBeGreaterThan(1)
  })

  it('builds a match under a lookahead and a lookbehind', { timeout: 30_000 }, () => {
    expect(samples(parse('(?=ab)ab')).matches.map(match => match.text)).toContain('ab')
    expect(samples(parse('ab(?<=ab)')).matches.map(match => match.text)).toContain('ab')
    expect(samples(parse('(?<=xy)z')).matches.map(match => match.text)).toContain('xyz')
  })

  it('gives a match the context a word boundary wants', { timeout: 30_000 }, () => {
    expect(samples(parse('a\\B')).matches.map(match => match.text)).toContain('aa')
  })

  it('gives every plan the context a word boundary wants', { timeout: 30_000 }, () => {
    expect(samples(parse('^a?c\\B')).matches.map(match => match.text)).toEqual(['aca', 'ca'])
  })

  it('offers the fewest repetitions, one more and the most', { timeout: 30_000 }, () => {
    const result = samples(parse('a{2,4}'))
    expect(result.matches.map(match => match.text).sort()).toEqual(['aa', 'aaa', 'aaaa'])
  })

  it('offers the row that skips an optional element', { timeout: 30_000 }, () => {
    expect(samples(parse('colou?r')).matches.map(match => match.text)).toEqual(['colour', 'color'])
    expect(samples(parse('ab*c')).matches.map(match => match.text)).toEqual(['abc', 'abbbc', 'ac'])
  })

  it('offers a character the pattern names outside ASCII', { timeout: 30_000 }, () => {
    expect(samples(parse('^[☃]?$')).matches.map(match => match.text)).toEqual(['☃', ''])
    expect(samples(parse('[\\u2603]')).matches.map(match => match.text)).toEqual(['☃'])
  })
})

describe('a pattern that offers no alternative', () => {
  it('says so in one sentence', { timeout: 30_000 }, () => {
    expect(samples(parse('\\d{4}')).matches[0]!.reason).toBe('matches the whole pattern')
  })
})

describe('the reasons and the nodes', () => {
  it('names the alternative a match takes', { timeout: 30_000 }, () => {
    const result = samples(parse('(?:cat|dog)-\\d{2,4}'))
    const chosen = result.matches.find(match => match.text === 'dog-42')
    expect(chosen).toEqual({
      text: 'dog-42',
      reason: 'takes the 2nd alternative',
      nodes: [2, 7, 8, 9, 10, 11, 12, 13],
    })
  })

  it('names a repetition count', { timeout: 30_000 }, () => {
    const reasons = samples(parse('(?:ab)+')).matches.map(match => match.reason)
    expect(reasons).toEqual([
      'matches the whole pattern',
      'repeats the group 4 times',
      'repeats the group once more than the minimum',
    ])
  })

  it('names what a near miss breaks, with the node it breaks', { timeout: 30_000 }, () => {
    const digits = samples(parse('\\d{3}')).nearMisses.map(miss => miss.reason)
    expect(digits).toEqual(['one digit short', 'one digit short'])
    expect(samples(parse('^$')).nearMisses).toEqual([
      {
        text: 'Z',
        reason: 'an extra letter',
        nodes: [3],
      },
      {
        text: '_',
        reason: 'an extra "_"',
        nodes: [3],
      },
    ])
  })

  it('names a replacement of two characters', { timeout: 30_000 }, () => {
    const reasons = samples(parse('a?b+')).nearMisses.map(miss => miss.reason)
    expect(reasons).toEqual([
      'one letter short',
      'two characters missing',
      '"." in place of a letter',
      'a letter in place of two characters',
      'a digit in place of two characters',
    ])
  })

  it('ignores a failure the match suffers too', { timeout: 30_000 }, () => {
    const miss = samples(parse('(?!)|ab')).nearMisses.find(miss => miss.text === 'b')
    expect(miss).toEqual({
      text: 'b',
      reason: 'one letter short',
      nodes: [5],
    })
  })

  it('names the atom that broke rather than the end of a repeat', { timeout: 30_000 }, () => {
    expect(samples(parse('^a*b$')).nearMisses.find(miss => miss.text === 'a')?.nodes).toEqual([5])
  })

  it('names the character an edit removed inside an optional group', { timeout: 30_000 }, () => {
    expect(samples(parse('^(?:ab)?c$')).nearMisses.find(miss => miss.text === 'bc')?.nodes).toEqual([6])
  })

  it('names the exercised atom when another alternative holds the same character', { timeout: 30_000 }, () => {
    expect(samples(parse('^(?:a(?!)|ab)$')).nearMisses.find(miss => miss.text === 'b')?.nodes).toEqual([9])
  })

  it('names a set that the edit emptied', { timeout: 30_000 }, () => {
    expect(samples(parse('^(?:[0]a)?b$')).nearMisses.find(miss => miss.text === 'ab')?.nodes).toEqual([6])
    expect(samples(parse('^\\d*[a-z]$')).nearMisses.find(miss => miss.text === 'x03e')?.nodes).toEqual([4])
  })

  it('does not claim an alternative the match does not take', { timeout: 30_000 }, () => {
    const farther = samples(parse('(?:a|ab)')).matches.find(match => match.text === 'ab')
    expect(farther?.reason).toBe('matches the whole pattern')
    expect(farther?.nodes).toEqual([2, 6, 7])
  })
})

describe('near misses', () => {
  it('breaks a different place in each match', { timeout: 30_000 }, () => {
    const result = samples(parse('\\d{4}-\\d{2}-\\d{2}'))
    expect(new Set(result.nearMisses.map(miss => miss.text)).size).toBe(result.nearMisses.length)
    expect(result.nearMisses.every(miss => result.matches.some(match => distance(match.text, miss.text) <= 2))).toBe(true)
  })

  it('offers none when every edit still matches', { timeout: 30_000 }, () => {
    expect(samples(parse('\\w*')).nearMisses).toEqual([])
  })

  it('leaves a call that runs out of steps out of both lists', { timeout: 30_000 }, () => {
    const parsed = parse('^(a*){26,26}b$')
    const program = compile(parsed)
    const result = samples(parsed)
    expect(result.matches.length).toBeGreaterThan(0)
    for (const miss of result.nearMisses)
      expect(exec(program, miss.text, { maxSteps: 20_000 }).status).toBe('no-match')
  })
})

describe('the date pattern', () => {
  it('reaches every alternative of the month and the day group', { timeout: 30_000 }, () => {
    const source = '(?<year>\\d{4})-(?<month>0\\d|10|11|12)-(?<day>0\\d|1\\d|2\\d|30|31)'
    const parsed = parse(source)
    const program = compile(parsed)
    const { matches } = samples(parsed)
    const texts = matches.map(match => match.text)
    const months = alternativeHits(parsed, program, 'month', texts)
    const days = alternativeHits(parsed, program, 'day', texts)
    expect(months).toHaveLength(4)
    expect(days).toHaveLength(5)
    expect(months.every(([, hits]) => hits > 0)).toBe(true)
    expect(days.every(([, hits]) => hits > 0)).toBe(true)
  })
})
