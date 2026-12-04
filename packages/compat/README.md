# @magic-regexp/compat

What a regular expression needs from the engines that run it: the ECMAScript edition that introduced each feature it uses, the Baseline status and the first version of every Baseline browser that supports it, and the native engine bugs the pattern can trigger. It backs the compatibility finding and the verdict line on [regexp.dev](https://regexp.dev). It is a private workspace package and is not part of the `magic-regexp` runtime.

Every API takes a `ParsedRegExp` from [`@magic-regexp/engine`](../engine), so the node ids line up with every other reading of the same pattern. A node id indexes `parsed.nodes`; that node's `start` and `end` are UTF-16 offsets into `parsed.source`.

```ts
import { compat } from '@magic-regexp/compat'
import { parse } from '@magic-regexp/engine'

const report = compat(parse('(?<=a)b'), {
  target: {
    browsers: { safari: '16.3' }
  }
})

report.features // one entry per feature: { feature, nodes, es, baseline, browsers }
report.unsupported // [{ ...entry, reason: 'Lookbehind needs Safari 16.4 or later.' }]
report.engineBugs // [] here
```

## API

| Export | |
| --- | --- |
| `compat(parsed, options?)` → `CompatReport` | One entry for every feature the pattern uses, the entries the target does not support, and the engine bugs it can trigger |
| `CompatReport` | `{ features, unsupported, engineBugs }` |
| `FeatureCompat` | `{ feature, nodes, es, baseline, browsers }`. `nodes` is empty for flags |
| `UnsupportedFeature` | A `FeatureCompat` with the `reason`: one sentence on what the target lacks |
| `FeatureSupport`, `Baseline`, `BaselineStatus` | The table row: `es`, `baseline: { status, date }`, `browsers` |
| `EngineBug` | `{ id, engine, fixedIn, chrome, node, nodes, summary }` |
| `CompatTarget`, `CompatOptions` | What the pattern has to run on |
| `Browser`, `EsEdition`, `EngineBugId` | The unions the report is built from |

`compat` is pure and deterministic: the same pattern and target always give a deep-equal report. Nothing in `src/` touches the DOM, Node or a clock.

## Targets

Only `unsupported` depends on the target. The per-feature entries are always complete.

| Target | Unsupported when |
| --- | --- |
| `{ baseline: 'widely' }` (the default) | the feature is not widely available |
| `{ baseline: 'newly' }` | the feature is not supported in every Baseline browser |
| `{ es: 'ES2018' }` | the edition that introduced the feature is later than `ES2018` |
| `{ browsers: { safari: '16.3' } }` | Safari needs a later version than `16.3`, or has no support at all |

Versions are compared as dotted numbers, so `16.4` is later than `16` and `0.10.0` is earlier than `16`.

## Data

`src/data.ts` is generated from `@mdn/browser-compat-data`, the package's only dev dependency besides the workspace ones. The Baseline status follows the Baseline definition: the date a feature became newly available is the latest release date among the Baseline browsers, and it is widely available 30 months after that. The statuses are computed as of 2026-12-01.

Some features have no entry of their own. They are mapped to the entry of the construct that contains them:

| Feature | `@mdn/browser-compat-data` entry |
| --- | --- |
| `literal` | `javascript.regular_expressions.literal_character` |
| `alternation` | `javascript.regular_expressions.disjunction` |
| `group` | `javascript.regular_expressions.non_capturing_group` |
| `quantifier`, `lazy` | `javascript.regular_expressions.quantifier` |
| `capture` | `javascript.regular_expressions.capturing_group` |
| `named-capture` | `javascript.regular_expressions.named_capturing_group` |
| `duplicate-named-capture` | `javascript.regular_expressions.named_capturing_group.duplicate_named_capturing_groups` |
| `backreference` | `javascript.regular_expressions.backreference` |
| `named-backreference` | `javascript.regular_expressions.named_backreference` |
| `dot` | `javascript.regular_expressions.wildcard` |
| `class-escape` | `javascript.regular_expressions.character_class_escape` |
| `class` | `javascript.regular_expressions.character_class` |
| `anchor` | `javascript.regular_expressions.input_boundary_assertion` |
| `word-boundary` | `javascript.regular_expressions.word_boundary_assertion` |
| `lookahead` | `javascript.regular_expressions.lookahead_assertion` |
| `lookbehind` | `javascript.regular_expressions.lookbehind_assertion` |
| `property` | `javascript.regular_expressions.unicode_character_class_escape` |
| `modifiers` | `javascript.regular_expressions.modifier` |
| `class-nested`, `class-set-operation`, `class-string` | `javascript.builtins.RegExp.unicodeSets` |
| `flag-d` | `javascript.builtins.RegExp.hasIndices` |
| `flag-g` | `javascript.builtins.RegExp.global` |
| `flag-i` | `javascript.builtins.RegExp.ignoreCase` |
| `flag-m` | `javascript.builtins.RegExp.multiline` |
| `flag-s` | `javascript.builtins.RegExp.dotAll` |
| `flag-u` | `javascript.builtins.RegExp.unicode` |
| `flag-v` | `javascript.builtins.RegExp.unicodeSets` |
| `flag-y` | `javascript.builtins.RegExp.sticky` |

The editions are not in the data and are part of the mapping table in `scripts/generate-data.ts`.

```bash
# Regenerate src/data.ts after a browser data update, then move AS_OF forward
pnpm --filter @magic-regexp/compat run data
```

A test fails when the committed table differs from what the script writes.

## Engine bugs

`engineBugs` lists the V8 bugs that can change what this pattern matches, for patterns with the shape that can trigger them:

| Bug | Reported when |
| --- | --- |
| `modifier-flag-leak` | the pattern has a `(?i:...)` group |
| `unicode-search-in-surrogate-pair` | the pattern has `\B` and the `u` or `v` flag |
| `end-anchored-astral-class` | the pattern has a class that can match a code point above U+FFFF (an astral member or range, a negated class with an element, or a class or property escape that reaches one) and an end assertion that finishes a top-level alternative, either directly or as the last element of trailing groups |
| `lazy-quantifier-before-assertion` | the pattern has an unbounded lazy quantifier with an assertion later in the same alternative, inside a later group or after the groups around the quantifier |

Both class and quantifier conditions over-approximate: every property escape counts as reaching an astral code point, and the assertion reported for a lazy quantifier is the first one after it anywhere in the alternative.

`fixedIn` is the first V8 version with the fix, and `chrome` and `node` are the first Chrome and Node versions that ship it (`node` is `null` when no Node release has it yet).

## Tests

```bash
pnpm exec vitest run packages/compat

# Longer fuzzing run over random valid patterns: this many patterns per seed
TOOLING_FUZZ_RUNS=10000 pnpm exec vitest run packages/compat
```
