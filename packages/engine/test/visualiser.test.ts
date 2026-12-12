import type { CaptureSpan } from '../src'
import type { Outcome } from './support/outcome'

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { capturesAt, compile, eventAt, exec, parents, parse, pathAt, supportedFeatures, toExecArray, trace } from '../src'
import { nativeBug } from './support/native-bugs'
import { engineOutcome } from './support/outcome'
import { inputArbitrary, patternArbitrary } from './support/patterns'

function record(source: string, input: string, flags = '', maxEvents?: number) {
  return trace(compile(parse(source, flags)), input, maxEvents === undefined
    ? {}
    : { maxEvents })
}

function chain(recorded: ReturnType<typeof record>, index: number): number[] {
  const parent = parents(recorded)
  const path: number[] = []
  for (let at = index; at !== -1; at = parent[at]!)
    path.unshift(at)
  return path
}

function resultCaptures(program: ReturnType<typeof compile>, result: ReturnType<typeof exec>): CaptureSpan[] {
  const { groups, ids } = program.parsed
  const spans: CaptureSpan[] = []
  for (let index = 0; index < groups.length; index++) {
    const start = result.captures![2 * (index + 1)]!
    if (start < 0)
      continue
    spans.push({
      node: ids.get(groups[index]!)!,
      start,
      end: result.captures![2 * (index + 1) + 1]!,
    })
  }
  return spans
}

describe('pathAt', () => {
  it('walks the branch that is still live after a backtrack', () => {
    const recorded = record('ab|ac', 'ac')
    expect([
      ...pathAt(recorded, 0),
    ]).toEqual([0])
    expect([
      ...pathAt(recorded, 3),
    ]).toEqual([0, 1, 2, 3])
    expect([
      ...pathAt(recorded, 4),
    ]).toEqual([0, 4])
    expect([
      ...pathAt(recorded, 8),
    ]).toEqual([0, 4, 5, 6, 7, 8])
  })

  it('is the parent chain of the event', () => {
    fc.assert(fc.property(patternArbitrary(supportedFeatures), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      const recorded = trace(compile(parse(source, flags)), input, { lastIndex, maxSteps: 20_000, maxEvents: 20_001 })
      for (let index = 0; index < recorded.length; index += 7) {
        expect([
          ...pathAt(recorded, index),
        ]).toEqual(chain(recorded, index))
      }
    }), { seed: 1, numRuns: 500 })
  })

  it('rejects an index outside the stored events', () => {
    const recorded = record('a', 'a')
    expect(() => pathAt(recorded, -1)).toThrow(RangeError)
    expect(() => pathAt(recorded, recorded.length)).toThrow(RangeError)
  })
})

describe('capturesAt', () => {
  it('reports the span of every group that has closed on the current path', () => {
    const program = compile(parse('(a)(b)'))
    const [outer, inner] = program.parsed.groups.map(group => program.parsed.ids.get(group)!)
    const recorded = record('(a)(b)', 'ab')
    expect(capturesAt(recorded, recorded.length - 1)).toEqual([
      { node: outer!, start: 0, end: 1 },
      { node: inner!, start: 1, end: 2 },
    ])
    expect(capturesAt(recorded, 0)).toEqual([])

    const lookbehind = compile(parse('(?<=(ab))c'))
    const captured = lookbehind.parsed.ids.get(lookbehind.parsed.groups[0]!)!
    const looked = trace(lookbehind, 'abc')
    expect(capturesAt(looked, looked.length - 1)).toEqual([
      { node: captured, start: 0, end: 2 },
    ])
  })

  it('drops a capture on the branch a backtrack abandoned', () => {
    const program = compile(parse('(a)c|ab'))
    const group = program.parsed.ids.get(program.parsed.groups[0]!)!
    const recorded = record('(a)c|ab', 'ab')
    expect(eventAt(recorded, 3)).toMatchObject({
      kind: 'capture',
      node: group,
      pos: 1,
      start: 0,
    })
    expect(capturesAt(recorded, 4)).toEqual([
      { node: group, start: 0, end: 1 },
    ])
    expect(eventAt(recorded, recorded.length - 1)).toMatchObject({ kind: 'accept' })
    expect(capturesAt(recorded, recorded.length - 1)).toEqual([])
    expect(capturesAt(recorded, recorded.length - 1).some(span => span.node === group)).toBe(false)
  })

  it('unsets a group again when a later iteration of its quantifier starts', () => {
    const program = compile(parse('(?:(a)|(b))*'))
    const [first, second] = program.parsed.groups.map(group => program.parsed.ids.get(group)!)
    const recorded = record('(?:(a)|(b))*', 'ab')
    expect(capturesAt(recorded, recorded.length - 1)).toEqual([
      { node: second!, start: 1, end: 2 },
    ])
    expect(capturesAt(recorded, recorded.length - 1).some(span => span.node === first)).toBe(false)
  })

  it('keeps the captures of the last completed iteration', () => {
    const program = compile(parse('(?:(a)(b))*'))
    const [first, second] = program.parsed.groups.map(group => program.parsed.ids.get(group)!)
    const recorded = record('(?:(a)(b))*', 'abab')
    expect(capturesAt(recorded, recorded.length - 1)).toEqual([
      { node: first!, start: 2, end: 3 },
      { node: second!, start: 3, end: 4 },
    ])
  })

  it('restores the captures from before a negative lookaround whose body matched', () => {
    const program = compile(parse('(b)(?!(a))'))
    const [before, inside] = program.parsed.groups.map(group => program.parsed.ids.get(group)!)
    const recorded = record('(b)(?!(a))', 'ba')
    expect(capturesAt(recorded, 5)).toEqual([
      { node: before!, start: 0, end: 1 },
      { node: inside!, start: 1, end: 2 },
    ])
    expect(eventAt(recorded, 6)).toMatchObject({
      kind: 'fail',
      reason: 'negated',
      pos: 1,
    })
    expect(capturesAt(recorded, 6)).toEqual([
      { node: before!, start: 0, end: 1 },
    ])
  })

  it('equals the captures of the exec result at `accept`', { timeout: 20_000 }, () => {
    fc.assert(fc.property(patternArbitrary(supportedFeatures), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      const program = compile(parse(source, flags))
      const result = exec(program, input, { lastIndex, maxSteps: 20_000 })
      if (result.status !== 'match')
        return
      const recorded = trace(program, input, { lastIndex, maxSteps: 20_000, maxEvents: 20_001 })
      expect(capturesAt(recorded, recorded.length - 1)).toEqual(resultCaptures(program, result))
    }), { seed: 1, numRuns: 2000 })
  })
})

