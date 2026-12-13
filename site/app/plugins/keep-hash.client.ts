/**
 * Keeps the URL hash in place while a prerendered page hydrates.
 *
 * FIXME: the Nuxt router plugin treats a URL that differs from `payload.path` only by its hash as a
 * deferred route. It replaces the URL with `payload.path`, dropping the hash, and restores it once
 * the page suspense resolves. Hiding `prerenderedAt` from that check skips the detour. Remove this
 * once the router plugin compares paths without the hash.
 */
export default defineNuxtPlugin({
  name: 'site:keep-hash',
  order: -30,
  setup(nuxtApp) {
    const { prerenderedAt } = nuxtApp.payload
    if (!prerenderedAt || !location.hash)
      return
    delete nuxtApp.payload.prerenderedAt
    nuxtApp.hooks.hookOnce('app:created', () => {
      nuxtApp.payload.prerenderedAt = prerenderedAt
    })
  },
})
