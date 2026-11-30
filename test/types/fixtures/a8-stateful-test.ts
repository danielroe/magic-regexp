import type { MagicRegExp } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { caseInsensitive, createRegExp, global, multiline, sticky } from 'magic-regexp'

declare const input: string
declare const unknownFlags: MagicRegExp

const everyMatch = createRegExp('a', [global])
const everyMatchAndMore = createRegExp('a', [global, caseInsensitive])
const stickyOnly = createRegExp('a', [sticky])
const stateless = createRegExp('a')
const statelessWithFlags = createRegExp('a', [caseInsensitive, multiline])

// expect-deprecated
expectTypeOf(everyMatch.test(input)).toEqualTypeOf<boolean>()
// expect-deprecated
expectTypeOf(everyMatchAndMore.test(input)).toEqualTypeOf<boolean>()
// expect-deprecated
expectTypeOf(stickyOnly.test(input)).toEqualTypeOf<boolean>()

expectTypeOf(stateless.test(input)).toEqualTypeOf<boolean>()
expectTypeOf(statelessWithFlags.test(input)).toEqualTypeOf<boolean>()
expectTypeOf(unknownFlags.test(input)).toEqualTypeOf<boolean>()
expectTypeOf(/a/.test(input)).toEqualTypeOf<boolean>()
expectTypeOf(everyMatch.exec(input)).not.toBeAny()
