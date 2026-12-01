// Rebuilds test/fixtures/test262.ndjson from a test262 checkout.
//
//   node scripts/harvest-test262.mjs [path/to/test262]
//
// Without a path, the pinned commit is downloaded from GitHub into a temporary directory that is removed afterwards.
// Every test file in `directories` runs in a fresh realm whose RegExp records each exec call and each constructor call.
// The tests' own assertions are ignored: the fixture stores inputs only, not expected results.
//
// The first line of the fixture names the test262 commit. Every other line is one test file:
// `syntax` lists `[source, flags]` pairs it constructs or, for a test that must not parse, its literal.
// `exec` lists `[source, flags, input, lastIndex]` for the exec calls it makes.

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const commit = '380d42b73e4b386bdd4364655ca130b03c3ba735'

const directories = [
  'test/built-ins/RegExp',
  'test/annexB/built-ins/RegExp',
  'test/language/literals/regexp',
  'test/annexB/language/literals/regexp',
  'test/built-ins/String/prototype/match',
  'test/built-ins/String/prototype/matchAll',
  'test/built-ins/String/prototype/replace',
  'test/built-ins/String/prototype/replaceAll',
  'test/built-ins/String/prototype/search',
  'test/built-ins/String/prototype/split',
]

/** Generated tests that run one regex over every code point. */
const excluded = /^test\/built-ins\/RegExp\/(?:property-escapes\/generated\/(?!strings\/)|CharacterClassEscapes\/|unicodeSets\/generated\/rgi-emoji-)/

const maxInputLength = 256
const maxSourceLength = 512
/** Exec calls kept per test file, in the order the file makes them. A few files loop over every code unit. */
const maxExecsPerFile = 64
const timeout = 5000

