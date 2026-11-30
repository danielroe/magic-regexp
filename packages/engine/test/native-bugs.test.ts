import type { Outcome } from './support/outcome'

import { describe, expect, it } from 'vitest'
import { parse } from '../src'
import { compileSupported, expectAgreement, expectNativeOutcome } from './support/differential'
import { boundLazyQuantifiers } from './support/native-bugs'
import { nativeOutcome } from './support/outcome'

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
