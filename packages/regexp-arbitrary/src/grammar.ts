import type { Feature } from './features'
import type { ResolvedOptions } from './options'

import fc from 'fast-check'

import { DIGITS, LETTERS, NON_ASCII, PUNCTUATION } from './alphabet'

export type Mode = 'none' | 'u' | 'v'

interface Piece {
  source: string
}

const SLOT = '\u0001'

/** A group name that is only resolved once the whole pattern is known. */
function slot(key: string): string {
  return `${SLOT}${key}${SLOT}`
}

const SLOT_RE = new RegExp(`${SLOT}([0-9a-z]+)${SLOT}`, 'g')

/**
 * Gives every slot a name. A slot is only ever spelled by its definitions and the references to
 * it, so the names are unique per pattern, which keeps `(?<a>x)\k<a>` valid, and the two
 * definitions sharing the `duplicate` slot reproduce duplicate names across alternatives.
 */
export function resolveSlots(source: string): string {
  const names = new Map<string, string>([
    ['d', 'duplicate'],
  ])

  return source.replace(SLOT_RE, (_, key: string) => {
    let name = names.get(key)
    if (name === undefined) {
      name = `group${names.size}`
      names.set(key, name)
    }
    return name
  })
}

function piece(source: string): Piece {
  return { source }
}

function joinParts(parts: Piece[]): Piece {
  return piece(parts.map(part => part.source).join(''))
}

function weighted<T>(weight: number, arbitrary: fc.Arbitrary<T>): { weight: number, arbitrary: fc.Arbitrary<T> } {
  return { weight, arbitrary }
}

function combine<A, B>(first: A | undefined, second: B | undefined, build: (first: A, second: B) => fc.Arbitrary<Piece>): fc.Arbitrary<Piece> | undefined {
  if (first === undefined || second === undefined)
    return undefined
  return build(first, second)
}

/** Plain atoms only outside unicode mode. */
const LEGACY_ATOMS = [']', '}', '{']
const DOT = '.'
/** Valid unescaped in a non-`v` character class. */
const CLASS_ONLY_PUNCTUATION = ['.', '*', '+', '?', '(', ')', '$', '|']
const CLASS_PUNCTUATION = [
  '!',
  '@',
  '#',
  '%',
  ':',
  ';',
  ',',
  '=',
  '<',
  '>',
  '~',
  '\'',
  '"',
  '`',
  '&',
]
/** `( ) [ ] { } / - \ |` and the doubled punctuators need escaping in a `v`-mode class. */
const V_CLASS_PUNCTUATION = ['.', '*', '+', '?', '$']

const CLASS_CHARS = [
  ...LETTERS,
  ...DIGITS,
  '_',
  ' ',
  ...CLASS_PUNCTUATION,
  ...CLASS_ONLY_PUNCTUATION,
  ...NON_ASCII,
]
const V_CLASS_CHARS = [
  ...LETTERS,
  ...DIGITS,
  '_',
  ' ',
  ...CLASS_PUNCTUATION,
  ...V_CLASS_PUNCTUATION,
  ...NON_ASCII,
]
/** A lone punctuator reads as the start of a doubled punctuator or of a set operation. */
const V_OPERAND_CHARS = [
  ...LETTERS,
  ...DIGITS,
  '_',
  ' ',
  ...NON_ASCII,
]

const COMMON_ESCAPES = [
  '\\n',
  '\\r',
  '\\t',
  '\\f',
  '\\v',
  '\\x00',
  '\\x41',
  '\\x7F',
  '\\u0041',
  '\\u00E9',
  '\\u2028',
  '\\u2029',
  '\\cA',
  '\\cz',
]
const UNICODE_ESCAPES = [
  '\\u{41}',
  '\\u{1F600}',
  '\\u{0}',
  '\\u{10FFFF}',
]
const CHARACTER_SET_ESCAPES = [
  '\\d',
  '\\D',
  '\\w',
  '\\W',
  '\\s',
  '\\S',
]
const SYNTAX_ESCAPES = [
  '\\.',
  '\\*',
  '\\+',
  '\\?',
  '\\(',
  '\\)',
  '\\[',
  '\\]',
  '\\{',
  '\\}',
  '\\|',
  '\\^',
  '\\$',
  '\\\\',
  '\\/',
]
const LEGACY_ESCAPES = [
  '\\q',
  '\\e',
  '\\_',
  '\\-',
  '\\!',
  '\\,',
  '\\;',
  '\\=',
  '\\<',
  '\\>',
  '\\#',
  '\\%',
  '\\@',
  '\\&',
  '\\~',
  '\\"',
  '\\\'',
  '\\ ',
  '\\c',
  '\\01',
  '\\012',
  '\\377',
  '\\8',
  '\\9',
]
const CLASS_ESCAPES = [
  '\\n',
  '\\r',
  '\\t',
  '\\f',
  '\\v',
  '\\x00',
  '\\b',
  '\\x41',
  '\\u0041',
  '\\-',
  '\\]',
  '\\[',
  '\\^',
  '\\\\',
  '\\/',
]
/** A class escape followed by a `-`, which only parses outside unicode mode. */
const LEGACY_CLASS_ELEMENTS = ['\\d-x', '\\w-a', '\\s-9']
const RANGES = [
  'a-z',
  'A-Z',
  '0-9',
  'a-f',
  'b-y',
  'A-F',
  '!-~',
  '\\x41-\\x5A',
  '\\u0030-\\u0039',
]
const UNICODE_RANGES = [...RANGES, '\\u{61}-\\u{7A}']

