import { expectTypeOf } from 'expect-type'
import { createRegExp, exactly, global, maybe, withIndices } from 'magic-regexp'

declare const input: string

const pattern = [
  exactly('a').groupedAs('first'),
  maybe(exactly('b').grouped()),
] as const
const indexed = createRegExp(...pattern, [withIndices])
const indexedMatch = input.match(indexed)!

expectTypeOf(indexedMatch.indices).toEqualTypeOf<
  readonly [[number, number], [number, number], [number, number] | undefined] & { groups: { first: [number, number] } }
>()
expectTypeOf(indexedMatch.indices[1]).toEqualTypeOf<[number, number]>()
expectTypeOf(indexedMatch.indices.groups.first).toEqualTypeOf<[number, number]>()
expectTypeOf(indexed.exec(input)!.indices[2]).toEqualTypeOf<[number, number] | undefined>()

const everyMatch = createRegExp(...pattern, [withIndices, global])
for (const match of input.matchAll(everyMatch))
  expectTypeOf(match.indices.groups).toEqualTypeOf<{ first: [number, number] }>()

const unnamed = createRegExp(exactly('a').grouped(), [withIndices])
expectTypeOf(input.match(unnamed)!.indices).toEqualTypeOf<readonly [[number, number], [number, number]] & { groups: undefined }>()

// @ts-expect-error `indices` needs the `withIndices` flag
input.match(createRegExp(...pattern))!.indices.toString()
