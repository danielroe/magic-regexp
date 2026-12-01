import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { caseInsensitive, createRegExp, digit, exactly, maybe } from 'magic-regexp'

declare const input: string

const foo = exactly('foo')
const group = exactly('a').groupedAs('named').and(exactly('b').grouped())

expectTypeOf(foo.after('bar')).toEqualTypeOf<Input<'(?<=bar)foo', [], ['foo'], 'other'>>()
expectTypeOf(foo.before('bar', digit)).toEqualTypeOf<Input<'foo(?=bar\\d)', [], ['foo'], 'other'>>()
expectTypeOf(foo.notAfter('bar')).toEqualTypeOf<Input<'(?<!bar)foo', [], ['foo'], 'other'>>()
expectTypeOf(foo.notBefore('bar')).toEqualTypeOf<Input<'foo(?!bar)', [], ['foo'], 'other'>>()

const captured = foo.groupedAs('self')
expectTypeOf(captured.after(group)).toEqualTypeOf<Input<'(?<=(?<named>a)(b))(?<self>foo)', [['named', 'a'], [null, 'b'], ['self', 'foo']], ['foo'], 'other'>>()
expectTypeOf(captured.before(group)).toEqualTypeOf<Input<'(?<self>foo)(?=(?<named>a)(b))', [['self', 'foo'], ['named', 'a'], [null, 'b']], ['foo'], 'other'>>()
expectTypeOf(captured.notAfter(group)).toEqualTypeOf<Input<'(?<!(?<named>a)(b))(?<self>foo)', [['named', undefined], [null, undefined], ['self', 'foo']], ['foo'], 'other'>>()
expectTypeOf(captured.notBefore(group)).toEqualTypeOf<Input<'(?<self>foo)(?!(?<named>a)(b))', [['self', 'foo'], ['named', undefined], [null, undefined]], ['foo'], 'other'>>()

const negative = input.match(createRegExp(exactly('z').notBefore(group), maybe('q').grouped()))!
expectTypeOf(negative).toEqualTypeOf<readonly [string, undefined, undefined, string] & { index: number, input: string, groups: { named: undefined } } & { readonly [index: number]: never }>()

const ignoringCase = input.match(createRegExp(exactly('z').notBefore(group), exactly('q').grouped(), [caseInsensitive]))!
expectTypeOf(ignoringCase.groups).toEqualTypeOf<{ named: undefined }>()
expectTypeOf(ignoringCase[2]).toEqualTypeOf<undefined>()
expectTypeOf(ignoringCase[3]).toEqualTypeOf<string>()

const positive = input.match(createRegExp(exactly('z').before(group)))!
expectTypeOf(positive.groups).toEqualTypeOf<{ named: 'a' }>()

const optionalLookahead = input.match(createRegExp(maybe(exactly('z').before(group))))!
expectTypeOf(optionalLookahead.groups).toEqualTypeOf<{ named: 'a' | undefined }>()
