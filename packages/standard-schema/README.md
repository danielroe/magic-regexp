# @magic-regexp/standard-schema

> A [Standard Schema](https://standardschema.dev) validator built from a magic-regexp input

[Standard Schema](https://standardschema.dev) is one interface that validation and form libraries accept, so a schema can be used by more than the library that built it. This package turns a [magic-regexp](https://regexp.dev) input into one, and keeps the type of the text the input matches as the validated output.

`magic-regexp` is a peer dependency, and this package has no other runtime dependencies.

## Installation

```bash
npm install @magic-regexp/standard-schema magic-regexp
```

## Usage

```ts
import type { StandardSchemaV1 } from '@magic-regexp/standard-schema'
import { toStandardSchema } from '@magic-regexp/standard-schema'
import { digit, exactly, letter, oneOrMore } from 'magic-regexp'

const slug = toStandardSchema(exactly(oneOrMore(letter), '-', oneOrMore(digit)))

slug['~standard'].validate('hello-42')
// { value: 'hello-42' }

slug['~standard'].validate('hello')
// { issues: [{ message: 'Expected a string matching /^(?:[a-zA-Z]+-\d+)$/' }] }

type Slug = StandardSchemaV1.InferOutput<typeof slug>
// `${string}-${string}`
```

The pattern is anchored, so a string is valid when it matches all of the input rather than a part of it. The flags the pattern needs are added for you: `u` for a Unicode property, `v` for set notation or a property of strings. Literal text that only looks like syntax, such as `a--b`, adds nothing.

Any library that takes a Standard Schema, such as [TanStack Form](https://tanstack.com/form), can use the object as it is, and reads the output type above from `InferOutput`.

## API

| Export | Contents |
| --- | --- |
| `toStandardSchema(input)` | A Standard Schema for a `magic-regexp` input. `~standard` is version 1, its vendor is `magic-regexp`, and `validate` is synchronous: it returns `{ value }` with the string, or `{ issues }` when the value is not a string or does not match. |
| `StandardSchemaV1` | The Standard Schema interface and its namespace (`InferInput`, `InferOutput`, `Result`, `Issue`), copied from the specification so that no other package is needed. |

## License

Made with ❤️

Published under [MIT License](./LICENCE).
