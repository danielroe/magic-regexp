<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  level?: 2 | 3
}>(), { level: 2 })

const id = useId()
</script>

<template>
  <section class="panel" :aria-labelledby="id">
    <div class="panel-header">
      <component :is="`h${level}`" :id="id">
        {{ title }}
      </component>
      <slot name="tools" />
    </div>
    <div class="panel-body">
      <slot />
    </div>
  </section>
</template>
