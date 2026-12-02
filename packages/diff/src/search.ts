import type { Automaton, Guard } from './automaton'
import type { Fold } from './fold'
import type { IntervalSet } from './intervals'
import type { Partition } from './partition'
import type { SetNode } from './sets'

import { createFold } from './fold'
import { has } from './intervals'
import { createPartition } from './partition'
import { and, leaf, leaves, member, minus, not, or, word } from './sets'

/** What the search found: a witness text, a proof that there is none, or a state budget that ran out. */
export type Outcome
  = | { kind: 'equivalent' }
    | { kind: 'different', text: string, matchedBy: 'before' | 'after' }
    | { kind: 'too-large' }

/** A pattern with the alphabet already resolved against it. */
interface Side {
  automaton: Automaton
  /** One set per transition, with the `i` flag already folded in. */
  resolved: SetNode[]
  /** Per interval, the values this reader steps through: a code point, or one or two code units. */
  readings: number[][]
  first: Uint8Array[]
  second: Uint8Array[]
  /** Per interval, whether its character is a word character as `\b` sees it, and whether it is one when folding case. */
  wordMasks: number[]
  /** The characters `\b` treats as word characters, with and without folding, when the pattern asks for one. */
  words: WordSets | null
  /** Every leaf set the resolved transitions are made of, and the boundaries `\b` needs. */
  sets: IntervalSet[]
  marks: Int32Array
  stamp: number
}

/** The characters `\b` treats as word characters, with and without the `i` flag. */
interface WordSets {
  plain: IntervalSet
  folded: IntervalSet
}

/** Where both patterns are, how they got there, and what came before. */
interface Config {
  a: number[]
  b: number[]
  lineBreak: boolean
  /** Whether the character before the current point is a word character, as `\b` sees it, per side. */
  words: readonly number[]
  initial: boolean
  parent: number
  interval: number
}

/** What the assertions make of the point between two characters. */
interface Context {
  atStart: boolean
  previousLineBreak: boolean
  /** Bit 0 set when the character before the point is a word character, bit 1 when it is one with case folded. */
  previousWord: number
  atEnd: boolean
  nextLineBreak: boolean
  nextWord: number
}

const between: Context = {
  atStart: false,
  previousLineBreak: false,
  previousWord: 0,
  atEnd: false,
  nextLineBreak: false,
  nextWord: 0,
}

/** Search the product of the two automata for the shortest text exactly one of them accepts. */
export function search(before: Automaton, after: Automaton, literals: readonly number[], limit: number): Outcome {
  const first = createSide(before)
  const second = createSide(after)
  const partition = createPartition([first.sets, second.sets], literals, before.unicode || after.unicode)
  measure(first, partition)
  measure(second, partition)

  const start: Config = {
    a: [before.start],
    b: [after.start],
    lineBreak: false,
    words: [0, 0],
    initial: true,
    parent: -1,
    interval: -1,
  }
  const queue: Config[] = [start]
  const seen = new Set([
    keyOf(start),
  ])

  for (let index = 0; index < queue.length; index++) {
    if (queue.length > limit)
      return { kind: 'too-large' }
    const config = queue[index]
    const here = closings(first, config.a, config, 0)
    const there = closings(second, config.b, config, 1)
    const matchesBefore = here.atEnd().includes(before.accept)
    const matchesAfter = there.atEnd().includes(after.accept)
    if (matchesBefore !== matchesAfter) {
      return {
        kind: 'different',
        text: witness(partition, queue, index),
        matchedBy: matchesBefore ? 'before' : 'after',
      }
    }

    for (const interval of partition.order) {
      const a = advance(first, here.at(partition.lineBreak[interval], first.wordMasks[interval]), interval)
      const b = advance(second, there.at(partition.lineBreak[interval], second.wordMasks[interval]), interval)
      if (a.length === 0 && b.length === 0)
        continue
      const next: Config = {
        a,
        b,
        lineBreak: partition.lineBreak[interval],
        words: [first.wordMasks[interval], second.wordMasks[interval]],
        initial: false,
        parent: index,
        interval,
      }
      const key = keyOf(next)
      if (seen.has(key))
        continue
      seen.add(key)
      queue.push(next)
    }
  }
  return { kind: 'equivalent' }
}

/** The alphabet a comparison of two automata reads, cut where either can tell characters apart. */
export function partitionOf(before: Automaton, after: Automaton, literals: readonly number[]): Partition {
  const first = createSide(before)
  const second = createSide(after)
  return createPartition([first.sets, second.sets], literals, before.unicode || after.unicode)
}

