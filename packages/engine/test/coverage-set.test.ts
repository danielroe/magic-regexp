import type { ExpectedExec } from '../src'

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compile, createCoverage, createCoverageSet, parse, supportedFeatures } from '../src'
import { inputArbitrary, patternArbitrary } from './support/patterns'

function expectedFrom(source: string, flags: string, input: string, lastIndex: number): ExpectedExec {
  const regexp = new RegExp(source, flags)
  regexp.lastIndex = lastIndex
  const result = regexp.exec(input)
  return { result, lastIndex: regexp.lastIndex }
}

function coveredSlots(report: { match: { covered: number, total: number }, rejection: { covered: number, total: number } }) {
  return report.match.covered + report.rejection.covered
}

describe('coverage with an expected result', () => {
  it('tallies a call that disagrees with native and leaves it out of everything else', () => {
    const coverage = createCoverage(compile(parse('a')))
    const wrong: ExpectedExec = { result: null, lastIndex: 0 }
    coverage.exec('a', { expected: wrong })
    const report = coverage.report()
    expect(report.diverged).toBe(1)
    expect(report.execs).toEqual({ matched: 0, failed: 0, aborted: 0 })
    expect(coveredSlots(report)).toBe(0)

    coverage.exec('a', {
      expected: expectedFrom('a', '', 'a', 0),
    })
    expect(coverage.report()).toMatchObject({
      diverged: 1,
      execs: { matched: 1, failed: 0, aborted: 0 },
    })
    expect(coveredSlots(coverage.report())).toBeGreaterThan(0)
  })

  it('tallies a call native matched and the interpreter did not', () => {
    const coverage = createCoverage(compile(parse('a')))
    const native = /a/.exec('a')!
    coverage.exec('b', {
      expected: { result: native, lastIndex: 0 },
    })
    expect(coverage.report().diverged).toBe(1)
    expect(coverage.report().execs).toEqual({ matched: 0, failed: 0, aborted: 0 })
    expect(coveredSlots(coverage.report())).toBe(0)
  })

  it('tallies a differing `lastIndex`', () => {
    const coverage = createCoverage(compile(parse('a', 'g')))
    coverage.exec('a', {
      expected: {
        result: /a/.exec('a'),
        lastIndex: 7,
      },
    })
    expect(coverage.report().diverged).toBe(1)
    coverage.exec('a', {
      expected: {
        result: /a/.exec('a'),
        lastIndex: 1,
      },
    })
    expect(coverage.report()).toMatchObject({
      diverged: 1,
      execs: { matched: 1 },
    })
  })

  it('treats a matching NaN `lastIndex` as agreement', () => {
    for (const input of ['a', 'b']) {
      const coverage = createCoverage(compile(parse('a')))
      const regexp = /a/
      regexp.lastIndex = Number.NaN
      const native = regexp.exec(input)
      const result = coverage.exec(input, {
        lastIndex: Number.NaN,
        expected: { result: native, lastIndex: regexp.lastIndex },
      })
      expect(result.lastIndex).toBeNaN()
      expect(coverage.report()).toMatchObject({
        diverged: 0,
        execs: input === 'a'
          ? { matched: 1, failed: 0, aborted: 0 }
          : { matched: 0, failed: 1, aborted: 0 },
      })
    }
  })

  it('tallies a differing match index, capture, named group or index', () => {
    const coverage = createCoverage(compile(parse('(?<k>a)', 'dg')))
    const base = () => /(?<k>a)/d.exec('a')!
    const wrongIndex = base()
    wrongIndex.index = 1
    coverage.exec('a', {
      expected: { result: wrongIndex, lastIndex: 1 },
    })
    const wrongCapture = base()
    wrongCapture[0] = 'b'
    coverage.exec('a', {
      expected: { result: wrongCapture, lastIndex: 1 },
    })
    const wrongGroup = base()
    wrongGroup.groups = { k: 'b' }
    coverage.exec('a', {
      expected: { result: wrongGroup, lastIndex: 1 },
    })
    const wrongIndices = base()
    wrongIndices.indices![0] = [0, 2]
    coverage.exec('a', {
      expected: { result: wrongIndices, lastIndex: 1 },
    })
    expect(coverage.report()).toMatchObject({
      diverged: 4,
      execs: { matched: 0, failed: 0, aborted: 0 },
    })
  })

  it('counts an aborted call as aborted, not diverged', () => {
    const coverage = createCoverage(compile(parse('(?:a|a)*b')))
    const result = coverage.exec('a'.repeat(30), {
      maxSteps: 1000,
      expected: { result: null, lastIndex: 0 },
    })
    expect(result.status).toBe('aborted')
    expect(coverage.report()).toMatchObject({
      diverged: 0,
      execs: { matched: 0, failed: 0, aborted: 1 },
    })
  })

  it('matches what native returns for random calls', { timeout: 120_000 }, () => {
    const numRuns = Number(process.env.ENGINE_FUZZ_RUNS) || 2000
    const avoid = new Set([
      'lazy',
      'flag-u',
      'flag-v',
      'modifiers',
    ])
    const features = new Set([...supportedFeatures].filter(feature => !avoid.has(feature)))
    const coverage = createCoverageSet()
    fc.assert(fc.property(patternArbitrary(features), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      coverage.exec(source, flags, input, {
        lastIndex,
        maxSteps: 20_000,
        expected: expectedFrom(source, flags, input, lastIndex),
      })
    }), { seed: 1, numRuns })
    expect(coverage.report().diverged).toBe(0)
  })
})

