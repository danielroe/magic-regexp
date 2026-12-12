# @magic-regexp/railroad

Railroad diagram geometry and SVG for a parsed regular expression. It backs the diagram on [regexp.dev](https://regexp.dev)'s playground. It is a private workspace package and is not part of the `magic-regexp` runtime.

Every function takes a `ParsedRegExp` from [`@magic-regexp/engine`](../engine), so node ids and source offsets line up with every other reading of the same pattern.

```ts
import { parse } from '@magic-regexp/engine'
import { layout, toSvg } from '@magic-regexp/railroad'

const diagram = layout(parse(String.raw`(?<year>\d{4})`))

diagram.boxes[0] // { node: 5, kind: 'set', label: '\\d', x: 53, y: 52, width: 32.8, ... }
diagram.frames[0] // { node: 2, kind: 'capture', number: 1, name: 'year', ... }

toSvg(diagram) // a standalone <svg> string
```

`layout` is a pure function. Text is measured with a fixed monospace advance, so the geometry is the same in a browser, at build time and in a test, with no font to load and no DOM to query. `toSvg` writes class names and `data-node` attributes and decides no colour, type or role of its own, so the caller styles the diagram with CSS and gives it its accessible name.

## What it draws

A sequence runs left to right on one rail. The branches of an alternation stack, each centred on its own width, with a curve on both sides. An optional part is a bypass line above the element. A repeat is a loop back below it, labelled above with the count, as in `2 to 5 times`. A capturing group, a lookaround or a modifier group is a frame around its content, and the frame's label says what it is: a capture number and its name, `lookahead`, `ignoring case`. A plain `(?:...)` group only groups, so it gets no frame. Consecutive literal characters merge into one box.

| Field | Contents |
| --- | --- |
| `boxes` | Literal runs, sets, classes, anchors and backreferences, with `kind`, the source `start`/`end` and every node id they cover in `nodes` |
| `frames` | Capturing groups with `number` and `name`, lookarounds with `negative`, and modifier groups with `flags`, each with a label and the `rail` height it opens at |
| `loops` | One region per quantifier, with `min`, `max`, `lazy` and the label |
| `paths` | Connector path data, tagged with the node it belongs to and with `kind`: `rail`, `bypass` or `loop` |
| `entry`, `exit` | Where the rail starts and ends |

## API

| Function | |
| --- | --- |
| `layout(parsed, options?)` | Lays the pattern out in CSS px and returns a `Diagram` |
| `toSvg(diagram)` | Renders a `Diagram` as a standalone SVG document |

`options` are `charWidth` (advance of one character at the diagram's font size, 8.4 for Overpass Mono at 14px), `boxPadding` (8), `gap` (12) and `boxHeight` (22).

## Tests

`test/fixtures/semver.svg` is the exact output for the pattern in `examples/semver.ts`; `test/layout.test.ts` gives the geometry of six small patterns. The property test checks what has to hold for any valid pattern: no two boxes overlap, everything sits inside the diagram, every atom is covered by exactly one box, every quantifier carries its label, no line crosses a frame's label or a frame's border except at its rail, and the SVG is well formed.

```bash
pnpm exec vitest run packages/railroad

# Longer fuzzing run: this many random patterns
TOOLING_FUZZ_RUNS=10000 pnpm exec vitest run packages/railroad
```
