import type { TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, exec, parse, trace } from '../src'

function events(source: string, input: string): TraceEvent[] {
  const recorded = trace(compile(parse(source, 'v')), input)
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

describe('classes that match strings', () => {
  it('takes the longest string of a class and retries the shorter ones from its own choice point', () => {
    expect(events(String.raw`[\q{ab|a}]c`, 'abc')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 2,
      },
      {
        kind: 'match',
        node: 9,
        pos: 2,
        end: 3,
      },
      { kind: 'accept', pos: 3, start: 0 },
    ])
    expect(events(String.raw`[\q{ab|a}]b`, 'ab')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 2,
      },
      {
        kind: 'fail',
        node: 9,
        pos: 2,
        reason: 'mismatch',
        optional: false,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 0,
        to: 0,
      },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      {
        kind: 'match',
        node: 9,
        pos: 1,
        end: 2,
      },
      { kind: 'accept', pos: 2, start: 0 },
    ])
  })

  it('keeps a choice point only for a shorter text the set matches', () => {
    expect(events(String.raw`[\q{ab}]c`, 'ab').filter(event => event.kind === 'backtrack')).toEqual([])
  })

  it('matches a string backwards in the body of a lookbehind', () => {
    const recorded = events(String.raw`(?<=[\q{ab|b}])c`, 'abc')
    expect(recorded).toEqual([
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
        kind: 'fail',
        node: 2,
        pos: 0,
        reason: 'mismatch',
        optional: false,
      },
      { kind: 'reject', pos: 0 },
      { kind: 'attempt', pos: 1 },
      { kind: 'look', node: 2, pos: 1 },
      {
        kind: 'fail',
        node: 4,
        pos: 1,
        reason: 'mismatch',
        optional: false,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 1,
        to: 7,
      },
      {
        kind: 'fail',
        node: 2,
        pos: 1,
        reason: 'mismatch',
        optional: false,
      },
      { kind: 'reject', pos: 1 },
      { kind: 'attempt', pos: 2 },
      { kind: 'look', node: 2, pos: 2 },
      {
        kind: 'match',
        node: 4,
        pos: 2,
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
        node: 11,
        pos: 2,
        end: 3,
      },
      { kind: 'accept', pos: 3, start: 2 },
    ])
  })

  it('matches the empty string of an empty `\\q{}` alternative', () => {
    const result = exec(compile(parse(String.raw`[\q{}]`, 'v')), '')
    expect(result.status).toBe('match')
    expect(Array.from(result.captures ?? [])).toEqual([0, 0])
    expect(events(String.raw`(?:[\q{}])*a`, 'a')).toEqual([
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
        kind: 'fail',
        node: 2,
        pos: 0,
        reason: 'empty',
        optional: false,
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
      {
        kind: 'match',
        node: 8,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('backtracks to an empty alternative of a `\\q{}` when an enclosing element fails', () => {
    expect(events(String.raw`[\q{a|}]a`, 'a')).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      {
        kind: 'fail',
        node: 7,
        pos: 1,
        reason: 'mismatch',
        optional: false,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 0,
        to: 0,
      },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 0,
      },
      {
        kind: 'match',
        node: 7,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
  })

  it('takes a negated class in a string class as wide as any character', () => {
    const result = exec(compile(parse(String.raw`(?<=[\q{a}[^b]])x`, 'v')), '\u{1F600}x')
    expect(Array.from(result.captures ?? [])).toEqual([2, 3])
  })

  it('never matches half of a surrogate pair', () => {
    const halves = exec(compile(parse(String.raw`[\q{\uD83D}\q{\uDE00}\q{\u{1F600}}]{2}|`, 'v')), '\u{1F600}')
    expect(Array.from(halves.captures ?? [])).toEqual([0, 0])

    expect(exec(compile(parse(String.raw`[\q{\uD83D}]`, 'v')), '\u{1F600}').status).toBe('no-match')
    expect(exec(compile(parse(String.raw`(?<=[\q{\uDE00}])x`, 'v')), '\u{1F600}x').status).toBe('no-match')
  })
})

describe('unicode sets coverage', () => {
  it('gives a class that is one set operation a matched slot instead of members', () => {
    const coverage = createCoverage(compile(parse(String.raw`[[a-z]--[aeiou]]+`, 'v')))
    coverage.exec('bcd')
    coverage.exec('abc')
    expect(coverage.report().units.filter(unit => unit.kind === 'class')).toEqual([
      {
        kind: 'class',
        node: 3,
        start: 0,
        end: 16,
        slots: [
          {
            kind: 'matched',
            node: 3,
            start: 0,
            end: 16,
            hits: 2,
          },
          {
            kind: 'rejected',
            node: 3,
            start: 0,
            end: 16,
            hits: 0,
          },
        ],
      },
    ])
  })

  it('credits one member per alternative of a `\\q{}`', () => {
    const coverage = createCoverage(compile(parse(String.raw`[\q{ab|a}]`, 'v')))
    coverage.exec('ab')
    coverage.exec('a')
    expect(coverage.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'member')).toEqual([
      {
        kind: 'member',
        node: 4,
        start: 4,
        end: 6,
        hits: 1,
      },
      {
        kind: 'member',
        node: 7,
        start: 7,
        end: 8,
        hits: 1,
      },
    ])
  })

  it('credits a property of strings with the whole sequence it matched', () => {
    const coverage = createCoverage(compile(parse(String.raw`[\p{RGI_Emoji}]`, 'v')))
    coverage.exec('\u{1F468}\u200D\u{1F469}')
    const members = coverage.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'member')
    expect(members.map(slot => slot.hits)).toEqual([1])
  })
})
