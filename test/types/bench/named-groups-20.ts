import { anyOf, createRegExp, digit, exactly, letter, maybe, oneOrMore } from 'magic-regexp'

export const regExp = createRegExp(
  oneOrMore(digit).groupedAs('g1'),
  oneOrMore(letter).groupedAs('g2'),
  anyOf('a', 'b', 'c').groupedAs('g3'),
  exactly('x').and(digit).groupedAs('g4'),
  maybe('y').groupedAs('g5'),
  oneOrMore(digit).groupedAs('g6'),
  oneOrMore(letter).groupedAs('g7'),
  anyOf('a', 'b', 'c').groupedAs('g8'),
  exactly('x').and(digit).groupedAs('g9'),
  maybe('y').groupedAs('g10'),
  oneOrMore(digit).groupedAs('g11'),
  oneOrMore(letter).groupedAs('g12'),
  anyOf('a', 'b', 'c').groupedAs('g13'),
  exactly('x').and(digit).groupedAs('g14'),
  maybe('y').groupedAs('g15'),
  oneOrMore(digit).groupedAs('g16'),
  oneOrMore(letter).groupedAs('g17'),
  anyOf('a', 'b', 'c').groupedAs('g18'),
  exactly('x').and(digit).groupedAs('g19'),
  maybe('y').groupedAs('g20'),
)

declare const input: string

export const match = input.match(regExp)
export const first = match?.groups.g1
export const middle = match?.groups.g10
export const last = match?.groups.g20
export const indexed = match?.[20]
export const replaced = input.replace(regExp, (...args) => args[1])
