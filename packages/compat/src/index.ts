import type { Feature, ParsedRegExp } from '@magic-regexp/engine'
import type { CompatOptions, CompatReport, CompatTarget, FeatureCompat, UnsupportedFeature } from './types'

import { featureSupport } from './data'
import { findEngineBugs } from './engine-bugs'
import { nodesByFeature } from './nodes'
import { unsupportedReason } from './target'

export type {
  Baseline,
  BaselineStatus,
  BaselineTarget,
  Browser,
  BrowsersTarget,
  CompatOptions,
  CompatReport,
  CompatTarget,
  EngineBug,
  EngineBugId,
  EsEdition,
  EsTarget,
  FeatureCompat,
  FeatureSupport,
  UnsupportedFeature,
} from './types'

const defaultTarget: CompatTarget = { baseline: 'widely' }

/**
 * Reports what every feature of `parsed` needs: the edition that introduced it, its Baseline status and the first version
 * of each browser that supports it. `unsupported` holds the entries `options.target` does not support, and `engineBugs`
 * the known native bugs the pattern can trigger.
 */
export function compat(parsed: ParsedRegExp, options: CompatOptions = {}): CompatReport {
  const target = options.target ?? defaultTarget
  const nodes = nodesByFeature(parsed)
  const features: FeatureCompat[] = []
  const unsupported: UnsupportedFeature[] = []

  for (const feature of Object.keys(featureSupport) as Feature[]) {
    if (!parsed.features.has(feature))
      continue
    const support = featureSupport[feature]
    const entry: FeatureCompat = {
      feature,
      nodes: nodes.get(feature)!,
      es: support.es,
      baseline: { ...support.baseline },
      browsers: { ...support.browsers },
    }
    features.push(entry)
    const reason = unsupportedReason(entry, target)
    if (reason !== null)
      unsupported.push({ ...entry, reason })
  }

  return {
    features,
    unsupported,
    engineBugs: findEngineBugs(parsed),
  }
}