function createSide(automaton: Automaton): Side {
  const astral = automaton.sets.some(set => set.length > 0 && set[set.length - 1].hi > 0xFFFF)
  let fold: Fold | null = null
  const resolved = automaton.transitions.map(transition => resolve(transition.set))
  const sets: IntervalSet[] = []
  for (const node of resolved) leaves(node, sets)
  const words = automaton.words
    ? wordSets()
    : null
  if (words)
    sets.push(words.plain, words.folded)
  return {
    automaton,
    resolved,
    readings: [],
    first: [],
    second: [],
    wordMasks: [],
    words,
    sets,
    marks: new Int32Array(automaton.epsilon.length),
    stamp: 0,
  }

  function foldOf(): Fold {
    fold ??= createFold(automaton.unicode, astral)
    return fold
  }

  function wordSets(): WordSets {
    const plain = word()
    return {
      plain,
      folded: automaton.foldsWords
        ? foldOf().close(plain)
        : plain,
    }
  }

  function resolve(node: SetNode): SetNode {
    if (node.kind === 'leaf') {
      if (!node.ignoreCase)
        return node
      return leaf(foldOf().close(node.set), false)
    }
    if (node.kind === 'not')
      return not(resolve(node.child))
    if (node.kind === 'and')
      return and(resolve(node.left), resolve(node.right))
    if (node.kind === 'or')
      return or(resolve(node.left), resolve(node.right))
    return minus(resolve(node.left), resolve(node.right))
  }
}

function measure(side: Side, partition: Partition): void {
  side.readings = side.automaton.unicode
    ? partition.points.map(point => [point])
    : partition.units
  for (const reading of side.readings)
    side.wordMasks.push(wordMask(side, reading))
  for (const node of side.resolved) {
    const one = new Uint8Array(side.readings.length)
    const two = new Uint8Array(side.readings.length)
    for (let index = 0; index < side.readings.length; index++) {
      const reading = side.readings[index]
      one[index] = member(node, reading[0])
        ? 1
        : 0
      two[index] = reading.length > 1 && member(node, reading[1])
        ? 1
        : 0
    }
    side.first.push(one)
    side.second.push(two)
  }
}

function wordMask(side: Side, reading: readonly number[]): number {
  if (reading.length > 1 || !side.words)
    return 0
  const { plain, folded } = side.words
  return (has(plain, reading[0])
    ? 1
    : 0) | (has(folded, reading[0])
    ? 2
    : 0)
}

function keyOf(config: Config): string {
  return `${config.initial ? 1 : 0}${config.lineBreak ? 1 : 0}${config.words[0]}${config.words[1]}|${config.a.join(',')}|${config.b.join(',')}`
}

function witness(partition: Partition, queue: readonly Config[], index: number): string {
  const intervals: number[] = []
  for (let at = index; queue[at].interval >= 0; at = queue[at].parent) intervals.push(queue[at].interval)
  return intervals.reverse().map(interval => String.fromCodePoint(partition.points[interval])).join('')
}

interface Closings {
  /** The closure at a point whose next character belongs to the interval. */
  at: (lineBreak: boolean, nextWord: number) => number[]
  /** The closure at the end of the text. */
  atEnd: () => number[]
}

function closings(side: Side, states: readonly number[], config: Config, which: 0 | 1): Closings {
  const cache = new Map<number, number[]>()
  const opening = { atStart: config.initial, previousLineBreak: config.lineBreak, previousWord: config.words[which] }
  return {
    at(lineBreak, nextWord) {
      const key = (lineBreak ? 4 : 0) | nextWord
      let known = cache.get(key)
      if (!known) {
        known = closure(side, states, {
          ...opening,
          atEnd: false,
          nextLineBreak: lineBreak,
          nextWord,
        })
        cache.set(key, known)
      }
      return known
    },
    atEnd() {
      return closure(side, states, {
        ...opening,
        atEnd: true,
        nextLineBreak: false,
        nextWord: 0,
      })
    },
  }
}

function closure(side: Side, states: readonly number[], context: Context): number[] {
  const { epsilon } = side.automaton
  const marks = side.marks
  const stamp = ++side.stamp
  const stack = [...states]
  const out: number[] = []
  while (stack.length) {
    const state = stack.pop() as number
    if (marks[state] === stamp)
      continue
    marks[state] = stamp
    out.push(state)
    for (const step of epsilon[state]) {
      if (!step.guard || holds(step.guard, context))
        stack.push(step.to)
    }
  }
  return out.sort(ascending)
}

function holds(guard: Guard, context: Context): boolean {
  if (guard.kind === 'start')
    return context.atStart || (guard.multiline && context.previousLineBreak)
  if (guard.kind === 'end')
    return context.atEnd || (guard.multiline && context.nextLineBreak)
  const bit = guard.ignoreCase ? 2 : 1
  const previous = (context.previousWord & bit) !== 0
  const next = (context.nextWord & bit) !== 0
  return (previous !== next) !== guard.negate
}

function advance(side: Side, closed: readonly number[], interval: number): number[] {
  const reading = side.readings[interval]
  const first = step(side, closed, interval, 0)
  if (reading.length < 2)
    return first
  return step(side, closure(side, first, between), interval, 1)
}

function step(side: Side, states: readonly number[], interval: number, unit: number): number[] {
  const masks = unit === 0
    ? side.first
    : side.second
  const marks = side.marks
  const stamp = ++side.stamp
  const { outgoing, transitions } = side.automaton
  const out: number[] = []
  for (const state of states) {
    for (const id of outgoing[state]) {
      if (!masks[id][interval])
        continue
      const to = transitions[id].to
      if (marks[to] === stamp)
        continue
      marks[to] = stamp
      out.push(to)
    }
  }
  return out.sort(ascending)
}

function ascending(a: number, b: number): number {
  return a - b
}
