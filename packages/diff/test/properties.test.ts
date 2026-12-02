import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { RegexpPattern } from '@magic-regexp/regexp-arbitrary'

import type { DiffResult } from '../src'

import { compile, exec, parse } from '@magic-regexp/engine'
import { alphabet, regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { diff } from '../src'
import { toAutomaton } from '../src/automaton'
import { DECIDING_STATES } from '../src/diff'
import { partitionOf } from '../src/search'

const runs = Number(process.env.TOOLING_FUZZ_RUNS ?? 300)
const long = Number(process.env.TOOLING_FUZZ_RUNS ?? 0) >= 10_000

interface Tally {
  pairs: number
  unknown: number
  reasons: Map<string, number>
  elapsed: number
  slowest: { ms: number, before: string, after: string }
}

function createTally(): Tally {
  return {
    pairs: 0,
    unknown: 0,
    reasons: new Map(),
    elapsed: 0,
    slowest: { ms: 0, before: '', after: '' },
  }
}

const programs = new WeakMap<ParsedRegExp, Program>()

function matchesWithEngine(parsed: ParsedRegExp, text: string): boolean {
  let program = programs.get(parsed)
  if (!program) {
    program = compile(parsed)
    programs.set(parsed, program)
  }
  return exec(program, text).status === 'match'
}

function matchesNatively(pattern: RegexpPattern, text: string): boolean {
  return new RegExp(pattern.source, pattern.flags).test(text)
}

/** Case folding exceptions, line terminators and the characters a pair of patterns can be expected to disagree on. */
function charactersFor(patterns: readonly RegexpPattern[]): string[] {
  const characters = new Set<string>(['a', 'b', '0', ' '])
  for (const pattern of patterns) {
    for (const character of alphabet({ regularSubset: true, flags: pattern.flags }))
      characters.add(character)
  }
  return [...characters]
}

function sampleStrings(characters: readonly string[], count: number): string[] {
  const texts: string[] = []
  let seed = 0x9E3779B9
  function next(): number {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return seed >>> 0
  }
  for (let index = 0; index < count; index++) {
    const length = next() % 7
    let text = ''
    for (let unit = 0; unit < length; unit++)
      text += characters[next() % characters.length]
    texts.push(text)
  }
  return texts
}

function shorterStrings(characters: readonly string[], length: number): string[] {
  let layer = ['']
  const out: string[] = []
  for (let size = 0; size < length; size++) {
    out.push(...layer)
    layer = layer.flatMap(prefix => characters.map(character => prefix + character))
  }
  return out
}

function checkShortest(before: RegexpPattern, after: RegexpPattern, text: string): void {
  const length = [...text].length
  if (length > 4)
    return
  const one = toAutomaton(parse(before.source, before.flags), DECIDING_STATES)
  const two = toAutomaton(parse(after.source, after.flags), DECIDING_STATES)
  if (!one || !two)
    return
  const partition = partitionOf(one, two, [])
  if (partition.points.length ** (length - 1) > 2000)
    return
  const first = new RegExp(before.source, before.flags)
  const second = new RegExp(after.source, after.flags)
  for (const shorter of shorterStrings(partition.points.map(point => String.fromCodePoint(point)), length)) {
    first.lastIndex = 0
    second.lastIndex = 0
    if (first.test(shorter) !== second.test(shorter))
      throw new Error(`/${before.source}/ and /${after.source}/ are told apart by the shorter "${shorter}"`)
  }
}

function record(tally: Tally, result: DiffResult, elapsed: number, before: RegexpPattern, after: RegexpPattern): void {
  tally.pairs++
  tally.elapsed += elapsed
  if (elapsed > tally.slowest.ms)
    tally.slowest = { ms: elapsed, before: before.source, after: after.source }
  if (result.kind === 'unknown') {
    tally.unknown++
    tally.reasons.set(result.reason, (tally.reasons.get(result.reason) ?? 0) + 1)
  }
}

function checkInfrastructure(tally: Tally, before: RegexpPattern, after: RegexpPattern): DiffResult {
  const first = parse(before.source, before.flags)
  const second = parse(after.source, after.flags)

  const started = performance.now()
  const result = diff(first, second)
  record(tally, result, performance.now() - started, before, after)

  expect(diff(first, second)).toEqual(result)
  const swapped = diff(second, first)
  expect(swapped.kind).toBe(result.kind)

  if (result.kind === 'different') {
    const named = result.matchedBy === 'before'
      ? before
      : after
    const unnamed = result.matchedBy === 'before'
      ? after
      : before
    expect(matchesNatively(named, result.text)).toBe(true)
    expect(matchesNatively(unnamed, result.text)).toBe(false)
    expect(matchesWithEngine(result.matchedBy === 'before'
      ? first
      : second, result.text)).toBe(true)
    expect(matchesWithEngine(result.matchedBy === 'before'
      ? second
      : first, result.text)).toBe(false)
    if (swapped.kind === 'different')
      expect(swapped.matchedBy).not.toBe(result.matchedBy)
  }

  return result
}

function summarise(tally: Tally): string {
  const reasons = [...tally.reasons].map(([reason, count]) => `${count} x ${reason}`).join('\n  ')
  return [
    `pairs ${tally.pairs}`,
    `unknown ${tally.unknown} (${((tally.unknown / tally.pairs) * 100).toFixed(1)}%)`,
    `reasons:\n  ${reasons}`,
    `mean ${(tally.elapsed / tally.pairs).toFixed(2)}ms`,
    `slowest ${tally.slowest.ms.toFixed(1)}ms /${tally.slowest.before}/ vs /${tally.slowest.after}/`,
  ].join('\n')
}

describe('pairs of regular patterns', () => {
  it('keeps every promise the diff makes', () => {
    const tally = createTally()
    const pattern = regexpArbitrary({ regularSubset: true })

    fc.assert(
      fc.property(pattern, pattern, (before, after) => {
        const result = checkInfrastructure(tally, before, after)

        if (result.kind === 'equivalent') {
          const first = parse(before.source, before.flags)
          const second = parse(after.source, after.flags)
          for (const text of sampleStrings(charactersFor([before, after]), 200))
            expect(matchesWithEngine(first, text)).toBe(matchesWithEngine(second, text))
        }

        if (result.kind === 'different')
          checkShortest(before, after, result.text)
      }),
      { numRuns: runs },
    )

    const summary = summarise(tally)
    if (long)
      console.warn(summary)
    expect(tally.elapsed / tally.pairs).toBeLessThan(20)
  }, 600_000)
})

describe('pairs of any valid pattern', () => {
  it('never throws and never reports a text that only one side matches wrongly', () => {
    const tally = createTally()
    const pattern = regexpArbitrary()

    fc.assert(
      fc.property(pattern, pattern, (before, after) => {
        checkInfrastructure(tally, before, after)
      }),
      { numRuns: runs },
    )

    if (long)
      console.warn(summarise(tally))
  }, 600_000)
})

describe('a pattern against itself', () => {
  it('is equivalent for every pattern the diff supports, whether or not the source has to be compared', () => {
    const tally = createTally()
    let compared = 0
    fc.assert(
      fc.property(regexpArbitrary({ regularSubset: true }), (pattern) => {
        const copy = parse(pattern.source, pattern.flags)
        expect(diff(parse(pattern.source, pattern.flags), copy)).toEqual({ kind: 'equivalent' })
        const written = parse(`(?:${pattern.source})`, pattern.flags)
        const result = diff(parse(pattern.source, pattern.flags), written)
        record(tally, result, 0, pattern, pattern)
        expect(result.kind).not.toBe('different')
        if (result.kind === 'equivalent')
          compared++
      }),
      { numRuns: runs },
    )
    expect(compared).toBeGreaterThan(runs / 2)
    if (long)
      console.warn(`self-comparisons: ${summarise(tally)}`)
  }, 600_000)
})
