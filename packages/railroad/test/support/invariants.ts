import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Diagram } from '../../src'

import { expect } from 'vitest'

import { pathNumbers } from './svg'

const ATOM = new Set([
  'Character',
  'CharacterClass',
  'CharacterClassEscape',
  'CharacterSet',
  'ExpressionCharacterClass',
  'Backreference',
])

/** The node ids of every atom that a box has to cover. */
export function atoms(parsed: ParsedRegExp): number[] {
  const ids: number[] = []
  for (const node of parsed.nodes) {
    if (node.type !== 'Alternative')
      continue
    for (const element of node.elements) {
      const atom = element.type === 'Quantifier'
        ? element.element
        : element
      if (atom.type === 'Assertion' && (atom.kind === 'lookahead' || atom.kind === 'lookbehind'))
        continue
      if (ATOM.has(atom.type) || atom.type === 'Assertion')
        ids.push(parsed.ids.get(atom)!)
    }
  }
  return ids
}

function overlaps(first: { x: number, y: number, width: number, height: number }, second: { x: number, y: number, width: number, height: number }): boolean {
  return first.x < second.x + second.width
    && second.x < first.x + first.width
    && first.y < second.y + second.height
    && second.y < first.y + first.height
}

/** Assert the invariants every diagram has to hold. */
export function checkDiagram(diagram: Diagram, parsed: ParsedRegExp): void {
  const { width, height } = diagram
  expect(width).toBeGreaterThan(0)
  expect(height).toBeGreaterThan(0)

  for (const box of diagram.boxes) {
    const label = `${box.kind} ${JSON.stringify(box.label)}`
    expect(box.x, label).toBeGreaterThanOrEqual(0)
    expect(box.y, label).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, label).toBeLessThanOrEqual(width)
    expect(box.y + box.height, label).toBeLessThanOrEqual(height)
  }

  for (const frame of diagram.frames) {
    const label = `${frame.kind} ${JSON.stringify(frame.label)}`
    expect(frame.x, label).toBeGreaterThanOrEqual(0)
    expect(frame.y, label).toBeGreaterThanOrEqual(0)
    expect(frame.x + frame.width, label).toBeLessThanOrEqual(width)
    expect(frame.y + frame.height, label).toBeLessThanOrEqual(height)
    expect(frame.start, label).toBe(parsed.nodes[frame.node]!.start)
    expect(frame.end, label).toBe(parsed.nodes[frame.node]!.end)
  }

  for (const loop of diagram.loops) {
    const label = `${loop.kind} ${JSON.stringify(loop.label)}`
    expect(loop.x, label).toBeGreaterThanOrEqual(0)
    expect(loop.y, label).toBeGreaterThanOrEqual(0)
    expect(loop.x + loop.width, label).toBeLessThanOrEqual(width)
    expect(loop.y + loop.height, label).toBeLessThanOrEqual(height)
    expect(loop.kind, label).toBe('quantifier')
    expect(loop.start, label).toBe(parsed.nodes[loop.node]!.start)
    expect(loop.end, label).toBe(parsed.nodes[loop.node]!.end)
  }

  for (let first = 0; first < diagram.boxes.length; first++) {
    for (let second = first + 1; second < diagram.boxes.length; second++) {
      const one = diagram.boxes[first]!
      const other = diagram.boxes[second]!
      expect(overlaps(one, other), `${JSON.stringify(one.label)} overlaps ${JSON.stringify(other.label)}`).toBe(false)
    }
  }

  for (const id of atoms(parsed))
    expect(diagram.boxes.filter(box => box.nodes.includes(id)), `atom ${id} is covered once`).toHaveLength(1)

  for (const path of diagram.paths) {
    expect(path.d.startsWith('M '), path.d).toBe(true)
    const { xs, ys } = pathNumbers(path.d)
    const label = `${path.kind} path ${JSON.stringify(path.d)}`
    for (const x of xs) {
      expect(x, label).toBeGreaterThanOrEqual(0)
      expect(x, label).toBeLessThanOrEqual(width)
    }
    for (const y of ys) {
      expect(y, label).toBeGreaterThanOrEqual(0)
      expect(y, label).toBeLessThanOrEqual(height)
    }
  }

  expect(diagram.entry.x).toBeGreaterThanOrEqual(0)
  expect(diagram.entry.y).toBeGreaterThanOrEqual(0)
  expect(diagram.exit.x).toBeLessThanOrEqual(width)
  expect(diagram.exit.y).toBeLessThanOrEqual(height)
}
