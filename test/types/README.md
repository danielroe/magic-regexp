# Type gates

Everything in this directory is checked by `pnpm test:budget` (`scripts/type-budget.mts`), not by `pnpm test:types` or `vitest`. The script type-checks each file on its own, in a fresh program, against `src/index.ts`, and compares what it measures with the committed numbers.

```bash
pnpm test:budget
```

| Path | What it is |
| --- | --- |
| `bench/` | Benchmark files. They only use the public `magic-regexp` entry, the way an application would. |
| `fixtures/` | `expect-type` assertions on the public types. |
| `pending.json` | The fixtures that are written against a helper that does not exist yet. |
| `budgets.json` | The instantiation, type and symbol counts each file may use, the ceilings for pending fixtures, the `target` for the whole suite, and which `guards` are on. |
| `hovers.json` | The type of every export of every benchmark file, printed the way a hover shows it. |
| `baseline.json` | The same benchmark files measured on 0.11.2, for comparison only. |

## What the script checks

- Every benchmark file and every fixture that is not pending type-checks without errors.
- Every pending fixture still fails. One that passes has to be switched on.
- Instantiations, types and symbols per file stay within the budget, with a tolerance of 2% (at least 10) for instantiations, 5% (at least 20) for types and 5% (at least 50) for symbols. Budgets do not move when a file gets cheaper or dearer, so the tolerance cannot be used twice.
- The benchmark files together stay within 1% of their combined budget, and the ones 0.11.2 can check stay under `target`.
- No benchmark file uses more instantiations than it does on 0.11.2.
- No expression in a benchmark file has the type `any` (the `any` guard).
- The exports of the benchmark files print exactly as recorded in `hovers.json`, with union members sorted (the `hovers` guard). A type that widens, or that starts printing as an internal alias instead of `Input<...>` or `MagicRegExp<...>`, fails here.
- A call resolves to a `@deprecated` signature exactly where the line above it is `// expect-deprecated`.
- TypeScript is the version the budgets and the baseline were measured with. Counts from two versions are not comparable.

## Landing a helper

A pending fixture already describes the types of the helper it is named after. To land the helper:

1. Implement it.
2. Remove the fixture from `pending.json`. Do not edit the fixture.
3. Run `pnpm test:budget --record`. If the fixture is under its ceiling, the script writes the measured cost into `budgets.json` as its budget.
4. Commit `pending.json` and `budgets.json` with the implementation.

If the fixture cannot pass as written, or cannot get under its ceiling, or another file goes over its budget, stop and report it. The fixtures, `bench/`, `hovers.json`, `baseline.json`, the ceilings and the existing budgets are the definition of done, so they are not changed to make an implementation fit.

## Other modes

| Flag | Use |
| --- | --- |
| `--record` | Writes a budget for a fixture that has just left `pending.json`. |
| `--ratchet` | Lowers budgets to what was measured. It never raises one. |
| `--rebaseline` | Rewrites every budget and `hovers.json` from the current code. This changes the gate, so it needs sign-off. |
| `--report` | Prints the benchmark measurements without checking anything. `--json` prints them in the shape of `baseline.json`. |
| `--entry <path>` | Measures against another entry file, for example a checkout of an older version. |

## Adding a fixture

Fixtures import from `magic-regexp` and `expect-type` only, and run no code: every statement is an assertion at the top level. Prefer `toEqualTypeOf`. Where a type is allowed to gain members later, use `toExtend` together with `not.toBeAny()`, because `any` extends everything.
