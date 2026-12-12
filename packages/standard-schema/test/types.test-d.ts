import type { InferString } from 'magic-regexp'
import type { StandardSchemaV1 } from '../src/index'

import { expectTypeOf } from 'expect-type'
import { createRegExp, exactly, letter, oneOrMore } from 'magic-regexp'
import { toStandardSchema } from '../src/index'

const exact = toStandardSchema(exactly('foo'))
expectTypeOf(exact).toEqualTypeOf<StandardSchemaV1<string, 'foo'>>()
expectTypeOf<StandardSchemaV1.InferInput<typeof exact>>().toEqualTypeOf<string>()
expectTypeOf<StandardSchemaV1.InferOutput<typeof exact>>().toEqualTypeOf<'foo'>()

const partial = exactly(oneOrMore(letter), 'x')
const partialSchema = toStandardSchema(partial)
expectTypeOf(partialSchema).toEqualTypeOf<StandardSchemaV1<string, InferString<typeof partial>>>()
expectTypeOf<StandardSchemaV1.InferInput<typeof partialSchema>>().toEqualTypeOf<string>()
expectTypeOf<StandardSchemaV1.InferOutput<typeof partialSchema>>().toEqualTypeOf<`${string}x`>()

// @ts-expect-error a MagicRegExp is not an Input
toStandardSchema(createRegExp('foo'))
