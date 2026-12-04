/* eslint-disable no-console */
import type { Browser, Frame, Page } from 'playwright'
import type { Scenario, Theme } from './scenarios.ts'

import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import { open, scenarios, viewports } from './scenarios.ts'
import { serve } from './serve.ts'

const root = join(import.meta.dirname, '../.output/public')
if (!existsSync(join(root, 'index.html'))) {
  console.error('No generated site in .output/public. Run `pnpm generate` first.')
  process.exit(1)
}

const require = createRequire(import.meta.url)
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const defaultLiteral = String.raw`/(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)(?:-(?<prerelease>[\w.-]+))?/`
const themes: Theme[] = ['light', 'dark']
const redirects = [
  ['/playground', '/play'],
  ['/guide', '/docs/guide'],
  ['/guide/usage', '/docs/guide/usage'],
  ['/guide/examples', '/docs/guide/examples'],
  ['/guide/transform', '/docs/guide/transform'],
  ['/guide/converter', '/docs/guide/converter'],
  ['/contribution', '/docs/contribution'],
] as const

interface GateResult {
  checks: number
  failures: string[]
  notes: string[]
}

const gates = new Map<string, GateResult>()
let focusCount = 0
let inlineLinks = 0

function gate(name: string): GateResult {
  let result = gates.get(name)
  if (!result)
    gates.set(name, result = { checks: 0, failures: [], notes: [] })
  return result
}

function record(name: string, ok: boolean, failure: string) {
  const result = gate(name)
  result.checks++
  if (!ok)
    result.failures.push(failure)
}

function label(scenario: Scenario, theme: Theme, viewport: string) {
  return `${scenario.route} [${scenario.state}, ${theme}, ${viewport}]`
}

async function axe(page: Page) {
  await page.addScriptTag({ content: axeSource })
  return page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: Array<{ id: string, impact: string, nodes: Array<{ target: string[] }> }> }> } }).axe.run(document, {
      rules: {
        'label-content-name-mismatch': { enabled: true },
      },
      resultTypes: ['violations'],
    })
    return violations.map(violation => `${violation.id} (${violation.impact}): ${violation.nodes.slice(0, 3).map(node => node.target.join(' ')).join(', ')}`)
  })
}

function fontSizes(page: Page) {
  return page.evaluate(() => {
    const small: string[] = []
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (!element.checkVisibility())
        continue
      const ownText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      if (!ownText && !(element instanceof HTMLTextAreaElement))
        continue
      const size = Number.parseFloat(getComputedStyle(element).fontSize)
      if (size < 12)
        small.push(`${element.tagName.toLowerCase()}.${element.className} at ${size}px`)
    }
    const box = document.querySelector('textarea')
    return {
      small,
      regex: box
        ? Number.parseFloat(getComputedStyle(box).fontSize)
        : null,
    }
  })
}

function targets(page: Page, minimum: number) {
  return page.evaluate((minimum) => {
    const small: string[] = []
    let inline = 0
    const selector = 'a[href], button, textarea, input, select, summary, [tabindex]:not([tabindex="-1"])'
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      if (!element.checkVisibility() || element.closest('.visually-hidden'))
        continue
      if (element.classList.contains('skip-link'))
        continue
      const style = getComputedStyle(element)
      if (element.tagName === 'A' && style.display === 'inline' && element.parentElement?.closest('p, li, td, dd, figcaption')) {
        inline++
        continue
      }
      const rect = element.getBoundingClientRect()
      if (rect.width < minimum - 0.01 || rect.height < minimum - 0.01)
        small.push(`${element.tagName.toLowerCase()} "${element.textContent?.trim().slice(0, 30)}" is ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`)
    }
    return { small, inline }
  }, minimum)
}

