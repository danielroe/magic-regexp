import type { ParsedRegExp, Program } from '@magic-regexp/engine'
import type { Context } from './generate'
import type { Choice, Plan } from './plan'
import type { Rng } from './rng'
import type { Sample, Samples, SamplesOptions } from './types'

import { compile } from '@magic-regexp/engine'
import { alternativeNode, confirm, select } from './coverage'
import { generate } from './generate'
import { applyEdit, edits } from './miss'
import { axes, plans } from './plan'
import { createPool } from './pool'
import { matchReason, missReason } from './reason'
import { createRng } from './rng'
import { verify } from './verify'

/** The seed {@link samples} uses when no other is given. */
export const DEFAULT_SEED = 0x5EED

/** Events one exec call may emit while a candidate is checked, before the candidate is dropped. */
const BUDGET = 20_000

/** Most near misses kept from one match, so that one string does not fill the list. */
const PER_MATCH = 2

/** Edits tried over all matches, so that a long list of matches does not cost unbounded work. */
const MAX_ATTEMPTS = 60

/** How far along its edits one match starts, so that neighbouring matches break in different places. */
const STEP = 5

/** Text put before and after a match when the pattern asserts something about what sits beside it. */
const AFFIXES = ['', 'a', '-']

export function samples(parsed: ParsedRegExp, options: SamplesOptions = {}): Samples {
  const limit = Math.max(0, Math.floor(options.limit ?? 6))
  const maxLength = Math.max(0, Math.floor(options.maxLength ?? 64))
  if (limit === 0)
    return { matches: [], nearMisses: [] }

  const rng = createRng(options.seed ?? DEFAULT_SEED)
  const program = compile(parsed)
  const context: Context = { parsed, program, pick: createPool(parsed, program, rng).pick }
  const matches = findMatches(context, plans(axes(parsed)), limit, maxLength)
  return {
    matches,
    nearMisses: findNearMisses(program, matches, limit, maxLength, rng),
  }
}

interface Found {
  text: string
  choices: Choice[]
  nodes: number[]
}

function findMatches(context: Context, list: readonly Plan[], limit: number, maxLength: number): Sample[] {
  const found: Found[] = []
  const seen = new Set<string>()
  for (const plan of list) {
    const generated = generate(context, plan, maxLength)
    if (generated === null)
      continue
    for (const text of rescued(generated.text, maxLength)) {
      if (seen.has(text))
        continue
      seen.add(text)
      const verdict = verify(context.program, text, BUDGET)
      if (!verdict.matched)
        continue
      found.push({ text, choices: generated.choices, nodes: generated.nodes })
      break
    }
  }

  const order = found.length > limit
    ? select(context.program, found.map(item => item.text), limit, BUDGET)
    : found.map((_, index) => index)
  return order.map((index) => {
    const { text, choices, nodes } = found[index]!
    const held = confirm(context.parsed, context.program, text, choices, BUDGET)
    return {
      text,
      reason: matchReason(context.parsed, held),
      nodes: exercised(context.parsed, choices, held, nodes),
    }
  })
}

/** The nodes of a match, less those of an alternative the match does not take. */
function exercised(parsed: ParsedRegExp, planned: readonly Choice[], held: readonly Choice[], nodes: readonly number[]): number[] {
  const dropped = new Set(planned
    .filter(choice => choice.kind === 'alternative' && !held.includes(choice))
    .map(choice => alternativeNode(parsed, choice)))
  return nodes.filter(node => !dropped.has(node))
}

/**
 * The text itself and then the text with a character of context on either side, for a lookahead or a word boundary that
 * requires a neighbouring character the pattern does not consume.
 */
function rescued(text: string, maxLength: number): string[] {
  const list = [text]
  for (const prefix of AFFIXES) {
    for (const suffix of AFFIXES) {
      if (prefix === '' && suffix === '')
        continue
      const candidate = prefix + text + suffix
      if (candidate.length <= maxLength)
        list.push(candidate)
    }
  }
  return list
}

interface Miss {
  text: string
  reason: string
  nodes: number[]
  /** Near misses that read the same in the list are kept apart by this, whatever string they hold. */
  key: string
}

function findNearMisses(program: Program, matches: readonly Sample[], limit: number, maxLength: number, rng: Rng): Sample[] {
  const seen = new Set(matches.map(match => match.text))
  const pool: Miss[] = []
  let attempts = 0
  for (const [index, match] of matches.entries()) {
    const list = edits(match.text, rng)
    const exercised = new Set(match.nodes)
    const from = index * STEP % list.length
    let kept = 0
    for (let step = 0; step < list.length && kept < PER_MATCH && attempts < MAX_ATTEMPTS; step++) {
      const edit = list[(from + step) % list.length]!
      const text = applyEdit(match.text, edit)
      if (text.length > maxLength || seen.has(text))
        continue
      seen.add(text)
      attempts++
      const verdict = verify(program, text, BUDGET, edit.at, exercised, match.text.slice(edit.at, edit.at + edit.size))
      if (verdict.matched || verdict.aborted)
        continue
      kept++
      const reason = missReason(match.text, edit)
      pool.push({
        text,
        reason,
        nodes: [verdict.broke],
        key: reason,
      })
    }
  }
  return pick(pool, limit)
}

/** Takes the near misses that read differently first, then the rest in the order they were found. */
function pick(pool: readonly Miss[], limit: number): Sample[] {
  const picked: Miss[] = []
  const used = new Set<string>()
  for (const miss of pool) {
    if (picked.length === limit)
      break
    if (used.has(miss.key))
      continue
    used.add(miss.key)
    picked.push(miss)
  }
  for (const miss of pool) {
    if (picked.length === limit)
      break
    if (!picked.includes(miss))
      picked.push(miss)
  }
  return picked.map(({ text, reason, nodes }) => ({ text, reason, nodes }))
}
