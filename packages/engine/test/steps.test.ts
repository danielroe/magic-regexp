import { describe, expect, it } from 'vitest'
import { compile, createStepHistogram, exec, parse, stepsByPosition, trace } from '../src'

describe('steps per input position', () => {
  it('counts the events emitted at each offset, with one more cell for the end of the input', () => {
    const recorded = trace(compile(parse('ab|ac')), 'ac')
    expect([
      ...stepsByPosition(recorded),
    ]).toEqual([6, 2, 1])
  })

  it('adds up to the number of steps', () => {
    const recorded = trace(compile(parse('(?:a*)*b')), 'aa')
    const counts = stepsByPosition(recorded)
    expect([...counts]).toEqual([11, 24, 51])
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(recorded.steps)
  })

  it('counts live without a stored trace', () => {
    const program = compile(parse('(?:a|ab)*c'))
    const input = 'aabaab'
    const histogram = createStepHistogram(input.length)
    exec(program, input, { sink: histogram.sink })
    expect(histogram.counts).toEqual(stepsByPosition(trace(program, input)))
  })

  it('shows catastrophic backtracking as counts that double with each extra character', () => {
    const program = compile(parse('(?:a|a)*b'))
    const steps = (length: number) => exec(program, 'a'.repeat(length)).steps
    expect(steps(4)).toBe(524)
    expect(steps(8)).toBe(9136)
    expect(steps(12)).toBe(147_348)

    const counts = [
      ...stepsByPosition(trace(program, 'aaaaaaaa')),
    ]
    expect(counts).toEqual([
      11,
      29,
      65,
      137,
      281,
      569,
      1145,
      2297,
      4602,
    ])
  })

  it('covers only the stored part of a truncated trace', () => {
    const recorded = trace(compile(parse('(?:a|a)*b')), 'aaaaaaaa', { maxEvents: 100 })
    expect(stepsByPosition(recorded).reduce((sum, count) => sum + count, 0)).toBe(100)
  })
})
