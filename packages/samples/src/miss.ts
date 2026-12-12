import type { Rng } from './rng'

import { nextInt } from './rng'

/** One small change to a match. */
export interface Edit {
  kind: 'delete' | 'insert' | 'replace'
  /** Offset in the match the change applies at. */
  at: number
  /** Code units of the match the change takes out. */
  size: number
  /** Text the change puts in. */
  text: string
}

/** The text an edit makes of `source`. */
export function applyEdit(source: string, edit: Edit): string {
  return source.slice(0, edit.at) + edit.text + source.slice(edit.at + edit.size)
}

/** Characters a near miss swaps in, so that the change is plausible for the text it lands in. */
const SWAPS = ['a', '1', '-', ' ', 'x', 'Z', '_', '.']

/** Every one and two character edit of `text`, the deletions first. */
export function edits(text: string, rng: Rng): Edit[] {
  const list: Edit[] = []
  const start = nextInt(rng, SWAPS.length)
  const swaps = [SWAPS[start]!, SWAPS[(start + 1) % SWAPS.length]!]

  for (const size of [1, 2]) {
    for (let at = 0; at + size <= text.length; at++)
      list.push({ kind: 'delete', at, size, text: '' })
  }
  for (const size of [1, 2]) {
    for (let at = 0; at + size <= text.length; at++) {
      for (const swap of swaps) {
        if (text.slice(at, at + size) !== swap) {
          list.push({
            kind: 'replace',
            at,
            size,
            text: swap,
          })
        }
      }
    }
  }
  for (let at = 0; at <= text.length; at++) {
    for (const swap of swaps) {
      list.push({
        kind: 'insert',
        at,
        size: 0,
        text: swap,
      })
    }
  }
  return list
}
