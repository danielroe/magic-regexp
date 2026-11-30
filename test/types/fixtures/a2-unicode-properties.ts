import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { createRegExp, exactly, not, oneOrMore, unicode, unicodeProperty } from 'magic-regexp'

declare const input: string

expectTypeOf(unicodeProperty('Letter')).toExtend<Input<'\\p{Letter}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('L')).toExtend<Input<'\\p{L}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('Lu')).toExtend<Input<'\\p{Lu}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('Uppercase_Letter')).toExtend<Input<'\\p{Uppercase_Letter}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('Emoji')).toExtend<Input<'\\p{Emoji}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('ASCII')).toExtend<Input<'\\p{ASCII}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('White_Space')).toExtend<Input<'\\p{White_Space}', [], [string], 'atom'>>()

expectTypeOf(unicodeProperty('Script', 'Greek')).toExtend<Input<'\\p{Script=Greek}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('sc', 'Grek')).toExtend<Input<'\\p{sc=Grek}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('Script_Extensions', 'Latin')).toExtend<Input<'\\p{Script_Extensions=Latin}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('scx', 'Latn')).toExtend<Input<'\\p{scx=Latn}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('General_Category', 'Letter')).toExtend<Input<'\\p{General_Category=Letter}', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('gc', 'Lu')).toExtend<Input<'\\p{gc=Lu}', [], [string], 'atom'>>()

expectTypeOf(not.unicodeProperty('Letter')).toExtend<Input<'\\P{Letter}', [], [string], 'atom'>>()
expectTypeOf(not.unicodeProperty('Script', 'Greek')).toExtend<Input<'\\P{Script=Greek}', [], [string], 'atom'>>()

expectTypeOf(unicodeProperty('Letter')).not.toBeAny()
expectTypeOf(unicodeProperty('Script', 'Greek')).not.toBeAny()
expectTypeOf(unicodeProperty('General_Category', 'Letter')).not.toBeAny()
expectTypeOf(not.unicodeProperty('Letter')).not.toBeAny()
expectTypeOf(not.unicodeProperty('Script', 'Greek')).not.toBeAny()

expectTypeOf(oneOrMore(unicodeProperty('Letter'))).toEqualTypeOf<Input<'\\p{Letter}+', [], [string], 'quantified'>>()
expectTypeOf(unicodeProperty('Letter').times(2)).toEqualTypeOf<Input<'\\p{Letter}{2}', [], [string], 'quantified'>>()
expectTypeOf(exactly('a', unicodeProperty('Letter'))).toEqualTypeOf<Input<'a\\p{Letter}', [], ['a', string], 'other'>>()

const word = createRegExp(oneOrMore(unicodeProperty('Letter')).groupedAs('word'), [unicode])
expectTypeOf(input.match(word)!.groups).toEqualTypeOf<{ word: string }>()

// @ts-expect-error not a Unicode property
unicodeProperty('Lettr')
// @ts-expect-error not a script
unicodeProperty('Script', 'Klingon')
// @ts-expect-error a script is not a general category
unicodeProperty('General_Category', 'Greek')
// @ts-expect-error a script needs the `Script` or `Script_Extensions` key
unicodeProperty('Greek')
// @ts-expect-error a binary property takes no value
unicodeProperty('Emoji', 'Yes')
