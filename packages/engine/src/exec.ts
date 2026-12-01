import type { Program } from './compile'
import type { EventSink, ExecStatus, Trace } from './trace'

import { DEFAULT_MAX_EVENTS, DEFAULT_MAX_STEPS } from './budgets'
import { Op, UNBOUNDED } from './compile'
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

const FRAME = 5
const aborted = Symbol('aborted')

/** The index `RegExp.prototype.exec` reads from a `lastIndex` value: an integer, with `NaN` and negative values read as 0. */
export function toStartIndex(lastIndex: number): number {
  return Math.max(Math.trunc(lastIndex) || 0, 0)
}

/** Run one `RegExp.prototype.exec` call against `input`. */
export function exec(program: Program, input: string, options: ExecOptions = {}): ExecResult {
  const { code, parsed, sets } = program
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
  let steps = 0
  let sp = 0
  let tp = 0
  let pc = 0
  let pos = 0

  function emit(kind: number, node: number, at: number, aux: number) {
    const index = steps++
    if (index >= maxSteps) {
      sink?.(index, EventKind.abort, 0, at, 0)
      throw aborted
    }
    sink?.(index, kind, node, at, aux)
  }

  function push(target: number, node: number) {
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

  function optional(scope: number): number {
    for (; scope !== -1; scope = code[scope + 7]!) {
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
    regs.fill(-1, 0, captureWords)
    emit(EventKind.attempt, 0, start, 0)

    for (;;) {
      let failed = false
      switch (code[pc]) {
        case Op.char:
          if (pos < length && input.charCodeAt(pos) === code[pc + 2]) {
            emit(EventKind.match, code[pc + 1]!, pos, pos + 1)
            pos++
            pc += 4
          }
          else {
            emit(EventKind.fail, code[pc + 1]!, pos, FailReason.mismatch | optional(code[pc + 3]!))
            failed = true
          }
          break
        case Op.set: {
          const node = code[pc + 1]!
          if (pos < length && sets[node]!.has(input.charCodeAt(pos))) {
            emit(EventKind.match, node, pos, pos + 1)
            pos++
            pc += 3
          }
          else {
            emit(EventKind.fail, node, pos, FailReason.mismatch | optional(code[pc + 2]!))
            failed = true
          }
          break
        }
        case Op.backref: {
          const node = code[pc + 1]!
          const count = code[pc + 3]!
          let group = 0
          for (let index = 0; index < count; index++) {
            const candidate = code[pc + 4 + index]!
            if (regs[2 * candidate] !== -1) {
              group = candidate
              break
            }
          }
          emit(EventKind.ref, node, pos, group)
          const text = group === 0
            ? ''
            : input.slice(regs[2 * group]!, regs[2 * group + 1]!)
          if (input.startsWith(text, pos)) {
            emit(EventKind.match, node, pos, pos + text.length)
            pos += text.length
            pc += 4 + count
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
          const start = regs[code[pc + 3]!]!
          set(2 * group, start)
          set(2 * group + 1, pos)
          emit(EventKind.capture, code[pc + 1]!, pos, start)
          pc += 4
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

      if (failed) {
        if (sp === 0) {
          emit(EventKind.reject, 0, start, 0)
          return false
        }
        sp -= FRAME
        pc = stack[sp]!
        pos = stack[sp + 1]!
        const mark = stack[sp + 2]!
        while (tp > mark) {
          tp -= 2
          regs[trail[tp]!] = trail[tp + 1]!
        }
        emit(EventKind.backtrack, stack[sp + 4]!, pos, stack[sp + 3]!)
      }
    }
  }

  try {
    let start = tracksLastIndex
      ? toStartIndex(requested)
      : 0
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
      start++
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
