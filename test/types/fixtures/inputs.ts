import type { Input } from 'magic-regexp'
import { expectTypeOf } from 'expect-type'
import { anyOf, carriageReturn, char, charIn, charNotIn, digit, exactly, letter, linefeed, maybe, not, oneOrMore, tab, whitespace, word, wordBoundary, wordChar } from 'magic-regexp'

expectTypeOf(exactly('foo')).toEqualTypeOf<Input<'foo', [], ['foo'], 'other'>>()
expectTypeOf(exactly('a')).toEqualTypeOf<Input<'a', [], ['a'], 'atom'>>()
expectTypeOf(exactly('.')).toEqualTypeOf<Input<'\\.', [], ['.'], 'atom'>>()
expectTypeOf(exactly('a.b', '/c')).toEqualTypeOf<Input<'a\\.b\\/c', [], ['a.b', '/c'], 'other'>>()
expectTypeOf(exactly('a\\b')).toEqualTypeOf<Input<'a\\\\b', [], ['a\\b'], 'other'>>()
expectTypeOf(exactly()).toEqualTypeOf<Input<'', [], [], 'other'>>()
expectTypeOf(exactly('foo', digit, 'bar')).toEqualTypeOf<Input<'foo\\dbar', [], ['foo', string, 'bar'], 'other'>>()
expectTypeOf(exactly(exactly('foo'))).toEqualTypeOf<Input<'foo', [], ['foo'], 'other'>>()
expectTypeOf(exactly(anyOf('a', 'b'))).toEqualTypeOf<Input<'(?:a|b)', [], [['a' | 'b']], 'group'>>()

expectTypeOf(exactly('foo').and('bar')).toEqualTypeOf<Input<'foobar', [], ['foo', 'bar'], 'other'>>()
expectTypeOf(exactly('foo').and('bar', digit)).toEqualTypeOf<Input<'foobar\\d', [], ['foo', 'bar', string], 'other'>>()
expectTypeOf(exactly('foo').and()).toEqualTypeOf<Input<'foo', [], ['foo'], 'other'>>()

expectTypeOf(anyOf('foo', 'bar')).toEqualTypeOf<Input<'(?:foo|bar)', [], [['foo' | 'bar']], 'group'>>()
expectTypeOf(anyOf('a.b', digit)).toEqualTypeOf<Input<'(?:a\\.b|\\d)', [], [string], 'group'>>()
expectTypeOf(anyOf('foo')).toEqualTypeOf<Input<'(?:foo)', [], [['foo']], 'group'>>()
expectTypeOf(anyOf()).toEqualTypeOf<Input<'(?:)', [], [[never]], 'group'>>()
expectTypeOf(exactly('foo').or('bar', 'baz')).toEqualTypeOf<Input<'(?:foo|bar|baz)', [], [['foo' | 'bar' | 'baz']], 'group'>>()
expectTypeOf(exactly('foo').or(digit)).toEqualTypeOf<Input<'(?:foo|\\d)', [], [string], 'group'>>()

expectTypeOf(maybe('foo')).toEqualTypeOf<Input<'(?:foo)?', [], [string], 'optional'>>()
expectTypeOf(maybe('a')).toEqualTypeOf<Input<'a?', [], [string], 'quantified'>>()
expectTypeOf(maybe(digit)).toEqualTypeOf<Input<'\\d?', [], [string], 'quantified'>>()
expectTypeOf(maybe(anyOf('a', 'b'))).toEqualTypeOf<Input<'(?:a|b)?', [], [string], 'optional'>>()
expectTypeOf(maybe('foo', digit)).toEqualTypeOf<Input<'(?:foo\\d)?', [], [string], 'optional'>>()
expectTypeOf(oneOrMore('foo')).toEqualTypeOf<Input<'(?:foo)+', [], [string], 'repeated'>>()
expectTypeOf(oneOrMore(digit)).toEqualTypeOf<Input<'\\d+', [], [string], 'quantified'>>()
expectTypeOf(oneOrMore(anyOf('a', 'b'))).toEqualTypeOf<Input<'(?:a|b)+', [], [string], 'repeated'>>()
expectTypeOf(oneOrMore(oneOrMore(digit))).toEqualTypeOf<Input<'(?:\\d+)+', [], [string], 'repeated'>>()

const foo = exactly('foo')
expectTypeOf(foo.optionally()).toEqualTypeOf<Input<'(?:foo)?', [], [string], 'optional'>>()
expectTypeOf(foo.times(3)).toEqualTypeOf<Input<'(?:foo){3}', [], [string], 'repeated'>>()
expectTypeOf(foo.times(0)).toEqualTypeOf<Input<'(?:foo){0}', [], [string], 'optional'>>()
expectTypeOf(foo.times.any()).toEqualTypeOf<Input<'(?:foo)*', [], [string], 'optional'>>()
expectTypeOf(foo.times.atLeast(2)).toEqualTypeOf<Input<'(?:foo){2,}', [], [string], 'repeated'>>()
expectTypeOf(foo.times.atLeast(0)).toEqualTypeOf<Input<'(?:foo){0,}', [], [string], 'optional'>>()
expectTypeOf(foo.times.atMost(2)).toEqualTypeOf<Input<'(?:foo){0,2}', [], [string], 'optional'>>()
expectTypeOf(foo.times.between(1, 3)).toEqualTypeOf<Input<'(?:foo){1,3}', [], [string], 'repeated'>>()
expectTypeOf(foo.times.between(0, 3)).toEqualTypeOf<Input<'(?:foo){0,3}', [], [string], 'optional'>>()
expectTypeOf(digit.times(4)).toEqualTypeOf<Input<'\\d{4}', [], [string], 'quantified'>>()
expectTypeOf(digit.optionally()).toEqualTypeOf<Input<'\\d?', [], [string], 'quantified'>>()
expectTypeOf(anyOf('a', 'b').times(2)).toEqualTypeOf<Input<'(?:a|b){2}', [], [string], 'repeated'>>()
expectTypeOf(digit.times(2).times(3)).toEqualTypeOf<Input<'(?:\\d{2}){3}', [], [string], 'repeated'>>()

