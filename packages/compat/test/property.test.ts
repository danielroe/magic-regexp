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

function astralClassIds(parsed: ParsedRegExp): number[] {
  const ids: number[] = []
  for (const [id, node] of parsed.nodes.entries()) {
    if (node.type !== 'CharacterClass' && node.type !== 'ExpressionCharacterClass')
      continue
    for (const candidate of parsed.nodes) {
      const astral = candidate.type === 'Character'
        ? candidate.value > 0xFFFF
        : candidate.type === 'CharacterClassRange' && candidate.max.value > 0xFFFF
      if (!astral)
        continue
      let enclosing: AST.Node | null = candidate.parent
      while (enclosing && enclosing !== node) enclosing = enclosing.parent
      if (enclosing === node) {
        ids.push(id)
        break
      }
    }
  }
  return ids
}

function endAnchorIds(parsed: ParsedRegExp): number[] {
  return parsed.pattern.alternatives.flatMap((alternative) => {
    const last = alternative.elements.at(-1)
    return last?.type === 'Assertion' && last.kind === 'end'
      ? [
          parsed.ids.get(last)!,
        ]
      : []
  })
}

function isAstrallyAnchored(parsed: ParsedRegExp, bugIds: number[]): boolean {
  const anchors = endAnchorIds(parsed)
  const classes = astralClassIds(parsed)
  return bugIds.every(id => anchors.includes(id) || classes.includes(id))
    && bugIds.some(id => anchors.includes(id))
    && bugIds.some(id => classes.includes(id))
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
      case 'end-anchored-astral-class':
        expect(isAstrallyAnchored(parsed, bug.nodes)).toBe(true)
        break
      case 'lazy-quantifier-before-assertion': {
        const quantifiers = bug.nodes.filter(id => parsed.nodes[id]!.type === 'Quantifier')
        expect(quantifiers.length).toBeGreaterThan(0)
        for (const id of quantifiers) {
          const quantifier = parsed.nodes[id]!
          expect(quantifier.type === 'Quantifier' && !quantifier.greedy && quantifier.max === Infinity).toBe(true)
          if (quantifier.type !== 'Quantifier')
            break
          const { elements } = quantifier.parent
          const assertion = elements.slice(elements.indexOf(quantifier) + 1).find(element => element.type === 'Assertion')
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
