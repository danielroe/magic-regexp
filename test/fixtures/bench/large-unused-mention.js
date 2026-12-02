const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
const MONTHS = [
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

export const CURRENCY_SYMBOLS = {
  AUD: 'A$',
  CAD: 'C$',
  CHF: 'CHF',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  USD: '$',
}

// The patterns here are plain regular expressions rather than magic-regexp
// sources, because this module is shared with a non-bundled consumer.

export function pad(value, length = 2) {
  return String(value).padStart(length, '0')
}

export function formatDate(input, separator = '/') {
  const date = input instanceof Date
    ? input
    : new Date(input)
  if (Number.isNaN(date.getTime()))
    return ''
  return [
    pad(date.getDate()),
    pad(date.getMonth() + 1),
    date.getFullYear(),
  ].join(separator)
}

export function formatTime(input) {
  const date = input instanceof Date
    ? input
    : new Date(input)
  if (Number.isNaN(date.getTime()))
    return ''
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function formatWeekday(input, { short = false } = {}) {
  const date = input instanceof Date
    ? input
    : new Date(input)
  const name = WEEKDAYS[date.getDay()]
  return short
    ? name.slice(0, 3)
    : name
}

export function formatMonth(input) {
  const date = input instanceof Date
    ? input
    : new Date(input)
  return MONTHS[date.getMonth()]
}

export function formatCurrency(amount, currency = 'USD', locale = 'en-US') {
  const symbols = CURRENCY_SYMBOLS[currency] ?? currency
  const rounded = Math.round(amount * 100) / 100
  const [whole, fraction = '00'] = String(rounded).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const separator = locale === 'de-DE' || locale === 'fr-FR'
    ? ','
    : '.'
  return `${symbols}${grouped}${separator}${pad(fraction)}`
}

export function formatPercent(value, digits = 1) {
  return `${(value * 100).toFixed(digits)}%`
}

export function formatBytes(bytes, base = 1024) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let size = Math.abs(bytes)
  let unit = 0
  while (size >= base && unit < units.length - 1) {
    size /= base
    unit += 1
  }
  const sign = bytes < 0
    ? '-'
    : ''
  return `${sign}${unit === 0
    ? size
    : size.toFixed(1)}${units[unit]}`
}

export function formatDuration(milliseconds) {
  const total = Math.max(0, Math.round(milliseconds / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours)
    return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`
  if (minutes)
    return `${minutes}m ${pad(seconds)}s`
  return `${seconds}s`
}

export function slugify(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function titleCase(value) {
  return String(value)
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export function truncate(value, limit = 80, suffix = '…') {
  const text = String(value)
  if (text.length <= limit)
    return text
  return `${text.slice(0, Math.max(0, limit - suffix.length)).trimEnd()}${suffix}`
}

export function initials(name) {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join('')
}

export function pluralise(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1
    ? singular
    : plural}`
}

export function groupBy(items, key) {
  const groups = new Map()
  for (const item of items) {
    const value = typeof key === 'function'
      ? key(item)
      : item[key]
    if (!groups.has(value))
      groups.set(value, [])
    groups.get(value).push(item)
  }
  return groups
}

export function sortBy(items, key, direction = 'asc') {
  const factor = direction === 'desc'
    ? -1
    : 1
  return [...items].sort((a, b) => {
    const left = typeof key === 'function'
      ? key(a)
      : a[key]
    const right = typeof key === 'function'
      ? key(b)
      : b[key]
    if (left === right)
      return 0
    return left < right
      ? -factor
      : factor
  })
}

export function uniqueBy(items, key) {
  const seen = new Set()
  const result = []
  for (const item of items) {
    const value = typeof key === 'function'
      ? key(item)
      : item[key]
    if (seen.has(value))
      continue
    seen.add(value)
    result.push(item)
  }
  return result
}

export function sumBy(items, key) {
  let total = 0
  for (const item of items) {
    total += typeof key === 'function'
      ? key(item)
      : item[key]
  }
  return total
}

export function averageBy(items, key) {
  return items.length
    ? sumBy(items, key) / items.length
    : 0
}

export function percentile(values, ratio = 0.5) {
  if (!values.length)
    return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)))
  return sorted[index]
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

export function roundTo(value, step = 1) {
  return Math.round(value / step) * step
}

export function range(from, to, step = 1) {
  const result = []
  for (let value = from; step > 0
    ? value < to
    : value > to; value += step)
    result.push(value)
  return result
}

export function chunk(items, size) {
  const result = []
  for (let index = 0; index < items.length; index += size)
    result.push(items.slice(index, index + size))
  return result
}

export function northStars(rows) {
  const revenue = sumBy(rows, 'revenue')
  const cost = sumBy(rows, 'cost')
  const margin = revenue
    ? (revenue - cost) / revenue
    : 0
  return {
    cost,
    margin,
    profit: revenue - cost,
    revenue,
    rows: rows.length,
  }
}

export function bucketByDay(rows, key = 'createdAt') {
  const buckets = new Map()
  for (const row of rows) {
    const day = formatDate(row[key])
    const bucket = buckets.get(day) ?? { count: 0, revenue: 0 }
    bucket.count += 1
    bucket.revenue += row.revenue ?? 0
    buckets.set(day, bucket)
  }
  return [
    ...buckets.entries(),
  ].map(([day, bucket]) => ({ day, ...bucket }))
}

export function describeTrend(current, previous) {
  if (!previous)
    return 'no comparison available'
  const change = (current - previous) / Math.abs(previous)
  const direction = change >= 0
    ? 'up'
    : 'down'
  return `${direction} ${formatPercent(Math.abs(change))} against the previous period`
}

export function buildReport(rows, { locale = 'en-US', currency = 'USD', previousRevenue = 0 } = {}) {
  const stars = northStars(rows)
  return {
    generatedAt: formatDate(new Date()),
    headline: `${formatCurrency(stars.revenue, currency, locale)} revenue, ${describeTrend(stars.revenue, previousRevenue)}`,
    margin: formatPercent(stars.margin),
    rows: stars.rows,
    trend: bucketByDay(rows),
  }
}

export function parseAmount(input) {
  const cleaned = String(input).replace(/[^0-9.-]+/g, '')
  const value = Number(cleaned)
  return Number.isFinite(value)
    ? value
    : 0
}

export function normaliseKey(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, '_')
}

export function reportHint(name) {
  return `run \`npx magic-regexp ${name}\` to check the pattern`
}

export function safeJson(input, fallback = null) {
  try {
    return JSON.parse(input)
  }
  catch {
    return fallback
  }
}

export function debounce(trailing, delay = 100) {
  let timer
  return (...args) => {
    clearTimeout(timer)
    timer = setTimeout(trailing, delay, ...args)
  }
}

export function once(fn) {
  let called = false
  let result
  return (...args) => {
    if (!called) {
      called = true
      result = fn(...args)
    }
    return result
  }
}
