/**
 * Measures the bytes a user ships when the transform does not run: the built
 * entry the package exports for `"."` and the files it imports. Run it with no
 * arguments to check the budgets in `test/size-budget.json`, `--record` to write
 * them from the current build, or `--ratchet` to lower them to what was measured.
 */
import { Buffer } from 'node:buffer'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import process from 'node:process'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

interface Budgets {
  /** The export the totals were measured from, relative to the package root. */
  entry: string
  /** Every file the entry pulls in, so a change in what ships is visible in review. */
  files: string[]
  raw: number
  gzip: number
  brotli: number
}

const root = resolve(import.meta.dirname, '..')
const budgetsPath = join(root, 'test/size-budget.json')
const flags = new Set(process.argv.slice(2).filter(argument => argument.startsWith('--')))

const TOLERANCE = 0.01
const SPECIFIER = /(?:\bfrom|\bimport|\bimport\()\s*['"]([^'"]+)['"]/g

function readJSON<T>(path: string, fallback: T): T {
  return existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : fallback
}

function exportedEntry() {
  const manifest = readJSON<{ exports?: Record<string, string | Record<string, string>> }>(join(root, 'package.json'), {})
  const target = manifest.exports?.['.']
  const specifier = typeof target === 'string'
    ? target
    : target?.import ?? target?.default
  if (!specifier)
    throw new Error(`package.json has no import condition for ".", so there is no entry to measure`)
  return resolve(root, specifier)
}

function resolveSpecifier(from: string, specifier: string) {
  const base = resolve(dirname(from), specifier)
  for (const candidate of [
    base,
    `${base}.mjs`,
    `${base}.js`,
    `${base}.cjs`,
    join(base, 'index.mjs'),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile())
      return candidate
  }
  throw new Error(`${relative(root, from)} imports "${specifier}", which is not in the build`)
}

function reachable(entry: string) {
  const files: string[] = []
  const seen = new Set<string>()
  const queue = [entry]
  while (queue.length) {
    const file = queue.shift() as string
    if (seen.has(file))
      continue
    seen.add(file)
    files.push(file)
    const code = readFileSync(file, 'utf8')
    for (const [, specifier] of code.matchAll(SPECIFIER)) {
      if (specifier.startsWith('.'))
        queue.push(resolveSpecifier(file, specifier))
    }
  }
  return files
}

function measure() {
  const entry = exportedEntry()
  if (!existsSync(entry))
    throw new Error(`${relative(root, entry)} does not exist: run \`pnpm build\` first`)
  const files = reachable(entry)
  const contents = files.map(file => readFileSync(file))
  const bundle = Buffer.concat(contents)
  return {
    bytes: new Map(files.map((file, index) => [file, contents[index].length])),
    measured: {
      entry: relative(root, entry),
      files: files.map(file => relative(root, file)),
      raw: bundle.length,
      gzip: gzipSync(bundle, { level: 9 }).length,
      brotli: brotliCompressSync(bundle, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
      }).length,
    } satisfies Budgets,
  }
}

function allowed(budget: number) {
  return budget + Math.max(1, Math.ceil(budget * TOLERANCE))
}

function measureOrExit() {
  try {
    return measure()
  }
  catch (error) {
    console.error(error instanceof Error
      ? error.message
      : error)
    process.exit(1)
  }
}

const { bytes, measured } = measureOrExit()
const recorded = readJSON<Budgets | undefined>(budgetsPath, undefined)

if (flags.has('--record') || flags.has('--ratchet')) {
  const next: Budgets = flags.has('--ratchet') && recorded
    ? {
        ...measured,
        raw: Math.min(measured.raw, recorded.raw),
        gzip: Math.min(measured.gzip, recorded.gzip),
        brotli: Math.min(measured.brotli, recorded.brotli),
      }
    : measured
  writeFileSync(budgetsPath, `${JSON.stringify(next, null, 2)}\n`)
  console.log(`${flags.has('--ratchet')
    ? 'ratcheted'
    : 'recorded'} ${next.raw} raw, ${next.gzip} gzip, ${next.brotli} brotli for ${next.entry}`)
  process.exit(0)
}

const failures: string[] = []
const notices: string[] = []
const under: string[] = []

if (!recorded) {
  failures.push(`there is no ${relative(root, budgetsPath)}: run \`pnpm test:size --record\` and commit it`)
}
else {
  for (const metric of ['raw', 'gzip', 'brotli'] as const) {
    if (measured[metric] > allowed(recorded[metric]))
      failures.push(`${metric} is ${measured[metric]} bytes, over its budget of ${recorded[metric]} (${allowed(recorded[metric])} with tolerance)`)
    else if (measured[metric] < Math.floor(recorded[metric] * (1 - TOLERANCE)))
      under.push(`${metric} ${measured[metric]} vs ${recorded[metric]}`)
  }
  for (const file of measured.files) {
    if (!recorded.files.includes(file))
      notices.push(`${file} is now part of ${measured.entry}`)
  }
  for (const file of recorded.files) {
    if (!measured.files.includes(file))
      notices.push(`${file} is no longer part of ${measured.entry}`)
  }
}

console.table([...bytes].map(([file, size]) => ({
  file: relative(root, file),
  bytes: size,
})))
console.log(`${measured.entry}: ${measured.raw} raw, ${measured.gzip} gzip, ${measured.brotli} brotli bytes from ${measured.files.length} file${measured.files.length === 1
  ? ''
  : 's'}`)
if (recorded)
  console.log(`budget: ${recorded.raw} raw, ${recorded.gzip} gzip, ${recorded.brotli} brotli bytes, ${TOLERANCE * 100}% tolerance`)
for (const notice of notices)
  console.log(notice)
if (under.length) {
  console.log(`more than ${TOLERANCE * 100}% under budget (${under.join(', ')}): run \`pnpm test:size --ratchet\` to lower it`)
}
if (failures.length) {
  console.error(`\n${failures.length} problem${failures.length === 1
    ? ''
    : 's'}:`)
  for (const failure of failures)
    console.error(`  - ${failure}`)
  process.exit(1)
}
