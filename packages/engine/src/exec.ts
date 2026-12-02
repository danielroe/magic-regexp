import type { Program } from './compile'
import type { EventSink, ExecStatus, Trace } from './trace'

import { DEFAULT_MAX_EVENTS, DEFAULT_MAX_STEPS } from './budgets'
import { characterWidth, codePointAt, codePointBefore, isPairTail } from './characters'
import { Assert, Direction, Op, UNBOUNDED } from './compile'
import { createRecorder, EventKind, FAIL_OPTIONAL, FailReason } from './trace'

export interface ExecOptions {
  /** Where to start, as `RegExp.prototype.lastIndex`. Ignored unless the pattern has the `g` or `y` flag. */
  lastIndex?: number
  /** Events the call may emit before it is aborted with a final `abort` event. Not negative. */
  maxSteps?: number
  sink?: EventSink
}

export interface ExecResult {
  status: ExecStatus
  /** `[start, end]` offsets of the match and then of each capture group, flattened. `-1` for a group that did not participate. `null` unless `status` is `match`. */
  captures: Int32Array | null
  /** The value `lastIndex` has after the equivalent `RegExp.prototype.exec` call. Unchanged when `status` is `aborted`. */
  lastIndex: number
  /** Events emitted. */
  steps: number
}

/** The `indices` array a `d` pattern adds to a `RegExpExecArray`, with the named spans attached. */
export interface ExecIndices extends Array<readonly [start: number, end: number] | undefined> {
  groups?: Record<string, readonly [start: number, end: number] | undefined>
}

/** What `RegExp.prototype.exec` returns for a match, with the input and the named groups the interpreter was compiled with. */
export interface ExecArray extends Array<string | undefined> {
  /** Offset the whole match starts at. */
  index: number
  input: string
  groups: Record<string, string | undefined> | undefined
  /** One span per element, `undefined` for a group that did not participate. Only with the `d` flag. */
  indices?: ExecIndices
}

/**
 * The result of one call as `RegExp.prototype.exec` would return it: the matched text followed by one entry per capture group,
 * with `index`, `input`, `groups` and, for a `d` pattern, `indices`. `null` when the call did not match or was aborted.
 */
export function toExecArray(program: Program, input: string, result: ExecResult): ExecArray | null {
  const { captures } = result
  const { parsed } = program
  if (result.status !== 'match' || !captures)
    return null
  const spans: (readonly [number, number] | undefined)[] = []
  for (let index = 0; index < captures.length; index += 2) {
    const start = captures[index]!
    spans.push(start < 0
      ? undefined
      : [start, captures[index + 1]!])
  }
  const array = spans.map(span => span && input.slice(span[0], span[1])) as ExecArray
  array.index = spans[0]![0]
  array.input = input

  let named: Record<string, string | undefined> | undefined
  let namedSpans: Record<string, readonly [number, number] | undefined> | undefined
  parsed.groups.forEach((group, index) => {
    if (group.name === null)
      return
    named ??= Object.create(null) as Record<string, string | undefined>
    namedSpans ??= Object.create(null) as Record<string, readonly [number, number] | undefined>
    if (group.name in named && array[index + 1] === undefined)
      return
    named[group.name] = array[index + 1]
    namedSpans[group.name] = spans[index + 1]
  })
  if (named)
    array.groups = named
  else
    array.groups = undefined

  if (parsed.flags.hasIndices) {
    const indices = spans.slice() as ExecIndices
    if (namedSpans)
      indices.groups = namedSpans
    array.indices = indices
  }

  return array
}

const FRAME = 6

/** Word of a frame that says what kind of choice point it is. */
const Frame = {
  /** A `split` or a `repHead`: resume at the address in the frame. */
  resume: 0,
  /** The body of a positive lookaround: if it runs out of alternatives the assertion fails. */
  lookPositive: 1,
  /** The body of a negative lookaround: if it runs out of alternatives the assertion holds. */
  lookNegative: 2,
} as const
const aborted = Symbol('aborted')

/** The index `RegExp.prototype.exec` reads from a `lastIndex` value: an integer, with `NaN` and negative values read as 0. */
export function toStartIndex(lastIndex: number): number {
  return Math.max(Math.trunc(lastIndex) || 0, 0)
}

