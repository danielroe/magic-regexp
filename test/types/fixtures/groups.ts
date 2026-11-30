import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, createRegExp, digit, exactly, maybe, oneOrMore } from 'magic-regexp'

declare const input: string

expectTypeOf(exactly('foo').groupedAs('name')).toEqualTypeOf<Input<'(?<name>foo)', [['name', 'foo']], ['foo'], 'atom'>>()
expectTypeOf(exactly('foo').as('name')).toEqualTypeOf<Input<'(?<name>foo)', [['name', 'foo']], ['foo'], 'atom'>>()
expectTypeOf(exactly('foo').grouped()).toEqualTypeOf<Input<'(foo)', [[null, 'foo']], ['foo'], 'atom'>>()
expectTypeOf(digit.groupedAs('name')).toEqualTypeOf<Input<'(?<name>\\d)', [['name', string]], [string], 'atom'>>()
expectTypeOf(digit.grouped()).toEqualTypeOf<Input<'(\\d)', [[null, string]], [string], 'atom'>>()

expectTypeOf(anyOf('a', 'b').groupedAs('name')).toEqualTypeOf<Input<'(?<name>a|b)', [['name', 'a' | 'b']], [['a' | 'b']], 'atom'>>()
expectTypeOf(anyOf('a', 'b').grouped()).toEqualTypeOf<Input<'(a|b)', [[null, 'a' | 'b']], [['a' | 'b']], 'atom'>>()
expectTypeOf(exactly('a').or('b').grouped()).toEqualTypeOf<Input<'(a|b)', [[null, 'a' | 'b']], [['a' | 'b']], 'atom'>>()

expectTypeOf(oneOrMore(digit).groupedAs('name')).toEqualTypeOf<Input<'(?<name>\\d+)', [['name', string]], [string], 'atom'>>()
expectTypeOf(oneOrMore('foo').groupedAs('name')).toEqualTypeOf<Input<'(?<name>(?:foo)+)', [['name', string]], [string], 'atom'>>()
expectTypeOf(maybe('foo').groupedAs('name')).toEqualTypeOf<Input<'(?<name>(?:foo)?)', [['name', string]], [string], 'atom'>>()

expectTypeOf(maybe(exactly('a').grouped())).toEqualTypeOf<Input<'(a)?', [[null, 'a' | undefined]], [string], 'quantified'>>()
expectTypeOf(oneOrMore(exactly('a').grouped())).toEqualTypeOf<Input<'(a)+', [[null, 'a']], [string], 'quantified'>>()
expectTypeOf(exactly('a').grouped().grouped()).toEqualTypeOf<Input<'((a))', [[null, 'a'], [null, 'a']], ['a'], 'atom'>>()

const nested = exactly('bar').and(maybe(exactly('baz').grouped())).groupedAs('outer')
expectTypeOf(nested).toEqualTypeOf<Input<'(?<outer>bar(baz)?)', [['outer', `bar${string}`], [null, 'baz' | undefined]], ['bar', string], 'atom'>>()

const ordered = createRegExp(
  exactly('a').grouped(),
  exactly('b').groupedAs('second'),
  exactly('c').grouped().and(exactly('d').groupedAs('fourth')).groupedAs('third'),
)
const orderedMatch = input.match(ordered)!
expectTypeOf(orderedMatch).toEqualTypeOf<readonly [string, 'a', 'b', 'cd', 'c', 'd'] & { index: number, input: string, groups: { second: 'b', third: 'cd', fourth: 'd' } } & { readonly [index: number]: never }>()
expectTypeOf(orderedMatch.length).toEqualTypeOf<6>()
expectTypeOf(orderedMatch[0]).toEqualTypeOf<string>()
expectTypeOf(orderedMatch[3]).toEqualTypeOf<'cd'>()
expectTypeOf(orderedMatch.index).toEqualTypeOf<number>()
expectTypeOf(orderedMatch.input).toEqualTypeOf<string>()
expectTypeOf(orderedMatch[6]).toEqualTypeOf<never>()
// @ts-expect-error the pattern has no group with this name
orderedMatch.groups.fifth.toString()
// @ts-expect-error a match is readonly
orderedMatch[1] = 'a'

const referenced = exactly('foo').groupedAs('first').and(exactly('bar').groupedAs('second'))
expectTypeOf(referenced.and.referenceTo('first')).toEqualTypeOf<Input<'(?<first>foo)(?<second>bar)\\k<first>', [['first', 'foo'], ['second', 'bar']], ['foo', 'bar', string], 'other'>>()
expectTypeOf(referenced.and.referenceTo('second')).toEqualTypeOf<Input<'(?<first>foo)(?<second>bar)\\k<second>', [['first', 'foo'], ['second', 'bar']], ['foo', 'bar', string], 'other'>>()
// @ts-expect-error the input has no group with this name
referenced.and.referenceTo('third')
// @ts-expect-error anonymous groups cannot be referenced
exactly('foo').grouped().and.referenceTo('first')

const duplicate = createRegExp(anyOf(exactly('a').groupedAs('same'), exactly('b').groupedAs('same')))
expectTypeOf(input.match(duplicate)!.groups).toEqualTypeOf<{ same: 'a' | 'b' | undefined }>()

const unnamed = createRegExp(exactly('a').grouped())
expectTypeOf(input.match(unnamed)!.groups).toEqualTypeOf<undefined>()
expectTypeOf(input.match(createRegExp('a'))!).toEqualTypeOf<readonly [string] & { index: number, input: string, groups: undefined } & { readonly [index: number]: never }>()
