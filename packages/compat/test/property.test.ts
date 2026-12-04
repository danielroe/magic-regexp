import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { CompatReport } from '../src'

import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { parse } from '@magic-regexp/engine'
import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { compat } from '../src'

const numRuns = Number(process.env.TOOLING_FUZZ_RUNS) || 300

function canMatchAstral(node: AST.Node): boolean {
  switch (node.type) {
    case 'Character':
      return node.value > 0xFFFF
    case 'CharacterClassRange':
      return node.max.value > 0xFFFF
    case 'CharacterSet':
      return node.kind === 'any' || node.kind === 'property' || node.negate
    case 'CharacterClass':
      return node.negate && node.elements.length > 0
    case 'ExpressionCharacterClass':
      return node.negate
    default:
      return false
  }
}

function astralClassIds(parsed: ParsedRegExp): number[] {
  const ids = new Set<number>()
  for (const node of parsed.nodes) {
    if (!canMatchAstral(node))
      continue
    for (let parent: AST.Node | null = node; parent; parent = parent.parent) {
      if (parent.type === 'CharacterClass' || parent.type === 'ExpressionCharacterClass')
        ids.add(parsed.ids.get(parent)!)
    }
  }
  return [
    ...ids,
  ]
}

function endAnchorIds(parsed: ParsedRegExp): number[] {
  const ids: number[] = []
  const collect = (node: AST.Node | undefined): void => {
    if (!node)
      return
    if (node.type === 'Assertion') {
      if (node.kind === 'end')
        ids.push(parsed.ids.get(node)!)
      return
    }
    if (node.type !== 'Group' && node.type !== 'CapturingGroup')
      return
    for (const alternative of node.alternatives) collect(alternative.elements.at(-1))
  }
  for (const alternative of parsed.pattern.alternatives) collect(alternative.elements.at(-1))
  return ids
}

function topLevelAlternative(node: AST.Node): AST.Node {
  let alternative = node
  while (alternative.parent!.type !== 'Pattern')
    alternative = alternative.parent!
  return alternative
}

function checkReport(parsed: ParsedRegExp, report: CompatReport): void {
  expect(compat(parsed)).toEqual(report)
  expect(compat(parse(parsed.source, parsed.flags.raw))).toEqual(report)

  expect(report.features).toHaveLength(parsed.features.size)
  expect(new Set(report.features.map(entry => entry.feature))).toEqual(new Set(parsed.features))

  for (const entry of report.features) {
    for (const id of entry.nodes) {
      expect(parsed.ids.get(parsed.nodes[id]!)).toBe(id)
    }
    expect(entry.nodes.length > 0).toBe(!entry.feature.startsWith('flag-'))
    expect([...entry.nodes].sort((a, b) => a - b)).toEqual(entry.nodes)
  }

  for (const unsupported of report.unsupported) {
    const entry = report.features.find(entry => entry.feature === unsupported.feature)!
    const { reason, ...rest } = unsupported
    expect(rest).toEqual(entry)
    expect(reason.endsWith('.')).toBe(true)
  }

  expect(compat(parsed, {
    target: { es: 'ES2025' },
  }).unsupported).toEqual([])
  expect(compat(parsed, {
    target: { browsers: {} },
  }).unsupported).toEqual([])

  const widely = compat(parsed, {
    target: { baseline: 'widely' },
  }).unsupported
  const newly = compat(parsed, {
    target: { baseline: 'newly' },
  }).unsupported
  expect(newly.map(entry => entry.feature).length).toBeLessThanOrEqual(widely.length)
  expect(newly.every(entry => widely.some(wide => wide.feature === entry.feature))).toBe(true)

  const safari15 = compat(parsed, {
    target: {
      browsers: { safari: '15' },
    },
  }).unsupported
  const safari18 = compat(parsed, {
    target: {
      browsers: { safari: '18' },
    },
  }).unsupported
  expect(safari18.every(entry => safari15.some(old => old.feature === entry.feature))).toBe(true)

  for (const bug of report.engineBugs) {
    expect(bug.nodes.length).toBeGreaterThan(0)
    switch (bug.id) {
      case 'modifier-flag-leak':
        expect(bug.nodes.every((id) => {
          const node = parsed.nodes[id]!
          return node.type === 'Group' && Boolean(node.modifiers)
        })).toBe(true)
        break
      case 'unicode-search-in-surrogate-pair':
        expect(parsed.flags.unicode || parsed.flags.unicodeSets).toBe(true)
        expect(bug.nodes.every((id) => {
          const node = parsed.nodes[id]!
          return node.type === 'Assertion' && node.kind === 'word' && node.negate
        })).toBe(true)
        break
      case 'end-anchored-astral-class': {
        const anchors = endAnchorIds(parsed)
        const classes = astralClassIds(parsed)
        expect(anchors.length).toBeGreaterThan(0)
        expect(classes.length).toBeGreaterThan(0)
        const ids = new Set(anchors.concat(classes))
        expect(bug.nodes).toEqual([...ids].sort((a, b) => a - b))
        break
      }
      case 'lazy-quantifier-before-assertion': {
        const quantifiers = bug.nodes.filter(id => parsed.nodes[id]!.type === 'Quantifier')
        expect(quantifiers.length).toBeGreaterThan(0)
        for (const id of quantifiers) {
          const quantifier = parsed.nodes[id]!
          expect(quantifier.type === 'Quantifier' && !quantifier.greedy && quantifier.max === Infinity).toBe(true)
          if (quantifier.type !== 'Quantifier')
            break
          const assertion = parsed.nodes.filter(node => node.type === 'Assertion').find(node =>
            topLevelAlternative(node) === topLevelAlternative(quantifier) && node.start >= quantifier.end)
          expect(assertion).toBeDefined()
          expect(bug.nodes).toContain(parsed.ids.get(assertion!)!)
        }
        for (const id of bug.nodes.filter(id => parsed.nodes[id]!.type !== 'Quantifier'))
          expect(parsed.nodes[id]!.type).toBe('Assertion')
        break
      }
    }
  }
}

describe('random patterns', () => {
  it('never throws and holds every invariant', () => {
    const started = performance.now()
    fc.assert(fc.property(regexpArbitrary(), ({ source, flags }) => {
      checkReport(parse(source, flags), compat(parse(source, flags)))
    }), { numRuns, timeout: 10_000 + numRuns * 2 })
    const elapsed = Math.round(performance.now() - started)
    expect(elapsed / numRuns).toBeLessThan(5)
  })

  it('reports a parsed pattern in under a millisecond on average', () => {
    const patterns = fc.sample(regexpArbitrary(), { numRuns: 500, seed: 20_261_201 })
    const parsed = patterns.map(({ source, flags }) => parse(source, flags))
    const started = performance.now()
    for (const pattern of parsed) compat(pattern)
    expect((performance.now() - started) / parsed.length).toBeLessThan(1)
  })
})
