import type { MagicRegExp } from '../src'

import { expectTypeOf } from 'expect-type'
import { describe, expect, it } from 'vitest'
import { caseInsensitive, createRegExp, dotAll, multiline, unicode, unicodeSets } from '../src'
import { anyChar, anyOf, carriageReturn, char, charIn, charNotIn, digit, exactly, letter, linefeed, maybe, not, oneOrMore, raw, tab, unicodeProperty, whitespace, word, wordBoundary, wordChar } from '../src/core/inputs'
import { extractRegExp } from './utils'

describe('inputs', () => {
  it('charIn', () => {
    const input = charIn('fo]^')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[fo\\\\\\]\\\\\\^\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[fo\\]\\^]'>()
  })
  it('charIn.orChar', () => {
    const input = charIn('a').orChar('b')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[ab\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[ab]'>()
  })
  it('charIn.orChar.from', () => {
    const input = charIn('a').orChar.from('a', 'b')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[aa-b\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[aa-b]'>()
  })
  it('charIn.orChar offers only from before it is called', () => {
    const { orChar } = charIn('a')
    // @ts-expect-error orChar is not a class until it is called
    expect(() => orChar.andChar('b')).toThrow(TypeError)
    // @ts-expect-error orChar is not a class until it is called
    expect(() => orChar.orString('b')).toThrow(TypeError)
  })
  it('charIn.from', () => {
    const input = charIn.from('a', 'b')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[a-b\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[a-b]'>()
  })
  it('charNotIn', () => {
    const input = charNotIn('fo^-')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[\\^fo\\\\\\^\\\\-\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[^fo\\^\\-]'>()
  })
  it('charNotIn.orChar', () => {
    const input = charNotIn('a').orChar('b')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[\\^ab\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[^ab]'>()
  })
  it('charNotIn.orChar.from', () => {
    const input = charNotIn('a').orChar.from('a', 'b')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[\\^aa-b\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[^aa-b]'>()
  })
  it('charNotIn.from', () => {
    const input = charNotIn.from('a', 'b')
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[\\^a-b\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[^a-b]'>()
  })
  it('charIn with a character class as a member', () => {
    const input = charIn(digit, letter)
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[\\\\da-zA-Z\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[\\da-zA-Z]'>()

    const anchored = new RegExp(`^(?:${input})$`)
    expect(anchored.test('1')).toBe(true)
    expect(anchored.test('a')).toBe(true)
    expect(anchored.test('-')).toBe(false)
  })
  it('charIn mixes strings, ranges and classes', () => {
    const input = charIn('_', charIn.from('a', 'f'), digit)
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[_a-f\\\\d\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[_a-f\\d]'>()
  })
  it('escapes a character that a character class reserves under both u and v', () => {
    for (const character of [
      '(',
      ')',
      '[',
      ']',
      '{',
      '}',
      '/',
      '|',
      '-',
      '\\',
      '^',
    ]) {
      const input = charIn(character)
      for (const flags of ['u', 'v'] as const) {
        const anchored = new RegExp(`^(?:${input})$`, flags)
        expect(anchored.test(character), `${input} under ${flags}`).toBe(true)
        expect(anchored.test('a'), `${input} under ${flags}`).toBe(false)
      }
    }
    expectTypeOf(extractRegExp(charIn('()'))).toEqualTypeOf<'[\\(\\)]'>()
  })
  it('escapes a punctuator that v mode reserves when it appears twice', () => {
    for (const doubled of [
      '&&',
      '!!',
      '##',
      '..',
      '**',
      '++',
      '??',
      '::',
      '~~',
      '@@',
    ]) {
      const input = charIn(`a${doubled}b`)
      for (const flags of ['u', 'v'] as const) {
        const anchored = new RegExp(`^(?:${input})$`, flags)
        for (const character of ['a', doubled[0], 'b'])
          expect(anchored.test(character), `${input} under ${flags} matches ${character}`).toBe(true)
        expect(anchored.test('c'), `${input} under ${flags} matches c`).toBe(false)
      }
    }
    expectTypeOf(extractRegExp(charIn('&&'))).toEqualTypeOf<'[\\x26&]'>()
    expectTypeOf(extractRegExp(charIn('a&&b'))).toEqualTypeOf<'[a&\\x26b]'>()
  })
  it('escapes a punctuator that starts a class member', () => {
    const input = charIn('a&', '&b')
    expect(input.toString()).toMatchInlineSnapshot(`"[a&\\x26b]"`)
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    for (const character of ['a', '&', 'b'])
      expect(anchored.test(character), `${input} matches ${character}`).toBe(true)
    expect(anchored.test('c')).toBe(false)

    const negated = charNotIn('&', charIn('&x'))
    for (const character of ['&', 'x'])
      expect(new RegExp(`^(?:${negated})$`, 'v').test(character), `${negated} matches ${character}`).toBe(false)
    expect(new RegExp(`^(?:${negated})$`, 'v').test('y')).toBe(true)
  })
  it('escapes each member of a union', () => {
    const start = '!' as '!' | 'a'
    const input = charIn.from(start, 'z')
    expect(input.toString()).toMatchInlineSnapshot(`"[\\x21-z]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[\\x21-z]' | '[a-z]'>()
  })
  it('escapes a long class member', () => {
    const input = charIn('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-')
    expect(input.toString()).toMatchInlineSnapshot(`"[abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\\-]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\\-]'>()
  })
  it('keeps the unknown end of a class member', () => {
    const member = 'a-b' as `a-${string}`
    const input = charIn(member)
    expect(input.toString()).toMatchInlineSnapshot(`"[a\\-b]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<`[a\\-${string}]`>()
  })
  it('widens a class member after a placeholder', () => {
    const member = 'a!!' as `a${string}!`
    const input = charIn(member)
    expect(input.toString()).toMatchInlineSnapshot(`"[a!\\x21]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<`[a${string}]`>()

    const signed = charIn('+1!' as `${number}!`)
    expect(signed.toString()).toMatchInlineSnapshot(`"[\\x2b1!]"`)
    expectTypeOf(extractRegExp(signed)).toEqualTypeOf<`[${string}]`>()
  })
  it('charIn keeps a hyphen in a string a literal character', () => {
    const input = charIn('1-9')
    const anchored = new RegExp(`^(?:${input})$`)
    expect(anchored.test('-')).toBe(true)
    expect(anchored.test('5')).toBe(false)
  })
  it('charIn widens the class when the members are typed as string', () => {
    const members: string[] = ['a', 'bc']
    const input = charIn(...members)
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[abc\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<`[${string}]`>()
  })
  it('charIn inlines a positive class and nests a negated one', () => {
    const inlined = charIn(letter, '_')
    expect(new RegExp(inlined as any)).toMatchInlineSnapshot(`/\\[a-zA-Z_\\]/`)
    expectTypeOf(extractRegExp(inlined)).toEqualTypeOf<'[a-zA-Z_]'>()

    const nested = charIn(not.tab)
    expect(new RegExp(nested as any, 'v')).toMatchInlineSnapshot(`/\\[\\[\\^\\\\t\\]\\]/v`)
    expectTypeOf(extractRegExp(nested)).toEqualTypeOf<'[[^\\t]]'>()
    const anchored = new RegExp(`^(?:${nested})$`, 'v')
    expect(anchored.test('\t')).toBe(false)
    expect(anchored.test('a')).toBe(true)

    const nestedCharNotIn = charIn('_', charNotIn('a'))
    expect(new RegExp(nestedCharNotIn as any, 'v')).toMatchInlineSnapshot(`/\\[_\\[\\^a\\]\\]/v`)
    expectTypeOf(extractRegExp(nestedCharNotIn)).toEqualTypeOf<'[_[^a]]'>()
  })
  it('charNotIn with a character class as a member', () => {
    const input = charNotIn(whitespace, '-')
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[\\^\\\\s\\\\-\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[^\\s\\-]'>()

    const anchored = new RegExp(`^(?:${input})$`)
    expect(anchored.test(' ')).toBe(false)
    expect(anchored.test('-')).toBe(false)
    expect(anchored.test('a')).toBe(true)
  })
  it('orChar with class members', () => {
    const input = charIn('a').orChar('b', whitespace)
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[ab\\\\s\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[ab\\s]'>()

    const negated = charNotIn('a').orChar(digit)
    expect(new RegExp(negated as any)).toMatchInlineSnapshot(`/\\[\\^a\\\\d\\]/`)
    expectTypeOf(extractRegExp(negated)).toEqualTypeOf<'[^a\\d]'>()
    const anchored = new RegExp(`^(?:${negated})$`)
    expect(anchored.test('5')).toBe(false)
    expect(anchored.test('b')).toBe(true)
  })
  it('andChar keeps only the characters of both classes', () => {
    const input = charIn.from('a', 'z').andChar('aeiouy')
    expect(input.toString()).toMatchInlineSnapshot(`"[[a-z]&&[aeiouy]]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[[a-z]&&[aeiouy]]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    expect(anchored.test('a')).toBe(true)
    expect(anchored.test('b')).toBe(false)

    const digits = charNotIn('abc').andChar(digit)
    expect(digits.toString()).toMatchInlineSnapshot(`"[[^abc]&&[\\d]]"`)
    expectTypeOf(extractRegExp(digits)).toEqualTypeOf<'[[^abc]&&[\\d]]'>()
    const digitOnly = new RegExp(`^(?:${digits})$`, 'v')
    expect(digitOnly.test('1')).toBe(true)
    expect(digitOnly.test('a')).toBe(false)
    expect(digitOnly.test('-')).toBe(false)
  })
  it('notChar removes the characters of another class', () => {
    const input = charIn.from('a', 'z').notChar('aeiou')
    expect(input.toString()).toMatchInlineSnapshot(`"[[a-z]--[aeiou]]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[[a-z]--[aeiou]]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    expect(anchored.test('b')).toBe(true)
    expect(anchored.test('a')).toBe(false)
    expect(anchored.test('1')).toBe(false)
  })
  it('nests one set operation inside the next', () => {
    const input = charIn.from('a', 'z').andChar('aeiouy').notChar('y')
    expect(input.toString()).toMatchInlineSnapshot(`"[[[a-z]&&[aeiouy]]--[y]]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[[[a-z]&&[aeiouy]]--[y]]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    expect(anchored.test('a')).toBe(true)
    expect(anchored.test('y')).toBe(false)
  })
  it('nests a set operation that is a member of another class', () => {
    const input = charIn('x', charIn.from('a', 'z').notChar('q'))
    expect(input.toString()).toMatchInlineSnapshot(`"[x[[a-z]--[q]]]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[x[[a-z]--[q]]]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    expect(anchored.test('x')).toBe(true)
    expect(anchored.test('m')).toBe(true)
    expect(anchored.test('q')).toBe(false)
  })
  it('adds characters around a set operation through charIn', () => {
    const input = charIn(charIn.from('a', 'z').notChar('aeiou'), '1')
    expect(input.toString()).toMatchInlineSnapshot(`"[[[a-z]--[aeiou]]1]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[[[a-z]--[aeiou]]1]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    expect(anchored.test('b')).toBe(true)
    expect(anchored.test('1')).toBe(true)
    expect(anchored.test('a')).toBe(false)
  })
  it('offers only set operations on a set operation', () => {
    const operation = charIn.from('a', 'z').notChar('aeiou')
    const chained = operation.andChar('bcdfg')
    expect(chained.toString()).toMatchInlineSnapshot(`"[[[a-z]--[aeiou]]&&[bcdfg]]"`)
    expectTypeOf(extractRegExp(chained)).toEqualTypeOf<'[[[a-z]--[aeiou]]&&[bcdfg]]'>()

    for (const setOperation of [operation, chained]) {
      // @ts-expect-error a set operation cannot add characters
      expect(() => setOperation.orChar('b')).toThrow(TypeError)
      // @ts-expect-error a set operation cannot add a range
      expect(() => setOperation.from('a', 'b')).toThrow(TypeError)
      // @ts-expect-error a set operation cannot add whole strings
      expect(() => setOperation.orString('ab')).toThrow(TypeError)
    }
  })
  it('orString adds whole strings to a class', () => {
    const input = charIn('xyz').orString('abc', 'def')
    expect(input.toString()).toMatchInlineSnapshot(`"[xyz\\q{abc|def}]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[xyz\\q{abc|def}]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'v')
    expect(anchored.test('x')).toBe(true)
    expect(anchored.test('abc')).toBe(true)
    expect(anchored.test('ab')).toBe(false)

    const escaped = charIn.orString('a|b', 'c}d', 'e&&f')
    expect(escaped.toString()).toMatchInlineSnapshot(`"[\\q{a\\|b|c\\}d|e&\\x26f}]"`)
    expectTypeOf(extractRegExp(escaped)).toEqualTypeOf<'[\\q{a\\|b|c\\}d|e&\\x26f}]'>()
    const escapedRegExp = new RegExp(`^(?:${escaped})$`, 'v')
    for (const string of ['a|b', 'c}d', 'e&&f'])
      expect(escapedRegExp.test(string), `${escaped} matches ${string}`).toBe(true)
    expect(escapedRegExp.test('a')).toBe(false)

    const strings: string[] = ['ab', 'cd']
    const widened = charIn('x').orString(...strings)
    expectTypeOf(extractRegExp(widened)).toEqualTypeOf<`[x\\q{${string}}]`>()
    expect(new RegExp(`^(?:${widened})$`, 'v').test('ab')).toBe(true)
  })
  it('orString types a rest tail that can be empty', () => {
    const strings: ['ab', ...string[]] = ['ab']
    const input = charIn.orString(...strings)
    expect(input.toString()).toMatchInlineSnapshot(`"[\\q{ab}]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<`[\\q{ab${string}}]`>()
  })
  it('combines a property with a set operation under the v flag', () => {
    const greek = charIn(unicodeProperty('Script', 'Greek')).andChar(unicodeProperty('Letter'))
    expect(greek.toString()).toMatchInlineSnapshot(`"[[\\p{Script=Greek}]&&[\\p{Letter}]]"`)
    expectTypeOf(extractRegExp(greek)).toEqualTypeOf<'[[\\p{Script=Greek}]&&[\\p{Letter}]]'>()
    expect(new RegExp(`^(?:${greek})$`, 'v').test('α')).toBe(true)
    expect(new RegExp(`^(?:${greek})$`, 'v').test('a')).toBe(false)

    const emoji = charIn(unicodeProperty('RGI_Emoji'))
    expect(new RegExp(`^(?:${emoji})$`, 'v').test('😀')).toBe(true)
  })
  it('unicodeSets creates a v-mode regex', () => {
    const regExp = createRegExp(charIn.from('a', 'z').notChar('aeiou'), [unicodeSets])
    expect(regExp).toMatchInlineSnapshot(`/\\[\\[a-z\\]--\\[aeiou\\]\\]/v`)
    expectTypeOf(regExp).toEqualTypeOf<MagicRegExp<'/[[a-z]--[aeiou]]/v', [], 'v', [string]>>()
  })
  it('anyOf', () => {
    const values = [
      'fo/o',
      'bar',
      'baz',
      oneOrMore('this'),
    ] as const
    const input = anyOf(...values)
    const regexp = new RegExp(input as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?:fo\\\\/o\\|bar\\|baz\\|\\(\\?:this\\)\\+\\)/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'(?:fo\\/o|bar|baz|(?:this)+)'>()
    for (const value of values.slice(0, -1) as string[]) {
      expect(regexp.test(value)).toBeTruthy()
      expect(regexp.exec(value)?.[1]).toBeUndefined()
    }
    expect(regexp.test('qux')).toBeFalsy()
  })
  it('char', () => {
    const input = char
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\./')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'.'>()
  })
  it('anyChar', () => {
    const input = anyChar
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[\\\\s\\\\S\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[\\s\\S]'>()
    expectTypeOf(extractRegExp(anyChar.times.any())).toEqualTypeOf<'[\\s\\S]*'>()
    const anchored = new RegExp(`^(?:${input})$`)
    expect(anchored.test('a')).toBe(true)
    expect(anchored.test('\n')).toBe(true)
    expect(new RegExp(`^(?:${char})$`).test('\n')).toBe(false)
  })
  it('anyChar in a quantifier and a group', () => {
    const input = createRegExp('<script>', anyChar.times.any.fewest().groupedAs('code'), '</script>')
    expect(input).toMatchInlineSnapshot(`/<script>\\(\\?<code>\\[\\\\s\\\\S\\]\\*\\?\\)<\\\\/script>/`)
    expect(input.exec('<script>foo\nbar</script>')?.groups).toEqual({ code: 'foo\nbar' })
    expect(input.test('<script></script>')).toBe(true)
  })
  it('anyChar as a character class member', () => {
    const input = charIn(anyChar, '_')
    expect(new RegExp(input as any)).toMatchInlineSnapshot(`/\\[\\\\s\\\\S_\\]/`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[\\s\\S_]'>()

    const negated = charNotIn(anyChar)
    expect(new RegExp(negated as any)).toMatchInlineSnapshot(`/\\[\\^\\\\s\\\\S\\]/`)
    expectTypeOf(extractRegExp(negated)).toEqualTypeOf<'[^\\s\\S]'>()
    expect(new RegExp(`^(?:${negated})$`).test('a')).toBe(false)
  })
  it('maybe', () => {
    const input = maybe('foo')
    const regexp = new RegExp(input as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?:foo\\)\\?/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'(?:foo)?'>()

    const nestedInputWithGroup = maybe(exactly('foo').groupedAs('groupName'))
    expectTypeOf(createRegExp(nestedInputWithGroup)).toEqualTypeOf<
      MagicRegExp<'/(?<groupName>foo)?/', [['groupName', 'foo' | undefined]], never, [string]>
    >()

    const multi = maybe('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot(
      '/\\(\\?:foo\\(\\?<groupName>\\(\\?:foo\\)\\?\\)bar\\)\\?/',
    )
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'(?:foo(?<groupName>(?:foo)?)bar)?'>()
  })
  it('maybe.fewest', () => {
    const input = maybe.fewest('foo')
    expect(input.toString()).toMatchInlineSnapshot(`"(?:foo)??"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'(?:foo)??'>()

    const nestedInputWithGroup = maybe.fewest(exactly('foo').groupedAs('groupName'))
    expectTypeOf(createRegExp(nestedInputWithGroup)).toEqualTypeOf<
      MagicRegExp<'/(?<groupName>foo)??/', [['groupName', 'foo' | undefined]], never, [string]>
    >()
  })
  it('oneOrMore', () => {
    const input = oneOrMore('foo')
    const regexp = new RegExp(input as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?:foo\\)\\+/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'(?:foo)+'>()

    const nestedInputWithGroup = oneOrMore(exactly('foo').groupedAs('groupName'))
    expectTypeOf(createRegExp(nestedInputWithGroup)).toEqualTypeOf<
      MagicRegExp<'/(?<groupName>foo)+/', [['groupName', 'foo']], never, [string]>
    >()

    const multi = oneOrMore('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot(
      '/\\(\\?:foo\\(\\?<groupName>\\(\\?:foo\\)\\+\\)bar\\)\\+/',
    )
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'(?:foo(?<groupName>(?:foo)+)bar)+'>()
  })
  it('oneOrMore.fewest', () => {
    const input = oneOrMore.fewest('foo')
    expect(input.toString()).toMatchInlineSnapshot(`"(?:foo)+?"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'(?:foo)+?'>()

    const nestedInputWithGroup = oneOrMore.fewest(exactly('foo').groupedAs('groupName'))
    expectTypeOf(createRegExp(nestedInputWithGroup)).toEqualTypeOf<
      MagicRegExp<'/(?<groupName>foo)+?/', [['groupName', 'foo']], never, [string]>
    >()
  })
  it('exactly', () => {
    const input = exactly('fo?[a-z]{2}/o?')
    expect(new RegExp(input as any)).toMatchInlineSnapshot(
      '/fo\\\\\\?\\\\\\[a-z\\\\\\]\\\\\\{2\\\\\\}\\\\/o\\\\\\?/',
    )
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'fo\\?\\[a-z\\]\\{2\\}\\/o\\?'>()

    const nestedInputWithGroup = exactly(maybe('foo').grouped().and('bar').groupedAs('groupName'))
    expectTypeOf(createRegExp(nestedInputWithGroup)).toEqualTypeOf<
      MagicRegExp<
        '/(?<groupName>((?:foo)?)bar)/',
        [['groupName', string], [null, string]],
        never,
        [string, 'bar']
      >
    >()

    const multi = exactly('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot(
      '/foo\\(\\?<groupName>fo\\\\\\?\\\\\\[a-z\\\\\\]\\\\\\{2\\\\\\}\\\\/o\\\\\\?\\)bar/',
    )
    expectTypeOf(
      extractRegExp(multi),
    ).toEqualTypeOf<'foo(?<groupName>fo\\?\\[a-z\\]\\{2\\}\\/o\\?)bar'>()
  })
  it('word', () => {
    const input = word
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\b\\\\w\\+\\\\b/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\b\\w+\\b'>()
  })
  it('wordChar', () => {
    const input = wordChar
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\w/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\w'>()
  })
  it('digit', () => {
    const input = digit
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\d/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\d'>()
  })
  it('wordBoundary', () => {
    const input = wordBoundary
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\b/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\b'>()
  })
  it('whitespace', () => {
    const input = whitespace
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\s/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\s'>()
  })
  it('letter', () => {
    const input = letter
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[a-zA-Z\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[a-zA-Z]'>()
  })
  it('letter.lowercase', () => {
    const input = letter.lowercase
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[a-z\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[a-z]'>()
  })
  it('letter.uppercase', () => {
    const input = letter.uppercase
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\[A-Z\\]/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[A-Z]'>()
  })
  it('tab', () => {
    const input = tab
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\t/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\t'>()
  })
  it('linefeed', () => {
    const input = linefeed
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\n/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\n'>()
  })
  it('carriageReturn', () => {
    const input = carriageReturn
    expect(new RegExp(input as any)).toMatchInlineSnapshot('/\\\\r/')
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\r'>()
  })
  it('not', () => {
    expect(not.word.toString()).toMatchInlineSnapshot(`"\\W+"`)
    expectTypeOf(extractRegExp(not.word)).toEqualTypeOf<'\\W+'>()
    expect(not.wordChar.toString()).toMatchInlineSnapshot(`"\\W"`)
    expectTypeOf(extractRegExp(not.wordChar)).toEqualTypeOf<'\\W'>()
    expect(not.wordBoundary.toString()).toMatchInlineSnapshot(`"\\B"`)
    expectTypeOf(extractRegExp(not.wordBoundary)).toEqualTypeOf<'\\B'>()
    expect(not.digit.toString()).toMatchInlineSnapshot(`"\\D"`)
    expectTypeOf(extractRegExp(not.digit)).toEqualTypeOf<'\\D'>()
    expect(not.whitespace.toString()).toMatchInlineSnapshot(`"\\S"`)
    expectTypeOf(extractRegExp(not.whitespace)).toEqualTypeOf<'\\S'>()
    expect(not.letter.toString()).toMatchInlineSnapshot('"[^a-zA-Z]"')
    expectTypeOf(extractRegExp(not.letter)).toEqualTypeOf<'[^a-zA-Z]'>()
    expect(not.letter.lowercase.toString()).toMatchInlineSnapshot('"[^a-z]"')
    expectTypeOf(extractRegExp(not.letter.lowercase)).toEqualTypeOf<'[^a-z]'>()
    expect(not.letter.uppercase.toString()).toMatchInlineSnapshot('"[^A-Z]"')
    expectTypeOf(extractRegExp(not.letter.uppercase)).toEqualTypeOf<'[^A-Z]'>()
    expect(not.tab.toString()).toMatchInlineSnapshot(`"[^\\t]"`)
    expectTypeOf(extractRegExp(not.tab)).toEqualTypeOf<'[^\\t]'>()
    expect(not.linefeed.toString()).toMatchInlineSnapshot(`"[^\\n]"`)
    expectTypeOf(extractRegExp(not.linefeed)).toEqualTypeOf<'[^\\n]'>()
    expect(not.carriageReturn.toString()).toMatchInlineSnapshot(`"[^\\r]"`)
    expectTypeOf(extractRegExp(not.carriageReturn)).toEqualTypeOf<'[^\\r]'>()
  })
  it('unicodeProperty', () => {
    const input = unicodeProperty('Letter')
    expect(new RegExp(input as any, 'u')).toMatchInlineSnapshot(`/\\\\p\\{Letter\\}/u`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\p{Letter}'>()
    const anchored = new RegExp(`^(?:${input})$`, 'u')
    expect(anchored.test('A')).toBe(true)
    expect(anchored.test('1')).toBe(false)

    const script = unicodeProperty('Script', 'Greek')
    expect(new RegExp(script as any, 'u')).toMatchInlineSnapshot(`/\\\\p\\{Script=Greek\\}/u`)
    expectTypeOf(extractRegExp(script)).toEqualTypeOf<'\\p{Script=Greek}'>()
    expect(new RegExp(`^(?:${script})$`, 'u').test('\u03BB')).toBe(true)

    const property = unicodeProperty('Emoji')
    expect(new RegExp(property as any, 'u')).toMatchInlineSnapshot(`/\\\\p\\{Emoji\\}/u`)
    expectTypeOf(extractRegExp(property)).toEqualTypeOf<'\\p{Emoji}'>()
  })
  it('unicodeProperty takes every alias of a value', () => {
    const digits = unicodeProperty('gc', 'digit')
    expectTypeOf(extractRegExp(digits)).toEqualTypeOf<'\\p{gc=digit}'>()
    expect(new RegExp(`^(?:${digits})$`, 'u').test('7')).toBe(true)

    const inherited = unicodeProperty('Script', 'Qaai')
    expectTypeOf(extractRegExp(inherited)).toEqualTypeOf<'\\p{Script=Qaai}'>()
    expect(new RegExp(`^(?:${inherited})$`, 'u').test('\u0300')).toBe(true)
  })
  it('not.unicodeProperty', () => {
    const input = not.unicodeProperty('Letter')
    expect(new RegExp(input as any, 'u')).toMatchInlineSnapshot(`/\\\\P\\{Letter\\}/u`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'\\P{Letter}'>()
    const anchored = new RegExp(`^(?:${input})$`, 'u')
    expect(anchored.test('1')).toBe(true)
    expect(anchored.test('A')).toBe(false)

    const script = not.unicodeProperty('Script_Extensions', 'Latin')
    expect(new RegExp(script as any, 'u')).toMatchInlineSnapshot(`/\\\\P\\{Script_Extensions=Latin\\}/u`)
    expectTypeOf(extractRegExp(script)).toEqualTypeOf<'\\P{Script_Extensions=Latin}'>()

    // @ts-expect-error a property of strings has no negated form
    const strings = not.unicodeProperty('RGI_Emoji')
    expect(() => new RegExp(`${strings}`, 'v')).toThrow(SyntaxError)
  })
  it('unicodeProperty as a character class member', () => {
    const input = charIn(unicodeProperty('Letter'), '_')
    expect(new RegExp(input as any, 'u')).toMatchInlineSnapshot(`/\\[\\\\p\\{Letter\\}_\\]/u`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[\\p{Letter}_]'>()
    const anchored = new RegExp(`^(?:${input})$`, 'u')
    expect(anchored.test('_')).toBe(true)
    expect(anchored.test('A')).toBe(true)
    expect(anchored.test('1')).toBe(false)

    const negated = charNotIn(not.unicodeProperty('Letter'))
    expect(new RegExp(negated as any, 'u')).toMatchInlineSnapshot(`/\\[\\^\\\\P\\{Letter\\}\\]/u`)
    expectTypeOf(extractRegExp(negated)).toEqualTypeOf<'[^\\P{Letter}]'>()
    expect(new RegExp(`^(?:${negated})$`, 'u').test('1')).toBe(false)
  })
  it('no extra wrap by ()', () => {
    const input = oneOrMore(
      anyOf(
        anyOf('foo', '?').grouped().times(2),
        exactly('bar').groupedAs('groupName').times.between(3, 4),
        exactly('baz').or('boo').grouped().times.atLeast(5),
      ).grouped(),
    )
    const regexp = new RegExp(input as any)
    expect(regexp).toMatchInlineSnapshot(
      '/\\(\\(foo\\|\\\\\\?\\)\\{2\\}\\|\\(\\?<groupName>bar\\)\\{3,4\\}\\|\\(baz\\|boo\\)\\{5,\\}\\)\\+/',
    )
    expectTypeOf(
      extractRegExp(input),
    ).toEqualTypeOf<'((foo|\\?){2}|(?<groupName>bar){3,4}|(baz|boo){5,})+'>()
  })
  it('wraps sibling groups before quantifying them', () => {
    const siblings = maybe(exactly('a').or('b'), exactly('1').or('2'))
    expect(siblings.toString()).toMatchInlineSnapshot(`"(?:(?:a|b)(?:1|2))?"`)
    expectTypeOf(extractRegExp(siblings)).toEqualTypeOf<'(?:(?:a|b)(?:1|2))?'>()
    expect(new RegExp(`^${siblings}$`).test('')).toBe(true)

    const named = maybe(charIn('-_.').optionally(), oneOrMore(digit).as('number'))
    expect(named.toString()).toMatchInlineSnapshot(`"(?:[\\-_.]?(?<number>\\d+))?"`)
    expectTypeOf(extractRegExp(named)).toEqualTypeOf<'(?:[\\-_.]?(?<number>\\d+))?'>()

    const escaped = maybe(exactly('(a)'), 'b')
    expect(escaped.toString()).toMatchInlineSnapshot(`"(?:\\(a\\)b)?"`)
    expectTypeOf(extractRegExp(escaped)).toEqualTypeOf<'(?:\\(a\\)b)?'>()

    const charClass = maybe(charIn('()'), 'b')
    expect(charClass.toString()).toMatchInlineSnapshot(`"(?:[\\(\\)]b)?"`)
    expectTypeOf(extractRegExp(charClass)).toEqualTypeOf<'(?:[\\(\\)]b)?'>()

    expect(maybe(anyOf('a', 'b')).toString()).toMatchInlineSnapshot(`"(?:a|b)?"`)
    expectTypeOf(extractRegExp(maybe(anyOf('a', 'b')))).toEqualTypeOf<'(?:a|b)?'>()
  })
  it('applies a quantifier directly to a single atom', () => {
    expect(charIn('ab').times.any().toString()).toMatchInlineSnapshot(`"[ab]*"`)
    expectTypeOf(extractRegExp(charIn('ab').times.any())).toEqualTypeOf<'[ab]*'>()

    expect(maybe(digit).toString()).toMatchInlineSnapshot(`"\\d?"`)
    expectTypeOf(extractRegExp(maybe(digit))).toEqualTypeOf<'\\d?'>()

    expect(maybe(exactly('a').grouped()).toString()).toMatchInlineSnapshot(`"(a)?"`)
    expectTypeOf(extractRegExp(maybe(exactly('a').grouped()))).toEqualTypeOf<'(a)?'>()

    expect(maybe(exactly('bc')).toString()).toMatchInlineSnapshot(`"(?:bc)?"`)
    expectTypeOf(extractRegExp(maybe(exactly('bc')))).toEqualTypeOf<'(?:bc)?'>()
  })
  it('groups boundary assertions before quantifying them', () => {
    expect(maybe(wordBoundary).toString()).toMatchInlineSnapshot(`"(?:\\b)?"`)
    expectTypeOf(extractRegExp(maybe(wordBoundary))).toEqualTypeOf<'(?:\\b)?'>()
    expect(() => new RegExp(maybe(wordBoundary).toString())).not.toThrow()

    expect(not.wordBoundary.times.any().toString()).toMatchInlineSnapshot(`"(?:\\B)*"`)
    expectTypeOf(extractRegExp(not.wordBoundary.times.any())).toEqualTypeOf<'(?:\\B)*'>()
    expect(() => new RegExp(not.wordBoundary.times.any().toString())).not.toThrow()
  })
  it('groups a word boundary joined with an empty part before quantifying it', () => {
    const boundary = exactly(exactly(''), wordBoundary)
    expect(boundary.toString()).toMatchInlineSnapshot(`"\\b"`)
    expect(boundary.times(0).toString()).toMatchInlineSnapshot(`"(?:\\b){0}"`)
    expectTypeOf(extractRegExp(boundary.times(0))).toEqualTypeOf<'(?:\\b){0}'>()
    expect(() => createRegExp(boundary.times(0))).not.toThrow()
    expect(() => createRegExp(boundary.times(0), [unicode])).not.toThrow()

    const negated = maybe('', not.wordBoundary)
    expect(negated.toString()).toMatchInlineSnapshot(`"(?:\\B)?"`)
    expectTypeOf(extractRegExp(negated)).toEqualTypeOf<'(?:\\B)?'>()
    expect(() => createRegExp(negated, [unicodeSets])).not.toThrow()
  })
  it('groups a line anchor joined with an empty part before quantifying it', () => {
    const start = exactly('', exactly('').at.lineStart())
    expect(start.toString()).toMatchInlineSnapshot(`"^"`)
    expect(start.times(0).toString()).toMatchInlineSnapshot(`"(?:^){0}"`)
    expectTypeOf(extractRegExp(start.times(0))).toEqualTypeOf<'(?:^){0}'>()
    expect(() => createRegExp(start.times(0))).not.toThrow()

    const end = exactly('', exactly('').at.lineEnd())
    expect(end.optionally().toString()).toMatchInlineSnapshot(`"(?:$)?"`)
    expectTypeOf(extractRegExp(end.optionally())).toEqualTypeOf<'(?:$)?'>()
    expect(() => createRegExp(end.optionally(), [unicode])).not.toThrow()
  })
  it('groups sibling groups before naming them', () => {
    const siblings = exactly(anyOf('a', 'b'), anyOf('1', '2'))
    expect(siblings.as('x').toString()).toMatchInlineSnapshot(`"(?<x>(?:a|b)(?:1|2))"`)
    expectTypeOf(extractRegExp(siblings.as('x'))).toEqualTypeOf<'(?<x>(?:a|b)(?:1|2))'>()

    expect(anyOf('a', 'b').as('x').toString()).toMatchInlineSnapshot(`"(?<x>a|b)"`)
    expectTypeOf(extractRegExp(anyOf('a', 'b').as('x'))).toEqualTypeOf<'(?<x>a|b)'>()
  })
  it('captures sibling groups as a whole', () => {
    const siblings = exactly(anyOf('a', 'b'), anyOf('1', '2')).grouped()
    expect(siblings.toString()).toMatchInlineSnapshot(`"((?:a|b)(?:1|2))"`)
    expectTypeOf(extractRegExp(siblings)).toEqualTypeOf<'((?:a|b)(?:1|2))'>()
    expect(createRegExp(siblings).exec('b2')?.[1]).toBe('b2')
  })
  it('captures the whole repetition of a quantified input', () => {
    const optional = maybe('baz').grouped()
    expect(optional.toString()).toMatchInlineSnapshot(`"((?:baz)?)"`)
    expectTypeOf(extractRegExp(optional)).toEqualTypeOf<'((?:baz)?)'>()
    expect(createRegExp(optional).exec('')?.[1]).toBe('')

    const nested = maybe(anyOf('a', 'b'), anyOf('1', '2')).grouped()
    expect(nested.toString()).toMatchInlineSnapshot(`"((?:(?:a|b)(?:1|2))?)"`)
    expectTypeOf(extractRegExp(nested)).toEqualTypeOf<'((?:(?:a|b)(?:1|2))?)'>()
  })
})

describe('chained inputs', () => {
  const input = exactly('?')
  const multichar = exactly('ab')
  it('and', () => {
    const val = input.and('test.js')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?test\\\\\\.js/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?test\\.js'>()

    const multi = multichar.and('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot('/abfoo\\(\\?<groupName>\\\\\\?\\)bar/')
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'abfoo(?<groupName>\\?)bar'>()
  })
  it('and.referenceTo', () => {
    const val = input.groupedAs('namedGroup').and(exactly('any')).and.referenceTo('namedGroup')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?<namedGroup>\\\\\\?\\)any\\\\k<namedGroup>/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?<namedGroup>\\?)any\\k<namedGroup>'>()
  })
  it('or', () => {
    const test = 'test.js'
    const val = input.or(test)
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?:\\\\\\?\\|test\\\\\\.js\\)/')
    expect(regexp.test(test)).toBeTruthy()
    expect(regexp.exec(test)?.[1]).toBeUndefined()
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?:\\?|test\\.js)'>()

    const multi = multichar.or('foo', input.groupedAs('groupName'), exactly('bar').or(test))
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot(
      '/\\(\\?:ab\\|foo\\|\\(\\?<groupName>\\\\\\?\\)\\|\\(\\?:bar\\|test\\\\\\.js\\)\\)/',
    )
    expectTypeOf(
      extractRegExp(multi),
    ).toEqualTypeOf<'(?:ab|foo|(?<groupName>\\?)|(?:bar|test\\.js))'>()
  })
  it('or with no alternatives keeps the pattern it was given', () => {
    const lonely = input.or()
    expect(lonely.toString()).toMatchInlineSnapshot(`"(?:\\?)"`)
    expectTypeOf(extractRegExp(lonely)).toEqualTypeOf<'(?:\\?)'>()
    expect(createRegExp(lonely).test('')).toBe(false)
    expect(createRegExp(lonely).test('?')).toBe(true)

    expect(multichar.groupedAs('groupName').or().toString()).toMatchInlineSnapshot(`"(?:(?<groupName>ab))"`)
    expect(exactly('x').or(...[]).toString()).toMatchInlineSnapshot(`"(?:x)"`)
  })
  it('captures an empty group without the group around it', () => {
    const grouped = exactly('').or().grouped()
    expect(grouped.toString()).toMatchInlineSnapshot(`"()"`)
    expectTypeOf(extractRegExp(grouped)).toEqualTypeOf<'()'>()

    const named = anyOf().groupedAs('empty')
    expect(named.toString()).toMatchInlineSnapshot(`"(?<empty>)"`)
    expectTypeOf(extractRegExp(named)).toEqualTypeOf<'(?<empty>)'>()
  })
  it('after', () => {
    const val = input.after('test.js')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?<=test\\\\\\.js\\)\\\\\\?/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?<=test\\.js)\\?'>()

    const multi = multichar.after('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?<=foo\\(\\?<groupName>\\\\\\?\\)bar\\)ab/')
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'(?<=foo(?<groupName>\\?)bar)ab'>()
  })
  it('before', () => {
    const val = input.before('test.js')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\(\\?=test\\\\\\.js\\)/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?(?=test\\.js)'>()

    const multi = multichar.before('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot('/ab\\(\\?=foo\\(\\?<groupName>\\\\\\?\\)bar\\)/')
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'ab(?=foo(?<groupName>\\?)bar)'>()
  })
  it('notAfter', () => {
    const val = input.notAfter('test.js')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?<!test\\\\\\.js\\)\\\\\\?/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?<!test\\.js)\\?'>()

    const multi = multichar.notAfter('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?<!foo\\(\\?<groupName>\\\\\\?\\)bar\\)ab/')
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'(?<!foo(?<groupName>\\?)bar)ab'>()
  })
  it('notBefore', () => {
    const val = input.notBefore('test.js')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\(\\?!test\\\\\\.js\\)/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?(?!test\\.js)'>()

    const multi = multichar.notBefore('foo', input.groupedAs('groupName'), 'bar')
    const regexp2 = new RegExp(multi as any)
    expect(regexp2).toMatchInlineSnapshot('/ab\\(\\?!foo\\(\\?<groupName>\\\\\\?\\)bar\\)/')
    expectTypeOf(extractRegExp(multi)).toEqualTypeOf<'ab(?!foo(?<groupName>\\?)bar)'>()
  })
  it('times', () => {
    const val = input.times(500)
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\{500\\}/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{500}'>()

    const val2 = multichar.times(500)
    const regexp2 = new RegExp(val2 as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?:ab\\)\\{500\\}/')
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){500}'>()
  })
  it('times.any', () => {
    const val = input.times.any()
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\*/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?*'>()

    const val2 = multichar.times.any()
    const regexp2 = new RegExp(val2 as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?:ab\\)\\*/')
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab)*'>()
  })
  it('times.atLeast', () => {
    const val = input.times.atLeast(2)
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\{2,\\}/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{2,}'>()

    const val2 = multichar.times.atLeast(2)
    const regexp2 = new RegExp(val2 as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?:ab\\)\\{2,\\}/')
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){2,}'>()
  })
  it('times.atMost', () => {
    const val = input.times.atMost(2)
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\{0,2\\}/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{0,2}'>()

    const val2 = multichar.times.atMost(2)
    const regexp2 = new RegExp(val2 as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?:ab\\)\\{0,2\\}/')
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){0,2}'>()
  })

  it('times.between', () => {
    const val = input.times.between(3, 5)
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\{3,5\\}/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{3,5}'>()

    const val2 = multichar.times.between(3, 5)
    const regexp2 = new RegExp(val2 as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?:ab\\)\\{3,5\\}/')
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){3,5}'>()
  })
  it('optionally', () => {
    const val = input.optionally()
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\?/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\??'>()

    const val2 = multichar.optionally()
    const regexp2 = new RegExp(val2 as any)
    expect(regexp2).toMatchInlineSnapshot('/\\(\\?:ab\\)\\?/')
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab)?'>()
  })
  it('times.any.fewest', () => {
    const val = input.times.any.fewest()
    expect(val.toString()).toMatchInlineSnapshot(`"\\?*?"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?*?'>()

    const val2 = multichar.times.any.fewest()
    expect(val2.toString()).toMatchInlineSnapshot(`"(?:ab)*?"`)
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab)*?'>()
  })
  it('times.atLeast.fewest', () => {
    const val = input.times.atLeast.fewest(2)
    expect(val.toString()).toMatchInlineSnapshot(`"\\?{2,}?"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{2,}?'>()

    const val2 = multichar.times.atLeast.fewest(2)
    expect(val2.toString()).toMatchInlineSnapshot(`"(?:ab){2,}?"`)
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){2,}?'>()
  })
  it('times.atMost.fewest', () => {
    const val = input.times.atMost.fewest(2)
    expect(val.toString()).toMatchInlineSnapshot(`"\\?{0,2}?"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{0,2}?'>()

    const val2 = multichar.times.atMost.fewest(2)
    expect(val2.toString()).toMatchInlineSnapshot(`"(?:ab){0,2}?"`)
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){0,2}?'>()
  })
  it('times.between.fewest', () => {
    const val = input.times.between.fewest(3, 5)
    expect(val.toString()).toMatchInlineSnapshot(`"\\?{3,5}?"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?{3,5}?'>()

    const val2 = multichar.times.between.fewest(3, 5)
    expect(val2.toString()).toMatchInlineSnapshot(`"(?:ab){3,5}?"`)
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab){3,5}?'>()
  })
  it('optionally.fewest', () => {
    const val = input.optionally.fewest()
    expect(val.toString()).toMatchInlineSnapshot(`"\\???"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\???'>()

    const val2 = multichar.optionally.fewest()
    expect(val2.toString()).toMatchInlineSnapshot(`"(?:ab)??"`)
    expectTypeOf(extractRegExp(val2)).toEqualTypeOf<'(?:ab)??'>()
  })
  it('fewest matches as few times as possible', () => {
    const regexp = createRegExp('<', oneOrMore.fewest(char).groupedAs('tag'), '>')
    expect('<a><b>'.match(regexp)?.groups).toEqual({ tag: 'a' })
  })
  it('with', () => {
    const val = exactly('foo').with('i')
    expect(val.toString()).toMatchInlineSnapshot(`"(?i:foo)"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?i:foo)'>()
    expect(createRegExp(val).test('FOO')).toBe(true)

    const ordered = exactly('foo').with(dotAll, caseInsensitive, multiline)
    expect(ordered.toString()).toMatchInlineSnapshot(`"(?ims:foo)"`)
    expectTypeOf(extractRegExp(ordered)).toEqualTypeOf<'(?ims:foo)'>()

    const dot = exactly('a').and(char).with(dotAll)
    expect(createRegExp(dot).test('a\n')).toBe(true)
  })
  it('without', () => {
    const val = exactly('a').without(caseInsensitive)
    expect(val.toString()).toMatchInlineSnapshot(`"(?-i:a)"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?-i:a)'>()

    const regexp = createRegExp(val, exactly('b'), [caseInsensitive])
    expect(regexp.test('aB')).toBe(true)
    expect(regexp.test('Ab')).toBe(false)
  })
  it('nests a modifier group inside another one', () => {
    const val = exactly('foo').with('i').without('s')
    expect(val.toString()).toMatchInlineSnapshot(`"(?-s:(?i:foo))"`)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?-s:(?i:foo))'>()
    expect(createRegExp(val).test('FOO')).toBe(true)
  })
  it('keeps a modifier group when the input is grouped or quantified', () => {
    const grouped = exactly('foo').with('i').grouped()
    expect(grouped.toString()).toMatchInlineSnapshot(`"((?i:foo))"`)
    expectTypeOf(extractRegExp(grouped)).toEqualTypeOf<'((?i:foo))'>()
    expect(createRegExp(grouped).exec('FOO')?.[1]).toBe('FOO')

    const named = exactly('foo').with('m').groupedAs('name')
    expect(named.toString()).toMatchInlineSnapshot(`"(?<name>(?m:foo))"`)
    expect(createRegExp(named).exec('foo')?.groups).toEqual({ name: 'foo' })

    const optional = exactly('foo').with('i').optionally()
    expect(optional.toString()).toMatchInlineSnapshot(`"(?i:foo)?"`)
    expectTypeOf(extractRegExp(optional)).toEqualTypeOf<'(?i:foo)?'>()

    const withoutOptional = exactly('foo').without('i').optionally()
    expect(withoutOptional.toString()).toMatchInlineSnapshot(`"(?-i:foo)?"`)
    expectTypeOf(extractRegExp(withoutOptional)).toEqualTypeOf<'(?-i:foo)?'>()
  })
  it('needs a flag to modify', () => {
    // @ts-expect-error a modifier group needs at least one flag
    expect(() => exactly('foo').with()).toThrow(TypeError)
    // @ts-expect-error a modifier group needs at least one flag
    expect(() => exactly('foo').without()).toThrow(TypeError)
    // @ts-expect-error only `i`, `m` and `s` can change inside a pattern
    expect(() => exactly('foo').with('g')).toThrow(TypeError)
  })
  it('widens the text of the input and its groups when i is turned on', () => {
    const val = anyOf('a', 'b').groupedAs('letter').with(caseInsensitive)
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?i:(?<letter>a|b))'>()

    const match = createRegExp(val).exec('A')!
    expect(match.groups).toEqual({ letter: 'A' })
    expectTypeOf(match.groups.letter).toEqualTypeOf<string>()
  })
  it('as', () => {
    const val = input.as('test')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?<test>\\\\\\?\\)/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?<test>\\?)'>()

    const retentEssentialWrap = oneOrMore('foo').as('groupName')
    expect(createRegExp(retentEssentialWrap)).toMatchInlineSnapshot(
      '/\\(\\?<groupName>\\(\\?:foo\\)\\+\\)/',
    )
    expectTypeOf(extractRegExp(retentEssentialWrap)).toEqualTypeOf<'(?<groupName>(?:foo)+)'>()

    const removeExtraWrap = anyOf('foo', 'bar', 'baz').as('groupName')
    expect(createRegExp(removeExtraWrap)).toMatchInlineSnapshot(
      '/\\(\\?<groupName>foo\\|bar\\|baz\\)/',
    )
    expectTypeOf(extractRegExp(removeExtraWrap)).toEqualTypeOf<'(?<groupName>foo|bar|baz)'>()
  })
  it('groupedAs', () => {
    const val = input.groupedAs('test')
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\?<test>\\\\\\?\\)/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(?<test>\\?)'>()

    const retentEssentialWrap = oneOrMore('foo').groupedAs('groupName')
    expect(createRegExp(retentEssentialWrap)).toMatchInlineSnapshot(
      '/\\(\\?<groupName>\\(\\?:foo\\)\\+\\)/',
    )
    expectTypeOf(extractRegExp(retentEssentialWrap)).toEqualTypeOf<'(?<groupName>(?:foo)+)'>()

    const removeExtraWrap = anyOf('foo', 'bar', 'baz').groupedAs('groupName')
    expect(createRegExp(removeExtraWrap)).toMatchInlineSnapshot(
      '/\\(\\?<groupName>foo\\|bar\\|baz\\)/',
    )
    expectTypeOf(extractRegExp(removeExtraWrap)).toEqualTypeOf<'(?<groupName>foo|bar|baz)'>()
  })
  it('grouped', () => {
    const val = input.grouped()
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\(\\\\\\?\\)/')
    expect(regexp.exec('?')?.[1]).toMatchInlineSnapshot('"?"')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'(\\?)'>()

    const convertToCaptureGroups = anyOf(
      'foo',
      maybe('baz').grouped(),
      exactly('bar').times(2).grouped(),
      oneOrMore('bar').grouped(),
    ).grouped()
    expect(createRegExp(convertToCaptureGroups)).toMatchInlineSnapshot(
      '/\\(foo\\|\\(\\(\\?:baz\\)\\?\\)\\|\\(\\(\\?:bar\\)\\{2\\}\\)\\|\\(\\(\\?:bar\\)\\+\\)\\)/',
    )
    expectTypeOf(
      extractRegExp(convertToCaptureGroups),
    ).toEqualTypeOf<'(foo|((?:baz)?)|((?:bar){2})|((?:bar)+))'>()

    const dontConvertInnerNonCapture = exactly('foo').and(oneOrMore('bar')).grouped()
    expect(createRegExp(dontConvertInnerNonCapture)).toMatchInlineSnapshot(
      '/\\(foo\\(\\?:bar\\)\\+\\)/',
    )
    expectTypeOf(extractRegExp(dontConvertInnerNonCapture)).toEqualTypeOf<'(foo(?:bar)+)'>()
  })
  it('captures the whole repetition when grouped', () => {
    const repeated = oneOrMore('ab').grouped()
    expect(repeated.toString()).toMatchInlineSnapshot(`"((?:ab)+)"`)
    expectTypeOf(extractRegExp(repeated)).toEqualTypeOf<'((?:ab)+)'>()
    expect(createRegExp(repeated).exec('abab')?.[1]).toBe('abab')

    const counted = exactly('boo').times(2).grouped()
    expect(counted.toString()).toMatchInlineSnapshot(`"((?:boo){2})"`)
    expectTypeOf(extractRegExp(counted)).toEqualTypeOf<'((?:boo){2})'>()
    expect(createRegExp(counted).exec('booboo')?.[1]).toBe('booboo')

    const roughly = exactly('ab').times.between(1, 3).grouped()
    expect(roughly.toString()).toMatchInlineSnapshot(`"((?:ab){1,3})"`)
    expectTypeOf(extractRegExp(roughly)).toEqualTypeOf<'((?:ab){1,3})'>()

    expect(maybe(exactly('a').grouped()).toString()).toMatchInlineSnapshot(`"(a)?"`)
  })
  it('returns an atom from grouped, so a quantifier applies to the capture', () => {
    const optional = oneOrMore(digit).grouped().optionally()
    expect(optional.toString()).toMatchInlineSnapshot(`"(\\d+)?"`)
    expectTypeOf(extractRegExp(optional)).toEqualTypeOf<'(\\d+)?'>()
    expect(createRegExp(optional).exec('')?.[1]).toBeUndefined()

    const repeated = oneOrMore('ab').grouped().times(2)
    expect(repeated.toString()).toMatchInlineSnapshot(`"((?:ab)+){2}"`)
    expectTypeOf(extractRegExp(repeated)).toEqualTypeOf<'((?:ab)+){2}'>()
  })
  it('at.lineStart', () => {
    const val = input.at.lineStart()
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\^\\\\\\?/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'^\\?'>()
  })
  it('at.lineEnd', () => {
    const val = input.at.lineEnd()
    const regexp = new RegExp(val as any)
    expect(regexp).toMatchInlineSnapshot('/\\\\\\?\\$/')
    expectTypeOf(extractRegExp(val)).toEqualTypeOf<'\\?$'>()
  })
})

describe('raw', () => {
  it('inserts a pattern as written', () => {
    const input = raw('[1-9]')
    expect(input.toString()).toMatchInlineSnapshot(`"[1-9]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<'[1-9]'>()
    expect(createRegExp(input).test('5')).toBe(true)
    expect(createRegExp(input).test('a')).toBe(false)
  })
  it('takes the source of a RegExp and ignores its flags', () => {
    const input = raw(/[1-9]/g)
    expect(input.toString()).toMatchInlineSnapshot(`"[1-9]"`)
    expectTypeOf(extractRegExp(input)).toEqualTypeOf<string>()
    expect(createRegExp(raw(/a/i)).test('A')).toBe(false)
  })
  it('wraps the pattern in a non-capturing group when it is quantified', () => {
    const optional = raw('\\d\\w').optionally()
    expect(optional.toString()).toMatchInlineSnapshot(`"(?:\\d\\w)?"`)
    expectTypeOf(extractRegExp(optional)).toEqualTypeOf<'(?:\\d\\w)?'>()
    expect(createRegExp(optional).exec('42')?.[0]).toBe('42')
    expect(createRegExp(optional).exec('4')?.[0]).toBe('')
  })
  it('can be grouped and named', () => {
    const named = exactly('a', raw('\\d+').groupedAs('n'))
    expect(named.toString()).toMatchInlineSnapshot(`"a(?<n>\\d+)"`)
    expectTypeOf(extractRegExp(named)).toEqualTypeOf<'a(?<n>\\d+)'>()
    expect(createRegExp(named).exec('a42')?.groups).toEqual({ n: '42' })

    const grouped = raw('[1-9]').grouped()
    expect(grouped.toString()).toMatchInlineSnapshot(`"([1-9])"`)
    expectTypeOf(extractRegExp(grouped)).toEqualTypeOf<'([1-9])'>()
    expect(createRegExp(grouped).exec('7')?.[1]).toBe('7')
  })
  it('assumes a pattern typed with a placeholder can capture', () => {
    const pattern = '(a)z' as `${string}z`
    const regexp = createRegExp(raw(pattern), exactly('b').grouped())
    expect(regexp.exec('azb')?.[2]).toBe('b')
    expectTypeOf(regexp.exec('azb')![2]).toEqualTypeOf<string | undefined>()
  })
  it('keeps the capture groups of the pattern', () => {
    const regexp = createRegExp(raw('(a)(?<b>c)'))
    const match = regexp.exec('ac')!
    expect(match[1]).toBe('a')
    expect(match.groups).toEqual({ b: 'c' })
  })
})
