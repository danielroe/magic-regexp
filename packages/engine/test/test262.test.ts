import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compileSupported, expectAgreement, nativeAccepts, parserAccepts } from './support/differential'

interface Harvest {
  file: string
  syntax: [source: string, flags: string][]
  exec: [source: string, flags: string, input: string, lastIndex: number][]
}

const [, ...harvest] = readFileSync(new URL('./fixtures/test262.ndjson', import.meta.url), 'utf8')
  .trimEnd()
  .split('\n')
  .map(line => JSON.parse(line) as Harvest)

const directories = new Map<string, Harvest[]>()
for (const entry of harvest) {
  const directory = entry.file.slice(0, entry.file.lastIndexOf('/'))
  directories.set(directory, [
    ...directories.get(directory) ?? [],
    entry,
  ])
}

describe('test262', () => {
  it('the parser accepts exactly the patterns native RegExp accepts', () => {
    const disagreements = harvest.flatMap(({ file, syntax }) => syntax
      .filter(([source, flags]) => parserAccepts(source, flags) !== nativeAccepts(source, flags))
      .map(([source, flags]) => `${file}: /${source}/${flags}`))
    expect(disagreements).toEqual([])
  })

  for (const [directory, files] of directories) {
    const calls = files.flatMap(({ exec }) => exec)
    if (!calls.length)
      continue
    it(`exec calls of ${directory} agree with native RegExp`, (context) => {
      let ran = 0
      for (const [source, flags, input, lastIndex] of calls) {
        const program = compileSupported(source, flags)
        if (!program)
          continue
        expect(expectAgreement(program, input, lastIndex), `/${source}/${flags} finishes within the step limit`).toBe(true)
        ran++
      }
      if (!ran)
        context.skip()
    })
  }
})
