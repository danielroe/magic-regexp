import { createRegExp, digit, exactly, maybe, oneOrMore } from 'magic-regexp'

export const chained = exactly('ab').groupedAs('seed').optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2).optionally().times(2).times.any().times.between(1, 3).times.atLeast(2)

export const wrapped = oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(oneOrMore(maybe(digit.groupedAs('digit')))))))))))))))))))))))))))))))))))))))))

export const regExp = createRegExp(chained, '|', wrapped)

declare const input: string

export const match = input.match(regExp)
export const seed = match?.groups.seed
export const found = match?.groups.digit
