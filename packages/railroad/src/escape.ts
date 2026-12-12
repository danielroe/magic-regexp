// eslint-disable-next-line no-control-regex -- XML 1.0 has no representation for these code points
const INVALID_XML = /[\u0000-\u0008\v\f\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu

/**
 * Text content for an SVG element. XML 1.0 forbids the C0 control characters and the surrogates outright, so they become the replacement character. Matching one code point at a time leaves a valid surrogate pair, such as an emoji, alone.
 */
export function escapeText(value: string): string {
  return value
    .replace(INVALID_XML, '\uFFFD')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
