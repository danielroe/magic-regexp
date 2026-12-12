import { readFileSync } from 'node:fs'

import { parse } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { layout, toSvg } from '../src'
import { problems } from './support/svg'

const SEMVER = String.raw`(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)-?(?<prerelease>(?:\d|(?:[a-zA-Z]|-|\.))+)?\+?(?<build>(?:\d|(?:[a-zA-Z]|-|\.))+)?`

const patterns: [string, string][] = [
  ['', ''],
  ['a', ''],
  ['ab|c', ''],
  ['a*?', ''],
  [String.raw`(?<year>\d{4})`, ''],
  ['(?=x)', ''],
  ['(?<!ab)c', ''],
  [String.raw`(a)|\1[^x]\p{L}`, 'u'],
  [String.raw`[\q{ab|c}--[a]]`, 'v'],
  [SEMVER, ''],
]

function elements(svg: string, pattern: RegExp): string[] {
  return [
    ...svg.matchAll(pattern),
  ].map(match => match[0])
}

describe('toSvg', () => {
  it('matches the fixture for the semver example', () => {
    expect(toSvg(layout(parse(SEMVER)))).toBe(
      readFileSync(new URL('./fixtures/semver.svg', import.meta.url), 'utf8'),
    )
  })

  it('draws one element per box, frame, control and connector', () => {
    const diagram = layout(parse(SEMVER))
    const svg = toSvg(diagram)
    expect(elements(svg, /<rect class="railroad-box [^"]*"/g)).toHaveLength(diagram.boxes.length)
    expect(elements(svg, /<rect class="railroad-frame [^"]*"/g)).toHaveLength(diagram.frames.length)
    expect(elements(svg, /<path class="[^"]*"/g)).toHaveLength(diagram.paths.length)
    expect(elements(svg, /<text class="railroad-label railroad-label-quantifier"[^>]*>/g)).toHaveLength(diagram.loops.length)
    expect(elements(svg, /data-terminal="entry"/g)).toHaveLength(1)
    expect(elements(svg, /data-terminal="exit"/g)).toHaveLength(1)
  })

  it('names the node on every box, frame and connector', () => {
    const svg = toSvg(layout(parse(SEMVER)))
    const labelled = [
      ...elements(svg, /<rect class="railroad-(?:box|frame) [^"]*"[^>]*>/g),
      ...elements(svg, /<path class="[^"]*"[^>]*>/g),
    ]
    expect(labelled.length).toBeGreaterThan(0)
    for (const element of labelled)
      expect(element, element).toMatch(/ data-node="\d+"/)
  })

  it('is well formed whatever the pattern', () => {
    for (const [source, flags] of patterns)
      expect(problems(toSvg(layout(parse(source, flags)))), source).toEqual([])
  })

  it('reports a document that is not well formed', () => {
    expect(problems('<svg><rect x=1/></svg>')).not.toEqual([])
    expect(problems('<svg><text>a & b</text></svg>')).not.toEqual([])
    expect(problems('<svg data-x="a&amp;b"/>')).toEqual([])
    expect(problems('<svg data-x="a=b"/>')).toEqual([])
    expect(problems('<svg><g></svg>')).not.toEqual([])
  })

  it('leaves colour, type and accessibility to the caller', () => {
    const svg = toSvg(layout(parse(SEMVER)))
    expect(svg).not.toMatch(/fill=|stroke=|font-|style=|#[0-9a-f]{3}/i)
    expect(svg).not.toMatch(/role=|aria-/)
  })

  it('escapes the text of a label', () => {
    const svg = toSvg(layout(parse('<&">')))
    expect(svg).toContain('&lt;&amp;&quot;&gt;')
  })

  it('replaces the characters XML cannot carry', () => {
    expect(toSvg(layout(parse('\u0001')))).toContain('\uFFFD')
    expect(toSvg(layout(parse('a\uD800b')))).toContain('a\uFFFDb')
    expect(toSvg(layout(parse('a\u{1F600}b')))).toContain('a\u{1F600}b')
  })

  it('keeps the spaces a label carries', () => {
    const svg = toSvg(layout(parse(' a  b ')))
    expect(svg).toContain('xml:space="preserve"> a  b </text>')
  })

  it('is the same string on every call', () => {
    const diagram = layout(parse(SEMVER))
    expect(toSvg(diagram)).toBe(toSvg(diagram))
  })
})
