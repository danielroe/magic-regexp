import type { TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, eventAt, exec, parse, trace } from '../src'

function events(source: string, input: string): TraceEvent[] {
  const recorded = trace(compile(parse(source)), input)
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

function captures(source: string, input: string): number[] {
  return Array.from(exec(compile(parse(source)), input).captures ?? [])
}

/** The span of the match and then of each group as `start-end`, `-` for a group that did not participate, space separated. */
function spans(source: string, input: string): string {
  const offsets = captures(source, input)
  const parts: string[] = []
  for (let group = 0; group < offsets.length; group += 2) {
    parts.push(offsets[group] === -1
      ? '-'
      : `${offsets[group]}-${offsets[group + 1]}`)
  }
  return parts.join(' ')
}

describe('captures', () => {
  it('emits `capture` where the group closed, with the position it opened at', () => {
    expect(events('(a)b', 'ab')).toEqual([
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
      { kind: 'accept', pos: 2, start: 0 },
    ])
  })

  it('reports the offsets of every group, `-1` for a group that did not participate', () => {
    expect(captures('(a)(b)?', 'a')).toEqual([0, 1, 0, 1, -1, -1])
    expect(spans('(a)(b)?', 'a')).toBe('0-1 0-1 -')
    expect(spans('(a)(b)?', 'ab')).toBe('0-2 0-1 1-2')
    expect(spans('((a)(b))', 'ab')).toBe('0-2 0-2 0-1 1-2')
  })

  it('keeps the capture of the last iteration that closed', () => {
    expect(spans('(a)*', 'aab')).toBe('0-2 1-2')
  })

  it('resets every group inside a quantifier when an iteration starts', () => {
    expect(spans('(z)((a+)?(b+)?(c))*', 'zaacbbbcac')).toBe('0-10 0-1 8-10 8-9 - 9-10')
    expect(spans('((a)|(b))*', 'ab')).toBe('0-2 1-2 - 1-2')
  })

  it('drops the captures of an optional iteration that the empty check rejects', () => {
    expect(spans('(a*)*', 'b')).toBe('0-0 -')
    expect(spans('(a*)*', 'aa')).toBe('0-2 0-2')
    expect(spans('(a*)+', 'b')).toBe('0-0 0-0')
  })

  it('drops the captures of an attempt that failed', () => {
    expect(spans('(a)bx|(c)d', 'acd')).toBe('1-3 - 1-2')
  })

  it('drops the captures of the previous call to the same program', () => {
    const program = compile(parse('(a)|b'))
    expect(Array.from(exec(program, 'a').captures!)).toEqual([0, 1, 0, 1])
    expect(Array.from(exec(program, 'b').captures!)).toEqual([0, 1, -1, -1])
  })

  it('captures a group that matched nothing at the position it closed', () => {
    expect(spans('()', 'a')).toBe('0-0 0-0')
  })

  it('numbers a named group like any other', () => {
    expect(spans('(?<x>a)(?<y>b)?', 'a')).toBe('0-1 0-1 -')
  })
})
