import { describe, expect, it } from 'vitest'
import * as helpers from '../src'
import { convert as _convert } from '../src/converter'

const convert = (regex: RegExp) => _convert(regex, { argsOnly: true })

/** Built from a string, since CodeQL flags a literal that can never match. */
function unmatchable(source: string) {
  return new RegExp(source)
}

describe('basic', () => {
  it('charIn', () => {
    expect(convert(/[abc]/)).toMatchInlineSnapshot(`"charIn('abc')"`)
    expect(convert(/[abc\d]/)).toMatchInlineSnapshot(`"charIn('abc', digit)"`)
    expect(convert(/[0-9]/)).toMatchInlineSnapshot(`"charIn.from('0', '9')"`)
    expect(convert(/[\w-]/)).toMatchInlineSnapshot(`"charIn(wordChar, '-')"`)
    expect(convert(/[\t\d]/)).toMatchInlineSnapshot(`"charIn(tab, digit)"`)
    expect(convert(/[\t\n\r]/)).toMatchInlineSnapshot(`"charIn(tab, linefeed, carriageReturn)"`)
    expect(convert(/[\sA-Z]/)).toMatchInlineSnapshot(
      `"charIn(whitespace, charIn.from('A', 'Z'))"`,
    )
  })

  /* eslint-disable regexp/no-dupe-characters-character-class, regexp/no-escape-backspace, regexp/no-obscure-range -- these class spellings are what is under test */
  it('character class escapes', () => {
    expect(convert(/[\b]/)).toMatchInlineSnapshot(`"charIn('\\x08')"`)
    expect(convert(/[\f]/)).toMatchInlineSnapshot(`"charIn('\\f')"`)
    expect(convert(/[\v]/)).toMatchInlineSnapshot(`"charIn('\\v')"`)
    expect(convert(/[\cA]/)).toMatchInlineSnapshot(`"charIn('\\x01')"`)
    expect(convert(/[\t-z]/)).toMatchInlineSnapshot(`"charIn.from('\\t', 'z')"`)
    expect(convert(/[a\t-z]/)).toMatchInlineSnapshot(`"charIn('a', charIn.from('\\t', 'z'))"`)
    expect(convert(/[^\t-z]/)).toMatchInlineSnapshot(`"charNotIn.from('\\t', 'z')"`)
  })
  /* eslint-enable regexp/no-dupe-characters-character-class, regexp/no-escape-backspace, regexp/no-obscure-range */

  it('charNotIn', () => {
    expect(convert(/[^abc]/)).toMatchInlineSnapshot(`"charNotIn('abc')"`)
    expect(convert(/[^abc\d]/)).toMatchInlineSnapshot(`"charNotIn('abc', digit)"`)
    expect(convert(/[^0-9]/)).toMatchInlineSnapshot(`"charNotIn.from('0', '9')"`)
    expect(convert(/[^\s\-]/)).toMatchInlineSnapshot(`"charNotIn(whitespace, '-')"`)
  })

  it('or', () => {
    expect(convert(/a|b|c/)).toMatchInlineSnapshot(`"exactly('a').or('b').or('c')"`)
    expect(convert(/a|b/)).toMatchInlineSnapshot(`"exactly('a').or('b')"`)
    expect(convert(/aba|abb|abc/)).toMatchInlineSnapshot(`"exactly('aba').or('abb').or('abc')"`)
    expect(convert(/[abc]|abb|abc/)).toMatchInlineSnapshot(`"charIn('abc').or('abb').or('abc')"`)
    expect(convert(/(a|b)|abb|abc/)).toMatchInlineSnapshot(
      `"exactly('a').or('b').grouped().or('abb').or('abc')"`,
    )
    expect(convert(/(?:a[b]c|d)/)).toMatchInlineSnapshot(`"exactly('a', charIn('b'), 'c').or('d')"`)
    expect(convert(/(?:a[b]c|d[d])/)).toMatchInlineSnapshot(
      `"exactly('a', charIn('b'), 'c').or(exactly('d', charIn('d')))"`,
    )
  })

  it('and.referenceTo', () => {
    expect(convert(/(?<group>abc)bcd\k<group>efg/)).toMatchInlineSnapshot(
      `"exactly(exactly('abc').as('group'), 'bcd').and.referenceTo('group'), 'efg'"`,
    )
    expect(convert(/(?<group>abc)|\k<group>/)).toMatchInlineSnapshot(
      `"exactly('abc').as('group').or(exactly('').and.referenceTo('group'))"`,
    )
  })

  it('numbered backreferences', () => {
    expect(convert(/(a)\1/)).toMatchInlineSnapshot(`"exactly('a').grouped(), raw('(?:\\\\1)')"`)
    expect(convert(/(a)(b)\2\1/)).toMatchInlineSnapshot(`"exactly('a').grouped(), exactly('b').grouped(), raw('(?:\\\\2)'), raw('(?:\\\\1)')"`)
    expect(convert(unmatchable('\\1(a)'))).toMatchInlineSnapshot(`"raw('(?:\\\\1)'), exactly('a').grouped()"`)
    expect(convert(/(a)\1*/)).toMatchInlineSnapshot(`"exactly('a').grouped(), raw('(?:\\\\1)').times.any()"`)
    expect(convert(/(?<name>a)\1/)).toMatchInlineSnapshot(`"exactly('a').as('name'), raw('(?:\\\\1)')"`)
  })

  it('regex helpers', () => {
    expect(convert(/\w/)).toMatchInlineSnapshot(`"wordChar"`)
    expect(convert(/\w\b\d\s\t\n\r/)).toMatchInlineSnapshot(
      `"wordChar, wordBoundary, digit, whitespace, tab, linefeed, carriageReturn"`,
    )
    expect(convert(/[A-Z]/)).toMatchInlineSnapshot(`"letter.uppercase"`)
    expect(convert(/[a-z]/)).toMatchInlineSnapshot(`"letter.lowercase"`)
    expect(convert(/[A-Za-z]/)).toMatchInlineSnapshot(`"letter"`)
    expect(convert(/[a-zA-Z]/)).toMatchInlineSnapshot(`"letter"`)
    expect(convert(/./)).toMatchInlineSnapshot(`"char"`)

    // TODO: expected: "word"
    expect(convert(/\b\w+\b/)).toMatchInlineSnapshot(
      `"wordBoundary, oneOrMore(wordChar), wordBoundary"`,
    )
  })

  it('regex helpers (not)', () => {
    expect(convert(/\W\B\D\S/)).toMatchInlineSnapshot(
      `"not.wordChar, not.wordBoundary, not.digit, not.whitespace"`,
    )
    expect(convert(/[^\t]/)).toMatchInlineSnapshot(`"not.tab"`)
    expect(convert(/[^\n]/)).toMatchInlineSnapshot(`"not.linefeed"`)
    expect(convert(/[^\r]/)).toMatchInlineSnapshot(`"not.carriageReturn"`)
    expect(convert(/[^A-Z]/)).toMatchInlineSnapshot(`"not.letter.uppercase"`)
    expect(convert(/[^a-z]/)).toMatchInlineSnapshot(`"not.letter.lowercase"`)
    expect(convert(/[^A-Za-z]/)).toMatchInlineSnapshot(`"not.letter"`)
    expect(convert(/[^a-zA-Z]/)).toMatchInlineSnapshot(`"not.letter"`)

    // TODO: expected: "not.word"
    expect(convert(/\W+/)).toMatchInlineSnapshot(`"oneOrMore(not.wordChar)"`)
  })

  it('unicode properties', () => {
    // sources the linter would rewrite to `\P{Letter}` and `\p{Letter}`
    // eslint-disable-next-line regexp/negation
    const negatedClass = '[^\\p{Letter}]'
    // eslint-disable-next-line regexp/negation
    const negatedProperty = '[^\\P{Letter}]'
    expect(convert(/\p{Letter}/u)).toMatchInlineSnapshot(`"unicodeProperty('Letter'), [unicode]"`)
    expect(convert(/\p{General_Category=Letter}/u)).toMatchInlineSnapshot(`"unicodeProperty('General_Category', 'Letter'), [unicode]"`)
    expect(convert(/\P{Letter}/u)).toMatchInlineSnapshot(`"not.unicodeProperty('Letter'), [unicode]"`)
    expect(convert(/\p{Script=Greek}/u)).toMatchInlineSnapshot(`"unicodeProperty('Script', 'Greek'), [unicode]"`)
    expect(convert(/\p{scx=Latn}/u)).toMatchInlineSnapshot(`"unicodeProperty('scx', 'Latn'), [unicode]"`)
    expect(convert(/\p{gc=Lu}/u)).toMatchInlineSnapshot(`"unicodeProperty('gc', 'Lu'), [unicode]"`)
    expect(convert(/\p{Emoji}/u)).toMatchInlineSnapshot(`"unicodeProperty('Emoji'), [unicode]"`)
    expect(convert(/\p{Letter}+/u)).toMatchInlineSnapshot(`"oneOrMore(unicodeProperty('Letter')), [unicode]"`)
    expect(convert(/[\p{Letter}]/u)).toMatchInlineSnapshot(`"charIn(unicodeProperty('Letter')), [unicode]"`)
    expect(convert(new RegExp(negatedClass, 'u'))).toMatchInlineSnapshot(`"charNotIn(unicodeProperty('Letter')), [unicode]"`)
    expect(convert(/[\P{Letter}]/u)).toMatchInlineSnapshot(`"charIn(not.unicodeProperty('Letter')), [unicode]"`)
    expect(convert(new RegExp(negatedProperty, 'u'))).toMatchInlineSnapshot(`"charNotIn(not.unicodeProperty('Letter')), [unicode]"`)
    expect(convert(/[_\p{Letter}\d]/u)).toMatchInlineSnapshot(
      `"charIn('_', unicodeProperty('Letter'), digit), [unicode]"`,
    )
  })

  it('anyChar', () => {
    /* eslint-disable regexp/match-any, regexp/no-dupe-characters-character-class, regexp/no-empty-character-class -- these class spellings are what is under test */
    expect(convert(/[\s\S]/)).toMatchInlineSnapshot(`"anyChar"`)
    expect(convert(/[\S\s]/)).toMatchInlineSnapshot(`"anyChar"`)
    expect(convert(/[\d\D]/)).toMatchInlineSnapshot(`"anyChar"`)
    expect(convert(/[\w\W]/)).toMatchInlineSnapshot(`"anyChar"`)
    expect(convert(/[^]/)).toMatchInlineSnapshot(`"anyChar"`)
    expect(convert(/[\s\S]*/)).toMatchInlineSnapshot(`"anyChar.times.any()"`)
    expect(convert(/([\s\S])/)).toMatchInlineSnapshot(`"anyChar.grouped()"`)
    expect(convert(/[\s\Sabc]/)).toMatchInlineSnapshot(`"charIn(whitespace, not.whitespace, 'abc')"`)
    expect(convert(/[^\s\S]/)).toMatchInlineSnapshot(`"charNotIn(whitespace, not.whitespace)"`)
    expect(convert(/[\d\S]/)).toMatchInlineSnapshot(`"charIn(digit, not.whitespace)"`)
    expect(convert(/[\d\d]/)).toMatchInlineSnapshot(`"charIn(digit, digit)"`)
    expect(convert(/[\p{Letter}\P{Letter}]/u)).toMatchInlineSnapshot(`"charIn(unicodeProperty('Letter'), not.unicodeProperty('Letter')), [unicode]"`)
    expect(convert(/./s)).toMatchInlineSnapshot(`"char, [dotAll]"`)
    /* eslint-enable regexp/match-any, regexp/no-dupe-characters-character-class, regexp/no-empty-character-class */
  })

  it('character class set operations', () => {
    /* eslint-disable regexp/no-useless-set-operand -- these class spellings are what is under test */
    expect(convert(/[[a-z]&&[m-z]]/v)).toMatchInlineSnapshot(`"charIn(letter.lowercase).andChar(charIn.from('m', 'z')), [unicodeSets]"`)
    expect(convert(/[[a-z]--[aeiou]]/v)).toMatchInlineSnapshot(`"charIn(letter.lowercase).notChar(charIn('aeiou')), [unicodeSets]"`)
    expect(convert(/[[abc]&&[cde]]/v)).toMatchInlineSnapshot(`"charIn('abc').andChar(charIn('cde')), [unicodeSets]"`)
    expect(convert(/[[abc]--[cde]]/v)).toMatchInlineSnapshot(`"charIn('abc').notChar(charIn('cde')), [unicodeSets]"`)
    expect(convert(/[[[a-z]&&[m-z]]--[y]]/v)).toMatchInlineSnapshot(`"charIn(letter.lowercase).andChar(charIn.from('m', 'z')).notChar(charIn('y')), [unicodeSets]"`)
    expect(convert(/[^[abc]&&[cde]]/v)).toMatchInlineSnapshot(`"charNotIn(charIn('abc').andChar(charIn('cde'))), [unicodeSets]"`)
    expect(convert(/[[a-z]--[aeiou]]*/v)).toMatchInlineSnapshot(`"charIn(letter.lowercase).notChar(charIn('aeiou')).times.any(), [unicodeSets]"`)
    /* eslint-enable regexp/no-useless-set-operand */
  })

  it('nested classes and string disjunctions', () => {
    expect(convert(/[[a]]/v)).toMatchInlineSnapshot(`"charIn(charIn('a')), [unicodeSets]"`)
    expect(convert(/[^[a]]/v)).toMatchInlineSnapshot(`"charNotIn(charIn('a')), [unicodeSets]"`)
    expect(convert(/[a[bc]d]/v)).toMatchInlineSnapshot(`"charIn('a', charIn('bc'), 'd'), [unicodeSets]"`)
    expect(convert(/[\q{abc|def}]/v)).toMatchInlineSnapshot(`"charIn.orString('abc', 'def'), [unicodeSets]"`)
    expect(convert(/[xyz\q{abc|def}]/v)).toMatchInlineSnapshot(`"charIn('xyz').orString('abc', 'def'), [unicodeSets]"`)
    expect(convert(/[^a[b]c]/v)).toMatchInlineSnapshot(`"charNotIn('a', charIn('b'), 'c'), [unicodeSets]"`)
  })

  it('properties of strings', () => {
    expect(convert(/\p{RGI_Emoji}/v)).toMatchInlineSnapshot(`"unicodeProperty('RGI_Emoji'), [unicodeSets]"`)
    expect(convert(/[\p{RGI_Emoji}]/v)).toMatchInlineSnapshot(`"charIn(unicodeProperty('RGI_Emoji')), [unicodeSets]"`)
    expect(convert(/[[\p{RGI_Emoji}]]/v)).toMatchInlineSnapshot(`"charIn(charIn(unicodeProperty('RGI_Emoji'))), [unicodeSets]"`)
  })

  it('char', () => {
    expect(convert(/\x3B/)).toMatchInlineSnapshot(`"';'"`)
    // built at runtime so static analysis doesn't read \42 as a back reference
    const legacyOctal = '\\42'
    expect(convert(new RegExp(legacyOctal))).toMatchInlineSnapshot(`"'"'"`)
    // @ts-expect-error testing invalid input
    expect(convert(/\073/)).toMatchInlineSnapshot(`"';'"`)
    expect(convert(/\u003B/)).toMatchInlineSnapshot(`"';'"`)
  })

  it('meta character escapes', () => {
    expect(convert(/\f/)).toMatchInlineSnapshot(`"'\\f'"`)
    expect(convert(/\v/)).toMatchInlineSnapshot(`"'\\v'"`)
    expect(convert(/\cA/)).toMatchInlineSnapshot(`"'\\x01'"`)
    expect(convert(/\cZ/)).toMatchInlineSnapshot(`"'\\x1a'"`)
  })

  it('maybe (optionally)', () => {
    expect(convert(/a?/)).toMatchInlineSnapshot(`"maybe('a')"`)
    expect(convert(/ab?/)).toMatchInlineSnapshot(`"'a', maybe('b')"`)
    expect(convert(/a?b?/)).toMatchInlineSnapshot(`"maybe('a'), maybe('b')"`)
    expect(convert(/a|b?/)).toMatchInlineSnapshot(`"exactly('a').or(maybe('b'))"`)
  })

  it('lazy', () => {
    expect(convert(/a*?/)).toMatchInlineSnapshot(`"exactly('a').times.any.fewest()"`)
    expect(convert(/a+?/)).toMatchInlineSnapshot(`"oneOrMore.fewest('a')"`)
    expect(convert(/a??/)).toMatchInlineSnapshot(`"maybe.fewest('a')"`)
    expect(convert(/a{2,}?/)).toMatchInlineSnapshot(`"exactly('a').times.atLeast.fewest(2)"`)
    expect(convert(/a{0,3}?/)).toMatchInlineSnapshot(`"exactly('a').times.atMost.fewest(3)"`)
    expect(convert(/a{1,3}?/)).toMatchInlineSnapshot(`"exactly('a').times.between.fewest(1, 3)"`)
    // eslint-disable-next-line regexp/no-useless-lazy
    expect(convert(/a{2}?/)).toMatchInlineSnapshot(`"exactly('a').times(2)"`)
  })

  it('assertion placement', () => {
    expect(convert(unmatchable('a^'))).toMatchInlineSnapshot(`"'a', exactly('').at.lineStart()"`)
    expect(convert(unmatchable('$a'))).toMatchInlineSnapshot(`"exactly('').at.lineEnd(), 'a'"`)
    expect(convert(/(?=a)b/)).toMatchInlineSnapshot(`"exactly('').before('a'), 'b'"`)
    expect(convert(/(?!a)b/)).toMatchInlineSnapshot(`"exactly('').notBefore('a'), 'b'"`)
    expect(convert(/a(?<=b)/)).toMatchInlineSnapshot(`"'a', exactly('').after('b')"`)
    expect(convert(/a(?<!b)/)).toMatchInlineSnapshot(`"'a', exactly('').notAfter('b')"`)
  })

  it('oneOrMore', () => {
    expect(convert(/a+/)).toMatchInlineSnapshot(`"oneOrMore('a')"`)
    expect(convert(/ab+/)).toMatchInlineSnapshot(`"'a', oneOrMore('b')"`)
    expect(convert(/a+b+/)).toMatchInlineSnapshot(`"oneOrMore('a'), oneOrMore('b')"`)
    expect(convert(/a|b+/)).toMatchInlineSnapshot(`"exactly('a').or(oneOrMore('b'))"`)
  })

  it('multiple inputs (alternative, and)', () => {
    expect(convert(/abc/)).toMatchInlineSnapshot(`"'abc'"`)
    expect(convert(/a+bc+de+/)).toMatchInlineSnapshot(
      `"oneOrMore('a'), 'b', oneOrMore('c'), 'd', oneOrMore('e')"`,
    )
    expect(convert(/aaa+bbb+ccc+/)).toMatchInlineSnapshot(
      `"'aa', oneOrMore('a'), 'bb', oneOrMore('b'), 'cc', oneOrMore('c')"`,
    )
    expect(convert(/a|bcd|a+bbb+ccc+/)).toMatchInlineSnapshot(
      `"exactly('a').or('bcd').or(exactly(oneOrMore('a'), 'bb', oneOrMore('b'), 'cc', oneOrMore('c')))"`,
    )
    expect(convert(/a(?:b[cd]ef)ghi/)).toMatchInlineSnapshot(
      `"'a', exactly('b', charIn('cd'), 'ef'), 'ghi'"`,
    )
  })

  it('exactly (escaped)', () => {
    expect(convert(/1\.2\*3/)).toMatchInlineSnapshot(`"'1.2*3'"`)
    expect(convert(/1.23/)).toMatchInlineSnapshot(`"'1', char, '23'"`)
  })

  it('exactly (string literal escapes)', () => {
    expect(convert(/a\\b/)).toMatchInlineSnapshot(`"'a\\\\b'"`)
    // eslint-disable-next-line no-control-regex, regexp/control-character-escape
    expect(convert(/a\x0A/)).toMatchInlineSnapshot(`"'a\\n'"`)
    expect(convert(/a\u2028/)).toMatchInlineSnapshot(`"'a\\u2028'"`)
    expect(convert(/a\u2029/)).toMatchInlineSnapshot(`"'a\\u2029'"`)
  })

  // chaining inputs
  it('at', () => {
    expect(convert(/^abc$/)).toMatchInlineSnapshot(`"exactly('abc').at.lineStart().at.lineEnd()"`)
    expect(convert(/^abbc$/)).toMatchInlineSnapshot(`"exactly('abbc').at.lineStart().at.lineEnd()"`)
    expect(convert(/^a[b]c$/)).toMatchInlineSnapshot(
      `"exactly('a').at.lineStart(), charIn('b'), exactly('c').at.lineEnd()"`,
    )
    expect(convert(/^\b$/)).toMatchInlineSnapshot(`"wordBoundary.at.lineStart().at.lineEnd()"`)

    // edge cases
    expect(convert(/^$/)).toMatchInlineSnapshot(`"exactly('').at.lineEnd().at.lineStart()"`)
    expect(convert(/^/)).toMatchInlineSnapshot(`"exactly('').at.lineStart()"`)
    expect(convert(/$/)).toMatchInlineSnapshot(`"exactly('').at.lineEnd()"`)
  })

  it('times', () => {
    expect(convert(/a*/)).toMatchInlineSnapshot(`"exactly('a').times.any()"`)
    expect(convert(/abc*/)).toMatchInlineSnapshot(`"'ab', exactly('c').times.any()"`)
    expect(convert(/(abc)*/)).toMatchInlineSnapshot(`"exactly('abc').grouped().times.any()"`)
    expect(convert(/[abc]*/)).toMatchInlineSnapshot(`"charIn('abc').times.any()"`)

    expect(convert(/a{1}/)).toMatchInlineSnapshot(`"exactly('a').times(1)"`)
    expect(convert(/a{1,}/)).toMatchInlineSnapshot(`"exactly('a').times.atLeast(1)"`)
    expect(convert(/a{0,3}/)).toMatchInlineSnapshot(`"exactly('a').times.atMost(3)"`)
    expect(convert(/a{1,3}/)).toMatchInlineSnapshot(`"exactly('a').times.between(1, 3)"`)
  })

  it('after, notAfter, before, notBefore', () => {
    expect(convert(/(?<=a)b/)).toMatchInlineSnapshot(`"exactly('b').after('a')"`)
    expect(convert(/(?<=a[a]bc)b/)).toMatchInlineSnapshot(
      `"exactly('b').after('a', charIn('a'), 'bc')"`,
    )

    expect(convert(/(?<!a)b/)).toMatchInlineSnapshot(`"exactly('b').notAfter('a')"`)
    expect(convert(/(?<!a[a]bc)b/)).toMatchInlineSnapshot(
      `"exactly('b').notAfter('a', charIn('a'), 'bc')"`,
    )

    expect(convert(/a(?=b)/)).toMatchInlineSnapshot(`"exactly('a').before('b')"`)
    expect(convert(/a(?=a[a]bc)/)).toMatchInlineSnapshot(
      `"exactly('a').before('a', charIn('a'), 'bc')"`,
    )

    expect(convert(/a(?!b)/)).toMatchInlineSnapshot(`"exactly('a').notBefore('b')"`)
    expect(convert(/a(?!a[a]bc)/)).toMatchInlineSnapshot(
      `"exactly('a').notBefore('a', charIn('a'), 'bc')"`,
    )

    // edge cases
    expect(convert(/(?<=a)/)).toMatchInlineSnapshot(`"exactly('').after('a')"`)
    expect(convert(/(?<!a)/)).toMatchInlineSnapshot(`"exactly('').notAfter('a')"`)
    expect(convert(/(?=a)/)).toMatchInlineSnapshot(`"exactly('').before('a')"`)
    expect(convert(/(?!a)/)).toMatchInlineSnapshot(`"exactly('').notBefore('a')"`)
  })

  it('grouped', () => {
    expect(convert(/(abc)/)).toMatchInlineSnapshot(`"exactly('abc').grouped()"`)
    expect(convert(/(?:abc)/)).toMatchInlineSnapshot(`"exactly('abc')"`)
    expect(convert(/(abc[c]abc)/)).toMatchInlineSnapshot(
      `"exactly('abc', charIn('c'), 'abc').grouped()"`,
    )
    expect(convert(/1(abc[c]abc|a)2/)).toMatchInlineSnapshot(
      `"'1', exactly('abc', charIn('c'), 'abc').or('a').grouped(), '2'"`,
    )
    expect(convert(/((?:abc[bcd]cde)|(?:bcdd))/)).toMatchInlineSnapshot(
      `"exactly('abc', charIn('bcd'), 'cde').or(exactly('bcdd')).grouped()"`,
    )
  })

  it('groupedAs', () => {
    expect(convert(/(?<foo>abc)/)).toMatchInlineSnapshot(`"exactly('abc').as('foo')"`)
    // @ts-expect-error needs a capturing group name
    expect(convert(/(?<\u{03C0}>x)/u)).toMatchInlineSnapshot(`"exactly('x').as('π'), [unicode]"`)
  })

  it('modifiers', () => {
    expect(convert(/(?i:a)/)).toMatchInlineSnapshot(`"exactly('a').with('i')"`)
    expect(convert(/(?-i:a)/)).toMatchInlineSnapshot(`"exactly('a').without('i')"`)
    expect(convert(/(?i-:a)/)).toMatchInlineSnapshot(`"exactly('a').with('i')"`)
    expect(convert(/(?im-s:ab)/)).toMatchInlineSnapshot(`"exactly('ab').with('i', 'm').without('s')"`)
    expect(convert(/(?sim:ab)/)).toMatchInlineSnapshot(`"exactly('ab').with('i', 'm', 's')"`)
    expect(convert(/(?i:)/)).toMatchInlineSnapshot(`"exactly('').with('i')"`)
  })

  it('modifiers around groups and quantifiers', () => {
    expect(convert(/(?i:(a))/)).toMatchInlineSnapshot(`"exactly('a').grouped().with('i')"`)
    expect(convert(/(?i:ab)+/)).toMatchInlineSnapshot(`"oneOrMore(exactly('ab').with('i'))"`)
    expect(convert(/(?m:a(?-s:b))/)).toMatchInlineSnapshot(`"exactly('a', exactly('b').without('s')).with('m')"`)
    expect(convert(/a(?i:b)c/)).toMatchInlineSnapshot(`"'a', exactly('b').with('i'), 'c'"`)
  })
})

