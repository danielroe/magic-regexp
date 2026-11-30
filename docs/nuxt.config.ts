// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  devtools: { enabled: true },
  extends: ['shadcn-docs-nuxt'],
  modules: [
    '@nuxtjs/plausible',
  ],
  i18n: {
    defaultLocale: 'en',
    locales: [
      {
        code: 'en',
        name: 'English',
        language: 'en-US',
      },
    ],
  },
  compatibilityDate: '2024-07-06',
  scripts: {
    assets: {
      fallbackOnSrcOnBundleFail: true,
    },
  },
  plausible: {
    domain: 'regexp.dev',
    apiHost: 'https://v.roe.dev',
  },
})
