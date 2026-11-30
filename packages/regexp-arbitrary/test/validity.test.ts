import type { Mode } from '../src/grammar'
import type { RegexpArbitraryOptions } from '../src/options'

import { RegExpParser } from '@eslint-community/regexpp'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { featuresOf } from '../src/features'
import { createGrammar, resolveSlots } from '../src/grammar'
import { regexpArbitrary } from '../src/index'
import { resolveOptions } from '../src/options'

const MODES: [Mode, string][] = [
  ['none', ''],
  ['u', 'u'],
  ['v', 'v'],
]
const parser = new RegExpParser({ ecmaVersion: 2025 })
const strictParser = new RegExpParser({ ecmaVersion: 2025, strict: true })
const RUNS = Number(process.env.FC_RUNS) || 2000
// Seeded so a failure reproduces; `FC_RUNS` scales the number of runs.
fc.configureGlobal({ seed: 0x1D17 })

function accepted(source: string, flags: string): boolean {
  try {
    void new RegExp(source, flags)
    parser.parsePattern(source, 0, source.length, {
      unicode: flags.includes('u'),
      unicodeSets: flags.includes('v'),
    })
    return true
  }
  catch {
    return false
  }
}

/** Samples the grammar directly, so a source that the arbitrary would filter out still shows up. */
function rawSources(options: RegexpArbitraryOptions = {}): { source: string, flags: string }[] {
  const resolved = resolveOptions(options)
  return MODES.flatMap(([mode, flags]) =>
    fc.sample(createGrammar(mode, resolved).map(resolveSlots), { numRuns: 400, seed: 7 })
      .map(source => ({ source, flags })))
}

describe('generated sources', () => {
  it('parse for the engine and for regexpp', () => {
    for (const { source, flags } of rawSources())
      expect(accepted(source, flags), `/${source}/${flags}`).toBe(true)
  })

  it('parse in strict mode when annexB is off', () => {
    for (const { source, flags } of rawSources({ annexB: false })) {
      expect(accepted(source, flags), `/${source}/${flags}`).toBe(true)
      expect(() => strictParser.parsePattern(source, 0, source.length, {
        unicode: flags.includes('u'),
        unicodeSets: flags.includes('v'),
      }), `/${source}/${flags}`).not.toThrow()
    }
  })
})

describe('regexpArbitrary', () => {
  it('generates patterns the engine and regexpp both accept', () => {
    fc.assert(fc.property(regexpArbitrary(), (pattern) => {
      expect(accepted(pattern.source, pattern.flags), `/${pattern.source}/${pattern.flags}`).toBe(true)
    }), { numRuns: RUNS })
  })

  it('never pairs the u and v flags', () => {
    fc.assert(fc.property(regexpArbitrary(), (pattern) => {
      expect(pattern.flags).not.toMatch(/u[\s\S]*v|v[\s\S]*u/)
    }), { numRuns: RUNS })
  })

  it('draws flags from the allowed set only', () => {
    fc.assert(fc.property(regexpArbitrary({ flags: 'gims' }), (pattern) => {
      expect(pattern.flags).toMatch(/^[gims]*$/)
    }), { numRuns: RUNS })
  })

  it('keeps every source within maxLength', () => {
    fc.assert(fc.property(regexpArbitrary({ maxLength: 12 }), (pattern) => {
      expect(pattern.source.length).toBeLessThanOrEqual(12)
    }), { numRuns: RUNS })
  })

  it('is reproducible from a seed', () => {
    const first = fc.sample(regexpArbitrary({ depth: 2 }), { numRuns: 50, seed: 11 })
    const second = fc.sample(regexpArbitrary({ depth: 2 }), { numRuns: 50, seed: 11 })
    expect(second).toEqual(first)
  })

  it('reports the features a source holds', () => {
    const features = featuresOf('(?<a>x)(?!y)[a-z]+\\1', 'i')
    expect([...features].sort()).toEqual([
      'backreference',
      'class',
      'flag-i',
      'literal',
      'lookahead',
      'named-capture',
      'quantifier',
    ])
  })
})
