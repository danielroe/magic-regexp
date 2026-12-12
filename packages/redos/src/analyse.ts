import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Attack } from './attack'
import type { Candidate } from './candidates'
import type { FactsApi } from './facts'
import type { Growth, RedosCause, RedosOptions, RedosReport, RedosUnsafe } from './types'

import { compile } from '@magic-regexp/engine'
import { attackSuffixes, attackText, MAX_PREFIX, prefixFor } from './attack'
import { findCandidates, findRetriesCandidates } from './candidates'
import { intersect, isEmpty, sampleChar } from './charset'
import { createFacts } from './facts'
import { attemptSteps, classifyGrowth, positionSteps, searchSteps } from './probe'
import { buildReason } from './reason'

const DEFAULT_MAX_STEPS = 200_000
const DEFAULT_MAX_LENGTH = 64
const SELECTION_REPEATS = 6
const SELECTION_MAX_STEPS = 4096
const SHORT_MAX_LENGTH = 16
const SHORT_MAX_REPEATS = 4
const LONG_MAX_REPEATS = 32
const MAX_CLASSIFICATIONS = 3
/** A long probe has to cost at least this much more than the short one, unless it was stopped by the budget. */
const LONG_RATIO = 10

interface Limits {
  maxSteps: number
  maxLength: number
}

interface Planned {
  attack: Attack
  /** Pump count of the short probe. */
  short: number
  /** Pump count of the long probe, always more than `short`. */
  long: number
}

function plan(attack: Attack, limits: Limits): Planned | null {
  const base = attack.prefix.length + attack.suffix.length
  const maxRepeats = Math.floor((limits.maxLength - base) / attack.pump.length)
  const short = Math.min(
    SHORT_MAX_REPEATS,
    maxRepeats - 1,
    Math.floor((SHORT_MAX_LENGTH - base) / attack.pump.length),
  )
  if (short < 1)
    return null
  return {
    attack,
    short,
    long: Math.min(maxRepeats, LONG_MAX_REPEATS),
  }
}

/**
 * Report whether a pattern can be made to backtrack super-linearly, with the attack strings that show it.
 *
 * A static scan proposes the places worth attacking; a report needs the interpreter's own step counts to confirm that the cost
 * of an attack string grows faster than its length. Growth is read from the whole `test` call, over every start position, and
 * `cause` says whether one attempt is already super-linear or only the search over start positions is.
 */
export function analyse(parsed: ParsedRegExp, options: RedosOptions = {}): RedosReport {
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS
  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH
  if (!Number.isInteger(maxSteps) || maxSteps < 1)
    throw new RangeError(`maxSteps must be a positive integer, got ${maxSteps}`)
  if (!Number.isInteger(maxLength) || maxLength < 1)
    throw new RangeError(`maxLength must be a positive integer, got ${maxLength}`)

  const facts = createFacts(parsed, Math.min(maxLength, MAX_PREFIX))
  const program = compile(parsed)
  const candidates = [
    ...findCandidates(parsed, facts),
    ...findRetriesCandidates(parsed, facts),
  ]
  for (const candidate of candidates) {
    const report = investigate(parsed, program, facts, candidate, { maxSteps, maxLength })
    if (report)
      return report
  }
  return { unsafe: false }
}

function followingLiteral(quantifier: AST.Quantifier, parsed: ParsedRegExp, facts: FactsApi): string | null {
  const elements: readonly AST.Node[] = quantifier.parent.elements
  let index = 0
  while (index < elements.length && elements[index] !== quantifier)
    index++
  const next = elements[index + 1]
  if (next?.type !== 'Character')
    return null
  return isEmpty(intersect(facts.consumed(quantifier.element), facts.consumed(next)))
    ? parsed.source.slice(next.start, next.end)
    : null
}

