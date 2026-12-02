# @magic-regexp/redos

Finds regular expressions whose match time can blow up, and builds the strings that do it. It backs the unsafe-pattern
finding on [regexp.dev](https://regexp.dev). It is a private workspace package and is not part of the `magic-regexp`
runtime.

The scan reads a pattern parsed by [`@magic-regexp/engine`](../engine) and proposes the places worth attacking: a repeat
inside a repeat, branches of a quantified group that can match the same text, and two repeats in one sequence that can
split the same run between them, even with a literal or an optional part in between that both sides accept. For each it
builds a prefix, a pump and a suffix, then the interpreter runs that attack string at doubling pump counts.

```ts
import { parse } from '@magic-regexp/engine'
import { analyse } from '@magic-regexp/redos'

const report = analyse(parse('(a+)+b'))

report.unsafe // true
report.growth // 'exponential'
report.reason // '`(a+)+` repeats a repeat, so the work for a run of `a+` with no `b` after it roughly doubles ...'
report.short.text // 'aaaa'
report.short.stepsByPosition // events per input offset for that string
report.long.text // 'a'.repeat(32)
report.long.aborted // true, the run hit the step budget
```

## Reading a report

`{ unsafe: false }` means the pattern could not be made to backtrack faster than its input grows. Otherwise:

| field | |
| --- | --- |
| `reason` | one sentence that quotes the responsible part of the pattern |
| `node` | node id of the quantifier responsible, as an index into the `ParsedRegExp` node list |
| `growth` | `'exponential'` or `'polynomial'`, with `degree` for polynomial |
| `short` | an attack string of at most 16 characters, its step count and the count per input offset |
| `long` | the same attack with more repeats, up to the length budget |

Step counts come from the interpreter, so they line up with the visualiser. `long.aborted` means the run was stopped at
the step budget rather than completed.

## What is not counted

Growth is read from the **first match attempt**, not from the whole `test` call. Searching from every start position costs
O(n^2) for any pattern that has to fail at every offset, so counting it would report almost every unanchored pattern.
`/\s+$/` on a long run of spaces followed by one other character is the clearest case: each attempt is linear, the search
is quadratic, and neither says anything about backtracking. `a+b` has the same shape.

The strings a report carries are still run with `test` semantics, over every start position, because that is how the site
runs strings.

This is a deliberate choice, not a limitation of the interpreter, and it is the one to revisit if the site should report
the cost a visitor actually pays rather than the cost of one attempt. Moving the measurement to the whole call is a small
change; the safe list would shrink to anchored patterns only.

## Options

| option | default | |
| --- | --- | --- |
| `maxSteps` | `200000` | events one probe may emit before the interpreter stops it |
| `maxLength` | `64` | longest attack string to build, in UTF-16 code units |

## API

```ts
function analyse(parsed: ParsedRegExp, options?: RedosOptions): RedosReport
```

`RedosReport` is `RedosUnsafe | RedosSafe`. The types are exported alongside it: `RedosOptions`, `RedosGrowth`, `Growth`,
`RedosShortProbe`, `RedosLongProbe`.