async function focusRings(page: Page) {
  await page.evaluate(() => {
    const start = document.createElement('span')
    start.tabIndex = -1
    document.body.prepend(start)
    start.focus()
    start.addEventListener('blur', () => start.remove(), { once: true })
    window.scrollTo(0, 0)
  })
  const problems: string[] = []
  const seen = new Set<string>()
  for (let step = 0; step < 300; step++) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null
      if (!element || element === document.body)
        return null
      if (!element.dataset.ring)
        element.dataset.ring = String(document.querySelectorAll('[data-ring]').length)

      const parse = (value: string): [number, number, number, number] | null => {
        const match = /rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:,? \/? ?([\d.]+))?\)/.exec(value)
        return match
          ? [
              Number(match[1]),
              Number(match[2]),
              Number(match[3]),
              match[4] === undefined
                ? 1
                : Number(match[4]),
            ]
          : null
      }
      const channel = (c: number) => {
        const s = c / 255
        return s <= 0.04045
          ? s / 12.92
          : ((s + 0.055) / 1.055) ** 2.4
      }
      const luminance = ([r, g, b]: number[]) => 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!)
      const ratio = (a: number[], b: number[]) => {
        const [x, y] = [
          luminance(a),
          luminance(b),
        ].sort((p, q) => q - p) as [number, number]
        return (x + 0.05) / (y + 0.05)
      }
      const rootStyle = getComputedStyle(document.documentElement)
      const hex = (name: string) => {
        const value = rootStyle.getPropertyValue(name).trim()
        return [1, 3, 5].map(i => Number.parseInt(value.slice(i, i + 2), 16))
      }
      const grounds = [
        hex('--bg'),
        hex('--bg-wash'),
      ]
      const behind = (x: number, y: number): number[][] => {
        const stack = document.elementsFromPoint(x, y).filter(node => node !== element && !element.contains(node))
        for (const node of stack) {
          let current: Element | null = node
          while (current && current !== document.documentElement) {
            const colour = parse(getComputedStyle(current).backgroundColor)
            if (colour && colour[3] > 0.99) {
              return [
                colour.slice(0, 3),
              ]
            }
            current = current.parentElement
          }
          if (current === document.documentElement)
            return grounds
        }
        return grounds
      }

      const style = getComputedStyle(element)
      const width = Number.parseFloat(style.outlineWidth)
      const offset = Number.parseFloat(style.outlineOffset)
      const colour = parse(style.outlineColor)
      const rect = element.getBoundingClientRect()
      const out = offset + width / 2
      const points: Array<[number, number]> = [
        [rect.left - out, rect.top + rect.height / 2],
        [rect.right + out, rect.top + rect.height / 2],
        [rect.left + rect.width / 2, rect.top - out],
        [rect.left + rect.width / 2, rect.bottom + out],
      ].filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight) as Array<[number, number]>
      const ratios = colour
        ? points.flatMap(([x, y]) => behind(x, y).map(ground => ratio(colour, ground)))
        : []
      return {
        id: element.dataset.ring,
        name: `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30)}"`,
        style: style.outlineStyle,
        width,
        offset,
        lowest: ratios.length
          ? Math.min(...ratios)
          : null,
      }
    })
    if (!info || seen.has(info.id!))
      break
    seen.add(info.id!)
    if (info.style === 'none' || info.width < 2)
      problems.push(`${info.name}: outline ${info.style} ${info.width}px`)
    else if (info.offset < 2)
      problems.push(`${info.name}: outline offset ${info.offset}px`)
    else if (info.lowest === null)
      problems.push(`${info.name}: ring not measurable`)
    else if (info.lowest < 3)
      problems.push(`${info.name}: ring contrast ${info.lowest.toFixed(2)}:1`)
  }
  return { problems, count: seen.size }
}

async function layerMatchesInput(page: Page) {
  return page.evaluate((literal) => {
    const box = document.querySelector('textarea')
    const layer = document.querySelector('.regex-layer')
    if (!box || !layer)
      return true
    if (box.value === literal) {
      const labels = [
        ...layer.querySelectorAll('[data-label]'),
      ].map(node => node.textContent).join(',')
      if (labels !== 'major,minor,patch,prerelease' || !layer.querySelector('.set-group .role-class') || !layer.querySelector('.role-quantifier'))
        return false
    }
    const copy = layer.cloneNode(true) as HTMLElement
    copy.querySelectorAll('[data-label]').forEach(node => node.remove())
    return copy.textContent!.replace(/\u00A0$/, '') === box.value
  }, defaultLiteral)
}

