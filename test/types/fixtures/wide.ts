import type { Input, MagicRegExp } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, charIn, createRegExp, digit, exactly, letter, maybe, oneOrMore } from 'magic-regexp'

declare const input: string
declare const dynamic: string
declare const words: string[]
declare const inputs: Input[]
declare const either: 'a.' | 'b'

function accept(value: Input) {
  return value
}

accept(exactly('foo'))
accept(digit)
accept(letter)
accept(charIn('ab'))
accept(anyOf('a', 'b').groupedAs('name'))
accept(maybe(exactly('a').grouped()))
accept(oneOrMore(digit).optionally())

function acceptRegExp(value: MagicRegExp) {
  return value
}

acceptRegExp(createRegExp('a'))
acceptRegExp(createRegExp(exactly('a').groupedAs('name'), ['g']))

expectTypeOf(exactly(dynamic)).toEqualTypeOf<Input<string, [], [string], 'other'>>()
expectTypeOf(exactly('a', dynamic)).toEqualTypeOf<Input<`a${string}`, [], ['a', string], 'other'>>()
expectTypeOf(exactly(...words)).toEqualTypeOf<Input<string, [], [string], 'other'>>()
expectTypeOf(anyOf(...words)).toEqualTypeOf<Input<`(?:${string})`, [], [string], 'group'>>()
expectTypeOf(exactly(either)).toEqualTypeOf<Input<'a\\.' | 'b', [], ['a.' | 'b'], 'other'>>()
expectTypeOf(exactly('x', either)).toExtend<Input<'xa\\.' | 'xb'>>()
expectTypeOf(exactly('x', either)).not.toBeAny()

const joined = exactly(...inputs)
expectTypeOf(joined).toExtend<Input>()
expectTypeOf(joined).not.toBeAny()
const wideMatch = input.match(createRegExp(exactly('a').groupedAs('first'), ...inputs))
if (wideMatch) {
  expectTypeOf(wideMatch[1]).toEqualTypeOf<'a'>()
  expectTypeOf(wideMatch[2]).toEqualTypeOf<string | undefined>()
  expectTypeOf(wideMatch.groups.first).toEqualTypeOf<'a'>()
  expectTypeOf(wideMatch.groups.other).toEqualTypeOf<string | undefined>()
}

declare const wide: Input
expectTypeOf(wide.and('a')).toExtend<Input>()
expectTypeOf(wide.and('a')).not.toBeAny()
expectTypeOf(wide.grouped()).toExtend<Input>()
expectTypeOf(wide.grouped()).not.toBeAny()
expectTypeOf(wide.optionally()).toExtend<Input>()
expectTypeOf(wide.optionally()).not.toBeAny()
expectTypeOf(exactly(wide)).toExtend<Input>()
expectTypeOf(exactly(wide)).not.toBeAny()
expectTypeOf(createRegExp(wide)).toExtend<MagicRegExp>()
expectTypeOf(createRegExp(wide)).not.toBeAny()
