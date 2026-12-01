import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { createRegExp, exactly, raw } from 'magic-regexp'

declare const input: string
declare const dynamic: string

expectTypeOf(raw('[1-9]')).toEqualTypeOf<Input<'[1-9]', [], [string], 'other'>>()
expectTypeOf(raw('\\d+')).toEqualTypeOf<Input<'\\d+', [], [string], 'other'>>()
expectTypeOf(raw('a|b').optionally()).toEqualTypeOf<Input<'(?:a|b)?', [], [string], 'optional'>>()
expectTypeOf(raw('[1-9]').groupedAs('digit')).toEqualTypeOf<Input<'(?<digit>[1-9])', [['digit', string]], [string], 'atom'>>()
expectTypeOf(raw('[1-9]').grouped()).toEqualTypeOf<Input<'([1-9])', [[null, string]], [string], 'atom'>>()
expectTypeOf(exactly('a', raw('[1-9]'), 'b')).toEqualTypeOf<Input<'a[1-9]b', [], ['a', string, 'b'], 'other'>>()

const typed = createRegExp(exactly('x').groupedAs('before'), raw('[1-9]'), exactly('y').grouped())
const typedMatch = input.match(typed)!
expectTypeOf(typedMatch.length).toEqualTypeOf<3>()
expectTypeOf(typedMatch[2]).toEqualTypeOf<'y'>()
expectTypeOf(typedMatch.groups).toEqualTypeOf<{ before: 'x' }>()

expectTypeOf(raw('(a)(?<b>c)')).toExtend<Input<'(a)(?<b>c)', [string | null, string | undefined][], [string], 'other'>>()
expectTypeOf(raw(/[1-9]/)).toExtend<Input<string, [string | null, string | undefined][], [string], 'other'>>()
expectTypeOf(raw(dynamic)).toExtend<Input<string, [string | null, string | undefined][], [string], 'other'>>()
expectTypeOf(raw('(a)(?<b>c)')).not.toBeAny()
expectTypeOf(raw(/[1-9]/)).not.toBeAny()
expectTypeOf(raw(dynamic)).not.toBeAny()

const untyped = createRegExp(exactly('x').groupedAs('before'), raw('(a)(?<b>c)'), exactly('y').groupedAs('after'))
const untypedMatch = input.match(untyped)!
expectTypeOf(untypedMatch.length).toEqualTypeOf<number>()
expectTypeOf(untypedMatch[1]).toEqualTypeOf<'x'>()
expectTypeOf(untypedMatch[2]).toEqualTypeOf<string | undefined>()
expectTypeOf(untypedMatch.groups.before).toEqualTypeOf<'x'>()
expectTypeOf(untypedMatch.groups.after).toEqualTypeOf<'y'>()
expectTypeOf(untypedMatch.groups.b).toEqualTypeOf<string | undefined>()
