import { parse } from '@magic-regexp/engine'
import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { layout, toSvg } from '../src'
import { checkDiagram } from './support/invariants'
import { problems } from './support/svg'

const RUNS = process.env.TOOLING_FUZZ_RUNS
  ? Number(process.env.TOOLING_FUZZ_RUNS)
  : 300

/** Milliseconds the fastest of a few calls takes: a sample the scheduler interrupted can only read too slow. */
function cost(run: () => void): number {
  let fastest = Infinity
  for (let attempt = 0; attempt < 3; attempt++) {
    const started = performance.now()
    run()
    fastest = Math.min(fastest, performance.now() - started)
  }
  return fastest
}

describe('every valid pattern', () => {
  it(`lays out and renders ${RUNS} patterns`, () => {
    let slowest = 0
    fc.assert(fc.property(regexpArbitrary(), ({ source, flags }) => {
      const parsed = parse(source, flags)
      slowest = Math.max(slowest, cost(() => layout(parsed)))

      const diagram = layout(parsed)
      checkDiagram(diagram, parsed)
      const svg = toSvg(diagram)
      expect(problems(svg)).toEqual([])
      expect(toSvg(diagram)).toBe(svg)
      expect(layout(parsed)).toEqual(diagram)
    }), { numRuns: RUNS })
    expect(slowest).toBeLessThan(5)
  }, 120_000)

  it('grows no faster than linearly with the atoms in a sequence', () => {
    const single = layout(parse(String.raw`\d`)).width
    let previous = 0
    for (let count = 1; count <= 50; count++) {
      const { width } = layout(parse(String.raw`\d`.repeat(count)))
      expect(width).toBeLessThanOrEqual(count * single)
      expect(width).toBeGreaterThan(previous)
      previous = width
    }
  })
})
