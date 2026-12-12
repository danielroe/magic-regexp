import type { AST } from '@eslint-community/regexpp'
import type { CoverageReport, ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Choice } from './plan'

import { createCoverage } from '@magic-regexp/engine'

/**
 * The indices of `texts` to offer, in the order to show them: each one that reaches the most coverage slots still unreached,
 * then the rest in their original order.
 */
export function select(program: Program, texts: readonly string[], limit: number, budget: number): number[] {
  const coverage = createCoverage(program)
  const reached: string[][] = []
  let before: number[] = []
  for (const text of texts) {
    coverage.exec(text, { maxSteps: budget })
    const slots = flatten(coverage.report())
    reached.push(slots.filter((slot, index) => slot.hits > (before[index] ?? 0)).map(slot => slot.key))
    before = slots.map(slot => slot.hits)
  }

  const picked: number[] = []
  const covered = new Set<string>()
  while (picked.length < limit) {
    let best = -1
    let gain = 0
    for (const [index, keys] of reached.entries()) {
      if (picked.includes(index))
        continue
      const fresh = keys.filter(key => !covered.has(key)).length
      if (fresh > gain) {
        gain = fresh
        best = index
      }
    }
    if (best === -1)
      break
    picked.push(best)
    for (const key of reached[best]!)
      covered.add(key)
  }

  for (let index = 0; index < texts.length && picked.length < limit; index++) {
    if (!picked.includes(index))
      picked.push(index)
  }
  return picked
}

function flatten(report: CoverageReport): { key: string, hits: number }[] {
  const slots: { key: string, hits: number }[] = []
  for (const unit of report.units) {
    for (const slot of unit.slots)
      slots.push({ key: `${unit.kind}:${unit.node}:${slot.kind}:${slot.start}`, hits: slot.hits })
  }
  return slots
}

/**
 * Node id of the alternative a choice names, as it takes the node ids of `parsed`. The node of an alternative choice is
 * always an alternation, and its value always names one of the alternatives.
 */
export function alternativeNode(parsed: ParsedRegExp, choice: Choice): number {
  const { alternatives } = parsed.nodes[choice.node] as { alternatives: AST.Alternative[] }
  return parsed.ids.get(alternatives[choice.value]!)!
}

/**
 * The choices the successful path of `text` holds: an alternative the match did not take, or a count it did not repeat,
 * is dropped, so that a reason names what happened rather than what the plan asked for.
 */
export function confirm(parsed: ParsedRegExp, program: Program, text: string, choices: readonly Choice[], budget: number): Choice[] {
  if (choices.length === 0)
    return []
  const coverage = createCoverage(program)
  coverage.exec(text, { maxSteps: budget })
  const alternatives = new Set<number>()
  const ranges = new Map<number, [number, number][]>()
  for (const unit of coverage.report().units) {
    for (const slot of unit.slots) {
      if (slot.hits === 0)
        continue
      if (unit.kind === 'alternation') {
        alternatives.add(slot.node)
      }
      else if (unit.kind === 'quantifier' && slot.range) {
        ranges.set(unit.node, [
          ...(ranges.get(unit.node) ?? []),
          slot.range,
        ])
      }
    }
  }
  return choices.filter((choice) => {
    if (choice.kind === 'alternative')
      return alternatives.has(alternativeNode(parsed, choice))
    return (ranges.get(choice.node) ?? []).some(([min, max]) => choice.value >= min && choice.value <= max)
  })
}
