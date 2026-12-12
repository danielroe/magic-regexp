import type { Browser, CompatTarget, EsEdition, FeatureCompat } from './types'

import { browserNames, featureNames } from './names'

const editions: EsEdition[] = [
  'ES3',
  'ES5',
  'ES2015',
  'ES2016',
  'ES2017',
  'ES2018',
  'ES2019',
  'ES2020',
  'ES2021',
  'ES2022',
  'ES2023',
  'ES2024',
  'ES2025',
]

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Compares dotted version numbers: `16.4` sorts above `15`, `0.10.0` below `16`. */
export function compareVersions(left: string, right: string): number {
  const a = left.split('.')
  const b = right.split('.')
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = Number(a[index] ?? 0) - Number(b[index] ?? 0)
    if (difference !== 0) {
      return difference > 0
        ? 1
        : -1
    }
  }
  return 0
}

function monthAndYear(date: string): string {
  const [year, month] = date.split('-')
  return `${months[Number(month) - 1]} ${year}`
}

/** One sentence on why `target` does not support `entry`, or `null` when it does. */
export function unsupportedReason(entry: FeatureCompat, target: CompatTarget): string | null {
  const { name, plural } = featureNames[entry.feature]
  const verb = (singular: string, many: string): string => plural ? many : singular

  if ('baseline' in target) {
    const { status, date } = entry.baseline
    if (status === 'widely' || (status === 'newly' && target.baseline === 'newly'))
      return null
    if (status === 'newly') {
      return `${name} ${verb('is', 'are')} newly available${date === null
        ? ''
        : `, since ${monthAndYear(date)}`}.`
    }
    return `${name} ${verb('is', 'are')} not supported in all browsers.`
  }

  if ('es' in target) {
    if (editions.indexOf(entry.es) <= editions.indexOf(target.es))
      return null
    return `${name} ${verb('needs', 'need')} ${entry.es} or later.`
  }

  const reasons: string[] = []
  for (const [browser, version] of Object.entries(target.browsers) as [Browser, string | undefined][]) {
    if (version === undefined)
      continue
    const required = entry.browsers[browser]
    if (required !== null && compareVersions(required, version) <= 0)
      continue
    reasons.push(required === null
      ? `${name} ${verb('is', 'are')} not supported in ${browserNames[browser]}.`
      : `${name} ${verb('needs', 'need')} ${browserNames[browser]} ${required} or later.`)
  }
  return reasons.length === 0
    ? null
    : reasons.join(' ')
}
