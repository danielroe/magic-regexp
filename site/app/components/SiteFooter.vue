<template>
  <footer class="site-footer">
    <p>magic-regexp is MIT licensed.</p>
    <ul>
      <li><NuxtLink to="/docs">Docs</NuxtLink></li>
      <li><a href="https://github.com/danielroe/magic-regexp">GitHub</a></li>
      <li><a href="https://npmx.dev/package/magic-regexp">npm</a></li>
    </ul>
  </footer>
</template>

<style>
.site-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-5);
  padding: var(--space-6) var(--space-5);
  color: var(--muted);
  font-size: var(--text-small);
}

.site-footer ul {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.site-footer a {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-tool);
  padding: 0 var(--space-2);
  color: var(--accent-text);
}
</style>
