<template>
  <div class="tp-home">
    <section class="tp-hero">
      <div class="tp-hero-bg" aria-hidden="true"></div>
      <div class="tp-container tp-hero-grid">
        <!-- Left: Pitch & Actions -->
        <div class="tp-hero-copy">
          <div class="tp-eyebrow">
            <span class="tp-eyebrow-dot"></span>
            <span>Pure PHP 8.1+</span>
            <span class="tp-eyebrow-sep">·</span>
            <span>Complete Drop-In</span>
          </div>

          <h1 class="tp-hero-title">
            <span class="tp-hero-brand">TypePHP</span>
            Runtime Type Safety<br />
            <span class="tp-gradient-text">&amp; Reified Generics for PHP.</span>
          </h1>

          <p class="tp-hero-lead">
            Put an end to DocBlock lies. TypePHP turns your existing PHPDoc
            annotations, from reified generics and typed arrays to array shapes
            and typestates, into active runtime guard rails. It works hand in
            hand with static analyzers like PHPStan and Psalm for end-to-end
            type safety across the entire PHP 8.1+ ecosystem.
          </p>

          <div class="tp-hero-actions">
            <a href="/playground" class="tp-btn tp-btn-primary">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>Open Playground</span>
            </a>
            <a href="/docs/getting-started/installation" class="tp-btn tp-btn-secondary">
              <span>Get Started</span>
              <span aria-hidden="true">→</span>
            </a>
            <a href="/lang/" class="tp-btn tp-btn-secondary">
              <span>Explore TypePHP Lang (.tphp)</span>
              <span aria-hidden="true">→</span>
            </a>
            <a href="https://github.com/typephp-php/typephp" target="_blank" rel="noopener noreferrer" class="tp-btn tp-btn-secondary">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12z"/></svg>
              <span>GitHub</span>
            </a>
          </div>

          <!-- Copyable Install Command -->
          <div class="tp-install-bar" role="region" aria-label="Install command">
            <span class="tp-install-prompt">$</span>
            <code class="tp-install-cmd">{{ installCmd }}</code>
            <button type="button" class="tp-install-copy" :title="copiedInstall ? 'Copied!' : 'Copy install command'"
              @click="copyInstall">
              <svg v-if="!copiedInstall" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
                stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#10b981" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Right: Live Runnable Hero Snippet -->
        <div class="tp-hero-sandbox">
          <TypePHPSnippet title="ReifiedGenerics.php" :code="heroSnippet" default-view="source" />
          <div class="tp-sandbox-caption">
            <span class="tp-live-dot"></span>
            <span>Live PHP 8.5 WebAssembly · Click <strong>Run</strong>, <strong>Edit</strong>, or inspect
              <strong>Transformed</strong> AST</span>
          </div>
        </div>
      </div>
    </section>

    <section class="tp-metrics">
      <div class="tp-container">
        <div class="tp-metrics-grid">
          <div class="tp-metric-cell">
            <span class="tp-metric-value">3.5M+</span>
            <span class="tp-metric-label">ops/sec with PHP 8 Tracing JIT</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">~1.2% - 5.0%</span>
            <span class="tp-metric-label">overhead on i/o heavy PHP test suites</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">0</span>
            <span class="tp-metric-label">C-extensions or custom runtimes required</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">0-Drift</span>
            <span class="tp-metric-label">exact source-line error stack traces</span>
          </div>
        </div>
      </div>
    </section>

    <!-- ===================================================================
         1.5. TIRED OF DOCBLOCKS? -> TYPEPHP LANG (.tphp)
         =================================================================== -->
    <section class="tp-section tp-section-alt">
      <div class="tp-container tp-lang-grid">
        <div class="tp-lang-copy">
          <span class="tp-kicker violet">Optional Syntax Layer</span>
          <h2 class="tp-section-title">Tired of writing types in DocBlock comments?</h2>
          <p class="tp-section-sub">
            Keep the exact same runtime enforcement without the comment boilerplate.
            <strong>TypePHP Lang (<code>.tphp</code>)</strong> brings concise inline
            generics, shapes, arrow callables, multi-line short closures, scoped
            <code>type</code> aliases, and <code>mutates</code> typestates that compile
            on the fly to standard PHP 8.3+ and PHPDocs with exact 1-to-1 line numbers.
          </p>

          <ul class="tp-lang-points">
            <li>Zero mandatory dev build step.. edit a <code>.tphp</code> file and run via JIT</li>
            <li>Mix <code>.php</code> and <code>.tphp</code> freely in the same PSR-4 Composer package</li>
            <li>Zero-config VS Code and PhpStorm plugins powered by <code>tphp lsp</code></li>
          </ul>

          <div class="tp-lang-actions">
            <a href="/lang/" class="tp-btn tp-btn-primary">
              <span>Explore TypePHP Lang (.tphp)</span>
              <span aria-hidden="true">→</span>
            </a>
            <a href="/lang/docs/getting-started/quick-start" class="tp-btn tp-btn-secondary">
              <span>Quick Start</span>
            </a>
          </div>
        </div>

        <div class="tp-lang-compare">
          <div class="tp-lang-card">
            <div class="tp-lang-card-bar">
              <span class="tp-diff-pill source">Collection.php</span>
              <span class="tp-lang-card-note">Standard PHPDoc</span>
            </div>
            <pre class="tp-lang-pre"><code v-html="langBeforeHtml"></code></pre>
          </div>

          <div class="tp-lang-card tp-lang-card-tphp">
            <div class="tp-lang-card-bar">
              <span class="tp-diff-pill tphp">Collection.tphp</span>
              <span class="tp-lang-card-note">TypePHP Lang</span>
            </div>
            <pre class="tp-lang-pre"><code v-html="langAfterHtml"></code></pre>
          </div>
        </div>
      </div>
    </section>

    <section class="tp-section tp-section-first">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">A First for PHP</span>
          <h2 class="tp-section-title">
            The first pure userland library to enforce PHPDoc types at runtime and bring true reified generics.
          </h2>
          <p class="tp-section-sub">
            For years, PHPDoc annotations were treated as passive comments that quietly drifted into DocBlock lies while PHP developers waited on engine-level generics.
            TypePHP enforces your existing contracts during execution and keeps generic types alive in memory, all in 100% pure PHP userland.
          </p>
        </div>

        <div class="tp-first-grid">
          <article class="tp-first-card">
            <span class="tp-first-index">01 · Eradicate DocBlock Lies</span>
            <h3 class="tp-first-title">Comments Become Live Guard Rails</h3>
            <p class="tp-first-desc">
              Uses Load-Time Weaving through PHP's native stream wrapper to turn your existing
              <code>@param</code>, <code>@return</code>, <code>@var</code>, and array shape annotations into real runtime checks so stale or dishonest DocBlocks fail loudly instead of leaking bugs.
            </p>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">02 · True Reified Generics</span>
            <h3 class="tp-first-title">Real Memory State, Not Type Erasure</h3>
            <p class="tp-first-desc">
              Preserves generic template bindings per object instance in native <code>\WeakMap</code> memory, enabling
              runtime introspection, variance enforcement, cloning, and in-place <code>@self-out</code> typestates.
            </p>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">03 · 100% Pure Userland PHP</span>
            <h3 class="tp-first-title">No C-Extensions or Custom Runtimes</h3>
            <p class="tp-first-desc">
              Installs via Composer and runs directly on standard PHP 8.1+ across Linux, macOS, and Windows with no
              custom binaries, no FFI extensions, and no ahead-of-time build step.
            </p>
          </article>
        </div>
      </div>
    </section>

    <section class="tp-section tp-section-alt">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Interactive Demo</span>
          <h2 class="tp-section-title">Enforce the types PHP ignores.</h2>
          <p class="tp-section-sub">
            Switch tabs below and hit <strong>Run</strong> or <strong>Edit</strong> to test real runtime contracts
            directly in your browser.
          </p>
        </div>

        <div class="tp-tabs" role="tablist" aria-label="Interactive feature demos">
          <button v-for="demo in demos" :key="demo.id" type="button" role="tab"
            :aria-selected="activeDemoId === demo.id" :class="['tp-tab-btn', { active: activeDemoId === demo.id }]"
            @click="activeDemoId = demo.id">
            <span class="tp-tab-badge">{{ demo.badge }}</span>
            <span>{{ demo.label }}</span>
          </button>
        </div>

        <div class="tp-demo-panel">
          <div class="tp-demo-meta">
            <p class="tp-demo-desc">{{ activeDemo.description }}</p>
            <a :href="activeDemo.docLink" class="tp-demo-link">
              Read documentation →
            </a>
          </div>

          <TypePHPSnippet :key="activeDemo.id" :title="activeDemo.filename" :code="activeDemo.code"
            :files="activeDemo.files" :config="activeDemo.config" default-view="source" />
        </div>
      </div>
    </section>

    <section class="tp-section tp-section-e2e">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">End-to-End Type Safety</span>
          <h2 class="tp-section-title">Works hand in hand with static analysis.</h2>
          <p class="tp-section-sub">
            TypePHP is a partner to PHPStan, Psalm, Phan, and Mago, not a replacement.
            Static analyzers verify your code before it runs while TypePHP covers the dynamic runtime blind spots they
            cannot see.
          </p>
          <a href="/docs/comparison" class="tp-section-link">
            Compare with PHPStan, Psalm, Assert, Valinor, and Swoole TypePHP →
          </a>
        </div>

        <div class="tp-e2e-grid">
          <!-- Static Analysis Card -->
          <div class="tp-e2e-card">
            <div class="tp-e2e-head">
              <span class="tp-e2e-pill">Compile-Time</span>
              <span class="tp-e2e-tools">PHPStan · Psalm · Phan · Mago </span>
            </div>
            <h3 class="tp-e2e-title">Static Analysis</h3>
            <p class="tp-e2e-desc">
              Verifies source structure and logic offline in your IDE and CI pipeline before code executes.
            </p>
            <ul class="tp-e2e-list">
              <li>Catches syntax mistakes, dead code paths, and invalid method calls early</li>
              <li>Verifies static call graphs and contract consistency across files</li>
              <li>Gives instant editor autocomplete and refactoring feedback</li>
            </ul>
          </div>

          <!-- Connector Badge -->
          <div class="tp-e2e-plus" aria-hidden="true">+</div>

          <!-- TypePHP Runtime Card -->
          <div class="tp-e2e-card tp-e2e-card-highlight">
            <div class="tp-e2e-head">
              <span class="tp-e2e-pill active">Runtime Boundaries</span>
              <span class="tp-e2e-tools">Zend Engine · WeakMap</span>
            </div>
            <h3 class="tp-e2e-title">TypePHP Enforcement</h3>
            <p class="tp-e2e-desc">
              Guards live data in RAM where static analyzers are blind, closing the gap between comments and reality.
            </p>
            <ul class="tp-e2e-list highlight">
              <li>Validates dynamic data like JSON APIs, webhooks, cache payloads, and database rows</li>
              <li>Enforces untyped arrays, nested shapes, and compiled DI container injections</li>
              <li>Protects recursive and reified generics, aliased references, and <code>@self-out</code> typestates
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section class="tp-section tp-section-alt">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Architecture</span>
          <h2 class="tp-section-title">Engineered for real-world PHP codebases.</h2>
          <p class="tp-section-sub">
            Clean compile-time AST optimization paired with mechanically sympathetic runtime checks.
          </p>
        </div>

        <div class="tp-bento">
          <article class="tp-bento-card tp-bento-wide">
            <div class="tp-bento-tag">Performance</div>
            <h3 class="tp-bento-title">Compile-Time AST Check Elimination</h3>
            <p class="tp-bento-desc">
              Expressions proven valid at load time, such as literals, folded arithmetic,
              <code>$this</code> chains, empty lists, and enum cases, skip runtime wrappers entirely and run at 100%
              native C-speed.
            </p>
            <div class="tp-mini-diff">
              <div class="tp-mini-diff-row">
                <span class="tp-diff-pill source">Source</span>
                <code>/** @return positive-int */ return 60 * 60;</code>
              </div>
              <div class="tp-mini-diff-row">
                <span class="tp-diff-pill compiled">Emitted</span>
                <code>return 60 * 60; <span class="tp-diff-comment">// 0 wrappers · 1 ZEND_RETURN opcode</span></code>
              </div>
            </div>
            <a href="/docs/advanced/compile-time-elimination" class="tp-bento-link">
              Explore check elimination →
            </a>
          </article>

          <!-- Card 2: Reified Generics -->
          <article class="tp-bento-card tp-bento-narrow">
            <div class="tp-bento-tag violet">Flagship</div>
            <h3 class="tp-bento-title">True Reified Generics</h3>
            <p class="tp-bento-desc">
              Generic bindings live in native <code>\WeakMap</code> memory, surviving untyped framework boundaries
              while supporting variance, cloning, and <code>@self-out</code> typestates with zero memory leaks.
            </p>
            <div class="tp-code-chip">
              <code>TypePHP::getGenericType($users)</code>
              <span class="tp-chip-arrow">⇒</span>
              <code class="tp-chip-result">'App\Models\User'</code>
            </div>
            <a href="/docs/generics/class-generics-and-upper-bounds" class="tp-bento-link">
              Explore generics →
            </a>
          </article>

          <!-- Card 3: Full PHP 8.1+ Ecosystem Drop-In -->
          <article class="tp-bento-card tp-bento-narrow">
            <div class="tp-bento-tag">Full PHP 8.1+ Ecosystem</div>
            <h3 class="tp-bento-title">Complete Drop-In, Not a Subset</h3>
            <p class="tp-bento-desc">
              Supports the entire PHP 8.1+ language and Composer ecosystem with no restricted dialect,
              no custom compiler, and no syntax rewrites. Reify native PHP C classes, functions, and
              C extensions (<code>ArrayObject</code>, <code>usort</code>, <code>ext-json</code>,
              <code>PDO</code>) via <code>.stub</code> files and honor
              <code>@phpstan-* &gt; @psalm-* &gt; @*</code> tags out of the box.
            </p>
            <div class="tp-eco-pills">
              <span>PHP 8.1+</span>
              <span>Laravel</span>
              <span>Symfony</span>
              <span>Shopware</span>
              <span>WordPress</span>
              <span>Pest</span>
              <span>PHPUnit</span>
              <span>Composer</span>
            </div>
            <a href="/docs/generics/native-php-reification" class="tp-bento-link">
              Reifying built-in PHP &amp; stubs →
            </a>
            <a href="/docs/advanced/stubs" class="tp-bento-link">
              Stubs &amp; vendor isolation →
            </a>
          </article>

          <!-- Wide Card 4: 1-Pass Audit Mode -->
          <article class="tp-bento-card tp-bento-wide">
            <div class="tp-bento-tag">Onboarding &amp; CI</div>
            <h3 class="tp-bento-title">1-Pass Codebase Auditing &amp; Parallel Sharding</h3>
            <p class="tp-bento-desc">
              Onboard legacy codebases without crashing on the first error. Collect every unique violation across
              parallel
              Pest/ParaTest workers into a deduplicated JSON audit report and gate CI builds automatically.
            </p>
            <div class="tp-terminal-preview" aria-label="CLI audit report preview">
              <div class="tp-term-line"><span class="tp-term-dim">$</span> vendor/bin/typephp report</div>
              <div class="tp-term-line tp-term-header">TYPEPHP Violation Audit Report <span class="tp-term-dim">(2
                  violations · 2 files)</span></div>
              <div class="tp-term-line"><span class="tp-term-file">src/Services/PaymentService.php</span></div>
              <div class="tp-term-line"> <span class="tp-term-dim">Line 42</span> <span
                  class="tp-term-warn">parameter</span> <span class="tp-term-cyan">$amount</span> expected positive-int,
                negative int (-50)</div>
              <div class="tp-term-line"><span class="tp-term-file">src/Models/User.php</span></div>
              <div class="tp-term-line"> <span class="tp-term-dim">Line 88</span> <span
                  class="tp-term-warn">return</span> <span class="tp-term-cyan">return</span> expected list&lt;int&gt;,
                Role returned</div>
            </div>
            <a href="/docs/testing/violation-reporting" class="tp-bento-link">
              Explore audit reporting →
            </a>
          </article>
        </div>
      </div>
    </section>

    <!-- ===================================================================
         5. ZERO LINE-DRIFT STACK TRACES (FRAMED SWITCHER)
         =================================================================== -->
    <section class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Developer Experience</span>
          <h2 class="tp-section-title">Exact line numbers. Zero line-drift.</h2>
          <p class="tp-section-sub">
            Injected guard rails are lexically squashed onto existing lines so Ignition, Symfony ErrorHandler,
            Pest, and Xdebug always highlight the exact line in your original source file.
          </p>
        </div>

        <div class="tp-trace-tabs" role="tablist" aria-label="Framework error traces">
          <button v-for="trace in traces" :key="trace.id" type="button" role="tab"
            :aria-selected="activeTraceId === trace.id"
            :class="['tp-trace-tab', { active: activeTraceId === trace.id }]" @click="activeTraceId = trace.id">
            {{ trace.label }}
          </button>
        </div>

        <div class="tp-window-frame">
          <div class="tp-window-bar">
            <div class="tp-window-dots" aria-hidden="true">
              <span></span><span></span><span></span>
            </div>
            <span class="tp-window-title">{{ activeTrace.caption }}</span>
          </div>
          <div class="tp-window-body">
            <img :src="activeTrace.image" :alt="activeTrace.alt" class="tp-trace-img" loading="lazy" />
          </div>
        </div>
      </div>
    </section>

    <!-- ===================================================================
         6. CLOSING CTA + FOOTER
         =================================================================== -->
    <section class="tp-cta-section">
      <div class="tp-container">
        <div class="tp-cta-box">
          <h2 class="tp-cta-title">Eradicate DocBlock lies for good.</h2>
          <p class="tp-cta-sub">
            Stop trusting passive comments at runtime. Pair TypePHP with PHPStan or Psalm in 30 seconds for complete, end-to-end type safety across your PHP 8.1+ codebase.
          </p>
          <div class="tp-cta-actions">
            <a href="/docs/getting-started/installation" class="tp-btn tp-btn-primary">
              Get Started →
            </a>
            <a href="/playground" class="tp-btn tp-btn-secondary">
              Try in Playground
            </a>
            <a
              href="https://github.com/typephp-php/typephp"
              target="_blank"
              rel="noopener noreferrer"
              class="tp-btn tp-btn-secondary"
            >
              Star on GitHub
            </a>
          </div>
        </div>
      </div>
    </section>

    <footer class="tp-footer">
      <div class="tp-container tp-footer-grid">
        <div class="tp-footer-brand">
          <div class="tp-footer-logo">
            <img src="/favicon.svg" alt="TypePHP" width="24" height="24" />
            <span>TypePHP</span>
          </div>
          <p class="tp-footer-tagline">
            Transparent runtime type enforcement and reified generics in pure PHP.
          </p>
        </div>

        <div class="tp-footer-col">
          <h4>Documentation</h4>
          <a href="/docs/getting-started/installation">Installation</a>
          <a href="/docs/getting-started/quick-start">Quick Start</a>
          <a href="/docs/generics/class-generics-and-upper-bounds">Runtime Generics</a>
          <a href="/docs/generics/mutable-generics-and-typestates">Typestates (@self-out)</a>
        </div>

        <div class="tp-footer-col">
          <h4>Resources</h4>
          <a href="/lang/">TypePHP Lang (.tphp)</a>
          <a href="/playground">WASM Playground</a>
          <a href="/blog/">Engineering Blog</a>
          <a href="/docs/comparison">Tool Comparison &amp; Alternatives</a>
          <a href="/docs/production/performance-considerations">Performance &amp; Benchmarks</a>
          <a href="/docs/troubleshooting">Troubleshooting &amp; FAQ</a>
        </div>

        <div class="tp-footer-col">
          <h4>Community</h4>
          <a href="https://github.com/typephp-php/typephp" target="_blank" rel="noopener noreferrer">GitHub</a>
          <a href="https://github.com/typephp-php/typephp/issues" target="_blank" rel="noopener noreferrer">Issue
            Tracker</a>
          <a href="https://github.com/sponsors/rcalicdan" target="_blank" rel="noopener noreferrer">Sponsor</a>
        </div>
      </div>

      <div class="tp-container tp-footer-bottom">
        <span>Released under the MIT License.</span>
        <span>Built for modern PHP 8.1+.</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { PlaygroundConfig } from '../presets';
