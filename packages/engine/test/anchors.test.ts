import type { TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, exec, parse, trace } from '../src'

function events(source: string, input: string, flags = ''): TraceEvent[] {
  const recorded = trace(compile(parse(source, flags)), input)
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

function captures(source: string, input: string, flags = ''): number[] {
  const result = exec(compile(parse(source, flags)), input)
  return Array.from(result.captures!)
}

/** The slots of the assertion unit whose source is `text`, as `kind:start-end:hits`. */
function slots(source: string, inputs: string[], text: string): string[] {
  const coverage = createCoverage(compile(parse(source)))
  for (const input of inputs)
    coverage.exec(input)
  const unit = coverage.report().units.find(unit => source.slice(unit.start, unit.end) === text)!
  expect(unit.kind).toBe('assertion')
  return unit.slots.map(slot => `${slot.kind}:${slot.start}-${slot.end}:${slot.hits}`)
}

describe('anchors', () => {
  it('matches an anchor as zero-width', () => {
    expect(events('^a', 'a')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 0,
      },
      {
        kind: 'match',
        node: 3,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('fails an anchor at every offset it does not hold at', () => {
    expect(events('a$', 'ab')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      {
        kind: 'fail',
        node: 3,
        pos: 1,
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
      { kind: 'attempt', pos: 2 },
      {
        kind: 'fail',
        node: 2,
        pos: 2,
        reason: 'mismatch',
        optional: false,
      },
      { kind: 'reject', pos: 2 },
      { kind: 'end', pos: 2 },
    ])
  })

  it.each([
    '\n',
    '\r',
    '\u2028',
    '\u2029',
  ])('holds `^` and `$` beside %j under the `m` flag', (terminator) => {
    expect(captures('^b', `a${terminator}b`, 'm')).toEqual([2, 3])
    expect(captures('a$', `a${terminator}b`, 'm')).toEqual([0, 1])
    expect(exec(compile(parse('^b')), `a${terminator}b`).status).toBe('no-match')
  })

  it('matches an anchor inside a lookbehind body', () => {
    expect(captures('(?<=^a)b', 'ab')).toEqual([1, 2])
    expect(captures('(?<=$)', 'a')).toEqual([1, 1])
  })
})

describe('word boundaries', () => {
  it('holds where the characters on the two sides of the position differ in wordness', () => {
    expect(events('\\ba', 'ab').slice(0, 2)).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 0,
      },
    ])
    expect(captures('\\ba', 'ab')).toEqual([0, 1])
    expect(exec(compile(parse('\\ba')), 'ba').status).toBe('no-match')
    expect(captures('\\Ba', 'bab')).toEqual([1, 2])
    expect(exec(compile(parse('\\Ba')), 'a b').status).toBe('no-match')
  })

  it('matches a word boundary inside a lookbehind body', () => {
    expect(captures('(?<=\\b)a', 'ab')).toEqual([0, 1])
  })

  it('marks a boundary that fails where an optional iteration started as optional', () => {
    expect(events('(?:\\ba)*', 'ab')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'iter',
        node: 2,
        pos: 0,
        count: 1,
      },
      {
        kind: 'match',
        node: 5,
        pos: 0,
        end: 0,
      },
      {
        kind: 'match',
        node: 6,
        pos: 0,
        end: 1,
      },
      {
        kind: 'iter',
        node: 2,
        pos: 1,
        count: 2,
      },
      {
        kind: 'fail',
        node: 5,
        pos: 1,
        reason: 'mismatch',
        optional: true,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 1,
        to: 3,
      },
      {
        kind: 'exit',
        node: 2,
        pos: 1,
        count: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })
})

describe('assertion coverage', () => {
  it('reports an assertion unit with `matched` and `rejected` slots', () => {
    expect(slots('^a', ['a', 'b'], '^')).toEqual(['matched:0-1:1', 'rejected:0-1:1'])
    expect(slots('\\ba', ['ab', 'ba'], '\\b')).toEqual(['matched:0-2:1', 'rejected:0-2:1'])
  })

  it('credits an assertion inside a positive lookbehind', () => {
    expect(slots('(?<=\\b)a', ['ab', 'ba'], '\\b')).toEqual(['matched:4-6:1', 'rejected:4-6:1'])
  })

  it('gives an assertion inside a negative lookaround no rejected slot', () => {
    expect(slots('(?!^a)b', ['ab'], '^')).toEqual(['matched:3-4:1'])
  })

  it('gives a boundary that only ever stops an optional iteration no rejected slot', () => {
    expect(slots('(?:\\ba)*', ['ab'], '\\b')).toEqual(['matched:3-5:1'])
  })
})
