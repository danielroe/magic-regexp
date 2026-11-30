import { anyOf, createRegExp, digit, exactly, letter, maybe, oneOrMore, whitespace } from 'magic-regexp'

export const words = anyOf(
  'word0',
  'word1',
  'word2',
  'word3',
  'word4',
  'word5',
  'word6',
  'word7',
  'word8',
  'word9',
  'word10',
  'word11',
  'word12',
  'word13',
  'word14',
  'word15',
  'word16',
  'word17',
  'word18',
  'word19',
)

export const inputs = anyOf(
  digit,
  letter,
  exactly('k2').and(digit),
  oneOrMore(whitespace),
  maybe('z'),
  digit,
  letter,
  exactly('k7').and(digit),
  oneOrMore(whitespace),
  maybe('z'),
  digit,
  letter,
  exactly('k12').and(digit),
  oneOrMore(whitespace),
  maybe('z'),
  digit,
  letter,
  exactly('k17').and(digit),
  oneOrMore(whitespace),
  maybe('z'),
)

export const regExp = createRegExp(words.groupedAs('word'), ' ', inputs.groupedAs('rest'))

declare const input: string

export const match = input.match(regExp)
export const word = match?.groups.word
export const rest = match?.groups.rest
