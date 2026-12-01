import type { Outcome } from './support/outcome'

import { describe, expect, it } from 'vitest'
import { parse } from '../src'
import { compileSupported, expectAgreement, expectNativeOutcome } from './support/differential'
import { boundLazyQuantifiers, stickyScan } from './support/native-bugs'
import { engineOutcome, nativeOutcome } from './support/outcome'

const emptyMatch: Outcome = {
  lastIndex: 0,
  match: {
    index: 0,
    captures: [''],
    groups: undefined,
    indices: undefined,
    indexGroups: undefined,
  },
}
const noMatch: Outcome = { lastIndex: 0, match: null }
const otherMatch: Outcome = {
  lastIndex: 0,
  match: {
    ...emptyMatch.match!,
    captures: ['x'],
  },
}

/** Each of these matches the empty string at index 0. V8 before 15.7 returns no match for the first group. */
const affected: [source: string, flags: string, input: string][] = [
  ['[^]*?x^|', '', ''],
  ['[^]*?x^|', '', 'a'],
  ['[^]*?x^|', 'v', ''],
  ['(?:[^]*?x^)?', '', ''],
  ['(?![^]+?x^)', '', 'a'],
  [String.raw`(?![^]+?\S^)`, '', 'ab'],
  [String.raw`(?![^]+?(?:\S^))`, '', 'ab'],
  ['.*?x^|', 's', ''],
  ['(?:^[^]*?x){2}|', '', ''],
]
const unaffected: [source: string, flags: string, input: string][] = [
  ['[^]*x^|', '', ''],
  ['.*?x^|', '', ''],
  ['[^]*?^|', '', ''],
  ['[^]*?x^|', 'm', ''],
  ['[^]{0,9}?x^|', '', ''],
]

function matched(index: number, text: string, lastIndex: number): Outcome {
  return {
    lastIndex,
    match: {
      ...emptyMatch.match!,
      index,
      captures: [text],
    },
  }
}

type SearchCase = [source: string, flags: string, input: string, lastIndex: number, expected: Outcome, wrong: Outcome]

function search(...row: SearchCase): SearchCase {
  return row
}

const pair = '\u{1F600}'
const named: Outcome = {
  lastIndex: 0,
  match: {
    index: 0,
    captures: [pair, pair],
    groups: { last: pair },
    indices: [
      [0, 2],
      [0, 2],
    ],
    indexGroups: {
      last: [0, 2],
    },
  },
}
const namedByCodePoint: Outcome = {
  lastIndex: 0,
  match: {
    ...named.match!,
    indices: [
      [0, 1],
      [0, 1],
    ],
    indexGroups: {
      last: [0, 1],
    },
  },
}

/** V8 14.6 returns something other than `expected` for each of these. */
const searchedByCodeUnit = [
  search(String.raw`\B`, 'gu', `a${pair}`, 0, matched(3, '', 3), matched(1, '', 1)),
  search(String.raw`\B`, 'gv', `a${pair}`, 0, matched(3, '', 3), matched(1, '', 1)),
  search(String.raw`\B`, 'gu', `a${pair}`, 2, matched(3, '', 3), matched(1, '', 1)),
  search(String.raw`\B`, 'gu', `a${pair}`, 2.5, matched(3, '', 3), matched(1, '', 1)),
  search(String.raw`\B`, 'gu', `a${pair}`, Number.NaN, matched(3, '', 3), matched(1, '', 1)),
  search(String.raw`\B`, 'uy', `a${pair}`, 2, noMatch, matched(3, '', 3)),
  search('(?![^])', 'u', `${pair}a`, 0, matched(3, '', 0), noMatch),
  search('[^a-z]$', 'u', pair, 0, matched(0, pair, 0), matched(1, '\uDE00', 0)),
  search('[^0-9]$', 'u', `x${pair}`, 0, matched(1, pair, 0), matched(2, '\uDE00', 0)),
  search(String.raw`[\u{1F600}]$`, 'u', pair, 0, matched(0, pair, 0), matched(1, '\uDE00', 0)),
  search('[^a-z]{0,3}$', 'u', pair + pair, 0, matched(0, pair + pair, 0), matched(1, `\uDE00${pair}`, 0)),
  search(String.raw`[\D]?$`, 'u', pair, 0, matched(0, pair, 0), matched(1, '\uDE00', 0)),
  search('(?<last>[^a-z])$', 'du', pair, 0, named, namedByCodePoint),
]
const searchedByCodePoint = [
  search('.', 'uy', pair, 1, matched(0, pair, 2), matched(1, '\uDE00', 2)),
  search('.', 'gu', pair, -1, matched(0, pair, 2), matched(1, '\uDE00', 2)),
  search('(?:)', 'gu', `a${pair}`, 2, matched(1, '', 1), matched(2, '', 2)),
  search(String.raw`\B`, 'gu', `a${pair}`, 3, matched(3, '', 3), matched(2, '', 2)),
  search(String.raw`\B`, 'gu', `a${pair}`, 4, noMatch, matched(3, '', 3)),
  search(String.raw`\B$`, 'uy', `a${pair}`, 2, noMatch, matched(3, '', 3)),
  search(String.raw`\uDE00`, 'gu', pair, 0, noMatch, matched(1, '\uDE00', 2)),
  search('[^a-z]$', 'u', `${pair}!`, 0, matched(2, '!', 0), noMatch),
  search(String.raw`\u{1F600}$`, 'u', `a${pair}`, 0, matched(1, pair, 0), noMatch),
]
/** The sticky scan gives `wrong` for each of these: it advances by code point, which a search without `u` or `v` does not. */
const searchedWithoutUnicode = [
  search(String.raw`\B`, 'g', `a${pair}`, 0, matched(2, '', 2), matched(3, '', 3)),
  search('[^a-z]$', '', pair, 0, matched(1, '\uDE00', 0), noMatch),
]

