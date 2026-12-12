import type { CandidateKind } from './candidates'
import type { Growth, RedosCause } from './types'

export interface ReasonInput {
  /** The part of the source responsible, without backticks. */
  trigger: string
  /** The part of the source the pump character came from, without backticks. */
  pump: string
  /** The literal that follows the responsible part, if there is one. */
  follow: string | null
  kind: CandidateKind
  cause: RedosCause
  growth: Growth
}

function ordinal(degree: number): string {
  if (degree === 2)
    return 'square'
  if (degree === 3)
    return 'cube'
  return `${degree}th power`
}

function doubling(degree: number): string {
  if (degree === 2)
    return 'four'
  if (degree === 3)
    return 'eight'
  return String(2 ** degree)
}

function perDoubling(growth: Growth): string {
  return growth.growth === 'exponential'
    ? 'roughly doubles the work with each extra character'
    : `takes about ${doubling(growth.degree)} times as long each time it doubles`
}

function runOf(input: ReasonInput): string {
  if (input.follow)
    return `a run of \`${input.pump}\` with no \`${input.follow}\` after it`
  return `a run of \`${input.pump}\` with nothing the rest of the pattern accepts after it`
}

/**
 * One sentence that names the responsible part of the pattern and what a run of the pump costs.
 * A part that holds a backtick cannot be quoted, so the sentence then names no part of the source.
 */
export function buildReason(input: ReasonInput): string {
  const quotable = ![input.trigger, input.pump, input.follow].some(part => part?.includes('`'))
  const trigger = quotable
    ? `\`${input.trigger}\``
    : 'This part of the pattern'
  const run = quotable
    ? runOf(input)
    : 'a run of the characters it repeats with nothing the rest of the pattern accepts after it'

  if (input.kind === 'retries') {
    return input.cause === 'retries'
      ? `${trigger} is tried again from every later position, so ${run} ${perDoubling(input.growth)}.`
      : `${trigger} is tried again from every later position, and one attempt at ${run} already grows faster than the run, so the whole call ${perDoubling(input.growth)}.`
  }

  let why: string
  switch (input.kind) {
    case 'nested':
      why = `${trigger} repeats a repeat`
      break
    case 'alternation':
      why = `${trigger} repeats a group whose branches can match the same text`
      break
    default:
      why = `${trigger} lets two repeats share the same characters`
  }

  const rate = input.growth.growth === 'exponential'
    ? `roughly doubles the work with each extra character`
    : `grows with the ${ordinal(input.growth.degree)} of its length`
  return `${why}, so the work for ${run} ${rate}.`
}