async function checkScenario(browser: Browser, origin: string, scenario: Scenario, theme: Theme) {
  {
    const { context, page, errors } = await open(browser, origin, scenario, theme, viewports.desktop.options)
    const where = label(scenario, theme, viewports.desktop.name)
    const violations = await axe(page)
    record('G7 axe', !violations.length, `${where}: ${violations.join('; ')}`)
    const sizes = await fontSizes(page)
    record('G3 type size', !sizes.small.length, `${where}: ${sizes.small.slice(0, 5).join(', ')}`)
    const size = await targets(page, 24)
    record('G4 targets', !size.small.length, `${where}: ${size.small.slice(0, 5).join(', ')}`)
    const rings = await focusRings(page)
    record('G9 focus', !rings.problems.length && rings.count > 0, `${where}: ${rings.problems.slice(0, 5).join(', ') || 'nothing focusable'}`)
    focusCount += rings.count
    inlineLinks += size.inline
    const structure = await page.evaluate(() => ({
      h1: document.querySelectorAll('h1').length,
      status: document.querySelectorAll('[role="status"]').length,
      lang: document.documentElement.lang,
      main: document.querySelectorAll('main').length,
      theme: document.documentElement.dataset.theme ?? 'light',
    }))
    record('Structure', structure.h1 === 1 && structure.status === 1 && structure.lang === 'en' && structure.main === 1, `${where}: ${JSON.stringify(structure)}`)
    record('Theme', structure.theme === theme, `${where}: rendered ${structure.theme}`)
    record('Regex layer', await layerMatchesInput(page), `${where}: the highlighted layer does not match the textarea`)
    record('Console', !errors.length, `${where}: ${errors.slice(0, 3).join(' | ')}`)
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, scenario, theme, viewports.narrow.options)
    const where = label(scenario, theme, viewports.narrow.name)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    record('G2 reflow', width === 320, `${where}: scrollWidth ${width}`)
    const violations = await axe(page)
    record('G7 axe', !violations.length, `${where}: ${violations.join('; ')}`)
    const sizes = await fontSizes(page)
    record('G3 type size', !sizes.small.length, `${where}: ${sizes.small.slice(0, 5).join(', ')}`)
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, scenario, theme, viewports.coarse.options)
    const where = label(scenario, theme, viewports.coarse.name)
    const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
    record('G4 targets', coarse, `${where}: (pointer: coarse) does not match`)
    const size = await targets(page, 44)
    record('G4 targets', !size.small.length, `${where}: ${size.small.slice(0, 5).join(', ')}`)
    const sizes = await fontSizes(page)
    record('G3 type size', sizes.regex === null || sizes.regex >= 16, `${where}: regex box at ${sizes.regex}px`)
    await context.close()
  }
  if (scenario.route === '/play') {
    for (const viewport of [
      viewports.shell,
      viewports.desktop,
      {
        name: '1920x1080',
        options: {
          viewport: { width: 1920, height: 1080 },
        },
      },
    ]) {
      const { context, page } = await open(browser, origin, scenario, theme, viewport.options)
      const fit = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, inner: innerHeight }))
      record('G10 app shell', fit.height === fit.inner, `${label(scenario, theme, viewport.name)}: scrollHeight ${fit.height}, innerHeight ${fit.inner}`)
      await context.close()
    }
  }
}

async function checkFonts(browser: Browser, origin: string) {
  for (const route of [
    '/',
    '/play',
    '/check',
    '/docs',
    '/docs/guide/usage',
  ]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    })
    const page = await context.newPage()
    const fonts: Array<Promise<number>> = []
    page.on('response', (response) => {
      if (response.request().resourceType() === 'font')
        fonts.push(response.body().then(body => body.byteLength))
    })
    await page.goto(origin + route, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    const sizes = await Promise.all(fonts)
    const total = sizes.reduce((a, b) => a + b, 0)
    record('G8 fonts', sizes.length <= 2 && total <= 64_000, `${route}: ${sizes.length} font files, ${total} bytes`)
    gate('G8 fonts').notes.push(`${route}: ${sizes.length} files, ${(total / 1000).toFixed(1)} kB`)
    await context.close()
  }
}

