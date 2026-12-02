import type { Program } from '@magic-regexp/engine'

import { compile, parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { samples } from '../src'
import { alternativeHits, check } from './support'

const EXAMPLES: [name: string, source: string][] = [
  ['date', '(?<year>\\d{4})-(?<month>0\\d|10|11|12)-(?<day>0\\d|1\\d|2\\d|30|31)'],
  ['email', '(?<localPart>(?:[a-zA-Z]|\\d|-|\\.|_|\\+)+)@(?<domain>(?:[a-zA-Z]|\\d|-|\\.)+)\\.(?<tld>[a-zA-Z]+)'],
  ['semver', '(?<major>\\d+)\\.(?<minor>\\d+)\\.(?<patch>\\d+)-?(?<prerelease>(?:\\d|(?:[a-zA-Z]|-|\\.))+)?\\+?(?<build>(?:\\d|(?:[a-zA-Z]|-|\\.))+)'],
  ['time', '(?<hour>0\\d|1(?:0|1|2)):(?<minute>0\\d|1\\d|2\\d|3\\d|4\\d|5\\d) (?<dayPart>AM|PM)'],
  ['url', '(?<schema>[a-zA-Z](?:[a-zA-Z]|\\d|\\+|-|\\.)+):\\/\\/(?<authority>(?:(?<userinfo>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|"|\\*|\\+|,|;|=|:|%)+)@)?(?<host>(?:[a-zA-Z]|\\d|-|\\.)+)(?::(?<port>\\d+))?)(?<path>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|\'|\\(|\\)|\\*|\\+|,|;|=|:|@|%|\\/)+)?(?:\\?(?<query>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|\'|\\(|\\)|\\*|\\+|,|;|=|:|@|%|\\/|\\?)+))?(?:#(?<fragment>(?:[a-zA-Z]|\\d|-|\\.|_|~|!|\\$|&|\'|\\(|\\)|\\*|\\+|,|;|=|:|@|%|\\/|\\?)+))?'],
]

function programOf(source: string): Program {
  return compile(parse(source))
}

describe('the patterns in examples/', () => {
  for (const [name, source] of EXAMPLES) {
    it(`${name} gets matches and near misses`, { timeout: 30_000 }, () => {
      const result = check(source)
      expect(result.matches.length, name).toBeGreaterThan(0)
      expect(result.nearMisses.length, name).toBeGreaterThan(0)
    })
  }

  it('the date matches reach every alternative of the month and the day group', { timeout: 30_000 }, () => {
    const source = EXAMPLES[0]![1]
    const parsed = parse(source)
    const texts = samples(parsed).matches.map(match => match.text)
    const months = alternativeHits(parsed, programOf(source), 'month', texts)
    const days = alternativeHits(parsed, programOf(source), 'day', texts)
    expect(months.length).toBe(4)
    expect(days.length).toBe(5)
    expect(months.filter(([, hits]) => hits > 0).length).toBe(4)
    expect(days.filter(([, hits]) => hits > 0).length).toBe(5)
  })

  it('the date matches are the strings it says they are', { timeout: 30_000 }, () => {
    expect(samples(parse(EXAMPLES[0]![1])).matches.map(match => match.text)).toEqual([
      '5270-03-05',
      '2342-10-17',
      '3523-11-24',
      '6512-12-30',
      '2303-01-31',
      '2417-01-06',
    ])
  })

  it('the semver matches are the strings it says they are', { timeout: 30_000 }, () => {
    expect(samples(parse(EXAMPLES[2]![1])).matches.map(match => match.text)).toEqual([
      '5234.2735.3246--6z1+-2A0',
      '5.2.7-0+3',
      '20.24.27-0c+0c',
      '74.4.1-6+6',
      '1025.4.5-4+5',
      '7.02.3-7+5',
    ])
  })
})