describe('coverage set', () => {
  it('compiles a pattern once and keeps one report per source and flags', () => {
    const set = createCoverageSet()
    set.exec('a|b', '', 'a')
    set.exec('a|b', '', 'b')
    set.exec('a|b', 'g', 'a')
    const report = set.report()
    expect(report.patterns.map(pattern => `${pattern.source}/${pattern.flags}`)).toEqual(['a|b/', 'a|b/g'])
    expect(report.patterns[0]!.report.execs.matched).toBe(2)
    expect(report.patterns[1]!.report.execs.matched).toBe(1)
    expect(report.execs).toEqual({ matched: 3, failed: 0, aborted: 0 })
    expect(report.match.total).toBe(report.patterns[0]!.report.match.total + report.patterns[1]!.report.match.total)
  })

  it('keeps the coverage of each pattern apart', () => {
    const set = createCoverageSet()
    set.exec('(?:a|b)*', '', 'a')
    set.exec('c', '', 'c')
    const single = createCoverage(compile(parse('(?:a|b)*')))
    single.exec('a')
    expect(set.report().patterns[0]!.report).toEqual(single.report())
    expect(coveredSlots(set.report().patterns[1]!.report)).toBe(1)
  })

  it('tallies a pattern it cannot compile, once', () => {
    const set = createCoverageSet()
    expect(set.exec('(', '', 'a')).toBeNull()
    expect(set.exec('(', '', 'b')).toBeNull()
    const report = set.report()
    expect(report.unsupported).toEqual([
      { source: '(', flags: '' },
    ])
    expect(report.patterns).toEqual([])
    expect(report.execs).toEqual({ matched: 0, failed: 0, aborted: 0 })
  })

  it('drops the hits of a diverging call and the next call still counts', () => {
    const set = createCoverageSet()
    set.exec('a|b', '', 'a', {
      expected: { result: null, lastIndex: 0 },
    })
    expect(coveredSlots(set.report())).toBe(0)
    set.exec('a|b', '', 'a', {
      expected: expectedFrom('a|b', '', 'a', 0),
    })
    expect(set.report()).toMatchObject({
      diverged: 1,
      execs: { matched: 1 },
    })
    expect(coveredSlots(set.report())).toBeGreaterThan(0)
  })

  it('drops a quantifier pass and an ambiguous reference from a diverging call', () => {
    const source = String.raw`(?:(?<q>a)|(?<q>b))+\k<q>`
    const set = createCoverageSet()
    set.exec(source, '', 'aa', {
      expected: expectedFrom(source, '', 'aa', 0),
    })
    const before = coveredSlots(set.report())
    expect(before).toBeGreaterThan(0)
    set.exec(source, '', 'aa', {
      expected: { result: null, lastIndex: 0 },
    })
    expect(set.report().diverged).toBe(1)
    expect(set.report().execs).toEqual({ matched: 1, failed: 0, aborted: 0 })
    expect(coveredSlots(set.report())).toBe(before)
    set.exec(source, '', 'bb', {
      expected: expectedFrom(source, '', 'bb', 0),
    })
    expect(coveredSlots(set.report())).toBeGreaterThan(before)
    expect(set.report()).toMatchObject({
      diverged: 1,
      execs: { matched: 2, failed: 0, aborted: 0 },
    })
  })

  it('does not count a call that ran out of steps', () => {
    const set = createCoverageSet()
    const result = set.exec('(?:a|a)*b', '', 'a'.repeat(30), { maxSteps: 1000 })
    expect(result!.status).toBe('aborted')
    expect(set.report()).toMatchObject({
      execs: { matched: 0, failed: 0, aborted: 1 },
      diverged: 0,
    })
    expect(coveredSlots(set.report())).toBe(0)
  })

  it('reports the same through the set as through one coverage', () => {
    const set = createCoverageSet()
    const program = compile(parse('(?:ab)*c'))
    const single = createCoverage(program)
    for (const input of ['abc', 'ababc', 'x']) {
      set.exec('(?:ab)*c', '', input)
      single.exec(input)
    }
    expect(set.report().patterns[0]!.report).toEqual(single.report())
  })
})

describe('coverage without an expected result', () => {
  it('reports no divergence', () => {
    const coverage = createCoverage(compile(parse('a')))
    coverage.exec('a')
    expect(coverage.report().diverged).toBe(0)
    expect(coverage.report().execs).toEqual({ matched: 1, failed: 0, aborted: 0 })
  })
})
