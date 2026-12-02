import type { AST } from '@eslint-community/regexpp'

/**
 * Words for the general categories (by short and long name), the binary properties and the
 * properties of strings a pattern can name. Anything else is described by its property name.
 */
const WORDS: Readonly<Record<string, string>> = {
  L: 'a letter',
  Letter: 'a letter',
  LC: 'a letter with a case',
  Cased_Letter: 'a letter with a case',
  Lu: 'an uppercase letter',
  Uppercase_Letter: 'an uppercase letter',
  Ll: 'a lowercase letter',
  Lowercase_Letter: 'a lowercase letter',
  Lt: 'a title case letter',
  Titlecase_Letter: 'a title case letter',
  Lm: 'a modifier letter',
  Modifier_Letter: 'a modifier letter',
  Lo: 'a letter from a script without case',
  Other_Letter: 'a letter from a script without case',
  M: 'a mark',
  Mark: 'a mark',
  Mn: 'a non-spacing mark',
  Nonspacing_Mark: 'a non-spacing mark',
  Mc: 'a spacing mark',
  Spacing_Mark: 'a spacing mark',
  Me: 'an enclosing mark',
  Enclosing_Mark: 'an enclosing mark',
  N: 'a number',
  Number: 'a number',
  Nd: 'a digit',
  Decimal_Number: 'a digit',
  Nl: 'a letter number',
  Letter_Number: 'a letter number',
  No: 'another kind of number',
  Other_Number: 'another kind of number',
  P: 'a punctuation mark',
  Punctuation: 'a punctuation mark',
  Pc: 'a connector',
  Connector_Punctuation: 'a connector',
  Pd: 'a dash',
  Dash_Punctuation: 'a dash',
  Ps: 'an opening bracket',
  Open_Punctuation: 'an opening bracket',
  Pe: 'a closing bracket',
  Close_Punctuation: 'a closing bracket',
  Pi: 'an opening quote',
  Initial_Punctuation: 'an opening quote',
  Pf: 'a closing quote',
  Final_Punctuation: 'a closing quote',
  Po: 'another kind of punctuation',
  Other_Punctuation: 'another kind of punctuation',
  S: 'a symbol',
  Symbol: 'a symbol',
  Sc: 'a currency symbol',
  Currency_Symbol: 'a currency symbol',
  Sk: 'a modifier symbol',
  Modifier_Symbol: 'a modifier symbol',
  Sm: 'a mathematical symbol',
  Math_Symbol: 'a mathematical symbol',
  So: 'another kind of symbol',
  Other_Symbol: 'another kind of symbol',
  Z: 'a separator',
  Separator: 'a separator',
  Zs: 'a space',
  Space_Separator: 'a space',
  Zl: 'a line separator',
  Line_Separator: 'a line separator',
  Zp: 'a paragraph separator',
  Paragraph_Separator: 'a paragraph separator',
  C: 'a control or unassigned character',
  Other: 'a control or unassigned character',
  Cc: 'a control character',
  Control: 'a control character',
  Cf: 'a format character',
  Format: 'a format character',
  Co: 'a private use character',
  Private_Use: 'a private use character',
  Cs: 'a surrogate',
  Surrogate: 'a surrogate',
  Cn: 'an unassigned character',
  Unassigned: 'an unassigned character',

  Any: 'any character',
  ASCII: 'an ASCII character',
  ASCII_Hex_Digit: 'a hexadecimal digit',
  Alphabetic: 'an alphabetic character',
  Assigned: 'an assigned character',
  Case_Ignorable: 'a character that case matching looks past',
  Cased: 'a character with a case',
  Dash: 'a dash',
  Default_Ignorable_Code_Point: 'an invisible character',
  Diacritic: 'a diacritic',
  Emoji: 'an emoji',
  Emoji_Component: 'a part of an emoji',
  Emoji_Modifier: 'an emoji skin tone',
  Emoji_Modifier_Base: 'a character that takes an emoji skin tone',
  Emoji_Presentation: 'an emoji drawn as a picture',
  Extended_Pictographic: 'a picture character',
  Hex_Digit: 'a hexadecimal digit',
  ID_Continue: 'a character that can continue an identifier',
  ID_Start: 'a character that can start an identifier',
  Ideographic: 'an ideographic character',
  Join_Control: 'a zero-width joiner or non-joiner',
  Lowercase: 'a lowercase character',
  Math: 'a mathematical character',
  Noncharacter_Code_Point: 'a noncharacter code point',
  Pattern_Syntax: 'a character used in pattern syntax',
  Pattern_White_Space: 'a whitespace character',
  Quotation_Mark: 'a quotation mark',
  Radical: 'a radical',
  Regional_Indicator: 'a regional indicator',
  Sentence_Terminal: 'a punctuation mark that ends a sentence',
  Soft_Dotted: 'a letter with a soft dot',
  Terminal_Punctuation: 'a punctuation mark that ends a clause',
  Unified_Ideograph: 'a unified ideograph',
  Uppercase: 'an uppercase character',
  Variation_Selector: 'a variation selector',
  White_Space: 'a whitespace character',
  XID_Continue: 'a character that can continue an identifier',
  XID_Start: 'a character that can start an identifier',

  Basic_Emoji: 'a basic emoji',
  Emoji_Keycap_Sequence: 'an emoji keycap sequence',
  RGI_Emoji: 'an emoji sequence',
  RGI_Emoji_Flag_Sequence: 'an emoji flag',
  RGI_Emoji_Modifier_Sequence: 'an emoji with a skin tone',
  RGI_Emoji_Tag_Sequence: 'an emoji tag sequence',
  RGI_Emoji_ZWJ_Sequence: 'an emoji sequence joined with zero-width joiners',
}

const GENERAL_CATEGORY_KEYS = new Set(['General_Category', 'gc'])
const SCRIPT_KEYS = new Set([
  'Script',
  'Script_Extensions',
  'sc',
  'scx',
])

/** Words for the whole Unicode property escape, negated or not. */
export function describeProperty(node: AST.UnicodePropertyCharacterSet): string {
  const words = propertyWords(node)
  return node.negate
    ? `anything but ${words}`
    : words
}

function propertyWords(node: AST.UnicodePropertyCharacterSet): string {
  const { key } = node
  const value = node.value ?? ''
  const name = value === ''
    ? key
    : `${key}=${value}`
  if (value === '' || GENERAL_CATEGORY_KEYS.has(key)) {
    const words = WORDS[value === ''
      ? key
      : value]
    if (words)
      return words
  }
  if (SCRIPT_KEYS.has(key) && /^[A-Z][a-z]+$/.test(value)) {
    const article = /^[AEIOU]/.test(value)
      ? 'an'
      : 'a'
    return `${article} ${value} character`
  }
  return `a character in the Unicode property ${name}`
}
