/* eslint-disable ts/no-unused-expressions */

import type { InferGroups, InferString, Input, MagicRegExp, MagicRegExpMatchArray } from '../src'
import { expectTypeOf } from 'expect-type'
import { describe, expect, it } from 'vitest'

import { anyOf, caseInsensitive, char, charIn, createRegExp, digit, exactly, global, maybe, multiline, oneOrMore, withIndices } from '../src'
import { createInput } from '../src/core/internal'

describe('magic-regexp', () => {
  it('works as a normal regexp', () => {
    const regExp = createRegExp('in', [global])
    expect('thing'.match(regExp)?.[0]).toMatchInlineSnapshot('"in"')
    expect(regExp.test('thing')).toBeTruthy()
    expect(regExp.lastIndex).toMatchInlineSnapshot('4')
    expectTypeOf(regExp).not.toEqualTypeOf(RegExp)
  })
  it('a global regexp remembers where its last match ended', () => {
    const regExp = createRegExp('a', [global])
    expect(regExp.test('a')).toBe(true)
    expect(regExp.lastIndex).toBe(1)
    expect(regExp.test('a')).toBe(false)
    expect('a'.match(regExp)).toHaveLength(1)
  })
  it('collects flag type', () => {
    const re_array_flag = createRegExp('.', [global, multiline])
    expectTypeOf(re_array_flag).toEqualTypeOf<MagicRegExp<'/\\./gm', [], 'g' | 'm', ['.']>>()

    const re_set_flag = createRegExp('.', new Set([global] as const))
    expectTypeOf(re_set_flag).toEqualTypeOf<MagicRegExp<'/\\./g', [], 'g', ['.']>>()
  })
  it('sanitize string input', () => {
    const escapeChars = '.*+?^${}()[]/'
    const re = createRegExp(escapeChars)
    expect(String(re)).toMatchInlineSnapshot(`"/\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\[\\]\\//"`)
    expectTypeOf(re).toEqualTypeOf<
      MagicRegExp<'/\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\[\\]\\//', [], never, ['.*+?^${}()[]/']>
    >()
  })
})

