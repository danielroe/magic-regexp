import type { InferString, Input, MagicRegExp } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, caseInsensitive, createRegExp, digit, exactly, letter, maybe, oneOrMore, wordBoundary } from 'magic-regexp'

declare function textOf<Source extends Input | MagicRegExp>(source: Source): InferString<Source>

expectTypeOf(textOf(exactly('foo', 'bar'))).toEqualTypeOf<'foobar'>()
expectTypeOf(textOf(anyOf('a', 'b'))).toEqualTypeOf<'a' | 'b'>()
expectTypeOf(textOf(exactly('v', oneOrMore(digit)))).toEqualTypeOf<`v${string}`>()
expectTypeOf(textOf(exactly(oneOrMore(digit), 'px'))).toEqualTypeOf<`${string}px`>()

const email = exactly(oneOrMore(letter).groupedAs('user'), '@', oneOrMore(letter), '.', oneOrMore(letter))
expectTypeOf(textOf(email)).toEqualTypeOf<`${string}@${string}.${string}`>()
expectTypeOf(textOf(createRegExp(email))).toEqualTypeOf<`${string}@${string}.${string}`>()
expectTypeOf(textOf(createRegExp(email, [caseInsensitive]))).toEqualTypeOf<string>()

expectTypeOf(textOf(exactly('a', oneOrMore(letter), oneOrMore(digit), maybe('x'), 'b'))).toEqualTypeOf<`a${string}b`>()
expectTypeOf(textOf(exactly(oneOrMore(letter), oneOrMore(digit)))).toEqualTypeOf<string>()

expectTypeOf(textOf(exactly(digit.times(4), '-', anyOf('01', '02'), '-', digit.times(2)))).toEqualTypeOf<
  `${string}-01-${string}` | `${string}-02-${string}`
>()
expectTypeOf(textOf(exactly(anyOf('a', 'b'), '-', anyOf('x', 'y')))).toEqualTypeOf<`a-${string}` | `b-${string}`>()
expectTypeOf(textOf(exactly(anyOf(exactly('0', digit), '10'), 'px'))).toEqualTypeOf<`0${string}px` | '10px'>()

expectTypeOf(textOf(exactly('a', wordBoundary, 'b').at.lineStart())).toEqualTypeOf<'ab'>()
expectTypeOf(textOf(exactly('a').before('b').after('c'))).toEqualTypeOf<'a'>()

expectTypeOf<InferString<Input>>().toEqualTypeOf<string>()
expectTypeOf<InferString<MagicRegExp>>().toEqualTypeOf<string>()
