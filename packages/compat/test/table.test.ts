import { readFileSync } from 'node:fs'
import { features } from '@magic-regexp/engine'
import { describe, expect, it } from 'vitest'
import { featureSupport } from '../src/data'

describe('the committed table', () => {
  it('is what the generator writes', async () => {
    const { buildData, renderData } = await import('../scripts/generate-data')
    const committed = readFileSync(new URL('../src/data.ts', import.meta.url), 'utf8')
    expect(committed).toBe(renderData(buildData()))
  })

  it('holds every engine feature, in the engine order', () => {
    expect(Object.keys(featureSupport)).toEqual([...features])
  })

  it('gives every feature an edition, a Baseline status with a date and six browser versions', () => {
    for (const support of Object.values(featureSupport)) {
      expect(support.es).toMatch(/^ES\d+$/)
      expect(support.baseline.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Object.keys(support.browsers)).toEqual([
        'chrome',
        'edge',
        'firefox',
        'safari',
        'safariIos',
        'node',
      ])
      for (const version of Object.values(support.browsers)) expect(version).toMatch(/^\d+(\.\d+)*$/)
      if (support.baseline.status === 'widely') {
        const [year, month, day] = support.baseline.date!.split('-').map(Number)
        const widely = new Date(Date.UTC(year!, month! - 1, day!))
        widely.setUTCMonth(widely.getUTCMonth() + 30)
        expect(widely.toISOString().slice(0, 10) <= '2026-12-01').toBe(true)
      }
    }
  })

  it('maps the features without an entry of their own to the construct that contains them', () => {
    expect(featureSupport.lazy).toEqual(featureSupport.quantifier)
    expect(featureSupport['class-nested']).toEqual(featureSupport['flag-v'])
    expect(featureSupport['class-set-operation']).toEqual(featureSupport['flag-v'])
    expect(featureSupport['class-string']).toEqual(featureSupport['flag-v'])
  })
})
