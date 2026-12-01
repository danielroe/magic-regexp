import type { AST } from '@eslint-community/regexpp'
import type { Feature } from '../src/features'

import { RegExpParser, visitRegExpAST } from '@eslint-community/regexpp'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { alphabet } from '../src/alphabet'
import { FEATURES, featuresOf } from '../src/features'
import { regexpArbitrary } from '../src/index'

const RUNS = Number(process.env.FC_RUNS) || 400
// Seeded so a failure reproduces; `FC_RUNS` scales the number of runs.
fc.configureGlobal({ seed: 0x5EED })

const parser = new RegExpParser({ ecmaVersion: 2025 })
/** Rejects the syntax that only exists outside unicode mode, which is what `annexB` toggles. */
const strictParser = new RegExpParser({ ecmaVersion: 2025, strict: true })

function label(pattern: { source: string, flags: string }): string {
  return `/${pattern.source}/${pattern.flags}`
}

function walk(pattern: { source: string, flags: string }, visit: Parameters<typeof visitRegExpAST>[1]): void {
  visitRegExpAST(parser.parsePattern(pattern.source, 0, pattern.source.length, {
    unicode: pattern.flags.includes('u'),
    unicodeSets: pattern.flags.includes('v'),
  }), visit)
}

function strictAccepts(pattern: { source: string, flags: string }): boolean {
  try {
    strictParser.parsePattern(pattern.source, 0, pattern.source.length, {
      unicode: pattern.flags.includes('u'),
      unicodeSets: pattern.flags.includes('v'),
    })
    return true
  }
  catch {
    return false
  }
}

