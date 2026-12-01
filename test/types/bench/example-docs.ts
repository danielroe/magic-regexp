import { anyOf, char, charIn, createRegExp, digit, exactly, global, maybe, multiline, oneOrMore, whitespace, wordBoundary, wordChar } from 'magic-regexp'

export const lookbehind = createRegExp(exactly('foo/test.js').after('bar/'))

export const flagged = createRegExp('foo', maybe('bar').groupedAs('g1'), 'baz', [global, multiline])

export const semver = createRegExp(
  oneOrMore(digit).groupedAs('major'),
  '.',
  oneOrMore(digit).groupedAs('minor'),
  maybe('.', oneOrMore(char).groupedAs('patch')),
)

export const tenet = createRegExp(
  wordChar
    .groupedAs('firstChar')
    .and(wordChar.groupedAs('secondChar'))
    .and(oneOrMore(char))
    .and
    .referenceTo('secondChar')
    .and
    .referenceTo('firstChar'),
)

const separator = charIn('-_:.').or(whitespace)

export const boundary = createRegExp(
  oneOrMore(wordChar).groupedAs('word').after(anyOf(exactly('').at.lineStart(), separator)).before(anyOf(exactly('').at.lineEnd(), separator)),
  [global],
)

export const assignment = createRegExp(
  wordBoundary,
  anyOf('const', 'let', 'var').groupedAs('keyword'),
  oneOrMore(whitespace),
  oneOrMore(wordChar).groupedAs('name').notBefore(oneOrMore(whitespace), 'of'),
)

declare const input: string

export const version = input.match(semver)
export const patch = version?.groups.patch
export const isTenet = tenet.test(input)
export const words = [
  ...input.matchAll(boundary),
].map(match => match.groups.word)
export const declaration = input.match(assignment)
export const keyword = declaration?.groups.keyword
export const renamed = input.replace(assignment, (_, keyword, name) => `${keyword} _${name}`)
export const everyFlagged = input.match(flagged)
