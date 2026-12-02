import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Samples } from '../src'

import { compile, exec, parse } from '@magic-regexp/engine'
import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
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
      expectNative(parsed, match.text, true)
  }
  for (const miss of result.nearMisses) {
    if (!runaway(program, miss.text))
      expectNative(parsed, miss.text, false)
  }
}

/**
 * Whether native `RegExp` agrees that `text` matches, excusing the disagreements between the V8 in this runtime and the
 * specification: V8 before 15.4 leaks the flags of a modifier group to atoms outside it, so an atom can get an `i` that
 * is not in effect, and no query to the pattern as written avoids that; and V8 before 15.7 gives up a whole match attempt
 * where it should backtrack out of an unbounded lazy quantifier, which the pattern with a bound above any count the text
 * can reach does not do.
 */
function expectNative(parsed: ParsedRegExp, text: string, expected: boolean): void {
  if (parsed.features.has('modifiers'))
    return
  const flags = parsed.flags.raw
  const found = nativeMatches(parsed.source, flags, text)
  if (found === expected)
    return
  const bounded = boundLazy(parsed, text.length)
  if (bounded !== parsed.source && nativeMatches(bounded, flags, text) === expected)
    return
  expect(found, JSON.stringify(text)).toBe(expected)
}

/** Whether native `RegExp` finds a match the way `RegExpBuiltinExec` searches, one sticky attempt per code point start. */
function nativeMatches(source: string, flags: string, text: string): boolean {
  const sticky = flags.includes('y')
  const wide = flags.includes('u') || flags.includes('v')
  const attempt = new RegExp(source, `${flags.replace(/[gy]/g, '')}y`)
  for (let at = 0; at <= text.length; at += wide && (text.codePointAt(at) ?? 0) > 0xFFFF
    ? 2
    : 1) {
    attempt.lastIndex = at
    if (attempt.test(text))
      return true
    if (sticky)
      break
  }
  return false
}

/** The pattern with an upper bound on every unbounded lazy quantifier. */
function boundLazy(parsed: ParsedRegExp, length: number): string {
  const quantifiers = parsed.nodes
    .filter((node): node is AST.Quantifier => node.type === 'Quantifier' && !node.greedy && node.max === Infinity)
    .sort((a, b) => b.end - a.end)
  let { source } = parsed
  for (const node of quantifiers)
    source = `${source.slice(0, node.element.end)}{${node.min},${node.min + length + 1}}?${source.slice(node.end)}`
  return source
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
