import type { Box, Diagram, Frame, Loop } from '../src'

import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { layout } from '../src'

function boxes(diagram: Diagram) {
  return diagram.boxes.map((box: Box) => ({
    node: box.node,
    kind: box.kind,
    label: box.label,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  }))
}

function frames(diagram: Diagram) {
  return diagram.frames.map((frame: Frame) => ({
    node: frame.node,
    kind: frame.kind,
    label: frame.label,
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
  }))
}

function loops(diagram: Diagram) {
  return diagram.loops.map((loop: Loop) => ({
    node: loop.node,
    label: loop.label,
    x: loop.x,
    y: loop.y,
    width: loop.width,
    height: loop.height,
  }))
}

function summary(diagram: Diagram) {
  return {
    width: diagram.width,
    height: diagram.height,
    entry: diagram.entry,
    exit: diagram.exit,
    boxes: boxes(diagram),
    frames: frames(diagram),
    loops: loops(diagram),
    paths: diagram.paths.map(({ node, kind, d }) => ({ node, kind, d })),
  }
}

describe('geometry', () => {
  it('draws one literal between two terminals', () => {
    expect(summary(layout(parse('a')))).toEqual({
      width: 64.4,
      height: 42,
      entry: { x: 10, y: 21 },
      exit: { x: 54.4, y: 21 },
      boxes: [
        {
          node: 2,
          kind: 'literal',
          label: 'a',
          x: 20,
          y: 10,
          width: 24.4,
          height: 22,
        },
      ],
      frames: [],
      loops: [],
      paths: [
        { node: 0, kind: 'rail', d: 'M 0 21 H 20' },
        { node: 0, kind: 'rail', d: 'M 44.4 21 H 54.4' },
      ],
    })
  })

  it('stacks the branches of an alternation and centres each on its own width', () => {
    expect(summary(layout(parse('ab|c')))).toEqual({
      width: 104.8,
      height: 72,
      entry: { x: 10, y: 36 },
      exit: { x: 94.8, y: 36 },
      boxes: [
        {
          node: 2,
          kind: 'literal',
          label: 'ab',
          x: 36,
          y: 10,
          width: 32.8,
          height: 22,
        },
        {
          node: 5,
          kind: 'literal',
          label: 'c',
          x: 40.2,
          y: 40,
          width: 24.4,
          height: 22,
        },
      ],
      frames: [],
      loops: [],
      paths: [
        { node: 0, kind: 'rail', d: 'M 0 36 H 20' },
        { node: 1, kind: 'rail', d: 'M 20 36 C 28 36 28 21 36 21' },
        { node: 1, kind: 'rail', d: 'M 68.8 21 C 76.8 21 76.8 36 84.8 36' },
        { node: 4, kind: 'rail', d: 'M 20 36 C 28 36 28 51 36 51 H 40.2' },
        { node: 4, kind: 'rail', d: 'M 64.6 51 H 68.8 C 76.8 51 76.8 36 84.8 36' },
        { node: 0, kind: 'rail', d: 'M 84.8 36 H 94.8' },
      ],
    })
  })

  it('gives a lazy star a bypass above and a loop back below', () => {
    expect(summary(layout(parse('a*?')))).toEqual({
      width: 236.4,
      height: 86,
      entry: { x: 10, y: 51 },
      exit: { x: 226.4, y: 51 },
      boxes: [
        {
          node: 3,
          kind: 'literal',
          label: 'a',
          x: 106,
          y: 40,
          width: 24.4,
          height: 22,
        },
      ],
      frames: [],
      loops: [
        {
          node: 2,
          label: '0 or more times, lazy',
          x: 20,
          y: 10,
          width: 196.4,
          height: 66,
        },
      ],
      paths: [
        { node: 0, kind: 'rail', d: 'M 0 51 H 20' },
        { node: 2, kind: 'rail', d: 'M 20 51 H 106' },
        { node: 2, kind: 'bypass', d: 'M 20 51 C 25 51 25 33 30 33 H 206.4 C 211.4 33 211.4 51 216.4 51' },
        { node: 2, kind: 'loop', d: 'M 20 51 V 64 Q 20 69 25 69 H 211.4 Q 216.4 69 216.4 64 V 51' },
        { node: 2, kind: 'rail', d: 'M 130.4 51 H 216.4' },
        { node: 0, kind: 'rail', d: 'M 216.4 51 H 226.4' },
      ],
    })
  })

  it('frames a named capture around an exact repeat', () => {
    expect(summary(layout(parse(String.raw`(?<year>\d{4})`)))).toEqual({
      width: 138.8,
      height: 108,
      entry: { x: 10, y: 63 },
      exit: { x: 128.8, y: 63 },
      boxes: [
        {
          node: 5,
          kind: 'set',
          label: String.raw`\d`,
          x: 53,
          y: 52,
          width: 32.8,
          height: 22,
        },
      ],
      frames: [
        {
          node: 2,
          kind: 'capture',
          label: '1 year',
          x: 20,
          y: 10,
          width: 98.8,
          height: 88,
        },
      ],
      loops: [
        {
          node: 4,
          label: '4 times',
          x: 30,
          y: 36,
          width: 78.8,
          height: 52,
        },
      ],
      paths: [
        { node: 0, kind: 'rail', d: 'M 0 63 H 20' },
        { node: 2, kind: 'rail', d: 'M 20 63 H 30' },
        { node: 4, kind: 'rail', d: 'M 30 63 H 53' },
        { node: 4, kind: 'loop', d: 'M 30 63 V 76 Q 30 81 35 81 H 103.8 Q 108.8 81 108.8 76 V 63' },
        { node: 4, kind: 'rail', d: 'M 85.8 63 H 108.8' },
        { node: 2, kind: 'rail', d: 'M 108.8 63 H 118.8' },
        { node: 0, kind: 'rail', d: 'M 118.8 63 H 128.8' },
      ],
    })
  })

  it('frames a lookahead and keeps its content on the rail', () => {
    expect(summary(layout(parse('(?=x)')))).toEqual({
      width: 135.6,
      height: 78,
      entry: { x: 10, y: 47 },
      exit: { x: 125.6, y: 47 },
      boxes: [
        {
          node: 4,
          kind: 'literal',
          label: 'x',
          x: 55.6,
          y: 36,
          width: 24.4,
          height: 22,
        },
      ],
      frames: [
        {
          node: 2,
          kind: 'lookaround',
          label: 'lookahead',
          x: 20,
          y: 10,
          width: 95.6,
          height: 58,
        },
      ],
      loops: [],
      paths: [
        { node: 0, kind: 'rail', d: 'M 0 47 H 20' },
        { node: 2, kind: 'rail', d: 'M 20 47 H 55.6' },
        { node: 2, kind: 'rail', d: 'M 80 47 H 115.6' },
        { node: 0, kind: 'rail', d: 'M 115.6 47 H 125.6' },
      ],
    })
  })

  it('loops an alternation without framing the group around it', () => {
    expect(summary(layout(parse('(?:a|b)+')))).toEqual({
      width: 186,
      height: 102,
      entry: { x: 10, y: 52 },
      exit: { x: 176, y: 52 },
      boxes: [
        {
          node: 5,
          kind: 'literal',
          label: 'a',
          x: 80.8,
          y: 26,
          width: 24.4,
          height: 22,
        },
        {
          node: 7,
          kind: 'literal',
          label: 'b',
          x: 80.8,
          y: 56,
          width: 24.4,
          height: 22,
        },
      ],
      frames: [],
      loops: [
        {
          node: 2,
          label: '1 or more times',
          x: 20,
          y: 10,
          width: 146,
          height: 82,
        },
      ],
      paths: [
        { node: 0, kind: 'rail', d: 'M 0 52 H 20' },
        { node: 2, kind: 'rail', d: 'M 20 52 H 64.8' },
        { node: 2, kind: 'loop', d: 'M 20 52 V 80 Q 20 85 25 85 H 161 Q 166 85 166 80 V 52' },
        { node: 4, kind: 'rail', d: 'M 64.8 52 C 72.8 52 72.8 37 80.8 37' },
        { node: 4, kind: 'rail', d: 'M 105.2 37 C 113.2 37 113.2 52 121.2 52' },
        { node: 6, kind: 'rail', d: 'M 64.8 52 C 72.8 52 72.8 67 80.8 67' },
        { node: 6, kind: 'rail', d: 'M 105.2 67 C 113.2 67 113.2 52 121.2 52' },
        { node: 2, kind: 'rail', d: 'M 121.2 52 H 166' },
        { node: 0, kind: 'rail', d: 'M 166 52 H 176' },
      ],
    })
  })
})

