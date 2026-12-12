import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { diff } from '../src'

function compare(before: string, after: string, beforeFlags = '', afterFlags = ''): ReturnType<typeof diff> {
  return diff(parse(before, beforeFlags), parse(after, afterFlags))
}

describe('a changed pattern', () => {
  it('names the shortest text the wider one matches and the narrower one does not', () => {
    expect(compare(String.raw`\d+-\d+-\d+`, String.raw`^\d{4}-\d{2}-\d{2}$`)).toEqual({
      kind: 'different',
      text: '0-0-0',
      matchedBy: 'before',
    })
  })

  it('names the text an optional part added', () => {
    expect(compare('colou?r', 'color')).toEqual({ kind: 'different', text: 'colour', matchedBy: 'before' })
  })

  it('names the shortest text the narrower one matches and the wider one does not', () => {
    expect(compare('color', 'colou?r')).toEqual({ kind: 'different', text: 'colour', matchedBy: 'after' })
  })

  it('reads the `i` flag', () => {
    const result = compare('abc', 'abc', 'i')
    expect(result).toEqual({ kind: 'different', text: 'abC', matchedBy: 'before' })
    expect((result as { text: string }).text).toContain('C')
  })

  it('reads the `m` flag', () => {
    expect(compare('^a', '^a', '', 'm')).toEqual({ kind: 'different', text: '\na', matchedBy: 'after' })
  })

  it('reads the `s` flag', () => {
    expect(compare('.', '[\\s\\S]')).toEqual({ kind: 'different', text: '\n', matchedBy: 'after' })
    expect(compare('.', '.', '', 's')).toEqual({ kind: 'different', text: '\n', matchedBy: 'after' })
  })

  it('reads the `y` flag', () => {
    expect(compare('a', 'a', 'y')).toEqual({ kind: 'different', text: '!a', matchedBy: 'after' })
  })
})

describe('two spellings of one language', () => {
  it.each([
    ['a|b', '[ab]'],
    ['a+', 'aa*'],
    ['(?:ab)*', '(?:ab)*?'],
    ['abc', 'abc'],
    ['^', '$'],
    [String.raw`\D`, '[^0-9]'],
  ])('calls %s and %s equivalent', (before, after) => {
    expect(compare(before, after)).toEqual({ kind: 'equivalent' })
  })

  it('looks through the `i` flag on classes and escapes', () => {
    expect(compare('k', 'K', 'i', 'i')).toEqual({ kind: 'equivalent' })
    expect(compare('[^a]', '[^A]', 'i', 'i')).toEqual({ kind: 'equivalent' })
    expect(compare('s', 'ſ', 'iu', 'iu')).toEqual({ kind: 'equivalent' })
    expect(compare('ß', 'ẞ', 'iu', 'iu')).toEqual({ kind: 'equivalent' })
    expect(compare(String.raw`[a-z]`, '\\w', 'iu')).toEqual({
      kind: 'different',
      text: '0',
      matchedBy: 'after',
    })
  })
})

describe('unicode properties', () => {
  it('names a non-ASCII letter a property matches and ASCII does not', () => {
    expect(compare('\\p{Lu}', '[A-Z]', 'u', '')).toEqual({ kind: 'different', text: 'À', matchedBy: 'before' })
  })

  it('compares a property with the classes it stands for', () => {
    expect(compare('\\p{L}', '[\\p{Ll}\\p{Lu}\\p{Lt}\\p{Lm}\\p{Lo}]', 'u', 'u')).toEqual({ kind: 'equivalent' })
    expect(compare('\\P{L}', '[^\\p{L}]', 'u', 'u')).toEqual({ kind: 'equivalent' })
    expect(diff(parse('\\p{Lu}', 'u'), parse('\\p{L}', 'u')).kind).toBe('different')
  })

  it('matches the surrogate block exactly', () => {
    expect(compare('\\p{Cs}', '[\\uD800-\\uDFFF]', 'u', 'u')).toEqual({ kind: 'equivalent' })
  })

  it('reads `i` as simple case folding, so U+0130 stays in `Lu` alone', () => {
    expect(compare('\\p{Lu}', '\\p{Ll}', 'iu', 'iu')).toEqual({ kind: 'different', text: 'İ', matchedBy: 'before' })
  })
})

