import type { IntervalSet } from './intervals'

import { at, has, span } from './intervals'

/** One character set as the boolean combination of the sets a class is written from. */
export type SetNode
  = | { kind: 'leaf', set: IntervalSet, ignoreCase: boolean }
    | { kind: 'not', child: SetNode }
    | { kind: 'and' | 'or' | 'minus', left: SetNode, right: SetNode }

/** The code units `\b` and the `m` flag call a line terminator, and `.` skips without `s`. */
export const lineTerminators: IntervalSet = [
  at(0x0A),
  at(0x0D),
  at(0x2028),
  at(0x2029),
]

/** The set a character or a range stands for. */
export function leaf(set: IntervalSet, ignoreCase: boolean): SetNode {
  return { kind: 'leaf', set, ignoreCase }
}

/** The complement of a set. */
export function not(child: SetNode): SetNode {
  return { kind: 'not', child }
}

/** The intersection of two sets. */
export function and(left: SetNode, right: SetNode): SetNode {
  return { kind: 'and', left, right }
}

/** The union of two sets. */
export function or(left: SetNode, right: SetNode): SetNode {
  return { kind: 'or', left, right }
}

/** The elements of `left` that are not in `right`. */
export function minus(left: SetNode, right: SetNode): SetNode {
  return { kind: 'minus', left, right }
}

/** Whether `codePoint` belongs to the set. */
export function member(node: SetNode, codePoint: number): boolean {
  switch (node.kind) {
    case 'leaf':
      return has(node.set, codePoint)
    case 'not':
      return !member(node.child, codePoint)
    case 'and':
      return member(node.left, codePoint) && member(node.right, codePoint)
    case 'minus':
      return member(node.left, codePoint) && !member(node.right, codePoint)
    case 'or':
      return member(node.left, codePoint) || member(node.right, codePoint)
  }
}

/** Every leaf set of the node, for the alphabet partition. */
export function leaves(node: SetNode, out: IntervalSet[]): IntervalSet[] {
  switch (node.kind) {
    case 'leaf':
      out.push(node.set)
      break
    case 'not':
      leaves(node.child, out)
      break
    case 'and':
    case 'or':
    case 'minus':
      leaves(node.left, out)
      leaves(node.right, out)
      break
  }
  return out
}

/** The set of every code unit or code point a pattern can read. */
export function all(max: number): IntervalSet {
  return span(0, max)
}

/** The digits `\d` matches. */
export function digits(): IntervalSet {
  return span(0x30, 0x39)
}

/** The letters, digits and underscore `\w` matches. */
export function word(): IntervalSet {
  return [
    at(0x30, 0x39),
    at(0x41, 0x5A),
    at(0x5F),
    at(0x61, 0x7A),
  ]
}

/** The whitespace `\s` matches. */
export function space(): IntervalSet {
  return [
    at(0x09),
    at(0x0A),
    at(0x0B),
    at(0x0C),
    at(0x0D),
    at(0x20),
    at(0xA0),
    at(0x1680),
    at(0x2000, 0x200A),
    at(0x2028),
    at(0x2029),
    at(0x202F),
    at(0x205F),
    at(0x3000),
    at(0xFEFF),
  ]
}
