import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { char, charIn, charNotIn, digit, exactly, letter, not, oneOrMore, tab, whitespace, wordChar } from 'magic-regexp'

expectTypeOf(charIn('-_', whitespace)).toExtend<Input<'[\\-_\\s]', [], [string], 'atom'>>()
expectTypeOf(charIn(whitespace)).toExtend<Input<'[\\s]', [], [string], 'atom'>>()
expectTypeOf(charIn('a', 'b')).toExtend<Input<'[ab]', [], [string], 'atom'>>()
expectTypeOf(charIn(digit, wordChar, tab)).toExtend<Input<'[\\d\\w\\t]', [], [string], 'atom'>>()
expectTypeOf(charIn(not.digit, not.whitespace)).toExtend<Input<'[\\D\\S]', [], [string], 'atom'>>()
expectTypeOf(charIn(digit, letter)).toExtend<Input<'[\\da-zA-Z]', [], [string], 'atom'>>()
expectTypeOf(charIn(letter.lowercase, '_')).toExtend<Input<'[a-z_]', [], [string], 'atom'>>()
expectTypeOf(charIn('_', charIn.from('a', 'f'), digit)).toExtend<Input<'[_a-f\\d]', [], [string], 'atom'>>()
expectTypeOf(charNotIn(whitespace, '-')).toExtend<Input<'[^\\s\\-]', [], [string], 'atom'>>()
expectTypeOf(charNotIn(charIn.from('a', 'f'))).toExtend<Input<'[^a-f]', [], [string], 'atom'>>()

expectTypeOf(charIn('a').orChar(digit)).toExtend<Input<'[a\\d]', [], [string], 'atom'>>()
expectTypeOf(charIn('a').orChar('b', whitespace)).toExtend<Input<'[ab\\s]', [], [string], 'atom'>>()
expectTypeOf(charIn(digit).orChar.from('a', 'f')).toExtend<Input<'[\\da-f]', [], [string], 'atom'>>()
expectTypeOf(charNotIn('a').orChar(digit)).toExtend<Input<'[^a\\d]', [], [string], 'atom'>>()

expectTypeOf(charIn('ab')).toExtend<Input<'[ab]', [], [string], 'atom'>>()
expectTypeOf(charIn('a-]')).toExtend<Input<'[a\\-\\]]', [], [string], 'atom'>>()
expectTypeOf(charIn.from('a', 'z')).toExtend<Input<'[a-z]', [], [string], 'atom'>>()
expectTypeOf(charIn('-_', whitespace).times.any()).toEqualTypeOf<Input<'[\\-_\\s]*', [], [string], 'quantified'>>()
expectTypeOf(charIn('-_', whitespace)).not.toBeAny()
expectTypeOf(charIn(digit, letter)).not.toBeAny()
expectTypeOf(charNotIn(whitespace, '-')).not.toBeAny()
expectTypeOf(charIn('a').orChar('b', whitespace)).not.toBeAny()
expectTypeOf(charIn(digit).orChar.from('a', 'f')).not.toBeAny()

// @ts-expect-error `char` is not a character class
charIn(char)
// @ts-expect-error a quantified input is not a character class
charIn(oneOrMore(digit))
// @ts-expect-error a sequence is not a character class
charIn(exactly('ab'))
// @ts-expect-error a quantified input is not a character class
charIn('a').orChar(digit.optionally())