describe('coarse options', () => {
  it('unicodeSets: false leaves out everything only v mode has', () => {
    fc.assert(fc.property(regexpArbitrary({ unicodeSets: false }), (pattern) => {
      const found: string[] = []
      walk(pattern, {
        onExpressionCharacterClassEnter() { found.push('set operation') },
        onClassStringDisjunctionEnter() { found.push('string disjunction') },
        onCharacterSetEnter(node) {
          if (node.kind === 'property' && node.strings)
            found.push('property of strings')
        },
      })
      expect(pattern.flags, label(pattern)).not.toContain('v')
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('lookaround: false leaves out lookahead and lookbehind', () => {
    fc.assert(fc.property(regexpArbitrary({ lookaround: false }), (pattern) => {
      const found: string[] = []
      walk(pattern, {
        onAssertionEnter(node) {
          if (node.kind === 'lookahead' || node.kind === 'lookbehind')
            found.push(node.kind)
        },
      })
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('backreferences: false leaves out backreferences', () => {
    fc.assert(fc.property(regexpArbitrary({ backreferences: false }), (pattern) => {
      const found: string[] = []
      walk(pattern, {
        onBackreferenceEnter() { found.push('reference') },
      })
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('modifiers: false leaves out modifier groups', () => {
    fc.assert(fc.property(regexpArbitrary({ modifiers: false }), (pattern) => {
      const found: string[] = []
      walk(pattern, {
        onGroupEnter(node) {
          if (node.modifiers)
            found.push('modifiers')
        },
      })
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('properties: false leaves out property escapes', () => {
    fc.assert(fc.property(regexpArbitrary({ properties: false }), (pattern) => {
      const found: string[] = []
      walk(pattern, {
        onCharacterSetEnter(node) {
          if (node.kind === 'property')
            found.push(node.raw)
        },
      })
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('annexB: false leaves out the legacy syntax', () => {
    fc.assert(fc.property(regexpArbitrary({ annexB: false }), (pattern) => {
      expect(strictAccepts(pattern), label(pattern)).toBe(true)
    }), { numRuns: RUNS })
  })

  it('annexB: true emits the legacy syntax', () => {
    const patterns = fc.sample(regexpArbitrary({ flags: 'dgimsy', depth: 2 }), { numRuns: 200, seed: 3 })
    expect(patterns.filter(pattern => !strictAccepts(pattern)).length).toBeGreaterThan(0)
  })

  it('does not mistake a v-mode set subtraction for the legacy class form', () => {
    expect(strictAccepts({ source: '[^[\\n]&&[[^\\d--\\n]\\d]]|', flags: 'v' })).toBe(true)
    expect(strictAccepts({ source: '[\\d-x]', flags: '' })).toBe(false)
  })

  it('regularSubset: true leaves out what a diff tool cannot reason about', () => {
    fc.assert(fc.property(regexpArbitrary({ regularSubset: true }), (pattern) => {
      const found: string[] = []
      walk(pattern, {
        onAssertionEnter(node) {
          if (node.kind === 'lookahead' || node.kind === 'lookbehind')
            found.push(node.kind)
        },
        onBackreferenceEnter() { found.push('reference') },
      })
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('safe: true leaves out unbounded quantifiers', () => {
    fc.assert(fc.property(regexpArbitrary({ safe: true }), (pattern) => {
      const found: number[] = []
      walk(pattern, {
        onQuantifierEnter(node) {
          if (node.max === Infinity)
            found.push(node.min)
        },
      })
      expect(found, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  it('safe: true never repeats something that repeats', () => {
    fc.assert(fc.property(regexpArbitrary({ safe: true }), (pattern) => {
      let open = 0
      const nested: string[] = []
      walk(pattern, {
        onQuantifierEnter(node) {
          open += 1
          if (open > 1)
            nested.push(node.raw)
        },
        onQuantifierLeave() {
          open -= 1
        },
      })
      expect(nested, label(pattern)).toEqual([])
    }), { numRuns: RUNS })
  })

  for (const maxRepeat of [0, 1, 2]) {
    it(`maxRepeat: ${maxRepeat} bounds every repetition count`, () => {
      fc.assert(fc.property(regexpArbitrary({ maxRepeat }), (pattern) => {
        const found: number[] = []
        walk(pattern, {
          onQuantifierEnter(node) {
            const counts = node.raw.slice(node.element.end - node.start)
            if (Number.isFinite(node.max)) {
              if (node.max > maxRepeat)
                found.push(node.max)
            }
            else if (counts.startsWith('{') && node.min > maxRepeat) {
              found.push(node.min)
            }
          },
        })
        expect(found, label(pattern)).toEqual([])
      }), { numRuns: RUNS })
    })
  }

  for (const depth of [0, 1, 2]) {
    it(`depth: ${depth} nests no deeper than ${depth}`, () => {
      fc.assert(fc.property(regexpArbitrary({ depth }), (pattern) => {
        expect(nestingOf(pattern), label(pattern)).toBeLessThanOrEqual(depth)
      }), { numRuns: RUNS })
    })
  }
})

/** Deepest nesting of a group, character class or lookaround. */
function nestingOf(pattern: { source: string, flags: string }): number {
  let depth = 0
  let deepest = 0
  const enter = () => {
    depth += 1
    deepest = Math.max(deepest, depth)
  }
  const leave = () => {
    depth -= 1
  }

  walk(pattern, {
    onGroupEnter: enter,
    onGroupLeave: leave,
    onCapturingGroupEnter: enter,
    onCapturingGroupLeave: leave,
    onCharacterClassEnter: enter,
    onCharacterClassLeave: leave,
    onExpressionCharacterClassEnter: enter,
    onExpressionCharacterClassLeave: leave,
    onAssertionEnter(node: AST.Assertion) {
      if (node.kind === 'lookahead' || node.kind === 'lookbehind')
        enter()
    },
    onAssertionLeave(node: AST.Assertion) {
      if (node.kind === 'lookahead' || node.kind === 'lookbehind')
        leave()
    },
  })

  return deepest
}

const FLAGS = FEATURES.filter(feature => feature.startsWith('flag-'))
const SYNTAX = FEATURES.filter(feature => !feature.startsWith('flag-'))

/** Features a source needs before `feature` can show up in it at all. */
const PREREQUISITES: Partial<Record<Feature, Feature[]>> = {
  'lazy': ['quantifier'],
  'backreference': ['capture'],
  'named-backreference': ['named-capture'],
  'duplicate-named-capture': ['named-capture', 'alternation'],
  'class-nested': ['class'],
  'class-set-operation': ['class'],
  'class-string': ['class'],
}

describe('features', () => {
  for (const feature of SYNTAX) {
    it(`emits ${feature} and nothing beyond it and its prerequisites`, () => {
      const allowed = new Set<Feature>([
        'literal',
        ...FLAGS,
        ...(PREREQUISITES[feature] ?? []),
        feature,
      ])
      const patterns = fc.sample(regexpArbitrary({ features: allowed }), { numRuns: 400, seed: 5 })

      for (const pattern of patterns) {
        for (const found of featuresOf(pattern.source, pattern.flags))
          expect(allowed.has(found), `${label(pattern)} uses ${found}`).toBe(true)
      }

      expect(patterns.some(pattern => featuresOf(pattern.source, pattern.flags).has(feature)), `expected ${feature} to be generated`).toBe(true)
    })
  }

  it('only emits the flags it was given', () => {
    const allowed = new Set<Feature>(['literal', 'flag-g', 'flag-y'])

    fc.assert(fc.property(regexpArbitrary({ features: allowed }), (pattern) => {
      expect(pattern.flags, label(pattern)).toMatch(/^[gy]*$/)
    }), { numRuns: RUNS })
  })

  it('emits every feature in its default configuration', () => {
    const counts = new Map<string, number>()
    for (const pattern of fc.sample(regexpArbitrary(), { numRuns: 4000, seed: 1 })) {
      for (const feature of featuresOf(pattern.source, pattern.flags))
        counts.set(feature, (counts.get(feature) ?? 0) + 1)
    }

    for (const feature of FEATURES)
      expect(counts.get(feature) ?? 0, feature).toBeGreaterThan(0)
  })
})

describe('alphabet', () => {
  it('holds line terminators and a non-ASCII letter', () => {
    expect(alphabet()).toEqual(expect.arrayContaining(['\n', '\r', '\u2028', '\u2029', 'é']))
  })

  it('holds a surrogate pair and a lone surrogate in unicode mode', () => {
    expect(alphabet({ flags: 'gimsy' })).not.toContain('\u{1F600}')
    expect(alphabet({ flags: 'gimsy' })).not.toContain('\uD83D')
    expect(alphabet()).toEqual(expect.arrayContaining(['\u{1F600}', '\uD83D']))
  })

  it('holds the case folding exceptions in i mode', () => {
    expect(alphabet({ flags: 'g' })).not.toContain('\u017F')
    expect(alphabet({ flags: 'gi' })).toEqual(expect.arrayContaining([
      '\u017F',
      '\u212A',
      'ß',
      '\u1E9E',
      '\u0130',
      '\u0131',
    ]))
  })
})
