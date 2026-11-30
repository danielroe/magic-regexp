import { anyOf, createRegExp, digit, letter, maybe, oneOrMore } from 'magic-regexp'

const major = oneOrMore(digit).groupedAs('major')
const minor = oneOrMore(digit).groupedAs('minor')
const patch = oneOrMore(digit).groupedAs('patch')

const nonDigit = anyOf(letter, '-', '.')

const prerelease = oneOrMore(anyOf(digit, nonDigit)).groupedAs('prerelease')
const build = oneOrMore(anyOf(digit, nonDigit)).groupedAs('build')

export const semver = createRegExp(
  major,
  '.',
  minor,
  '.',
  patch,
  maybe('-'),
  maybe(prerelease),
  maybe('+'),
  maybe(build),
)

declare const input: string

export const match = input.match(semver)
export const version = match && [match.groups.major, match.groups.minor, match.groups.patch]
export const prereleaseTag = match?.groups.prerelease
export const buildTag = match?.groups.build
export const exec = semver.exec(input)?.groups?.major
export const bumped = input.replace(semver, (_, major, minor) => `${major}.${minor}.0`)
