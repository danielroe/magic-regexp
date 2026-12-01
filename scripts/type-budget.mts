import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import ts from 'typescript'

interface Cost {
  instantiations: number
  types: number
  symbols: number
}

interface Budgets {
  /** The compiler the numbers were measured with. Counts are only comparable within one version. */
  typescript: string
  /** Guards that only hold once the structural types are in place. */
  guards: { any: boolean, hovers: boolean }
  /** The approved cap on the total instantiations of the benchmark files that 0.11.2 can check. */
  target?: { instantiations: number }
  bench: Record<string, Cost>
  fixtures: Record<string, Cost>
  /** Ceilings for fixtures that are still listed in `pending.json`. */
  pending: Record<string, { instantiations: number }>
}

interface Baseline {
  version: string
  typescript: string
  bench: Record<string, Cost | { error: string }>
}

interface Measurement extends Cost {
  errors: string[]
  milliseconds: number
  anys: string[]
  deprecations: string[]
  hovers: Record<string, string>
}

const root = resolve(import.meta.dirname, '..')
const directory = join(root, 'test/types')
const paths = {
  budgets: join(directory, 'budgets.json'),
  baseline: join(directory, 'baseline.json'),
  pending: join(directory, 'pending.json'),
  hovers: join(directory, 'hovers.json'),
}

const flags = new Set(process.argv.slice(2).filter(argument => argument.startsWith('--')))
const entryIndex = process.argv.indexOf('--entry')
const entry = resolve(root, entryIndex === -1
  ? 'src/index.ts'
  : process.argv[entryIndex + 1])

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.esnext.d.ts'],
  types: [],
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  paths: {
    'magic-regexp': [entry],
  },
}

const host = ts.createCompilerHost(options)
const sourceFiles = new Map<string, ts.SourceFile | undefined>()
const readSourceFile = host.getSourceFile
host.getSourceFile = (fileName, ...rest) => {
  if (!sourceFiles.has(fileName))
    sourceFiles.set(fileName, readSourceFile(fileName, ...rest))
  return sourceFiles.get(fileName)
}

function tolerance(budget: number, ratio: number, floor: number) {
  return budget + Math.max(floor, Math.round(budget * ratio))
}

const allowed = {
  instantiations: (budget: number) => tolerance(budget, 0.02, 10),
  types: (budget: number) => tolerance(budget, 0.05, 20),
  symbols: (budget: number) => tolerance(budget, 0.05, 50),
  total: (budget: number) => tolerance(budget, 0.01, 0),
}

function readJSON<T>(path: string, fallback: T): T {
  return existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : fallback
}

function writeJSON(path: string, value: unknown) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function sorted<T>(record: Record<string, T>) {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })))
}