import { highlightPhp } from '../utils/docblock-highlighter';
import { highlightTphp } from '../utils/tphp-highlighter';

const langBeforeHtml = computed(() =>
  highlightPhp(`/** @template T */
class Collection {
    /** @var list<T> */
    public array $items = [];

    /** @param T $item */
    public function add(mixed $item): void {
        $this->items[] = $item;
    }
}

/** @var Collection<User> */
$users = new Collection();`)
);

const langAfterHtml = computed(() =>
  highlightTphp(`class Collection<T> {
    public list<T> $items = [];

    public function add(T $item): void {
        $this->items[] = $item;
    }
}

$users = new Collection<User>();`)
);

const installCmd = 'composer require --dev typephp/typephp';
const copiedInstall = ref(false);

function copyInstall() {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(installCmd).then(() => {
      copiedInstall.value = true;
      setTimeout(() => {
        copiedInstall.value = false;
      }, 2000);
    });
  }
}

const heroSnippet = `<?php

use TypePHP\\TypePHP;

class User {}
class Product {}

/** @template T */
class Collection {
    /** @param T $item */
    public function add(mixed $item): void {
        echo "✓ Added " . $item::class . "\\n";
    }
}

/** @var Collection<User> */
$users = new Collection();
$users->add(new User());
echo "✓ Type: " . TypePHP::getGenericType($users) . "\\n\\n";
$users->add(new Product()); // Throws TypeError!`;

