import type { CoverageReport, Program } from '@magic-regexp/engine'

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
