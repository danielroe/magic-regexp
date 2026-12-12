import type { Program } from '@magic-regexp/engine'
import type { Growth } from './types'

import { EventKind, exec, stepsByPosition, trace } from '@magic-regexp/engine'

/** What one probe cost. */
export interface Measurement {
  /** Events emitted. */
  steps: number
  /** The step budget ran out first. */
  aborted: boolean
}

function terminal(kind: number): boolean {
  return kind === EventKind.reject
    || kind === EventKind.accept
    || kind === EventKind.end
    || kind === EventKind.abort
}

/** Events the first match attempt of `RegExp.prototype.test` takes, before the search moves to the next start. */
export function attemptSteps(program: Program, input: string, maxSteps: number): Measurement {
  let steps = 0
  let finished = false
  let aborted = false
  exec(program, input, {
    maxSteps,
    sink(index, kind) {
      if (finished)
        return
      steps = index + 1
      if (terminal(kind)) {
        finished = true
        aborted = kind === EventKind.abort
      }
    },
  })
  return { steps, aborted }
}

/** Events a whole `RegExp.prototype.test` call takes, over every start position. */
export function searchSteps(program: Program, input: string, maxSteps: number): Measurement {
  const result = exec(program, input, { maxSteps })
  return { steps: result.steps, aborted: result.status === 'aborted' }
}

/** Events a whole `RegExp.prototype.test` call takes, with the count per input offset. */
export function positionSteps(program: Program, input: string, maxSteps: number): { steps: number, stepsByPosition: Uint32Array } {
  const recorded = trace(program, input, { maxSteps, maxEvents: maxSteps + 2 })
  return {
    steps: recorded.steps,
    stepsByPosition: stepsByPosition(recorded),
  }
}

const SLOWEST = 8
const PROBE_REPEATS = [2, 4, 8, 16, 32]

function slope(before: number, after: number): number {
  return Math.log2(Math.max(after, 1) / Math.max(before, 1))
}

/**
 * How the cost of the attack string grows with the pump count, from step counts at doubling pump counts.
 *
 * A doubling costs four times as much in a quadratic pattern and eight in a cubic one, so a ratio that itself grows with the
 * pump count is exponential. The probe that runs out of budget only bounds its own ratio from below, which still says whether
 * the growth is speeding up. The cost of the attack without any pump is taken off every count first, so a fixed overhead does
 * not bend the ratios.
 */
export function classifyGrowth(measure: (repeats: number) => Measurement, maxSteps: number): Growth | null {
  const baseline = measure(0)
  if (baseline.aborted)
    return null
  const steps: number[] = []
  let aborted = false
  for (const repeats of PROBE_REPEATS) {
    const measurement = measure(repeats)
    if (measurement.aborted) {
      aborted = true
      break
    }
    steps.push(measurement.steps - baseline.steps)
  }

  if (steps.length < 2)
    return null
  const counted = steps.slice(-3)
  const slopes: number[] = []
  for (let index = 1; index < counted.length; index++)
    slopes.push(slope(counted[index - 1]!, counted[index]!))
  if (aborted) {
    const bound = slope(counted[counted.length - 1]!, maxSteps + 1 - baseline.steps)
    if (slopes.length === 1 || bound > slopes[slopes.length - 1]!)
      slopes.push(bound)
  }

  const last = slopes[slopes.length - 1]!
  const previous = slopes[slopes.length - 2]!
  if (last - previous >= 0.9)
    return { growth: 'exponential' }
  return last >= 1.4
    ? {
        growth: 'polynomial',
        degree: degreeOf(last),
      }
    : null
}

function degreeOf(slopeValue: number): number {
  return Math.min(SLOWEST, Math.max(2, Math.round(slopeValue)))
}
