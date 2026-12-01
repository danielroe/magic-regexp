import type { Trace, TraceEvent } from '../src'

import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compile, createRecorder, DEFAULT_MAX_STEPS, eventAt, exec, parents, parse, replay, supportedFeatures, trace } from '../src'
import { inputArbitrary, patternArbitrary } from './support/patterns'

function events(recorded: Trace): TraceEvent[] {
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

function record(source: string, input: string, flags = '') {
  return trace(compile(parse(source, flags)), input)
}

describe('trace', () => {
  it('records every step of an alternation that backtracks', () => {
    const recorded = record('ab|ac', 'ac')
    expect(events(recorded)).toEqual([
      { kind: 'attempt', pos: 0 },
      { kind: 'alt', node: 1, pos: 0 },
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
      {
        kind: 'backtrack',
        node: 0,
        pos: 0,
        to: 0,
      },
      { kind: 'alt', node: 4, pos: 0 },
      {
        kind: 'match',
        node: 5,
        pos: 0,
        end: 1,
      },
      {
        kind: 'match',
        node: 6,
        pos: 1,
        end: 2,
      },
      { kind: 'accept', pos: 2, start: 0 },
    ])
    expect(recorded).toMatchObject({
      input: 'ac',
      lastIndex: 0,
      status: 'match',
      steps: 9,
      length: 9,
      truncated: false,
    })
  })

  it('records the iterations of a lazy quantifier', () => {
    expect(events(record('a*?b', 'ab'))).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'exit',
        node: 2,
        pos: 0,
        count: 0,
      },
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
        to: 0,
      },
      {
        kind: 'iter',
        node: 2,
        pos: 0,
        count: 1,
      },
      {
        kind: 'match',
        node: 3,
        pos: 0,
        end: 1,
      },
      {
        kind: 'exit',
        node: 2,
        pos: 1,
        count: 1,
      },
      {
        kind: 'match',
        node: 4,
        pos: 1,
        end: 2,
      },
      { kind: 'accept', pos: 2, start: 0 },
    ])
  })

  it('marks a failure that only stops a greedy quantifier as optional', () => {
    expect(events(record('a*', 'ab'))).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'iter',
        node: 2,
        pos: 0,
        count: 1,
      },
      {
        kind: 'match',
        node: 3,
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
        node: 3,
        pos: 1,
        reason: 'mismatch',
        optional: true,
      },
      {
        kind: 'backtrack',
        node: 2,
        pos: 1,
        to: 2,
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

  it('does not mark a failure inside a required iteration, or after the iteration has consumed input, as optional', () => {
    const fails = (source: string, input: string) => events(record(source, input)).filter(event => event.kind === 'fail')
    expect(fails('a{2}', 'ab')[0]).toMatchObject({ pos: 1, optional: false })
    expect(fails('(?:ab)*c', 'aac')[0]).toMatchObject({ pos: 1, optional: false })
    expect(fails('(?:a+b)*c', 'x')[0]).toMatchObject({ pos: 0, optional: true })
  })

  it('fails an optional iteration that matched nothing', () => {
    expect(events(record('(?:a?)*b', 'b'))).toContainEqual({
      kind: 'fail',
      node: 2,
      pos: 0,
      reason: 'empty',
      optional: false,
    })
  })

  it('records one attempt per start index and ends with `end` when nothing matches', () => {
    expect(events(record('a', 'bb'))).toEqual([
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

  it('makes a single attempt at `lastIndex` under `y`', () => {
    const sticky = compile(parse('a', 'y'))
    const failed = trace(sticky, 'aba', { lastIndex: 1 })
    expect(events(failed)).toEqual([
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
    expect(failed.lastIndex).toBe(1)
    expect(exec(sticky, 'aba', { lastIndex: 1 })).toMatchObject({ status: 'no-match', lastIndex: 0 })

    expect(events(trace(sticky, 'bab', { lastIndex: 1 }))).toEqual([
      { kind: 'attempt', pos: 1 },
      {
        kind: 'match',
        node: 2,
        pos: 1,
        end: 2,
      },
      { kind: 'accept', pos: 2, start: 1 },
    ])
  })

  it('starts from `lastIndex` under `g` and searches forward from there', () => {
    const global = compile(parse('a', 'g'))
    const recorded = trace(global, 'aba', { lastIndex: 1 })
    expect(events(recorded)).toEqual([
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
        kind: 'match',
        node: 2,
        pos: 2,
        end: 3,
      },
      { kind: 'accept', pos: 3, start: 2 },
    ])
    expect(recorded.lastIndex).toBe(1)
    expect(exec(global, 'aba', { lastIndex: 1 })).toMatchObject({ status: 'match', lastIndex: 3 })

    const beyond = trace(global, 'a', { lastIndex: 2 })
    expect(events(beyond)).toEqual([
      { kind: 'end', pos: 1 },
    ])
    expect(exec(global, 'a', { lastIndex: 2 })).toMatchObject({ status: 'no-match', lastIndex: 0 })
  })

  it('ignores `lastIndex` without `g` or `y`', () => {
    const program = compile(parse('a'))
    const recorded = trace(program, 'aba', { lastIndex: 1 })
    expect(events(recorded)).toEqual([
      { kind: 'attempt', pos: 0 },
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      { kind: 'accept', pos: 1, start: 0 },
    ])
    expect(recorded.lastIndex).toBe(0)
    const result = exec(program, 'aba', { lastIndex: 1 })
    expect(Array.from(result.captures!)).toEqual([0, 1])
    expect(result.lastIndex).toBe(1)
  })

  it('starts from the index native RegExp reads from a fractional `lastIndex`', () => {
    const recorded = trace(compile(parse('a', 'g')), 'ab', { lastIndex: 1.9 })
    expect(events(recorded).map(event => event.pos)).toEqual([1, 1, 1, 2, 2, 2, 2])
    expect(recorded.lastIndex).toBe(1)
  })

  it('links every event to its parent in the backtracking tree', () => {
    expect([
      ...parents(record('ab|ac', 'ac')),
    ]).toEqual([-1, 0, 1, 2, 0, 4, 5, 6, 7])
    expect([
      ...parents(record('a', 'b')),
    ]).toEqual([-1, 0, 0, -1, 3, 3, -1])
  })

  it('replays the stored events in order', () => {
    const recorded = record('(?:a|ab)*c', 'aabac')
    const copy = createRecorder(recorded.length)
    replay(recorded, copy.sink)
    expect(copy.finish(recorded.input, recorded.lastIndex, recorded.status)).toEqual(recorded)
  })

  it('rejects an event index outside the stored events', () => {
    const recorded = record('a', 'a')
    expect(() => eventAt(recorded, recorded.length)).toThrow(RangeError)
    expect(() => eventAt(recorded, 0.5)).toThrow(RangeError)
  })
})

describe('budgets', () => {
  const catastrophic = compile(parse('(?:a|a)*b'))

  it('aborts at the step limit with a final `abort` event', () => {
    const recorded = trace(catastrophic, 'a'.repeat(12), { maxSteps: 1000, maxEvents: 2000 })
    expect(recorded).toMatchObject({
      status: 'aborted',
      steps: 1001,
      length: 1001,
      truncated: false,
    })
    expect(eventAt(recorded, 1000)).toEqual({
      kind: 'abort',
      pos: expect.any(Number),
      reason: 'steps',
    })
  })

  it('finishes a call that needs exactly the step limit', () => {
    const { steps } = exec(catastrophic, 'aaab')
    expect(exec(catastrophic, 'aaab', { maxSteps: steps }).status).toBe('match')
    expect(exec(catastrophic, 'aaab', { maxSteps: steps - 1 }).status).toBe('aborted')
  })

  it('aborts once a fractional step limit is passed', () => {
    expect(exec(catastrophic, 'aaab', { maxSteps: 2.5 })).toMatchObject({ status: 'aborted', steps: 4 })
  })

  it.each([-1, Number.NaN])('refuses a step limit of %s', (maxSteps) => {
    expect(() => exec(catastrophic, 'aaab', { maxSteps })).toThrow(RangeError)
  })

  it('stops a catastrophic pattern at the default step limit', () => {
    expect(exec(catastrophic, 'a'.repeat(40))).toEqual({
      status: 'aborted',
      captures: null,
      lastIndex: 0,
      steps: DEFAULT_MAX_STEPS + 1,
    })
  })

  it('stops a quantifier whose minimum can never be reached', () => {
    expect(exec(compile(parse('(?:){4294967295}')), '').status).toBe('aborted')
  })

  it.each([1.5, -1, Number.NaN])('refuses to record up to %s events', (maxEvents) => {
    expect(() => trace(catastrophic, 'aaab', { maxEvents })).toThrow('maxEvents')
  })

  it('records every event with an event limit of Infinity', () => {
    const recorded = trace(catastrophic, 'aaaaaaaa', { maxEvents: Infinity })
    expect(recorded).toMatchObject({ status: 'no-match', length: recorded.steps, truncated: false })
    expect(recorded.steps).toBeGreaterThan(1024)
  })

  it('records nothing with an event limit of 0', () => {
    expect(trace(catastrophic, 'aaab', { maxEvents: 0 })).toMatchObject({ status: 'match', length: 0, truncated: true })
  })

  it('keeps matching after the recorder is full', () => {
    const recorded = trace(catastrophic, 'aaaaaab', { maxEvents: 10 })
    expect(recorded).toMatchObject({ status: 'match', length: 10, truncated: true })
    expect(recorded.steps).toBe(exec(catastrophic, 'aaaaaab').steps)
    expect(recorded.events.byteLength).toBe(10 * 12)
  })
})

describe('trace invariants', () => {
  const numRuns = Number(process.env.ENGINE_FUZZ_RUNS) || 2000

  it('holds for random patterns', { timeout: 10_000 + numRuns }, () => {
    fc.assert(fc.property(patternArbitrary(supportedFeatures), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      const program = compile(parse(source, flags))
      const recorded = trace(program, input, { lastIndex, maxSteps: 20_000, maxEvents: 20_001 })
      const result = exec(program, input, { lastIndex, maxSteps: 20_000 })
      const list = events(recorded)
      const parent = parents(recorded)

      expect(recorded.steps).toBe(result.steps)
      expect(recorded.status).toBe(result.status)
      expect(recorded.truncated).toBe(false)

      const terminal = { 'match': 'accept', 'no-match': 'end', 'aborted': 'abort' }[recorded.status]
      expect(list.findIndex(event => event.kind === 'accept' || event.kind === 'end' || event.kind === 'abort')).toBe(list.length - 1)
      expect(list.at(-1)!.kind).toBe(terminal)

      list.forEach((event, index) => {
        const previous = list[index - 1]
        if (previous?.kind === 'fail')
          expect(['backtrack', 'reject', 'abort']).toContain(event.kind)
        if (event.kind !== 'backtrack')
          return
        const ancestors = new Set<number>()
        for (let ancestor = index - 1; ancestor !== -1; ancestor = parent[ancestor]!)
          ancestors.add(ancestor)
        expect(ancestors).toContain(event.to)
        expect(list[event.to]!.kind).not.toBe('fail')
      })

      if (recorded.status !== 'match')
        return
      const path: TraceEvent[] = []
      for (let index = list.length - 1; index !== -1; index = parent[index]!)
        path.unshift(list[index]!)
      const [start, end] = result.captures!
      expect(path[0]).toEqual({ kind: 'attempt', pos: start })
      expect(path.at(-1)).toEqual({ kind: 'accept', pos: end, start })
      let pos = start!
      const lookarounds: { node: number, pos: number }[] = []
      for (const event of path) {
        if (event.kind === 'match' && lookarounds.at(-1)?.node === event.node)
          pos = lookarounds.pop()!.pos
        if (event.kind !== 'backtrack')
          expect(event.pos).toBe(pos)
        if (event.kind === 'look')
          lookarounds.push({ node: event.node, pos })
        if (event.kind === 'match')
          pos = event.end
      }
      expect(pos).toBe(end)
    }), { seed: 1, numRuns })
  })
})
