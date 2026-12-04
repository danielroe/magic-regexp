/* eslint-disable no-console */
import type { Scenario, Theme } from './scenarios.ts'

import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import { invalidLiteral, open } from './scenarios.ts'
import { serve } from './serve.ts'

const out = resolve(process.argv[2] ?? 'shots')
const root = join(import.meta.dirname, '../.output/public')

const shots: Array<[name: string, scenario: Scenario]> = [
  [
    'home',
    { route: '/', state: 'default' },
  ],
  [
    'play',
    { route: '/play', state: 'default' },
  ],
  [
    'play-empty',
    {
      route: '/play',
      state: 'empty',
      apply: page => page.locator('textarea').fill(''),
    },
  ],
  [
    'play-invalid',
    {
      route: '/play',
      state: 'invalid',
      apply: page => page.locator('textarea').fill(invalidLiteral),
    },
  ],
  [
    'check',
    { route: '/check', state: 'default' },
  ],
]
const sizes = [
  [1440, 900],
  [320, 700],
] as const
const themes: Theme[] = ['light', 'dark']

async function main() {
  mkdirSync(out, { recursive: true })
  const { origin, close } = await serve(root)
  const browser = await chromium.launch()
  try {
    for (const [name, scenario] of shots) {
      for (const theme of themes) {
        for (const [width, height] of sizes) {
          const { context, page } = await open(browser, origin, scenario, theme, {
            viewport: { width, height },
          })
          const file = join(out, `${name}-${theme}-${width}x${height}`)
          await page.screenshot({ path: `${file}.png` })
          await page.setViewportSize({ width, height: await page.evaluate(() => document.documentElement.scrollHeight) })
          await page.screenshot({ path: `${file}-full.png` })
          await context.close()
        }
      }
    }
  }
  finally {
    await browser.close()
    await close()
  }
  console.log(`Saved ${shots.length * themes.length * sizes.length * 2} screenshots in ${out}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