async function checkMotion(browser: Browser, origin: string) {
  const home: Scenario = { route: '/', state: 'default' }
  {
    const { context, page } = await open(browser, origin, home, 'light', viewports.desktop.options)
    const transitions = await page.evaluate(() => {
      const found: string[] = []
      for (const sheet of document.styleSheets) {
        for (const rule of sheet.cssRules) {
          if (/transition(?:-property)?:[^;]*\ball\b/.test(rule.cssText))
            found.push(rule.cssText.slice(0, 80))
        }
      }
      for (const element of document.querySelectorAll<HTMLElement>('*')) {
        const style = getComputedStyle(element)
        const durations = style.transitionDuration.split(',').map(value => Number.parseFloat(value))
        if (style.transitionProperty.split(',').some((property, index) => property.trim() === 'all' && (durations[index] ?? durations[0]!) > 0))
          found.push(`${element.tagName.toLowerCase()}.${element.className}`)
      }
      return found
    })
    record('G5 motion', !transitions.length, `transition: all on ${transitions.join(', ')}`)

    const box = page.locator('textarea')
    await box.focus()
    await page.keyboard.type('abc')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    const onInput = await page.evaluate(() => document.getAnimations().length)
    record('G5 motion', onInput === 0, `${onInput} animations after typing in the regex box`)
    record('Regex layer', !(await box.inputValue()).includes('\n'), 'Enter in the regex box adds no newline')

    const copy = page.locator('.sample .button').first()
    await copy.click()
    await page.locator('[role="status"]', { hasText: 'Copied' }).waitFor({ state: 'attached', timeout: 2000 })
    const sparkle = await page.evaluate(() => document.getAnimations().map(animation => Number(animation.effect?.getComputedTiming().endTime ?? 0)))
    record('G5 motion', sparkle.length > 0 && sparkle.every(end => end <= 1000), `sparkles on copy: ${JSON.stringify(sparkle)}`)
    const announced = await page.locator('[role="status"]').textContent()
    record('Status', announced?.trim() === 'Copied', `status region read "${announced}" after copy`)
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    const label = (await copy.textContent())?.trim()
    record('Status', copied.includes('export const semver = createRegExp(') && !!label?.startsWith('Copied code:'), `copy button read "${label}" and copied ${JSON.stringify(copied.slice(0, 40))}`)
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, home, 'light', { ...viewports.desktop.options, reducedMotion: 'reduce' })
    const button = page.locator('.sample .button').first()
    await button.hover()
    await page.mouse.down()
    const pressed = await page.evaluate(() => document.getAnimations().length)
    await page.mouse.up()
    await page.locator('[role="status"]', { hasText: 'Copied' }).waitFor({ state: 'attached', timeout: 2000 })
    const animations = await page.evaluate(() => document.getAnimations().map((animation) => {
      const effect = animation.effect as KeyframeEffect | null
      return {
        end: Number(effect?.getComputedTiming().endTime ?? 0),
        transform: !!effect?.getKeyframes().some(frame => 'transform' in frame),
      }
    }))
    record('G5 motion', pressed === 0 && animations.every(animation => !animation.transform && animation.end <= 200), `under reduced motion: ${pressed} on press, ${JSON.stringify(animations)} after copy`)
    await context.close()
  }
  gate('G5 motion').notes.push('Regex to code (at most 1000ms, and its reduced path) arrives with S1 and is not measured yet.')
}

async function checkNoScript(browser: Browser, origin: string) {
  for (const route of ['/', '/play', '/check']) {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1440, height: 900 },
    })
    const page = await context.newPage()
    await page.goto(origin + route)
    const state = await page.evaluate(() => ({
      value: document.querySelector('textarea')?.value,
      layer: document.querySelector('.regex-layer [data-node]') !== null,
      note: !!document.querySelector('.noscript-note')?.checkVisibility(),
      panels: document.querySelectorAll('.panel').length,
      jsOnly: [
        ...document.querySelectorAll('.needs-js'),
      ].filter(element => element.checkVisibility()).length,
    }))
    const wantNote = route !== '/'
    record('G6 no JS', state.value === defaultLiteral && state.layer && state.note === wantNote && state.panels > 0 && state.jsOnly === 0, `${route}: ${JSON.stringify(state)}`)
    await context.close()
  }
  gate('G6 no JS').notes.push('The code and the explanation steps for the default example arrive with S2. The prerendered box, highlighting and panel frames are checked.')
}

