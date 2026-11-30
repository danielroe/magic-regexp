import { anyOf, createRegExp, digit, exactly, letter, maybe, oneOrMore, whitespace } from 'magic-regexp'

export const words = anyOf(
  'word0',
  'word1',
  'word2',
  'word3',
  'word4',
)

export const inputs = anyOf(
  digit,
  letter,
  exactly('k2').and(digit),
  oneOrMore(whitespace),
  maybe('z'),
)

export const regExp = createRegExp(words.groupedAs('word'), ' ', inputs.groupedAs('rest'))

declare const input: string

export const match = input.match(regExp)
export const word = match?.groups.word
export const rest = match?.groups.rest
