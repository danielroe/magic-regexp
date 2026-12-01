import type { TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, exec, parse, trace } from '../src'

function events(source: string, input: string): TraceEvent[] {
  const recorded = trace(compile(parse(source)), input)
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

function captures(source: string, input: string): number[] {
  const result = exec(compile(parse(source)), input)
  return Array.from(result.captures!)
}

/** The slots of the unit whose source is `text`, as `kind:start-end:hits`. */
function slots(source: string, inputs: string[], text: string): string[] {
  const coverage = createCoverage(compile(parse(source)))
  for (const input of inputs)
    coverage.exec(input)
  const unit = coverage.report().units.find(unit => source.slice(unit.start, unit.end) === text)!
  return unit.slots.map(slot => `${slot.kind}:${slot.start}-${slot.end}:${slot.hits}`)
}

describe('lookarounds', () => {
  it('matches the body of a lookahead, then the assertion as zero-width', () => {
    expect(events('a(?=b)', 'ab')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      { kind: 'look', node: 3, pos: 1 },
      {
        kind: 'match',
        node: 5,
        pos: 1,
        end: 2,
      },
      {
        kind: 'match',
        node: 3,
        pos: 1,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('matches the body of a lookbehind from right to left', () => {
    expect(events('(?<=ab)c', 'abc').slice(12)).toEqual([
      { kind: 'attempt', pos: 2 },
      { kind: 'look', node: 2, pos: 2 },
      {
        kind: 'match',
        node: 5,
        pos: 2,
        end: 1,
      },
      {
        kind: 'match',
        node: 4,
        pos: 1,
        end: 0,
      },
      {
        kind: 'match',
        node: 2,
        pos: 2,
        end: 2,
      },
      {
        kind: 'match',
        node: 6,
        pos: 2,
        end: 3,
      },
      { kind: 'accept', pos: 3, start: 2 },
    ])
  })

  it('fails a negative lookaround whose body matched, with reason `negated`', () => {
    expect(events('a(?!b)', 'ab').slice(2, 5)).toEqual([
      { kind: 'look', node: 3, pos: 1 },
      {
        kind: 'match',
        node: 5,
        pos: 1,
        end: 2,
      },
      {
        kind: 'fail',
        node: 3,
        pos: 1,
        reason: 'negated',
        optional: false,
      },
    ])
  })

  it('holds a negative lookaround whose body ran out of alternatives, after a backtrack', () => {
    expect(events('(?!b)a', 'a')).toEqual([
      { kind: 'attempt', pos: 0 },
      { kind: 'look', node: 2, pos: 0 },
      {
        kind: 'fail',
        node: 4,
        pos: 0,
        reason: 'mismatch',
        optional: false,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 0,
        to: 1,
      },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 0,
      },
      {
        kind: 'match',
        node: 5,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('keeps the captures of a positive lookaround and drops those of a negative one', () => {
    expect(captures('(?=(a))a', 'a')).toEqual([0, 1, 0, 1])
    expect(captures('(?!(a)b)a', 'a')).toEqual([0, 1, -1, -1])
  })

  it('writes the span of a group that closes left of where it opened', () => {
    expect(captures('(?<=(ab))c', 'abc')).toEqual([2, 3, 0, 2])
    expect(captures('(?<=(a)b)c', 'abc')).toEqual([2, 3, 0, 1])
  })

  it('compiles a lookahead inside a lookbehind forward again', () => {
    expect(captures('(?<=(?=a)a)b', 'ab')).toEqual([1, 2])
  })

  it('does not mark a failure inside a body as optional', () => {
    expect(events('(?:(?=a)b)*', 'x').slice(1, 6)).toEqual([
      {
        kind: 'iter',
        node: 2,
        pos: 0,
        count: 1,
      },
      { kind: 'look', node: 5, pos: 0 },
      {
        kind: 'fail',
        node: 7,
        pos: 0,
        reason: 'mismatch',
        optional: false,
      },
      {
        kind: 'backtrack',
        node: 5,
        pos: 0,
        to: 2,
      },
      {
        kind: 'fail',
        node: 5,
        pos: 0,
        reason: 'mismatch',
        optional: true,
      },
    ])
  })
})

describe('lookaround coverage', () => {
  it('reports the lookaround unit with `matched` and `rejected` slots', () => {
    expect(slots('a(?=b)', ['ab', 'ax'], '(?=b)')).toEqual(['matched:1-6:1', 'rejected:1-6:1'])
  })

  it('credits the inside of a positive lookaround the rejection set ends on', () => {
    expect(slots('(?=ab)a', ['ac'], '(?=ab)')).toEqual(['matched:0-6:0', 'rejected:0-6:1'])
    expect(slots('(?=ab)a', ['ac'], 'ab')).toEqual(['matched:3-5:0', 'rejected:3-5:1'])
    expect(slots('(?=ab)a', ['ac'], 'a')).toEqual(['matched:6-7:0', 'rejected:6-7:0'])
  })

  it('gives no rejected slot to an element inside a negative lookaround', () => {
    expect(slots('(?!ab)', ['ac'], 'ab')).toEqual(['matched:3-5:0'])
  })

  it('credits the character a negated class refused inside a lookbehind', () => {
    expect(slots('(?<=[^ab]c)d', ['bcd', 'acd'], '[^ab]')).toEqual([
      'matched:4-9:0',
      'excluded:6-7:1',
      'excluded:7-8:1',
      'rejected:4-9:2',
    ])
  })

  it('credits the body of a negative lookaround that matched, of a failed and of a matching call', () => {
    expect(slots('a(?!b)\\w', ['ab'], '(?!b)')).toEqual(['matched:1-6:0', 'rejected:1-6:1'])
    expect(slots('a(?!b)\\w', ['ab'], 'b')).toEqual(['matched:4-5:1'])
    expect(slots('a(?!b)\\w', ['abac'], 'b')).toEqual(['matched:4-5:1'])
  })
})
