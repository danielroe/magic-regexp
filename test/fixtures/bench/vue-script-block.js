import { anyOf, createRegExp, digit, exactly, letter, maybe, oneOrMore } from 'magic-regexp'

const slug = createRegExp(
  exactly(oneOrMore(anyOf(letter, digit, '-')))
    .groupedAs('slug')
    .at.lineStart()
    .at.lineEnd(),
)

const price = createRegExp(
  maybe('$').groupedAs('currency'),
  oneOrMore(digit).groupedAs('whole'),
  maybe('.', oneOrMore(digit).groupedAs('fraction')),
)

const discussionCount = createRegExp(
  exactly('Posted ')
    .and(oneOrMore(digit).groupedAs('count'))
    .at.lineStart(),
)

export default {
  props: {
    endpoint: { default: '/api/products', type: String },
    initialPage: { default: 1, type: Number },
  },
  data() {
    return {
      error: '',
      loading: false,
      page: this.initialPage,
      products: [],
      search: '',
    }
  },
  computed: {
    filtered() {
      const term = this.search.trim().toLowerCase()
      if (!term)
        return this.products
      return this.products.filter(product => product.title.toLowerCase().includes(term))
    },
    hasNext() {
      return this.products.length >= 20
    },
    summary() {
      const total = this.filtered.reduce((sum, product) => sum + product.amount, 0)
      return `${this.filtered.length} items, ${total} total`
    },
  },
  watch: {
    search() {
      this.page = 1
    },
    endpoint() {
      this.load()
    },
  },
  mounted() {
    this.load()
  },
  methods: {
    async load() {
      this.loading = true
      this.error = ''
      try {
        const response = await fetch(`${this.endpoint}?page=${this.page}`)
        if (!response.ok)
          throw new Error(`request failed with ${response.status}`)
        const body = await response.json()
        this.products = body.items.map((item) => {
          const match = price.exec(item.price)
          return {
            amount: match
              ? Number(`${match.groups.whole}.${match.groups.fraction ?? 0}`)
              : 0,
            id: item.id,
            title: item.title,
          }
        })
      }
      catch (error) {
        this.error = error.message
      }
      finally {
        this.loading = false
      }
    },
    next() {
      if (this.hasNext) {
        this.page += 1
        this.load()
      }
    },
    previous() {
      if (this.page > 1) {
        this.page -= 1
        this.load()
      }
    },
    linkFor(product) {
      return `/${slug.exec(product.title)?.groups.slug ?? product.id}`
    },
    discussionLabel(thread) {
      const match = discussionCount.exec(thread.title)
      return match
        ? `${match.groups.count} comments`
        : 'no comments'
    },
  },
}
