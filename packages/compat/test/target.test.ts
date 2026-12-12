import type { FeatureCompat, FeatureSupport } from '../src'

import { describe, expect, it } from 'vitest'
import { compareVersions, unsupportedReason } from '../src/target'

const base: FeatureSupport = {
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
}

function entry(overrides: Partial<FeatureCompat> = {}): FeatureCompat {
  return {
    feature: 'lookbehind',
    nodes: [],
    ...base,
    ...overrides,
  }
}

describe('compareVersions', () => {
  it('orders dotted versions by their parts', () => {
    expect(compareVersions('16.4', '16.3')).toBe(1)
    expect(compareVersions('16.3', '16.4')).toBe(-1)
    expect(compareVersions('16.4', '16.4')).toBe(0)
    expect(compareVersions('16.4', '16')).toBe(1)
    expect(compareVersions('16', '16.4')).toBe(-1)
    expect(compareVersions('15', '16.4')).toBe(-1)
    expect(compareVersions('0.10.0', '16')).toBe(-1)
    expect(compareVersions('16', '16.0.0')).toBe(0)
    expect(compareVersions('16.0.0', '16')).toBe(0)
  })
})

describe('unsupportedReason for a Baseline target', () => {
  it('accepts widely available features for both levels', () => {
    expect(unsupportedReason(entry(), { baseline: 'widely' })).toBeNull()
    expect(unsupportedReason(entry(), { baseline: 'newly' })).toBeNull()
  })

  it('rejects newly available features for the widely available target', () => {
    const newly = entry({
      baseline: { status: 'newly', date: '2025-09-15' },
    })
    expect(unsupportedReason(newly, { baseline: 'newly' })).toBeNull()
    expect(unsupportedReason(newly, { baseline: 'widely' })).toBe('Lookbehind is newly available, since September 2025.')
  })

  it('names a newly available feature without a date', () => {
    expect(unsupportedReason(entry({
      baseline: { status: 'newly', date: null },
    }), { baseline: 'widely' }))
      .toBe('Lookbehind is newly available.')
  })

  it('rejects a feature that not every Baseline browser supports', () => {
    const limited = entry({
      baseline: { status: 'limited', date: null },
    })
    expect(unsupportedReason(limited, { baseline: 'widely' })).toBe('Lookbehind is not supported in all browsers.')
    expect(unsupportedReason(limited, { baseline: 'newly' })).toBe('Lookbehind is not supported in all browsers.')
    expect(unsupportedReason(entry({
      feature: 'modifiers',
      baseline: { status: 'limited', date: null },
    }), { baseline: 'widely' }))
      .toBe('Modifier groups are not supported in all browsers.')
  })
})

describe('unsupportedReason for an edition target', () => {
  it('accepts a feature from the target edition or earlier', () => {
    expect(unsupportedReason(entry(), { es: 'ES2018' })).toBeNull()
    expect(unsupportedReason(entry(), { es: 'ES2025' })).toBeNull()
    expect(unsupportedReason(entry({ es: 'ES3' }), { es: 'ES2018' })).toBeNull()
  })

  it('rejects a feature from a later edition', () => {
    expect(unsupportedReason(entry({ es: 'ES2024' }), { es: 'ES2018' })).toBe('Lookbehind needs ES2024 or later.')
    expect(unsupportedReason(entry({ feature: 'modifiers', es: 'ES2025' }), { es: 'ES3' })).toBe('Modifier groups need ES2025 or later.')
  })
})

describe('unsupportedReason for a browser target', () => {
  it('accepts a browser at or above the first supporting version', () => {
    expect(unsupportedReason(entry(), {
      browsers: { safari: '16.4' },
    })).toBeNull()
    expect(unsupportedReason(entry(), {
      browsers: { safari: '17' },
    })).toBeNull()
    expect(unsupportedReason(entry(), {
      browsers: { chrome: '62', safari: '16.4' },
    })).toBeNull()
    expect(unsupportedReason(entry(), {
      browsers: { node: '8.10.0' },
    })).toBeNull()
    expect(unsupportedReason(entry(), { browsers: {} })).toBeNull()
  })

  it('rejects a browser below the first supporting version, one sentence each', () => {
    expect(unsupportedReason(entry(), {
      browsers: { safari: '16.3' },
    })).toBe('Lookbehind needs Safari 16.4 or later.')
    expect(unsupportedReason(entry(), {
      browsers: { node: '8.9' },
    })).toBe('Lookbehind needs Node 8.10.0 or later.')
    expect(unsupportedReason(entry(), {
      browsers: { chrome: '1', safari: '16.3' },
    }))
      .toBe('Lookbehind needs Chrome 62 or later. Lookbehind needs Safari 16.4 or later.')
  })

  it('skips a browser whose target version is undefined', () => {
    expect(unsupportedReason(entry(), {
      browsers: { safari: undefined },
    })).toBeNull()
    expect(unsupportedReason(entry(), {
      browsers: { chrome: '1', safari: undefined },
    })).toBe('Lookbehind needs Chrome 62 or later.')
  })

  it('names a browser that has no support at all', () => {
    const missing = entry({
      browsers: { ...base.browsers, safari: null },
    })
    expect(unsupportedReason(missing, {
      browsers: { safari: '17' },
    })).toBe('Lookbehind is not supported in Safari.')
    expect(unsupportedReason(entry({
      feature: 'modifiers',
      browsers: { ...base.browsers, firefox: null },
    }), {
      browsers: { firefox: '132' },
    }))
      .toBe('Modifier groups are not supported in Firefox.')
  })
})
