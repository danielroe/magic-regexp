import type { AST } from '@eslint-community/regexpp'
import type { ParsedRegExp } from '@magic-regexp/engine'
import type { Command } from './path'
import type { Box, BoxKind, Diagram, Frame, LayoutOptions, Loop, PathKind } from './types'

import { cubic, format, horizontal, move, quadratic, round, shift, vertical } from './path'

/** Horizontal space a branch curve takes on each side of an alternation. */
const CURVE = 8
/** Vertical space between the branches of an alternation. */
const BRANCH_GAP = 8
/** Space between a frame and the content it encloses. */
const FRAME_PAD = 10
/** Height of the label strip at the top of a frame or a quantifier. */
export const LABEL_BAND = 16
/** Height of one rail above a quantified element. */
const LOOP_BAND = 14
/** Corner radius of the square loop back. */
const LOOP_CORNER = 5
/** Horizontal space a quantifier adds on each side for its rails to leave the element. */
const INSET = 10
/** Space around the whole diagram. */
const MARGIN = 10

/** Baseline of a label, measured from the top of its band. */
export const LABEL_BASELINE = 12

/** Horizontal distance from the left edge of a frame to its label. */
export const LABEL_INSET = FRAME_PAD

interface Settings {
  charWidth: number
  boxPadding: number
  gap: number
  boxHeight: number
}

interface DraftPath {
  node: number
  kind: PathKind
  commands: Command[]
}

interface Block {
  /** The node id of the construct the block draws, used to tag the rail that leads into it. */
  node: number
  width: number
  /** Height of the horizontal rail, measured from the top of the block. */
  rail: number
  height: number
  boxes: Box[]
  frames: Frame[]
  loops: Loop[]
  paths: DraftPath[]
}

interface Context {
  parsed: ParsedRegExp
  settings: Settings
  numbers: Map<AST.CapturingGroup, number>
}

/**
 * Lay a parsed pattern out as a railroad diagram, in CSS px.
 *
 * The result is deterministic: text is measured with a fixed advance, so no font or DOM is needed.
 */
export function layout(parsed: ParsedRegExp, options: LayoutOptions = {}): Diagram {
  const context: Context = {
    parsed,
    settings: {
      charWidth: options.charWidth ?? 8.4,
      boxPadding: options.boxPadding ?? 8,
      gap: options.gap ?? 12,
      boxHeight: options.boxHeight ?? 22,
    },
    numbers: new Map(parsed.groups.map((group, index) => [group, index + 1])),
  }

  const root = place(buildPattern(parsed, context), MARGIN + INSET, MARGIN)
  const width = root.width + 2 * (MARGIN + INSET)
  const leadIn = connector(0, 'rail', move(0, root.rail), horizontal(MARGIN + INSET))
  const leadOut = connector(0, 'rail', move(MARGIN + INSET + root.width, root.rail), horizontal(width - MARGIN))

  return {
    width: round(width),
    height: round(root.height + 2 * MARGIN),
    boxes: root.boxes.map(rounded),
    frames: root.frames.map(rounded),
    loops: root.loops.map(rounded),
    paths: [leadIn, ...root.paths, leadOut].map(({ node, kind, commands }) => ({
      node,
      kind,
      d: format(commands),
    })),
    entry: {
      x: round(MARGIN),
      y: round(root.rail),
    },
    exit: {
      x: round(width - MARGIN),
      y: round(root.rail),
    },
  }
}

function buildPattern(parsed: ParsedRegExp, context: Context): Block {
  return buildAlternatives(parsed.pattern.alternatives, idOf(parsed.pattern, context), context)
}

function buildAlternative(node: AST.Alternative, context: Context): Block {
  return {
    ...buildSequence(node.elements, context),
    node: idOf(node, context),
  }
}

function buildAlternatives(alternatives: readonly AST.Alternative[], node: number, context: Context): Block {
  return buildChoice(alternatives.map(alternative => buildAlternative(alternative, context)), node)
}

function buildSequence(elements: readonly AST.Element[], context: Context): Omit<Block, 'node'> {
  const children: Block[] = []
  let index = 0
  while (index < elements.length) {
    const element = elements[index]!
    if (element.type !== 'Character') {
      children.push(buildElement(element, context))
      index++
      continue
    }
    let last = index
    while (last + 1 < elements.length && elements[last + 1]!.type === 'Character')
      last++
    children.push(buildRun(elements.slice(index, last + 1) as AST.Character[], context))
    index = last + 1
  }
  return join(children, context)
}

