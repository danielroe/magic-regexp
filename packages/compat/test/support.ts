import type { Feature } from '@magic-regexp/engine'
import type { CompatReport, FeatureCompat } from '../src'

import { expect } from 'vitest'

export function entryFor(report: CompatReport, feature: Feature): FeatureCompat {
  const entry = report.features.find(entry => entry.feature === feature)
  expect(entry, `${feature} is missing`).toBeDefined()
  return entry!
}
