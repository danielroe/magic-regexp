import type { TraceEvent } from '../src'

import { describe, expect, it } from 'vitest'
import { compile, createCoverage, eventAt, exec, parse, trace } from '../src'
import { stickyScan } from './support/native-bugs'
import { engineOutcome } from './support/outcome'

function events(source: string, flags: string, input: string, lastIndex = 0): TraceEvent[] {
  const recorded = trace(compile(parse(source, flags)), input, { lastIndex })
  return Array.from({ length: recorded.length }, (_, index) => eventAt(recorded, index))
}

/** Fails unless the call returns what one native attempt per code point start position returns. */
function expectStickyScan(source: string, flags: string, input: string, lastIndex = 0) {
  expect(engineOutcome(compile(parse(source, flags)), input, lastIndex)).toEqual(stickyScan(source, flags, input, lastIndex))
}

describe('unicode mode', () => {
  it('reads one code point per atom, forwards and backwards', () => {
    const forwards = events('.\\u{1F600}', 'u', 'a\u{1F600}').filter(event => event.kind === 'match')
    expect(forwards).toEqual([
      {
        kind: 'match',
        node: 2,
        pos: 0,
        end: 1,
      },
      {
        kind: 'match',
        node: 3,
        pos: 1,
        end: 3,
      },
    ])

    const backwards = events('(?<=\\u{1F600})x', 'u', '\u{1F600}x').filter(event => event.kind === 'match' && event.end < event.pos)
    expect(backwards).toEqual([
      {
        kind: 'match',
        node: 4,
        pos: 2,
        end: 0,
      },
    ])
  })

  it('starts an attempt at the pair when `lastIndex` falls between its code units', () => {
    const recorded = trace(compile(parse('.', 'uy')), '\u{1F600}', { lastIndex: 1 })
    expect(eventAt(recorded, 0)).toEqual({ kind: 'attempt', pos: 0 })
    expect(recorded.status).toBe('match')
    expectStickyScan('.', 'uy', '\u{1F600}', 1)
    expect(stickyScan('.', 'uy', '\u{1F600}', 1).match!.index).toBe(0)
  })

  it('walks by code point, so no attempt starts between the two units of a pair', () => {
    const attempts = events('\\B', 'gu', 'a\u{1F600}').filter(event => event.kind === 'attempt')
    expect(attempts).toEqual([
      { kind: 'attempt', pos: 0 },
      { kind: 'attempt', pos: 1 },
      { kind: 'attempt', pos: 3 },
    ])
    expectStickyScan('\\B', 'gu', 'a\u{1F600}')
    expect(stickyScan('\\B', 'gu', 'a\u{1F600}', 0).match!.index).toBe(3)

    expect(exec(compile(parse('\\uDE00', 'gu')), 'a\u{1F600}').status).toBe('no-match')
    expectStickyScan('\\uDE00', 'gu', 'a\u{1F600}')

    expect(exec(compile(parse('\\B|a', 'uy')), 'aa\u{1F600}', { lastIndex: 3 }).status).toBe('no-match')
    expectStickyScan('\\B|a', 'uy', 'aa\u{1F600}', 3)

    expect(exec(compile(parse('$', 'uy')), 'aa\u{1F600}', { lastIndex: 3 }).status).toBe('no-match')
    expectStickyScan('$', 'uy', 'aa\u{1F600}', 3)

    expect(exec(compile(parse('[^a-z]$', 'u')), '\u{1F600}').status).toBe('match')
    expectStickyScan('[^a-z]$', 'u', '\u{1F600}')
    expect(stickyScan('[^a-z]$', 'u', '\u{1F600}', 0).match!.index).toBe(0)
  })

  it('compares a backreference by character, not by code unit', () => {
    expect(exec(compile(parse('(\\uD83D)\\1', 'gu')), '\uD83D\uD83D\uDE00').status).toBe('no-match')
    expectStickyScan('(\\uD83D)\\1', 'gu', '\uD83D\uD83D\uDE00')

    expect(exec(compile(parse('(\\uDE00).(?<=\\1)', 'u')), '\uDE00\u{1F600}').status).toBe('no-match')
    expectStickyScan('(\\uDE00).(?<=\\1)', 'u', '\uDE00\u{1F600}')
  })

  it('credits the class member the matched code point belongs to', () => {
    const coverage = createCoverage(compile(parse('[\\u{1F600}x]', 'u')))
    coverage.exec('\u{1F600}')
    const members = coverage.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'member')
    expect(members.map(slot => slot.hits)).toEqual([1, 0])
  })

  it('credits the member a negated class refused, forwards and backwards', () => {
    const forward = createCoverage(compile(parse('[^\\u{1F600}\\uDE00]', 'gu')))
    forward.exec('\u{1F600}')
    const excluded = forward.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'excluded')
    expect(excluded.map(slot => slot.hits)).toEqual([1, 0])

    const backward = createCoverage(compile(parse('(?<=[^\\u{1F600}\\uD83D])x', 'u')))
    backward.exec('\u{1F600}x')
    const refused = backward.report().units.flatMap(unit => unit.slots).filter(slot => slot.kind === 'excluded')
    expect(refused.map(slot => slot.hits)).toEqual([1, 0])
  })
})