describe('toExecArray', () => {
  it('builds the array native exec returns', () => {
    const program = compile(parse(String.raw`(?<word>a)(b)?`, 'd'))
    const result = exec(program, 'a')
    expect(toExecArray(program, 'a', result)).toEqual(/(?<word>a)(b)?/d.exec('a'))
  })

  it('sets `indices.groups` even without named groups', () => {
    const program = compile(parse('(a)(b)?', 'd'))
    const native = /(a)(b)?/d.exec('a')!
    const result = toExecArray(program, 'a', exec(program, 'a'))!
    expect(result.indices!.groups).toBeUndefined()
    expect(Object.hasOwn(result.indices!, 'groups')).toBe(Object.hasOwn(native.indices!, 'groups'))
    expect(Object.hasOwn(result.indices!, 'groups')).toBe(true)
  })

  it('returns null when nothing matched or the call was aborted', () => {
    const program = compile(parse('a'))
    expect(toExecArray(program, 'b', exec(program, 'b'))).toBeNull()
    const aborted = exec(compile(parse('(?:a|a)*b')), 'a'.repeat(30), { maxSteps: 1000 })
    expect(toExecArray(program, 'a', aborted)).toBeNull()
  })

  it('equals what native exec returns for random patterns', { timeout: 10_000 + Number(process.env.ENGINE_FUZZ_RUNS || 2000) }, () => {
    const numRuns = Number(process.env.ENGINE_FUZZ_RUNS) || 2000
    fc.assert(fc.property(patternArbitrary(supportedFeatures), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      const program = compile(parse(source, flags))
      const result = exec(program, input, { lastIndex, maxSteps: 20_000 })
      if (result.status === 'aborted')
        return
      const regexp = new RegExp(source, flags)
      regexp.lastIndex = lastIndex
      try {
        expect(toExecArray(program, input, result)).toEqual(regexp.exec(input))
        expect(result.lastIndex).toBe(regexp.lastIndex)
      }
      catch (error) {
        if (!nativeBug(program.parsed, input, lastIndex, engineOutcome(program, input, lastIndex) as Outcome))
          throw error
      }
    }), { seed: 1, numRuns })
  })
})

describe('a truncated trace', () => {
  const program = compile(parse('(?:a|a)*b'))
  const full = trace(program, 'aaaaaaaa', { maxEvents: Infinity })
  const truncated = trace(program, 'aaaaaaaa', { maxEvents: 100 })

  it('has the parents of the events it kept', () => {
    expect(truncated.truncated).toBe(true)
    expect([
      ...parents(truncated),
    ]).toEqual([
      ...parents(full),
    ].slice(0, truncated.length))
    expect([
      ...pathAt(truncated, truncated.length - 1),
    ]).toEqual(chain(full, truncated.length - 1))
    for (let index = 0; index < truncated.length; index++) {
      const event = eventAt(truncated, index)
      if (event.kind === 'backtrack')
        expect(event.to).toBeLessThan(truncated.length)
    }
  })

  it('keeps the capture state up to the events it kept', () => {
    const program = compile(parse('((a)|b)*'))
    const [outer, inner] = program.parsed.groups.map(group => program.parsed.ids.get(group)!)
    const full = trace(program, 'abab', { maxEvents: Infinity })
    const truncated = trace(program, 'abab', { maxEvents: 18 })
    expect(truncated.truncated).toBe(true)
    expect(eventAt(truncated, truncated.length - 1)).toMatchObject({ kind: 'capture', node: outer })
    expect(capturesAt(truncated, truncated.length - 1)).toEqual([
      { node: outer!, start: 2, end: 3 },
      { node: inner!, start: 2, end: 3 },
    ])
    expect(capturesAt(truncated, truncated.length - 1)).toEqual(capturesAt(full, truncated.length - 1))
  })
})
