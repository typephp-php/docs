---
title: "TypePHP Playground: Run PHP 8.5 & Reified Generics in Browser"
description: "Run PHP 8.5 with TypePHP in your browser via WebAssembly. Test runtime PHPDoc checks, reified generics, array shapes, typestates, and AST transforms live."
layout: page
aside: false
sidebar: false
---

<script setup>
import Playground from './.vitepress/theme/components/Playground.vue'
</script>

<h1 class="playground-sr-only">TypePHP Interactive PHP 8.5 WebAssembly Playground</h1>

<ClientOnly>
  <Playground />
</ClientOnly>

<noscript>
  <section class="playground-noscript">
    <p>
      The TypePHP Playground runs real PHP 8.5 in your browser using WebAssembly so you can test runtime PHPDoc type enforcement, reified generics, array shapes, typestates (<code>@self-out</code>), multi-file autoloading, and compile-time AST check elimination with zero local setup.
    </p>
    <p>
      JavaScript and WebAssembly are required to launch the interactive editor. You can still read the
      <a href="/docs/getting-started/playground">Playground Guide</a> or the
      <a href="/docs/getting-started/installation">TypePHP Documentation</a>.
    </p>
  </section>
</noscript>
