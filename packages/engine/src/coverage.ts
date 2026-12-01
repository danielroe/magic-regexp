import type { AST } from '@eslint-community/regexpp'
import type { Program } from './compile'
import type { ExecOptions, ExecResult } from './exec'
import type { EventSink, Trace } from './trace'

import { codePointAt, codePointBefore } from './characters'
import { classMembers } from './compile'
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
   * - `lookaround`: a lookahead or a lookbehind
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

/** Words per entry of the current path: event index, kind, node, position, aux. */
const PATH = 5

/**
 * The units the longest partial match of a call ended on, or of one body of a lookaround. `units` maps those units to the body
 * of every positive lookaround among them, whose own longest partial match is credited as well.
 */
interface Longest {
  distance: number
  units: Map<number, Longest[]>
}

function longest(): Longest {
  return {
    distance: -1,
    units: new Map(),
  }
}

/** One body run of a lookaround, from its `look` event until the assertion matched or failed. */
interface LookRun {
  node: number
  /** Offset in the current path of the `look` event. */
  at: number
  /** Input position the body started at. */
  start: number
  /** `1` for a lookahead, `-1` for a lookbehind, so that a distance inside the body is positive in both. */
  direction: 1 | -1
  /** Longest partial match of the body. */
  body: Longest
}

function offer(longest: Longest, distance: number, unit: number, body?: Longest): void {
  if (distance < longest.distance)
    return
  if (distance > longest.distance) {
    longest.distance = distance
    longest.units.clear()
  }
  let bodies = longest.units.get(unit)
  if (!bodies) {
    bodies = []
    longest.units.set(unit, bodies)
  }
  if (body)
    bodies.push(body)
}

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

function isUnit(node: AST.Character | AST.CharacterSet | AST.CharacterClass | AST.ExpressionCharacterClass): boolean {
  return node.parent.type === 'Alternative' || node.parent.type === 'Quantifier'
}

/**
 * Whether the atom sits inside a negative lookaround, where a failing element is what lets the assertion hold. Such an element
 * has no `rejected` slot.
 */
function inNegativeLookaround(atom: AST.Element): boolean {
  for (let node: AST.Node | null = atom.parent; node; node = node.parent) {
    if (node.type === 'Assertion' && (node.kind === 'lookahead' || node.kind === 'lookbehind') && node.negate)
      return true
  }
  return false
}

/**
 * Whether the atom can fail anywhere other than the very start of an iteration its quantifier does not require.
 * Only such failures count as rejections, so an atom that cannot produce one has no `rejected` slot.
 */
