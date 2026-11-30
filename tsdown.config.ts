import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: [
    './src/index.ts',
    './src/transform.ts',
    './src/converter.ts',
  ],
  format: ['esm'],
  dts: true,
  external: ['magic-regexp'],
  publint: true,
  attw: true,
})
