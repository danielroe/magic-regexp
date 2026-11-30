import type { Input, MagicRegExp } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, createRegExp, digit, exactly, maybe, oneOrMore } from 'magic-regexp'

declare const input: string

const ab = exactly('ab')
expectTypeOf(oneOrMore('ab').grouped()).toEqualTypeOf<Input<'((?:ab)+)', [[null, string]], [string], 'atom'>>()
expectTypeOf(ab.times.any().grouped()).toEqualTypeOf<Input<'((?:ab)*)', [[null, string]], [string], 'atom'>>()
expectTypeOf(maybe('ab').grouped()).toEqualTypeOf<Input<'((?:ab)?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(ab.optionally().grouped()).toEqualTypeOf<Input<'((?:ab)?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(exactly('boo').times(2).grouped()).toEqualTypeOf<Input<'((?:boo){2})', [[null, string]], [string], 'atom'>>()
expectTypeOf(ab.times.between(1, 3).grouped()).toEqualTypeOf<Input<'((?:ab){1,3})', [[null, string]], [string], 'atom'>>()
expectTypeOf(ab.times.atLeast(2).grouped()).toEqualTypeOf<Input<'((?:ab){2,})', [[null, string]], [string], 'atom'>>()
expectTypeOf(ab.times.atMost(2).grouped()).toEqualTypeOf<Input<'((?:ab){0,2})', [[null, string]], [string], 'atom'>>()

expectTypeOf(oneOrMore(digit).grouped()).toEqualTypeOf<Input<'(\\d+)', [[null, string]], [string], 'atom'>>()
expectTypeOf(maybe(digit).grouped()).toEqualTypeOf<Input<'(\\d?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(digit.times(4).grouped()).toEqualTypeOf<Input<'(\\d{4})', [[null, string]], [string], 'atom'>>()
expectTypeOf(maybe(anyOf('a', 'b')).grouped()).toEqualTypeOf<Input<'((?:a|b)?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(oneOrMore(anyOf('a', 'b')).grouped()).toEqualTypeOf<Input<'((?:a|b)+)', [[null, string]], [string], 'atom'>>()

expectTypeOf(maybe('ab').grouped().grouped()).toEqualTypeOf<Input<'(((?:ab)?))', [[null, string], [null, string]], [string], 'atom'>>()
expectTypeOf(oneOrMore('ab').grouped().optionally()).toEqualTypeOf<Input<'((?:ab)+)?', [[null, string | undefined]], [string], 'quantified'>>()
expectTypeOf(oneOrMore('ab').grouped().times(2)).toEqualTypeOf<Input<'((?:ab)+){2}', [[null, string]], [string], 'quantified'>>()
expectTypeOf(oneOrMore(digit).grouped().optionally()).toEqualTypeOf<Input<'(\\d+)?', [[null, string | undefined]], [string], 'quantified'>>()

expectTypeOf(maybe(exactly('a').groupedAs('inner'), 'b').grouped()).toEqualTypeOf<
  Input<'((?:(?<inner>a)b)?)', [[null, string], ['inner', 'a' | undefined]], [string], 'atom'>
>()
expectTypeOf(oneOrMore(exactly('a').grouped(), 'b').grouped()).toEqualTypeOf<
  Input<'((?:(a)b)+)', [[null, string], [null, 'a']], [string], 'atom'>
>()

const positions = createRegExp(
  exactly('x').grouped(),
  maybe('ab').grouped(),
  oneOrMore(exactly('c').groupedAs('inner'), digit).grouped(),
  exactly('boo').times.any().grouped(),
)
expectTypeOf(positions).toEqualTypeOf<
  MagicRegExp<
    '/(x)((?:ab)?)((?:(?<inner>c)\\d)+)((?:boo)*)/',
    [[null, 'x'], [null, string], [null, string], ['inner', 'c'], [null, string]],
    never,
    ['x', string, string, string]
  >
>()

const match = input.match(positions)!
expectTypeOf(match.length).toEqualTypeOf<6>()
expectTypeOf(match[1]).toEqualTypeOf<'x'>()
expectTypeOf(match[2]).toEqualTypeOf<string>()
expectTypeOf(match[3]).toEqualTypeOf<string>()
expectTypeOf(match[4]).toEqualTypeOf<'c'>()
expectTypeOf(match[5]).toEqualTypeOf<string>()
expectTypeOf(match.groups).toEqualTypeOf<{ inner: 'c' }>()

const optionalCapture = createRegExp(maybe(oneOrMore('ab').grouped()))
expectTypeOf(input.match(optionalCapture)![1]).toEqualTypeOf<string | undefined>()
