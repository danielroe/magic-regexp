/* eslint-disable no-console */
import process from 'node:process'
import { buildTokens, formatFailures } from './build.ts'

const { results, failures } = buildTokens()

for (const theme of ['light', 'dark'] as const) {
  const own = results.filter(result => result.theme === theme)
  const lowest = own.reduce((a, b) => (b.ratio - b.floor) < (a.ratio - a.floor)
    ? b
    : a)
  console.log(`${theme}: ${own.length} pairs, closest to its floor is ${lowest.text} on ${lowest.ground} at ${lowest.ratio.toFixed(2)}:1 (floor ${lowest.floor}:1)`)
}

if (failures.length) {
  console.error(`FAIL G1: ${failures.length} ${failures.length === 1
    ? 'pair is'
    : 'pairs are'} below the floor\n${formatFailures(failures)}`)
  process.exit(1)
}
console.log('PASS G1')