interface DemoItem {
  id: string;
  badge: string;
  label: string;
  filename: string;
  description: string;
  docLink: string;
  config?: Partial<PlaygroundConfig>;
  code?: string;
  files?: Record<string, string>;
}

const demos: DemoItem[] = [
  {
    id: 'shapes',
    badge: 'Shapes',
    label: 'Array Shapes & key-of',
    filename: 'DatabaseConfig.php',
    description:
      'Enforce strict sealed array shapes, integer ranges, and dynamic constant key extractions at application boundaries.',
    docLink: '/docs/supported-types/arrays-and-shapes',
    code: `<?php

declare(strict_types=1);

class DatabaseMap {
    public const DRIVERS = [
        'mysql' => 'PDO\\\\MySQL\\\\Driver',
        'pgsql' => 'PDO\\\\PgSQL\\\\Driver',
    ];
}

/**
 * @param array{
 *     driver: key-of<DatabaseMap::DRIVERS>,
 *     host: non-empty-string,
 *     port: int<1, 65535>
 * } $config
 */
function connectDatabase(array $config): void {
    echo "✓ Connected via '{$config['driver']}' to {$config['host']}:{$config['port']}\\n";
}

// 1. Valid payload
connectDatabase(['driver' => 'mysql', 'host' => '127.0.0.1', 'port' => 3306]);

// 2. Invalid driver key rejected at runtime:
echo "\\nAttempting unapproved driver 'sqlite'...\\n";
connectDatabase(['driver' => 'sqlite', 'host' => '127.0.0.1', 'port' => 3306]);`,
  },
  {
    id: 'typestates',
    badge: 'Typestates',
    label: 'In-Place @self-out',
    filename: 'SessionMachine.php',
    description:
      'Mutate generic state in-place inside WeakMap memory, making illegal workflow transitions impossible without breaking object identity.',
    docLink: '/docs/generics/mutable-generics-and-typestates',
    code: `<?php

declare(strict_types=1);

use TypePHP\\TypePHP;

/**
 * @template TState of 'unauthenticated'|'authenticated' = 'unauthenticated'
 */
class Session 
{
    /**
     * @self-out self<'authenticated'> 
     */
    public function login(): void {}

    /**
     * @self-out self<'unauthenticated'> 
     */
    public function logout(): void {}
}

/**
 * @param Session<'authenticated'> $session
 */
function accessVault(Session $session): void {
    echo "✓ Access GRANTED to secret vault!\\n";
}

$session = new Session();
$session->login();
echo "State after login(): " . TypePHP::getGenericType($session) . "\\n";
accessVault($session);

$session->logout();
echo "\\nAttempting vault access after logout()...\\n";
accessVault($session);`,
  },
  {
    id: 'conditionals',
    badge: 'Algebra',
    label: 'Conditional Parameters',
    filename: 'WebhookDispatch.php',
    description:
      'Dynamically resolve parameter and return contracts based on runtime argument values or inferred generic templates.',
    docLink: '/docs/supported-types/unions-intersections-and-conditionals',
    code: `<?php

declare(strict_types=1);

/**
 * @param 'json'|'xml' $format
 * @param ($format is 'json' ? array<string, mixed> : non-empty-string) $payload
 */
function dispatchWebhook(string $format, mixed $payload): void {
    if (is_array($payload)) {
        echo "✓ Dispatched JSON payload (" . count($payload) . " fields)\\n";
    } else {
        echo "✓ Dispatched XML payload (" . strlen($payload) . " bytes)\\n";
    }
}

dispatchWebhook('json', ['status' => 'ok', 'code' => 200]);
dispatchWebhook('xml', '<response><status>ok</status></response>');

echo "\\nPassing raw string when format is 'json'...\\n";
dispatchWebhook('json', '{"status":"ok"}');`,
  },
  {
    id: 'audit',
    badge: 'Audit Mode',
    label: '1-Pass JSON Report',
    filename: 'AuditRun.php',
    description:
      'Run in non-fatal Report Mode to execute to completion and inspect every violation in the interactive Audit Report tab.',
    docLink: '/docs/testing/violation-reporting',
    config: { onViolation: 'report' },
    code: `<?php

declare(strict_types=1);

class PaymentService 
{
    /**
     * @param positive-int $amount
     */
    public function charge(int $amount): void {
        echo "Processed charge: {$amount}\\n";
    }

    /**
     * @return list<int> 
     */
    public function getStatusCodes(): array {
        return ['ok' => 200]; // Associative array violates list<int>!
    }
}

$service = new PaymentService();
$service->charge(-50);        // Recorded silently
$service->getStatusCodes();   // Recorded silently

echo "\\n✓ Finished cleanly (Exit 0). Click the 'Audit Report' tab above!\\n";`,
  },
  {
    id: 'native-stubs',
    badge: 'Stubs',
    label: 'Native PHP & C Extensions',
    filename: 'index.php + stubs/builtins.stub',
    description:
      'Enforce runtime generics and refined contracts on built-in PHP C classes (ArrayObject), native by-ref functions (usort), and C extensions (ext-json json_decode) with zero C extensions or FFI.',
    docLink: '/docs/generics/native-php-reification',
    files: {
      'index.php': `<?php

declare(strict_types=1);

use TypePHP\\TypePHP;

class Dog
{
    public function __construct(public string $name, public int $age = 1) {}
}

class Car {}

// 1. Reify built-in SPL C class ArrayObject via WeakMap
$dogs = new ArrayObject(['leader' => new Dog('Rex', 5)]);
$dogs->offsetSet('rookie', new Dog('Ada', 2));
$types = TypePHP::getGenericTypes($dogs);
echo "✓ Reified C class ArrayObject<{$types['TKey']}, {$types['TValue']}>\\n";

// 2. Enforce by-reference native C function usort()
$pack = array_values($dogs->getArrayCopy());
usort($pack, fn (Dog $a, Dog $b): int => $a->age <=> $b->age);
echo "✓ Sorted with native usort(): {$pack[0]->name}, {$pack[1]->name}\\n";

// 3. Enforce C extension function (ext-json) via @template-bind
/** @template-bind <array{id: positive-int, tag: non-empty-string}> */
$payload = json_decode('{"id": 42, "tag": "alpha"}', true);
echo "✓ Verified ext-json json_decode(): #{$payload['id']} ({$payload['tag']})\\n\\n";

echo "Attempting to write Car into ArrayObject<string, Dog>...\\n";
$dogs->offsetSet('bad', new Car());`,

      'stubs/builtins.stub': `<?php

/**
 * @template TKey of array-key
 * @template TValue
 */
class ArrayObject
{
    /** @param array<TKey, TValue>|object $array */
    public function __construct(array|object $array = [], int $flags = 0, string $iteratorClass = ArrayIterator::class) {}

    /**
     * @param TKey|null $key
     * @param TValue $value
     */
    public function offsetSet(mixed $key, mixed $value): void {}

    /** @return array<TKey, TValue> */
    public function getArrayCopy(): array {}
}

/**
 * @template T
 * @param list<T> &$array
 * @param callable(T, T): int $callback
 * @return true
 */
function usort(array &$array, callable $callback): bool {}

/**
 * @template T = mixed
 * @param non-empty-string $json
 * @return T
 */
function json_decode(string $json, ?bool $associative = null, int $depth = 512, int $flags = 0): mixed {}`,
    },
  },
];