function rejectable(atom: AST.Element): boolean {
  if (inNegativeLookaround(atom))
    return false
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
  const { parsed, sets, unicode } = program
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
  /** One `reference` slot per pair of a backreference and a candidate group; a name can be referenced more than once. */
  const referenceBase = new Map<number, number>()
  /** Capture numbers of each backreference's candidates, in slot order: a `ref` event carries the number, not the index. */
  const referenceNumbers = new Map<number, Int32Array>()
  const captureNumbers = new Map<AST.CapturingGroup, number>()
  parsed.groups.forEach((group, index) => captureNumbers.set(group, index + 1))
  let referenceSlots = 0
  for (const node of nodes) {
    if (node.type !== 'Backreference' || !node.ambiguous)
      continue
    referenceBase.set(ids.get(node)!, referenceSlots)
    referenceNumbers.set(ids.get(node)!, Int32Array.from(node.resolved, group => captureNumbers.get(group)!))
    referenceSlots += node.resolved.length
  }
  const references = new Uint32Array(referenceSlots)
  const referenceStamp = new Uint32Array(referenceSlots)
  let stamp = 0

  let path = new Int32Array(256 * PATH)
  let pathLength = 0
  let input = ''
  /** Member node ids that a negated class rejected, credited when the call finishes so that an aborted call leaves them uncredited. */
  const excluded = new Set<number>()
  /** Body of every negative lookaround that matched, kept as events because the body is folded when the call finishes. */
  const matchedBodies: Int32Array[] = []
  /** Lookarounds whose body is being matched, innermost last. */
  const runs: LookRun[] = []
  /** The longest partial match of the call over all attempts. */
  const callLongest = longest()
  let attemptStart = 0
  let countsRejection = true

  /** The character that starts at `at`, as the set predicates read it. `-1` when there is none. */
  function characterAt(at: number): number {
    if (unicode)
      return codePointAt(input, at)
    return at >= 0 && at < input.length
      ? input.charCodeAt(at)
      : -1
  }

  /** The character that ends at `at`. `-1` when there is none. */
  function characterBefore(at: number): number {
    if (unicode)
      return codePointBefore(input, at)
    return at > 0 && at <= input.length
      ? input.charCodeAt(at - 1)
      : -1
  }

  function onPath(index: number, kind: number, node: number, pos: number, aux: number) {
    if (pathLength === path.length) {
      const grown = new Int32Array(pathLength * 2)
      grown.set(path)
      path = grown
    }
    path[pathLength] = index
    path[pathLength + 1] = kind
    path[pathLength + 2] = node
    path[pathLength + 3] = pos
    path[pathLength + 4] = aux
    pathLength += PATH
  }

  function hit(node: number) {
    if (hitStamp[node] !== stamp) {
      hitStamp[node] = stamp
      hits[node]!++
    }
  }

  function reference(slot: number) {
    if (referenceStamp[slot] !== stamp) {
      referenceStamp[slot] = stamp
      references[slot]!++
    }
  }

  function attribute(pos: number, unit: number, body?: Longest) {
    const run = runs[runs.length - 1]
    if (run)
      offer(run.body, (pos - run.start) * run.direction, unit, body)
    else
      offer(callLongest, pos - attemptStart, unit, body)
  }

  /** `credited` is the units this call has rejected already: one unit can end the longest partial match of several body runs. */
  function credit(context: Longest, credited: Set<number>) {
    for (const [unit, bodies] of context.units) {
      if (!credited.has(unit)) {
        credited.add(unit)
        rejections[unit]!++
      }
      for (const body of bodies)
        credit(body, credited)
    }
  }

  function fold(events: Int32Array) {
    for (let i = 0; i < events.length; i += PATH) {
      const kind = events[i + 1]!
      const id = events[i + 2]!
      const aux = events[i + 4]!
      const node = nodes[id]!
      if (kind === EventKind.ref) {
        if (aux === 0)
          continue
        if ((node as AST.Backreference).ambiguous)
          reference(referenceBase.get(id)! + referenceNumbers.get(id)!.indexOf(aux))
        else
          hit(id)
      }
      else if (node.type === 'Quantifier') {
        const slot = id * quantifierSlots.length + quantifierSlot(node.min, node.max, aux)
        if (passStamp[slot] !== stamp) {
          passStamp[slot] = stamp
          passes[slot]!++
        }
      }
      else if (node.type === 'CharacterClass' && !node.negate && isUnit(node)) {
        const text = input.slice(Math.min(events[i + 3]!, aux), Math.max(events[i + 3]!, aux))
        for (const member of sets[id]!.members) {
          if (member.has(text))
            hit(member.node)
        }
      }
      else {
        hit(unitOf[id]!)
      }
    }
  }

  function foldBodies() {
    for (const body of matchedBodies)
      fold(body)
    matchedBodies.length = 0
  }

  function commitExcluded() {
    for (const node of excluded)
      hit(node)
    excluded.clear()
  }

  const sink: EventSink = (index, kind, node, pos, aux) => {
    switch (kind) {
      case EventKind.attempt:
        attemptStart = pos
        pathLength = 0
        runs.length = 0
        break
      case EventKind.match: {
        const run = runs[runs.length - 1]
        if (run?.node === node)
          runs.pop()
        // A backreference is credited by its `ref` event: the `matched` slot needs the referenced group to be set.
        if (nodes[node]!.type !== 'Backreference')
          onPath(index, kind, node, pos, aux)
        break
      }
      case EventKind.look:
        runs.push({
          node,
          at: pathLength,
          start: pos,
          direction: (nodes[node] as AST.Assertion).kind === 'lookbehind'
            ? -1
            : 1,
          body: longest(),
        })
        onPath(index, kind, node, pos, aux)
        break
      case EventKind.alt:
      case EventKind.exit:
      case EventKind.ref:
        onPath(index, kind, node, pos, aux)
        break
      case EventKind.fail: {
        const atom = nodes[node]!
        const run = runs[runs.length - 1]
        if (atom.type === 'CharacterClass' && atom.negate && isUnit(atom)) {
          const refused = run?.direction === -1
            ? characterBefore(pos)
            : characterAt(pos)
          if (refused !== -1) {
            const text = String.fromCodePoint(refused)
            for (const member of sets[node]!.members) {
              if (member.has(text))
                excluded.add(member.node)
            }
          }
        }
        const reason = aux & 3
        let body: Longest | undefined
        if (run?.node === node) {
          runs.pop()
          if (reason === FailReason.negated)
            matchedBodies.push(path.slice(run.at + PATH, pathLength))
          else
            body = run.body
        }
        if (aux & FAIL_OPTIONAL || reason === FailReason.empty)
          break
        attribute(pos, unitOf[node]!, body)
        break
      }
      case EventKind.backtrack:
        while (pathLength > 0 && path[pathLength - PATH]! > aux)
          pathLength -= PATH
        break
      case EventKind.accept:
        execs.matched++
        fold(path.subarray(0, pathLength))
        foldBodies()
        commitExcluded()
        break
      case EventKind.end:
        execs.failed++
        if (countsRejection)
          credit(callLongest, new Set())
        foldBodies()
        commitExcluded()
        break
      case EventKind.abort:
        execs.aborted++
        break
    }
  }

  function begin(text: string, lastIndex: number) {
    stamp++
    input = text
    callLongest.distance = -1
    callLongest.units.clear()
    matchedBodies.length = 0
    excluded.clear()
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
    exec(text, options = {}) {
      begin(text, toStartIndex(options.lastIndex ?? 0))
      return exec(program, text, { ...options, sink })
    },
    add(trace) {
      if (trace.truncated)
        throw new Error('Coverage needs a complete trace')
      begin(trace.input, trace.lastIndex)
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
        if (node.type === 'Character' && unitOf[id] === id && isUnit(node)) {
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
        if (node.type === 'CharacterSet' && isUnit(node)) {
          const at = span(node)
          const slots: CoverageSlot[] = [
            { kind: 'matched', ...at, hits: hits[id]! },
          ]
          if (rejectable(node))
            slots.push({ kind: 'rejected', ...at, hits: rejections[id]! })
          units.push({ kind: 'set', ...at, slots })
        }
        if ((node.type === 'CharacterClass' || node.type === 'ExpressionCharacterClass') && isUnit(node)) {
          const at = span(node)
          const slots: CoverageSlot[] = []
          if (node.type === 'ExpressionCharacterClass' || node.negate)
            slots.push({ kind: 'matched', ...at, hits: hits[id]! })
          if (node.type === 'CharacterClass') {
            for (const member of classMembers(node)) {
              slots.push({
                kind: node.negate
                  ? 'excluded'
                  : 'member',
                ...span(member),
                hits: hits[ids.get(member)!]!,
              })
            }
          }
          if (rejectable(node))
            slots.push({ kind: 'rejected', ...at, hits: rejections[id]! })
          units.push({ kind: 'class', ...at, slots })
        }
        if (node.type === 'Assertion' && (node.kind === 'lookahead' || node.kind === 'lookbehind')) {
          const at = span(node)
          const slots: CoverageSlot[] = [
            { kind: 'matched', ...at, hits: hits[id]! },
          ]
          if (rejectable(node))
            slots.push({ kind: 'rejected', ...at, hits: rejections[id]! })
          units.push({ kind: 'lookaround', ...at, slots })
        }
        if (node.type === 'Assertion' && node.kind !== 'lookahead' && node.kind !== 'lookbehind') {
          const at = span(node)
          const slots: CoverageSlot[] = [
            { kind: 'matched', ...at, hits: hits[id]! },
          ]
          if (rejectable(node))
            slots.push({ kind: 'rejected', ...at, hits: rejections[id]! })
          units.push({ kind: 'assertion', ...at, slots })
        }
        if (node.type === 'Backreference') {
          const at = span(node)
          const slots: CoverageSlot[] = []
          if (node.ambiguous) {
            const base = referenceBase.get(id)!
            for (let index = 0; index < node.resolved.length; index++) {
              slots.push({
                kind: 'reference',
                ...span(node.resolved[index]!),
                hits: references[base + index]!,
              })
            }
          }
          else {
            slots.push({ kind: 'matched', ...at, hits: hits[id]! })
          }
          if (rejectable(node))
            slots.push({ kind: 'rejected', ...at, hits: rejections[id]! })
          units.push({ kind: 'backreference', ...at, slots })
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
