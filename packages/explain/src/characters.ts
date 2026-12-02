/** Control, format and separator characters, which leave no mark a reader can see. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Z}]/u

/** Characters a reader needs named rather than shown. */
const NAMES = new Map<number, string>([
  [0x00, 'a null character'],
  [0x07, 'a bell'],
  [0x08, 'a backspace'],
  [0x09, 'a tab'],
  [0x0A, 'a line feed'],
  [0x0B, 'a vertical tab'],
  [0x0C, 'a form feed'],
  [0x0D, 'a carriage return'],
  [0x1B, 'an escape character'],
  [0x20, 'a space'],
  [0x7F, 'a delete character'],
  [0x85, 'a next line character'],
  [0xA0, 'a non-breaking space'],
  [0xAD, 'a soft hyphen'],
  [0x2002, 'an en space'],
  [0x2003, 'an em space'],
  [0x2007, 'a figure space'],
  [0x2009, 'a thin space'],
  [0x200B, 'a zero-width space'],
  [0x200C, 'a zero-width non-joiner'],
  [0x200D, 'a zero-width joiner'],
  [0x2028, 'a line separator'],
  [0x2029, 'a paragraph separator'],
  [0x202F, 'a narrow no-break space'],
  [0x2060, 'a word joiner'],
  [0x3000, 'an ideographic space'],
  [0xFEFF, 'a byte order mark'],
])

/** Whether a character is a plain mark on the page, so adjacent ones can be shown as one text. */
export function isPlainCharacter(value: number): boolean {
  return !INVISIBLE.test(String.fromCodePoint(value))
}

/** Whether case folding of the pattern changes what a character matches. */
export function isCased(value: number): boolean {
  const character = String.fromCodePoint(value)
  return character.toLowerCase() !== character.toUpperCase()
}

/** One code point of every script that has case, so a wide range can be answered without scanning it. */
const CASED_PROBES = [
  0x41,
  0x61,
  0xC0,
  0x100,
  0x391,
  0x410,
  0x531,
  0x10A0,
  0x13A0,
  0x2C60,
  0xFF21,
  0x10400,
  0x104B0,
  0x1E900,
]

/** How far into a range to look before treating it as wide. */
const RANGE_SCAN_LIMIT = 0x1000

/**
 * Whether the `i` flag changes which characters a range of code points matches. A narrow range is
 * scanned, a wide one is probed at one code point of every script that has case.
 */
export function rangeHasCase(min: number, max: number): boolean {
  if (max - min >= RANGE_SCAN_LIMIT)
    return CASED_PROBES.some(value => value >= min && value <= max)
  for (let value = min; value <= max; value++) {
    if (isCased(value))
      return true
  }
  return false
}

/** Words for one character, named when it is invisible or a space. */
export function describeCharacter(value: number): string {
  const name = NAMES.get(value)
  if (name)
    return name
  if (!isPlainCharacter(value))
    return `the character U+${value.toString(16).toUpperCase().padStart(4, '0')}`
  return `the character ${String.fromCodePoint(value)}`
}
