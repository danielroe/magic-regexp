---
title: Home
navigation: false
---

<!-- eslint-disable markdown/no-missing-atx-heading-space -->

::hero
---
actions:
  - name: Documentation
    leftIcon: 'lucide:rocket'
    to: /guide
  - name: Try it out
    leftIcon: 'lucide:play'
    variant: outline
    to: /play
---

#title
magic-regexp

#description
A compiled-away, type-safe, readable RegExp alternative.
::

::card-group
  ::card
  ---
  icon: 'heroicons-cube-transparent'
  icon-size: 26
  ---

  #title
  Lightweight runtime

  #description
  A small runtime when the transform is not used.
  ::

  ::card
  ---
  icon: 'heroicons-wrench'
  icon-size: 26
  ---

  #title
  ... or pure RegExp

  #description
  Ships with a transform that compiles every pattern to a plain regular expression.
  ::

  ::card
  ---
  icon: 'heroicons-shield-check'
  icon-size: 26
  ---

  #title
  Type-safe

  #description
  Capture groups are typed from the pattern, and the pattern shows on hover as you build it.
  ::

  ::card
  ---
  icon: 'heroicons-book-open'
  icon-size: 26
  ---

  #title
  Intuitive syntax

  #description
  Natural language syntax regular expression builder.
  ::
::