function buildRun(characters: readonly AST.Character[], context: Context): Block {
  const first = characters[0]!
  const nodes = characters.map(character => idOf(character, context))
  return atom(context, nodes[0]!, 'literal', nodes, first.start, characters[characters.length - 1]!.end)
}

function buildElement(node: AST.Element, context: Context): Block {
  if (node.type === 'Assertion')
    return buildAssertion(node, context)
  if (node.type === 'Quantifier')
    return buildQuantifier(node, buildElement(node.element, context), context)
  if (node.type === 'Group')
    return buildGroup(node, context)
  if (node.type === 'CapturingGroup')
    return buildCapture(node, context)
  if (node.type === 'Character')
    return buildRun([node], context)

  const id = idOf(node, context)
  if (node.type === 'Backreference')
    return atom(context, id, 'backreference', [id], node.start, node.end)
  const isClass = node.type === 'CharacterClass' || node.type === 'ExpressionCharacterClass'
  return atom(context, id, isClass ? 'class' : 'set', [id], node.start, node.end)
}

function buildAssertion(node: AST.Assertion, context: Context): Block {
  const id = idOf(node, context)
  if (node.kind !== 'lookahead' && node.kind !== 'lookbehind')
    return atom(context, id, 'assertion', [id], node.start, node.end)
  return buildFrame(buildAlternatives(node.alternatives, id, context), {
    node: id,
    kind: 'lookaround',
    label: `${node.negate ? 'negative ' : ''}${node.kind}`,
    negative: node.negate,
    start: node.start,
    end: node.end,
  }, context)
}

function buildGroup(node: AST.Group, context: Context): Block {
  const id = idOf(node, context)
  const inner = buildAlternatives(node.alternatives, id, context)
  if (!node.modifiers)
    return inner
  const flags = modifierFlags(node.modifiers)
  return buildFrame(inner, {
    node: id,
    kind: 'modifier',
    label: modifierLabel(node.modifiers),
    flags,
    start: node.start,
    end: node.end,
  }, context)
}

function buildCapture(node: AST.CapturingGroup, context: Context): Block {
  const id = idOf(node, context)
  const number = context.numbers.get(node)!
  const name = node.name ?? undefined
  return buildFrame(buildAlternatives(node.alternatives, id, context), {
    node: id,
    kind: 'capture',
    label: name
      ? `${number} ${name}`
      : `${number}`,
    number,
    name,
    start: node.start,
    end: node.end,
  }, context)
}

function buildQuantifier(node: AST.Quantifier, inner: Block, context: Context): Block {
  if (node.min === 1 && node.max === 1)
    return inner

  const id = idOf(node, context)
  const bypass = node.min === 0 && node.max !== 0
  const repeats = node.max > 1
  const label = quantifierLabel(node.min, node.max, !node.greedy)
  const { width, inset } = span(inner.width, label, context.settings, INSET)
  const bypassBand = bypass ? LOOP_BAND : 0
  const loopBand = repeats ? LOOP_BAND : 0
  const height = LABEL_BAND + bypassBand + inner.height + loopBand
  const rail = LABEL_BAND + bypassBand + inner.rail
  const placed = place(inner, inset, LABEL_BAND + bypassBand)

  const paths: DraftPath[] = [
    connector(id, 'rail', move(0, rail), horizontal(inset)),
  ]
  if (bypass) {
    const y = LABEL_BAND + LOOP_BAND / 2
    paths.push(connector(
      id,
      'bypass',
      move(0, rail),
      cubic(INSET / 2, rail, INSET / 2, y, INSET, y),
      horizontal(width - INSET),
      cubic(width - INSET / 2, y, width - INSET / 2, rail, width, rail),
    ))
  }
  if (repeats) {
    const y = LABEL_BAND + bypassBand + inner.height + LOOP_BAND / 2
    paths.push(connector(
      id,
      'loop',
      move(0, rail),
      vertical(y - LOOP_CORNER),
      quadratic(0, y, LOOP_CORNER, y),
      horizontal(width - LOOP_CORNER),
      quadratic(width, y, width, y - LOOP_CORNER),
      vertical(rail),
    ))
  }
  paths.push(
    ...placed.paths,
    connector(id, 'rail', move(inset + inner.width, rail), horizontal(width)),
  )

  return {
    node: id,
    width,
    rail,
    height,
    boxes: placed.boxes,
    frames: placed.frames,
    loops: [
      {
        node: id,
        kind: 'quantifier',
        label,
        min: node.min,
        max: node.max,
        lazy: !node.greedy,
        x: 0,
        y: 0,
        width,
        height,
        start: node.start,
        end: node.end,
      },
      ...placed.loops,
    ],
    paths,
  }
}

