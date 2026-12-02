import type { Feature } from '@magic-regexp/engine'
import type { Baseline, BaselineStatus, Browser, EsEdition, FeatureSupport } from '../src/types'

import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/** The date the Baseline statuses in the committed table are computed for. */
const AS_OF = '2026-12-01'

/** Baseline: a feature is widely available 30 months after it is newly available. */
const WIDELY_MONTHS = 30

/** The browsers whose support decides the Baseline status. */
const baselineBrowsers = [
  'chrome',
  'chrome_android',
  'edge',
  'firefox',
  'firefox_android',
  'safari',
  'safari_ios',
] as const

/** The browsers in the report, and the `@mdn/browser-compat-data` key each one is read from. */
const browserFields: [field: Browser, browser: string][] = [
  ['chrome', 'chrome'],
  ['edge', 'edge'],
  ['firefox', 'firefox'],
  ['safari', 'safari'],
  ['safariIos', 'safari_ios'],
  ['node', 'nodejs'],
]

/**
 * The closest `@mdn/browser-compat-data` entry for each feature.
 * Syntax that has no entry of its own is mapped to the entry of the construct that contains it.
 */
const sources: Record<Feature, { bcd: string, es: EsEdition }> = {
  'literal': { bcd: 'javascript.regular_expressions.literal_character', es: 'ES3' },
  'alternation': { bcd: 'javascript.regular_expressions.disjunction', es: 'ES3' },
  'group': { bcd: 'javascript.regular_expressions.non_capturing_group', es: 'ES3' },
  'quantifier': { bcd: 'javascript.regular_expressions.quantifier', es: 'ES3' },
  'lazy': { bcd: 'javascript.regular_expressions.quantifier', es: 'ES3' },
  'capture': { bcd: 'javascript.regular_expressions.capturing_group', es: 'ES3' },
  'named-capture': { bcd: 'javascript.regular_expressions.named_capturing_group', es: 'ES2018' },
  'duplicate-named-capture': { bcd: 'javascript.regular_expressions.named_capturing_group.duplicate_named_capturing_groups', es: 'ES2025' },
  'backreference': { bcd: 'javascript.regular_expressions.backreference', es: 'ES3' },
  'named-backreference': { bcd: 'javascript.regular_expressions.named_backreference', es: 'ES2018' },
  'dot': { bcd: 'javascript.regular_expressions.wildcard', es: 'ES3' },
  'class-escape': { bcd: 'javascript.regular_expressions.character_class_escape', es: 'ES3' },
  'class': { bcd: 'javascript.regular_expressions.character_class', es: 'ES3' },
  'anchor': { bcd: 'javascript.regular_expressions.input_boundary_assertion', es: 'ES3' },
  'word-boundary': { bcd: 'javascript.regular_expressions.word_boundary_assertion', es: 'ES3' },
  'lookahead': { bcd: 'javascript.regular_expressions.lookahead_assertion', es: 'ES3' },
  'lookbehind': { bcd: 'javascript.regular_expressions.lookbehind_assertion', es: 'ES2018' },
  'property': { bcd: 'javascript.regular_expressions.unicode_character_class_escape', es: 'ES2018' },
  'modifiers': { bcd: 'javascript.regular_expressions.modifier', es: 'ES2025' },
  'class-nested': { bcd: 'javascript.builtins.RegExp.unicodeSets', es: 'ES2024' },
  'class-set-operation': { bcd: 'javascript.builtins.RegExp.unicodeSets', es: 'ES2024' },
  'class-string': { bcd: 'javascript.builtins.RegExp.unicodeSets', es: 'ES2024' },
  'flag-d': { bcd: 'javascript.builtins.RegExp.hasIndices', es: 'ES2022' },
  'flag-g': { bcd: 'javascript.builtins.RegExp.global', es: 'ES3' },
  'flag-i': { bcd: 'javascript.builtins.RegExp.ignoreCase', es: 'ES3' },
  'flag-m': { bcd: 'javascript.builtins.RegExp.multiline', es: 'ES3' },
  'flag-s': { bcd: 'javascript.builtins.RegExp.dotAll', es: 'ES2018' },
  'flag-u': { bcd: 'javascript.builtins.RegExp.unicode', es: 'ES2015' },
  'flag-v': { bcd: 'javascript.builtins.RegExp.unicodeSets', es: 'ES2024' },
  'flag-y': { bcd: 'javascript.builtins.RegExp.sticky', es: 'ES2015' },
}