describe('boxes', () => {
  it('merges a run of literals into one box that covers every character', () => {
    const { boxes } = layout(parse('abc'))
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({
      kind: 'literal',
      label: 'abc',
      start: 0,
      end: 3,
      nodes: [2, 3, 4],
    })
  })

  it('keeps a literal run together across an escape', () => {
    const { boxes } = layout(parse(String.raw`a\.b`))
    expect(boxes.map(box => box.label)).toEqual([String.raw`a\.b`])
  })

  it('tells sets, classes, assertions and backreferences apart', () => {
    const { boxes } = layout(parse(String.raw`\d[a-z]\b(a)\1`))
    expect(boxes.map(box => [box.label, box.kind])).toEqual([
      [String.raw`\d`, 'set'],
      ['[a-z]', 'class'],
      [String.raw`\b`, 'assertion'],
      ['a', 'literal'],
      [String.raw`\1`, 'backreference'],
    ])
  })

  it('measures text and spaces boxes with the given options', () => {
    expect(layout(parse('a'), { charWidth: 10 }).boxes[0]!.width).toBe(26)
    expect(layout(parse('a'), { charWidth: 10, boxPadding: 4 }).boxes[0]!.width).toBe(18)
    expect(layout(parse('a'), { boxHeight: 30 }).boxes[0]!.height).toBe(30)
    const { boxes } = layout(parse(String.raw`\d\w`), { gap: 20 })
    expect(boxes[1]!.x - (boxes[0]!.x + boxes[0]!.width)).toBe(20)
  })
})