function quantifierLabel(min: number, max: number, lazy: boolean): string {
  let text: string
  if (max === 0) {
    text = 'never'
  }
  else if (max === Infinity) {
    text = `${min} or more times`
  }
  else if (min === max) {
    text = `${min} times`
  }
  else if (min === 0) {
    text = max === 1
      ? 'optional'
      : `up to ${max} times`
  }
  else {
    text = `${min} to ${max} times`
  }
  return lazy
    ? `${text}, lazy`
    : text
}

function modifierFlags(modifiers: AST.Modifiers): string {
  const added = flagLetters(modifiers.add)
  return modifiers.remove
    ? `${added}-${flagLetters(modifiers.remove)}`
    : added
}

/** How each flag reads when the group adds it, or takes it away. */
const FLAG_WORDS = [
  { flag: 'ignoreCase', added: 'ignoring case', removed: 'matching case' },
  { flag: 'multiline', added: 'anchors at line ends', removed: 'anchors at string ends' },
  { flag: 'dotAll', added: 'dot matches line breaks', removed: 'dot stops at line breaks' },
] as const

function modifierLabel(modifiers: AST.Modifiers): string {
  const words = FLAG_WORDS.flatMap(({ flag, added, removed }) => {
    if (modifiers.add[flag])
      return added
    return modifiers.remove?.[flag]
      ? removed
      : []
  })
  return words.join(', ')
}

function flagLetters(flags: AST.ModifierFlags): string {
  return `${flags.ignoreCase ? 'i' : ''}${flags.multiline ? 'm' : ''}${flags.dotAll ? 's' : ''}`
}

function atom(context: Context, node: number, kind: BoxKind, nodes: readonly number[], start: number, end: number): Block {
  const { boxHeight, boxPadding } = context.settings
  const label = context.parsed.source.slice(start, end)
  const width = textWidth(label, context.settings) + 2 * boxPadding
  return {
    node,
    width,
    rail: boxHeight / 2,
    height: boxHeight,
    boxes: [
      {
        node,
        nodes,
        kind,
        x: 0,
        y: 0,
        width,
        height: boxHeight,
        label,
        start,
        end,
      },
    ],
    frames: [],
    loops: [],
    paths: [],
  }
}

/** Width of a label in the diagram's monospace font. */
function textWidth(label: string, settings: Settings): number {
  return [...label].length * settings.charWidth
}

/** The width a block needs around `inner` to have room for `label`, and how far the content is inset inside it. */
function span(inner: number, label: string, settings: Settings, padding: number): { width: number, inset: number } {
  const width = Math.max(inner, textWidth(label, settings)) + 2 * padding
  return { width, inset: (width - inner) / 2 }
}

function rounded<T extends { x: number, y: number, width: number, height: number }>(item: T): T {
  return {
    ...item,
    x: round(item.x),
    y: round(item.y),
    width: round(item.width),
    height: round(item.height),
  }
}

function buildFrame(inner: Block, frame: Omit<Frame, 'x' | 'y' | 'width' | 'height' | 'rail'>, context: Context): Block {
  const { width, inset } = span(inner.width, frame.label, context.settings, FRAME_PAD)
  const height = LABEL_BAND + inner.height + 2 * FRAME_PAD
  const rail = LABEL_BAND + FRAME_PAD + inner.rail
  const placed = place(inner, inset, LABEL_BAND + FRAME_PAD)
  return {
    node: frame.node,
    width,
    rail,
    height,
    boxes: placed.boxes,
    frames: [
      {
        ...frame,
        x: 0,
        y: 0,
        width,
        height,
        rail,
      },
      ...placed.frames,
    ],
    loops: placed.loops,
    paths: [
      connector(frame.node, 'rail', move(0, rail), horizontal(inset)),
      ...placed.paths,
      connector(frame.node, 'rail', move(inset + inner.width, rail), horizontal(width)),
    ],
  }
}

