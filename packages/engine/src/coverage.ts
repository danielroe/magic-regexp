import type { AST } from '@eslint-community/regexpp'
import type { Program } from './compile'
import type { ExecOptions, ExecResult } from './exec'
import type { EventSink, Trace } from './trace'

import { exec, toStartIndex } from './exec'
import { EventKind, FAIL_OPTIONAL, FailReason, replay } from './trace'

/**
 * What a slot counts. "Successful path" means the events between `attempt` and `accept` of a matched exec call that no
 * backtrack abandoned, and also the path through the body of a negative lookaround each time that body matches.
 */
export type SlotKind
  /** The element matched on a successful path. */
  = | 'matched'
  /** The element is one of those the longest partial match of a failed exec call ended on. */
    | 'rejected'
  /** The alternative lies on a successful path. */
    | 'alternative'
  /** The quantifier was passed on a successful path with a number of iterations inside `range`. */
    | 'zero'
    | 'one'
    | 'min'
    | 'max'
    | 'many'
  /** The class matched on a successful path and the matched text belongs to this member. */
    | 'member'
  /** The negated class failed on a character that belongs to this member, on any path. */
    | 'excluded'
  /** The backreference to a duplicated group name compared against this group on a successful path. */
    | 'reference'

export interface CoverageSlot {
  kind: SlotKind
  /** The node the slot is about: an `Alternative`, a class member or a referenced group, otherwise the node of its unit. */
  node: number
  start: number
  end: number
  /** Inclusive iteration counts a quantifier slot stands for. */
  range?: [min: number, max: number]
  /** Exec calls that hit the slot. */
  hits: number
}

export interface CoverageUnit {
  /**
   * - `literal`: a run of adjacent characters
   * - `set`: `.`, a class escape or a property escape outside a class
   * - `class`: a bracketed class
   * - `assertion`: `^`, `$`, `\b` or `\B`
   */
  kind: 'literal' | 'set' | 'class' | 'backreference' | 'assertion' | 'lookaround' | 'alternation' | 'quantifier'
  /** Node id. For a `literal` the id of its first character. */
  node: number
  start: number
  end: number
  slots: CoverageSlot[]
}

export interface CoverageTally {
  covered: number
  total: number
}

export interface CoverageReport {
  /** Exec calls folded into the report, by outcome. Aborted calls contribute nothing else. */
  execs: { matched: number, failed: number, aborted: number }
  /** In source order. An enclosing unit comes before the units inside it. */
  units: CoverageUnit[]
  /** Every slot except `rejected` ones. */
  match: CoverageTally
  /** `rejected` slots. */
  rejection: CoverageTally
}

export interface Coverage {
  /** Run one exec call without storing a trace and fold it into the report. */
  exec: (input: string, options?: Omit<ExecOptions, 'sink'>) => ExecResult
  /** Fold a recorded exec call into the report. */
  add: (trace: Trace) => void
  report: () => CoverageReport
}

const quantifierSlots = ['zero', 'one', 'min', 'max', 'many'] as const

/** Words per entry of the current path: event index, node, aux. */
const PATH = 3

/** The slots of a quantifier partition the iteration counts it allows, so every pass through it hits exactly one. */
function quantifierSlot(min: number, max: number, count: number): number {
  if (count === 0)
    return 0
  if (count === 1)
    return 1
  if (count === min)
    return 2
  if (count === max)
    return 3
  return 4
}

function quantifierRanges(min: number, max: number): ([number, number] | undefined)[] {
  const from = min >= 2
    ? min + 1
    : 2
  const to = max === Infinity
    ? max
    : max - 1
  return [
    min === 0
      ? [0, 0]
      : undefined,
    min <= 1 && max >= 1
      ? [1, 1]
      : undefined,
    min >= 2
      ? [min, min]
      : undefined,
    max !== Infinity && max >= 2 && max > min
      ? [max, max]
      : undefined,
    from <= to
      ? [from, to]
      : undefined,
  ]
}

function consumes(node: AST.Element): boolean {
  switch (node.type) {
    case 'Assertion':
      return false
    case 'Group':
    case 'CapturingGroup':
      return node.alternatives.some(alternative => alternative.elements.some(consumes))
    case 'Quantifier':
      return node.max > 0 && consumes(node.element)
    default:
      return true
  }
}

/**
 * Whether the atom can fail anywhere other than the very start of an iteration its quantifier does not require.
 * Only such failures count as rejections, so an atom that cannot produce one has no `rejected` slot.
 */
function rejectable(atom: AST.Element): boolean {
  let backward = false
  for (let node: AST.Node | null = atom.parent; node; node = node.parent) {
    if (node.type === 'Assertion' && (node.kind === 'lookahead' || node.kind === 'lookbehind')) {
      backward = node.kind === 'lookbehind'
      break
    }
  }
  let child: AST.Node = atom
  for (let parent: AST.Node | null = atom.parent; parent; child = parent, parent = parent.parent) {
    if (parent.type === 'Quantifier') {
      if (parent.min === 0)
        return false
      if (parent.min >= 2 && consumes(parent.element))
        return true
    }
    else if (parent.type === 'Alternative') {
      const index = parent.elements.indexOf(child as AST.Element)
      const earlier = backward
        ? parent.elements.slice(index + 1)
        : parent.elements.slice(0, index)
      if (earlier.some(consumes))
        return true
    }
    else if (parent.type !== 'Group' && parent.type !== 'CapturingGroup') {
      return true
    }
  }
  return true
}