const activeDemoId = ref<string>(demos[0].id);
const activeDemo = computed(() => demos.find((d) => d.id === activeDemoId.value) ?? demos[0]);

const traces = [
  {
    id: 'laravel',
    label: 'Laravel Ignition',
    caption: 'Laravel Ignition: Exact call-site attribution',
    image: '/screenshots/laravel-error-screen.png',
    alt: 'Laravel Ignition exception trace showing exact TypePHP source line',
  },
  {
    id: 'symfony',
    label: 'Symfony ErrorHandler',
    caption: 'Symfony ErrorHandler: Zero line-drift stack trace',
    image: '/screenshots/symfony-error-screen.png',
    alt: 'Symfony ErrorHandler exception trace showing exact TypePHP source line',
  },
  {
    id: 'pest',
    label: 'Pest CLI',
    caption: 'Pest PHP: Native CLI test failure output',
    image: '/screenshots/pestpest-error-screen.png',
    alt: 'Pest CLI exception trace showing exact TypePHP source line',
  },
];

const activeTraceId = ref<string>(traces[0].id);
const activeTrace = computed(() => traces.find((t) => t.id === activeTraceId.value) ?? traces[0]);
</script>

<style scoped>
.tp-home {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  font-family: var(--vp-font-family-base);
  overflow-x: clip;
}