describe('frames', () => {
  it('numbers an unnamed capture and names a named one', () => {
    const { frames } = layout(parse('(a)(?<x>b)'))
    expect(frames.map(({ kind, label, number, name }) => ({ kind, label, number, name }))).toEqual([
      {
        kind: 'capture',
        label: '1',
        number: 1,
        name: undefined,
      },
      {
        kind: 'capture',
        label: '2 x',
        number: 2,
        name: 'x',
      },
    ])
  })

  it('marks whether a lookaround is negative', () => {
    const { frames } = layout(parse('(?<!a)(?=b)'))
    expect(frames[0]).toMatchObject({
      kind: 'lookaround',
      label: 'negative lookbehind',
      negative: true,
    })
    expect(frames[1]).toMatchObject({
      kind: 'lookaround',
      label: 'lookahead',
      negative: false,
    })
  })

  it('labels a modifier group with what it changes', () => {
    expect(layout(parse('(?im-s:a)')).frames[0]).toMatchObject({
      kind: 'modifier',
      label: 'ignoring case, anchors at line ends, dot stops at line breaks',
      flags: 'im-s',
    })
    expect(layout(parse('(?i:a)')).frames[0]).toMatchObject({
      kind: 'modifier',
      label: 'ignoring case',
      flags: 'i',
    })
  })

  it('leaves a plain group unframed', () => {
    expect(layout(parse('(?:a)')).frames).toEqual([])
    expect(layout(parse('(?:a|b)')).frames).toEqual([])
  })

  it('leaves room for a label wider than the frame content', () => {
    const { frames } = layout(parse('(?<aVeryLongGroupName>b)'))
    expect(frames[0]!.width).toBe(2 * 10 + '1 aVeryLongGroupName'.length * 8.4)
  })
})

describe('quantifiers', () => {
  function labels(source: string) {
    return layout(parse(source)).loops.map(loop => loop.label)
  }

  it('reads out every form of count', () => {
    expect(labels('a*')).toEqual(['0 or more times'])
    expect(labels('a+')).toEqual(['1 or more times'])
    expect(labels('a?')).toEqual(['optional'])
    expect(labels('a{2}')).toEqual(['2 times'])
    expect(labels('a{0,3}')).toEqual(['up to 3 times'])
    expect(labels('a{2,5}')).toEqual(['2 to 5 times'])
    expect(labels('a{2,}')).toEqual(['2 or more times'])
    expect(labels('a{0,}')).toEqual(['0 or more times'])
    expect(labels('a{0}')).toEqual(['never'])
    expect(labels('a{0,0}')).toEqual(['never'])
  })

  it('marks laziness', () => {
    expect(labels('a*?')).toEqual(['0 or more times, lazy'])
    expect(labels('a{2,5}?')).toEqual(['2 to 5 times, lazy'])
  })

  it('records the bounds of the count', () => {
    expect(layout(parse('a{2,5}?')).loops[0]).toMatchObject({
      min: 2,
      max: 5,
      lazy: true,
    })
    expect(layout(parse('a*')).loops[0]).toMatchObject({
      min: 0,
      max: Infinity,
      lazy: false,
    })
  })

  it('adds nothing for a count of one', () => {
    const diagram = layout(parse('a{1}'))
    expect(diagram.loops).toEqual([])
    expect(diagram.paths.map(path => path.kind)).toEqual(['rail', 'rail'])
    expect(diagram.boxes).toHaveLength(1)
  })

  it('adds a bypass but no loop back for an optional element', () => {
    const paths = layout(parse('a?')).paths.map(path => path.kind)
    expect(paths).toContain('bypass')
    expect(paths).not.toContain('loop')
  })

  it('draws neither a bypass nor a loop back for a count of zero', () => {
    const paths = layout(parse('a{0}')).paths.map(path => path.kind)
    expect(paths).not.toContain('bypass')
    expect(paths).not.toContain('loop')
    expect(paths).toEqual(['rail', 'rail', 'rail', 'rail'])
  })

  it('adds a loop back but no bypass for one or more', () => {
    const paths = layout(parse('a+')).paths.map(path => path.kind)
    expect(paths).toContain('loop')
    expect(paths).not.toContain('bypass')
  })
})

describe('structure', () => {
  it('puts the terminals on the rail of an empty pattern', () => {
    const diagram = layout(parse(''))
    expect(diagram).toMatchObject({
      width: 40,
      height: 20,
      entry: { x: 10, y: 10 },
      exit: { x: 30, y: 10 },
    })
    expect(diagram.boxes).toEqual([])
  })

  it('gives an empty alternative no width but keeps it on the rail', () => {
    const diagram = layout(parse('a|'))
    expect(diagram.paths.map(path => path.d)).toContain('M 20 25 C 28 25 28 40 36 40 H 48.2')
  })

  it('is deterministic', () => {
    expect(layout(parse(String.raw`(?<a>x)|[a-z]+\k<a>`))).toEqual(layout(parse(String.raw`(?<a>x)|[a-z]+\k<a>`)))
  })
})