expectTypeOf(foo.at.lineStart()).toEqualTypeOf<Input<'^foo', [], ['foo'], 'other'>>()
expectTypeOf(foo.at.lineEnd()).toEqualTypeOf<Input<'foo$', [], ['foo'], 'other'>>()

expectTypeOf(charIn('ab')).toExtend<Input<'[ab]', [], [string], 'atom'>>()
expectTypeOf(charIn('a-]')).toExtend<Input<'[a\\-\\]]', [], [string], 'atom'>>()
expectTypeOf(charNotIn('ab')).toExtend<Input<'[^ab]', [], [string], 'atom'>>()
expectTypeOf(charIn('a').orChar('b')).toExtend<Input<'[ab]', [], [string], 'atom'>>()
expectTypeOf(charIn.from('a', 'z')).toExtend<Input<'[a-z]', [], [string], 'atom'>>()
expectTypeOf(charIn('_').orChar.from('a', 'z')).toExtend<Input<'[_a-z]', [], [string], 'atom'>>()
expectTypeOf(charIn('ab').times.any()).toEqualTypeOf<Input<'[ab]*', [], [string], 'quantified'>>()
expectTypeOf(charIn('ab')).not.toBeAny()
expectTypeOf(charNotIn('ab')).not.toBeAny()
expectTypeOf(charIn('a').orChar('b')).not.toBeAny()
expectTypeOf(charIn.from('a', 'z')).not.toBeAny()
expectTypeOf(charIn('_').orChar.from('a', 'z')).not.toBeAny()

expectTypeOf(char).toExtend<Input<'.', [], [string], 'atom'>>()
expectTypeOf(word).toExtend<Input<'\\b\\w+\\b', [], [string], 'other'>>()
expectTypeOf(wordChar).toExtend<Input<'\\w', [], [string], 'atom'>>()
expectTypeOf(wordBoundary).toExtend<Input<'\\b', [], [], 'other'>>()
expectTypeOf(digit).toExtend<Input<'\\d', [], [string], 'atom'>>()
expectTypeOf(whitespace).toExtend<Input<'\\s', [], [string], 'atom'>>()
expectTypeOf(letter).toExtend<Input<'[a-zA-Z]', [], [string], 'atom'>>()
expectTypeOf(letter.lowercase).toExtend<Input<'[a-z]', [], [string], 'atom'>>()
expectTypeOf(letter.uppercase).toExtend<Input<'[A-Z]', [], [string], 'atom'>>()
expectTypeOf(tab).toExtend<Input<'\\t', [], ['\t'], 'atom'>>()
expectTypeOf(linefeed).toExtend<Input<'\\n', [], ['\n'], 'atom'>>()
expectTypeOf(carriageReturn).toExtend<Input<'\\r', [], ['\r'], 'atom'>>()
expectTypeOf(not.word).toExtend<Input<'\\W+', [], [string], 'other'>>()
expectTypeOf(not.wordChar).toExtend<Input<'\\W', [], [string], 'atom'>>()
expectTypeOf(not.wordBoundary).toExtend<Input<'\\B', [], [], 'other'>>()
expectTypeOf(not.digit).toExtend<Input<'\\D', [], [string], 'atom'>>()
expectTypeOf(not.whitespace).toExtend<Input<'\\S', [], [string], 'atom'>>()
expectTypeOf(not.letter).toExtend<Input<'[^a-zA-Z]', [], [string], 'atom'>>()
expectTypeOf(not.letter.lowercase).toExtend<Input<'[^a-z]', [], [string], 'atom'>>()
expectTypeOf(not.letter.uppercase).toExtend<Input<'[^A-Z]', [], [string], 'atom'>>()
expectTypeOf(not.tab).toExtend<Input<'[^\\t]', [], [string], 'atom'>>()
expectTypeOf(not.linefeed).toExtend<Input<'[^\\n]', [], [string], 'atom'>>()
expectTypeOf(not.carriageReturn).toExtend<Input<'[^\\r]', [], [string], 'atom'>>()
for (const preset of [
  char,
  word,
  wordChar,
  wordBoundary,
  digit,
  whitespace,
  letter,
  letter.lowercase,
  letter.uppercase,
  tab,
  linefeed,
  carriageReturn,
])
  expectTypeOf(preset).not.toBeAny()
for (const preset of [
  not.word,
  not.wordChar,
  not.wordBoundary,
  not.digit,
  not.whitespace,
  not.letter,
  not.letter.lowercase,
  not.letter.uppercase,
  not.tab,
  not.linefeed,
  not.carriageReturn,
])
  expectTypeOf(preset).not.toBeAny()

expectTypeOf(maybe(wordBoundary)).toEqualTypeOf<Input<'(?:\\b)?', [], [string], 'optional'>>()
expectTypeOf(exactly('a', wordBoundary, 'b')).toEqualTypeOf<Input<'a\\bb', [], ['a', 'b'], 'other'>>()
