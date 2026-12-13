const themeScript = `try{if(localStorage.getItem('regexp.dev:theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}document.documentElement.dataset.js=''`

export default defineNuxtConfig({
  compatibilityDate: '2026-11-30',
  modules: ['@nuxt/fonts'],
  css: ['~/assets/css/main.css'],
  fonts: {
    defaults: {
      subsets: ['latin'],
      styles: ['normal'],
    },
    families: [
      {
        name: 'Overpass Variable',
        provider: 'npm',
        weights: ['100 900'],
      },
      {
        name: 'Overpass Mono Variable',
        provider: 'npm',
        weights: ['300 700'],
      },
    ],
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'description', content: 'A compiled-away, type-safe, readable RegExp alternative. Paste a regex to read it, test it and turn it into magic-regexp code.' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      ],
      script: [
        { innerHTML: themeScript, tagPosition: 'head' },
      ],
    },
  },
  nitro: {
    prerender: {
      crawlLinks: true,
      failOnError: true,
      routes: ['/', '/play', '/check', '/playground'],
    },
  },
})
