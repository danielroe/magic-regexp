import { addTemplate, defineNuxtModule } from 'nuxt/kit'
import { buildTokens, formatFailures } from '../tokens/build.ts'

export default defineNuxtModule({
  meta: { name: 'site-tokens' },
  setup(_options, nuxt) {
    const { css, failures } = buildTokens()
    if (failures.length) {
      throw new Error(`G1: ${failures.length} colour ${failures.length === 1
        ? 'pair is'
        : 'pairs are'} below the contrast floor\n${formatFailures(failures)}`)
    }

    const template = addTemplate({
      filename: 'tokens.css',
      getContents: () => css,
      write: true,
    })
    nuxt.options.css.unshift(template.dst)
  },
})
