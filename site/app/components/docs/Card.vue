<script setup lang="ts">
defineOptions({ inheritAttrs: false })
</script>

<template>
  <li>
    <h2>
      <slot name="title" />
    </h2>
    <div>
      <slot name="description" />
    </div>
  </li>
</template>