describe('native bugs', () => {
  it('bounds every unbounded lazy quantifier by its minimum and the input length', () => {
    const bound = (source: string, inputLength: number) => boundLazyQuantifiers(parse(source), inputLength)
    expect(bound('a*?b+?c{2,}?', 3)).toBe('a{0,4}?b{1,5}?c{2,6}?')
    expect(bound('(?:a*?b)+?', 0)).toBe('(?:a{0,1}?b){1,2}?')
    expect(bound('a*b+c{2,}d??e{1,2}?', 3)).toBe('a*b+c{2,}d??e{1,2}?')
  })

  describe.each(affected)('/%s/%s on %j, which V8 before 15.7 fails to match', (source, flags, input) => {
    const parsed = parse(source, flags)

    it('matches natively once its lazy quantifiers are bounded', () => {
      expect(nativeOutcome(boundLazyQuantifiers(parsed, input.length), flags, input)).toEqual(emptyMatch)
    })

    it('accepts the empty match, whether or not the host has the bug', () => {
      expectNativeOutcome(parsed, input, 0, emptyMatch)
    })

    it('excuses no other outcome', () => {
      expect(() => expectNativeOutcome(parsed, input, 0, otherMatch)).toThrow()
    })

    it('is matched by the interpreter', (context) => {
      const program = compileSupported(source, flags)
      if (!program)
        return context.skip()
      expect(expectAgreement(program, input, 0)).toBe(true)
    })
  })

  describe.each(unaffected)('/%s/%s on %j, which every V8 matches', (source, flags, input) => {
    const parsed = parse(source, flags)

    it('matches natively', () => {
      expectNativeOutcome(parsed, input, 0, emptyMatch)
      expect(nativeOutcome(source, flags, input)).toEqual(emptyMatch)
    })

    it('excuses no disagreement', () => {
      expect(() => expectNativeOutcome(parsed, input, 0, noMatch)).toThrow()
      expect(() => expectNativeOutcome(parsed, input, 0, otherMatch)).toThrow()
    })

    it('is matched by the interpreter', (context) => {
      const program = compileSupported(source, flags)
      if (!program)
        return context.skip()
      expect(expectAgreement(program, input, 0)).toBe(true)
    })
  })
})

describe('native search under u and v', () => {
  describe.each(searchedByCodeUnit)('/%s/%s on %j from %d, which V8 14.6 searches by code unit', (source, flags, input, lastIndex, expected, wrong) => {
    const parsed = parse(source, flags)

    it('has the expected outcome when each attempt is a sticky native call', () => {
      expect(stickyScan(source, flags, input, lastIndex)).toEqual(expected)
    })

    it('accepts the expected outcome, whether or not the host has the bug', () => {
      expectNativeOutcome(parsed, input, lastIndex, expected)
    })

    it('excuses no other outcome', () => {
      expect(() => expectNativeOutcome(parsed, input, lastIndex, wrong)).toThrow()
      expect(() => expectNativeOutcome(parsed, input, lastIndex, { ...expected, lastIndex: expected.lastIndex + 1 })).toThrow()
    })

    it('has the expected outcome in the interpreter', (context) => {
      const program = compileSupported(source, flags)
      if (!program)
        return context.skip()
      expect(engineOutcome(program, input, lastIndex)).toEqual(expected)
      expect(expectAgreement(program, input, lastIndex)).toBe(true)
    })
  })

  describe.each(searchedByCodePoint)('/%s/%s on %j from %d, which every V8 searches by code point', (source, flags, input, lastIndex, expected, wrong) => {
    const parsed = parse(source, flags)

    it('has the expected outcome natively, and when each attempt is a sticky native call', () => {
      expect(nativeOutcome(source, flags, input, lastIndex)).toEqual(expected)
      expect(stickyScan(source, flags, input, lastIndex)).toEqual(expected)
    })

    it('excuses no disagreement', () => {
      expect(() => expectNativeOutcome(parsed, input, lastIndex, wrong)).toThrow()
      expect(() => expectNativeOutcome(parsed, input, lastIndex, { ...expected, lastIndex: expected.lastIndex + 1 })).toThrow()
    })

    it('has the expected outcome in the interpreter', (context) => {
      const program = compileSupported(source, flags)
      if (!program)
        return context.skip()
      expect(engineOutcome(program, input, lastIndex)).toEqual(expected)
      expect(expectAgreement(program, input, lastIndex)).toBe(true)
    })
  })

  describe.each(searchedWithoutUnicode)('/%s/%s on %j from %d, which is searched by code unit', (source, flags, input, lastIndex, expected, wrong) => {
    const parsed = parse(source, flags)

    it('has the expected outcome natively, and another when each attempt is a sticky native call a code point apart', () => {
      expect(nativeOutcome(source, flags, input, lastIndex)).toEqual(expected)
      expect(stickyScan(source, flags, input, lastIndex)).toEqual(wrong)
    })

    it('excuses no disagreement', () => {
      expect(() => expectNativeOutcome(parsed, input, lastIndex, wrong)).toThrow()
    })

    it('has the expected outcome in the interpreter', (context) => {
      const program = compileSupported(source, flags)
      if (!program)
        return context.skip()
      expect(engineOutcome(program, input, lastIndex)).toEqual(expected)
      expect(expectAgreement(program, input, lastIndex)).toBe(true)
    })
  })
})
