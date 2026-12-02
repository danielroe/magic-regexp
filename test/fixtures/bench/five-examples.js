/* eslint-disable no-console */
import { anyOf, createRegExp, digit, exactly, letter, maybe, oneOrMore } from 'magic-regexp'

export const date = createRegExp(
  exactly(
    digit.times(4).groupedAs('year'),
    '-',
    anyOf(exactly('0').and(digit), '10', '11', '12').groupedAs('month'),
    '-',
    anyOf(
      exactly('0').and(digit),
      exactly('1').and(digit),
      exactly('2').and(digit),
      '30',
      '31',
    ).groupedAs('day'),
  ),
)

export const email = createRegExp(
  oneOrMore(anyOf(letter, digit, '-', '.', '_', '+')).groupedAs('localPart'),
  '@',
  oneOrMore(anyOf(letter, digit, '-', '.')).groupedAs('domain'),
  '.',
  oneOrMore(letter).groupedAs('tld'),
)

export const semver = createRegExp(
  oneOrMore(digit).groupedAs('major'),
  '.',
  oneOrMore(digit).groupedAs('minor'),
  '.',
  oneOrMore(digit).groupedAs('patch'),
  maybe('-'),
  maybe(oneOrMore(anyOf(digit, letter, '-', '.')).groupedAs('prerelease')),
  maybe('+'),
  maybe(oneOrMore(anyOf(digit, letter, '-', '.')).groupedAs('build')),
)

export const time = createRegExp(
  exactly(
    anyOf(exactly('0').and(digit), exactly('1').and(anyOf('0', '1', '2'))).groupedAs('hour'),
    ':',
    anyOf(
      exactly('0').and(digit),
      exactly('1').and(digit),
      exactly('2').and(digit),
      exactly('3').and(digit),
      exactly('4').and(digit),
      exactly('5').and(digit),
    ).groupedAs('minute'),
    ' ',
    anyOf(exactly('AM'), exactly('PM')).groupedAs('dayPart'),
  ),
)

export const url = createRegExp(
  exactly(letter)
    .and(oneOrMore(anyOf(letter, digit, '+', '-', '.')))
    .groupedAs('schema')
    .and('://')
    .and(
      maybe(
        oneOrMore(anyOf(letter, digit, '-', '.', '_', '~', '!', '$', '&', '"', '*', '+', ',', ';', '=', ':', '%')),
        '@',
      ).and(oneOrMore(anyOf(letter, digit, '-', '.')), maybe(':', oneOrMore(digit))),
    )
    .groupedAs('authority')
    .and(
      maybe(
        oneOrMore(anyOf(letter, digit, '-', '.', '_', '~', '!', '$', '&', '\'', '(', ')', '*', '+', ',', ';', '=', ':', '@', '%', '/')),
      ).groupedAs('path'),
      maybe('?', oneOrMore(anyOf(letter, digit, '-', '_', '=', '&', '%')).groupedAs('query')),
      maybe('#', oneOrMore(anyOf(letter, digit, '-', '_')).groupedAs('fragment')),
    ),
)

console.log(date.exec('2020-01-01'))
console.log(email.exec('foo@bar.com'))
console.log(semver.exec('1.0.0-beta.1'))
console.log(time.exec('12:00 AM'))
console.log(url.exec('https://www.example.com/path/to/resource?query=string#fragment'))
