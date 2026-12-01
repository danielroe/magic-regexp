import type { CoverageReport, TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, exec, parse, trace } from '../src'

function events(source: string, input: string, flags = ''): TraceEvent[] {
  const recorded = trace(compile(parse(source, flags)), input)
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

function excludedHits(report: CoverageReport): number[] {
  return report.units
    .flatMap(unit => unit.slots)
    .filter(slot => slot.kind === 'excluded')
    .map(slot => slot.hits)
}

describe('set atoms', () => {
  it('records a whole class escape as one step', () => {
    expect(events('\\d', '5')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
    expect(events('\\d', 'a')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'fail',
        node: 2,
        pos: 0,
        reason: 'mismatch',
        optional: false,
      },
      { kind: 'reject', pos: 0 },
      { kind: 'attempt', pos: 1 },
      {
        kind: 'fail',
        node: 2,
        pos: 1,
        reason: 'mismatch',
        optional: false,
      },
      { kind: 'reject', pos: 1 },
      { kind: 'end', pos: 1 },
    ])
  })

  it('marks a set failure that only stops a greedy quantifier as optional', () => {
    expect(events('\\d*', 'a')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'iter',
        node: 2,
        pos: 0,
        count: 1,
      },
      {
        kind: 'fail',
        node: 3,
        pos: 0,
        reason: 'mismatch',
        optional: true,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 0,
        to: 0,
      },
      {
        kind: 'exit',
        node: 2,
        pos: 0,
        count: 0,
      },
      { kind: 'accept', pos: 0, start: 0 },
    ])
  })

  it('matches a line terminator with `.` only under the `s` flag', () => {
    expect(exec(compile(parse('.')), '\n').status).toBe('no-match')
    expect(exec(compile(parse('.', 's')), '\n').status).toBe('match')
    expect(events('.', '\n', 's')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('never matches `[]` and matches every code unit with `[^]`', () => {
    expect(exec(compile(parse('[]')), 'a').status).toBe('no-match')
    for (const input of ['a', '\n', '\u2028', '\uD800'])
      expect(exec(compile(parse('[^]')), input).status, JSON.stringify(input)).toBe('match')
  })
})

describe('set coverage', () => {
  it('reports a set, a class and its members as units', () => {
    const coverage = createCoverage(compile(parse('.\\d[a-c]')))
    coverage.exec('a5b')
    coverage.exec('a')
    expect(coverage.report().units).toEqual([
      {
        kind: 'set',
        node: 2,
        start: 0,
        end: 1,
        slots: [
          {
            kind: 'matched',
            node: 2,
            start: 0,
            end: 1,
            hits: 1,
          },
          {
            kind: 'rejected',
            node: 2,
            start: 0,
            end: 1,
            hits: 0,
          },
        ],
      },
      {
        kind: 'set',
        node: 3,
        start: 1,
        end: 3,
        slots: [
          {
            kind: 'matched',
            node: 3,
            start: 1,
            end: 3,
            hits: 1,
          },
          {
            kind: 'rejected',
            node: 3,
            start: 1,
            end: 3,
            hits: 1,
          },
        ],
      },
      {
        kind: 'class',
        node: 4,
        start: 3,
        end: 8,
        slots: [
          {
            kind: 'member',
            node: 5,
            start: 4,
            end: 7,
            hits: 1,
          },
          {
            kind: 'rejected',
            node: 4,
            start: 3,
            end: 8,
            hits: 0,
          },
        ],
      },
    ])
  })

  it('credits only the members that accept the matched character', () => {
    const coverage = createCoverage(compile(parse('a[b-c\\d_]')))
    coverage.exec('ab')
    coverage.exec('a1')
    const members = coverage.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'member')
    expect(members.map(slot => slot.hits)).toEqual([1, 1, 0])
  })

  it('gives a negated class a matched slot and one excluded slot per member', () => {
    const coverage = createCoverage(compile(parse('[^a]')))
    coverage.exec('b')
    coverage.exec('a')
    expect(coverage.report().units).toEqual([
      {
        kind: 'class',
        node: 2,
        start: 0,
        end: 4,
        slots: [
          {
            kind: 'matched',
            node: 2,
            start: 0,
            end: 4,
            hits: 1,
          },
          {
            kind: 'excluded',
            node: 3,
            start: 2,
            end: 3,
            hits: 1,
          },
          {
            kind: 'rejected',
            node: 2,
            start: 0,
            end: 4,
            hits: 1,
          },
        ],
      },
    ])
  })

  it('counts a refused member once per call, however often the class refuses it', () => {
    const coverage = createCoverage(compile(parse('[^a][^a]')))
    coverage.exec('aaa')
    expect(excludedHits(coverage.report())).toEqual([1, 0])
  })

  it('drops the refused members of a call that aborts', () => {
    const source = '(?:[^x]|[^x])*y'
    const finished = createCoverage(compile(parse(source)))
    finished.exec('x')
    expect(excludedHits(finished.report())).toEqual([1, 1])

    const aborted = createCoverage(compile(parse(source)))
    aborted.exec(`x${'a'.repeat(39)}`, { maxSteps: 1000 })
    expect(aborted.report().execs).toEqual({ matched: 0, failed: 0, aborted: 1 })
    expect(excludedHits(aborted.report())).toEqual([0, 0])
  })
})
