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
  oneOrMore(digit).groupedAs('g21'),
  oneOrMore(letter).groupedAs('g22'),
  anyOf('a', 'b', 'c').groupedAs('g23'),
  exactly('x').and(digit).groupedAs('g24'),
  maybe('y').groupedAs('g25'),
  oneOrMore(digit).groupedAs('g26'),
  oneOrMore(letter).groupedAs('g27'),
  anyOf('a', 'b', 'c').groupedAs('g28'),
  exactly('x').and(digit).groupedAs('g29'),
  maybe('y').groupedAs('g30'),
  oneOrMore(digit).groupedAs('g31'),
  oneOrMore(letter).groupedAs('g32'),
  anyOf('a', 'b', 'c').groupedAs('g33'),
  exactly('x').and(digit).groupedAs('g34'),
  maybe('y').groupedAs('g35'),
  oneOrMore(digit).groupedAs('g36'),
  oneOrMore(letter).groupedAs('g37'),
  anyOf('a', 'b', 'c').groupedAs('g38'),
  exactly('x').and(digit).groupedAs('g39'),
  maybe('y').groupedAs('g40'),
)

declare const input: string

export const match = input.match(regExp)
export const first = match?.groups.g1
export const middle = match?.groups.g20
export const last = match?.groups.g40
export const indexed = match?.[40]
export const replaced = input.replace(regExp, (...args) => args[1])
