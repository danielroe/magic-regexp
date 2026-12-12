/** Inputs a caller can tune. */
export interface RedosOptions {
  /** Events one probe may emit before the interpreter stops it. Defaults to `200000`. */
  maxSteps?: number
  /** Longest attack string a report carries, in UTF-16 code units. Defaults to `64`. */
  maxLength?: number
}

/** How the cost of a pattern grows with the length of an attack string. */
export type RedosGrowth = 'exponential' | 'polynomial'

/**
 * What makes the cost of a whole `test` call grow faster than the input.
 *
 * `'backtracking'` when one match attempt already costs more than linear time, `'retries'` when each attempt is linear and
 * only the search from every later start position is not.
 */
export type RedosCause = 'backtracking' | 'retries'

/** The growth a probe confirmed, with a degree for polynomial growth. */
export type Growth
  = | { growth: 'exponential' }
    | { growth: 'polynomial', degree: number }

/** A short attack string, with the steps the interpreter took at each input offset. */
export interface RedosShortProbe {
  text: string
  steps: number
  /** `stepsByPosition[p]` counts the events emitted at input offset `p`. The counts add up to `steps`. */
  stepsByPosition: Uint32Array
}

/** A longer attack string, run under the step budget. */
export interface RedosLongProbe {
  text: string
  steps: number
  /** The interpreter stopped the run at the step budget instead of finishing it. */
  aborted: boolean
}

export type RedosUnsafe = {
  unsafe: true
  /** One plain-English sentence that quotes the part of the pattern responsible. */
  reason: string
  /** Node id of the quantifier (or alternation) responsible, as an index into `ParsedRegExp.nodes`. */
  node: number
  cause: RedosCause
  short: RedosShortProbe
  long: RedosLongProbe
} & Growth

export interface RedosSafe {
  unsafe: false
}

export type RedosReport = RedosUnsafe | RedosSafe
