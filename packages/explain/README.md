# @magic-regexp/explain

A plain-English reading of a regular expression: an ordered list of steps a reader follows from top to bottom, so someone who has never seen regex syntax can see what the pattern does. It backs the explanation panel on [regexp.dev](https://regexp.dev), and is a private workspace package rather than part of the `magic-regexp` runtime.

The pattern arrives as a `ParsedRegExp` from [`@magic-regexp/engine`](../engine), so a step names the same nodes the regex, the magic-regexp code and the diagram use, and every range is a UTF-16 offset into the source. Steps nest for groups, choices, lookarounds and repetitions. The words inside a step either stand alone or point at the part of the pattern they describe, so the site can highlight it.

```ts
import { parse } from '@magic-regexp/engine'
import { explain } from '@magic-regexp/explain'

const { steps, flags } = explain(parse('\\d{4}-\\d{2}', 'i'))

steps[0].text
// [{ node: 3, start: 0, end: 2, text: 'a digit' }, ', exactly 4 times']
steps[1].text
// ['the character -']
flags
// 'ignoring case'
```

## API

| Export | Contents |
| --- | --- |
| `explain(parsed)` | The `Explanation` for a pattern |
| `Explanation` | `steps`, read from top to bottom, and the `flags` line |
| `Step` | One line: the `node` it describes, its `start` and `end`, its `text`, and its `children` |
| `StepText` | Words of its own, or a `StepReference` |
| `StepReference` | The `node` a phrase stands for, with its `start`, `end` and the `text` itself |

## Layout

| Path | Contents |
| --- | --- |
| `src/explain.ts` | Builds the steps for every node kind |
| `src/characters.ts` | Words for a character, naming the invisible ones |
| `src/properties.ts` | Words for Unicode property escapes |
| `src/flags.ts` | The flags line, and the words for modifier groups |

## Tests

Every node kind and every quantifier form has a table test with the exact words it produces, and the five patterns in `examples/` are spelled out in full. Over random patterns from `@magic-regexp/regexp-arbitrary`, every offset of the source has to fall inside a step, every reference has to point at the node it names, and two calls have to agree.

```bash
pnpm exec vitest run packages/explain

# Longer fuzzing run: this many random patterns
TOOLING_FUZZ_RUNS=10000 pnpm exec vitest run packages/explain
```
