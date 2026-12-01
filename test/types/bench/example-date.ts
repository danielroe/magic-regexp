import { anyOf, createRegExp, digit, exactly } from 'magic-regexp'

const year = digit.times(4).groupedAs('year')
const month = anyOf(exactly('0').and(digit), '10', '11', '12').groupedAs('month')
const day = anyOf(
  exactly('0').and(digit),
  exactly('1').and(digit),
  exactly('2').and(digit),
  '30',
  '31',
).groupedAs('day')

export const date = createRegExp(exactly(year, '-', month, '-', day))

declare const input: string

export const match = input.match(date)
export const parts = match && [match.groups.year, match.groups.month, match.groups.day]
export const first = match?.[1]
export const exec = date.exec(input)?.groups?.year
export const reordered = input.replace(date, (_, y, m, d) => `${d}/${m}/${y}`)
