import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['./src/index.ts'],
  format: ['esm'],
  dts: true,
  external: ['magic-regexp'],
  publint: true,
  attw: true,
})
