import { anyOf, createRegExp, digit, exactly } from 'magic-regexp'

const hour = anyOf(exactly('0').and(digit), exactly('1').and(anyOf('0', '1', '2'))).groupedAs(
  'hour',
)

const minute = anyOf(
  exactly('0').and(digit),
  exactly('1').and(digit),
  exactly('2').and(digit),
  exactly('3').and(digit),
  exactly('4').and(digit),
  exactly('5').and(digit),
).groupedAs('minute')

const dayPart = anyOf(exactly('AM'), exactly('PM')).groupedAs('dayPart')

export const time = createRegExp(exactly(hour, ':', minute, ' ', dayPart))

declare const input: string

export const match = input.match(time)
export const hours = match?.groups.hour
export const minutes = match?.groups.minute
export const isAfternoon = match?.groups.dayPart === 'PM'
export const exec = time.exec(input)?.groups?.hour
