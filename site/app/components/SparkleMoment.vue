<script setup lang="ts">
interface Star {
  id: number
  x: string
  y: string
  size: number
  colour: string
  delay: number
}

const total = 320

const layout: Omit<Star, 'id'>[] = [
  { x: '-6px', y: '-30%', size: 12, colour: 'var(--accent)', delay: 0 },
  { x: 'calc(100% - 2px)', y: '-38%', size: 9, colour: 'var(--accent-2)', delay: 40 },
  { x: 'calc(100% - 10px)', y: '88%', size: 7, colour: 'var(--info)', delay: 80 },
]

const stars = ref<Star[]>([])
const layer = useTemplateRef<HTMLElement>('layer')
let next = 0
let running: Animation[] = []

function stop() {
  for (const animation of running)
    animation.cancel()
  running = []
  stars.value = []
}

/** Marks a moment with three stars around the slot. Does nothing under reduced motion. */
async function play() {
  stop()
  if (matchMedia('(prefers-reduced-motion: reduce)').matches)
    return
  stars.value = layout.map(star => ({ ...star, id: next++ }))
  await nextTick()
  const elements = [...(layer.value?.children ?? [])] as SVGElement[]
  running = elements.map((element, index) => element.animate([
    { transform: 'scale(0) rotate(-20deg)', opacity: 0 },
    { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 0.45 },
    { transform: 'scale(0.6) rotate(10deg)', opacity: 0 },
  ], {
    duration: total - layout[index]!.delay,
    delay: layout[index]!.delay,
    easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    fill: 'both',
  }))
  const current = running
  await Promise.allSettled(current.map(animation => animation.finished))
  if (current === running)
    stop()
}

onBeforeUnmount(stop)

defineExpose({ play })
</script>

<template>
  <span class="moment">
    <slot />
    <span ref="layer" class="moment-layer" aria-hidden="true">
      <svg
        v-for="star in stars"
        :key="star.id"
        class="moment-star"
        viewBox="0 0 24 24"
        :width="star.size"
        :height="star.size"
        :style="{ left: star.x, top: star.y, color: star.colour }"
      >
        <path fill="currentColor" d="M12 0C12.9 7.2 16.8 11.1 24 12C16.8 12.9 12.9 16.8 12 24C11.1 16.8 7.2 12.9 0 12C7.2 11.1 11.1 7.2 12 0Z" />
      </svg>
    </span>
  </span>
</template>

<style>
.moment {
  position: relative;
  display: inline-flex;
}

.moment-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.moment-star {
  position: absolute;
}
</style>