.tp-home,
.tp-home * {
  box-sizing: border-box;
}

.tp-container {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 24px;
}

/* ==========================================================================
   1. Hero Section
   ========================================================================== */

.tp-hero {
  position: relative;
  padding: 36px 0 56px;
  border-bottom: 1px solid var(--vp-c-divider);
  overflow-x: clip;
}

.tp-hero-bg {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image: radial-gradient(var(--vp-c-divider) 1px, transparent 1px);
  background-size: 28px 28px;
  mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.9), rgba(0, 0, 0, 0.25) 75%, transparent);
  -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.9), rgba(0, 0, 0, 0.25) 75%, transparent);
}

:global(html.dark) .tp-hero-bg {
  background-image: radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px);
}

.tp-hero-grid {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.12fr);
  gap: 40px;
  align-items: start;
}

.tp-hero-copy {
  min-width: 0;
  max-width: 100%;
  padding-top: 8px;
  position: sticky;
  top: calc(var(--vp-nav-height, 64px) + 28px);
}

.tp-eyebrow {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  max-width: 100%;
  gap: 8px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 600;
  font-family: var(--vp-font-family-mono);
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  text-decoration: none;
  margin-bottom: 22px;
  transition: border-color 0.2s ease, color 0.2s ease;
}

.tp-eyebrow:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

