import type { Outcome } from './support/outcome'

import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import fc from 'fast-check'
import { beforeAll, describe, expect, it } from 'vitest'
import { parse, supportedFeatures } from '../src'
import { compileSupported, expectAgreement, expectNativeOutcome } from './support/differential'
import { boundLazyQuantifiers, restateModifiers, stickyScan } from './support/native-bugs'
import { engineOutcome, nativeOutcome } from './support/outcome'
import { inputArbitrary, patternArbitrary } from './support/patterns'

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

const kelvin = '\u212A'
const longS = '\u017F'
const emptyGroup: Outcome = {
  lastIndex: 0,
  match: {
    ...emptyMatch.match!,
    captures: [kelvin, ''],
    groups: { group1: '' },
  },
}
function referenced(text: string, group: string): Outcome {
  return {
    lastIndex: 0,
    match: {
      ...emptyMatch.match!,
      captures: [text, group],
    },
  }
}

/** V8 before 15.4 returns something other than `expected` for each of these. */
const leaked = [
  search('(?i:ab|x|y)', '', 'X', 0, matched(0, 'X', 0), emptyMatch),
  search('(?i:ab|x|y)', 'g', 'aX', 0, matched(1, 'X', 2), matched(0, 'a', 1)),
  search('(?i:ab|[xy])', '', 'Y', 0, matched(0, 'Y', 0), emptyMatch),
  search('(?-i:ab|x|y)', 'i', 'Y', 0, noMatch, emptyMatch),
  search('(?-i:)[a-z]', 'iu', 'B', 0, matched(0, 'B', 0), emptyMatch),
  search('(?-i:x)|[a-z]+', 'iu', 'B', 0, matched(0, 'B', 0), emptyMatch),
  search('(?-i:x)|[a-z]+', 'iv', 'B', 0, matched(0, 'B', 0), emptyMatch),
  search('(?:(?-i:x)y)|[a-z]+', 'iu', 'B', 0, matched(0, 'B', 0), emptyMatch),
  search('a{1,1}(?-i:)|[a-z]+', 'iu', 'B', 0, matched(0, 'B', 0), emptyMatch),
  search(String.raw`(?<group1>|(?i:)*)\W+\1`, 'u', kelvin, 0, emptyGroup, referenced(kelvin, '')),
  search(String.raw`(?i:x)|\W`, 'u', kelvin, 0, matched(0, kelvin, 0), emptyMatch),
  search(String.raw`(?i:x)|\w`, 'u', longS, 0, noMatch, emptyMatch),
  search(String.raw`(?i:)\w`, 'u', longS, 0, noMatch, emptyMatch),
  search(String.raw`(?-i:)\W`, 'iu', longS, 0, noMatch, emptyMatch),
  search(String.raw`(?-im:)[^\u{61}-\u{7A}]|z`, 'iu', 'aC\nb:', 0, matched(2, '\n', 0), matched(0, 'a', 0)),
  search(String.raw`(?i:|x)\w`, 'uy', kelvin, 0, noMatch, emptyMatch),
]
/** V8 before 15.4 returns something other than `expected` for each of these once it compiles without regexp optimisation. */
const leakedUnoptimised = [
  search('x|x(?i:b{4,9})', '', 'X', 0, noMatch, emptyMatch),
  search('x|x(?-i:b{4,9})', 'i', 'X', 0, matched(0, 'X', 0), emptyMatch),
  search('(?i:x|y)', '', 'X', 0, matched(0, 'X', 0), emptyMatch),
  search('(?i:(?:x|y)|ab)', '', 'Y', 0, matched(0, 'Y', 0), emptyMatch),
  search('(?i:ab|x|yb)', '', 'X', 0, matched(0, 'X', 0), emptyMatch),
  search('(?i:ab|xb|xc)', '', 'XB', 0, matched(0, 'XB', 0), matched(0, 'X', 0)),
]
/** Every V8 returns `expected` for each of these. `wrong` is the outcome when a flag reaches an atom it does not apply to. */
const scoped = [
  search('(?i:a)b', '', 'AB', 0, noMatch, matched(0, 'AB', 0)),
  search('(?i:a)b', '', 'Ab', 0, matched(0, 'Ab', 0), noMatch),
  search('(?-i:a)b', 'i', 'AB', 0, noMatch, matched(0, 'AB', 0)),
  search('(?i:a(?-i:b)c)', '', 'ABC', 0, noMatch, matched(0, 'ABC', 0)),
  search(String.raw`(a)(?i:\1)`, '', 'aA', 0, referenced('aA', 'a'), noMatch),
  search(String.raw`(?i:(a))\1`, '', 'Aa', 0, noMatch, referenced('Aa', 'A')),
  search('(?s:.)', '', '\n', 0, matched(0, '\n', 0), noMatch),
  search('(?-s:.)', 's', '\n', 0, noMatch, matched(0, '\n', 0)),
  search('(?m:^a)', '', 'b\na', 0, matched(2, 'a', 0), noMatch),
  search('(?-m:^a)', 'm', 'b\na', 0, noMatch, matched(2, 'a', 0)),
  search('[a-z]+', 'iu', 'B', 0, matched(0, 'B', 0), noMatch),
  search('[a-z]+|(?-i:x)', 'iu', 'B', 0, matched(0, 'B', 0), noMatch),
  search('(?-i:[a-z])', 'iu', 'B', 0, noMatch, matched(0, 'B', 0)),
  search(String.raw`\W`, 'u', kelvin, 0, matched(0, kelvin, 0), noMatch),
  search(String.raw`\w`, 'u', longS, 0, noMatch, matched(0, longS, 0)),
  search(String.raw`(?i:\w)`, 'u', longS, 0, matched(0, longS, 0), noMatch),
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

describe('native modifier flags', () => {
  const numRuns = Number(process.env.ENGINE_FUZZ_RUNS) || 2000

  it('restates the i flag around every atom', () => {
    const restate = (source: string, flags = '') => restateModifiers(parse(source, flags))
    expect(restate('(?i:a)b')).toBe('(?i:(?-i:(?i:a)))(?i:(?-i:b))')
    expect(restate('(?-i:a(?i:b))|c*', 'i')).toBe('(?-i:(?i:(?-i:a))(?i:(?-i:(?i:b))))|(?-i:(?i:c))*')
    expect(restate(String.raw`(?s-i:^.[a-b\d]\b)(?<=(x)\1$)`, 'i')).toBe(String.raw`(?s-i:(?i:(?-i:^))(?i:(?-i:.))(?i:(?-i:[a-b\d]))(?i:(?-i:\b)))(?<=((?-i:(?i:x)))(?-i:(?i:\1))(?-i:(?i:$)))`)
    expect(restate(String.raw`\c-`)).toBe(String.raw`(?i:(?-i:\\))(?i:(?-i:c))(?i:(?-i:-))`)
  })

  it('changes no native outcome of a pattern without modifiers', { timeout: 10_000 + numRuns }, () => {
    const features = new Set([...supportedFeatures].filter(feature => feature !== 'modifiers'))
    fc.assert(fc.property(patternArbitrary(features), inputArbitrary(), fc.nat(11), ({ source, flags }, input, lastIndex) => {
      const parsed = parse(source, flags)
      expectNativeOutcome(parsed, input, lastIndex, nativeOutcome(restateModifiers(parsed), flags, input, lastIndex))
    }), { seed: 1, numRuns })
  })

  describe.each(leaked.concat(leakedUnoptimised))('/%s/%s on %j from %d, which V8 before 15.4 can get wrong', (source, flags, input, lastIndex, expected, wrong) => {
    const parsed = parse(source, flags)

    it('has the expected outcome natively once its modifiers are restated', () => {
      expect(nativeOutcome(restateModifiers(parsed), flags, input, lastIndex)).toEqual(expected)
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

  describe('without regexp optimisation', () => {
    const script = `const calls = JSON.parse(require('node:fs').readFileSync(0, 'utf8'))
      console.log(JSON.stringify(calls.map(([source, flags, input]) => [...new RegExp(source, flags).exec(input) ?? []])))`
    let results: string[][]

    beforeAll(() => {
      const calls = leakedUnoptimised.flatMap(([source, flags, input]) => {
        const restated = restateModifiers(parse(source, flags))
        return [
          [source, flags, input],
          [restated, flags, input],
        ]
      })
      results = JSON.parse(execFileSync(process.execPath, ['--no-regexp-optimization', '-e', script], {
        input: JSON.stringify(calls),
        encoding: 'utf8',
        timeout: 30_000,
      }))
    })

    describe.each(leakedUnoptimised.map((row, index) => [...row, index] as const))('/%s/%s on %j', (_source, _flags, _input, _lastIndex, expected, _wrong, index) => {
      const captures = expected.match?.captures ?? []

      it('has another outcome natively', (context) => {
        if (isDeepStrictEqual(results[2 * index], captures))
          context.skip('this V8 keeps modifier flags in their group without regexp optimisation')
        expect(results[2 * index]).not.toEqual(captures)
      })

      it('has the expected outcome natively once its modifiers are restated', () => {
        expect(results[2 * index + 1]).toEqual(captures)
      })
    })
  })

  describe.each(scoped)('/%s/%s on %j from %d, which every V8 gets right', (source, flags, input, lastIndex, expected, wrong) => {
    const parsed = parse(source, flags)

    it('has the expected outcome natively, restated or not', () => {
      expect(nativeOutcome(source, flags, input, lastIndex)).toEqual(expected)
      expect(nativeOutcome(restateModifiers(parsed), flags, input, lastIndex)).toEqual(expected)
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

  describe('a leak in a pattern that V8 14.6 also searches by code unit', () => {
    const source = String.raw`(?-i:)[b-z]|\B`
    const input = `a${pair}B`
    const parsed = parse(source, 'giu')
    const expected = matched(3, 'B', 4)

    it('has the expected outcome when each attempt is a sticky native call on the restated pattern', () => {
      expect(stickyScan(restateModifiers(parsed), 'giu', input, 0)).toEqual(expected)
    })

    it('accepts the expected outcome, whether or not the host has the bugs', () => {
      expectNativeOutcome(parsed, input, 0, expected)
    })

    it('excuses no other outcome', () => {
      expect(() => expectNativeOutcome(parsed, input, 0, matched(1, '', 1))).toThrow()
      expect(() => expectNativeOutcome(parsed, input, 0, { ...expected, lastIndex: 5 })).toThrow()
    })

    it('has the expected outcome in the interpreter', (context) => {
      const program = compileSupported(source, 'giu')
      if (!program)
        return context.skip()
      expect(engineOutcome(program, input, 0)).toEqual(expected)
      expect(expectAgreement(program, input, 0)).toBe(true)
    })
  })
})
