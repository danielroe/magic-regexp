# @magic-regexp/redos

Finds regular expressions whose match time can blow up, and builds the strings that do it. It backs the unsafe-pattern
finding on [regexp.dev](https://regexp.dev). It is a private workspace package and is not part of the `magic-regexp`
runtime.

The scan reads a pattern parsed by [`@magic-regexp/engine`](../engine) and proposes the places worth attacking: a repeat
inside a repeat, branches of a quantified group that can match the same text, two repeats in one sequence that can split
the same run between them, even with a literal or an optional part in between that both sides accept, and a repeat whose
run every attempt has to scan again. For each it builds a prefix, a pump and a suffix, then the interpreter runs that
attack string at doubling pump counts.

```ts
import { parse } from '@magic-regexp/engine'
import { analyse } from '@magic-regexp/redos'

const report = analyse(parse('(a+)+b'))

report.unsafe // true
report.cause // 'backtracking'
report.growth // 'exponential'
report.reason // '`(a+)+` repeats a repeat, so the work for a run of `a+` with no `b` after it roughly doubles ...'
report.short.text // 'aaaa'
report.short.stepsByPosition // events per input offset for that string
report.long.text // 'a'.repeat(32)
report.long.aborted // true, the run hit the step budget
```

## Reading a report

`{ unsafe: false }` means the whole `test` call could not be shown to grow faster than the input. Otherwise:

| field | |
| --- | --- |
| `reason` | one sentence that quotes the responsible part of the pattern |
| `node` | node id of the quantifier responsible, as an index into the `ParsedRegExp` node list |
| `cause` | `'backtracking'` or `'retries'`, see below |
| `growth` | `'exponential'` or `'polynomial'`, with `degree` for polynomial |
| `short` | an attack string of at most 16 characters, its step count and the count per input offset |
| `long` | the same attack with more repeats, up to the length budget |

Step counts come from the interpreter, so they line up with the visualiser. `long.aborted` means the run was stopped at
the step budget rather than completed.

## What is counted

Growth is read from the whole `test` call: the interpreter counts every start position from the first to the last, the way
`RegExp.prototype.test` tries them, and `growth` and both step counts come from the same doubling pump counts.

`cause` says which part of that call grows:

- `'backtracking'` when one attempt at one start position already costs more than linear time.
- `'retries'` when each attempt is linear and only repeating it from every later position is not. `/\s+$/` is the clearest
  case: on a long run of spaces followed by one other character every attempt scans what is left of the run, so the call
  takes about four times as long each time the input doubles. When both hold, the report is `'backtracking'`.

Later start positions cost nothing for a pattern anchored with `^` and no `m` flag, and a sticky search only tries
`lastIndex`. Those patterns are still reported for what one attempt costs, never for retries. A repeat inside a lookaround
is not a retries candidate either, because a native engine only needs to know that the lookaround matched. The cost is a
miss: `(?=a+b)` really is quadratic, and is not reported.

## Options

| option | default | |
| --- | --- | --- |
| `maxSteps` | `200000` | events one probe may emit before the interpreter stops it |
| `maxLength` | `64` | longest attack string a report carries, in UTF-16 code units |

## API

```ts
function analyse(parsed: ParsedRegExp, options?: RedosOptions): RedosReport
```

`RedosReport` is `RedosUnsafe | RedosSafe`. The types are exported alongside it: `RedosOptions`, `RedosCause`,
`RedosGrowth`, `Growth`, `RedosShortProbe`, `RedosLongProbe`.
