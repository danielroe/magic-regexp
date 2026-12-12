export type ExecStatus = 'match' | 'no-match' | 'aborted'

/** Numeric event kinds, as stored in the packed trace. */
export const EventKind = {
  attempt: 0,
  match: 1,
  fail: 2,
  alt: 3,
  iter: 4,
  exit: 5,
  backtrack: 6,
  capture: 7,
  ref: 8,
  look: 9,
  accept: 10,
  reject: 11,
  end: 12,
  abort: 13,
} as const

/** Low two bits of the `aux` word of a `fail` event. */
export const FailReason = {
  mismatch: 0,
  empty: 1,
  negated: 2,
} as const

/** Bit of the `aux` word of a `fail` event that marks it as optional. */
export const FAIL_OPTIONAL = 4

const failReasons = ['mismatch', 'empty', 'negated'] as const

/**
 * One step of the interpreter. `node` is a node id of the `ParsedRegExp` the program was compiled from and `pos` is the
 * UTF-16 input offset the interpreter is at when the event is emitted (before the step, in match direction).
 */
export type TraceEvent
  /** A match attempt starts at `pos`. First event of every attempt. */
  = | { kind: 'attempt', pos: number }
  /** The atom or assertion `node` matched and moved the position to `end` (`end < pos` inside a lookbehind, `end === pos` when zero-width). */
    | { kind: 'match', node: number, pos: number, end: number }
  /**
   * `node` failed at `pos`. `mismatch`: an atom, assertion or positive lookaround did not match. `empty`: an iteration the
   * quantifier `node` does not require matched the empty string. `negated`: the body of the negative lookaround `node` matched.
   * `optional`: the failure is at the very start of an iteration that an enclosing quantifier does not require, so the
   * quantifier just stops there.
   */
    | { kind: 'fail', node: number, pos: number, reason: 'mismatch' | 'empty' | 'negated', optional: boolean }
  /** The alternative `node` of a disjunction with two or more alternatives is entered. */
    | { kind: 'alt', node: number, pos: number }
  /** Iteration number `count` (1-based) of the quantifier `node` starts. */
    | { kind: 'iter', node: number, pos: number, count: number }
  /** The quantifier `node` is left after `count` completed iterations. */
    | { kind: 'exit', node: number, pos: number, count: number }
  /**
   * The interpreter returns to a choice point owned by `node` and restores the position to `pos`.
   * `to` is the index of the last event emitted before that choice point was created: every event after `to` is abandoned
   * and the next event is another child of `to` in the backtracking tree.
   */
    | { kind: 'backtrack', node: number, pos: number, to: number }
  /** The capturing group `node` finished. It was entered at `start` and left at `pos`, in match direction. */
    | { kind: 'capture', node: number, pos: number, start: number }
  /** The backreference `node` is about to compare against capture number `group` (`0`: no referenced group is set, so it matches empty). */
    | { kind: 'ref', node: number, pos: number, group: number }
  /** The body of the lookaround `node` starts. Its result follows as a `match` or `fail` event on the same node. */
    | { kind: 'look', node: number, pos: number }
  /** The attempt that began at `start` matched and ends at `pos`. Terminal. */
    | { kind: 'accept', pos: number, start: number }
  /** The attempt that began at `pos` ran out of choice points. */
    | { kind: 'reject', pos: number }
  /** No attempt matched. Terminal. */
    | { kind: 'end', pos: number }
  /** The step budget ran out. Terminal. */
    | { kind: 'abort', pos: number, reason: 'steps' }

/**
 * Receives every event as it is emitted, or as it is replayed from a stored trace.
 * `index` counts events from 0 within one exec call. `aux` is the third field of the event: `end`, `count`, `to`, `start`, `group`,
 * or for `fail` a `FailReason` with `FAIL_OPTIONAL` added when the failure is optional.
 */
export type EventSink = (index: number, kind: number, node: number, pos: number, aux: number) => void

