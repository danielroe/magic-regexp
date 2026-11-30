import type { Feature } from '../../src'

import fc from 'fast-check'
import { parse } from '../../src'

export interface PatternCase {
  source: string
  flags: string
}

/** Atoms per feature, separated by spaces. */
const atoms: Partial<Record<Feature, string>> = {
  'literal': String.raw`a a a a b b b c ab aa - \n \x41`,
  'dot': '.',
  'class-escape': String.raw`\d \w \s \D \W \S`,
  'class': String.raw`[ab] [^a] [a-c] [^b-c\n] [] [^] [-a] [\b]`,
  'anchor': '^ $',
  'word-boundary': String.raw`\b \B`,
  'backreference': String.raw`\1 \2`,
  'named-backreference': String.raw`\k<n1> \k<n2>`,
}

/** Group syntax per feature, separated by spaces. `_` stands for the body and `#` for a digit that keeps names apart. */
const wrappers: Partial<Record<Feature, string>> = {
  'group': '(?:_)',
  'capture': '(_)',
  'named-capture': '(?<n#>_)',
  'lookahead': '(?=_) (?!_)',
  'lookbehind': '(?<=_) (?<!_)',
}

const quantifiers = '* + ? {2} {1,} {0,2} {2,3}'.split(' ')
const flagFeatures = [
  'flag-d',
  'flag-g',
  'flag-m',
  'flag-s',
  'flag-y',
] as const

/** Features `patternArbitrary` can produce. */
export const generatable: ReadonlySet<Feature> = new Set<Feature>([
  ...Object.keys(atoms) as Feature[],
  ...Object.keys(wrappers) as Feature[],
  ...flagFeatures,
  'alternation',
  'quantifier',
  'lazy',
  'duplicate-named-capture',
])

function enabledSyntax(table: Partial<Record<Feature, string>>, enabled: ReadonlySet<Feature>): string[] {
  return Object.entries(table).flatMap(([feature, syntax]) => enabled.has(feature as Feature)
    ? syntax.split(' ')
    : [])
}

/**
 * Random patterns built from the syntax of `enabled`, valid or not. Small on purpose: three or four levels deep over the alphabet of
 * `inputArbitrary`, so that matches are common and neither engine runs for long.
 */
export function candidateArbitrary(enabled: ReadonlySet<Feature>): fc.Arbitrary<PatternCase> {
  const groups = enabledSyntax(wrappers, enabled)
  const suffixes = enabled.has('quantifier')
    ? [...quantifiers]
    : []
  if (suffixes.length && enabled.has('lazy'))
    suffixes.push(...quantifiers.map(quantifier => `${quantifier}?`))
  const flags = flagFeatures.filter(feature => enabled.has(feature)).map(feature => feature.slice(-1))

  const { body } = fc.letrec<{ body: string, term: string }>((tie) => {
    const terms = [
      fc.constantFrom(...enabledSyntax(atoms, enabled)),
    ]
    if (groups.length) {
      const group = fc.tuple(fc.constantFrom(...groups), tie('body'), fc.constantFrom('1', '2'))
      terms.push(group.map(([wrapper, inner, name]) => wrapper.replace('#', name).replace('_', () => inner)))
    }
    if (suffixes.length)
      terms.push(fc.tuple(tie('term'), fc.constantFrom(...suffixes)).map(([term, suffix]) => `${term}${suffix}`))

    const sequence = fc.array(tie('term'), { minLength: 1, maxLength: 4 }).map(parts => parts.join(''))
    const bodies = [
      { weight: 8, arbitrary: sequence },
      {
        weight: 1,
        arbitrary: fc.constant(''),
      },
    ]
    if (enabled.has('alternation')) {
      const alternation = fc.array(tie('body'), { minLength: 2, maxLength: 3 }).map(parts => parts.join('|'))
      bodies.push({ weight: 3, arbitrary: alternation })
    }

    return {
      term: fc.oneof({ maxDepth: 3, depthSize: 'small' }, ...terms),
      body: fc.oneof({ maxDepth: 3, depthSize: 'small' }, ...bodies),
    }
  })

  return fc.record({
    source: body,
    flags: fc.subarray(flags).map(chosen => chosen.join('')),
  })
}

/** Random valid patterns that use nothing outside `enabled`. */
export function patternArbitrary(enabled: ReadonlySet<Feature>): fc.Arbitrary<PatternCase> {
  return candidateArbitrary(enabled).filter(({ source, flags }) => {
    try {
      return [
        ...parse(source, flags).features,
      ].every(feature => enabled.has(feature))
    }
    catch {
      return false
    }
  })
}

/** Short strings over the characters used in the generated patterns. */
export function inputArbitrary(): fc.Arbitrary<string> {
  return fc.string({
    unit: fc.constantFrom(...'aaabbcA1_- \n'),
    maxLength: 10,
  })
}
