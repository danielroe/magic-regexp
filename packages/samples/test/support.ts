import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Samples, SamplesOptions } from '../src'

import { compile, createCoverage, exec, parse } from '@magic-regexp/engine'
import { expect } from 'vitest'
import { samples } from '../src'

/** Levenshtein distance, so that a near miss can be checked against the match it came from. */
export function distance(a: string, b: string): number {
  let previous: number[] = []
  for (let column = 0; column <= b.length; column++)
    previous.push(column)
  for (let row = 1; row <= a.length; row++) {
    const current: number[] = [row]
    for (let column = 1; column <= b.length; column++) {
      const replace = previous[column - 1]! + (a[row - 1] === b[column - 1]
        ? 0
        : 1)
      current.push(Math.min(previous[column]! + 1, current[column - 1]! + 1, replace))
    }
    previous = current
  }
  return previous[b.length]!
}

/** Whether the pattern matches `text` somewhere, checked by the interpreter. */
export function engineMatches(program: Program, text: string): boolean {
  return exec(program, text, { maxSteps: 100_000 }).status === 'match'
}

/** Whether the pattern matches `text` somewhere, checked by native `RegExp`. */
export function nativeMatches(source: string, flags: string, text: string): boolean {
  return new RegExp(source, flags).test(text)
}

/** Whether the interpreter needs so many steps on `text` that native `RegExp` should not be asked the same question. */
export function runaway(program: Program, text: string): boolean {
  return exec(program, text, { maxSteps: 5000 }).status === 'aborted'
}

/** The slots of the alternation a named group holds, as source text and hit count. */
export function alternativeHits(parsed: ParsedRegExp, program: Program, name: string, texts: readonly string[]): [string, number][] {
  const group = parsed.groups.find(group => group.name === name)!
  const coverage = createCoverage(program)
  for (const text of texts)
    coverage.exec(text)
  const unit = coverage.report().units.find(unit => unit.node === parsed.ids.get(group))!
  return unit.slots.map(slot => [
    parsed.source.slice(slot.start, slot.end),
    slot.hits,
  ])
}

/**
 * Checks everything a caller is promised about one `samples` call: the shape, the limits, the soundness of both lists under
 * both oracles, and that a second call gives the same lists back.
 */
export function check(source: string, flags = '', options: SamplesOptions = {}): Samples {
  const parsed = parse(source, flags)
  const program = compile(parsed)
  const result = samples(parsed, options)
  const limit = options.limit ?? 6
  const maxLength = options.maxLength ?? 64

  expect(result.matches.length, 'matches within the limit').toBeLessThanOrEqual(limit)
  expect(result.nearMisses.length, 'near misses within the limit').toBeLessThanOrEqual(limit)

  const texts = [
    ...result.matches,
    ...result.nearMisses,
  ].map(sample => sample.text)
  expect(new Set(texts).size, 'no repeated texts').toBe(texts.length)

  for (const sample of [
    ...result.matches,
    ...result.nearMisses,
  ]) {
    expect(sample.text.length, `${JSON.stringify(sample.text)} within maxLength`).toBeLessThanOrEqual(maxLength)
    expect(sample.reason.length, 'a reason').toBeGreaterThan(0)
    expect(sample.reason, 'a sentence, not a paragraph').not.toMatch(/\.$/)
    for (const node of sample.nodes) {
      expect(Number.isInteger(node), 'a node id').toBe(true)
      expect(node).toBeGreaterThanOrEqual(0)
      expect(node).toBeLessThan(parsed.nodes.length)
    }
  }

  for (const match of result.matches) {
    expect(engineMatches(program, match.text), `${JSON.stringify(match.text)} matches`).toBe(true)
    expect(nativeMatches(source, flags, match.text), `${JSON.stringify(match.text)} matches natively`).toBe(true)
  }

  for (const miss of result.nearMisses) {
    expect(engineMatches(program, miss.text), `${JSON.stringify(miss.text)} does not match`).toBe(false)
    expect(nativeMatches(source, flags, miss.text), `${JSON.stringify(miss.text)} does not match natively`).toBe(false)
    expect(
      result.matches.some(match => distance(match.text, miss.text) <= 2),
      `${JSON.stringify(miss.text)} is a small edit of a match`,
    ).toBe(true)
  }

  expect(samples(parsed, options), 'the same output twice').toEqual(result)
  return result
}
