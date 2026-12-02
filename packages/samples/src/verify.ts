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
 * rather than waited for.
 */
export function verify(program: Program, text: string, budget: number, at = 0): Verdict {
  let broke = 0
  let closest = Infinity
  const result = exec(program, text, {
    maxSteps: budget,
    sink: (_index, kind, node, pos) => {
      if (kind !== EventKind.fail)
        return
      const gap = Math.abs(pos - at)
      if (gap < closest) {
        closest = gap
        broke = node
      }
    },
  })
  return {
    matched: result.status === 'match',
    aborted: result.status === 'aborted',
    broke,
  }
}
