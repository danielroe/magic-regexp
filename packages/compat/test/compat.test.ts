import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { compat } from '../src'
import { entryFor } from './support'

describe('lookbehind', () => {
  it('reports the edition that introduced it and the Safari version', () => {
    const report = compat(parse('(?<=a)b'))
    expect(entryFor(report, 'lookbehind')).toMatchObject({
      es: 'ES2018',
      nodes: [2],
      baseline: { status: 'widely', date: '2023-03-27' },
      browsers: {
        chrome: '62',
        firefox: '78',
        safari: '16.4',
        safariIos: '16.4',
        node: '8.10.0',
      },
    })
    expect(report.unsupported).toEqual([])
  })

  it('is unsupported before Safari 16.4 and supported from 16.4', () => {
    expect(compat(parse('(?<=a)b'), {
      target: {
        browsers: { safari: '16.3' },
      },
    }).unsupported).toEqual([
      {
        feature: 'lookbehind',
        nodes: [2],
        es: 'ES2018',
        baseline: { status: 'widely', date: '2023-03-27' },
        browsers: {
          chrome: '62',
          edge: '79',
          firefox: '78',
          safari: '16.4',
          safariIos: '16.4',
          node: '8.10.0',
        },
        reason: 'Lookbehind needs Safari 16.4 or later.',
      },
    ])
    expect(compat(parse('(?<=a)b'), {
      target: {
        browsers: { safari: '16.4' },
      },
    }).unsupported).toEqual([])
  })
})

describe('the v flag', () => {
  const report = compat(parse('[\\p{L}--[a-z]]', 'v'))

  it('reports the flag, set operations and properties with their editions and Baseline status', () => {
    expect(entryFor(report, 'flag-v')).toMatchObject({
      es: 'ES2024',
      baseline: { status: 'widely', date: '2023-09-18' },
      nodes: [],
    })
    expect(entryFor(report, 'class-set-operation')).toMatchObject({
      es: 'ES2024',
      nodes: [2],
      baseline: { status: 'widely', date: '2023-09-18' },
      browsers: {
        chrome: '112',
        firefox: '116',
        safari: '17',
        node: '20.0.0',
      },
    })
    expect(entryFor(report, 'class-nested')).toMatchObject({
      es: 'ES2024',
      nodes: [5],
    })
    expect(entryFor(report, 'property')).toMatchObject({
      es: 'ES2018',
      nodes: [4],
      baseline: { status: 'widely', date: '2020-07-28' },
      browsers: { chrome: '64', safari: '11.1', node: '10.0.0' },
    })
    expect(report.unsupported).toEqual([])
  })

  it('is unsupported for a target before ES2024', () => {
    expect(compat(parse('[\\p{L}--[a-z]]', 'v'), {
      target: { es: 'ES2018' },
    }).unsupported.map(entry => entry.reason)).toEqual([
      'Nested character classes need ES2024 or later.',
      'Set operations in character classes need ES2024 or later.',
      'The `v` flag needs ES2024 or later.',
    ])
  })
})

describe('modifier groups', () => {
  const report = compat(parse('(?i:a)b'))

  it('reports the edition and the Baseline status', () => {
    expect(entryFor(report, 'modifiers')).toMatchObject({
      es: 'ES2025',
      nodes: [2],
      baseline: { status: 'newly', date: '2025-09-15' },
      browsers: {
        chrome: '125',
        firefox: '132',
        safari: '26',
        node: '23.0.0',
      },
    })
  })

  it('is unsupported for the widely available target and supported for the newly available one', () => {
    expect(report.unsupported.map(entry => entry.reason)).toEqual(['Modifier groups are newly available, since September 2025.'])
    expect(compat(parse('(?i:a)b'), {
      target: { baseline: 'newly' },
    }).unsupported).toEqual([])
  })

  it('reports the modifier-leak bug with the V8 version that fixed it', () => {
    expect(report.engineBugs).toEqual([
      {
        id: 'modifier-flag-leak',
        engine: 'V8',
        fixedIn: '15.4',
        chrome: '154',
        node: '27',
        nodes: [2],
        summary: 'Modifier flags can reach atoms outside their group, so a match can differ.',
      },
    ])
  })
})

describe('duplicate named groups', () => {
  it('reports both groups as ES2025', () => {
    const report = compat(parse('(?<y>a)|(?<y>b)'))
    expect(entryFor(report, 'duplicate-named-capture')).toMatchObject({
      es: 'ES2025',
      nodes: [2, 6],
      baseline: { status: 'newly', date: '2024-08-06' },
    })
    expect(report.unsupported.map(entry => entry.reason)).toEqual(['Duplicate named groups are newly available, since August 2024.'])
    expect(entryFor(compat(parse('(?<x>a)(?<y>b)|(?<x>c)(?<y>d)')), 'duplicate-named-capture').nodes).toEqual([2, 5, 9, 12])
  })
})

describe('strings in character classes', () => {
  it('reports both string properties and string disjunctions as ES2024', () => {
    const report = compat(parse('[\\p{RGI_Emoji}\\q{ab}]', 'v'))
    expect(entryFor(report, 'class-string')).toMatchObject({
      es: 'ES2024',
      nodes: [3, 4],
      baseline: { status: 'widely', date: '2023-09-18' },
      browsers: { chrome: '112', safari: '17', node: '20.0.0' },
    })
  })
})

describe('a pattern with nothing recent in it', () => {
  it('reports nothing unsupported for any target and no engine bug', () => {
    for (const target of [
      { baseline: 'widely' },
      { baseline: 'newly' },
      { es: 'ES3' },
      {
        browsers: { safari: '1', node: '0.10.0' },
      },
    ] as const)
      expect(compat(parse('a+b'), { target }).unsupported).toEqual([])
    expect(compat(parse('a+b')).engineBugs).toEqual([])
  })
})

describe('a negated word boundary under u', () => {
  it('reports the surrogate-pair search bug', () => {
    expect(compat(parse('\\B', 'u')).engineBugs.map(bug => bug.id)).toEqual(['unicode-search-in-surrogate-pair'])
  })

  it('reports nothing without unicode mode', () => {
    expect(compat(parse('\\B')).engineBugs).toEqual([])
  })
})

describe('repeated reports', () => {
  it('keeps the support table out of reach of a caller', () => {
    const target = {
      browsers: { safari: '16.3' },
    }
    const first = entryFor(compat(parse('(?<=a)b'), { target }), 'lookbehind')
    first.browsers.safari = '1'
    first.baseline.status = 'limited'
    const second = entryFor(compat(parse('(?<=a)b'), { target }), 'lookbehind')
    expect(second.browsers.safari).toBe('16.4')
    expect(second.baseline.status).toBe('widely')
    expect(compat(parse('(?<=a)b'), { target }).unsupported.map(entry => entry.reason)).toEqual([
      'Lookbehind needs Safari 16.4 or later.',
    ])
  })
})
