# @magic-regexp/engine

A regular expression interpreter that records every step it takes. It backs the backtracking visualiser and regex coverage on [regexp.dev](https://regexp.dev). It is a private workspace package and is not part of the `magic-regexp` runtime.

The interpreter runs standard ECMAScript regex source. Patterns are parsed with [`@eslint-community/regexpp`](https://github.com/eslint-community/regexpp), compiled to a small instruction set and executed by a backtracking virtual machine that emits one event per step.

```ts
import { capturesAt, compile, createCoverage, createCoverageSet, eventAt, exec, parse, pathAt, stepsByPosition, toExecArray, trace } from '@magic-regexp/engine'

const program = compile(parse('(?:a|ab)*c', 'g'))

const recorded = trace(program, 'aabac')
eventAt(recorded, 3) // { kind: 'match', node: 5, pos: 0, end: 1 }
stepsByPosition(recorded) // events per input offset
pathAt(recorded, recorded.length - 1) // indices of the events on the live path at a step
capturesAt(recorded, recorded.length - 1) // { node, start, end } of every group that has matched
toExecArray(program, 'aabac', exec(program, 'aabac')) // what native exec would return

const coverage = createCoverage(program)
coverage.exec('aabac')
coverage.exec('abab')
coverage.report() // which alternatives, iteration counts and rejections the inputs exercised

// Coverage of many patterns, compiled once per source and flags.
const set = createCoverageSet()
set.exec('(?:a|ab)*c', 'g', 'aabac', {
  expected: {
    result: /(?:a|ab)*c/.exec('aabac'),
    lastIndex: 5
  }
})
set.report() // per-pattern reports, unsupported patterns, and calls that diverged from native
```

## Layout

| Path | Contents |
| --- | --- |
| `src/parse.ts` | Parser adapter: node ids, capture numbers, feature detection, effective flags |
| `src/features.ts` | The list of features a pattern can use |
| `src/compile.ts` | AST to instructions. `supportedFeatures` lists what is implemented |
| `src/exec.ts` | The virtual machine: `exec`, `trace` and `toExecArray` |
| `src/trace.ts` | Event kinds, the packed trace, `replay`, `eventAt`, `parents`, `pathAt`, `capturesAt` |
| `src/steps.ts` | Events per input offset |
| `src/coverage.ts` | Coverage report |
| `test/fixtures/` | Edge cases, coverage examples and the exec calls harvested from test262 |
| `scripts/harvest-test262.mjs` | Rebuilds `test/fixtures/test262.ndjson` |

## Tests

The native `RegExp` of the runtime is the oracle. For every edge case in `test/fixtures/cases.ts`, every exec call harvested from test262 and every random pattern, the interpreter has to return what native `exec` returns: match, captures, groups, indices and `lastIndex`.

A pattern that uses a feature outside `supportedFeatures` is skipped, and `compile` has to throw `UnsupportedError` for it. Adding a feature to `supportedFeatures` turns on every fixture that needs it.

```bash
pnpm exec vitest run packages/engine

# Longer fuzzing run: this many random patterns per seed
ENGINE_FUZZ_RUNS=100000 pnpm exec vitest run packages/engine

# One million steps on each reference pattern, with and without coverage
pnpm exec vitest bench packages/engine/test/speed.bench.ts
```
