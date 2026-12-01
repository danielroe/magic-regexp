import type { CoverageUnit, TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, parse, trace } from '../src'

function events(source: string, input: string): TraceEvent[] {
  const recorded = trace(compile(parse(source)), input)
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

/** The capture number each `ref` of a call compared against, in order. `0` means no candidate group was set. */
function refs(source: string, input: string): number[] {
  const groups: number[] = []
  for (const event of events(source, input)) {
    if (event.kind === 'ref')
      groups.push(event.group)
  }
  return groups
}

/** The slots of a unit as `kind:start-end:hits`. */
function slots(unit: CoverageUnit): string[] {
  return unit.slots.map(slot => `${slot.kind}:${slot.start}-${slot.end}:${slot.hits}`)
}

function backreferenceUnit(source: string, inputs: string[]): CoverageUnit {
  const coverage = createCoverage(compile(parse(source)))
  for (const input of inputs)
    coverage.exec(input)
  return coverage.report().units.find(unit => unit.kind === 'backreference')!
}

describe('backreferences', () => {
  it('emits `ref` with the group it compares against, then the text as a `match`', () => {
    expect(events(String.raw`(a)b\1`, 'aba')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 4,
        pos: 0,
        end: 1,
      },
      {
        kind: 'capture',
        node: 2,
        pos: 1,
        start: 0,
      },
      {
        kind: 'match',
        node: 5,
        pos: 1,
        end: 2,
      },
      {
        kind: 'ref',
        node: 6,
        pos: 2,
        group: 1,
      },
      {
        kind: 'match',
        node: 6,
        pos: 2,
        end: 3,
      },
      { kind: 'accept', pos: 3, start: 0 },
    ])
  })

  it('compares against no group and matches the empty string from a forward reference', () => {
    expect(events(String.raw`\1(a)`, 'a')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'ref',
        node: 2,
        pos: 0,
        group: 0,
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
      {
        kind: 'capture',
        node: 3,
        pos: 1,
        start: 0,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('compares against no group from inside the referenced group', () => {
    expect(refs(String.raw`(a\1)`, 'a')).toEqual([0])
  })

  it('compares against no group once an iteration has reset the referenced group', () => {
    expect(refs(String.raw`(?:(a)|b)*\1`, 'ab')).toEqual([0])
  })

  it('compares against the one set candidate of a duplicated name', () => {
    expect(refs(String.raw`(?:(?<q>a)|(?<q>b))\k<q>`, 'aa')).toEqual([1])
    expect(refs(String.raw`(?:(?<q>a)|(?<q>b))\k<q>`, 'bb')).toEqual([2])
  })
})

describe('coverage of backreferences', () => {
  it('has a `matched` slot for a set group and a `rejected` one', () => {
    const unit = backreferenceUnit(String.raw`(a)x\1`, ['axa', 'axb'])
    expect(slots(unit)).toEqual(['matched:4-6:1', 'rejected:4-6:1'])
  })

  it('has one `reference` slot per candidate group of a duplicated name', () => {
    const unit = backreferenceUnit(String.raw`(?:(?<q>a)|(?<q>b))\k<q>`, ['aa', 'bb'])
    expect(slots(unit)).toEqual([
      'reference:3-10:1',
      'reference:11-18:1',
      'rejected:19-24:0',
    ])
  })

  it('leaves `matched` unhit when no group is set', () => {
    const unit = backreferenceUnit(String.raw`\1(a)`, ['a'])
    expect(slots(unit)).toEqual(['matched:0-2:0', 'rejected:0-2:0'])
  })

  it('counts the reference sites of a duplicated name separately', () => {
    const coverage = createCoverage(compile(parse(String.raw`(?:(?<q>a)|(?<q>b))(?:\k<q>|x\k<q>)`)))
    coverage.exec('axa')
    const units = coverage.report().units.filter(unit => unit.kind === 'backreference')
    expect(units.map(slots)).toEqual([
      ['reference:3-10:0', 'reference:11-18:0', 'rejected:22-27:0'],
      ['reference:3-10:1', 'reference:11-18:0', 'rejected:29-34:0'],
    ])
  })
})
