<script setup lang="ts">
const state = usePattern()
usePatternTitle(state, 'Check')
</script>

<template>
  <main id="content" tabindex="-1" class="page page-check">
    <header class="check-head">
      <h1 class="check-verdict">
        No verdict yet
      </h1>
      <p class="check-lede prose">
        A verdict appears here when this page opens from a link that carries a pattern and the strings it should and should not match.
      </p>
      <NoScriptNote />
    </header>

    <PanelFrame title="Checks">
      <p class="panel-empty">
        One line per check appears here: whether each string matches as expected, whether the pattern is safe, and which engines support it.
      </p>
    </PanelFrame>

    <section class="check-pattern" aria-label="Pattern">
      <RegexBox :state="state" label="Pattern" />
      <RegexExamples :state="state" />
      <StaleNote :state="state" />
    </section>

    <PanelFrame title="Strings">
      <p class="panel-empty">
        The strings from the link appear here, failing first, each with what it should do and what it did.
      </p>
    </PanelFrame>

    <div class="panes">
      <PanelFrame title="magic-regexp">
        <p class="panel-empty">
          The magic-regexp code for the pattern appears here, ready to copy.
        </p>
      </PanelFrame>
      <PanelFrame title="Explanation">
        <p class="panel-empty">
          Each step of the pattern appears here in plain English.
        </p>
      </PanelFrame>
    </div>
  </main>
</template>

<style>
.page-check {
  max-width: 76rem;
  display: grid;
  gap: var(--space-5);
  align-content: start;
}

.check-head {
  display: grid;
  gap: var(--space-2);
}

.check-verdict {
  font-size: var(--text-h1);
  letter-spacing: -0.015em;
}

.check-lede {
  color: var(--muted);
}

.check-pattern {
  display: grid;
  gap: var(--space-2);
}
</style>
