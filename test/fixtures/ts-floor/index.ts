import { anyOf, caseInsensitive, char, createRegExp, digit, exactly, global, maybe, oneOrMore, wordChar } from 'magic-regexp'

const ID = createRegExp(exactly('id-'), oneOrMore(digit))

const SEMVER = createRegExp(
  oneOrMore(digit).groupedAs('major'),
  '.',
  oneOrMore(digit).groupedAs('minor'),
  maybe('.', oneOrMore(char).groupedAs('patch')),
  [caseInsensitive],
)

const BOOLEAN = createRegExp(anyOf('true', 'false').notBefore(wordChar), [global])

const isId: boolean = ID.test('id-42')
const matched = '1.2.3'.match(SEMVER)
const major: string | undefined = matched?.groups?.major
// @ts-expect-error `SEMVER` only captures `major`, `minor` and `patch`
const otherGroup = matched?.groups?.other
const replaced: string = 'yes'.replace(BOOLEAN, 'true')
const all: (string | undefined)[] = Array.from('true false'.matchAll(BOOLEAN), match => match[0])

export { all, BOOLEAN, ID, isId, major, matched, otherGroup, replaced, SEMVER }
