import type { InferGroups, Input, MagicRegExp } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, caseInsensitive, createRegExp, digit, exactly, maybe, oneOrMore } from 'magic-regexp'

declare function groupsOf<Source extends Input | MagicRegExp>(source: Source): InferGroups<Source>

const pattern = exactly(
  oneOrMore(digit).groupedAs('major'),
  '.',
  anyOf('x', 'y').groupedAs('minor'),
  maybe('.', oneOrMore(digit).groupedAs('patch')),
  exactly('!').grouped(),
)

expectTypeOf(groupsOf(pattern)).toEqualTypeOf<{ major: string, minor: 'x' | 'y', patch: string | undefined }>()
expectTypeOf(groupsOf(createRegExp(pattern))).toEqualTypeOf<{ major: string, minor: 'x' | 'y', patch: string | undefined }>()
expectTypeOf(groupsOf(createRegExp(pattern, [caseInsensitive]))).toEqualTypeOf<{ major: string, minor: string, patch: string | undefined }>()
// eslint-disable-next-line ts/no-empty-object-type
expectTypeOf(groupsOf(exactly('a').grouped())).toEqualTypeOf<{}>()

expectTypeOf<InferGroups<Input>>().toEqualTypeOf<{ [x: string]: string | undefined }>()
expectTypeOf<InferGroups<MagicRegExp>>().toEqualTypeOf<{ [x: string]: string | undefined }>()
