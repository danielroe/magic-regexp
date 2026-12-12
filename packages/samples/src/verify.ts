import type { ParsedRegExp, Program } from '@magic-regexp/engine'

import { EventKind, exec, FAIL_OPTIONAL } from '@magic-regexp/engine'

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
 * rather than waited for. `edited` is the text the call removed at `at`: a failure of a node in `exercised` that stood for
 * it is preferred over any other, then a failure of a node in `exercised`, since the rest had failed before the text was
 * edited too. A failure that only ends an optional iteration is no failure at all, so only a named character can come from
 * one.
 */
export function verify(program: Program, text: string, budget: number, at = 0, exercised?: ReadonlySet<number>, edited = ''): Verdict {
  let named = 0
  let namedGap = Infinity
  let broke = 0
  let closest = Infinity
  let nearest = 0
  let fallback = Infinity
  const result = exec(program, text, {
    maxSteps: budget,
    sink: (_index, kind, node, pos, aux) => {
      if (kind !== EventKind.fail)
        return
      const gap = Math.abs(pos - at)
      const onPath = exercised === undefined || exercised.has(node)
      if (gap < namedGap && onPath && character(program.parsed, node) === edited) {
        namedGap = gap
        named = node
      }
      if ((aux & FAIL_OPTIONAL) !== 0)
        return
      if (gap < fallback) {
        fallback = gap
        nearest = node
      }
      if (!onPath)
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
    broke: named !== 0
      ? named
      : broke !== 0
        ? broke
        : nearest,
  }
}

/** The text a node stands for when it is a single character, or `undefined` for any other node. */
function character(parsed: ParsedRegExp, node: number): string | undefined {
  const ast = parsed.nodes[node]
  return ast?.type === 'Character'
    ? String.fromCodePoint(ast.value)
    : undefined
}