function list(folder: string) {
  return readdirSync(join(directory, folder))
    .filter(name => name.endsWith('.ts'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
}

/**
 * Prints a type the way a hover shows it, with union members in a stable
 * order. An alias is printed by name, so a result that stops reading as
 * `Input<...>` or `MagicRegExp<...>` changes the output.
 */
function print(checker: ts.TypeChecker, type: ts.Type, depth = 0): string {
  const next = (inner: ts.Type) => print(checker, inner, depth + 1)
  if (depth > 12)
    return '...'
  if (type.aliasSymbol) {
    return `${type.aliasSymbol.name}${type.aliasTypeArguments
      ? `<${type.aliasTypeArguments.map(next).join(', ')}>`
      : ''}`
  }
  if (type.flags & ts.TypeFlags.Boolean)
    return 'boolean'
  if (type.isUnion())
    return type.types.map(next).sort().join(' | ')
  if (type.isIntersection())
    return type.types.map(next).join(' & ')
  if (type.isStringLiteral())
    return JSON.stringify(type.value)
  if (type.flags & ts.TypeFlags.TemplateLiteral) {
    const template = type as ts.TemplateLiteralType
    return `\`${template.texts.map((text, index) => index
      ? `\${${next(template.types[index - 1])}}${text}`
      : text).join('')}\``
  }
  if (checker.isTupleType(type)) {
    const tuple = type as ts.TupleTypeReference
    const elements = checker.getTypeArguments(tuple).map((element, index) => {
      const elementFlags = tuple.target.elementFlags[index]
      if (elementFlags & ts.ElementFlags.Variable)
        return `...${next(element)}[]`
      return `${next(element)}${elementFlags & ts.ElementFlags.Optional
        ? '?'
        : ''}`
    })
    return `${tuple.target.readonly ? 'readonly ' : ''}[${elements.join(', ')}]`
  }
  if (checker.isArrayType(type))
    return `${next(checker.getTypeArguments(type as ts.TypeReference)[0])}[]`
  if (type.flags & ts.TypeFlags.Object && (type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference && type.symbol) {
    const typeArguments = checker.getTypeArguments(type as ts.TypeReference)
    return `${type.symbol.name}${typeArguments.length
      ? `<${typeArguments.map(next).join(', ')}>`
      : ''}`
  }
  if (type.flags & ts.TypeFlags.Object && !type.getCallSignatures().length && type.getProperties().length) {
    const properties = type.getProperties().map(property => `${property.name}: ${next(checker.getTypeOfSymbol(property))}`)
    return `{ ${properties.join('; ')} }`
  }
  return checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)
}

function measure(file: string, guards: { any: boolean, hovers: boolean }): Measurement {
  const program = ts.createProgram({
    rootNames: [file],
    options,
    host,
  })
  const sourceFile = program.getSourceFile(file)!
  const boundSymbols = program.getSymbolCount()
  const start = performance.now()
  const diagnostics = program.getSemanticDiagnostics(sourceFile)
  const milliseconds = performance.now() - start
  const cost = {
    instantiations: program.getInstantiationCount(),
    types: program.getTypeCount(),
    symbols: program.getSymbolCount() - boundSymbols,
  }
  const line = (node: ts.Node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  const errors = [
    ...program.getSyntacticDiagnostics(sourceFile),
    ...diagnostics,
  ].map(diagnostic => `${diagnostic.start === undefined
    ? ''
    : `line ${sourceFile.getLineAndCharacterOfPosition(diagnostic.start).line + 1}: `}TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ').slice(0, 200)}`)

  const anys: string[] = []
  const deprecations: string[] = []
  const hovers: Record<string, string> = {}
  if (!errors.length) {
    const checker = program.getTypeChecker()
    const expectedDeprecations = new Set(
      sourceFile.text.split('\n').flatMap((text, index) => text.trim() === '// expect-deprecated'
        ? [index + 2]
        : []),
    )
    const deprecated = new Set<number>()
    const visit = (node: ts.Node, statement: ts.Node) => {
      if (guards.any && (ts.isIdentifier(node) || ts.isCallExpression(node) || ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && !ts.isImportSpecifier(node.parent) && !ts.isTypeNode(node.parent)) {
        if (checker.getTypeAtLocation(node).flags & ts.TypeFlags.Any)
          anys.push(`line ${line(node)}: \`${node.getText(sourceFile).slice(0, 60)}\` is any`)
      }
      if (ts.isCallExpression(node) && checker.getResolvedSignature(node)?.getJsDocTags().some(tag => tag.name === 'deprecated'))
        deprecated.add(line(statement))
      ts.forEachChild(node, child => visit(child, statement))
    }
    for (const statement of sourceFile.statements) {
      visit(statement, statement)
      if (guards.hovers && ts.isVariableStatement(statement) && statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
        for (const declaration of statement.declarationList.declarations)
          hovers[declaration.name.getText(sourceFile)] = print(checker, checker.getTypeAtLocation(declaration.name))
      }
    }
    for (const expected of expectedDeprecations) {
      if (!deprecated.has(expected))
        deprecations.push(`line ${expected}: expected a deprecated signature`)
    }
    for (const actual of deprecated) {
      if (!expectedDeprecations.has(actual))
        deprecations.push(`line ${actual}: resolves to a deprecated signature without \`// expect-deprecated\` above it`)
    }
  }
  return {
    ...cost,
    errors,
    milliseconds,
    anys,
    deprecations,
    hovers,
  }
}

const benchFiles = list('bench')
const fixtureFiles = existsSync(join(directory, 'fixtures'))
  ? list('fixtures')
  : []
const pending = new Set(readJSON<string[]>(paths.pending, []))
const recordedBaseline = readJSON<Baseline | undefined>(paths.baseline, undefined)
const baseline = recordedBaseline?.typescript === ts.version
  ? recordedBaseline
  : undefined

if (flags.has('--report')) {
  const rows = benchFiles.map((name) => {
    const result = measure(join(directory, 'bench', name), { any: false, hovers: false })
    return {
      file: name,
      instantiations: result.instantiations,
      types: result.types,
      symbols: result.symbols,
      ms: Math.round(result.milliseconds),
      errors: result.errors.map(error => error.match(/TS\d+/)?.[0]).join(' '),
    }
  })
  if (flags.has('--json')) {
    console.log(JSON.stringify(sorted(Object.fromEntries(rows.map(row => [
      row.file,
      row.errors
        ? { error: row.errors }
        : { instantiations: row.instantiations, types: row.types, symbols: row.symbols },
    ]))), null, 2))
  }
  else {
    console.table(rows)
  }
  process.exit(0)
}

const budgets = readJSON<Budgets>(paths.budgets, {
  typescript: ts.version,
  guards: { any: false, hovers: false },
  bench: {},
  fixtures: {},
  pending: {},
})
const hovers = readJSON<Record<string, Record<string, string>>>(paths.hovers, {})
const rebaseline = flags.has('--rebaseline')
const failures: string[] = []
const notices: string[] = []
const rows: Record<string, string | number>[] = []

if (budgets.typescript !== ts.version && !rebaseline)
  failures.push(`budgets were measured with TypeScript ${budgets.typescript}, but this is ${ts.version}: counts are not comparable, so the budgets need a rebaseline`)

if (recordedBaseline && !baseline)
  failures.push(`baseline.json was measured with TypeScript ${recordedBaseline.typescript}, but this is ${ts.version}: counts are not comparable, so ${recordedBaseline.version} needs measuring again`)

for (const name of pending) {
  if (!fixtureFiles.includes(name))
    failures.push(`pending.json lists fixtures/${name}, which does not exist`)
  if (!budgets.pending[name] && !rebaseline)
    failures.push(`fixtures/${name} is pending without a ceiling in budgets.json`)
}

const measuredHovers: Record<string, Record<string, string>> = {}
let total = 0
let budgetTotal = 0
let comparableTotal = 0

for (const [folder, names] of [
  ['bench', benchFiles],
  ['fixtures', fixtureFiles],
] as const) {
  for (const name of names) {
    const id = `${folder}/${name}`
    const result = measure(join(directory, folder, name), folder === 'bench'
      ? budgets.guards
      : { any: false, hovers: false })

    if (folder === 'fixtures' && pending.has(name)) {
      if (!result.errors.length && !result.deprecations.length)
        failures.push(`${id} type-checks, so it is no longer pending: remove it from pending.json and run \`pnpm test:budget --record\``)
      rows.push({ file: id, status: 'pending' })
      continue
    }

    for (const error of result.errors)
      failures.push(`${id} ${error}`)
    for (const problem of [
      ...result.anys,
      ...result.deprecations,
    ])
      failures.push(`${id} ${problem}`)
    if (result.errors.length) {
      rows.push({ file: id, status: 'error' })
      continue
    }

    if (folder === 'bench')
      measuredHovers[name] = result.hovers

    const budget = budgets[folder][name]
    const ceiling = folder === 'fixtures'
      ? budgets.pending[name]
      : undefined
    const cost: Cost = { instantiations: result.instantiations, types: result.types, symbols: result.symbols }
    let status = 'ok'

    if (rebaseline) {
      budgets[folder][name] = cost
      delete budgets.pending[name]
    }
    else if (budget) {
      for (const metric of ['instantiations', 'types', 'symbols'] as const) {
        if (cost[metric] > allowed[metric](budget[metric])) {
          failures.push(`${id} uses ${cost[metric]} ${metric}, over its budget of ${budget[metric]} (${allowed[metric](budget[metric])} with tolerance)`)
          status = 'over budget'
        }
      }
      if (flags.has('--ratchet')) {
        budgets[folder][name] = {
          instantiations: Math.min(cost.instantiations, budget.instantiations),
          types: Math.min(cost.types, budget.types),
          symbols: Math.min(cost.symbols, budget.symbols),
        }
      }
    }
    else if (ceiling) {
      if (cost.instantiations > ceiling.instantiations) {
        failures.push(`${id} uses ${cost.instantiations} instantiations, over the ceiling of ${ceiling.instantiations} set for it`)
        status = 'over ceiling'
      }
      else if (flags.has('--record')) {
        budgets.fixtures[name] = cost
        delete budgets.pending[name]
        notices.push(`recorded a budget of ${cost.instantiations} instantiations for ${id}`)
      }
      else {
        failures.push(`${id} has no recorded budget: run \`pnpm test:budget --record\` and commit budgets.json`)
        status = 'not recorded'
      }
    }
    else {
      failures.push(`${id} has no budget and no ceiling: new benchmark and fixture files need a budget from whoever owns the gate`)
      status = 'no budget'
    }

    const reference = folder === 'bench'
      ? baseline?.bench[name]
      : undefined
    if (folder === 'bench') {
      total += cost.instantiations
      budgetTotal += budgets.bench[name]?.instantiations ?? 0
      if (reference && 'instantiations' in reference) {
        comparableTotal += cost.instantiations
        if (cost.instantiations > reference.instantiations) {
          failures.push(`${id} uses ${cost.instantiations} instantiations, more than the ${reference.instantiations} it uses on ${baseline?.version}`)
          status = 'over baseline'
        }
      }
    }
    rows.push({
      file: id,
      instantiations: cost.instantiations,
      budget: budgets[folder][name]?.instantiations ?? ceiling?.instantiations ?? '',
      types: cost.types,
      symbols: cost.symbols,
      [`vs ${baseline?.version ?? 'baseline'}`]: reference && 'instantiations' in reference
        ? `${Math.round(cost.instantiations / reference.instantiations * 100)}%`
        : '',
      status,
    })
  }
}

for (const folder of ['bench', 'fixtures'] as const) {
  const names: string[] = folder === 'bench'
    ? benchFiles
    : fixtureFiles
  for (const name of Object.keys(budgets[folder])) {
    if (!names.includes(name) || pending.has(name)) {
      failures.push(`budgets.json has a budget for ${folder}/${name}, which is ${names.includes(name)
        ? 'pending'
        : 'missing'}`)
    }
  }
}

if (!rebaseline && total > allowed.total(budgetTotal))
  failures.push(`the benchmark files use ${total} instantiations in total, over their combined budget of ${budgetTotal}`)
if (budgets.target && comparableTotal > budgets.target.instantiations)
  failures.push(`the benchmark files that ${baseline?.version ?? 'the baseline'} can check use ${comparableTotal} instantiations, over the target of ${budgets.target.instantiations}`)

if (budgets.guards.hovers) {
  if (rebaseline) {
    writeJSON(paths.hovers, sorted(measuredHovers))
  }
  else {
    for (const name of new Set([
      ...Object.keys(hovers),
      ...Object.keys(measuredHovers),
    ])) {
      for (const key of new Set([
        ...Object.keys(hovers[name] ?? {}),
        ...Object.keys(measuredHovers[name] ?? {}),
      ])) {
        if (hovers[name]?.[key] !== measuredHovers[name]?.[key])
          failures.push(`bench/${name} \`${key}\` is now \`${measuredHovers[name]?.[key]}\`, but hovers.json has \`${hovers[name]?.[key]}\``)
      }
    }
  }
}

if (rebaseline || ((flags.has('--ratchet') || flags.has('--record')) && budgets.typescript === ts.version)) {
  budgets.typescript = ts.version
  writeJSON(paths.budgets, {
    ...budgets,
    bench: sorted(budgets.bench),
    fixtures: sorted(budgets.fixtures),
    pending: sorted(budgets.pending),
  })
}

console.table(rows)
console.log(`benchmark total: ${total} instantiations (budget ${budgetTotal})`)
if (baseline) {
  const reference = Object.values(baseline.bench).reduce((sum, cost) => sum + ('instantiations' in cost
    ? cost.instantiations
    : 0), 0)
  console.log(`files that ${baseline.version} can check: ${comparableTotal} instantiations, ${Math.round(comparableTotal / reference * 100)}% of ${reference}${budgets.target
    ? ` (target ${budgets.target.instantiations})`
    : ''}`)
}
for (const notice of notices)
  console.log(notice)
if (failures.length) {
  console.error(`\n${failures.length} problem${failures.length === 1
    ? ''
    : 's'}:`)
  for (const failure of failures)
    console.error(`  - ${failure}`)
  process.exit(1)
}
