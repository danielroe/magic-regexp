import type { StandardSchemaV1 } from '../src/index'

import { anyOf, char, charIn, charNotIn, exactly, not, oneOrMore, raw, unicodeProperty } from 'magic-regexp'
import { describe, expect, it, vi } from 'vitest'
import { toStandardSchema } from '../src/index'

function validate(schema: StandardSchemaV1<unknown, unknown>, value: unknown) {
  const result = schema['~standard'].validate(value)
  expect(result).not.toBeInstanceOf(Promise)
  expect(result).not.toHaveProperty('then')
  return result
}

/** The flags on the pattern that the issue message reports. */
function flagsOf(schema: StandardSchemaV1<unknown, unknown>, value: unknown): string {
  const result = validate(schema, value)
  expect(result).toHaveProperty('issues')
  const message = (result as StandardSchemaV1.FailureResult).issues[0].message
  return message.slice(message.lastIndexOf('/') + 1)
}

describe('toStandardSchema', () => {
  it('reports the version and vendor of the standard', () => {
    const { '~standard': standard } = toStandardSchema(exactly('foo'))
    expect(standard.version).toBe(1)
    expect(standard.vendor).toBe('magic-regexp')
  })

  it('accepts the string the input matches', () => {
    expect(validate(toStandardSchema(exactly('foo')), 'foo')).toEqual({ value: 'foo' })
  })

  it('rejects a value that is not a string', () => {
    const schema = toStandardSchema(exactly('foo'))
    for (const value of [
      undefined,
      null,
      42,
      ['foo'],
      { value: 'foo' },
    ]) {
      expect(validate(schema, value)).toEqual({
        issues: [
          { message: 'Expected a string' },
        ],
      })
    }
  })

  it('rejects a string that only matches in part', () => {
    const schema = toStandardSchema(exactly('foo'))
    expect(validate(schema, 'foo!')).toEqual({
      issues: [
        { message: 'Expected a string matching /^(?:foo)$/' },
      ],
    })
    expect(validate(schema, 'xfoo')).toHaveProperty('issues')
    expect(validate(schema, 'fo')).toHaveProperty('issues')
  })

  it('anchors the whole alternation', () => {
    const schema = toStandardSchema(exactly(anyOf('a', 'b'), 'c'))
    expect(validate(schema, 'ac')).toEqual({ value: 'ac' })
    expect(validate(schema, 'bc')).toEqual({ value: 'bc' })
    for (const value of ['ab', 'abc', 'acx', 'xac']) {
      expect(validate(schema, value)).toHaveProperty('issues')
    }
  })

  it('adds the unicode flag for a Unicode property', () => {
    const word = toStandardSchema(exactly(oneOrMore(unicodeProperty('Letter')).groupedAs('word')))
    expect(validate(word, 'héllo')).toEqual({ value: 'héllo' })
    expect(flagsOf(word, 'h3llo')).toBe('u')

    const emoji = toStandardSchema(exactly(unicodeProperty('Emoji')))
    expect(validate(emoji, '😀')).toEqual({ value: '😀' })
    expect(validate(emoji, 'x')).toHaveProperty('issues')

    const notLetter = toStandardSchema(exactly(not.unicodeProperty('Letter')))
    expect(validate(notLetter, '5')).toEqual({ value: '5' })
    expect(validate(notLetter, 'a')).toHaveProperty('issues')
  })

  it('adds the unicode sets flag for a Unicode property of strings', () => {
    const emoji = toStandardSchema(exactly(unicodeProperty('RGI_Emoji')))
    expect(validate(emoji, '👨‍👩‍👧')).toEqual({ value: '👨‍👩‍👧' })
    expect(flagsOf(emoji, 'x')).toBe('v')
  })

  it('adds no flag for literal text that looks like set notation', () => {
    const hyphens = toStandardSchema(exactly('a--b').and(char))
    expect(validate(hyphens, 'a--bx')).toEqual({ value: 'a--bx' })
    expect(flagsOf(hyphens, 'a--b😀')).toBe('')

    const ampersands = toStandardSchema(exactly('x&&y').and(char))
    expect(validate(ampersands, 'x&&yz')).toEqual({ value: 'x&&yz' })
    expect(flagsOf(ampersands, 'x&&y😀')).toBe('')

    const bracket = toStandardSchema(exactly(charIn('[')))
    expect(validate(bracket, '[')).toEqual({ value: '[' })
    expect(flagsOf(bracket, 'a')).toBe('')
  })

  it('matches a code unit for a dot, the way createRegExp does without a flag', () => {
    const plain = toStandardSchema(exactly('a').and(char))
    expect(validate(plain, 'ab')).toEqual({ value: 'ab' })
    expect(validate(plain, 'a😀')).toHaveProperty('issues')

    const property = toStandardSchema(exactly(unicodeProperty('Letter'), char))
    expect(validate(property, 'a😀')).toEqual({ value: 'a😀' })
  })

  it('adds the unicode sets flag for set notation', () => {
    const intersection = toStandardSchema(exactly(charIn('a', 'b').andChar('b', 'c')))
    expect(validate(intersection, 'b')).toEqual({ value: 'b' })
    expect(flagsOf(intersection, 'a')).toBe('v')

    const subtraction = toStandardSchema(exactly(charIn.from('a', 'z').notChar('aeiou')))
    expect(validate(subtraction, 'z')).toEqual({ value: 'z' })
    expect(validate(subtraction, 'e')).toHaveProperty('issues')

    const strings = toStandardSchema(exactly(charIn('x').orString('yz')))
    expect(validate(strings, 'yz')).toEqual({ value: 'yz' })
    expect(flagsOf(strings, 'y')).toBe('v')

    const nested = toStandardSchema(exactly(charIn('_', charNotIn('a'))))
    expect(validate(nested, '_')).toEqual({ value: '_' })
    expect(validate(nested, 'b')).toEqual({ value: 'b' })
    expect(flagsOf(nested, 'a')).toBe('v')
  })

  it('builds the RegExp once, when the schema is created', () => {
    const input = exactly('foo')
    const source = vi.spyOn(input, 'toString')
    const schema = toStandardSchema(input)
    const readings = source.mock.calls.length
    expect(readings).toBeGreaterThan(0)
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(validate(schema, 'foo')).toEqual({ value: 'foo' })
      expect(validate(schema, 'foo!')).toHaveProperty('issues')
    }
    expect(source).toHaveBeenCalledTimes(readings)
  })

  it('reads a legacy class the way createRegExp reads it', () => {
    const legacy = toStandardSchema(raw('[[]'))
    expect(validate(legacy, '[')).toEqual({ value: '[' })
    expect(flagsOf(legacy, 'a')).toBe('')
  })

  it('keeps an operator outside a class as literal text', () => {
    const literals = toStandardSchema(raw('[a]&&[b].'))
    expect(validate(literals, 'a&&bx')).toEqual({ value: 'a&&bx' })
    expect(validate(literals, 'a&&b😀')).toHaveProperty('issues')
    expect(flagsOf(literals, 'a&&b😀')).toBe('')

    const leading = toStandardSchema(raw(']&&[a]'))
    expect(validate(leading, ']&&a')).toEqual({ value: ']&&a' })
    expect(flagsOf(leading, 'nope')).toBe('')
  })

  it('reads an operator inside a class as set syntax', () => {
    const intersection = toStandardSchema(raw('[a&&b]'))
    expect(validate(intersection, 'a')).toHaveProperty('issues')
    expect(validate(intersection, '&')).toHaveProperty('issues')
    expect(flagsOf(intersection, 'a')).toBe('v')

    const subtraction = toStandardSchema(raw('[a--b]'))
    expect(validate(subtraction, 'a')).toEqual({ value: 'a' })
    expect(flagsOf(subtraction, '&')).toBe('v')

    expect(() => toStandardSchema(raw('[&&]'))).toThrow()
    expect(() => toStandardSchema(raw('[--a]'))).toThrow()
  })

  it('keeps a Unicode property next to a legacy class', () => {
    const mixed = toStandardSchema(exactly(unicodeProperty('Letter'), raw('[[]')))
    expect(validate(mixed, 'a[')).toEqual({ value: 'a[' })
    expect(validate(mixed, 'p{Letter}[')).toHaveProperty('issues')
    expect(flagsOf(mixed, 'p{Letter}[')).toBe('u')
  })

  it('fails closed when the runtime has no v flag', () => {
    const nativeRegExp = globalThis.RegExp
    globalThis.RegExp = new Proxy(nativeRegExp, {
      construct(target, args) {
        if (typeof args[1] === 'string' && args[1].includes('v')) {
          throw new SyntaxError('Invalid flags')
        }
        return Reflect.construct(target, args)
      },
    }) as RegExpConstructor
    try {
      expect(() => toStandardSchema(exactly(charIn('x').orString('yz')))).toThrow()
      expect(() => toStandardSchema(exactly(charIn('a', 'b').andChar('b', 'c')))).toThrow()
      expect(validate(toStandardSchema(exactly(charIn('['))), '[')).toEqual({ value: '[' })
    }
    finally {
      globalThis.RegExp = nativeRegExp
    }
  })

  it('throws when the input is not a valid pattern', () => {
    expect(() => toStandardSchema(raw('('))).toThrow()
    expect(() => toStandardSchema(raw(')|(?:'))).toThrow()
    expect(() => toStandardSchema(raw('\\p{NotAProperty}'))).toThrow()
  })
})
