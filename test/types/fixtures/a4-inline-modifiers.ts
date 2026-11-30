import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, caseInsensitive, createRegExp, dotAll, exactly, maybe, multiline } from 'magic-regexp'

declare const input: string

const foo = exactly('foo')
expectTypeOf(foo.with(caseInsensitive)).toEqualTypeOf<Input<'(?i:foo)', [], [string], 'atom'>>()
expectTypeOf(foo.with('i')).toEqualTypeOf<Input<'(?i:foo)', [], [string], 'atom'>>()
expectTypeOf(foo.with(multiline)).toEqualTypeOf<Input<'(?m:foo)', [], ['foo'], 'atom'>>()
expectTypeOf(foo.with(dotAll, multiline)).toEqualTypeOf<Input<'(?ms:foo)', [], ['foo'], 'atom'>>()
expectTypeOf(foo.with(dotAll, caseInsensitive, multiline)).toEqualTypeOf<Input<'(?ims:foo)', [], [string], 'atom'>>()
expectTypeOf(foo.without(caseInsensitive)).toEqualTypeOf<Input<'(?-i:foo)', [], ['foo'], 'atom'>>()
expectTypeOf(foo.without(dotAll, multiline)).toEqualTypeOf<Input<'(?-ms:foo)', [], ['foo'], 'atom'>>()
expectTypeOf(foo.with('i').without('s')).toEqualTypeOf<Input<'(?-s:(?i:foo))', [], [string], 'atom'>>()

expectTypeOf(foo.with('i').optionally()).toEqualTypeOf<Input<'(?i:foo)?', [], [string], 'quantified'>>()
expectTypeOf(foo.with('i').grouped()).toEqualTypeOf<Input<'((?i:foo))', [[null, string]], [string], 'atom'>>()
expectTypeOf(foo.with('m').groupedAs('name')).toEqualTypeOf<Input<'(?<name>(?m:foo))', [['name', 'foo']], ['foo'], 'atom'>>()
expectTypeOf(anyOf('a', 'b').with('m')).toEqualTypeOf<Input<'(?m:(?:a|b))', [], [['a' | 'b']], 'atom'>>()

const ignoringCase = createRegExp(
  anyOf('a', 'b').groupedAs('letter').and(maybe(exactly('c').groupedAs('optional'))).with(caseInsensitive),
  exactly('d').groupedAs('exact'),
)
expectTypeOf(input.match(ignoringCase)!.groups).toEqualTypeOf<{ letter: string, optional: string | undefined, exact: 'd' }>()

const multiLine = createRegExp(anyOf('a', 'b').groupedAs('letter').with(multiline))
expectTypeOf(input.match(multiLine)!.groups).toEqualTypeOf<{ letter: 'a' | 'b' }>()

// @ts-expect-error only `i`, `m` and `s` can change inside a pattern
foo.with('g')
// @ts-expect-error only `i`, `m` and `s` can change inside a pattern
foo.without('u')
