import type { CoverageReport } from '../src'

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, parse, supportedFeatures, trace, UnsupportedError } from '../src'
import { coverageExamples } from './fixtures/coverage'
import { inputArbitrary, patternArbitrary } from './support/patterns'

function slotHits(report: CoverageReport): Record<string, number> {
  const hits: Record<string, number> = {}
  for (const unit of report.units) {
    for (const slot of unit.slots) {
      const key = `${slot.kind}@${slot.start}-${slot.end}`
      expect(hits, `slot ${key} is reported once`).not.toHaveProperty(key)
      hits[key] = slot.hits
    }
  }
  return hits
}

describe('coverage examples', () => {
  for (const { name, source, flags, inputs, execs, slots } of coverageExamples) {
    it(`${name}: /${source}/${flags}`, (context) => {
      const parsed = parse(source, flags)
      if (![...parsed.features].every(feature => supportedFeatures.has(feature))) {
        expect(() => compile(parsed)).toThrow(UnsupportedError)
        return context.skip()
      }
      const program = compile(parsed)
      const live = createCoverage(program)
      const replayed = createCoverage(program)
      for (const call of inputs) {
        const [input, lastIndex] = typeof call === 'string'
          ? [call, 0]
          : call
        live.exec(input, { lastIndex })
        replayed.add(trace(program, input, { lastIndex }))
      }

      const report = live.report()
      expect(slotHits(report)).toEqual(slots)
      expect(report.execs).toEqual(execs)
      expect(replayed.report()).toEqual(report)
    })
  }
})