async function checkBehaviour(browser: Browser, origin: string) {
  {
    const context = await browser.newContext({
      colorScheme: 'dark',
      viewport: { width: 1440, height: 900 },
    })
    const page = await context.newPage()
    await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
    const initial = await page.evaluate(() => document.documentElement.dataset.theme ?? 'light')
    await page.locator('.theme-toggle').click()
    await page.reload({ waitUntil: 'networkidle' })
    const after = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      pressed: document.querySelector('.theme-toggle')?.getAttribute('aria-pressed'),
    }))
    record('Theme', initial === 'light' && after.theme === 'dark' && after.pressed === 'true', `light by default under a dark preference, then persists: ${initial}, ${JSON.stringify(after)}`)
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, { route: '/play', state: 'invalid' }, 'light', viewports.desktop.options)
    await page.locator('textarea').fill(String.raw`/(?<major>\d+)\.(?<minor>\d+/`)
    const state = await page.evaluate(() => ({
      alert: document.querySelector('[role="alert"]')?.textContent?.trim(),
      wavy: document.querySelector('.tok-invalid')?.textContent,
      invalid: document.querySelector('textarea')?.getAttribute('aria-invalid'),
      stale: document.querySelector('.stale-note')?.textContent?.trim(),
      title: document.title,
      prefixLabel: document.querySelector('.regex-layer .set-group [data-label]')?.textContent,
      nodes: document.querySelectorAll('.regex-layer [data-node]').length,
    }))
    record('Invalid state', state.alert === 'Unterminated group at character 17.' && state.wavy === '(?<minor>' && state.invalid === 'true' && !!state.stale?.includes('last valid pattern') && state.title.startsWith(defaultLiteral.slice(0, 30)) && state.title.endsWith(' · Playground · magic-regexp') && state.prefixLabel === 'major' && state.nodes === 0, JSON.stringify(state))
    await page.locator('textarea').fill('/a+/g')
    const title = await page.title()
    record('Invalid state', title === '/a+/g · Playground · magic-regexp', `title follows the pattern: ${title}`)
    for (const partial of [String.raw`/https:\/\/`, String.raw`/https:\/\/g`]) {
      await page.locator('textarea').fill(partial)
      const alert = (await page.locator('[role="alert"]').allTextContents()).join('').trim()
      record('Invalid state', !alert, `${partial} while typing shows the alert "${alert}"`)
    }
    await context.close()
  }
  for (const javaScriptEnabled of [true, false]) {
    const context = await browser.newContext({ javaScriptEnabled })
    const page = await context.newPage()
    for (const [from, to] of redirects) {
      const anchor = from === '/guide/usage'
        ? 'debugging'
        : undefined
      const hash = javaScriptEnabled
        ? `#${anchor ?? 'from-old-link'}`
        : ''
      const visited: string[] = []
      const onNavigated = (frame: Frame) => {
        if (frame === page.mainFrame())
          visited.push(frame.url())
      }
      page.on('framenavigated', onNavigated)
      await page.goto(`${origin}${from}${hash}`)
      const arrived = await page.waitForURL(url => url.pathname === to, { timeout: 5000 }).then(() => true, () => false)
      await page.waitForLoadState('networkidle')
      page.off('framenavigated', onNavigated)
      const landed = visited.map(href => new URL(href)).filter(url => url.pathname === to).map(url => url.pathname + url.hash)
      const url = new URL(page.url())
      const heading = arrived && await page.locator('h1').first().textContent()
      const served = (await page.request.get(`${origin}${to}`)).status()
      const scrolled = !anchor || !javaScriptEnabled || await page.locator(`#${anchor}`).evaluate((element) => {
        const { top } = element.getBoundingClientRect()
        return top >= 0 && top < innerHeight
      })
      const how = javaScriptEnabled
        ? ''
        : 'without JavaScript '
      const view = scrolled
        ? ''
        : `, #${anchor} out of view`
      record('Redirect', arrived && url.hash === hash && landed.every(href => href === to + hash) && served === 200 && !!heading && scrolled, `${from}${hash} ${how}passed through ${JSON.stringify(landed)} with heading ${JSON.stringify(heading)}${view}`)
    }
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, { route: '/', state: 'default' }, 'light', viewports.desktop.options)
    const samples = await page.locator('.sample').evaluateAll(elements => elements.map(element => element.querySelectorAll('pre [style*="--code-token-"]').length))
    record('Code', samples.length === 3 && samples.every(count => count > 0), `highlighted tokens per front-page sample: ${JSON.stringify(samples)}`)
    const hover = page.locator('xpath=//article[contains(@class, "sample")]//span[contains(@class, "twoslash-hover")][normalize-space(text()) = "semver"]').first()
    const popup = hover.locator(':scope > .twoslash-popup-container')
    const before = await popup.isVisible()
    await hover.hover()
    const after = await popup.isVisible()
    const type = (await popup.textContent())?.replace(/\s+/g, ' ').trim() ?? ''
    record('Code', !before && after && type.startsWith(String.raw`const semver: MagicRegExp<"/(?<major>\\d+)\\.(?<minor>`), `hovering semver: hidden before ${!before}, shown after ${after}, type ${type.slice(0, 60)}`)
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, { route: '/docs/guide', state: 'default' }, 'light', viewports.desktop.options)
    const blocks = await page.locator('.docs-body pre').evaluateAll(elements => elements.map(element => element.querySelectorAll('[style*="--code-token-"]').length))
    const captions = await page.locator('.docs-body .code-block figcaption').allTextContents()
    record('Code', blocks.length > 0 && blocks.every(count => count > 0) && captions.includes('nuxt.config.ts'), `docs code blocks highlighted ${JSON.stringify(blocks)}, captions ${JSON.stringify(captions)}`)
    await context.close()
  }
  {
    const { context, page } = await open(browser, origin, { route: '/play', state: 'default' }, 'light', viewports.desktop.options)
    await page.getByRole('button', { name: 'Hex colour' }).click()
    const chosen = await page.locator('textarea').inputValue()
    record('Examples', chosen === String.raw`/^#?[a-f0-9]{6}$/i`, `choosing Hex colour set the box to ${chosen}`)
    await page.locator('.panel-move').first().click()
    await page.getByRole('button', { name: 'Move down Strings' }).click()
    const focused = await page.getByRole('button', { name: 'Move Strings', exact: true }).evaluate(button => button === document.activeElement)
    record('Panels', focused, 'focus returns to the Move button of the panel that moved')
    await page.locator('.panel-toggle').nth(1).click()
    await page.reload({ waitUntil: 'networkidle' })
    const layout = await page.evaluate(() => [
      ...document.querySelectorAll('.play-row'),
    ].map(row => [
      ...row.querySelectorAll('.panel-toggle'),
    ].map(button => `${button.textContent?.trim()}:${button.getAttribute('aria-expanded')}`)))
    record('Panels', JSON.stringify(layout) === JSON.stringify([
      ['Explanation:true'],
      ['Diagram:false', 'Strings:true'],
    ]), `moved and collapsed panels persist: ${JSON.stringify(layout)}`)
    await context.close()
  }
}

async function main() {
  const { origin, close } = await serve(root)
  const browser = await chromium.launch()
  try {
    for (const scenario of scenarios(root)) {
      for (const theme of themes)
        await checkScenario(browser, origin, scenario, theme)
    }
    await checkFonts(browser, origin)
    await checkMotion(browser, origin)
    await checkNoScript(browser, origin)
    await checkBehaviour(browser, origin)
    gate('G9 focus').notes.push(`${focusCount} focus stops measured by tabbing through every scenario`)
    gate('G4 targets').notes.push(`${inlineLinks} links inside running text were exempt as inline targets (WCAG 2.5.8)`)
  }
  finally {
    await browser.close()
    await close()
  }

  let failed = false
  for (const [name, result] of gates) {
    const ok = !result.failures.length
    failed ||= !ok
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} (${result.checks} checks)`)
    for (const failure of result.failures.slice(0, 12))
      console.log(`    ${failure}`)
    if (result.failures.length > 12)
      console.log(`    ...and ${result.failures.length - 12} more`)
    for (const note of result.notes)
      console.log(`    note: ${note}`)
  }
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
