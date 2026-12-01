import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, char, createRegExp, digit, exactly, maybe, oneOrMore } from 'magic-regexp'

declare const input: string

expectTypeOf(oneOrMore.fewest(digit)).toEqualTypeOf<Input<'\\d+?', [], [string], 'quantified'>>()
expectTypeOf(oneOrMore.fewest('foo')).toEqualTypeOf<Input<'(?:foo)+?', [], [string], 'repeated'>>()
expectTypeOf(oneOrMore.fewest('foo', digit)).toEqualTypeOf<Input<'(?:foo\\d)+?', [], [string], 'repeated'>>()
expectTypeOf(oneOrMore.fewest(anyOf('a', 'b'))).toEqualTypeOf<Input<'(?:a|b)+?', [], [string], 'repeated'>>()
expectTypeOf(maybe.fewest(digit)).toEqualTypeOf<Input<'\\d??', [], [string], 'quantified'>>()
expectTypeOf(maybe.fewest('foo')).toEqualTypeOf<Input<'(?:foo)??', [], [string], 'optional'>>()

const foo = exactly('foo')
expectTypeOf(foo.optionally.fewest()).toEqualTypeOf<Input<'(?:foo)??', [], [string], 'optional'>>()
expectTypeOf(foo.times.any.fewest()).toEqualTypeOf<Input<'(?:foo)*?', [], [string], 'optional'>>()
expectTypeOf(foo.times.atLeast.fewest(2)).toEqualTypeOf<Input<'(?:foo){2,}?', [], [string], 'repeated'>>()
expectTypeOf(foo.times.atLeast.fewest(0)).toEqualTypeOf<Input<'(?:foo){0,}?', [], [string], 'optional'>>()
expectTypeOf(foo.times.atMost.fewest(3)).toEqualTypeOf<Input<'(?:foo){0,3}?', [], [string], 'optional'>>()
expectTypeOf(foo.times.between.fewest(1, 3)).toEqualTypeOf<Input<'(?:foo){1,3}?', [], [string], 'repeated'>>()
expectTypeOf(foo.times.between.fewest(0, 3)).toEqualTypeOf<Input<'(?:foo){0,3}?', [], [string], 'optional'>>()
expectTypeOf(char.times.any.fewest()).toEqualTypeOf<Input<'.*?', [], [string], 'quantified'>>()
expectTypeOf(char.optionally.fewest()).toEqualTypeOf<Input<'.??', [], [string], 'quantified'>>()

expectTypeOf(oneOrMore(digit)).toEqualTypeOf<Input<'\\d+', [], [string], 'quantified'>>()
expectTypeOf(maybe('foo')).toEqualTypeOf<Input<'(?:foo)?', [], [string], 'optional'>>()
expectTypeOf(foo.optionally()).toEqualTypeOf<Input<'(?:foo)?', [], [string], 'optional'>>()
expectTypeOf(foo.times.any()).toEqualTypeOf<Input<'(?:foo)*', [], [string], 'optional'>>()
expectTypeOf(foo.times.atLeast(2)).toEqualTypeOf<Input<'(?:foo){2,}', [], [string], 'repeated'>>()
expectTypeOf(foo.times.atMost(3)).toEqualTypeOf<Input<'(?:foo){0,3}', [], [string], 'optional'>>()
expectTypeOf(foo.times.between(1, 3)).toEqualTypeOf<Input<'(?:foo){1,3}', [], [string], 'repeated'>>()

expectTypeOf(oneOrMore.fewest('foo').grouped()).toEqualTypeOf<Input<'((?:foo)+?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(maybe.fewest('foo').grouped()).toEqualTypeOf<Input<'((?:foo)??)', [[null, string]], [string], 'atom'>>()
expectTypeOf(foo.times.any.fewest().grouped()).toEqualTypeOf<Input<'((?:foo)*?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(foo.times.between.fewest(1, 3).grouped()).toEqualTypeOf<Input<'((?:foo){1,3}?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(oneOrMore.fewest(digit).grouped()).toEqualTypeOf<Input<'(\\d+?)', [[null, string]], [string], 'atom'>>()
expectTypeOf(oneOrMore.fewest('foo').groupedAs('name')).toEqualTypeOf<Input<'(?<name>(?:foo)+?)', [['name', string]], [string], 'atom'>>()
expectTypeOf(oneOrMore.fewest(digit).optionally()).toEqualTypeOf<Input<'(?:\\d+?)?', [], [string], 'optional'>>()

const groups = createRegExp(
  oneOrMore.fewest(exactly('a').groupedAs('oneOrMore')),
  maybe.fewest(exactly('b').groupedAs('maybe')),
  exactly('c').groupedAs('any').times.any.fewest(),
  exactly('d').groupedAs('atLeast').times.atLeast.fewest(1),
  exactly('e').groupedAs('atMost').times.atMost.fewest(2),
  exactly('f').groupedAs('between').times.between.fewest(0, 2),
  exactly('g').groupedAs('optionally').optionally.fewest(),
)
expectTypeOf(input.match(groups)!.groups).toEqualTypeOf<{
  oneOrMore: 'a'
  maybe: 'b' | undefined
  any: 'c' | undefined
  atLeast: 'd'
  atMost: 'e' | undefined
  between: 'f' | undefined
  optionally: 'g' | undefined
}>()
