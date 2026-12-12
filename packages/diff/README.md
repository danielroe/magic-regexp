# @magic-regexp/diff

Compares two regular expressions and names the shortest string exactly one of them matches, or reports that they match the same strings. It backs the "Changed" finding on [regexp.dev](https://regexp.dev). It is a private workspace package and is not part of the `magic-regexp` runtime.

Both patterns are `ParsedRegExp` values from `@magic-regexp/engine`, so node ids and offsets line up with every other reading on the site, and the comparison follows `RegExp.prototype.test` with each pattern's own flags.

```ts
import { diff } from '@magic-regexp/diff'
import { parse } from '@magic-regexp/engine'

diff(parse('colou?r'), parse('color')) // { kind: 'different', text: 'colour', matchedBy: 'before' }
diff(parse('a|b'), parse('[ab]')) // { kind: 'equivalent' }
diff(parse('a(?=b)'), parse('ab')) // { kind: 'unknown', reason: 'lookarounds are outside what the diff can compare' }
```

## The answer

| `kind` | Meaning |
| --- | --- |
| `equivalent` | No string tells the two patterns apart |
| `different` | `text` is the shortest string only one of them matches, and `matchedBy` says which |
| `unknown` | `reason` is one sentence on why the comparison could not decide |

## What it compares

Characters, classes and sets (including the `v`-mode operations), unicode property escapes, alternation, groups, greedy and lazy quantifiers, `^` and `$` with and without `m`, `\b` and `\B` with and without `i`, and the `d`, `g`, `i`, `m`, `s`, `u`, `v` and `y` flags.

Backreferences, lookarounds, properties of strings, word boundaries in unicode mode, class strings that are not exactly one character or that sit under `i`, and classes that split the surrogate range return `unknown`, as does a comparison that needs more than `maxStates` product states. Word boundaries are refused in unicode mode because the runtime and the engine disagree about them next to a surrogate pair, so no text can satisfy both.

A property's code points are read once, with one `RegExp` over every code point at a time, and kept for later comparisons.

## Public API

| Export | |
| --- | --- |
| `diff(before, after, options?)` | The comparison. `options.maxStates` caps the search, 2000 by default |
| `DiffOptions` | `{ maxStates?: number }` |
| `DiffResult` | `{ kind: 'equivalent' }`, `{ kind: 'different', text, matchedBy }` or `{ kind: 'unknown', reason }` |

## Tests

The native `RegExp` and the engine's `exec` are the oracle: for every random pair, the string the diff names has to be matched by exactly the pattern it named, and a pair it calls `equivalent` has to agree on every string worth trying.

```bash
pnpm exec vitest run packages/diff

# Longer fuzzing run: this many random pairs per property
TOOLING_FUZZ_RUNS=10000 pnpm exec vitest run packages/diff
```
