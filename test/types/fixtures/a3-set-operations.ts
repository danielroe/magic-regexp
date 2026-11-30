import type { Input, MagicRegExp } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { charIn, charNotIn, createRegExp, digit, global, unicodeProperty, unicodeSets } from 'magic-regexp'

expectTypeOf<typeof unicodeSets>().toEqualTypeOf<'v'>()
expectTypeOf(createRegExp(charIn('a'), [unicodeSets])).toEqualTypeOf<MagicRegExp<'/[a]/v', [], 'v', [string]>>()
expectTypeOf(createRegExp('a', [unicodeSets, global])).toEqualTypeOf<MagicRegExp<'/a/gv', [], 'g' | 'v', ['a']>>()

expectTypeOf(charIn.from('a', 'z').notChar('aeiou')).toExtend<Input<'[[a-z]--[aeiou]]', [], [string], 'atom'>>()
expectTypeOf(charIn.from('a', 'z').notChar('aeiou', digit)).toExtend<Input<'[[a-z]--[aeiou\\d]]', [], [string], 'atom'>>()
expectTypeOf(charIn.from('a', 'z').andChar('aeiouy')).toExtend<Input<'[[a-z]&&[aeiouy]]', [], [string], 'atom'>>()
expectTypeOf(charIn.from('a', 'z').andChar(charIn.from('m', 'z'))).toExtend<Input<'[[a-z]&&[m-z]]', [], [string], 'atom'>>()
expectTypeOf(charNotIn('abc').andChar(digit)).toExtend<Input<'[[^abc]&&[\\d]]', [], [string], 'atom'>>()
expectTypeOf(charIn.from('a', 'z').andChar('aeiouy').notChar('y')).toExtend<Input<'[[[a-z]&&[aeiouy]]--[y]]', [], [string], 'atom'>>()

expectTypeOf(charIn(unicodeProperty('Script', 'Greek')).andChar(unicodeProperty('Letter'))).toExtend<Input<'[[\\p{Script=Greek}]&&[\\p{Letter}]]', [], [string], 'atom'>>()
expectTypeOf(charIn(unicodeProperty('Letter'), '_')).toExtend<Input<'[\\p{Letter}_]', [], [string], 'atom'>>()
expectTypeOf(unicodeProperty('RGI_Emoji')).toExtend<Input<'\\p{RGI_Emoji}', [], [string], 'atom'>>()

expectTypeOf(charIn('_', charNotIn('a'))).toExtend<Input<'[_[^a]]', [], [string], 'atom'>>()
expectTypeOf(charIn('x', charIn.from('a', 'z').notChar('q'))).toExtend<Input<'[x[[a-z]--[q]]]', [], [string], 'atom'>>()
expectTypeOf(charIn('xyz').orString('abc', 'def')).toExtend<Input<'[xyz\\q{abc|def}]', [], [string], 'atom'>>()

expectTypeOf(charIn.from('a', 'z').notChar('aeiou').times.any()).toEqualTypeOf<Input<'[[a-z]--[aeiou]]*', [], [string], 'quantified'>>()
expectTypeOf(charIn.from('a', 'z').notChar('aeiou')).not.toBeAny()
expectTypeOf(charIn.from('a', 'z').andChar('aeiouy')).not.toBeAny()
expectTypeOf(charNotIn('abc').andChar(digit)).not.toBeAny()
expectTypeOf(charIn('_', charNotIn('a'))).not.toBeAny()
expectTypeOf(charIn('xyz').orString('abc', 'def')).not.toBeAny()
expectTypeOf(unicodeProperty('RGI_Emoji')).not.toBeAny()
