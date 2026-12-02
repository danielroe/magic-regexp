import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Explanation, Step } from '../src'

import { expect } from 'vitest'

/** Every step of an explanation, parents before their children. */
export function flattenSteps(steps: readonly Step[]): Step[] {
  return steps.flatMap(step => [
    step,
    ...flattenSteps(step.children),
  ])
}

/**
 * Assert what every explanation promises: valid links to nodes, every offset of the source
 * covered, no empty text and no dashes.
 */
export function checkExplanation(parsed: ParsedRegExp, explanation: Explanation): void {
  const { source } = parsed
  const covered = new Set<number>()
  const texts: string[] = []
  const mark = (start: number, end: number) => {
    for (let offset = start; offset < end; offset++)
      covered.add(offset)
  }

  for (const step of flattenSteps(explanation.steps)) {
    const node = parsed.nodes[step.node]
    expect(node, `unknown node ${step.node}`).toBeDefined()
    expect(step.start, `start of node ${step.node}`).toBe(node!.start)
    if (node!.type === 'Character')
      expect(step.end, `end of node ${step.node}`).toBeGreaterThanOrEqual(node!.end)
    else
      expect(step.end, `end of node ${step.node}`).toBe(node!.end)
    expect(step.text.length).toBeGreaterThan(0)
    mark(step.start, step.end)
    for (const segment of step.text) {
      if (typeof segment === 'string') {
        expect(segment, `empty text in node ${step.node}`).not.toBe('')
        texts.push(segment)
        continue
      }
      const node = parsed.nodes[segment.node]
      expect(node, `unknown reference ${segment.node}`).toBeDefined()
      expect([segment.start, segment.end], `range of reference ${segment.text}`).toEqual([node!.start, node!.end])
      expect(segment.text).not.toBe('')
      mark(segment.start, segment.end)
      texts.push(segment.text)
    }
  }

  for (let offset = 0; offset < source.length; offset++)
    expect(covered.has(offset), `offset ${offset} of ${JSON.stringify(source)}`).toBe(true)
  for (const text of [...texts, explanation.flags ?? ''])
    expect(text).not.toMatch(/[\u2013\u2014]/)
}