const GENERAL_CATEGORIES = [
  'L',
  'Letter',
  'Lu',
  'Ll',
  'Lt',
  'N',
  'Nd',
  'P',
  'S',
  'Zs',
  'C',
  'Cn',
  'Any',
  'Assigned',
]
const BINARY_PROPERTIES = [
  'ASCII',
  'Alphabetic',
  'White_Space',
  'Math',
  'Emoji',
  'Emoji_Presentation',
  'Lowercase',
  'Uppercase',
  'ID_Start',
  'Hex_Digit',
]
const SCRIPT_PROPERTIES = [
  'Script=Greek',
  'Script=Latin',
  'sc=Han',
  'Script=Cyrillic',
  'Script_Extensions=Thai',
  'scx=Arab',
]
const QUALIFIED_CATEGORIES = [
  'General_Category=Letter',
  'gc=Number',
  'General_Category=Uppercase_Letter',
  'gc=Nd',
]
/** Properties of strings, which only exist in `v` mode and cannot be negated. */
const STRING_PROPERTIES = ['RGI_Emoji', 'Basic_Emoji', 'Emoji_Keycap_Sequence']

const MODIFIER_LETTERS = ['i', 'm', 's']
/** Greedy quantifiers are the common case, lazy ones are the exception. */
const LAZY_FLAG = fc.constantFrom(false, false, false, true)
const MAX_SEQUENCE = 2
const MAX_ALTERNATIVES = 2
const MAX_CLASS_ELEMENTS = 3

function propertySource(name: string, negate: boolean): string {
  return `\\${negate ? 'P' : 'p'}{${name}}`
}

