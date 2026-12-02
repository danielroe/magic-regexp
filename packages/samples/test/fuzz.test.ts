import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Samples } from '../src'

import { compile, exec, parse } from '@magic-regexp/engine'
import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { expectAgreement } from '../../engine/test/support/differential'
import { samples } from '../src'
import { distance, runaway } from './support'

const RUNS = Number(process.env.TOOLING_FUZZ_RUNS ?? 300)

/** Enough steps for every call `samples` makes, and for repeating its verdicts here. */
const BUDGET = 20_000

/** Checks everything a caller is promised about one `samples` call on a pattern it has never seen. */
function invariants(parsed: ParsedRegExp, program: Program, result: Samples): void {
  expect(result.matches.length).toBeLessThanOrEqual(6)
  expect(result.nearMisses.length).toBeLessThanOrEqual(6)

  const texts = [
    ...result.matches,
    ...result.nearMisses,
  ].map(sample => sample.text)
  expect(new Set(texts).size, 'no repeated texts').toBe(texts.length)

  for (const sample of [
    ...result.matches,
    ...result.nearMisses,
  ]) {
    expect(sample.text.length).toBeLessThanOrEqual(64)
    expect(sample.reason.length).toBeGreaterThan(0)
    for (const node of sample.nodes) {
      expect(Number.isInteger(node)).toBe(true)
      expect(node).toBeGreaterThanOrEqual(0)
      expect(node).toBeLessThan(parsed.nodes.length)
    }
  }

  for (const match of result.matches)
    expect(exec(program, match.text, { maxSteps: BUDGET }).status, JSON.stringify(match.text)).toBe('match')
  for (const miss of result.nearMisses) {
    expect(exec(program, miss.text, { maxSteps: BUDGET }).status, JSON.stringify(miss.text)).toBe('no-match')
    expect(result.matches.some(match => distance(match.text, miss.text) <= 2)).toBe(true)
  }

  for (const match of result.matches) {
    if (!runaway(program, match.text))
      expect(expectAgreement(program, match.text, 0, BUDGET), JSON.stringify(match.text)).toBe(true)
  }
  for (const miss of result.nearMisses) {
    if (!runaway(program, miss.text))
      expect(expectAgreement(program, miss.text, 0, BUDGET), JSON.stringify(miss.text)).toBe(true)
  }
}

describe('over generated patterns', () => {
  it('never throws, and keeps every invariant with every feature on', { timeout: 1_800_000 }, () => {
    let matched = 0
    let total = 0
    let spent = 0
    fc.assert(fc.property(regexpArbitrary(), (pattern) => {
      total++
      const parsed = parse(pattern.source, pattern.flags)
      const program = compile(parsed)
      const start = performance.now()
      const result = samples(parsed)
      spent += performance.now() - start
      if (result.matches.length > 0)
        matched++
      invariants(parsed, program, result)
      if (total % 10 === 0)
        expect(samples(parsed)).toEqual(result)
    }), { numRuns: RUNS })

    const each = spent / total
    // eslint-disable-next-line no-console
    console.log(`every feature on: ${matched}/${total} patterns get a match (${((matched / total) * 100).toFixed(2)}%), ${each.toFixed(2)} ms per pattern`)
    expect(each).toBeLessThan(20)
  })

  it('gets a match for at least 95% of patterns without lookarounds or backreferences', { timeout: 1_800_000 }, () => {
    let matched = 0
    let total = 0
    fc.assert(fc.property(regexpArbitrary({ lookaround: false, backreferences: false }), (pattern) => {
      total++
      const parsed = parse(pattern.source, pattern.flags)
      const program = compile(parsed)
      const result = samples(parsed)
      if (result.matches.length > 0)
        matched++
      invariants(parsed, program, result)
    }), { numRuns: RUNS })

    const rate = matched / total
    // eslint-disable-next-line no-console
    console.log(`lookarounds and backreferences off: ${matched}/${total} patterns get a match (${(rate * 100).toFixed(2)}%)`)
    expect(rate).toBeGreaterThanOrEqual(0.95)
  })
})