describe('word boundaries', () => {
  it.each([
    ['\\b', '\\B', '', ''],
    ['\\bfoo\\b', 'foo', '', ''],
    ['(?:^|\\b)a', 'a', 'm', 'm'],
  ])('reads the boundary in %s against %s', (before, after, beforeFlags, afterFlags) => {
    expect(compare(before, after, beforeFlags, afterFlags).kind).toBe('different')
  })

  it('knows what a boundary does not change', () => {
    expect(compare('\\b\\w+\\b', '\\w+')).toEqual({ kind: 'equivalent' })
  })

  it('refuses a boundary in unicode mode, where the engine and the runtime disagree', () => {
    const reason = 'word boundaries in unicode mode are outside what the diff can compare'
    expect(compare('\\b', '\\b', 'iu', 'u')).toEqual({ kind: 'unknown', reason })
    expect(compare('\\bſ', 'ſ', 'u', 'u')).toEqual({ kind: 'unknown', reason })
  })
})

describe('syntax the comparison cannot model', () => {
  it('refuses lookarounds', () => {
    expect(compare('a(?=b)', 'ab')).toEqual({
      kind: 'unknown',
      reason: 'lookarounds are outside what the diff can compare',
    })
  })

  it('refuses backreferences', () => {
    expect(compare('(a)\\1', 'aa')).toEqual({
      kind: 'unknown',
      reason: 'backreferences are outside what the diff can compare',
    })
  })

  it('refuses properties of strings', () => {
    expect(compare('\\p{RGI_Emoji}', 'a', 'v', 'v')).toEqual({
      kind: 'unknown',
      reason: 'properties of strings are outside what the diff can compare',
    })
  })

  it('refuses class strings that are not exactly one character', () => {
    for (const source of ['[\\q{ab}]', '[\\q{}]']) {
      expect(compare(source, 'ab', 'v', 'v')).toEqual({
        kind: 'unknown',
        reason: 'class strings that are not exactly one character are outside what the diff can compare',
      })
    }
  })

  it('compares single-character class strings', () => {
    expect(compare('[\\q{a}]', 'a', 'v', 'v')).toEqual({ kind: 'equivalent' })
  })

  it('refuses class strings under the `i` flag', () => {
    expect(compare('[\\q{A}]', '[\\q{a}]', 'iv', 'iv')).toEqual({
      kind: 'unknown',
      reason: 'class strings under the i flag are outside what the diff can compare',
    })
  })

  it('refuses patterns too large to search', () => {
    expect(diff(parse('a{0,3000}'), parse('a{0,3001}'), { maxStates: 100 })).toEqual({
      kind: 'unknown',
      reason: 'the patterns are too large to compare',
    })
    for (const maxStates of [0, -5])
      expect(diff(parse('a'), parse('b'), { maxStates })).toEqual({ kind: 'unknown', reason: 'the patterns are too large to compare' })
    expect(diff(parse('a{1000000}'), parse('b'), { maxStates: Number.NaN })).toEqual({
      kind: 'unknown',
      reason: 'the patterns are too large to compare',
    })
  })

  it('refuses a set expression nested deeper than it can walk', () => {
    expect(diff(parse(`[a${'&&a'.repeat(2000)}]`, 'v'), parse('a', 'v'))).toEqual({
      kind: 'unknown',
      reason: 'the patterns are too large to compare',
    })
  })

  it('refuses classes that split the surrogate range', () => {
    const reason = 'classes that tell lone surrogate code units apart are outside what the diff can compare'
    expect(compare('[\\uD800-\\uD801]', '.', '', 'u')).toEqual({ kind: 'unknown', reason })
    expect(compare('.', '[\\uD800-\\uD801]', 'u', '')).toEqual({ kind: 'unknown', reason })
    expect(compare('[\\uD800-\\uD801]', '[\\uD800\\uD801]', 'u', 'u')).toEqual({ kind: 'unknown', reason })
  })
})

describe('the answer', () => {
  it('is the same whichever side is asked first', () => {
    const result = compare('colou?r', 'color')
    expect(compare('color', 'colou?r')).toEqual({
      kind: 'different',
      text: 'colour',
      matchedBy: 'after',
    })
    expect(result).toEqual({ kind: 'different', text: 'colour', matchedBy: 'before' })
  })

  it('is `equivalent` for a pattern compared with itself, whatever syntax it holds', () => {
    for (const [source, flags] of [
      ['a+', ''],
      ['(?=a)b', 'i'],
      ['(a)\\1', ''],
      ['\\p{L}', 'u'],
      ['\\b', 'm'],
    ] as const) {
      expect(diff(parse(source, flags), parse(source, flags))).toEqual({ kind: 'equivalent' })
    }
  })

  it('reads code points in unicode mode and code units without it', () => {
    expect(compare('^.$', '^..$', 'u')).toEqual({ kind: 'different', text: '!', matchedBy: 'before' })
    expect(compare('^..$', '^..$', '', 'u')).toEqual({ kind: 'different', text: '𐀀', matchedBy: 'before' })
  })
})
