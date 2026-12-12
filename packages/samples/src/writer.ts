/**
 * A buffer of text built left to right, with the lookahead and lookbehind of a pattern written into it without moving the
 * cursor. Positions are signed offsets, so the context a lookbehind needs can sit before the start of the text.
 */
export interface Writer {
  /** Writes `text` where the cursor is and moves the cursor past it. */
  write: (text: string) => void
  /** Writes `text` where the cursor is, as a lookahead reads it, and leaves the cursor alone. */
  ahead: (text: string) => void
  /** Writes `text` ending at the cursor, as a lookbehind reads it, and leaves the cursor alone. */
  behind: (text: string) => void
  /** Gives up on this text, whatever is written later. */
  fail: () => void
  /** Whether the text has already broken a rule, so writing more cannot make it valid. */
  failed: () => boolean
  /** Offset the next `write` goes to. */
  cursor: () => number
  /** The character written just before the cursor, if any. */
  last: () => string | undefined
  /** The text between two positions already written, for a capture group. */
  slice: (start: number, end: number) => string
  /** The whole text, or `null` when two pieces disagree or it grew past `maxLength`. */
  text: () => string | null
}

export function createWriter(maxLength: number): Writer {
  const cells = new Map<number, string>()
  let at = 0
  let lowest = 0
  let highest = -1
  let ok = true

  function put(start: number, text: string) {
    for (let index = 0; index < text.length; index++) {
      const key = start + index
      const unit = text[index]!
      const known = cells.get(key)
      if (known === undefined) {
        cells.set(key, unit)
        if (key < lowest)
          lowest = key
        if (key > highest)
          highest = key
      }
      else if (known !== unit) {
        ok = false
        return
      }
    }
    if (highest - lowest + 1 > maxLength)
      ok = false
  }

  return {
    write(text) {
      put(at, text)
      at += text.length
    },
    ahead(text) {
      put(at, text)
    },
    behind(text) {
      put(at - text.length, text)
    },
    fail() {
      ok = false
    },
    failed: () => !ok,
    cursor: () => at,
    last: () => cells.get(at - 1),
    slice(start, end) {
      let out = ''
      for (let key = start; key < end; key++)
        out += cells.get(key)!
      return out
    },
    text() {
      if (!ok)
        return null
      let out = ''
      for (let key = lowest; key <= highest; key++)
        out += cells.get(key)!
      return out
    },
  }
}
