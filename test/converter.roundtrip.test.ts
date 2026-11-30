import type { AST } from '@eslint-community/regexpp'
import type { RegexpPattern } from '@magic-regexp/regexp-arbitrary'

import { visitRegExpAST } from '@eslint-community/regexpp'
import { parsePattern, regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { CONSTRUCT_EXAMPLES, UNSUPPORTED_CONSTRUCTS } from './fixtures/converter-unsupported'
import { checkRoundTrip, snapshot } from './utils/roundtrip'

const RUNS = Number(process.env.FC_RUNS) || 1000

/**
 * The three converter bugs that are neither fixed nor on the unsupported list. Each is pinned by a
 * test below, so fixing one makes its pin fail and points back here to delete both.
 */
function knownBug({ source, flags }: RegexpPattern): 'class-escape' | 'grouped-quantifier' | 'lone-word-boundary' | undefined {
  let classEscape = false
  let groupedQuantifier = false
  let loneWordBoundary = false
  let classes = 0

  visitRegExpAST(parsePattern(source, flags), {
    onCharacterClassEnter() {
      classes += 1
    },
    onCharacterClassLeave() {
      classes -= 1
    },
    onExpressionCharacterClassEnter() {
      classes += 1
    },
    onExpressionCharacterClassLeave() {
      classes -= 1
    },
    onCharacterEnter(node) {
      if (flags.includes('v') && classes > 0 && (node.value === 0x5B || node.value === 0x2F))
        classEscape = true
    },
    onCapturingGroupEnter(node) {
      if (node.name !== null || node.alternatives.length !== 1)
        return

      const alternative = soleAlternative(node)
      const [element] = alternative.elements
      if (alternative.elements.length === 1 && element.type === 'Quantifier')
        groupedQuantifier = true
    },
    onQuantifierEnter(node) {
      const { element } = node
      if (element.type !== 'Group' || element.modifiers !== null || element.alternatives.length !== 1)
        return

      const elements = element.alternatives[0].elements
      if (elements.length > 1 && isLoneWordBoundary(elements))
        loneWordBoundary = true
    },
  })

  if (classEscape)
    return 'class-escape'
  if (groupedQuantifier)
    return 'grouped-quantifier'
  if (loneWordBoundary)
    return 'lone-word-boundary'
  return undefined
}

/** Follows single-element groups down, which the converter drops before building anything. */
function soleAlternative(group: AST.CapturingGroup): AST.Alternative {
  let alternative = group.alternatives[0]

  for (;;) {
    if (alternative.elements.length !== 1)
      return alternative

    const [element] = alternative.elements
    if (element.type !== 'Group' || element.modifiers !== null || element.alternatives.length !== 1)
      return alternative

    alternative = element.alternatives[0]
  }
}

/**
 * Whether the elements serialise to nothing but a word boundary. The converter joins such a
 * sequence into one `exactly(...)`, which it then reads as an atom, so a quantifier lands on the
 * `\b` itself.
 */
function isLoneWordBoundary(elements: AST.Element[]): boolean {
  let boundaries = 0

  for (const element of elements) {
    if (element.type === 'Assertion') {
      if (element.kind !== 'word')
        return false
      boundaries += 1
      continue
    }

    if (element.type === 'Group' && element.modifiers === null && element.alternatives.length === 1) {
      const inner = element.alternatives[0].elements
      if (inner.length === 0)
        continue
      if (inner.length === 1 && isLoneWordBoundary(inner)) {
        boundaries += 1
        continue
      }
    }

    return false
  }

  return boundaries === 1
}

describe('converter round trip', () => {
  it('reports a listed unsupported construct or rebuilds an equivalent pattern', () => {
    // `safe` keeps every repetition bounded, and both sides are compared on inputs of at most 64
    // characters, so no single comparison can run long.
    const arbitrary = regexpArbitrary({ depth: 3, safe: true })

    fc.assert(fc.property(arbitrary, (pattern) => {
      if (knownBug(pattern) !== undefined)
        return

      const label = `/${pattern.source}/${pattern.flags}`
      const outcome = checkRoundTrip(pattern.source, pattern.flags)

      if (outcome.kind === 'unsupported') {
        expect(UNSUPPORTED_CONSTRUCTS as readonly string[], `${label} reports ${outcome.construct}`).toContain(outcome.construct)
        return
      }

      expect(outcome, label).toEqual({ kind: 'equivalent' })
    }), { numRuns: RUNS })
  })

  it('does not yet escape a bracket or a slash inside a v-mode character class', () => {
    expect(checkRoundTrip('[\\[]', 'v')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('charIn(\'[\')'),
    })
    expect(checkRoundTrip('[\\/]', 'v')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('charIn(\'/\')'),
    })
  })

  it('does not yet capture a quantified group as a whole', () => {
    expect(checkRoundTrip('((?:ab)+)')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('oneOrMore(exactly(\'ab\')).grouped()'),
    })
    expect(checkRoundTrip('((?:$){0})')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('at.lineEnd().times(0).grouped()'),
    })
    expect(checkRoundTrip('(?<g>a)(\\k<g>?)')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('referenceTo(\'g\')).grouped()'),
    })
  })

  it('does not yet wrap a quantified word boundary', () => {
    expect(checkRoundTrip('(?:(?:)\\b){0}')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('exactly(exactly(\'\'), wordBoundary).times(0)'),
    })
    expect(checkRoundTrip('(?:(?:)\\B){0}')).toMatchObject({
      kind: 'mismatch',
      message: expect.stringContaining('exactly(exactly(\'\'), not.wordBoundary).times(0)'),
    })
  })

  it('skips every pinned counterexample', () => {
    for (const [source, flags] of [
      ['[\\[]', 'v'],
      ['[\\/]', 'v'],
      ['((?:ab)+)', ''],
      ['((?:$){0})', ''],
      ['(?<g>a)(\\k<g>?)', ''],
      ['(?:(?:)\\b){0}', ''],
      ['(?:(?:)\\B){0}', ''],
    ])
      expect(knownBug({ source, flags }), `/${source}/${flags}`).toBeDefined()
  })
})

describe('round trip check', () => {
  it('accepts patterns the converter supports', () => {
    for (const [source, flags] of [
      ['a+', ''],
      ['[a-z]+', 'i'],
      ['(?<x>a)(b)\\k<x>', ''],
      ['a(?=b)c', 'd'],
      ['(a|b){2}', 'g'],
    ])
      expect(checkRoundTrip(source, flags), `/${source}/${flags}`).toEqual({ kind: 'equivalent' })
  })

  it('compares captures and match indices, not just whether the pattern matches', () => {
    expect(snapshot(/(?:a)/, 'a')).not.toBe(snapshot(/(a)/, 'a'))
    expect(snapshot(/a/, 'a')).not.toBe(snapshot(/a/d, 'a'))
  })
})

describe('unsupported constructs', () => {
  it('are listed once each', () => {
    expect(new Set(UNSUPPORTED_CONSTRUCTS).size).toBe(UNSUPPORTED_CONSTRUCTS.length)
  })

  it('are all named by an example', () => {
    expect(Object.keys(CONSTRUCT_EXAMPLES).sort()).toEqual([...UNSUPPORTED_CONSTRUCTS].sort())
  })

  for (const construct of UNSUPPORTED_CONSTRUCTS) {
    it(`still reports ${construct}`, () => {
      const example = CONSTRUCT_EXAMPLES[construct]
      expect(checkRoundTrip(example.source, example.flags)).toEqual({ kind: 'unsupported', construct })
    })
  }
})