describe('coverage report', () => {
  function report(source: string, inputs: string[], flags = '') {
    const coverage = createCoverage(compile(parse(source, flags)))
    for (const input of inputs)
      coverage.exec(input)
    return coverage.report()
  }

  it('lists units in source order with their node, span and slots', () => {
    expect(report('ab|c*', ['ab']).units).toEqual([
      {
        kind: 'alternation',
        node: 0,
        start: 0,
        end: 5,
        slots: [
          {
            kind: 'alternative',
            node: 1,
            start: 0,
            end: 2,
            hits: 1,
          },
          {
            kind: 'alternative',
            node: 4,
            start: 3,
            end: 5,
            hits: 0,
          },
        ],
      },
      {
        kind: 'literal',
        node: 2,
        start: 0,
        end: 2,
        slots: [
          {
            kind: 'matched',
            node: 2,
            start: 0,
            end: 2,
            hits: 1,
          },
          {
            kind: 'rejected',
            node: 2,
            start: 0,
            end: 2,
            hits: 0,
          },
        ],
      },
      {
        kind: 'quantifier',
        node: 5,
        start: 3,
        end: 5,
        slots: [
          {
            kind: 'zero',
            node: 5,
            start: 3,
            end: 5,
            range: [0, 0],
            hits: 0,
          },
          {
            kind: 'one',
            node: 5,
            start: 3,
            end: 5,
            range: [1, 1],
            hits: 0,
          },
          {
            kind: 'many',
            node: 5,
            start: 3,
            end: 5,
            range: [2, Infinity],
            hits: 0,
          },
        ],
      },
      {
        kind: 'literal',
        node: 6,
        start: 3,
        end: 4,
        slots: [
          {
            kind: 'matched',
            node: 6,
            start: 3,
            end: 4,
            hits: 0,
          },
        ],
      },
    ])
  })

  it('tallies matching slots and rejection slots separately', () => {
    expect(report('ab|c*', ['ab'])).toMatchObject({
      match: { covered: 2, total: 7 },
      rejection: { covered: 0, total: 1 },
    })
  })

  it.each([
    [
      'a*',
      ['zero 0-0', 'one 1-1', 'many 2-Infinity'],
    ],
    [
      'a+',
      ['one 1-1', 'many 2-Infinity'],
    ],
    [
      'a?',
      ['zero 0-0', 'one 1-1'],
    ],
    [
      'a{0}',
      ['zero 0-0'],
    ],
    [
      'a{1}',
      ['one 1-1'],
    ],
    [
      'a{3}',
      ['min 3-3'],
    ],
    [
      'a{0,2}',
      ['zero 0-0', 'one 1-1', 'max 2-2'],
    ],
    [
      'a{1,2}',
      ['one 1-1', 'max 2-2'],
    ],
    [
      'a{0,5}',
      [
        'zero 0-0',
        'one 1-1',
        'max 5-5',
        'many 2-4',
      ],
    ],
    [
      'a{2,3}',
      ['min 2-2', 'max 3-3'],
    ],
    [
      'a{2,5}',
      ['min 2-2', 'max 5-5', 'many 3-4'],
    ],
    [
      'a{2,}',
      ['min 2-2', 'many 3-Infinity'],
    ],
    [
      'a{5,}',
      ['min 5-5', 'many 6-Infinity'],
    ],
  ])('splits the iteration counts of %s into slots that do not overlap', (source, expected) => {
    const quantifier = report(source, []).units.find(unit => unit.kind === 'quantifier')!
    expect(quantifier.slots.map(slot => `${slot.kind} ${slot.range!.join('-')}`)).toEqual(expected)
  })

  it.each([
    [
      'a*b',
      ['b'],
    ],
    [
      '(?:a)*b',
      ['b'],
    ],
    [
      '(?:a+c)*b',
      ['c', 'b'],
    ],
    [
      '(?:ab)*c',
      ['ab', 'c'],
    ],
    [
      '(?:a?b)*c',
      ['b', 'c'],
    ],
    [
      '(?:(?:)a)?b',
      ['b'],
    ],
    [
      '(?:a|b)?c',
      ['c'],
    ],
    [
      '(?:a{2})*b',
      ['a', 'b'],
    ],
    [
      '(?:(?:){2}a)*b',
      ['b'],
    ],
    [
      '(?:a{0}b)*c',
      ['c'],
    ],
    [
      'a+b',
      ['a', 'b'],
    ],
    [
      '(?:a*b)+c',
      ['b', 'c'],
    ],
  ])('gives no rejection slot in %s to a literal that can only fail where an optional iteration starts', (source, expected) => {
    const rejectable = report(source, []).units.filter(unit => unit.slots.some(slot => slot.kind === 'rejected'))
    expect(rejectable.map(unit => source.slice(unit.start, unit.end))).toEqual(expected)
  })

  it('has a rejection slot for every element a failed call can be attributed to, lookarounds aside', { timeout: 20_000 }, () => {
    const features = new Set([...supportedFeatures].filter(feature => feature !== 'lookahead' && feature !== 'lookbehind'))
    fc.assert(fc.property(patternArbitrary(features), inputArbitrary(), ({ source, flags }, input) => {
      const program = compile(parse(source, flags))
      const recorded = trace(program, input, { maxSteps: 20_000, maxEvents: 20_001 })
      if (recorded.status !== 'no-match')
        return

      let start = 0
      let furthest = -1
      let nodes = new Set<number>()
      for (let index = 0; index < recorded.length; index++) {
        const event = eventAt(recorded, index)
        if (event.kind === 'attempt')
          start = event.pos
        if (event.kind !== 'fail' || event.reason === 'empty' || event.optional)
          continue
        if (event.pos - start > furthest) {
          furthest = event.pos - start
          nodes = new Set()
        }
        if (event.pos - start === furthest)
          nodes.add(event.node)
      }

      const coverage = createCoverage(program)
      coverage.add(recorded)
      const rejected = coverage.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'rejected')
      const expected = new Set([...nodes].map((node) => {
        const { start, end } = program.parsed.nodes[node]!
        return rejected.find(slot => slot.start <= start && end <= slot.end)
      }))
      expect(expected).not.toContain(undefined)
      expect(new Set(rejected.filter(slot => slot.hits > 0))).toEqual(expected)
    }), { seed: 1, numRuns: 3000 })
  })

  it('counts a failed global call as a rejection when its `lastIndex` reads as 0', () => {
    const program = compile(parse('ab', 'g'))
    const live = createCoverage(program)
    live.exec('b', { lastIndex: 0.5 })
    expect(slotHits(live.report())).toMatchObject({ 'rejected@0-2': 1 })

    const replayed = createCoverage(program)
    replayed.add(trace(program, 'b', { lastIndex: 0.5 }))
    expect(replayed.report()).toEqual(live.report())
  })

  it('counts each slot once per exec call', () => {
    expect(slotHits(report('(?:a|b)*', ['abab', 'abab']))).toMatchObject({ 'alternative@3-4': 2, 'alternative@5-6': 2, 'many@0-8': 2 })
  })

  it('credits the candidate group a duplicated name matched', () => {
    const source = '()(?:(?<q>a)|(?<q>b))\\k<q>'
    expect(slotHits(report(source, ['aa']))).toMatchObject({ 'reference@5-12': 1, 'reference@13-20': 0 })
    expect(slotHits(report(source, ['bb']))).toMatchObject({ 'reference@5-12': 0, 'reference@13-20': 1 })
  })

  it('leaves an aborted call out of everything but the tally of calls', () => {
    const coverage = createCoverage(compile(parse('(?:a|a)*b')))
    coverage.exec('a'.repeat(30), { maxSteps: 1000 })
    const result = coverage.report()
    expect(result.execs).toEqual({ matched: 0, failed: 0, aborted: 1 })
    expect(result.match.covered + result.rejection.covered).toBe(0)
  })

  it('refuses a truncated trace', () => {
    const program = compile(parse('a*'))
    expect(() => createCoverage(program).add(trace(program, 'aaaa', { maxEvents: 3 }))).toThrow('complete trace')
  })

  it('reports the same from a stored trace as from a live run', { timeout: 20_000 }, () => {
    fc.assert(fc.property(patternArbitrary(supportedFeatures), fc.array(fc.tuple(inputArbitrary(), fc.nat(11)), { maxLength: 4 }), ({ source, flags }, calls) => {
      const program = compile(parse(source, flags))
      const live = createCoverage(program)
      const replayed = createCoverage(program)
      for (const [input, lastIndex] of calls) {
        live.exec(input, { lastIndex, maxSteps: 20_000 })
        replayed.add(trace(program, input, { lastIndex, maxSteps: 20_000, maxEvents: 20_001 }))
      }
      expect(replayed.report()).toEqual(live.report())
    }), { seed: 1, numRuns: 1000 })
  })
})
