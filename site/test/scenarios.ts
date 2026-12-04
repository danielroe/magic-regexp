import type { Browser, BrowserContextOptions, Page } from 'playwright'

import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

export type Theme = 'light' | 'dark'

export interface Scenario {
  route: string
  state: string
  apply?: (page: Page) => Promise<void>
}

export const invalidLiteral = String.raw`/(?<major>\d+)\.(?<minor>\d+/`

async function fill(page: Page, value: string) {
  await page.locator('textarea').first().fill(value)
}

const boxStates: Scenario['state'][] = ['default', 'empty', 'invalid']

function boxScenarios(route: string): Scenario[] {
  return boxStates.map(state => ({
    route,
    state,
    apply: state === 'empty'
      ? page => fill(page, '')
      : state === 'invalid'
        ? page => fill(page, invalidLiteral)
        : undefined,
  }))
}

function docsRoutes(root: string): string[] {
  const docs = join(root, 'docs')
  const found: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory())
        walk(full)
      else if (entry === 'index.html')
        found.push(`/${relative(root, dir)}`)
    }
  }
  walk(docs)
  return found.sort()
}

/** Every route and state the browser checks visit. */
export function scenarios(root: string): Scenario[] {
  return [
    ...boxScenarios('/'),
    ...boxScenarios('/play'),
    {
      route: '/play',
      state: 'move menu open',
      apply: page => page.locator('.panel-move').first().click(),
    },
    {
      route: '/play',
      state: 'panel collapsed',
      apply: page => page.locator('.panel-toggle').first().click(),
    },
    {
      route: '/play',
      state: 'code dock open',
      apply: page => page.locator('.play-dock-summary').click(),
    },
    ...boxScenarios('/check'),
    ...docsRoutes(root).map(route => ({ route, state: 'default' })),
  ]
}

export interface Viewport {
  name: string
  options: BrowserContextOptions
}

export const viewports = {
  desktop: {
    name: '1440x900',
    options: {
      viewport: { width: 1440, height: 900 },
    },
  },
  shell: {
    name: '1280x720',
    options: {
      viewport: { width: 1280, height: 720 },
    },
  },
  narrow: {
    name: '320x700',
    options: {
      viewport: { width: 320, height: 700 },
    },
  },
  coarse: {
    name: 'coarse 390x844',
    options: {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    },
  },
} satisfies Record<string, Viewport>

/** Opens a scenario in a fresh context, in the given theme, once the app has hydrated. */
export async function open(browser: Browser, origin: string, scenario: Scenario, theme: Theme, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({
    ...options,
    colorScheme: theme === 'dark'
      ? 'light'
      : 'dark',
  })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  if (theme === 'dark')
    await context.addInitScript(() => localStorage.setItem('regexp.dev:theme', 'dark'))
  const page = await context.newPage()
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning')
      errors.push(message.text())
  })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + scenario.route, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => !document.querySelector('textarea[readonly]'))
  await scenario.apply?.(page)
  await page.evaluate(() => document.fonts.ready)
  return { context, page, errors }
}