async function download() {
  const response = await fetch(`https://codeload.github.com/tc39/test262/tar.gz/${commit}`)
  if (!response.ok)
    throw new Error(`Download failed: ${response.status}`)
  const root = mkdtempSync(join(tmpdir(), 'test262-'))
  const paths = ['harness', 'LICENSE', ...directories].map(path => `test262-${commit}/${path}`)
  const result = spawnSync('tar', [
    '-xzf',
    '-',
    '-C',
    root,
    '--strip-components=1',
    ...paths,
  ], {
    input: new Uint8Array(await response.arrayBuffer()),
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  if (result.status !== 0)
    throw new Error('tar failed')
  return root
}

function* walk(directory) {
  for (const name of readdirSync(directory).sort()) {
    const path = join(directory, name)
    if (statSync(path).isDirectory())
      yield* walk(path)
    else if (name.endsWith('.js') && !name.endsWith('_FIXTURE.js'))
      yield path
  }
}

function frontmatter(source) {
  const yaml = /\/\*---([\s\S]*?)---\*\//.exec(source)?.[1] ?? ''
  const list = key => new RegExp(`^${key}:\\s*\\[([^\\]]*)\\]`, 'm').exec(yaml)?.[1].split(',').map(item => item.trim()).filter(Boolean) ?? []
  return {
    includes: list('includes'),
    flags: list('flags'),
    negative: /^negative:/m.test(yaml),
  }
}

/** A test that must fail to parse has nothing but a regular expression literal and comments after `$DONOTEVALUATE();`. */
function literal(source) {
  const statement = source.split('$DONOTEVALUATE();')[1]?.trim() ?? ''
  const match = /^\/(?!\*)((?:[^\n\r\u2028\u2029\\/[]|\\.|\[(?:[^\n\r\u2028\u2029\\\]]|\\.)*\])+)\/([\w$]*)/.exec(statement)
  if (!match)
    return
  const rest = statement.slice(match[0].length).replace(/\/\*[\s\S]*?\*\//g, '').trim()
  return rest === '' || rest === ';'
    ? [match[1], match[2]]
    : undefined
}

const prelude = `(record => {
  const NativeRegExp = RegExp
  const exec = NativeRegExp.prototype.exec
  const source = Object.getOwnPropertyDescriptor(NativeRegExp.prototype, 'source').get
  const flags = Object.getOwnPropertyDescriptor(NativeRegExp.prototype, 'flags').get
  const isInteger = Number.isInteger
  const call = Reflect.apply
  const construct = Reflect.construct
  NativeRegExp.prototype.exec = function (input) {
    let entry
    try {
      const lastIndex = this.lastIndex
      if (typeof input === 'string' && isInteger(lastIndex) && lastIndex >= 0)
        entry = [call(source, this, []), call(flags, this, []), input, lastIndex]
    }
    catch {}
    if (entry)
      record('exec', entry)
    return call(exec, this, [input])
  }
  const noted = (args) => {
    if (typeof args[0] === 'string' && (args[1] === undefined || typeof args[1] === 'string'))
      record('syntax', [args[0], args[1] ?? ''])
  }
  const Recording = new Proxy(NativeRegExp, {
    construct(target, args, newTarget) {
      noted(args)
      return construct(target, args, newTarget === Recording ? target : newTarget)
    },
    apply(target, thisArg, args) {
      noted(args)
      return call(target, thisArg, args)
    },
  })
  globalThis.RegExp = Recording
})`

function realm(record) {
  const context = vm.createContext({})
  vm.runInContext(prelude, context)(record)
  context.print = () => {}
  context.$262 = {
    global: vm.runInContext('globalThis', context),
    createRealm: () => realm(record),
    evalScript: code => vm.runInContext(code, context, { timeout }),
    detachArrayBuffer() {},
    gc() {},
  }
  return context.$262
}

function run(root, path, record) {
  const source = readFileSync(path, 'utf8')
  const meta = frontmatter(source)
  if (meta.negative) {
    const pair = literal(source)
    if (pair)
      record('syntax', pair)
    return 'negative'
  }
  if (meta.flags.includes('module') || meta.flags.includes('async') || meta.flags.includes('raw'))
    return 'skipped'

  const { evalScript } = realm(record)
  try {
    for (const include of ['assert.js', 'sta.js', ...meta.includes])
      evalScript(readFileSync(join(root, 'harness', include), 'utf8'))
    evalScript(`${meta.flags.includes('onlyStrict')
      ? '"use strict";\n'
      : ''}${source}`)
    return 'passed'
  }
  catch {
    return 'threw'
  }
}

const root = process.argv[2] ?? await download()
const execs = new Map()
const syntax = new Map()
const tally = {}
let dropped = 0

for (const directory of directories) {
  for (const path of walk(join(root, directory))) {
    const file = relative(root, path).replaceAll('\\', '/')
    if (excluded.test(file)) {
      tally.excluded = (tally.excluded ?? 0) + 1
      continue
    }
    let kept = 0
    const outcome = run(root, path, (kind, entry) => {
      if (entry[0].length > maxSourceLength || (kind === 'exec' && entry[2].length > maxInputLength)) {
        dropped++
        return
      }
      const key = JSON.stringify(entry)
      if (kind === 'exec' && !execs.has(key) && kept++ < maxExecsPerFile)
        execs.set(key, file)
      if (!syntax.has(JSON.stringify(entry.slice(0, 2))))
        syntax.set(JSON.stringify(entry.slice(0, 2)), file)
    })
    tally[outcome] = (tally[outcome] ?? 0) + 1
  }
}

const files = new Map()
for (const [kind, entries] of [
  ['syntax', syntax],
  ['exec', execs],
]) {
  for (const [key, file] of [...entries].sort()) {
    if (!files.has(file)) {
      files.set(file, {
        file: file.replace(/^test\//, ''),
        syntax: [],
        exec: [],
      })
    }
    files.get(file)[kind].push(JSON.parse(key))
  }
}
const lines = [
  JSON.stringify({ test262: commit }),
]
for (const file of [
  ...files.keys(),
].sort())
  lines.push(JSON.stringify(files.get(file)))

const fixture = fileURLToPath(new URL('../test/fixtures/test262.ndjson', import.meta.url))
writeFileSync(fixture, `${lines.join('\n')}\n`)
if (!process.argv[2])
  rmSync(root, { recursive: true })
console.warn(`${syntax.size} patterns and ${execs.size} exec calls from test262@${commit.slice(0, 7)}`, tally, `${dropped} over the size limits`)
