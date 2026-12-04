import { charIn, createRegExp, digit, maybe, oneOrMore, wordChar } from 'magic-regexp'

export const semver = createRegExp(
  oneOrMore(digit).groupedAs('major'),
  '.',
  oneOrMore(digit).groupedAs('minor'),
  '.',
  oneOrMore(digit).groupedAs('patch'),
  maybe('-', oneOrMore(charIn(wordChar, '.-')).groupedAs('prerelease')),
)
