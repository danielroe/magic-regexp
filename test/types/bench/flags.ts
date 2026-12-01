import { caseInsensitive, createRegExp, digit, dotAll, global, multiline, oneOrMore, sticky, unicode, withIndices } from 'magic-regexp'

const id = oneOrMore(digit).groupedAs('id')

export const none = createRegExp(id)
export const one = createRegExp(id, [global])
export const two = createRegExp(id, [global, multiline])
export const three = createRegExp(id, [global, multiline, caseInsensitive])
export const all = createRegExp(id, [
  withIndices,
  global,
  caseInsensitive,
  multiline,
  dotAll,
  unicode,
  sticky,
])
export const literals = createRegExp(id, ['g', 'i', 'm', 's'])
export const set = createRegExp(id, new Set([global, multiline, caseInsensitive] as const))
export const largeSet = createRegExp(id, new Set([
  withIndices,
  global,
  caseInsensitive,
  multiline,
  dotAll,
  unicode,
  sticky,
] as const))

declare const input: string

export const single = input.match(none)?.groups.id
export const sticked = input.match(createRegExp(id, [sticky]))?.groups.id
export const everyMatch = input.match(three)
export const ids = [
  ...input.matchAll(all),
].map(match => match.groups.id)
export const setIds = [
  ...input.matchAll(largeSet),
].map(match => match.groups.id)