.tp-eyebrow-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
  box-shadow: 0 0 8px var(--vp-c-brand-1);
}

.tp-eyebrow-sep {
  opacity: 0.45;
}

.tp-eyebrow-arrow {
  color: var(--vp-c-brand-1);
}

.tp-hero-title {
  margin: 0 0 18px;
  font-size: clamp(1.85rem, 3.9vw, 3.15rem);
  font-weight: 800;
  line-height: 1.08;
  letter-spacing: -0.04em;
  color: var(--vp-c-text-1);
  overflow-wrap: break-word;
}

.tp-hero-brand {
  display: block;
  font-size: 0.44em;
  font-weight: 700;
  letter-spacing: -0.015em;
  line-height: 1.25;
  color: var(--vp-c-text-2);
  margin-bottom: 8px;
}

.tp-gradient-text {
  color: var(--vp-c-brand-1);
}

.tp-hero-lead {
  margin: 0 0 28px;
  font-size: 1.05rem;
  line-height: 1.65;
  color: var(--vp-c-text-2);
  max-width: 500px;
}

.tp-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 22px;
}

.tp-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 18px;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  border-radius: 8px;
  text-decoration: none;
  transition: all 0.18s ease;
  cursor: pointer;
}

.tp-btn-primary {
  background: #0284c7;
  color: #ffffff;
  border: 1px solid rgba(56, 189, 248, 0.35);
  box-shadow: 0 4px 16px rgba(2, 132, 199, 0.28);
}

.tp-btn-primary:hover {
  background: #0ea5e9;
  color: #ffffff;
  transform: translateY(-1px);
  box-shadow: 0 6px 22px rgba(14, 165, 233, 0.38);
}

.tp-btn-secondary {
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  border: 1px solid var(--vp-c-divider);
}

.tp-btn-secondary:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-mute);
}

.tp-install-bar {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  padding: 8px 10px 8px 14px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
}

.tp-install-prompt {
  color: var(--vp-c-brand-1);
  font-weight: 700;
  user-select: none;
}

.tp-install-cmd {
  color: var(--vp-c-text-1);
  min-width: 0;
  flex: 1 1 auto;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tp-install-copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.tp-install-copy:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.tp-hero-sandbox {
  min-width: 0;
  max-width: 100%;
  --vp-code-font-size: 12.5px;
  --vp-code-line-height: 1.55;
}

.tp-hero-sandbox :deep(.typephp-snippet-card) {
  margin: 0 !important;
}

.tp-sandbox-caption {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--vp-c-text-3);
  padding-left: 4px;
}

.tp-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 8px rgba(16, 185, 129, 0.7);
  flex-shrink: 0;
}

/* ==========================================================================
   2. Metrics Strip
   ========================================================================== */

.tp-metrics {
  border-bottom: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.tp-metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.tp-metric-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 26px 20px;
  border-right: 1px solid var(--vp-c-divider);
}

.tp-metric-cell:last-child {
  border-right: none;
}

.tp-metric-value {
  font-family: var(--vp-font-family-mono);
  font-size: 1.75rem;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--vp-c-text-1);
}

.tp-metric-label {
  font-size: 13px;
  color: var(--vp-c-text-2);
  line-height: 1.4;
}

/* ==========================================================================
   3. Shared Sections & Interactive Tabs
   ========================================================================== */

.tp-section {
  padding: 76px 0;
  border-bottom: 1px solid var(--vp-c-divider);
}

.tp-section-alt {
  background: var(--vp-c-bg-alt);
}

.tp-section-head {
  max-width: 660px;
  margin-bottom: 36px;
}

.tp-kicker {
  display: inline-block;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--vp-c-brand-1);
  margin-bottom: 10px;
}

.tp-kicker.violet {
  color: var(--typephp-violet);
}

.tp-lang-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 32px;
  align-items: center;
}

.tp-lang-copy {
  min-width: 0;
}

.tp-lang-copy .tp-section-sub code,
.tp-lang-points code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.88em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-brand-1);
}