describe('generated code', () => {
  const helperNames = Object.keys(helpers).filter(key => key !== 'default')
  function evaluate(source: string): RegExp {
    // eslint-disable-next-line no-new-func
    return new Function(...helperNames, `return ${source}`)(
      ...helperNames.map(name => (helpers as Record<string, unknown>)[name]),
    )
  }

  /* eslint-disable no-control-regex, regexp/control-character-escape -- the escaped form is what is under test */
  const cases: Array<[RegExp, string[]]> = [
    [
      /a\\b/,
      ['a\\b'],
    ],
    [
      /a\\/,
      ['a\\'],
    ],
    [
      /a\x5C/,
      ['a\\'],
    ],
    [
      /a\u005C/,
      ['a\\'],
    ],
    [
      /a\x0A/,
      ['a\n'],
    ],
    [
      /a\x0D/,
      ['a\r'],
    ],
    [
      /a\u2028/,
      ['a\u2028'],
    ],
    [
      /a\u2029/,
      ['a\u2029'],
    ],
    [
      /x|a\x5C/,
      ['x', 'a\\'],
    ],
    [
      /it's/,
      ['it\'s'],
    ],
  ]
  /* eslint-enable no-control-regex, regexp/control-character-escape */

  const nonMatchingInputs = ['', 'a', 'b', 'ab']

  it.each(cases)('%s evaluates to an equivalent regexp', (regex, inputs) => {
    const result = evaluate(_convert(regex))
    for (const input of inputs) {
      expect(regex.test(input)).toBe(true)
      expect(result.test(input)).toBe(true)
    }
    for (const input of nonMatchingInputs) {
      expect(result.test(input)).toBe(regex.test(input))
    }
  })

  it('escapes lone surrogates', () => {
    expect(_convert(/\uD800/)).toBe(String.raw`createRegExp('\ud800')`)
    expect(_convert(/\uDFFF/)).toBe(String.raw`createRegExp('\udfff')`)
  })

  it('leaves surrogate pairs intact', () => {
    expect(_convert(/\u{1F600}/u)).toBe(`createRegExp('😀', [unicode])`)
  })

  /* eslint-disable regexp/no-dupe-characters-character-class, regexp/no-escape-backspace, regexp/no-obscure-range -- the escaped form is what is under test */
  it.each<[RegExp, string]>([
    [/(a)\1/, '(a)(?:\\1)'],
    [/(a)(b)\2\1/, '(a)(b)(?:\\2)(?:\\1)'],
    [/(a)\1\x30/, '(a)(?:\\1)0'],
    [
      unmatchable('\\1(a)'),
      '(?:\\1)(a)',
    ],
    [/(?<name>a)\1/, '(?<name>a)(?:\\1)'],
    [/[\b]/, '[\b]'],
    [/[\f]/, '[\f]'],
    [/[\v]/, '[\v]'],
    [/[\cA]/, '[\x01]'],
    [/[\t-z]/, '[\t-z]'],
    [/[a\t-z]/, '[a\t-z]'],
    [/[^\t-z]/, '[^\t-z]'],
    [
      unmatchable('a^'),
      'a^',
    ],
    [
      unmatchable('$a'),
      '$a',
    ],
    [/(?=a)b/, '(?=a)b'],
    [/(?!a)b/, '(?!a)b'],
    [/a(?<=b)/, 'a(?<=b)'],
    [/a(?<!b)/, 'a(?<!b)'],
    [/\f/, '\f'],
    [/\v/, '\v'],
    [/\cZ/, '\x1A'],
  ])('%s rebuilds the pattern it came from', (regex, source) => {
    expect(evaluate(_convert(regex)).source).toBe(source)
  })
  /* eslint-enable regexp/no-dupe-characters-character-class, regexp/no-escape-backspace, regexp/no-obscure-range */

  it('keeps a digit after a numbered reference out of it', () => {
    for (const regex of [/(a)\1\x30/, /(a)\1\x30/u]) {
      const result = evaluate(_convert(regex))
      expect(result.test('aa0')).toBe(true)
      expect(result.test('aa')).toBe(false)
    }
  })

  it('keeps a numbered backreference pointing at its group', () => {
    const result = evaluate(_convert(/(a|b)\1/))
    expect(result.test('aa')).toBe(true)
    expect(result.test('ab')).toBe(false)
  })
})
