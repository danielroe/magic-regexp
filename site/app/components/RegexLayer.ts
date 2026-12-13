import type { VNode } from 'vue'
import type { Segment } from '~/utils/pattern'

function render(segments: Segment[]): VNode[] {
  return segments.map((segment) => {
    if (segment.kind === 'text') {
      return h('span', {
        'class': ['tok', `role-${segment.role}`, segment.invalid && 'tok-invalid'],
        'data-node': segment.node,
      }, segment.text)
    }
    return h('span', {
      'class': ['set', `set-${segment.role}`],
      'style': { '--depth': segment.depth },
      'data-node': segment.node,
    }, [
      segment.label === undefined
        ? null
        : h('span', { class: 'cap-anchor' }, h('span', { 'class': 'cap-label', 'data-label': '' }, segment.label)),
      ...render(segment.children),
    ])
  })
}

/** The coloured copy of the typed text that sits behind the regex box's textarea. */
export default defineComponent({
  name: 'RegexLayer',
  props: {
    segments: { type: Array as PropType<Segment[]>, required: true },
    text: { type: String, required: true },
  },
  setup(props) {
    return () => h('div', { 'class': 'regex-layer', 'aria-hidden': 'true' }, [
      ...render(props.segments),
      !props.text || props.text.endsWith('\n')
        ? '\u00A0'
        : null,
    ])
  },
})
