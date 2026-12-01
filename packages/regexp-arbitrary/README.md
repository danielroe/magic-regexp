# @magic-regexp/regexp-arbitrary

A [fast-check](https://fast-check.dev) arbitrary that generates `{ source, flags }` pairs which
`new RegExp(source, flags)` accepts, covering the whole ES2025 pattern grammar. It is private to
this repository, and the converter round-trip test uses it.

```ts
import { regexpArbitrary } from '@magic-regexp/regexp-arbitrary'
import fc from 'fast-check'

fc.assert(fc.property(regexpArbitrary(), ({ source, flags }) => {
  void new RegExp(source, flags) // every pair builds a valid pattern
}))
```

## What it generates

Literals and escapes (control, hex, `\u{...}`, identity escapes, and the legacy octal and Annex B
forms that only exist outside unicode mode, such as `]`, `{`, `\8`, `\d-x` and `(?=a)*`), `.`,
character class escapes, classes and ranges, negated classes, `v`-mode classes (nested classes,
`&&`, `--`, `\q{...}`, properties of strings), unicode properties (general categories, scripts,
binary properties, with and without `=`), anchors, word boundaries, lookahead and lookbehind,
capturing, named (including duplicate names across alternatives), non-capturing and modifier
groups, numbered and named backreferences (including forward references and references to a group
that may not have matched), every quantifier form greedy and lazy, alternation including empty
alternatives, and every flag from `dgimsuvy`, never `u` together with `v`.

Patterns are valid by construction, small by default (a depth of 3, quantifier counts up to 3 and
sources of at most 60 characters), reproducible from a seed, and shrink towards short patterns. A
validation filter drops any pair that breaks one of those promises.

## Options

| option | default | |
| --- | --- | --- |
| `depth` | `3` | maximum nesting of groups, character classes and lookarounds |
| `maxRepeat` | `3` | largest count a quantifier may use |
| `maxLength` | `60` | longest source a pattern may have |
| `flags` | `dgimsyuv` | flags a pattern may be given; `u` and `v` also select which unicode mode the source is built for |
| `features` | every feature | the only syntax features a pattern may use |
| `unicodeSets` | `true` | allow `v`-mode syntax |
| `lookaround` | `true` | allow lookahead and lookbehind |
| `backreferences` | `true` | allow numbered and named backreferences |
| `modifiers` | `true` | allow `(?i:...)` groups |
| `properties` | `true` | allow `\p{...}` and `\P{...}` |
| `annexB` | `true` | allow the legacy syntax that only exists outside unicode mode |
| `regularSubset` | `false` | no backreferences and no lookaround, for tools that need a regular pattern |
| `safe` | `false` | no `*`, `+` or `{n,}`, and no repetition inside a repetition, so a match does work proportional to the input length |

`features` is the fine-grained form of the toggles: pass the exact set of constructs a consumer
understands, and anything a pattern's source holds beyond it is dropped. `FEATURES` lists the
names, and `featuresOf(source, flags)` reports what a source uses.

```ts
import { FEATURES, regexpArbitrary } from '@magic-regexp/regexp-arbitrary'

// literals, alternation and flags, nothing else
const flags = FEATURES.filter(name => name.startsWith('flag-'))
const plain = regexpArbitrary({
  features: new Set(['literal', 'alternation', ...flags])
})

// a pattern that stays regular and that a long input cannot make expensive
const budgeted = regexpArbitrary({
  regularSubset: true,
  safe: true,
  depth: 2,
  maxRepeat: 2
})
```

## Building inputs

`alphabet(options)` returns the characters a generated pattern can contain, plus the ones worth
feeding back in: line terminators, a non-ASCII letter, a surrogate pair and a lone surrogate in
unicode mode, and the case folding exceptions (`ſ` U+017F, `K` U+212A, `ß`, `ẞ`, `İ`, `ı`) under
`i`.

```ts
import { alphabet } from '@magic-regexp/regexp-arbitrary'

const characters = alphabet({ flags: 'iuv' })
```

## Commands

`pnpm test` from the repository root discovers this package's tests along with the rest of the
suite, and the root `pnpm lint` and `pnpm exec tsc --noEmit` cover it too.