/** A recorded exec call. Events are packed three `Int32` words each: `kind | node << 4`, `pos`, `aux`. */
export interface Trace {
  input: string
  /** The index matching started from. */
  lastIndex: number
  status: ExecStatus
  /** Events emitted by the exec call. */
  steps: number
  events: Int32Array
  /** Events stored in `events`. Less than `steps` when `truncated`. */
  length: number
  /** The recorder reached its event limit and dropped every later event. */
  truncated: boolean
}

export interface Recorder {
  sink: EventSink
  finish: (input: string, lastIndex: number, status: ExecStatus) => Trace
}

const WORDS = 3

/**
 * @throws {RangeError} when `maxEvents` is neither a non-negative integer nor `Infinity`.
 */
export function createRecorder(maxEvents: number): Recorder {
  if (maxEvents < 0 || !(Number.isInteger(maxEvents) || maxEvents === Infinity))
    throw new RangeError(`maxEvents must be a non-negative integer or Infinity, got ${maxEvents}`)
  let events = new Int32Array(Math.min(maxEvents, 1024) * WORDS)
  let length = 0
  let steps = 0
  return {
    sink(index, kind, node, pos, aux) {
      steps = index + 1
      if (length === maxEvents)
        return
      const offset = length * WORDS
      if (offset === events.length) {
        const grown = new Int32Array(Math.min(maxEvents, length * 2) * WORDS)
        grown.set(events)
        events = grown
      }
      events[offset] = kind | node << 4
      events[offset + 1] = pos
      events[offset + 2] = aux
      length++
    },
    finish(input, lastIndex, status) {
      return {
        input,
        lastIndex,
        status,
        steps,
        events: events.subarray(0, length * WORDS),
        length,
        truncated: length < steps,
      }
    },
  }
}

/** Feed the stored events of a trace to a sink, in order. */
export function replay(trace: Trace, sink: EventSink): void {
  const { events, length } = trace
  for (let i = 0; i < length; i++) {
    const word = events[i * WORDS]!
    sink(i, word & 15, word >> 4, events[i * WORDS + 1]!, events[i * WORDS + 2]!)
  }
}

function assertIndex(trace: Trace, index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= trace.length)
    throw new RangeError(`No event at index ${index}`)
}

/** Decode the event at `index`. */
export function eventAt(trace: Trace, index: number): TraceEvent {
  assertIndex(trace, index)
  const word = trace.events[index * WORDS]!
  const node = word >> 4
  const pos = trace.events[index * WORDS + 1]!
  const aux = trace.events[index * WORDS + 2]!
  switch (word & 15) {
    case EventKind.attempt: return { kind: 'attempt', pos }
    case EventKind.match: return { kind: 'match', node, pos, end: aux }
    case EventKind.fail: return {
      kind: 'fail',
      node,
      pos,
      reason: failReasons[aux & 3]!,
      optional: (aux & FAIL_OPTIONAL) !== 0,
    }
    case EventKind.alt: return { kind: 'alt', node, pos }
    case EventKind.iter: return { kind: 'iter', node, pos, count: aux }
    case EventKind.exit: return { kind: 'exit', node, pos, count: aux }
    case EventKind.backtrack: return {
      kind: 'backtrack',
      node,
      pos,
      to: aux,
    }
    case EventKind.capture: return {
      kind: 'capture',
      node,
      pos,
      start: aux,
    }
    case EventKind.ref: return { kind: 'ref', node, pos, group: aux }
    case EventKind.look: return { kind: 'look', node, pos }
    case EventKind.accept: return { kind: 'accept', pos, start: aux }
    case EventKind.reject: return { kind: 'reject', pos }
    case EventKind.end: return { kind: 'end', pos }
    default: return { kind: 'abort', pos, reason: 'steps' }
  }
}

/**
 * Parent of every stored event in the backtracking forest. Each `attempt` is the root of one tree (parent `-1`, as for `end`).
 * A `backtrack` event is a child of the event it returns to and starts a new branch, `reject` is a child of its `attempt`,
 * and every other event is a child of the event before it.
 */
