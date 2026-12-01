import { expectTypeOf } from 'expect-type'
import { anyOf, createRegExp, digit, exactly, global, maybe, oneOrMore } from 'magic-regexp'

declare const input: string

const named = createRegExp(
  oneOrMore(digit).groupedAs('major'),
  '.',
  anyOf('x', 'y').groupedAs('minor'),
  maybe('.', oneOrMore(digit).groupedAs('patch')),
)

input.replace(named, (match, major, minor, patch, offset, string, groups) => {
  expectTypeOf(match).toEqualTypeOf<string>()
  expectTypeOf(major).toEqualTypeOf<string>()
  expectTypeOf(minor).toEqualTypeOf<'x' | 'y'>()
  expectTypeOf(patch).toEqualTypeOf<string | undefined>()
  expectTypeOf(offset).toEqualTypeOf<number>()
  expectTypeOf(string).toEqualTypeOf<string>()
  expectTypeOf(groups).toEqualTypeOf<{ major: string, minor: 'x' | 'y', patch: string | undefined }>()
  return match
})

expectTypeOf(input.replace(named, (_, major) => major)).toEqualTypeOf<string>()
expectTypeOf(input.replace(named, '$<major>')).toEqualTypeOf<string>()

const anonymous = createRegExp(exactly('a').grouped(), maybe(exactly('b').grouped()))

input.replace(anonymous, (...args) => {
  expectTypeOf(args).toEqualTypeOf<[match: string, first: 'a', second: 'b' | undefined, offset: number, input: string]>()
  return args[0]
})

const ungrouped = createRegExp(oneOrMore(digit))

input.replace(ungrouped, (...args) => {
  expectTypeOf(args).toEqualTypeOf<[match: string, offset: number, input: string]>()
  return args[0]
})

const everyMatch = createRegExp(anyOf('x', 'y').groupedAs('letter'), [global])

input.replaceAll(everyMatch, (match, letter, offset, string, groups) => {
  expectTypeOf(letter).toEqualTypeOf<'x' | 'y'>()
  expectTypeOf(offset).toEqualTypeOf<number>()
  expectTypeOf(string).toEqualTypeOf<string>()
  expectTypeOf(groups).toEqualTypeOf<{ letter: 'x' | 'y' }>()
  return match
})
expectTypeOf(input.replaceAll(everyMatch, '')).toEqualTypeOf<string>()