describe('inputs', () => {
  it('createInput serializes to string', () => {
    expect(`${createInput('\\s')}`).toEqual('\\s')
  })
  it('createInput keeps the kind of the input it is given', () => {
    const optional = createInput(digit).optionally()
    expect(optional.toString()).toMatchInlineSnapshot(`"\\d?"`)
    expectTypeOf(optional).toEqualTypeOf<Input<'\\d?', [], [string], 'quantified'>>()

    expect(createInput('ab').optionally().toString()).toMatchInlineSnapshot(`"(?:ab)?"`)
  })
  it('createInput keeps a character class usable as a class member', () => {
    expect(charIn(createInput(digit), '_').toString()).toMatchInlineSnapshot(`"[\\d_]"`)
    expect(createInput(charIn('a')).orChar('b').toString()).toMatchInlineSnapshot(`"[ab]"`)
  })
  it('type infer group names when nesting createInput', () => {
    expectTypeOf(createRegExp(createInput(exactly('\\s').groupedAs('groupName')))).toEqualTypeOf<
      MagicRegExp<'/(?<groupName>\\\\s)/', [['groupName', '\\s']], never, ['\\s']>
    >()
  })
  it('takes variadic args and flags', () => {
    const regExp = createRegExp(
      oneOrMore(digit).as('major'),
      '.',
      oneOrMore(digit).as('minor'),
      maybe('.', oneOrMore(char).groupedAs('patch')),
      [caseInsensitive],
    )
    const result = '3.4.1-beta'.match(regExp)
    expect(Array.isArray(result)).toBeTruthy()
    expect(result?.groups).toMatchInlineSnapshot(`
      {
        "major": "3",
        "minor": "4",
        "patch": "1-beta",
      }
    `)
    expectTypeOf(regExp).toEqualTypeOf<
      MagicRegExp<
        '/(?<major>\\d+)\\.(?<minor>\\d+)(?:\\.(?<patch>.+))?/i',
        [['major', string], ['minor', string], ['patch', string | undefined]],
        'i',
        [string]
      >
    >()
  })
  it('any', () => {
    const regExp = createRegExp(anyOf('foo', 'bar'))
    expect(regExp).toMatchInlineSnapshot('/\\(\\?:foo\\|bar\\)/')
    expect(regExp.test('foo')).toBeTruthy()
    expect(regExp.test('bar')).toBeTruthy()
    expect(regExp.test('baz')).toBeFalsy()
  })
  it('before', () => {
    const regExp = createRegExp(char.before('foo'))
    expect(regExp).toMatchInlineSnapshot('/\\.\\(\\?=foo\\)/')
    expect('bafoo'.match(regExp)?.[0]).toMatchInlineSnapshot('"a"')
    expect(regExp.test('foo')).toBeFalsy()
  })
  it('after', () => {
    const regExp = createRegExp(char.after('foo'))
    expect(regExp).toMatchInlineSnapshot('/\\(\\?<=foo\\)\\./')
    expect('fooafoo'.match(regExp)?.[0]).toMatchInlineSnapshot('"a"')
    expect(regExp.test('foo')).toBeFalsy()
  })
  it('notBefore', () => {
    const regExp = createRegExp(exactly('bar').notBefore('foo'))
    expect(regExp).toMatchInlineSnapshot('/bar\\(\\?!foo\\)/')
    expect('barfoo'.match(regExp)).toBeFalsy()
  })
  it('notAfter', () => {
    const regExp = createRegExp(exactly('bar').notAfter('foo'))
    expect(regExp).toMatchInlineSnapshot('/\\(\\?<!foo\\)bar/')
    expect('foobar'.match(regExp)).toBeFalsy()
    expect('fooabar'.match(regExp)).toBeTruthy()
  })
  it('exactly', () => {
    const pattern = exactly('test/thing')
    expect(pattern.toString()).toMatchInlineSnapshot(`"test\\/thing"`)
    expect(createRegExp(pattern).test('test/thing')).toBeTruthy()
  })
  it('times', () => {
    expect(exactly('test').times.between(1, 3).toString()).toMatchInlineSnapshot('"(?:test){1,3}"')
    expect(exactly('test').times.atLeast(3).toString()).toMatchInlineSnapshot('"(?:test){3,}"')
    expect(exactly('test').times.atMost(3).toString()).toMatchInlineSnapshot('"(?:test){0,3}"')
    expect(exactly('test').times(4).or('foo').toString()).toMatchInlineSnapshot(
      '"(?:(?:test){4}|foo)"',
    )
  })
  it('capture groups', () => {
    const pattern = anyOf(anyOf('foo', 'bar').groupedAs('test'), exactly('baz').groupedAs('test2'))
    const regexp = createRegExp(pattern)

    expect('football'.match(regexp)?.groups).toMatchInlineSnapshot(`
      {
        "test": "foo",
        "test2": undefined,
      }
    `)
    expect('fobazzer'.match(regexp)?.groups).toMatchInlineSnapshot(`
      {
        "test": undefined,
        "test2": "baz",
      }
    `)

    expectTypeOf('fobazzer'.match(regexp)).toEqualTypeOf<MagicRegExpMatchArray<
      typeof regexp
    > | null>()
    expectTypeOf('fobazzer'.match(regexp)?.groups).toEqualTypeOf<
      { test: 'foo' | 'bar' | undefined, test2: 'baz' | undefined } | undefined
    >()

    // @ts-expect-error there should be no 'other' group
    'fobazzer'.match(createRegExp(pattern))?.groups.other

    for (const match of 'fobazzer'.matchAll(createRegExp(pattern, [global]))) {
      expect(match.groups).toMatchInlineSnapshot(`
        {
          "test": undefined,
          "test2": "baz",
        }
      `)
      expectTypeOf(match.groups).toEqualTypeOf<{ test: 'foo' | 'bar' | undefined, test2: 'baz' | undefined }>()
    }

    ''.match(
      createRegExp(
        anyOf(anyOf('foo', 'bar').groupedAs('test'), exactly('baz').groupedAs('test2')).and(
          digit.times(5).groupedAs('id').optionally(),
        ),
      ),
    )?.groups?.id
  })
  it('named backreference to capture groups', () => {
    const pattern = exactly('foo')
      .groupedAs('fooGroup')
      .and(exactly('bar').groupedAs('barGroup'))
      .and('baz')
      .and
      .referenceTo('barGroup')
      .and
      .referenceTo('fooGroup')
      .and
      .referenceTo('barGroup')

    expect('foobarbazbarfoobar'.match(createRegExp(pattern))).toMatchInlineSnapshot(`
      [
        "foobarbazbarfoobar",
        "foo",
        "bar",
      ]
    `)
    pattern.and.referenceTo('barGroup')
    // @ts-expect-error there is no 'bazgroup' capture group
    pattern.and.referenceTo('bazgroup')
  })
  it('does not count character classes as capture groups', () => {
    const regExp = createRegExp(exactly('x').grouped(), charIn('ab'))
    const match = 'xab'.match(regExp)

    if (!match)
      return expect(match).toBeTruthy()
    expect(match.length).toBe(2)
    expectTypeOf(match.length).toEqualTypeOf<2>()
    expectTypeOf(match[1]).toEqualTypeOf<'x'>()
    expectTypeOf(match[2]).toEqualTypeOf<never>()
  })
  it('reserves a slot for every capture group inside a lookaround', () => {
    const regExp = createRegExp(
      exactly('z').notBefore(exactly('a').as('x').and(exactly('b').grouped())),
      maybe('q').grouped(),
    )
    const match = 'z'.match(regExp)

    if (!match)
      return expect(match).toBeTruthy()
    expect(match.length).toBe(4)
    expectTypeOf(match.length).toEqualTypeOf<4>()
    expectTypeOf(match[1]).toEqualTypeOf<undefined>()
    expectTypeOf(match[2]).toEqualTypeOf<undefined>()
    expectTypeOf(match[3]).toEqualTypeOf<string>()
  })
  it('stops the text of a group at a placeholder that can match the rest', () => {
    const start = 'a' as `a${string}`
    const end = 'b' as `${string}b`
    const regExp = createRegExp(exactly(start, end).groupedAs('value'))
    const match = 'ab'.match(regExp)

    expect(match?.groups.value).toBe('ab')
    expectTypeOf(regExp.exec('ab')!.groups.value).toEqualTypeOf<`a${string}`>()
  })
  it('types the groups of each pattern in a union of patterns', () => {
    const plain = exactly('x')
    const named = exactly('x').groupedAs('token')
    const patterns: (typeof plain | typeof named)[] = [plain, named]
    const [first, second] = patterns.map(pattern => createRegExp(pattern).exec('x')!)

    expect(first!.groups).toBeUndefined()
    expect(second!.groups).toEqual({ token: 'x' })
    expectTypeOf(first!.groups).toEqualTypeOf<{ token: 'x' } | undefined>()
  })
  it('types the indices of a match made with the d flag', () => {
    const pattern = [
      exactly('a').groupedAs('first'),
      maybe(exactly('b').grouped()),
    ] as const
    const indexed = createRegExp(...pattern, [withIndices])
    const match = 'ab'.match(indexed)

    if (!match)
      return expect(match).toBeTruthy()
    expect([...match.indices]).toEqual([
      [0, 2],
      [0, 1],
      [1, 2],
    ])
    expect(match.indices.groups).toEqual({
      first: [0, 1],
    })
    expectTypeOf(match.indices[1]).toEqualTypeOf<[number, number]>()
    expectTypeOf(match.indices[2]).toEqualTypeOf<[number, number] | undefined>()
    expectTypeOf(match.indices.groups.first).toEqualTypeOf<[number, number]>()

    const partial = indexed.exec('a')!
    expect([...partial.indices]).toEqual([
      [0, 1],
      [0, 1],
      undefined,
    ])
    expectTypeOf(partial.indices[2]).toEqualTypeOf<[number, number] | undefined>()
  })
  it('types indices only when every pattern in a union has the d flag', () => {
    const indexed = createRegExp('a', [withIndices])
    const plain = createRegExp('a')
    const either = plain as typeof indexed | typeof plain
    const match = either.exec('a')!
    expect('indices' in match).toBe(false)
    expectTypeOf(match).not.toHaveProperty('indices')
    expectTypeOf(indexed.exec('a')!.indices[0]).toEqualTypeOf<[number, number]>()
  })
  it('can type-safe access matched array with hint for corresponding capture group', () => {
    const pattern = anyOf(
      exactly('foo|?').grouped(),
      exactly('bar').and(maybe('baz').grouped()).groupedAs('groupName'),
      exactly('boo').times(2).grouped(),
      anyOf(
        exactly('a').times(3),
        exactly('b').and(maybe('c|d?')).times.any(),
        exactly('1')
          .and(maybe(exactly('2').and(maybe('3')).and('2')))
          .and('1'),
      ).grouped(),
    ).grouped()

    const match = 'booboo'.match(createRegExp(pattern))

    if (!match)
      return expect(match).toBeTruthy()
    expectTypeOf(match.length).toEqualTypeOf<7>()
    expectTypeOf(match[0]).toEqualTypeOf<string>()
    expectTypeOf(match[1]).toEqualTypeOf<string>()
    // @ts-expect-error match result array marked as readonly and shouldn't be assigned to
    match[1] = 'match result array marked as readonly'
    let typedVar: string | undefined
    // eslint-disable-next-line unused-imports/no-unused-vars, prefer-const
    typedVar = match[1] // can be assign to typed variable
    expectTypeOf(match[2]).toEqualTypeOf<'foo|?' | undefined>()
    expectTypeOf(match[2]?.concat(match[3] || '')).toEqualTypeOf<string | undefined>()
    expectTypeOf(match[3]).toEqualTypeOf<`bar${string}` | undefined>()
    expectTypeOf(match[4]).toEqualTypeOf<string | undefined>()
    expectTypeOf(match[5]).toEqualTypeOf<string | undefined>()
    expectTypeOf(match[6]).toEqualTypeOf<string | undefined>()
    expectTypeOf(match[7]).toEqualTypeOf<never>()
  })
  it('infers the text and the groups of each pattern in a union', () => {
    const texts = [
      exactly('a', oneOrMore(digit)),
      exactly('b'),
    ] as const
    expect(texts.map(text => createRegExp(text).source)).toEqual(['a\\d+', 'b'])
    expectTypeOf<InferString<(typeof texts)[number]>>().toEqualTypeOf<`a${string}` | 'b'>()

    const patterns = [
      exactly('a', oneOrMore(digit)),
      exactly('a', oneOrMore(digit)).groupedAs('token'),
    ] as const
    expect(patterns.map(pattern => createRegExp(pattern).source)).toEqual(['a\\d+', '(?<token>a\\d+)'])
    // eslint-disable-next-line ts/no-empty-object-type
    expectTypeOf<InferGroups<(typeof patterns)[number]>>().toEqualTypeOf<{} | { token: `a${string}` }>()
  })
  it('infers the groups of each alternative inside one pattern', () => {
    const choice = exactly('a').groupedAs('left') as Input<'(?<left>a)', [['left', 'a']], ['a'], 'atom'> | Input<'(?<right>b)', [['right', 'b']], ['b'], 'atom'>
    const regexp = createRegExp(exactly(choice))
    expect(regexp.exec('a')?.groups).toEqual({ left: 'a' })
    expectTypeOf<InferGroups<typeof regexp>>().toEqualTypeOf<{ left: 'a' } | { right: 'b' }>()
    expectTypeOf<InferGroups<ReturnType<typeof exactly<[typeof choice]>>>>().toEqualTypeOf<{ left: 'a' } | { right: 'b' }>()
  })
})
