import type { MagicRegExp, MagicRegExpMatchArray } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, caseInsensitive, createRegExp, dotAll, global, multiline, sticky, unicode, withIndices } from 'magic-regexp'

declare const input: string

const pattern = anyOf('a', 'b').groupedAs('letter')
const plain = createRegExp(pattern)
const everyMatch = createRegExp(pattern, [global])
const globalAndMore = createRegExp(pattern, [global, multiline])
const stickyOnly = createRegExp(pattern, [sticky])

type Match = readonly [string, 'a' | 'b'] & { index: number, input: string, groups: { letter: 'a' | 'b' } } & { readonly [index: number]: never }

expectTypeOf(plain).toEqualTypeOf<MagicRegExp<'/(?<letter>a|b)/', [['letter', 'a' | 'b']], never, [['a' | 'b']]>>()
expectTypeOf(everyMatch).toEqualTypeOf<MagicRegExp<'/(?<letter>a|b)/g', [['letter', 'a' | 'b']], 'g', [['a' | 'b']]>>()
expectTypeOf(createRegExp('a', digitFlags())).toEqualTypeOf<MagicRegExp<'/a/dgimsuy', [], 'd' | 'g' | 'i' | 'm' | 's' | 'u' | 'y', [string]>>()
expectTypeOf(createRegExp('a', [multiline, global])).toEqualTypeOf<MagicRegExp<'/a/gm', [], 'g' | 'm', ['a']>>()
expectTypeOf(createRegExp('a', new Set([global, multiline] as const))).toEqualTypeOf<MagicRegExp<'/a/gm', [], 'g' | 'm', ['a']>>()
expectTypeOf(createRegExp('a', ['g', 'm'])).toEqualTypeOf<MagicRegExp<'/a/gm', [], 'g' | 'm', ['a']>>()
expectTypeOf(createRegExp('a.b', 'c')).toEqualTypeOf<MagicRegExp<'/a\\.bc/', [], never, ['a.b', 'c']>>()
expectTypeOf(createRegExp()).toEqualTypeOf<MagicRegExp<'//', [], never, []>>()
expectTypeOf(plain).toExtend<RegExp>()

function digitFlags() {
  return [
    withIndices,
    global,
    caseInsensitive,
    multiline,
    dotAll,
    unicode,
    sticky,
  ] as const
}

expectTypeOf(input.match(plain)).toEqualTypeOf<Match | null>()
expectTypeOf(input.match(plain)).toEqualTypeOf<MagicRegExpMatchArray<typeof plain> | null>()
expectTypeOf(input.match(stickyOnly)).toEqualTypeOf<Match | null>()
expectTypeOf(input.match(everyMatch)).toEqualTypeOf<string[] | null>()
expectTypeOf(input.match(globalAndMore)).toEqualTypeOf<string[] | null>()

expectTypeOf(plain.exec(input)).toEqualTypeOf<Match | null>()
expectTypeOf(everyMatch.exec(input)).toEqualTypeOf<Match | null>()
expectTypeOf(plain.test(input)).toEqualTypeOf<boolean>()

expectTypeOf(input.matchAll(everyMatch)).toEqualTypeOf<IterableIterator<Match>>()
expectTypeOf(input.matchAll(globalAndMore)).toEqualTypeOf<IterableIterator<Match>>()
// expect-deprecated
expectTypeOf(input.matchAll(plain)).toEqualTypeOf<never>()
// expect-deprecated
expectTypeOf(input.matchAll(stickyOnly)).toEqualTypeOf<never>()

expectTypeOf(input.replaceAll(everyMatch, '')).toEqualTypeOf<string>()
// expect-deprecated
expectTypeOf(input.replaceAll(plain, '')).toEqualTypeOf<never>()
// expect-deprecated
expectTypeOf(input.replaceAll(plain, match => match)).toEqualTypeOf<never>()

expectTypeOf(input.match(/a/)).toEqualTypeOf<RegExpMatchArray | null>()
expectTypeOf(input.replace(/a/, 'b')).toEqualTypeOf<string>()
expectTypeOf(/a/.exec(input)).toEqualTypeOf<RegExpExecArray | null>()

declare const unknownFlags: MagicRegExp<'/a/', [['letter', 'a' | 'b']]>
expectTypeOf(input.match(unknownFlags)).toEqualTypeOf<Match | string[] | null>()

declare const anyPattern: MagicRegExp
const anyMatch = input.match(anyPattern)
if (anyMatch && 'groups' in anyMatch) {
  expectTypeOf(anyMatch.groups).toEqualTypeOf<{ [x: string]: string | undefined }>()
  expectTypeOf(anyMatch[1]).toEqualTypeOf<string | undefined>()
}
