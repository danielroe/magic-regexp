/**
 * A word or phrase in a step's text that stands for one part of the pattern, so a reader can
 * link that word back to the source.
 */
export interface StepReference {
  /** Id of the node the words stand for. */
  node: number
  /** Offset of the node's first character in the pattern source. */
  start: number
  /** Offset just past the node's last character. */
  end: number
  /** The words themselves. */
  text: string
}

/** A run of a step's text: plain words, or a {@link StepReference} to the pattern. */
export type StepText = string | StepReference

/**
 * One item of an {@link Explanation}.
 *
 * A step for a run of adjacent literal characters carries the id of its first character and a
 * range that spans the whole run.
 */
export interface Step {
  /** Id of the node the step describes. */
  node: number
  /** Offset of the step's first character in the pattern source. */
  start: number
  /** Offset just past the step's last character. */
  end: number
  /** The step's words, in reading order. */
  text: StepText[]
  /** Sub-steps for the group, choice or repetition the step names. */
  children: Step[]
}

/** A pattern read as plain English. */
export interface Explanation {
  /** The steps a reader follows from top to bottom. */
  steps: Step[]
  /** One line naming the flags the pattern carries, or `null` when it has none. */
  flags: string | null
}