/** Attacks built for the candidate that fit the length budget, busiest first. */
function attackOptions(program: Program, facts: FactsApi, candidate: Candidate, limits: Limits): Planned[] {
  const pumps: { pump: string, node: AST.Node }[] = []
  for (const source of candidate.pumps) {
    const codePoint = sampleChar(source.set)
    if (codePoint !== null) {
      pumps.push({
        pump: String.fromCodePoint(codePoint),
        node: source.node,
      })
    }
  }
  const body = facts.shortest(candidate.quantifier.element, new Set())
  if (body?.length) {
    pumps.push({
      pump: String.fromCodePoint(...body),
      node: candidate.quantifier.element,
    })
  }

  const cap = Math.min(limits.maxSteps, SELECTION_MAX_STEPS)
  const seen = new Set<string>()
  const options: { planned: Planned, score: number }[] = []
  for (const { pump, node } of pumps) {
    if (seen.has(pump))
      continue
    seen.add(pump)
    const avoid = new Set([...pump].map(character => character.codePointAt(0)!))
    const prefix = prefixFor(candidate.quantifier, facts, avoid)
    if (prefix === null)
      continue
    for (const suffix of attackSuffixes) {
      const attack: Attack = { prefix, pump, pumpNode: node, suffix }
      const planned = plan(attack, limits)
      if (!planned)
        continue
      // A retries attack is only expensive over the whole search, so those suffixes are ranked by full-call steps.
      const run = candidate.kind === 'retries'
        ? searchSteps
        : attemptSteps
      const measurement = run(program, attackText(attack, SELECTION_REPEATS), cap)
      const score = measurement.aborted
        ? cap + 1
        : measurement.steps
      options.push({ planned, score })
    }
  }
  return options.sort((a, b) => b.score - a.score).map(option => option.planned)
}

/**
 * The growth of a whole `test` call from the growth of one attempt and of the search that repeats it.
 *
 * An attempt that already grows exponentially makes the call exponential, since the call is a sum of attempts; otherwise the
 * search is the sum the caller pays for, so the steeper degree wins.
 */
function mergeGrowth(attempt: Growth | null, search: Growth | null): Growth | null {
  if (attempt?.growth === 'exponential' || search?.growth === 'exponential')
    return { growth: 'exponential' }
  const degree = Math.max(degreeOf(attempt), degreeOf(search))
  if (!degree)
    return null
  return { growth: 'polynomial', degree }
}

function degreeOf(growth: Growth | null): number {
  if (growth?.growth === 'polynomial')
    return growth.degree
  return 0
}

function investigate(parsed: ParsedRegExp, program: Program, facts: FactsApi, candidate: Candidate, limits: Limits): RedosUnsafe | null {
  for (const planned of attackOptions(program, facts, candidate, limits).slice(0, MAX_CLASSIFICATIONS)) {
    const report = reportFor(parsed, program, facts, candidate, planned, limits)
    if (report)
      return report
  }
  return null
}

function reportFor(parsed: ParsedRegExp, program: Program, facts: FactsApi, candidate: Candidate, planned: Planned, limits: Limits): RedosUnsafe | null {
  const { attack, short: shortRepeats, long: longRepeats } = planned
  const shortSearch = searchSteps(program, attackText(attack, shortRepeats), limits.maxSteps)
  const long = searchSteps(program, attackText(attack, longRepeats), limits.maxSteps)
  if (!long.aborted && long.steps < shortSearch.steps * LONG_RATIO)
    return null

  const attempt = classifyGrowth(
    repeats => attemptSteps(program, attackText(attack, repeats), limits.maxSteps),
    limits.maxSteps,
  )
  const search = attempt?.growth === 'exponential'
    ? attempt
    : classifyGrowth(
        repeats => searchSteps(program, attackText(attack, repeats), limits.maxSteps),
        limits.maxSteps,
      )
  const classification = mergeGrowth(attempt, search)
  if (!classification || (candidate.kind !== 'retries' && !attempt))
    return null
  const cause: RedosCause = attempt
    ? 'backtracking'
    : 'retries'

  const short = positionSteps(program, attackText(attack, shortRepeats), limits.maxSteps)

  // In a sequence candidate the element after the first repeat is part of the run the pump feeds, not a terminator.
  const follow = candidate.kind === 'sequence'
    ? null
    : followingLiteral(candidate.quantifier, parsed, facts)
  const trigger = parsed.source.slice(candidate.from, candidate.to)
  const pump = parsed.source.slice(attack.pumpNode.start, attack.pumpNode.end)
  // The reason puts each part between backticks, and a part that carries one of its own cannot be quoted that way.
  if ([trigger, pump, follow].some(part => part?.includes('`')))
    return null
  return {
    unsafe: true,
    reason: buildReason({
      trigger,
      pump,
      follow,
      kind: candidate.kind,
      cause,
      growth: classification,
    }),
    node: parsed.ids.get(candidate.quantifier)!,
    cause,
    ...classification,
    short: {
      text: attackText(attack, shortRepeats),
      steps: short.steps,
      stepsByPosition: short.stepsByPosition,
    },
    long: {
      text: attackText(attack, longRepeats),
      steps: long.steps,
      aborted: long.aborted,
    },
  }
}