function join(children: readonly Block[], context: Context): Omit<Block, 'node'> {
  if (children.length === 0) {
    return {
      width: 0,
      rail: 0,
      height: 0,
      boxes: [],
      frames: [],
      loops: [],
      paths: [],
    }
  }
  if (children.length === 1)
    return children[0]!

  const rail = Math.max(...children.map(child => child.rail))
  const height = Math.max(...children.map(child => rail - child.rail + child.height))
  const boxes: Box[] = []
  const frames: Frame[] = []
  const loops: Loop[] = []
  const paths: DraftPath[] = []
  let x = 0
  let end = 0
  for (const child of children) {
    if (x > 0)
      paths.push(connector(child.node, 'rail', move(end, rail), horizontal(x)))
    const placed = place(child, x, rail - child.rail)
    boxes.push(...placed.boxes)
    frames.push(...placed.frames)
    loops.push(...placed.loops)
    paths.push(...placed.paths)
    end = x + child.width
    x = end + context.settings.gap
  }
  return {
    width: end,
    rail,
    height,
    boxes,
    frames,
    loops,
    paths,
  }
}

function buildChoice(branches: readonly Block[], node: number): Block {
  if (branches.length === 1)
    return { ...branches[0]!, node }

  const inner = Math.max(...branches.map(branch => branch.width))
  const width = inner + 4 * CURVE
  const tops: number[] = []
  let bottom = 0
  for (const branch of branches) {
    tops.push(bottom)
    bottom += branch.height + BRANCH_GAP
  }
  const height = bottom - BRANCH_GAP
  const rail = height / 2

  const boxes: Box[] = []
  const frames: Frame[] = []
  const loops: Loop[] = []
  const paths: DraftPath[] = []
  for (const [index, branch] of branches.entries()) {
    const top = tops[index]!
    const offset = 2 * CURVE + (inner - branch.width) / 2
    const placed = place(branch, offset, top)
    boxes.push(...placed.boxes)
    frames.push(...placed.frames)
    loops.push(...placed.loops)

    const y = top + branch.rail
    const exit = offset + branch.width
    const entry: Command[] = []
    const leave: Command[] = []
    entry.push(move(0, rail))
    if (y === rail) {
      entry.push(horizontal(offset))
      leave.push(move(exit, y), horizontal(width))
    }
    else {
      entry.push(cubic(CURVE, rail, CURVE, y, 2 * CURVE, y))
      if (offset > 2 * CURVE)
        entry.push(horizontal(offset))
      leave.push(move(exit, y))
      if (exit < width - 2 * CURVE)
        leave.push(horizontal(width - 2 * CURVE))
      leave.push(cubic(width - CURVE, y, width - CURVE, rail, width, rail))
    }
    paths.push(connector(branch.node, 'rail', ...entry))
    paths.push(connector(branch.node, 'rail', ...leave))
    paths.push(...placed.paths)
  }
  return {
    node,
    width,
    rail,
    height,
    boxes,
    frames,
    loops,
    paths,
  }
}

function connector(node: number, kind: PathKind, ...commands: Command[]): DraftPath {
  return { node, kind, commands }
}

function place(block: Block, dx: number, dy: number): Block {
  return {
    node: block.node,
    width: block.width,
    rail: block.rail + dy,
    height: block.height,
    boxes: block.boxes.map(box => ({ ...box, x: box.x + dx, y: box.y + dy })),
    frames: block.frames.map(frame => ({
      ...frame,
      x: frame.x + dx,
      y: frame.y + dy,
      rail: frame.rail + dy,
    })),
    loops: block.loops.map(loop => ({ ...loop, x: loop.x + dx, y: loop.y + dy })),
    paths: block.paths.map(({ node, kind, commands }) => ({
      node,
      kind,
      commands: shift(commands, dx, dy),
    })),
  }
}

function idOf(node: AST.Node, context: Context): number {
  return context.parsed.ids.get(node)!
}