export function createCoverage(program: Program): Coverage {
  const { parsed } = program
  const { nodes, ids } = parsed
  const searches = parsed.flags.global && !parsed.flags.sticky

  const unitOf = Int32Array.from(nodes, (_, id) => id)
  for (const node of nodes) {
    if (node.type !== 'Alternative')
      continue
    let first = -1
    for (const element of node.elements) {
      if (element.type !== 'Character') {
        first = -1
        continue
      }
      if (first === -1)
        first = ids.get(element)!
      unitOf[ids.get(element)!] = first
    }
  }

  const execs = { matched: 0, failed: 0, aborted: 0 }
  const hits = new Uint32Array(nodes.length)
  const rejections = new Uint32Array(nodes.length)
  const passes = new Uint32Array(nodes.length * quantifierSlots.length)
  const hitStamp = new Uint32Array(nodes.length)
  const passStamp = new Uint32Array(passes.length)
  let stamp = 0

  let path = new Int32Array(256 * PATH)
  let pathLength = 0
  let attemptStart = 0
  let furthest = -1
  let furthestNodes: number[] = []
  let countsRejection = true

  function onPath(index: number, node: number, aux: number) {
    if (pathLength === path.length) {
      const grown = new Int32Array(pathLength * 2)
      grown.set(path)
      path = grown
    }
    path[pathLength] = index
    path[pathLength + 1] = node
    path[pathLength + 2] = aux
    pathLength += PATH
  }

  function hit(node: number) {
    if (hitStamp[node] !== stamp) {
      hitStamp[node] = stamp
      hits[node]!++
    }
  }

  function fold() {
    for (let i = 0; i < pathLength; i += PATH) {
      const id = path[i + 1]!
      const node = nodes[id]!
      if (node.type === 'Quantifier') {
        const slot = id * quantifierSlots.length + quantifierSlot(node.min, node.max, path[i + 2]!)
        if (passStamp[slot] !== stamp) {
          passStamp[slot] = stamp
          passes[slot]!++
        }
      }
      else {
        hit(unitOf[id]!)
      }
    }
  }

  const sink: EventSink = (index, kind, node, pos, aux) => {
    switch (kind) {
      case EventKind.attempt:
        attemptStart = pos
        pathLength = 0
        break
      case EventKind.match:
      case EventKind.alt:
      case EventKind.exit:
        onPath(index, node, aux)
        break
      case EventKind.fail:
        if (aux & FAIL_OPTIONAL || (aux & 3) === FailReason.empty)
          break
        if (pos - attemptStart > furthest) {
          furthest = pos - attemptStart
          furthestNodes = [unitOf[node]!]
        }
        else if (pos - attemptStart === furthest && !furthestNodes.includes(unitOf[node]!)) {
          furthestNodes.push(unitOf[node]!)
        }
        break
      case EventKind.backtrack:
        while (pathLength > 0 && path[pathLength - PATH]! > aux)
          pathLength -= PATH
        break
      case EventKind.accept:
        execs.matched++
        fold()
        break
      case EventKind.end:
        execs.failed++
        if (countsRejection) {
          for (const unit of furthestNodes)
            rejections[unit]!++
        }
        break
      case EventKind.abort:
        execs.aborted++
        break
    }
  }

  function begin(lastIndex: number) {
    stamp++
    furthest = -1
    furthestNodes = []
    countsRejection = !(searches && lastIndex > 0)
  }

  function span(node: AST.Node) {
    return {
      node: ids.get(node)!,
      start: node.start,
      end: node.end,
    }
  }

  return {
    exec(input, options = {}) {
      begin(toStartIndex(options.lastIndex ?? 0))
      return exec(program, input, { ...options, sink })
    },
    add(trace) {
      if (trace.truncated)
        throw new Error('Coverage needs a complete trace')
      begin(trace.lastIndex)
      replay(trace, sink)
    },
    report() {
      const units: CoverageUnit[] = []
      for (const node of nodes) {
        const id = ids.get(node)!
        if ('alternatives' in node && node.type !== 'ClassStringDisjunction' && node.alternatives.length > 1) {
          units.push({
            kind: 'alternation',
            ...span(node),
            slots: node.alternatives.map(alternative => ({
              kind: 'alternative',
              ...span(alternative),
              hits: hits[ids.get(alternative)!]!,
            })),
          })
        }
        if (node.type === 'Quantifier') {
          const slots: CoverageSlot[] = []
          quantifierRanges(node.min, node.max).forEach((range, slot) => {
            if (range) {
              slots.push({
                kind: quantifierSlots[slot]!,
                ...span(node),
                range,
                hits: passes[id * quantifierSlots.length + slot]!,
              })
            }
          })
          units.push({
            kind: 'quantifier',
            ...span(node),
            slots,
          })
        }
        if (node.type === 'Character' && unitOf[id] === id && (node.parent.type === 'Alternative' || node.parent.type === 'Quantifier')) {
          let end = node.end
          let rejects = rejectable(node)
          for (let next = id + 1; next < nodes.length && unitOf[next] === id; next++) {
            end = nodes[next]!.end
            rejects ||= rejectable(nodes[next] as AST.Character)
          }
          const at = { node: id, start: node.start, end }
          const slots: CoverageSlot[] = [
            { kind: 'matched', ...at, hits: hits[id]! },
          ]
          if (rejects)
            slots.push({ kind: 'rejected', ...at, hits: rejections[id]! })
          units.push({ kind: 'literal', ...at, slots })
        }
      }

      const match = { covered: 0, total: 0 }
      const rejection = { covered: 0, total: 0 }
      for (const unit of units) {
        for (const slot of unit.slots) {
          const tally = slot.kind === 'rejected'
            ? rejection
            : match
          tally.total++
          if (slot.hits > 0)
            tally.covered++
        }
      }
      return {
        execs: { ...execs },
        units,
        match,
        rejection,
      }
    },
  }
}