/** Builds sources for one unicode mode. A source is only valid in the mode it was built for. */
export function createGrammar(mode: Mode, options: ResolvedOptions): fc.Arbitrary<string> {
  const unicode = mode !== 'none'
  const sets = mode === 'v'
  const annexB = mode === 'none' && options.annexB
  const can = (feature: Feature) => options.features.has(feature)

  const literalAtom = can('literal')
    ? fc.constantFrom(
        ...LETTERS,
        ...DIGITS,
        '_',
        ' ',
        ...PUNCTUATION,
        ...NON_ASCII,
        ...(annexB
          ? LEGACY_ATOMS
          : []),
        ...COMMON_ESCAPES,
        ...SYNTAX_ESCAPES,
        ...(unicode
          ? UNICODE_ESCAPES
          : []),
        ...(annexB
          ? LEGACY_ESCAPES
          : []),
      ).map(source => piece(source))
    : undefined

  const classEscapeAtom = can('class-escape')
    ? fc.constantFrom(...CHARACTER_SET_ESCAPES).map(source => piece(source))
    : undefined

  const dotAtom = can('dot')
    ? fc.constant(piece(DOT))
    : undefined

  const categoryProperties = [
    ...GENERAL_CATEGORIES,
    ...BINARY_PROPERTIES,
    ...SCRIPT_PROPERTIES,
    ...QUALIFIED_CATEGORIES,
  ]
  const propertyAtom = can('property') && unicode
    ? fc.tuple(fc.boolean(), fc.constantFrom(...categoryProperties))
        .map(([negate, name]) => piece(propertySource(name, negate)))
    : undefined
  const stringPropertyAtom = can('property') && can('class-string') && sets
    ? fc.constantFrom(...STRING_PROPERTIES).map(name => piece(propertySource(name, false)))
    : undefined

  const cache = new Map<string, fc.Arbitrary<Piece> | null>()

  function memo(key: string, build: () => fc.Arbitrary<Piece> | undefined): fc.Arbitrary<Piece> | undefined {
    if (!cache.has(key))
      cache.set(key, build() ?? null)
    return cache.get(key) ?? undefined
  }

  function ofAvailable(branches: (fc.Arbitrary<Piece> | undefined)[]): fc.Arbitrary<Piece> | undefined {
    const available = branches.filter(branch => branch !== undefined)
    if (available.length === 0)
      return undefined
    return available.length === 1
      ? available[0]
      : fc.oneof(...available)
  }

  function ofWeighted(entries: { weight: number, arbitrary: fc.Arbitrary<Piece> | undefined }[]): fc.Arbitrary<Piece> | undefined {
    const available = entries.filter((entry): entry is { weight: number, arbitrary: fc.Arbitrary<Piece> } => entry.arbitrary !== undefined)
    if (available.length === 0)
      return undefined
    return available.length === 1
      ? available[0].arbitrary
      : fc.oneof(...available.map(entry => weighted(entry.weight, entry.arbitrary)))
  }

  function withLaziness(quantifier: fc.Arbitrary<string>): fc.Arbitrary<string> {
    if (!can('lazy'))
      return quantifier
    return fc.tuple(quantifier, LAZY_FLAG)
      .map(([source, lazy]) => (lazy
        ? `${source}?`
        : source))
  }

  function boundedQuantifier(): fc.Arbitrary<Piece> | undefined {
    if (!can('quantifier'))
      return undefined

    const count = fc.integer({ min: 0, max: options.maxRepeat })
    const forms: fc.Arbitrary<string>[] = [
      count.map(value => `{${value}}`),
      fc.tuple(count, count).map(([a, b]) => `{${Math.min(a, b)},${Math.max(a, b)}}`),
    ]
    if (options.maxRepeat >= 1)
      forms.push(fc.constant('?'))

    return withLaziness(fc.oneof(...forms)).map(source => piece(source))
  }

  function unboundedQuantifier(): fc.Arbitrary<Piece> | undefined {
    if (!can('quantifier') || options.safe)
      return undefined

    return withLaziness(fc.oneof(
      fc.constant('*'),
      fc.constant('+'),
      fc.integer({ min: 0, max: options.maxRepeat }).map(value => `{${value},}`),
    )).map(source => piece(source))
  }

  /** Atoms that hold no quantifier, so quantifying one cannot nest repetition. */
  function leafAtom(depth: number): fc.Arbitrary<Piece> | undefined {
    return memo(`leaf:${depth}`, () => ofWeighted([
      { weight: 6, arbitrary: literalAtom },
      { weight: 2, arbitrary: classEscapeAtom },
      { weight: 1, arbitrary: dotAtom },
      { weight: 1, arbitrary: propertyAtom },
      { weight: 1, arbitrary: stringPropertyAtom },
      {
        weight: 2,
        arbitrary: depth > 0
          ? characterClass(depth - 1, 'sometimes', true)
          : undefined,
      },
    ]))
  }

  function quantifiableAtom(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    return memo(`atom:${depth}:${captures}:${allowUnbounded}:${refs.join('')}`, () => ofWeighted([
      {
        weight: 13,
        arbitrary: leafAtom(depth),
      },
      {
        weight: 1,
        arbitrary: depth > 0
          ? group(depth, refs, captures, allowUnbounded)
          : undefined,
      },
    ]))
  }

  /** What a quantifier may sit on: anything, unless `safe` rules out repetition inside repetition. */
  function quantifiedTarget(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    if (!options.safe)
      return quantifiableAtom(depth, refs, captures, allowUnbounded)

    return ofAvailable([
      leafAtom(depth),
      repetitionFreeGroup(depth, captures),
    ])
  }

  /** A body of atoms only, so a quantifier around it never encloses another one. */
  function repetitionFreeBody(depth: number): fc.Arbitrary<string> | undefined {
    const atom = leafAtom(depth)
    if (atom === undefined)
      return undefined

    return fc.array(atom, { minLength: 1, maxLength: MAX_SEQUENCE })
      .map(parts => parts.map(part => part.source).join(''))
  }

  function repetitionFreeGroup(depth: number, captures: boolean): fc.Arbitrary<Piece> | undefined {
    const openers = groupOpeners(captures)
    const body = depth > 0
      ? repetitionFreeBody(depth - 1)
      : undefined
    if (openers.length === 0 || body === undefined)
      return undefined

    return fc.tuple(fc.oneof(...openers), body)
      .map(([opener, inner]) => piece(`${opener}${inner})`))
  }

  function quantifiedAtom(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    const bounded = boundedQuantifier()
    const unbounded = allowUnbounded
      ? unboundedQuantifier()
      : undefined
    const raw = quantifiedTarget(depth, refs, captures, allowUnbounded)
    const unboundedRaw = unbounded === undefined
      ? undefined
      : quantifiedTarget(depth, refs, captures, false)

    return memo(`quantified:${depth}:${captures}:${allowUnbounded}:${refs.join('')}`, () => ofAvailable([
      combine(bounded, raw, (quantifier, atom) => fc.tuple(atom, quantifier)
        .map(([element, counts]) => piece(`${element.source}${counts.source}`))),
      combine(unbounded, unboundedRaw, (quantifier, atom) => fc.tuple(atom, quantifier)
        .map(([element, counts]) => piece(`${element.source}${counts.source}`))),
    ]))
  }

  function backreference(refs: readonly string[], allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    if (refs.length === 0)
      return undefined

    const quantifiers = ['']
    if (can('quantifier')) {
      if (options.maxRepeat >= 1)
        quantifiers.push('?')
      if (!options.safe && allowUnbounded)
        quantifiers.push('+', '*')
    }

    return fc.tuple(fc.constantFrom(...refs), fc.constantFrom(...quantifiers))
      .map(([ref, quantifier]) => piece(`${ref}${quantifier}`))
  }

  function lookaround(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    const openers: fc.Arbitrary<string>[] = []
    if (can('lookahead'))
      openers.push(fc.constantFrom('(?=', '(?!'))
    if (can('lookbehind'))
      openers.push(fc.constantFrom('(?<=', '(?<!'))
    if (depth === 0 || openers.length === 0)
      return undefined

    return fc.tuple(fc.oneof(...openers), alternative(depth - 1, refs, captures, allowUnbounded && !options.safe))
      .map(([opener, inner]) => piece(`${opener}${inner.source})`))
  }

  /** `(?=a)*`: a quantified lookahead, which only parses outside unicode mode. */
  function legacyAssertion(depth: number, refs: readonly string[], captures: boolean): fc.Arbitrary<Piece> | undefined {
    if (!annexB || depth === 0 || !can('lookahead'))
      return undefined

    const quantifier = ofAvailable([
      boundedQuantifier(),
      unboundedQuantifier(),
    ])
    if (quantifier === undefined)
      return undefined

    const body = options.safe
      ? repetitionFreeBody(depth - 1)
      : alternative(depth - 1, refs, captures, false).map(inner => inner.source)
    if (body === undefined)
      return undefined

    return fc.tuple(fc.constantFrom('(?=', '(?!'), body, quantifier)
      .map(([opener, inner, counts]) => piece(`${opener}${inner})${counts.source}`))
  }

  function assertion(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    return ofAvailable([
      can('anchor')
        ? fc.constantFrom('^', '$').map(source => piece(source))
        : undefined,
      can('word-boundary')
        ? fc.constantFrom('\\b', '\\B').map(source => piece(source))
        : undefined,
      lookaround(depth, refs, captures, allowUnbounded),
    ])
  }

  function item(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    return memo(`item:${depth}:${captures}:${allowUnbounded}:${refs.join('')}`, () => ofWeighted([
      {
        weight: 3,
        arbitrary: quantifiableAtom(depth, refs, captures, allowUnbounded),
      },
      {
        weight: 3,
        arbitrary: quantifiedAtom(depth, refs, captures, allowUnbounded),
      },
      {
        weight: 1,
        arbitrary: assertion(depth, refs, captures, allowUnbounded),
      },
      {
        weight: 1,
        arbitrary: legacyAssertion(depth, refs, captures),
      },
    ]))
  }

  function sequence(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> {
    const itemArbitrary = item(depth, refs, captures, allowUnbounded)
    const reference = backreference(refs, allowUnbounded)
    const parts = itemArbitrary === undefined
      ? fc.constant<Piece[]>([])
      : fc.array(itemArbitrary, {
          maxLength: reference === undefined
            ? MAX_SEQUENCE
            : MAX_SEQUENCE - 1,
        })

    if (reference === undefined)
      return parts.map(joinParts)

    // A numbered reference has to end its sequence: `\1` followed by a digit reads as a reference
    // to a group that does not exist.
    return fc.oneof(
      parts.map(joinParts),
      fc.tuple(parts, reference).map(([head, tail]) => joinParts([...head, tail])),
    )
  }

  function alternative(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> {
    const sequences = can('alternation')
      ? MAX_ALTERNATIVES
      : 1

    return fc.array(sequence(depth, refs, captures, allowUnbounded), { minLength: 1, maxLength: sequences })
      .map(parts => piece(parts.map(part => part.source).join('|')))
  }

  function modifierPrefix(): fc.Arbitrary<string> {
    return fc.integer({ min: 1, max: 3 ** MODIFIER_LETTERS.length - 1 }).map((value) => {
      let rest = value
      let add = ''
      let remove = ''
      for (const letter of MODIFIER_LETTERS) {
        const state = rest % 3
        rest = (rest - state) / 3
        if (state === 1)
          add += letter
        else if (state === 2)
          remove += letter
      }
      return `(?${add}${remove
        ? `-${remove}`
        : ''}:`
    })
  }

  function groupOpeners(captures: boolean): fc.Arbitrary<string>[] {
    const openers: fc.Arbitrary<string>[] = []
    if (can('group'))
      openers.push(fc.constant('(?:'))
    if (captures && can('capture'))
      openers.push(fc.constant('('))
    if (can('modifiers'))
      openers.push(modifierPrefix())
    return openers
  }

  function group(depth: number, refs: readonly string[], captures: boolean, allowUnbounded: boolean): fc.Arbitrary<Piece> | undefined {
    const openers = groupOpeners(captures)
    if (openers.length === 0)
      return undefined

    return fc.tuple(fc.oneof(...openers), alternative(depth - 1, refs, captures, allowUnbounded))
      .map(([opener, inner]) => piece(`${opener}${inner.source})`))
  }

  function classEscapes(allowStrings: boolean): fc.Arbitrary<Piece> | undefined {
    return ofAvailable([
      can('class-escape')
        ? fc.constantFrom(...CHARACTER_SET_ESCAPES).map(source => piece(source))
        : undefined,
      can('property') && unicode
        ? propertyAtom
        : undefined,
      allowStrings && can('property') && can('class-string') && sets
        ? stringPropertyAtom
        : undefined,
    ])
  }

  function simpleClassElement(): fc.Arbitrary<Piece> | undefined {
    return ofAvailable([
      can('literal')
        ? fc.constantFrom(...CLASS_CHARS).map(source => piece(source))
        : undefined,
      can('literal')
        ? fc.constantFrom(...CLASS_ESCAPES, ...(unicode
            ? COMMON_ESCAPES
            : [])).map(source => piece(source))
        : undefined,
      can('literal')
        ? fc.constantFrom(...(unicode ? UNICODE_RANGES : RANGES)).map(source => piece(source))
        : undefined,
      annexB && can('class-escape')
        ? fc.constantFrom(...LEGACY_CLASS_ELEMENTS).map(source => piece(source))
        : undefined,
      classEscapes(true),
    ])
  }

  function stringDisjunction(): fc.Arbitrary<Piece> {
    const word = fc.array(fc.constantFrom(...LETTERS, ...DIGITS), { minLength: 1, maxLength: 2 })
      .map(characters => characters.join(''))

    return fc.array(word, { minLength: 1, maxLength: 2 })
      .map(words => piece(`\\q{${words.join('|')}}`))
  }

  function vClassOperand(depth: number, operandOfSet: boolean, allowStrings: boolean): fc.Arbitrary<Piece> | undefined {
    return ofAvailable([
      can('literal')
        ? fc.constantFrom(...V_OPERAND_CHARS).map(source => piece(source))
        : undefined,
      can('literal')
        ? fc.constantFrom(...CLASS_ESCAPES, ...COMMON_ESCAPES).map(source => piece(source))
        : undefined,
      classEscapes(allowStrings),
      allowStrings && can('class-string')
        ? stringDisjunction()
        : undefined,
      depth > 0 && can('class-nested')
        ? characterClass(depth - 1, operandOfSet ? 'never' : 'sometimes', allowStrings)
        : undefined,
    ])
  }

  function vCharacterClass(depth: number, negate: 'never' | 'sometimes', allowStrings: boolean): fc.Arbitrary<Piece> | undefined {
    function shape(isNegated: boolean): fc.Arbitrary<Piece> | undefined {
      // A negated class may not hold a string, at any depth.
      const strings = allowStrings && !isNegated
      const operand = vClassOperand(depth, false, strings)
      if (operand === undefined)
        return undefined

      const prefix = isNegated ? '^' : ''

      const union = fc.tuple(
        can('literal')
          ? fc.uniqueArray(fc.constantFrom(...V_CLASS_CHARS), { maxLength: 3 })
          : fc.constant<string[]>([]),
        fc.array(operand, { minLength: 1, maxLength: 2 }),
      ).map(([characters, operands]) => piece(`[${prefix}${characters.join('')}${operands.map(entry => entry.source).join('')}]`))

      const setOperand = vClassOperand(depth, true, strings)
      const operation = can('class-set-operation') && setOperand !== undefined
        ? fc.tuple(
            fc.array(setOperand, { minLength: 2, maxLength: 3 }),
            fc.constantFrom('&&', '--'),
          ).map(([operands, operator]) => piece(`[${prefix}${operands.map(entry => entry.source).join(operator)}]`))
        : undefined

      return ofAvailable([union, operation])
    }

    const plain = shape(false)
    if (negate === 'never')
      return plain

    return ofAvailable([
      plain,
      shape(true),
    ])
  }

  function characterClass(depth: number, negate: 'never' | 'sometimes', allowStrings: boolean): fc.Arbitrary<Piece> | undefined {
    return memo(`class:${depth}:${negate}:${allowStrings}`, () => {
      if (!can('class'))
        return undefined

      if (sets)
        return vCharacterClass(depth, negate, allowStrings)

      const negated = negate === 'never'
        ? fc.constant(false)
        : fc.boolean()
      const elements = simpleClassElement()
      if (elements === undefined)
        return undefined

      return fc.tuple(fc.array(elements, { maxLength: MAX_CLASS_ELEMENTS }), negated)
        .map(([parts, isNegated]) => piece(`[${isNegated ? '^' : ''}${parts.map(part => part.source).join('')}]`))
    })
  }

  function noCaptureBody(depth: number): fc.Arbitrary<string> {
    return alternative(depth, [], false, true).map(inner => inner.source)
  }

  /** One or two capturing groups, named or not, sometimes repeated so that a reference to them can be unset. */
  function captureStructure(depth: number): fc.Arbitrary<string> | undefined {
    const anonymous = can('capture')
    const named = can('named-capture')
    if (depth === 0 || (!anonymous && !named))
      return undefined

    const numbered = can('backreference')
    const byName = can('named-backreference')
    const specs = fc.array(fc.tuple(noCaptureBody(depth - 1), fc.boolean(), fc.boolean()), { minLength: 1, maxLength: 2 })

    return specs.chain((groups) => {
      const names = groups.map(([, wantsName], index) => named && (!anonymous || wantsName)
        ? slot(String(index + 1))
        : '')

      const definitions = groups.map(([body, , optional], index) => {
        const repeated = optional && can('quantifier') && options.maxRepeat >= 1 && !options.safe
          ? '?'
          : ''
        return names[index] === ''
          ? `(${body})${repeated}`
          : `(?<${names[index]}>${body})${repeated}`
      })

      const refs = names.flatMap((name, index) => [
        ...(numbered
          ? [`\\${index + 1}`]
          : []),
        ...(byName && name !== ''
          ? [`\\k<${name}>`]
          : []),
      ])

      const tail = sequence(depth, refs, true, true).map(inner => inner.source)

      return fc.tuple(fc.boolean(), tail).map(([forward, rest]) =>
        forward
          ? refs.join('') + definitions.join('') + rest
          : definitions.join('') + rest)
    })
  }

  function duplicateNames(depth: number): fc.Arbitrary<string> | undefined {
    if (depth === 0 || !can('named-capture') || !can('duplicate-named-capture'))
      return undefined

    return fc.tuple(noCaptureBody(depth - 1), noCaptureBody(depth - 1), fc.boolean())
      .map(([left, right, withReference]) => {
        const name = slot('d')
        const reference = withReference && can('named-backreference')
          ? `\\k<${name}>`
          : ''
        return `(?<${name}>${left})|(?<${name}>${right})${reference}`
      })
  }

  const plain = alternative(options.depth, [], true, true).map(inner => piece(inner.source))
  const structures = ofAvailable([
    captureStructure(options.depth)?.map(source => piece(source)),
    duplicateNames(options.depth)?.map(source => piece(source)),
  ])

  if (structures === undefined)
    return plain.map(source => source.source)

  return fc.oneof(weighted(6, plain), weighted(1, structures)).map(source => source.source)
}
