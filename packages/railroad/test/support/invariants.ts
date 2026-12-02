import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Diagram } from '../../src'

import { expect } from 'vitest'

import { LABEL_BAND } from '../../src/layout'
import { pathNumbers, polyline } from './svg'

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

function inside(box: { x: number, y: number, width: number, height: number }, point: { x: number, y: number }): boolean {
  return point.x > box.x && point.x < box.x + box.width
    && point.y > box.y && point.y < box.y + box.height
}

function crossing(from: { x: number, y: number }, to: { x: number, y: number }, border: readonly [{ x: number, y: number }, { x: number, y: number }]): { x: number, y: number } | undefined {
  const [start, end] = border
  const denominator = (to.x - from.x) * (end.y - start.y) - (to.y - from.y) * (end.x - start.x)
  if (denominator === 0)
    return undefined
  const t = ((start.x - from.x) * (end.y - start.y) - (start.y - from.y) * (end.x - start.x)) / denominator
  const u = ((start.x - from.x) * (to.y - from.y) - (start.y - from.y) * (to.x - from.x)) / denominator
  if (t < 0 || t > 1 || u < 0 || u > 1)
    return undefined
  return { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) }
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

  for (const node of parsed.nodes) {
    if (node.type !== 'Quantifier')
      continue
    const id = parsed.ids.get(node)!
    const labelled = node.min !== 1 || node.max !== 1
    expect(diagram.loops.filter(loop => loop.node === id), `quantifier ${id} carries a label`).toHaveLength(labelled ? 1 : 0)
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

  const lines = diagram.paths.map(path => ({
    d: path.d,
    points: polyline(path.d),
  }))

  for (const frame of diagram.frames) {
    const name = `frame ${frame.kind} ${JSON.stringify(frame.label)}`
    const band = {
      x: frame.x,
      y: frame.y,
      width: frame.width,
      height: LABEL_BAND,
    }
    const top = [
      { x: frame.x, y: frame.y },
      { x: frame.x + frame.width, y: frame.y },
    ] as const
    const bottom = [
      { x: frame.x, y: frame.y + frame.height },
      { x: frame.x + frame.width, y: frame.y + frame.height },
    ] as const
    const sides = [
      [
        { x: frame.x, y: frame.y },
        { x: frame.x, y: frame.y + frame.height },
      ],
      [
        { x: frame.x + frame.width, y: frame.y },
        { x: frame.x + frame.width, y: frame.y + frame.height },
      ],
    ] as const
    for (const line of lines) {
      for (const point of line.points)
        expect(inside(band, point), `${name} label crossed by ${line.d}`).toBe(false)
      for (let index = 1; index < line.points.length; index++) {
        const from = line.points[index - 1]!
        const to = line.points[index]!
        expect(crossing(from, to, top), `${name} top crossed by ${line.d}`).toBeUndefined()
        expect(crossing(from, to, bottom), `${name} bottom crossed by ${line.d}`).toBeUndefined()
        for (const side of sides) {
          const point = crossing(from, to, side)
          if (point)
            expect(Math.abs(point.y - frame.rail), `${name} side crossed off the rail by ${line.d}`).toBeLessThanOrEqual(1)
        }
      }
    }
  }

  for (const loop of diagram.loops) {
    const band = {
      x: loop.x,
      y: loop.y,
      width: loop.width,
      height: LABEL_BAND,
    }
    for (const line of lines) {
      for (const point of line.points)
        expect(inside(band, point), `loop ${JSON.stringify(loop.label)} label crossed by ${line.d}`).toBe(false)
    }
  }

  expect(diagram.entry.x).toBeGreaterThanOrEqual(0)
  expect(diagram.entry.y).toBeGreaterThanOrEqual(0)
  expect(diagram.exit.x).toBeLessThanOrEqual(width)
  expect(diagram.exit.y).toBeLessThanOrEqual(height)
}
