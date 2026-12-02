# @magic-regexp/samples

Suggested strings for a parsed regular expression: short matches that exercise different parts of the pattern, and near misses that break one of them. It backs the suggested rows in the Strings list on [regexp.dev](https://regexp.dev). It is a private workspace package and not part of the `magic-regexp` runtime.

Every function takes a `ParsedRegExp` from `@magic-regexp/engine`, so the node ids a sample reports line up with the coverage report and the trace of the same pattern. Output is a pure function of the pattern, its flags and the options: the same call always gives the same strings.

```ts
import { parse } from '@magic-regexp/engine'
import { samples } from '@magic-regexp/samples'

samples(parse('(?:cat|dog)-\\d{2,4}'))
// {
//   matches: [
//     { text: 'cat-52', reason: 'matches the whole pattern', nodes: [2, 4, 5, 6, 11, 12, 13] },
//     { text: 'dog-7035', reason: 'repeats the digit the most times allowed', nodes: [2, 7, 8, 9, 10, 11, 12, 13] },
//     { text: 'dog-42', reason: 'takes the 2nd alternative', nodes: [2, 7, 8, 9, 10, 11, 12, 13] },
//     ...
//   ],
//   nearMisses: [
//     { text: 'at-52', reason: 'one letter short', nodes: [4] },
//     { text: 'g-7035', reason: 'two characters missing', nodes: [4] },
//     ...
//   ]
// }
```

Each sample is a string plus the reason it is worth offering: `text`, a one sentence `reason` and the `nodes` it exercises (for a match) or breaks (for a near miss). A near miss is one or two characters dropped, added or replaced in a match.

## API

```ts
function samples(parsed: ParsedRegExp, options?: SamplesOptions): Samples

interface SamplesOptions {
  limit?: number // most entries in each list, 6 by default
  maxLength?: number // longest text, 64 by default
  seed?: number // DEFAULT_SEED by default
}

interface Samples {
  matches: Sample[]
  nearMisses: Sample[]
}

interface Sample {
  text: string
  reason: string
  nodes: number[]
}
```

Candidates are checked with `exec` from `@magic-regexp/engine` under a step budget, so a pattern that backtracks too far drops its candidate instead of hanging.

## Tests

`test/fuzz.test.ts` runs the package over `regexpArbitrary()` from `@magic-regexp/regexp-arbitrary`: the limits, the node ids, that every match matches and every near miss does not, that each near miss is within edit distance 2 of a match, and that a second call gives the same lists. Lookarounds and backreferences are turned off for the run that asserts a match rate.

```bash
pnpm exec vitest run packages/samples

# Longer fuzzing run: this many random patterns per seed
TOOLING_FUZZ_RUNS=10000 pnpm exec vitest run packages/samples
```