interface CompatData {
  browsers: Record<string, { releases: Record<string, { release_date?: string }> }>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function lookup(root: unknown, path: string): unknown {
  let current = root
  for (const key of path.split('.')) {
    if (!isRecord(current) || !(key in current))
      throw new Error(`@mdn/browser-compat-data has no entry for ${path}`)
    current = current[key]
  }
  return current
}

function supportOf(data: unknown, path: string): Record<string, unknown> {
  const node = lookup(data, path)
  if (!isRecord(node) || !isRecord(node.__compat) || !isRecord(node.__compat.support))
    throw new Error(`@mdn/browser-compat-data has no support data for ${path}`)
  return node.__compat.support
}

/** The first version of `browser` that supports the entry, or `null` when no version does. */
function firstVersion(support: Record<string, unknown>, browser: string): string | null {
  const entry = support[browser]
  if (!isRecord(entry) || entry.partial_implementation === true || typeof entry.version_removed === 'string')
    return null
  const added = entry.version_added
  if (typeof added === 'string')
    return added
  if (!Array.isArray(added))
    return null
  const versions = added.filter(version => typeof version === 'string')
  return typeof versions.at(-1) === 'string'
    ? versions.at(-1) as string
    : null
}

function releaseDate(data: CompatData, browser: string, version: string): string {
  const date = data.browsers[browser]?.releases[version]?.release_date
  if (!date)
    throw new Error(`@mdn/browser-compat-data has no release date for ${browser} ${version}`)
  return date
}

function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1 + months, day!)).toISOString().slice(0, 10)
}

function baselineOf(data: CompatData, support: Record<string, unknown>): Baseline {
  const dates: string[] = []
  for (const browser of baselineBrowsers) {
    const version = firstVersion(support, browser)
    if (version === null)
      return { status: 'limited', date: null }
    dates.push(releaseDate(data, browser, version))
  }
  const date = dates.sort().at(-1)!
  const status: BaselineStatus = addMonths(date, WIDELY_MONTHS) <= AS_OF
    ? 'widely'
    : 'newly'
  return { status, date }
}

/** The compatibility table, keyed by the engine's feature names in the engine's order. */
export function buildData(): Record<Feature, FeatureSupport> {
  const data = JSON.parse(readFileSync(fileURLToPath(import.meta.resolve('@mdn/browser-compat-data')), 'utf8')) as CompatData
  const table = {} as Record<Feature, FeatureSupport>
  for (const [feature, source] of Object.entries(sources) as [Feature, { bcd: string, es: EsEdition }][]) {
    const support = supportOf(data, source.bcd)
    const versions = {} as Record<Browser, string | null>
    for (const [field, browser] of browserFields) versions[field] = firstVersion(support, browser)
    table[feature] = {
      es: source.es,
      baseline: baselineOf(data, support),
      browsers: versions,
    }
  }
  return table
}

/** The TypeScript module that holds `table`. */
export function renderData(table: Record<Feature, FeatureSupport>): string {
  const lines = [
    '// Generated from @mdn/browser-compat-data by scripts/generate-data.ts. Do not edit.',
    '',
    'import type { Feature } from \'@magic-regexp/engine\'',
    'import type { FeatureSupport } from \'./types\'',
    '',
    '/** The edition, Baseline status and browser versions of every engine feature. */',
    'export const featureSupport = {',
  ]
  for (const [feature, { es, baseline, browsers }] of Object.entries(table) as [Feature, FeatureSupport][]) {
    const date = baseline.date === null
      ? 'null'
      : `'${baseline.date}'`
    lines.push(
      `  '${feature}': {`,
      `    es: '${es}',`,
      `    baseline: { status: '${baseline.status}', date: ${date} },`,
      '    browsers: {',
      ...(Object.entries(browsers) as [Browser, string | null][])
        .map(([field, version]) => `      ${field}: ${version === null
          ? 'null'
          : `'${version}'`},`),
      '    },',
      '  },',
    )
  }
  lines.push('} satisfies Record<Feature, FeatureSupport>', '')
  return lines.join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync(new URL('../src/data.ts', import.meta.url), renderData(buildData()))
