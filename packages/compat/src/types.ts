import type { Feature } from '@magic-regexp/engine'

/** An ECMAScript edition. */
export type EsEdition
  = | 'ES3'
    | 'ES5'
    | 'ES2015'
    | 'ES2016'
    | 'ES2017'
    | 'ES2018'
    | 'ES2019'
    | 'ES2020'
    | 'ES2021'
    | 'ES2022'
    | 'ES2023'
    | 'ES2024'
    | 'ES2025'

/** A Baseline browser. Safari on iOS is listed separately from Safari on macOS. */
export type Browser = 'chrome' | 'edge' | 'firefox' | 'safari' | 'safariIos' | 'node'

/** The Baseline status of a feature. */
export type BaselineStatus = 'widely' | 'newly' | 'limited'

export interface Baseline {
  status: BaselineStatus
  /** The ISO date the feature became newly available, or `null` when it is not supported in every Baseline browser. */
  date: string | null
}

export interface FeatureSupport {
  /** The edition that introduced the feature. */
  es: EsEdition
  baseline: Baseline
  /** The first supporting version of each browser, or `null` when it has none. */
  browsers: Record<Browser, string | null>
}

export interface FeatureCompat extends FeatureSupport {
  feature: Feature
  /** The node ids that use the feature, in ascending order. Empty for flags. */
  nodes: number[]
}

export interface UnsupportedFeature extends FeatureCompat {
  /** One sentence naming what the target lacks. */
  reason: string
}

export type EngineBugId
  = | 'modifier-flag-leak'
    | 'unicode-search-in-surrogate-pair'
    | 'end-anchored-astral-class'
    | 'lazy-quantifier-before-assertion'

export interface EngineBug {
  id: EngineBugId
  engine: 'V8'
  /** The first V8 version with the fix. */
  fixedIn: string
  /** The first Chrome version with the fix. */
  chrome: string
  /** The first Node major with the fix, or `null` when no Node release has it yet. */
  node: string | null
  /** The node ids that meet the conditions of the bug, in ascending order. */
  nodes: number[]
  /** One sentence on what can go wrong. */
  summary: string
}

export interface BaselineTarget {
  baseline: 'widely' | 'newly'
}

export interface EsTarget {
  es: EsEdition
}

export interface BrowsersTarget {
  browsers: Partial<Record<Browser, string>>
}

export type CompatTarget = BaselineTarget | EsTarget | BrowsersTarget

export interface CompatOptions {
  /** What the pattern has to run on. Defaults to `{ baseline: 'widely' }`. */
  target?: CompatTarget
}

export interface CompatReport {
  /** One entry per feature the pattern uses, in the engine's feature order. */
  features: FeatureCompat[]
  /** The entries of `features` that the target does not support. */
  unsupported: UnsupportedFeature[]
  /** The known engine bugs whose conditions the pattern meets. */
  engineBugs: EngineBug[]
}
