<script setup lang="ts">
import { samples } from '#build/samples.mjs'
import { defaultExample } from '~/composables/usePattern'

const state = usePattern()
usePatternTitle(state, 'Translate')

const semver = samples.semver!
const typedGroups = samples['typed-groups']!
</script>

<template>
  <main id="content" tabindex="-1" class="page page-home">
    <h1 class="home-title">
      A compiled-away, type-safe, readable RegExp alternative
    </h1>

    <section class="home-tool" aria-label="Translate a regex">
      <RegexBox :state="state" />
      <RegexExamples :state="state" />
      <StaleNote :state="state" />
      <div class="panes">
        <PanelFrame title="magic-regexp">
          <p class="panel-empty">
            The magic-regexp code for your pattern appears here, ready to copy.
          </p>
        </PanelFrame>
        <PanelFrame title="Explanation">
          <p class="panel-empty">
            Each step of the pattern appears here in plain English.
          </p>
        </PanelFrame>
      </div>
      <p>
        <NuxtLink to="/play" class="button">
          Open in the playground
        </NuxtLink>
      </p>
    </section>

    <section class="home-project" aria-labelledby="in-your-project">
      <div class="home-project-head">
        <h2 id="in-your-project">
          In your project
        </h2>
        <p class="small">
          Shown for the default example, <code>{{ defaultExample.literal }}</code>.
        </p>
      </div>
      <CodeSample title="Reads like what it matches" :code="semver.code" :document="semver.document" caption="semver.ts">
        <p>Each part of the pattern is a named helper, so the code says what the regex means.</p>
      </CodeSample>
      <CodeSample title="Capture groups are typed" :code="typedGroups.code" :document="typedGroups.document" caption="parse-version.ts">
        <p>Named groups come back as typed properties. A group that always matches is a <code>string</code>, an optional one can be <code>undefined</code>, and a group that does not exist is a type error.</p>
      </CodeSample>
      <CodeSample title="Compiles away" :code="semver.compiled" :document="semver.compiledDocument" caption="semver.ts, after the build-time transform">
        <p>With the transform enabled, <code>createRegExp</code> becomes a plain RegExp literal at build time, so the helpers never reach your bundle.</p>
      </CodeSample>
    </section>
  </main>
</template>

<style>
.page {
  width: 100%;
  margin: 0 auto;
  padding: var(--space-5) var(--space-5) var(--space-7);
}

.page-home {
  max-width: 68rem;
  display: grid;
  gap: var(--space-7);
  align-content: start;
}

.home-title {
  font-size: var(--text-h1);
  letter-spacing: -0.015em;
  max-width: 24ch;
}

.home-tool {
  display: grid;
  gap: var(--space-4);
}

.panes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.home-project {
  display: grid;
  gap: var(--space-6);
}

.home-project-head {
  display: grid;
  gap: var(--space-2);
}

.home-project-head h2 {
  font-size: 1.5rem;
}

.home-project-head code {
  overflow-wrap: anywhere;
}

@media (width < 52rem) {
  .panes {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (width < 40rem) {
  .page {
    padding: var(--space-4) var(--space-4) var(--space-6);
  }
}
</style>
