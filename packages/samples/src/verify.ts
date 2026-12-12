import type { Program } from '@magic-regexp/engine'

import { EventKind, exec } from '@magic-regexp/engine'

export interface Verdict {
  /** Whether the pattern matched somewhere in the text. */
  matched: boolean
  /** Whether the call ran out of steps, which says nothing either way. */
  aborted: boolean
  /** Node id of the failure nearest offset `at`, or `0` when the call failed nowhere. */
  broke: number
}

/**
 * Runs one `RegExp.prototype.test` shaped call under a step budget, so that a pattern that backtracks too far is reported
 * rather than waited for. A failure of a node in `exercised` is preferred over one of a node outside it, since the latter
 * had failed before the text was edited too.
 */
export function verify(program: Program, text: string, budget: number, at = 0, exercised?: ReadonlySet<number>): Verdict {
  let broke = 0
  let closest = Infinity
  let nearest = 0
  let fallback = Infinity
  const result = exec(program, text, {
    maxSteps: budget,
    sink: (_index, kind, node, pos) => {
      if (kind !== EventKind.fail)
        return
      const gap = Math.abs(pos - at)
      if (gap < fallback) {
        fallback = gap
        nearest = node
      }
      if (exercised !== undefined && !exercised.has(node))
        return
      if (gap < closest) {
        closest = gap
        broke = node
      }
    },
  })
  return {
    matched: result.status === 'match',
    aborted: result.status === 'aborted',
    broke: broke === 0
      ? nearest
      : broke,
  }
}