.tp-lang-points {
  margin: 20px 0 24px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.tp-lang-points li {
  position: relative;
  padding-left: 20px;
  font-size: 14px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}

.tp-lang-points li::before {
  content: '✓';
  position: absolute;
  left: 0;
  top: 0;
  font-weight: 700;
  color: var(--typephp-violet);
}

.tp-lang-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.tp-lang-compare {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  min-width: 0;
}

.tp-lang-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-code-block-bg);
  overflow: hidden;
}

.tp-lang-card-tphp {
  border-color: rgba(168, 85, 247, 0.4);
}

.tp-lang-card-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: var(--vp-c-bg-mute);
  border-bottom: 1px solid var(--vp-c-divider);
}

.tp-diff-pill.tphp {
  background: rgba(168, 85, 247, 0.14);
  color: var(--typephp-violet);
}

.tp-lang-card-note {
  font-size: 11px;
  color: var(--vp-c-text-3);
  font-family: var(--vp-font-family-mono);
}

.tp-lang-pre {
  margin: 0;
  padding: 14px 16px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.6;
  overflow-x: auto;
  color: #1d2023;
  font-variant-ligatures: none;
}

:global(html.dark) .tp-lang-pre {
  color: #cbd3dd;
}

.tp-lang-pre code {
  display: block;
  width: fit-content;
  min-width: 100%;
}

@media (max-width: 1024px) {
  .tp-lang-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
}

@media (max-width: 640px) {
  .tp-lang-compare {
    grid-template-columns: minmax(0, 1fr);
  }
}

.tp-section-title {
  margin: 0 0 12px;
  font-size: clamp(1.65rem, 3vw, 2.3rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.18;
  color: var(--vp-c-text-1);
}

.tp-section-sub {
  margin: 0;
  font-size: 1rem;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.tp-section-link {
  display: inline-block;
  margin-top: 12px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.tp-section-link:hover {
  text-decoration: underline;
}

.tp-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
}

.tp-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.tp-tab-btn:hover {
  color: var(--vp-c-text-1);
  border-color: var(--vp-c-border);
}

.tp-tab-btn.active {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
}

.tp-tab-badge {
  font-family: var(--vp-font-family-mono);
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-text-2);
}

.tp-tab-btn.active .tp-tab-badge {
  background: rgba(56, 189, 248, 0.18);
  color: var(--vp-c-brand-1);
}

.tp-demo-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.tp-demo-desc {
  margin: 0;
  font-size: 14px;
  color: var(--vp-c-text-2);
  max-width: 720px;
}

.tp-demo-link {
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
  white-space: nowrap;
}

.tp-demo-link:hover {
  text-decoration: underline;
}

.tp-demo-panel :deep(.typephp-snippet-card) {
  margin: 0 !important;
}

.tp-first-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.tp-first-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 100%;
  padding: 24px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  transition: border-color 0.2s ease, transform 0.2s ease;
}

.tp-first-card:hover {
  border-color: rgba(56, 189, 248, 0.4);
  transform: translateY(-2px);
}

.tp-first-index {
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--vp-c-brand-1);
  margin-bottom: 12px;
}

.tp-first-title {
  margin: 0 0 10px;
  font-size: 1.1rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.tp-first-desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.62;
  color: var(--vp-c-text-2);
}

.tp-first-desc code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.88em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-brand-1);
}

/* ==========================================================================
   3.5. End-to-End Type Safety Comparison
   ========================================================================== */

.tp-e2e-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
}

.tp-e2e-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 100%;
  padding: 26px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}

.tp-e2e-card-highlight {
  border-color: rgba(56, 189, 248, 0.35);
  background: var(--vp-c-bg-soft);
}

.tp-e2e-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.tp-e2e-pill {
  font-family: var(--vp-font-family-mono);
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-text-2);
}

.tp-e2e-pill.active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.tp-e2e-tools {
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  color: var(--vp-c-text-3);
}

.tp-e2e-title {
  margin: 0 0 8px;
  font-size: 1.2rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.tp-e2e-desc {
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.tp-e2e-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tp-e2e-list li {
  position: relative;
  padding-left: 20px;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}

.tp-e2e-list li::before {
  content: '✓';
  position: absolute;
  left: 0;
  top: 0;
  font-weight: 700;
  color: var(--vp-c-text-3);
}

.tp-e2e-list.highlight li::before {
  color: var(--vp-c-brand-1);
}

.tp-e2e-list code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.88em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-brand-1);
}

.tp-e2e-plus {
  align-self: center;
  justify-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  font-family: var(--vp-font-family-mono);
  font-size: 18px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
}

/* ==========================================================================
   4. Bento Grid
   ========================================================================== */

.tp-bento {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 18px;
}

.tp-bento-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 100%;
  padding: 26px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  transition: border-color 0.2s ease, transform 0.2s ease;
}

.tp-bento-card:hover {
  border-color: rgba(56, 189, 248, 0.4);
  transform: translateY(-2px);
}

.tp-bento-wide {
  grid-column: span 4;
}

.tp-bento-narrow {
  grid-column: span 2;
}

.tp-bento-tag {
  align-self: flex-start;
  font-family: var(--vp-font-family-mono);
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 3px 8px;
  border-radius: 5px;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  margin-bottom: 14px;
}

.tp-bento-tag.violet {
  color: var(--typephp-violet);
  background: rgba(168, 85, 247, 0.12);
}

.tp-bento-title {
  margin: 0 0 10px;
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}

.tp-bento-desc {
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.tp-bento-desc code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.88em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-brand-1);
}

.tp-mini-diff {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  background: var(--vp-code-block-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  overflow-x: auto;
  margin-bottom: 18px;
}

.tp-mini-diff-row {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
}

.tp-diff-pill {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 4px;
  min-width: 58px;
  text-align: center;
}

.tp-diff-pill.source {
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-text-2);
}

.tp-diff-pill.compiled {
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
}

.tp-diff-comment {
  color: var(--vp-c-text-3);
}

.tp-code-chip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: var(--vp-code-block-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  margin-bottom: 18px;
  overflow-x: auto;
}

.tp-chip-arrow {
  color: var(--vp-c-text-3);
  font-size: 11px;
}

