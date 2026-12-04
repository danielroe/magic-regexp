<script setup lang="ts">
const links = [
  { to: '/', label: 'Translate' },
  { to: '/play', label: 'Playground' },
  { to: '/check', label: 'Check' },
  { to: '/docs', label: 'Docs' },
]
</script>

<template>
  <header class="top-bar">
    <NuxtLink to="/" class="brand">
      <UnicornMark class="brand-mark" />
      <span class="brand-word">magic-regexp</span>
    </NuxtLink>
    <nav aria-label="Main" class="top-nav">
      <ul>
        <li v-for="link in links" :key="link.to">
          <NuxtLink :to="link.to" class="top-link">
            {{ link.label }}
          </NuxtLink>
        </li>
        <li>
          <a href="https://github.com/danielroe/magic-regexp" class="top-link">GitHub</a>
        </li>
      </ul>
    </nav>
    <ThemeToggle class="top-theme" />
  </header>
</template>

<style>
.top-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-5);
  padding: var(--space-3) var(--space-5);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control);
  color: var(--fg);
  font-weight: 800;
  font-size: 1.125rem;
  letter-spacing: -0.01em;
  text-decoration: none;
}

.brand-mark {
  width: 32px;
  height: 32px;
  flex: none;
}

.top-nav {
  flex: 1;
}

.top-nav ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.top-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--control);
  padding: 0 var(--space-3);
  border-radius: var(--radius-pill);
  color: var(--fg);
  font-size: var(--text-small);
  font-weight: 600;
  text-decoration: none;
}

.top-link:hover {
  background: var(--sunken);
}

.top-link[aria-current='page'] {
  background: var(--sunken);
  color: var(--accent-text);
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 0.35em;
}

@media (width < 40rem) {
  .top-bar {
    padding: var(--space-2) var(--space-4);
  }

  .top-nav {
    order: 3;
    flex-basis: 100%;
  }

  .top-nav ul {
    gap: var(--space-2);
  }

  .top-link {
    padding: 0 var(--space-2);
  }

  .top-theme {
    margin-left: auto;
  }
}
</style>
