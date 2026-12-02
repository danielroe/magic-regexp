# @magic-regexp/redos

Finds regular expressions whose match time can blow up, and builds the strings that do it. It backs the unsafe-pattern
finding on [regexp.dev](https://regexp.dev). It is a private workspace package and is not part of the `magic-regexp`
runtime.

The scan reads a pattern parsed by [`@magic-regexp/engine`](../engine), proposes the places worth attacking, then builds a
prefix, a pump and a suffix for each one. The interpreter runs the attack string at doubling pump counts and reports the
pattern only when the growth beats the pattern's own linear cost.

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

## Options

| option | default | |
| --- | --- | --- |
| `maxSteps` | `200000` | events one probe may emit before the interpreter stops it |
| `maxLength` | `64` | longest attack string to build, in UTF-16 code units |

## API

```ts
function analyse(parsed: ParsedRegExp, options?: RedosOptions): RedosReport
```

`RedosReport` is `RedosUnsafe | RedosSafe`. The types are exported alongside it: `RedosOptions`, `RedosGrowth`,
`RedosShortProbe`, `RedosLongProbe`.