.tp-chip-result {
  color: #10b981;
  font-weight: 600;
}

.tp-eco-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-bottom: 18px;
}

.tp-eco-pills span {
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 6px;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
}

.tp-terminal-preview {
  padding: 14px 16px;
  background: #080c15;
  color: #e2e8f0;
  border: 1px solid #1e293b;
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  line-height: 1.65;
  overflow-x: auto;
  margin-bottom: 18px;
}

.tp-term-line {
  white-space: pre;
}

.tp-term-header {
  color: #38bdf8;
  font-weight: 700;
  margin: 4px 0;
}

.tp-term-file {
  color: #f8fafc;
  font-weight: 600;
}

.tp-term-dim {
  color: #64748b;
}

.tp-term-warn {
  color: #f59e0b;
}

.tp-term-cyan {
  color: #38bdf8;
}

.tp-bento-link {
  margin-top: auto;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.tp-bento-link:hover {
  text-decoration: underline;
}

/* ==========================================================================
   5. Framed Screenshot Showcase
   ========================================================================== */

.tp-trace-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  margin-bottom: 20px;
}

.tp-trace-tab {
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  background: transparent;
  border: none;
  border-radius: 7px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.tp-trace-tab:hover {
  color: var(--vp-c-text-1);
}

.tp-trace-tab.active {
  background: #0284c7;
  color: #ffffff;
}

.tp-window-frame {
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-c-bg-soft);
  box-shadow: 0 18px 45px rgba(0, 0, 0, 0.18);
}

:global(html.dark) .tp-window-frame {
  box-shadow: 0 22px 60px rgba(0, 0, 0, 0.5);
}

.tp-window-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: var(--vp-c-bg-mute);
  border-bottom: 1px solid var(--vp-c-divider);
}

.tp-window-dots {
  display: inline-flex;
  gap: 6px;
}

.tp-window-dots span {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--vp-c-border);
}

.tp-window-title {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  color: var(--vp-c-text-2);
}

.tp-window-body {
  background: var(--vp-c-bg);
}

.tp-trace-img {
  display: block;
  width: 100%;
  height: auto;
}

/* ==========================================================================
   6. CTA & Footer
   ========================================================================== */

.tp-cta-section {
  padding: 72px 0;
  border-bottom: 1px solid var(--vp-c-divider);
}

.tp-cta-box {
  text-align: center;
  padding: 52px 28px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.tp-cta-title {
  margin: 0 0 12px;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.tp-cta-sub {
  margin: 0 auto 28px;
  max-width: 560px;
  font-size: 1rem;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.tp-cta-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.tp-footer {
  padding: 52px 0 32px;
  background: var(--vp-c-bg-alt);
}

.tp-footer-grid {
  display: grid;
  grid-template-columns: 1.5fr repeat(3, minmax(0, 1fr));
  gap: 32px;
  padding-bottom: 36px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.tp-footer-logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
  margin-bottom: 10px;
}

.tp-footer-tagline {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
  max-width: 280px;
}

.tp-footer-col {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.tp-footer-col h4 {
  margin: 0 0 4px;
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--vp-c-text-3);
}

.tp-footer-col a {
  font-size: 13.5px;
  color: var(--vp-c-text-2);
  text-decoration: none;
  transition: color 0.15s ease;
}

.tp-footer-col a:hover {
  color: var(--vp-c-brand-1);
}

.tp-footer-bottom {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 22px;
  font-size: 12.5px;
  color: var(--vp-c-text-3);
}

/* ==========================================================================
   Responsive Breakpoints
   ========================================================================== */

@media (max-width: 1024px) {
  .tp-first-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  .tp-e2e-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .tp-hero-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 32px;
  }

  .tp-hero-copy {
    position: static;
    padding-top: 0;
  }

  .tp-hero-lead {
    max-width: 640px;
  }

  .tp-bento {
    grid-template-columns: minmax(0, 1fr);
  }

  .tp-bento-wide,
  .tp-bento-narrow {
    grid-column: auto;
  }
}

@media (max-width: 768px) {
  .tp-hero {
    padding: 28px 0 40px;
  }

  .tp-section {
    padding: 48px 0;
  }

  .tp-section-head {
    margin-bottom: 24px;
  }

  .tp-metrics-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .tp-metric-cell {
    padding: 18px 14px;
  }

  .tp-metric-cell:nth-child(2n) {
    border-right: none;
  }

  .tp-metric-cell:nth-child(1),
  .tp-metric-cell:nth-child(2) {
    border-bottom: 1px solid var(--vp-c-divider);
  }

  .tp-bento-card {
    padding: 20px 16px;
  }

  .tp-e2e-card {
    padding: 20px 16px;
  }

  .tp-first-card {
    padding: 20px 16px;
  }

  .tp-footer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .tp-container {
    padding: 0 16px;
  }

  .tp-tabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 6px;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: thin;
  }

  .tp-tab-btn {
    flex-shrink: 0;
    padding: 7px 11px;
    font-size: 12.5px;
  }

  .tp-trace-tabs {
    display: flex;
    width: 100%;
  }

  .tp-trace-tab {
    flex: 1 1 auto;
    text-align: center;
    padding: 7px 8px;
    font-size: 12px;
  }

  .tp-cta-box {
    padding: 36px 18px;
  }
}

@media (max-width: 480px) {
  .tp-eyebrow {
    flex-wrap: nowrap;
    white-space: nowrap;
    font-size: 10.5px;
    gap: 5px;
    padding: 4px 10px;
  }

  .tp-hero-actions {
    width: 100%;
  }

  .tp-hero-actions .tp-btn {
    flex: 1 1 140px;
    justify-content: center;
    padding: 10px 12px;
    font-size: 13px;
    gap: 6px;
  }

  .tp-install-bar {
    display: flex;
    width: 100%;
    font-size: 11.5px;
    padding: 7px 8px 7px 11px;
  }

  .tp-metric-value {
    font-size: 1.45rem;
  }

  .tp-metric-label {
    font-size: 12px;
  }

  .tp-footer-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
}
</style>
