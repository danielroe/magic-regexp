import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { analyse } from '../src/index'

/** The reason with the quoted parts blanked, so a period inside a quote does not look like a second sentence. */
function sentence(reason: string): string {
  return reason.replace(/`[^`]*`/g, '`x`')
}

interface UnsafeCase {
  source: string
  cause: 'backtracking' | 'retries'
  growth: 'exponential' | 'polynomial'
  degree?: number
  node: number
  nodeText: string
  short: string
  reason: string
}

const unsafeCases: UnsafeCase[] = [
  {
    source: '(a+)+b',
    cause: 'backtracking',
    growth: 'exponential',
    node: 2,
    nodeText: '(a+)+',
    short: 'aaaa',
    reason: '`(a+)+` repeats a repeat, so the work for a run of `a+` with no `b` after it roughly doubles the work with each extra character.',
  },
  {
    source: '^(a+)+$',
    cause: 'backtracking',
    growth: 'exponential',
    node: 3,
    nodeText: '(a+)+',
    short: 'aaaa!',
    reason: '`(a+)+` repeats a repeat, so the work for a run of `a+` with nothing the rest of the pattern accepts after it roughly doubles the work with each extra character.',
  },
  {
    source: '(a|a)*b',
    cause: 'backtracking',
    growth: 'exponential',
    node: 2,
    nodeText: '(a|a)*',
    short: 'aaaa',
    reason: '`(a|a)*` repeats a group whose branches can match the same text, so the work for a run of `(a|a)` with no `b` after it roughly doubles the work with each extra character.',
  },
  {
    source: '(a|aa)+b',
    cause: 'backtracking',
    growth: 'exponential',
    node: 2,
    nodeText: '(a|aa)+',
    short: 'aaaa',
    reason: '`(a|aa)+` repeats a group whose branches can match the same text, so the work for a run of `(a|aa)` with no `b` after it roughly doubles the work with each extra character.',
  },
  {
    source: '^(\\w+\\s?)*$',
    cause: 'backtracking',
    growth: 'exponential',
    node: 3,
    nodeText: '(\\w+\\s?)*',
    short: 'aaaa!',
    reason: '`(\\w+\\s?)*` repeats a repeat, so the work for a run of `\\w+` with nothing the rest of the pattern accepts after it roughly doubles the work with each extra character.',
  },
  {
    source: '(\\d+)*x',
    cause: 'backtracking',
    growth: 'exponential',
    node: 2,
    nodeText: '(\\d+)*',
    short: '0000',
    reason: '`(\\d+)*` repeats a repeat, so the work for a run of `\\d+` with no `x` after it roughly doubles the work with each extra character.',
  },
  {
    source: '^(([a-z])+.)+[A-Z]([a-z])+$',
    cause: 'backtracking',
    growth: 'exponential',
    node: 3,
    nodeText: '(([a-z])+.)+',
    short: 'aaaaaaaa!',
    reason: '`(([a-z])+.)+` repeats a repeat, so the work for a run of `(([a-z])+.)` with nothing the rest of the pattern accepts after it roughly doubles the work with each extra character.',
  },
  {
    source: '.*.*=.*',
    cause: 'backtracking',
    growth: 'polynomial',
    degree: 3,
    node: 2,
    nodeText: '.*',
    short: 'aaaa!',
    reason: '`.*.*` lets two repeats share the same characters, so the work for a run of `.` with nothing the rest of the pattern accepts after it grows with the cube of its length.',
  },
  {
    source: '\\s*\\s*x',
    cause: 'backtracking',
    growth: 'polynomial',
    degree: 3,
    node: 2,
    nodeText: '\\s*',
    short: '    \n',
    reason: '`\\s*\\s*` lets two repeats share the same characters, so the work for a run of `\\s` with nothing the rest of the pattern accepts after it grows with the cube of its length.',
  },
  {
    source: '^[\\w.]+\\.[\\w.]+$',
    cause: 'backtracking',
    growth: 'polynomial',
    degree: 2,
    node: 3,
    nodeText: '[\\w.]+',
    short: '....!',
    reason: '`[\\w.]+\\.[\\w.]+` lets two repeats share the same characters, so the work for a run of `[\\w.]` with nothing the rest of the pattern accepts after it grows with the square of its length.',
  },
  {
    source: '^\\d+\\.?\\d+$',
    cause: 'backtracking',
    growth: 'polynomial',
    degree: 2,
    node: 3,
    nodeText: '\\d+',
    short: '0000!',
    reason: '`\\d+\\.?\\d+` lets two repeats share the same characters, so the work for a run of `\\d` with nothing the rest of the pattern accepts after it grows with the square of its length.',
  },
  {
    source: '^[a-z]+\\d*[a-z]+$',
    cause: 'backtracking',
    growth: 'polynomial',
    degree: 2,
    node: 3,
    nodeText: '[a-z]+',
    short: 'aaaa!',
    reason: '`[a-z]+\\d*[a-z]+` lets two repeats share the same characters, so the work for a run of `[a-z]` with nothing the rest of the pattern accepts after it grows with the square of its length.',
  },
  {
    source: '\\s+$',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: '\\s+',
    short: '    !',
    reason: '`\\s+` is tried again from every later position, so a run of `\\s` with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.',
  },
  {
    source: 'a+b',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: 'a+',
    short: 'aaaa!',
    reason: '`a+` is tried again from every later position, so a run of `a` with no `b` after it takes about four times as long each time it doubles.',
  },
  {
    source: '[a-z]+@[a-z]+\\.com',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: '[a-z]+',
    short: 'aaaa!',
    reason: '`[a-z]+` is tried again from every later position, so a run of `[a-z]` with no `@` after it takes about four times as long each time it doubles.',
  },
  {
    source: '(?:a|b)*c',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: '(?:a|b)*',
    short: 'aaaa!',
    reason: '`(?:a|b)*` is tried again from every later position, so a run of `(?:a|b)` with no `c` after it takes about four times as long each time it doubles.',
  },
  {
    source: '\\d+\\.\\d+',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: '\\d+',
    short: '0000!',
    reason: '`\\d+` is tried again from every later position, so a run of `\\d` with no `\\.` after it takes about four times as long each time it doubles.',
  },
  {
    source: 'a+ab',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: 'a+',
    short: 'aaaa!',
    reason: '`a+` is tried again from every later position, so a run of `a` with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.',
  },
  {
    source: 'a+(?:a+)b',
    cause: 'backtracking',
    growth: 'polynomial',
    degree: 3,
    node: 2,
    nodeText: 'a+',
    short: 'aaaa!',
    reason: '`a+` is tried again from every later position, and one attempt at a run of `a` with nothing the rest of the pattern accepts after it already grows faster than the run, so the whole call takes about eight times as long each time it doubles.',
  },
  {
    source: '[ab]+b',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 2,
    nodeText: '[ab]+',
    short: 'aaaa!',
    reason: '`[ab]+` is tried again from every later position, so a run of `[ab]` with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.',
  },
]

const safeCases = [
  '^[a-z]+\\.[0-9]+$',
  '^[a-z]+@[a-z]+$',
  '^\\d{1,3}(?:\\.\\d{1,3}){3}$',
  '^(a{0,100})+$',
  '(a+)+',
  '^\\s+$',
  '(ab)+',
  'a{1,5}b',
  '\\bfoo\\b',
  '(?=a+)b',
  '(?<=a+)b',
  '(?!a+)b',
  '(?<!a+)b',
]

const exampleCases: UnsafeCase[] = [
  {
    source: '(?<localPart>(?:[a-zA-Z]|\\d|-|\\.|_|\\+)+)@(?<domain>(?:[a-zA-Z]|\\d|-|\\.)+)\\.(?<tld>[a-zA-Z]+)',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 4,
    nodeText: '(?:[a-zA-Z]|\\d|-|\\.|_|\\+)+',
    short: 'aaaa!',
    reason: '`(?:[a-zA-Z]|\\d|-|\\.|_|\\+)+` is tried again from every later position, so a run of `(?:[a-zA-Z]|\\d|-|\\.|_|\\+)` with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.',
  },
  {
    source: '(?<major>\\d+)\\.(?<minor>\\d+)\\.(?<patch>\\d+)-?(?<prerelease>(?:\\d|(?:[a-zA-Z]|-|\\.))+)?\\+?(?<build>(?:\\d|(?:[a-zA-Z]|-|\\.))+)?',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 4,
    nodeText: '\\d+',
    short: '0000!',
    reason: '`\\d+` is tried again from every later position, so a run of `\\d` with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.',
  },
  {
    source: '(?<schema>[a-zA-Z](?:[a-zA-Z]|\\d|\\+|-|\\.)+):\\/\\/(?<authority>(?:(?<userinfo>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|"|\\*|\\+|,|;|=|:|%)+)@)?(?<host>(?:[a-zA-Z]|\\d|-|\\.)+)(?::(?<port>\\d+))?)(?<path>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|\'|\\(|\\)|\\*|\\+|,|;|=|:|@|%|\\/)+)?(?:\\?(?<query>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|\'|\\(|\\)|\\*|\\+|,|;|=|:|@|%|\\/|\\?)+))?(?:#(?<fragment>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|\'|\\(|\\)|\\*|\\+|,|;|=|:|@|%|\\/|\\?)+))?',
    cause: 'retries',
    growth: 'polynomial',
    degree: 2,
    node: 11,
    nodeText: '(?:[a-zA-Z]|\\d|\\+|-|\\.)+',
    short: 'baaaa!',
    reason: '`(?:[a-zA-Z]|\\d|\\+|-|\\.)+` is tried again from every later position, so a run of `(?:[a-zA-Z]|\\d|\\+|-|\\.)` with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.',
  },
]

const safeExampleCases = [
  '(?<year>\\d{4})-(?<month>0\\d|10|11|12)-(?<day>0\\d|1\\d|2\\d|30|31)',
  '(?<hour>0\\d|1(?:0|1|2)):(?<minute>0\\d|1\\d|2\\d|3\\d|4\\d|5\\d) (?<dayPart>AM|PM)',
]

const reported = [
  ...unsafeCases,
  ...exampleCases,
]

describe('analyse', () => {
  it.each(reported)('reports $source', ({ source, cause, growth, degree, node, nodeText, short, reason }) => {
    const parsed = parse(source)
    const report = analyse(parsed)

    expect(report.unsafe).toBe(true)
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.growth).toBe(growth)
    expect(report.growth === 'polynomial'
      ? report.degree
      : undefined).toBe(degree)
    expect(report.cause).toBe(cause)
    expect(report.node).toBe(node)
    expect(source.slice(parsed.nodes[node]!.start, parsed.nodes[node]!.end)).toBe(nodeText)
    expect(report.short.text).toBe(short)
    expect(report.reason).toBe(reason)
    expect(sentence(report.reason)).toMatch(/^[^.!?]*\.$/)
  })

  it.each(reported)('keeps the probes of $source consistent', ({ source }) => {
    const parsed = parse(source)
    const report = analyse(parsed)
    if (!report.unsafe)
      throw new Error('expected an unsafe report')

    const total = report.short.stepsByPosition.reduce((sum, count) => sum + count, 0)
    expect(total).toBe(report.short.steps)
    expect(report.short.steps).toBeGreaterThan(0)
    expect(report.short.text.length).toBeLessThanOrEqual(16)
    expect(report.long.text.length).toBeLessThanOrEqual(64)
    expect(report.long.text.length).toBeGreaterThan(report.short.text.length)
    expect(report.long.aborted || report.long.steps >= 10 * report.short.steps).toBe(true)
    expect(report.short.stepsByPosition).toHaveLength(report.short.text.length + 1)
  })

  it.each([
    ...safeCases,
    ...safeExampleCases,
  ])('reports %s as safe', (source) => {
    expect(analyse(parse(source))).toEqual({ unsafe: false })
  })

  it('reports a sticky search as safe', () => {
    expect(analyse(parse('a+b', 'y'))).toEqual({ unsafe: false })
  })

  it('reports a part it cannot quote without quoting it', () => {
    const report = analyse(parse('`+b'))
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.cause).toBe('retries')
    expect(report.node).toBe(2)
    expect(report.reason).toBe('This part of the pattern is tried again from every later position, so a run of the characters it repeats with nothing the rest of the pattern accepts after it takes about four times as long each time it doubles.')
  })

  it('is deterministic', () => {
    const parsed = parse('(a+)+b')
    const first = analyse(parsed)
    const second = analyse(parsed)
    expect(second).toEqual(first)
    if (!first.unsafe || !second.unsafe)
      throw new Error('expected an unsafe report')
    expect([...second.short.stepsByPosition]).toEqual([...first.short.stepsByPosition])
  })

  it('quotes only parts of the source', () => {
    for (const { source } of reported) {
      const report = analyse(parse(source))
      if (!report.unsafe)
        throw new Error('expected an unsafe report')
      for (const match of report.reason.matchAll(/`([^`]*)`/g))
        expect(source).toContain(match[1])
    }
  })
})

describe('options', () => {
  it('rejects a non-positive step budget', () => {
    expect(() => analyse(parse('a+'), { maxSteps: 0 })).toThrow(RangeError)
    expect(() => analyse(parse('a+'), { maxSteps: 1.5 })).toThrow(RangeError)
  })

  it('rejects a non-positive length budget', () => {
    expect(() => analyse(parse('a+'), { maxLength: 0 })).toThrow(RangeError)
    expect(() => analyse(parse('a+'), { maxLength: 2.5 })).toThrow(RangeError)
  })

  it('accepts a length budget far beyond any useful attack', () => {
    const report = analyse(parse('(?:a{1000000})+b'), { maxLength: 1_000_000 })
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.cause).toBe('retries')
  })

  it('keeps the attack strings within a shorter length budget', () => {
    const report = analyse(parse('(a+)+b'), { maxLength: 32 })
    if (!report.unsafe)
      throw new Error('expected an unsafe report')
    expect(report.long.text.length).toBeLessThanOrEqual(32)
    expect(report.short.text.length).toBeLessThanOrEqual(16)
  })

  it('refuses to report what it cannot evidence within a tiny budget', () => {
    expect(analyse(parse('(a+)+b'), { maxLength: 1 })).toEqual({ unsafe: false })
    expect(analyse(parse('(a+)+b'), { maxLength: 6 })).toEqual({ unsafe: false })
  })

  it('says nothing when even the smallest probe runs out of budget', () => {
    expect(analyse(parse('(a+)+b'), { maxSteps: 8 })).toEqual({ unsafe: false })
    expect(analyse(parse('a+'), { maxSteps: 1 })).toEqual({ unsafe: false })
  })

  it('reports a fixed cost that fills the step budget as safe', () => {
    expect(analyse(parse('(?=(?:a?){1000000})a+'))).toEqual({ unsafe: false })
  })

  it('says nothing when the short attack alone runs out of budget', () => {
    expect(analyse(parse('.*.*=.*'), { maxSteps: 238 })).toEqual({ unsafe: false })
  })

  it('says nothing when the step budget is too small to tell', () => {
    expect(analyse(parse('(a+)+b'), { maxSteps: 200 })).toEqual({ unsafe: false })
  })
})
