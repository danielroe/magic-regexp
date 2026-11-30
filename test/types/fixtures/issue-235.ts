import { expectTypeOf } from 'expect-type'
import { anyOf, caseInsensitive, char, createRegExp, digit, exactly, global, letter, maybe, oneOrMore, tab } from 'magic-regexp'

declare const input: string

const literals = createRegExp(
  anyOf('A', 'B', 'C')
    .groupedAs('opponent')
    .and(' ')
    .and(anyOf('X', 'Y', 'Z').groupedAs('self')),
)
expectTypeOf(input.match(literals)!.groups.opponent).toEqualTypeOf<'A' | 'B' | 'C'>()
expectTypeOf(input.match(literals)!.groups.self).toEqualTypeOf<'X' | 'Y' | 'Z'>()
expectTypeOf(literals.exec(input)!.groups.opponent).toEqualTypeOf<'A' | 'B' | 'C'>()

const single = createRegExp(exactly('foo').groupedAs('literal'), exactly('a', 'b').and('c').groupedAs('joined'))
expectTypeOf(input.match(single)!.groups).toEqualTypeOf<{ literal: 'foo', joined: 'abc' }>()

const templates = createRegExp(
  exactly('v', oneOrMore(digit)).groupedAs('prefix'),
  exactly(oneOrMore(digit), 'px').groupedAs('suffix'),
  exactly('#', oneOrMore(letter), '!').groupedAs('middle'),
)
expectTypeOf(input.match(templates)!.groups).toEqualTypeOf<{
  prefix: `v${string}`
  suffix: string
  middle: `#${string}`
}>()

const mixed = createRegExp(anyOf(exactly('0').and(digit), '10', '11', '12').groupedAs('month'))
expectTypeOf(input.match(mixed)!.groups.month).toEqualTypeOf<`0${string}` | '10' | '11' | '12'>()

const unionThenLiteral = createRegExp(anyOf('http', 'https').and('://').groupedAs('scheme'))
expectTypeOf(input.match(unionThenLiteral)!.groups.scheme).toEqualTypeOf<`http${string}` | `https${string}`>()

const literalThenUnion = createRegExp(exactly('v').and(anyOf('1', '2')).groupedAs('version'))
expectTypeOf(input.match(literalThenUnion)!.groups.version).toEqualTypeOf<'v1' | 'v2'>()

const twoUnions = createRegExp(anyOf('a', 'b').and(anyOf('1', '2')).groupedAs('pair'))
expectTypeOf(input.match(twoUnions)!.groups.pair).toEqualTypeOf<`a${string}` | `b${string}`>()

const nestedUnion = createRegExp(anyOf(anyOf('a', 'b'), 'c', exactly('d')).groupedAs('letter'))
expectTypeOf(input.match(nestedUnion)!.groups.letter).toEqualTypeOf<'a' | 'b' | 'c' | 'd'>()

const or = createRegExp(exactly('yes').or('no', 'maybe').groupedAs('answer'))
expectTypeOf(input.match(or)!.groups.answer).toEqualTypeOf<'yes' | 'no' | 'maybe'>()

const widened = createRegExp(
  anyOf('a', digit).groupedAs('withPreset'),
  oneOrMore('ab').groupedAs('repeated'),
  maybe('ab').groupedAs('optional'),
  exactly('ab').times(2).groupedAs('twice'),
  char.groupedAs('any'),
)
expectTypeOf(input.match(widened)!.groups).toEqualTypeOf<{
  withPreset: string
  repeated: string
  optional: string
  twice: string
  any: string
}>()

const presets = createRegExp(tab.groupedAs('tab'), exactly('a', tab, 'b').groupedAs('tabbed'))
expectTypeOf(input.match(presets)!.groups).toEqualTypeOf<{ tab: '\t', tabbed: 'a\tb' }>()

const anonymous = createRegExp(anyOf('a', 'b').grouped(), exactly('c').grouped())
const anonymousMatch = input.match(anonymous)!
expectTypeOf(anonymousMatch[1]).toEqualTypeOf<'a' | 'b'>()
expectTypeOf(anonymousMatch[2]).toEqualTypeOf<'c'>()
expectTypeOf(anonymousMatch.groups).toEqualTypeOf<undefined>()

const ignoringCase = createRegExp(anyOf('a', 'b').groupedAs('letter'), maybe(exactly('c').groupedAs('optional')), [caseInsensitive])
expectTypeOf(input.match(ignoringCase)!.groups).toEqualTypeOf<{ letter: string, optional: string | undefined }>()

const everyMatch = createRegExp(anyOf('a', 'b').groupedAs('letter'), [global])
for (const match of input.matchAll(everyMatch))
  expectTypeOf(match.groups).toEqualTypeOf<{ letter: 'a' | 'b' }>()

declare const dynamic: string
const dynamicText = createRegExp(exactly(dynamic).groupedAs('dynamic'), exactly('a', dynamic, 'b').groupedAs('around'))
expectTypeOf(input.match(dynamicText)!.groups).toEqualTypeOf<{ dynamic: string, around: `a${string}` }>()
