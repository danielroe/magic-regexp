import type { Program } from '../../src'

import { exec } from '../../src'

type Span = [start: number, end: number]

/** Everything observable about one `RegExp.prototype.exec` call. */
export interface Outcome {
  lastIndex: number
  match: null | {
    index: number
    captures: (string | undefined)[]
    groups: Record<string, string | undefined> | undefined
    indices: (Span | undefined)[] | undefined
    indexGroups: Record<string, Span | undefined> | undefined
  }
}

export function nativeOutcome(source: string, flags: string, input: string, lastIndex = 0): Outcome {
  const regexp = new RegExp(source, flags)
  regexp.lastIndex = lastIndex
  const result = regexp.exec(input)
  return {
    lastIndex: regexp.lastIndex,
    match: result && {
      index: result.index,
      captures: [...result],
      groups: result.groups && { ...result.groups },
      indices: result.indices && [...result.indices],
      indexGroups: result.indices?.groups && { ...result.indices.groups },
    },
  }
}

/** The same call through the interpreter, or `aborted` when it ran out of steps. */
export function engineOutcome(program: Program, input: string, lastIndex = 0, maxSteps?: number): Outcome | 'aborted' {
  const result = exec(program, input, { lastIndex, maxSteps })
  if (result.status === 'aborted')
    return 'aborted'
  if (!result.captures)
    return { lastIndex: result.lastIndex, match: null }

  const { groups, flags } = program.parsed
  const spans: (Span | undefined)[] = []
  for (let i = 0; i < result.captures.length; i += 2) {
    spans.push(result.captures[i]! < 0
      ? undefined
      : [result.captures[i]!, result.captures[i + 1]!])
  }
  const captures = spans.map(span => span && input.slice(span[0], span[1]))

  let named: Record<string, string | undefined> | undefined
  let namedSpans: Record<string, Span | undefined> | undefined
  groups.forEach((group, index) => {
    if (group.name === null)
      return
    named ??= Object.create(null) as Record<string, string | undefined>
    namedSpans ??= Object.create(null) as Record<string, Span | undefined>
    if (group.name in named && captures[index + 1] === undefined)
      return
    named[group.name] = captures[index + 1]
    namedSpans[group.name] = spans[index + 1]
  })

  return {
    lastIndex: result.lastIndex,
    match: {
      index: spans[0]![0],
      captures,
      groups: named && { ...named },
      indices: flags.hasIndices ? spans : undefined,
      indexGroups: flags.hasIndices && namedSpans
        ? { ...namedSpans }
        : undefined,
    },
  }
}