export function parents(trace: Trace): Int32Array {
  const { events, length } = trace
  const parent = new Int32Array(length)
  let attempt = -1
  for (let i = 0; i < length; i++) {
    const kind = events[i * WORDS]! & 15
    if (kind === EventKind.attempt) {
      parent[i] = -1
      attempt = i
    }
    else if (kind === EventKind.end) {
      parent[i] = -1
    }
    else if (kind === EventKind.backtrack) {
      parent[i] = events[i * WORDS + 2]!
    }
    else if (kind === EventKind.reject) {
      parent[i] = attempt
    }
    else {
      parent[i] = i - 1
    }
  }
  return parent
}

/**
 * Indices of the events on the current path after the event at `index`, from the root of its attempt down to `index`. A
 * `backtrack` drops every entry above the event it returns to, so the path never holds an abandoned branch.
 *
 * @throws {RangeError} when `index` is not the index of a stored event.
 */
export function pathAt(trace: Trace, index: number): Int32Array {
  assertIndex(trace, index)
  const { events } = trace
  const path: number[] = []
  let attempt = -1
  for (let i = 0; i <= index; i++) {
    const kind = events[i * WORDS]! & 15
    if (kind === EventKind.attempt) {
      attempt = i
      path.length = 0
      path.push(i)
    }
    else if (kind === EventKind.end) {
      path.length = 0
      path.push(i)
    }
    else if (kind === EventKind.backtrack) {
      const to = events[i * WORDS + 2]!
      while (path.length && path[path.length - 1] !== to)
        path.pop()
      path.push(i)
    }
    else if (kind === EventKind.reject) {
      path.length = 0
      path.push(attempt, i)
    }
    else {
      path.push(i)
    }
  }
  return Int32Array.from(path)
}

/** The span a capturing group holds in the capture state of a step. */
export interface CaptureSpan {
  /** Node id of the capturing group. */
  node: number
  /** Input offset the group opened at. */
  start: number
  /** Input offset the group closed at. */
  end: number
}

/**
 * Capture state after the event at `index`: every group on the current path that holds a span, in node order. A group
 * inside a quantifier is unset again when a later iteration of that quantifier starts, and a group inside a negative
 * lookaround is unset again when the body matches, which fails the assertion.
 *
 * @throws {RangeError} when `index` is not the index of a stored event.
 */
export function capturesAt(trace: Trace, index: number): CaptureSpan[] {
  const path = pathAt(trace, index)
  const { events } = trace
  const open = new Map<number, CaptureSpan & { at: number }>()
  const iterations = new Map<number, number>()
  /** The lookarounds whose body is being folded, innermost last, with the path position of their `look` event. */
  const looks: { node: number, at: number }[] = []
  for (const at of path) {
    const word = events[at * WORDS]!
    const kind = word & 15
    const node = word >> 4
    if (kind === EventKind.capture) {
      const pos = events[at * WORDS + 1]!
      const entered = events[at * WORDS + 2]!
      open.set(node, {
        node,
        start: Math.min(entered, pos),
        end: Math.max(entered, pos),
        at,
      })
    }
    else if (kind === EventKind.iter) {
      const previous = iterations.get(node)
      if (previous !== undefined) {
        for (const [group, span] of open) {
          if (span.at > previous)
            open.delete(group)
        }
        for (const [quantifier, start] of iterations) {
          if (start > previous)
            iterations.delete(quantifier)
        }
      }
      iterations.set(node, at)
    }
    else if (kind === EventKind.look) {
      looks.push({ node, at })
    }
    else if ((kind === EventKind.match || kind === EventKind.fail) && looks[looks.length - 1]?.node === node) {
      const look = looks.pop()!
      if (kind === EventKind.fail && (events[at * WORDS + 2]! & 3) === FailReason.negated) {
        for (const [group, span] of open) {
          if (span.at > look.at)
            open.delete(group)
        }
      }
    }
  }
  return [
    ...open.values(),
  ]
    .map(({ node, start, end }) => ({ node, start, end }))
    .sort((a, b) => a.node - b.node)
}