/** The four code units the `m` flag treats as line terminators. */
function isLineTerminator(unit: number): boolean {
  return unit === 10 || unit === 13 || unit === 0x2028 || unit === 0x2029
}

/** Equality of two characters, for a backreference that does not fold. */
function sameUnit(a: number, b: number): boolean {
  return a === b
}

/** Whether the text of `length` code units at `pos` belongs to a set that can match strings, without cutting a surrogate pair in half. */
function acceptsText(input: string, pos: number, backward: boolean, length: number, unicode: boolean, hasText: (text: string) => boolean): boolean {
  const end = backward
    ? pos - length
    : pos + length
  return !(unicode && isPairTail(input, end))
    && hasText(input.slice(Math.min(pos, end), Math.max(pos, end)))
}

/** The longest text of at most `length` code units that a set matches at `pos`, `-1` when it matches nothing. */
function longestAccepted(input: string, pos: number, backward: boolean, length: number, unicode: boolean, hasText: (text: string) => boolean): number {
  let candidate = length
  while (candidate > 0 && !acceptsText(input, pos, backward, candidate, unicode, hasText))
    candidate--
  return candidate === 0 && !hasText('')
    ? -1
    : candidate
}

/** Run one `RegExp.prototype.exec` call against `input`. */
export function exec(program: Program, input: string, options: ExecOptions = {}): ExecResult {
  const { code, parsed, sets, isWord, unicode, sameCharacter } = program
  const tracksLastIndex = parsed.flags.global || parsed.flags.sticky
  const { sink, maxSteps = DEFAULT_MAX_STEPS } = options
  const requested = options.lastIndex ?? 0
  if (!(maxSteps >= 0))
    throw new RangeError(`maxSteps must not be negative, got ${maxSteps}`)
  const length = input.length
  const captureWords = 2 * (parsed.groups.length + 1)

  const regs = new Int32Array(program.registers)
  let stack = new Int32Array(64 * FRAME)
  let trail = new Int32Array(128)
  /** Frame index of every lookaround whose body is being matched, innermost last. */
  const looks: number[] = []
  let steps = 0
  let sp = 0
  let tp = 0
  let pc = 0
  let pos = 0

  /** The character that starts at `at`: its code point under `u` or `v`, else the code unit there. `-1` when there is none. */
  function charAt(at: number): number {
    if (unicode)
      return codePointAt(input, at)
    return at >= 0 && at < length
      ? input.charCodeAt(at)
      : -1
  }

  /** The character that ends at `at`, for the unicode modes. `-1` when there is none. */
  function charBefore(at: number): number {
    return codePointBefore(input, at)
  }

  /** The pair start, when `lastIndex` names a position between the two units of a surrogate pair. */
  function snap(at: number): number {
    return unicode && isPairTail(input, at)
      ? at - 1
      : at
  }

  /**
   * Whether the text of a referenced group matches at `from`. Under `u` both sides compare character by character, so a
   * reference that would start between the two code units of a surrogate pair fails, and a group that captured half of a
   * pair is not the pair at that position. Characters fold when `fold` is set, which is the `i` flag in effect at the reference.
   */
  function reference(text: string, from: number, fold: boolean): boolean {
    const same = fold
      ? sameCharacter
      : sameUnit
    if (from < 0 || from + text.length > length)
      return false
    if (!unicode) {
      for (let offset = 0; offset < text.length; offset++) {
        if (!same(input.charCodeAt(from + offset), text.charCodeAt(offset)))
          return false
      }
      return true
    }
    if (isPairTail(input, from))
      return false
    let position = from
    for (const character of text) {
      const codePoint = character.codePointAt(0)!
      const other = charAt(position)
      if (other === -1 || !same(other, codePoint))
        return false
      position += characterWidth(codePoint)
    }
    return true
  }

  function emit(kind: number, node: number, at: number, aux: number) {
    const index = steps++
    if (index >= maxSteps) {
      if (sink !== undefined)
        sink(index, EventKind.abort, 0, at, 0)
      throw aborted
    }
    if (sink !== undefined)
      sink(index, kind, node, at, aux)
  }

  /**
   * Add a choice point that resumes at `target`, owned by `node`. A lookaround frame stores the address of its `look`
   * instruction instead, so that the scope of the assertion and the address after its body can be read from it.
   */
  function push(target: number, node: number, kind: number = Frame.resume) {
    if (sp === stack.length) {
      const grown = new Int32Array(stack.length * 2)
      grown.set(stack)
      stack = grown
    }
    stack[sp] = target
    stack[sp + 1] = pos
    stack[sp + 2] = tp
    stack[sp + 3] = steps - 1
    stack[sp + 4] = node
    stack[sp + 5] = kind
    sp += FRAME
  }

  function set(reg: number, value: number) {
    if (tp === trail.length) {
      const grown = new Int32Array(trail.length * 2)
      grown.set(trail)
      trail = grown
    }
    trail[tp] = reg
    trail[tp + 1] = regs[reg]!
    tp += 2
    regs[reg] = value
  }

  function unwind(mark: number) {
    while (tp > mark) {
      tp -= 2
      regs[trail[tp]!] = trail[tp + 1]!
    }
  }

  function optional(scope: number): number {
    for (; scope >= 0; scope = code[scope + 7]!) {
      const reg = code[scope + 2]!
      if (regs[reg]! >= code[scope + 3]! && regs[reg + 1] === pos)
        return FAIL_OPTIONAL
    }
    return 0
  }

  function attempt(start: number): boolean {
    sp = 0
    tp = 0
    pc = 0
    pos = start
    looks.length = 0
    regs.fill(-1, 0, captureWords)
    emit(EventKind.attempt, 0, start, 0)

    for (;;) {
      let failed = false
      switch (code[pc]) {
        case Op.char: {
          const backward = code[pc + 4] === Direction.backward
          let character: number
          if (unicode) {
            character = backward
              ? charBefore(pos)
              : charAt(pos)
          }
          else {
            character = backward
              ? (pos > 0 && pos <= length
                  ? input.charCodeAt(pos - 1)
                  : -1)
              : (pos >= 0 && pos < length
                  ? input.charCodeAt(pos)
                  : -1)
          }
          if (character === code[pc + 2]) {
            const width = character > 0xFFFF
              ? 2
              : 1
            const next = backward
              ? pos - width
              : pos + width
            emit(EventKind.match, code[pc + 1]!, pos, next)
            pos = next
            pc += 5
          }
          else {
            emit(EventKind.fail, code[pc + 1]!, pos, FailReason.mismatch | optional(code[pc + 3]!))
            failed = true
          }
          break
        }
        case Op.set: {
          const node = code[pc + 1]!
          const backward = code[pc + 3] === Direction.backward
          let character: number
          if (unicode) {
            character = backward
              ? charBefore(pos)
              : charAt(pos)
          }
          else {
            character = backward
              ? (pos > 0 && pos <= length
                  ? input.charCodeAt(pos - 1)
                  : -1)
              : (pos >= 0 && pos < length
                  ? input.charCodeAt(pos)
                  : -1)
          }
          const matcher = sets[node]!
          const ascii = matcher.ascii
          const accepted = character < 0
            ? false
            : character < 128 && ascii[4] === 1
              ? (ascii[character >> 5]! & (1 << (character & 31))) !== 0
              : matcher.has(character)
          if (accepted) {
            const width = character > 0xFFFF
              ? 2
              : 1
            const next = backward
              ? pos - width
              : pos + width
            emit(EventKind.match, node, pos, next)
            pos = next
            pc += 4
          }
          else {
            emit(EventKind.fail, node, pos, FailReason.mismatch | optional(code[pc + 2]!))
            failed = true
          }
          break
        }
        case Op.setStrings: {
          const node = code[pc + 1]!
          const { longest } = sets[node]!.strings!
          set(code[pc + 4]!, longest(input, pos, code[pc + 3] === Direction.backward))
          pc += 5
          break
        }
        case Op.setShorter: {
          const node = code[pc + 1]!
          const reg = code[pc + 4]!
          const backward = code[pc + 3] === Direction.backward
          const { hasText } = sets[node]!
          const length = longestAccepted(input, pos, backward, regs[reg]!, unicode, hasText)
          if (length < 0) {
            emit(EventKind.fail, node, pos, FailReason.mismatch | optional(code[pc + 2]!))
            failed = true
            break
          }
          const next = longestAccepted(input, pos, backward, length - 1, unicode, hasText)
          set(reg, next)
          if (next >= 0)
            push(pc, node)
          emit(EventKind.match, node, pos, backward
            ? pos - length
            : pos + length)
          pos += backward
            ? -length
            : length
          pc += 5
          break
        }
        case Op.assert: {
          const node = code[pc + 1]!
          const test = code[pc + 2]!
          const multiline = code[pc + 4] === 1
          const fold = code[pc + 5] === 1
          let holds: boolean
          if (test === Assert.start) {
            holds = pos === 0 || (multiline && isLineTerminator(input.charCodeAt(pos - 1)))
          }
          else if (test === Assert.end) {
            holds = pos === length || (multiline && isLineTerminator(input.charCodeAt(pos)))
          }
          else {
            const before = pos > 0 && isWord(input.charCodeAt(pos - 1), fold)
            const after = pos < length && isWord(input.charCodeAt(pos), fold)
            holds = (before !== after) === (test === Assert.word)
          }
          if (holds) {
            emit(EventKind.match, node, pos, pos)
            pc += 6
          }
          else {
            emit(EventKind.fail, node, pos, FailReason.mismatch | optional(code[pc + 3]!))
            failed = true
          }
          break
        }
        case Op.backref: {
          const node = code[pc + 1]!
          const count = code[pc + 5]!
          let group = 0
          for (let index = 0; index < count; index++) {
            const candidate = code[pc + 6 + index]!
            if (regs[2 * candidate] !== -1) {
              group = candidate
              break
            }
          }
          emit(EventKind.ref, node, pos, group)
          const text = group === 0
            ? ''
            : input.slice(regs[2 * group]!, regs[2 * group + 1]!)
          const backward = code[pc + 3] === Direction.backward
          const from = backward
            ? pos - text.length
            : pos
          if (reference(text, from, code[pc + 4] === 1)) {
            const next = backward
              ? from
              : from + text.length
            emit(EventKind.match, node, pos, next)
            pos = next
            pc += 6 + count
          }
          else {
            emit(EventKind.fail, node, pos, FailReason.mismatch | optional(code[pc + 2]!))
            failed = true
          }
          break
        }
        case Op.split:
          push(code[pc + 2]!, code[pc + 1]!)
          pc += 3
          break
        case Op.jump:
          pc = code[pc + 1]!
          break
        case Op.alt:
          emit(EventKind.alt, code[pc + 1]!, pos, 0)
          pc += 2
          break
        case Op.open:
          set(code[pc + 1]!, pos)
          pc += 2
          break
        case Op.close: {
          const group = code[pc + 2]!
          const entered = regs[code[pc + 3]!]!
          set(2 * group, Math.min(entered, pos))
          set(2 * group + 1, Math.max(entered, pos))
          emit(EventKind.capture, code[pc + 1]!, pos, entered)
          pc += 4
          break
        }
        case Op.look: {
          const node = code[pc + 1]!
          emit(EventKind.look, node, pos, 0)
          looks.push(sp)
          push(pc, node, code[pc + 2]
            ? Frame.lookNegative
            : Frame.lookPositive)
          pc += 5
          break
        }
        case Op.lookEnd: {
          const node = code[pc + 1]!
          const barrier = looks.pop()!
          sp = barrier
          pos = stack[barrier + 1]!
          if (code[pc + 2]) {
            unwind(stack[barrier + 2]!)
            emit(EventKind.fail, node, pos, FailReason.negated | optional(code[stack[barrier]! + 4]!))
            failed = true
          }
          else {
            emit(EventKind.match, node, pos, pos)
            pc += 3
          }
          break
        }
        case Op.repInit:
          set(code[pc + 1]!, 0)
          pc += 2
          break
        case Op.repHead: {
          const count = regs[code[pc + 2]!]!
          const max = code[pc + 4]!
          const exit = code[pc + 6]!
          if (count < code[pc + 3]!) {
            pc += 8
          }
          else if (max !== UNBOUNDED && count >= max) {
            pc = exit
          }
          else if (code[pc + 5]) {
            push(exit, code[pc + 1]!)
            pc += 8
          }
          else {
            push(pc + 8, code[pc + 1]!)
            pc = exit
          }
          break
        }
        case Op.iter: {
          const reg = code[pc + 2]!
          emit(EventKind.iter, code[pc + 1]!, pos, regs[reg]! + 1)
          set(reg + 1, pos)
          for (let group = code[pc + 3]!; group < code[pc + 4]!; group++) {
            if (regs[2 * group] === -1)
              continue
            set(2 * group, -1)
            set(2 * group + 1, -1)
          }
          pc += 5
          break
        }
        case Op.repTail: {
          const reg = code[pc + 2]!
          const count = regs[reg]! + 1
          if (count > code[pc + 3]! && pos === regs[reg + 1]) {
            emit(EventKind.fail, code[pc + 1]!, pos, FailReason.empty)
            failed = true
          }
          else {
            set(reg, Math.min(count, UNBOUNDED))
            pc = code[pc + 4]!
          }
          break
        }
        case Op.exit:
          emit(EventKind.exit, code[pc + 1]!, pos, regs[code[pc + 2]!]!)
          pc += 3
          break
        default:
          emit(EventKind.accept, 0, pos, start)
          return true
      }

      while (failed) {
        if (sp === 0) {
          emit(EventKind.reject, 0, start, 0)
          return false
        }
        sp -= FRAME
        const target = stack[sp]!
        const kind = stack[sp + 5]!
        pos = stack[sp + 1]!
        unwind(stack[sp + 2]!)
        emit(EventKind.backtrack, stack[sp + 4]!, pos, stack[sp + 3]!)
        if (kind === Frame.resume) {
          pc = target
          failed = false
        }
        else {
          looks.pop()
          if (kind === Frame.lookNegative) {
            emit(EventKind.match, stack[sp + 4]!, pos, pos)
            pc = code[target + 3]!
            failed = false
          }
          else {
            emit(EventKind.fail, stack[sp + 4]!, pos, FailReason.mismatch | optional(code[target + 4]!))
          }
        }
      }
    }
  }

  try {
    let start = snap(tracksLastIndex
      ? toStartIndex(requested)
      : 0)
    if (start > length) {
      emit(EventKind.end, 0, length, 0)
      return {
        status: 'no-match',
        captures: null,
        lastIndex: tracksLastIndex ? 0 : requested,
        steps,
      }
    }
    for (;;) {
      if (attempt(start)) {
        const captures = regs.slice(0, captureWords)
        captures[0] = start
        captures[1] = pos
        return {
          status: 'match',
          captures,
          lastIndex: tracksLastIndex ? pos : requested,
          steps,
        }
      }
      if (parsed.flags.sticky || start === length) {
        emit(EventKind.end, 0, start, 0)
        return {
          status: 'no-match',
          captures: null,
          lastIndex: tracksLastIndex ? 0 : requested,
          steps,
        }
      }
      start += characterWidth(charAt(start))
    }
  }
  catch (error) {
    if (error !== aborted)
      throw error
    return {
      status: 'aborted',
      captures: null,
      lastIndex: requested,
      steps,
    }
  }
}

export interface TraceOptions {
  lastIndex?: number
  maxSteps?: number
  /** Events to store. The trace is truncated beyond this, while matching continues up to `maxSteps`. */
  maxEvents?: number
}

/** Run one exec call and record its events. */
export function trace(program: Program, input: string, options: TraceOptions = {}): Trace {
  const recorder = createRecorder(options.maxEvents ?? DEFAULT_MAX_EVENTS)
  const { status } = exec(program, input, { lastIndex: options.lastIndex, maxSteps: options.maxSteps, sink: recorder.sink })
  const { global, sticky } = program.parsed.flags
  return recorder.finish(input, global || sticky
    ? toStartIndex(options.lastIndex ?? 0)
    : 0, status)
}
