import { expectTypeOf } from 'expect-type'
import { anyOf, createRegExp, digit, exactly, maybe, oneOrMore } from 'magic-regexp'

declare const input: string

const required = createRegExp(
  anyOf('A', 'B', 'C')
    .groupedAs('opponent')
    .and(' ')
    .and(anyOf('X', 'Y', 'Z').groupedAs('self')),
)
const requiredMatch = input.match(required)
if (requiredMatch) {
  expectTypeOf(requiredMatch.groups).toEqualTypeOf<{ opponent: 'A' | 'B' | 'C', self: 'X' | 'Y' | 'Z' }>()
  expectTypeOf(requiredMatch[1]).not.toBeUndefined()
  expectTypeOf(requiredMatch[2]).not.toBeUndefined()
}

const withOptionally = createRegExp(
  anyOf('A', 'B', 'C')
    .groupedAs('opponent')
    .and(' ')
    .and(anyOf('X', 'Y', 'Z').groupedAs('self').optionally()),
)
const optionallyMatch = input.match(withOptionally)
if (optionallyMatch) {
  expectTypeOf(optionallyMatch.groups).toEqualTypeOf<{ opponent: 'A' | 'B' | 'C', self: 'X' | 'Y' | 'Z' | undefined }>()
  expectTypeOf(optionallyMatch[2]).toEqualTypeOf<'X' | 'Y' | 'Z' | undefined>()
}

const alternation = createRegExp(exactly('foo').groupedAs('left').or(exactly('bar').groupedAs('right')))
expectTypeOf(input.match(alternation)!.groups).toEqualTypeOf<{ left: 'foo' | undefined, right: 'bar' | undefined }>()

const anyOfGroups = createRegExp(anyOf(exactly('foo').groupedAs('left'), exactly('bar').groupedAs('right')))
expectTypeOf(input.match(anyOfGroups)!.groups).toEqualTypeOf<{ left: 'foo' | undefined, right: 'bar' | undefined }>()

const zeroMinimum = createRegExp(
  maybe(exactly('a').groupedAs('maybe')),
  exactly('b').groupedAs('any').times.any(),
  exactly('c').groupedAs('atMost').times.atMost(2),
  exactly('d').groupedAs('betweenZero').times.between(0, 2),
  exactly('e').groupedAs('atLeastZero').times.atLeast(0),
  exactly('f').groupedAs('zeroTimes').times(0),
)
expectTypeOf(input.match(zeroMinimum)!.groups).toEqualTypeOf<{
  maybe: 'a' | undefined
  any: 'b' | undefined
  atMost: 'c' | undefined
  betweenZero: 'd' | undefined
  atLeastZero: 'e' | undefined
  zeroTimes: 'f' | undefined
}>()

const positiveMinimum = createRegExp(
  oneOrMore(exactly('a').groupedAs('oneOrMore')),
  exactly('b').groupedAs('times').times(2),
  exactly('c').groupedAs('between').times.between(1, 2),
  exactly('d').groupedAs('atLeast').times.atLeast(1),
)
expectTypeOf(input.match(positiveMinimum)!.groups).toEqualTypeOf<{
  oneOrMore: 'a'
  times: 'b'
  between: 'c'
  atLeast: 'd'
}>()

declare const count: number
const unknownCount = createRegExp(exactly('a').groupedAs('repeated').times(count))
expectTypeOf(input.match(unknownCount)!.groups).toEqualTypeOf<{ repeated: 'a' | undefined }>()

const nested = createRegExp(maybe(exactly('a').groupedAs('inner').and(digit).groupedAs('outer')), exactly('z').groupedAs('last'))
expectTypeOf(input.match(nested)!.groups).toEqualTypeOf<{
  outer: `a${string}` | undefined
  inner: 'a' | undefined
  last: 'z'
}>()

const groupAroundOptional = createRegExp(maybe('a').groupedAs('wrapper'))
expectTypeOf(input.match(groupAroundOptional)!.groups).toEqualTypeOf<{ wrapper: string }>()
