import type { ParsedRegExp } from '@magic-regexp/engine'
import type { RedosReport } from '../src/index'

import { parse } from '@magic-regexp/engine'
import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { analyse } from '../src/index'

const runs = Number(process.env.TOOLING_FUZZ_RUNS ?? 300)
const seed = 20260101

/** The reason with the quoted parts blanked, so a period inside a quote does not look like a second sentence. */
function sentence(reason: string): string {
  return reason.replace(/`[^`]*`/g, '`x`')
}

function checkReport(parsed: ParsedRegExp, report: RedosReport): void {
  if (!report.unsafe) {
    expect(report).toEqual({ unsafe: false })
    return
  }

  expect(parsed.nodes[report.node]).toBeDefined()
  expect(['exponential', 'polynomial']).toContain(report.growth)
  expect(['backtracking', 'retries']).toContain(report.cause)
  if (report.growth === 'polynomial') {
    expect(report.degree).toBeGreaterThanOrEqual(2)
  }
  else {
    expect('degree' in report
      ? report.degree
      : undefined).toBeUndefined()
  }

  expect(sentence(report.reason)).toMatch(/^[^.!?]*\.$/)
  for (const match of report.reason.matchAll(/`([^`]*)`/g))
    expect(parsed.source).toContain(match[1])

  expect(report.short.text.length).toBeGreaterThan(0)
  expect(report.short.text.length).toBeLessThanOrEqual(16)
  expect(report.long.text.length).toBeGreaterThan(report.short.text.length)
  expect(report.long.text.length).toBeLessThanOrEqual(64)
  expect(report.short.steps).toBeGreaterThan(0)
  expect(report.short.stepsByPosition.reduce((sum, count) => sum + count, 0)).toBe(report.short.steps)
  expect(report.long.aborted || report.long.steps >= 10 * report.short.steps).toBe(true)
}

describe('property', () => {
  it('never throws and keeps every invariant', () => {
    let unsafe = 0
    let backtracking = 0
    let retries = 0
    const started = performance.now()
    fc.assert(
      fc.property(regexpArbitrary(), ({ source, flags }) => {
        const parsed = parse(source, flags)
        const report = analyse(parsed)
        checkReport(parsed, report)
        if (report.unsafe) {
          unsafe++
          if (report.cause === 'backtracking')
            backtracking++
          else
            retries++
        }
        expect(analyse(parsed)).toEqual(report)
      }),
      { numRuns: runs, seed },
    )
    const elapsed = performance.now() - started
    // eslint-disable-next-line no-console
    console.log(`${runs} runs in ${Math.round(elapsed)}ms (${(elapsed / runs).toFixed(2)}ms per pattern), ${unsafe} unsafe (${(100 * unsafe / runs).toFixed(1)}%): ${backtracking} backtracking, ${retries} retries`)
  })

  it('never reports a pattern built to be linear', () => {
    let unsafe = 0
    const started = performance.now()
    fc.assert(
      fc.property(regexpArbitrary({ safe: true }), ({ source, flags }) => {
        const parsed = parse(source, flags)
        const report = analyse(parsed)
        if (report.unsafe)
          unsafe++
        expect(report).toEqual({ unsafe: false })
      }),
      { numRuns: runs, seed },
    )
    const elapsed = performance.now() - started
    // eslint-disable-next-line no-console
    console.log(`${runs} safe runs in ${Math.round(elapsed)}ms (${(elapsed / runs).toFixed(2)}ms per pattern), ${unsafe} unsafe`)
  })
})
