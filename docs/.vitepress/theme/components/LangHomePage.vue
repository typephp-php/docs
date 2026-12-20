<template>
  <div class="tp-home">
    <!-- Hero -->
    <section class="tp-hero">
      <div class="tp-hero-bg" aria-hidden="true"></div>
      <div class="tp-container tp-hero-grid">
        <div class="tp-hero-copy">
          <div class="tp-eyebrow">
            <span class="tp-eyebrow-dot violet"></span>
            <span>PHP 8.2+</span>
            <span class="tp-eyebrow-sep">·</span>
            <span>.tphp → PHP</span>
            <span class="tp-eyebrow-sep">·</span>
            <span>1:1 Line Numbers</span>
          </div>
          <h1 class="tp-hero-title">
            <span class="tp-hero-brand">TypePHP Lang</span>
            Typed Syntax for PHP.<br />
            <span class="tp-gradient-text">Compiled to Strict Runtime Safety.</span>
          </h1>
          <p class="tp-hero-lead">
            Write concise generics, upper bounds, shapes, arrow callables, scoped type aliases,
            typestates, and <code>out</code> parameters in <code>.tphp</code> files.
            <code>typephp/lang</code> transpiles them to standard PHP 8.2+ with exact 1-to-1 line
            numbers—powered by <code>typephp/typephp</code> at runtime and a built-in LSP proxy
            in your editor.
          </p>
          <div class="tp-hero-actions">
            <a href="#quick-start" class="tp-btn tp-btn-primary">
              <span>Get Started</span>
              <span aria-hidden="true">→</span>
            </a>
            <a href="#syntax" class="tp-btn tp-btn-secondary">
              <span>Explore Syntax</span>
            </a>
            <a href="/" class="tp-btn tp-btn-ghost">
              <span>TypePHP Core</span>
            </a>
          </div>
          <div class="tp-install-bar" role="region" aria-label="Install command">
            <span class="tp-install-prompt">$</span>
            <code class="tp-install-cmd">{{ installCmd }}</code>
            <button
              type="button"
              class="tp-install-copy"
              :title="copiedInstall ? 'Copied!' : 'Copy install command'"
              @click="copyText(installCmd, 'install')"
            >
              <svg v-if="!copiedInstall" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#10b981" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Hero .tphp -> PHP Preview Card -->
        <div class="tp-hero-sandbox">
          <div class="tl-code-card">
            <div class="tl-code-header">
              <div class="tl-code-title-cluster">
                <svg class="tl-file-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span class="tl-code-title">
                  {{ heroView === 'compiled' ? 'Collection.php' : 'Collection.tphp' }}
                </span>
                <span class="tl-drift-pill">
                  {{ heroLineCount }} lines · 1:1
                </span>
              </div>
              <div class="tl-code-actions">
                <div class="tl-view-toggle" role="tablist" aria-label="Hero code view">
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="heroView === 'source'"
                    :class="['tl-toggle-btn', { active: heroView === 'source' }]"
                    @click="heroView = 'source'"
                  >
                    .tphp
                  </button>
                  <button
                    type="button"
                    role="tab"
                    :aria-selected="heroView === 'compiled'"
                    :class="['tl-toggle-btn', { active: heroView === 'compiled' }]"
                    @click="heroView = 'compiled'"
                  >
                    Compiled PHP
                  </button>
                </div>
                <button
                  type="button"
                  class="tl-copy-btn"
                  :title="copiedHero ? 'Copied!' : 'Copy code'"
                  @click="copyText(heroActiveCode, 'hero')"
                >
                  <svg v-if="!copiedHero" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#10b981" stroke-width="2.5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div class="tl-code-body">
              <div class="tl-line-numbers" aria-hidden="true">
                <span v-for="n in heroLineCount" :key="n">{{ n }}</span>
              </div>
              <pre class="tl-pre"><code v-html="heroHighlighted"></code></pre>
            </div>
          </div>
          <div class="tp-sandbox-caption">
            <span class="tp-live-dot violet"></span>
            <span>
              Toggle <strong>.tphp</strong> vs <strong>Compiled PHP</strong> · Zero formatting drift on untouched PHP &amp; exact <code>TypeError::getLine()</code>
            </span>
          </div>
        </div>
      </div>
    </section>

    <!-- Metrics -->
    <section class="tp-metrics">
      <div class="tp-container">
        <div class="tp-metrics-grid">
          <div class="tp-metric-cell">
            <span class="tp-metric-value">1:1</span>
            <span class="tp-metric-label">exact line numbers in JIT &amp; AOT output</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">PHP 8.2+</span>
            <span class="tp-metric-label">DNF lowering, 8.4 hooks &amp; 8.5 pipe interop</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">0</span>
            <span class="tp-metric-label">regexes in HierarchyScanner &amp; LSP proxy</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">Built-in</span>
            <span class="tp-metric-label">PSR-12 formatter &amp; phpantom_lsp proxy</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Pillars -->
    <section class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Why .tphp</span>
          <h2 class="tp-section-title">
            Ergonomic syntax without giving up pure PHP or runtime truth.
          </h2>
          <p class="tp-section-sub">
            <code>typephp/lang</code> runs as a two-phase pipeline: structural byte-offset
            transpilation first, followed by <code>typephp/typephp</code> runtime enforcement.
            Disable runtime checking in production and valid native PHP 8.2+ types still run.
          </p>
        </div>
        <div class="tp-first-grid">
          <article class="tp-first-card">
            <span class="tp-first-index">01 · Byte-Offset Transpiler</span>
            <h3 class="tp-first-title">Built Directly on \PhpToken</h3>
            <p class="tp-first-desc">
              Patches only <code>.tphp</code> syntax using non-overlapping byte offsets via
              <code>PatchSet</code>, injects <code>declare(strict_types=1);</code>, splits
              <code>&gt;&gt;</code> virtually for nested generics, and leaves untouched PHP
              byte-for-byte intact.
            </p>
          </article>
          <article class="tp-first-card">
            <span class="tp-first-index">02 · Runtime-First Semantics</span>
            <h3 class="tp-first-title">No Erased-Type Lies</h3>
            <p class="tp-first-desc">
              Every generic, shape, arrow callable, alias, <code>out</code> param, and
              <code>mutates</code> clause compiles into lowered PHP 8.2+ hints plus PHPDoc tags
              that <code>typephp/typephp</code> enforces live via <code>\WeakMap</code> reification.
            </p>
          </article>
          <article class="tp-first-card">
            <span class="tp-first-index">03 · Complete Toolchain</span>
            <h3 class="tp-first-title">Autoload, Build, Format &amp; LSP</h3>
            <p class="tp-first-desc">
              Integrates with Composer PSR-4, classmap, and <code>files</code> (including parallel
              Pest/ParaTest discovery), ships AOT <code>tphp build</code> with hooks,
              <code>tphp fmt</code>, and zero-config <code>tphp lsp</code>.
            </p>
          </article>
        </div>
      </div>
    </section>

    <!-- Interactive Syntax Showcase -->
    <section id="syntax" class="tp-section tp-section-alt">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Language Showcase</span>
          <h2 class="tp-section-title">Compare .tphp side by side with emitted PHP.</h2>
          <p class="tp-section-sub">
            Switch tabs below and inspect how each construct lowers to pure PHP 8.2+ while
            preserving every single line number.
          </p>
        </div>

        <div class="tp-tabs" role="tablist" aria-label="Language syntax examples">
          <button
            v-for="example in examples"
            :key="example.id"
            type="button"
            role="tab"
            :aria-selected="activeExampleId === example.id"
            :class="['tp-tab-btn', { active: activeExampleId === example.id }]"
            @click="activeExampleId = example.id"
          >
            <span class="tp-tab-badge">{{ example.badge }}</span>
            <span>{{ example.label }}</span>
          </button>
        </div>

        <div class="tp-demo-meta">
          <p class="tp-demo-desc">{{ activeExample.description }}</p>
          <a :href="activeExample.docLink" class="tp-demo-link">
            Runtime behavior docs →
          </a>
        </div>

        <div class="tl-compare-grid">
          <div class="tl-code-card">
            <div class="tl-code-header">
              <div class="tl-code-title-cluster">
                <span class="tl-pane-pill source">.tphp</span>
                <span class="tl-code-title">{{ activeExample.filename }}.tphp</span>
              </div>
              <button
                type="button"
                class="tl-copy-btn"
                :title="copiedSource ? 'Copied!' : 'Copy .tphp source'"
                @click="copyText(activeExample.source, 'source')"
              >
                <svg v-if="!copiedSource" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#10b981" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </button>
            </div>
            <div class="tl-code-body">
              <div class="tl-line-numbers" aria-hidden="true">
                <span v-for="n in activeSourceLineCount" :key="n">{{ n }}</span>
              </div>
              <pre class="tl-pre"><code v-html="activeSourceHtml"></code></pre>
            </div>
          </div>

          <div class="tl-code-card">
            <div class="tl-code-header">
              <div class="tl-code-title-cluster">
                <span class="tl-pane-pill compiled">PHP 8.2+</span>
                <span class="tl-code-title">{{ activeExample.filename }}.php</span>
              </div>
              <button
                type="button"
                class="tl-copy-btn"
                :title="copiedCompiled ? 'Copied!' : 'Copy compiled PHP'"
                @click="copyText(activeExample.compiled, 'compiled')"
              >
                <svg v-if="!copiedCompiled" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#10b981" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </button>
            </div>
            <div class="tl-code-body">
              <div class="tl-line-numbers" aria-hidden="true">
                <span v-for="n in activeCompiledLineCount" :key="n">{{ n }}</span>
              </div>
              <pre class="tl-pre"><code v-html="activeCompiledHtml"></code></pre>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Architecture Bento -->
    <section id="architecture" class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Architecture</span>
          <h2 class="tp-section-title">Designed to fit seamlessly into real PHP projects.</h2>
          <p class="tp-section-sub">
            Zero lock-in: mix <code>.php</code> and <code>.tphp</code> freely in the same
            Composer package, compile ahead of time for deployment, or run straight via JIT.
          </p>
        </div>

        <div class="tp-bento">
          <article class="tp-bento-card tp-bento-wide">
            <div class="tp-bento-tag violet">Transpiler</div>
            <h3 class="tp-bento-title">Structural-Only Rules &amp; Variance Safety</h3>
            <p class="tp-bento-desc">
              <code>HierarchySymbolScanner</code> resolves multi-level parent, interface, and
              trait signatures without regexes—erasing contravariant parameters and invariant
              properties to <code>mixed</code> (or stripping native hints on untyped overrides).
              <code>NativeTypeLowerer</code> emits valid PHP 8.2 DNF unions and flags unknown
              hyphenated typos like <code>class-strin</code> with Levenshtein suggestions.
            </p>
            <div class="tp-mini-diff">
              <div class="tp-mini-diff-row">
                <span class="tp-diff-pill source">.tphp</span>
                <code>public function map&lt;R&gt;((T) =&gt; R|null $fn): list&lt;R|null&gt;</code>
              </div>
              <div class="tp-mini-diff-row">
                <span class="tp-diff-pill compiled">PHP</span>
                <code>/** @template R @param \Closure(T): (R|null) $fn @return list&lt;R|null&gt; */ public function map(\Closure $fn): array</code>
              </div>
            </div>
            <a href="/docs/advanced/how-it-works" class="tp-bento-link">
              How Phase 2 runtime weaving works →
            </a>
          </article>

          <article class="tp-bento-card tp-bento-narrow">
            <div class="tp-bento-tag">Interop</div>
            <h3 class="tp-bento-title">Composer &amp; Parallel Tests</h3>
            <p class="tp-bento-desc">
              Supports PSR-4, classmap, and <code>autoload.files</code> with automatic
              side-by-side <code>.php</code> shadowing. Three-mode bootstrap
              (<code>full</code> / <code>preprocessor</code> / <code>skip</code>) keeps
              <code>pest --parallel</code> and <code>paratest</code> discovery clean.
            </p>
            <div class="tp-eco-pills">
              <span>PSR-4</span>
              <span>Classmap</span>
              <span>Pest</span>
              <span>ParaTest</span>
              <span>PHPUnit</span>
              <span>OPcache</span>
            </div>
            <a href="/docs/testing/pest-and-phpunit" class="tp-bento-link">
              Testing integration guide →
            </a>
          </article>

          <article class="tp-bento-card tp-bento-narrow">
            <div class="tp-bento-tag">AOT Builds</div>
            <h3 class="tp-bento-title">Build Hooks &amp; Extensions</h3>
            <p class="tp-bento-desc">
              Compile incrementally to side-by-side <code>.php</code> or isolated
              <code>out_dir</code> (e.g. <code>dist</code>). Registered
              <code>ExtensionInterface</code> packages can whitelist <code>lang.paths</code>
              safely without touching your exclusions or hooks.
            </p>
            <div class="tp-code-chip">
              <code>'out_dir' =&gt; 'dist'</code>
              <span class="tp-chip-arrow">↳</span>
              <code class="tp-chip-result">AfterBuildHook::afterBuild($files, 'dist')</code>
            </div>
            <a href="/docs/advanced/extensions" class="tp-bento-link">
              Building TypePHP extensions →
            </a>
          </article>

          <article class="tp-bento-card tp-bento-wide">
            <div class="tp-bento-tag">CLI &amp; Tooling</div>
            <h3 class="tp-bento-title">One Unified <code>tphp</code> CLI for Everything</h3>
            <p class="tp-bento-desc">
              Run scripts via JIT, format with a linear-time regex-free PSR-12 formatter,
              AOT-build artifacts, launch the stdio LSP server, and proxy TypePHP’s
              <code>cache:*</code> and <code>report:*</code> commands from one binary.
            </p>
            <div class="tp-terminal-preview" aria-label="tphp CLI preview">
              <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp fmt --check src/</div>
              <div class="tp-term-line">  <span class="tp-term-ok">✓</span> All 18 file(s) already formatted.</div>
              <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp build --out=dist</div>
              <div class="tp-term-line">  <span class="tp-term-ok">✓ Build complete</span> <span class="tp-term-dim">•</span> Scanned: 18 <span class="tp-term-dim">•</span> Compiled: 18 <span class="tp-term-dim">•</span> Skipped: 0</div>
              <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp report</div>
              <div class="tp-term-line tp-term-header">  TYPEPHP Violation Audit Report <span class="tp-term-dim">(0 violations)</span></div>
            </div>
            <a href="/docs/getting-started/cli-commands" class="tp-bento-link">
              TypePHP runtime CLI commands →
            </a>
          </article>
        </div>
      </div>
    </section>

    <!-- Quick Start & Config -->
    <section id="quick-start" class="tp-section tp-section-alt">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Quick Start</span>
          <h2 class="tp-section-title">Unified config inside your existing <code>typephp.php</code>.</h2>
          <p class="tp-section-sub">
            No separate config file to juggle. Build settings live under the <code>'lang'</code>
            key in <code>typephp.php</code> and never invalidate TypePHP’s JIT transform cache.
          </p>
        </div>

        <div class="tl-quickstart-grid">
          <div class="tl-code-card">
            <div class="tl-code-header">
              <div class="tl-code-title-cluster">
                <span class="tl-pane-pill compiled">typephp.php</span>
                <span class="tl-code-title">Generated by tphp config:init</span>
              </div>
              <button
                type="button"
                class="tl-copy-btn"
                :title="copiedConfig ? 'Copied!' : 'Copy config snippet'"
                @click="copyText(configSnippet, 'config')"
              >
                <svg v-if="!copiedConfig" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#10b981" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </button>
            </div>
            <div class="tl-code-body">
              <div class="tl-line-numbers" aria-hidden="true">
                <span v-for="n in configLineCount" :key="n">{{ n }}</span>
              </div>
              <pre class="tl-pre"><code v-html="configHtml"></code></pre>
            </div>
          </div>

          <div class="tl-cmd-panel">
            <div class="tl-cmd-row" v-for="cmd in cliCommands" :key="cmd.usage">
              <code class="tl-cmd-usage">{{ cmd.usage }}</code>
              <span class="tl-cmd-desc">{{ cmd.desc }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- IDE & LSP -->
    <section id="lsp" class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">IDE &amp; LSP</span>
          <h2 class="tp-section-title">Zero-config Language Server for .tphp files.</h2>
          <p class="tp-section-sub">
            <code>tphp lsp</code> runs a regex-free stdio proxy over <code>phpantom_lsp</code>
            with an isolated shadow workspace, multi-line <code>lspMode</code> docblocks, and
            bidirectional UTF-16 <code>SourceMap</code> relocations—auto-downloading the backend
            once per machine (opt out with <code>TPHP_NO_AUTO_DOWNLOAD=1</code>).
          </p>
        </div>

        <div class="tp-first-grid">
          <article class="tp-first-card">
            <span class="tp-first-index">VS Code Extension</span>
            <h3 class="tp-first-title">typephp-vscode</h3>
            <p class="tp-first-desc">
              Published on the Marketplace as <code>ReymartCalicdan.typephp-lang</code>. Adds
              <code>.tphp</code> TextMate highlighting, <code>editor.action.showReferences</code>
              CodeLens hydration, snippet sanitization, and WSL workspace support.
            </p>
            <a
              href="https://github.com/typephp-php/typephp-vscode"
              target="_blank"
              rel="noopener noreferrer"
              class="tp-bento-link tl-card-link"
            >
              View repository ↗
            </a>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">JetBrains Plugin</span>
            <h3 class="tp-first-title">typephp-phpstorm</h3>
            <p class="tp-first-desc">
              Built on PhpStorm’s native IntelliJ Platform LSP API (zero LSP4IJ dependency),
              with synced TextMate grammar, custom <code>.tphp</code> icon,
              <code>TypePhpDocblockEnterHandler</code>, and automatic WSL command patching.
            </p>
            <a
              href="https://github.com/typephp-php/typephp-phpstorm"
              target="_blank"
              rel="noopener noreferrer"
              class="tp-bento-link tl-card-link"
            >
              View repository ↗
            </a>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">Built-in Linters</span>
            <h3 class="tp-first-title">High-Signal Diagnostics Only</h3>
            <p class="tp-first-desc">
              Red errors for <code>.tphp</code> / PHP syntax and structural call issues
              (missing/unknown named args). Yellow warnings for
              <code>GenericArityChecker</code>, <code>UnusedTemplateChecker</code>, and
              undefined symbols—suppressing in-scope alias false positives.
            </p>
            <span class="tl-lint-pills">
              <code>non_generic_type_arguments</code>
              <code>unused_template_parameter</code>
            </span>
          </article>
        </div>
      </div>
    </section>

    <!-- CTA -->
    <section class="tp-cta-section">
      <div class="tp-container">
        <div class="tp-cta-box">
          <h2 class="tp-cta-title">Write less DocBlock boilerplate. Keep runtime safety.</h2>
          <p class="tp-cta-sub">
            Start with one <code>.tphp</code> file inside any existing PHP 8.2+ project alongside
            your current <code>.php</code> code, Composer autoloader, and Pest or PHPUnit suite.
          </p>
          <div class="tp-cta-actions">
            <a href="#syntax" class="tp-btn tp-btn-primary">
              Browse Syntax Examples
            </a>
            <a href="/docs/getting-started/installation" class="tp-btn tp-btn-secondary">
              TypePHP Core Docs →
            </a>
            <a href="/playground" class="tp-btn tp-btn-secondary">
              Open PHP 8.5 Playground
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- Footer -->
    <footer class="tp-footer">
      <div class="tp-container tp-footer-grid">
        <div class="tp-footer-brand">
          <div class="tp-footer-logo">
            <img src="/favicon.svg" alt="TypePHP" width="24" height="24" />
            <span>TypePHP Lang</span>
          </div>
          <p class="tp-footer-tagline">
            Structural <code>.tphp</code> → PHP 8.2+ transpiler, formatter, and LSP proxy built
            on <code>typephp/typephp</code>.
          </p>
        </div>
        <div class="tp-footer-col">
          <h4>This Page</h4>
          <a href="#syntax">Syntax Showcase</a>
          <a href="#architecture">Pipeline &amp; Architecture</a>
          <a href="#quick-start">Config &amp; CLI</a>
          <a href="#lsp">IDE &amp; LSP Proxy</a>
        </div>
        <div class="tp-footer-col">
          <h4>TypePHP Core</h4>
          <a href="/docs/getting-started/installation">Installation</a>
          <a href="/docs/generics/class-generics-and-upper-bounds">Runtime Generics</a>
          <a href="/docs/generics/mutable-generics-and-typestates">Typestates (@self-out)</a>
          <a href="/playground">WASM Playground</a>
        </div>
        <div class="tp-footer-col">
          <h4>Ecosystem</h4>
          <a href="https://github.com/typephp-php/typephp" target="_blank" rel="noopener noreferrer">typephp/typephp</a>
          <a href="https://github.com/typephp-php/typephp-vscode" target="_blank" rel="noopener noreferrer">typephp-vscode</a>
          <a href="https://github.com/typephp-php/typephp-phpstorm" target="_blank" rel="noopener noreferrer">typephp-phpstorm</a>
          <a href="https://github.com/sponsors/rcalicdan" target="_blank" rel="noopener noreferrer">Sponsor</a>
        </div>
      </div>
      <div class="tp-container tp-footer-bottom">
        <span>Released under the MIT License.</span>
        <span>Built for modern PHP 8.2+ &amp; typephp/typephp.</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { highlightPhp } from '../utils/docblock-highlighter';
import { highlightTphp } from '../utils/tphp-highlighter';

const installCmd = 'composer require --dev typephp/lang';

const copiedInstall = ref(false);
const copiedHero = ref(false);
const copiedSource = ref(false);
const copiedCompiled = ref(false);
const copiedConfig = ref(false);

function copyText(text: string, target: 'install' | 'hero' | 'source' | 'compiled' | 'config') {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return;
  navigator.clipboard.writeText(text).then(() => {
    const flag =
      target === 'install'
        ? copiedInstall
        : target === 'hero'
          ? copiedHero
          : target === 'source'
            ? copiedSource
            : target === 'compiled'
              ? copiedCompiled
              : copiedConfig;
    flag.value = true;
    setTimeout(() => {
      flag.value = false;
    }, 2000);
  });
}

const heroSource = `<?php

use TypePHP\\TypePHP;

class User {}
class Product {}

class Collection<T>
{
    public list<T> $items = [];

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}

Collection<User> $users = new Collection();
$users->add(new User());
echo "✓ Type: " . TypePHP::getGenericType($users) . "\\n";
$users->add(new Product()); // Throws TypeError on line 21!`;

const heroCompiled = `<?php declare(strict_types=1);

use TypePHP\\TypePHP;

class User {}
class Product {}

/** @template T */ class Collection
{
    /** @var list<T> */ public array $items = [];

    /** @param T $item */ public function add(mixed $item): void
    {
        $this->items[] = $item;
    }
}

/** @var Collection<User> $users */ $users = new Collection();
$users->add(new User());
echo "✓ Type: " . TypePHP::getGenericType($users) . "\\n";
$users->add(new Product()); // Throws TypeError on line 21!`;

const heroView = ref<'source' | 'compiled'>('source');
const heroActiveCode = computed(() => (heroView.value === 'source' ? heroSource : heroCompiled));
const heroLineCount = computed(() => heroActiveCode.value.split('\n').length);
const heroHighlighted = computed(() =>
  heroView.value === 'source' ? highlightTphp(heroActiveCode.value) : highlightPhp(heroActiveCode.value)
);

interface SyntaxExample {
  id: string;
  badge: string;
  label: string;
  filename: string;
  description: string;
  docLink: string;
  source: string;
  compiled: string;
}

const examples: SyntaxExample[] = [
  {
    id: 'generics',
    badge: 'Generics',
    label: 'Bounds & Contravariance',
    filename: 'Comparable',
    description:
      'Use `of` for upper bounds, `covariant`/`contravariant` on classlikes, and let HierarchySymbolScanner erase overridden mixed/untyped parameters automatically.',
    docLink: '/docs/generics/class-generics-and-upper-bounds',
    source: `<?php

interface Comparable<T>
{
    public function compareTo(T $other): int;
}

class User implements Comparable<User>
{
    public function compareTo(User $other): int
    {
        return 0;
    }
}

class Shelter<covariant T of User = User>
{
    public function get(): ?T { return null; }
}`,
    compiled: `<?php declare(strict_types=1);

/** @template T */ interface Comparable
{
    /** @param T $other */ public function compareTo(mixed $other): int;
}

/** @implements Comparable<User> */ class User implements Comparable
{
    /** @param User $other */ public function compareTo(mixed $other): int
    {
        return 0;
    }
}

/** @template-covariant T of User = User */ class Shelter
{
    /** @return ?T */ public function get(): mixed { return null; }
}`,
  },
  {
    id: 'callables',
    badge: 'Callables',
    label: 'Arrows, Generic FCC & Pipes',
    filename: 'Pipelines',
    description:
      'Arrow callables use TypeScript precedence and emit fully qualified \\Closure. Generic first-class callables work on PHP 8.2–8.4 and PHP 8.5 |> pipelines.',
    docLink: '/docs/supported-types/callables-and-closures',
    source: `<?php

function map<T, R>(list<T> $xs, (T) => R|null $fn): list<R|null>
{
    $out = [];
    foreach ($xs as $x) {
        $out[] = $fn($x);
    }
    return $out;
}

$id = static<T>(T $x): T => $x;

$result = 42
    |> $id<positive-int>(...);`,
    compiled: `<?php declare(strict_types=1);

/** @template T @template R @param list<T> $xs @param \\Closure(T): (R|null) $fn @return list<R|null> */ function map(array $xs, \\Closure $fn): array
{
    $out = [];
    foreach ($xs as $x) {
        $out[] = $fn($x);
    }
    return $out;
}

$id = /** @template T @param T $x @return T */ static fn (mixed $x): mixed => $x;

$result = 42
    |> (static fn (mixed ...$__tphpArgs): mixed => /** @template-bind <positive-int> */ $id(...$__tphpArgs));`,
  },
  {
    id: 'typestates',
    badge: 'Typestates',
    label: 'mutates & out Params',
    filename: 'Session',
    description:
      '`mutates` compiles to `@self-out` on non-static instance methods, while `out Type &$var` lowers to `mixed &$var` with `@param-out`.',
    docLink: '/docs/generics/mutable-generics-and-typestates',
    source: `<?php

class Session<TState of 'guest'|'auth' = 'guest'>
{
    public function login(): $this mutates <'auth'>
    {
        return $this;
    }

    public function logout(): void mutates <'guest'> {}
}

function parseId(string $raw, out positive-int &$id): bool
{
    $id = (int) $raw;
    return $id > 0;
}`,
    compiled: `<?php declare(strict_types=1);

/** @template TState of 'guest'|'auth' = 'guest' */ class Session
{
    /** @return $this @self-out self<'auth'> */ public function login(): static
    {
        return $this;
    }

    /** @self-out self<'guest'> */ public function logout(): void {}
}

/** @param-out positive-int $id */ function parseId(string $raw, mixed &$id): bool
{
    $id = (int) $raw;
    return $id > 0;
}`,
  },
  {
    id: 'aliases',
    badge: 'Aliases',
    label: 'Scoped & File-Level Aliases',
    filename: 'Aliases',
    description:
      'Declaration aliases hoist to their enclosing header; file-level aliases hoist on demand (unreferenced aliases add zero bloat) and expand inline on bare top-level statements.',
    docLink: '/docs/supported-types/type-aliases',
    source: `<?php

type UserId = positive-int;
type Unused = string;

class UserService
{
    type Pair<T, U = T> = array{0: T, 1: U};
    import type { Meta, Role as UserRole } from SharedTypes;

    public function create(UserId $id, Pair<string> $names, UserRole $role): Meta
    {
        return ['ok' => true];
    }
}

UserId $id = 42;`,
    compiled: `<?php declare(strict_types=1);



/** @phpstan-type Pair<T, U = T> array{0: T, 1: U} @phpstan-import-type Meta from SharedTypes @phpstan-import-type Role from SharedTypes as UserRole @phpstan-type UserId positive-int */ class UserService
{



    /** @param UserId $id @param Pair<string> $names @param UserRole $role @return Meta */ public function create(int $id, mixed $names, mixed $role): mixed
    {
        return ['ok' => true];
    }
}

/** @var positive-int $id */ $id = 42;`,
  },
  {
    id: 'hooks',
    badge: 'PHP 8.4',
    label: 'Shapes & Property Hooks',
    filename: 'Profile',
    description:
      'Enforces asymmetric visibility, widened `set` hook `@param` propagation, `callable` property lowering to `mixed`, and negative/unsealed shape keys.',
    docLink: '/docs/core-concepts/property-validation',
    source: `<?php

class Profile
{
    public private(set) positive-int $id = 1;

    public non-empty-string $tag = 'default' {
        set(string $v) { $this->tag = trim($v); }
    }

    public callable(int): void $onChange;

    public array{id: positive-int, -1: string, ...<string, string>} $meta = [
        'id' => 1,
        -1 => 'legacy',
    ];
}`,
    compiled: `<?php declare(strict_types=1);

class Profile
{
    /** @var positive-int */ public private(set) int $id = 1;

    /** @var non-empty-string */ public string $tag = 'default' {
        /** @param string $v */ set(string $v) { $this->tag = trim($v); }
    }

    /** @var callable(int): void */ public mixed $onChange;

    /** @var array{id: positive-int, -1: string, ...<string, string>} */ public array $meta = [
        'id' => 1,
        -1 => 'legacy',
    ];
}`,
  },
];

const activeExampleId = ref<string>(examples[0].id);
const activeExample = computed(() => examples.find((e) => e.id === activeExampleId.value) ?? examples[0]);
const activeSourceLineCount = computed(() => activeExample.value.source.split('\n').length);
const activeCompiledLineCount = computed(() => activeExample.value.compiled.split('\n').length);
const activeSourceHtml = computed(() => highlightTphp(activeExample.value.source));
const activeCompiledHtml = computed(() => highlightPhp(activeExample.value.compiled));

const configSnippet = `<?php

declare(strict_types=1);

return [
    // ... existing TypePHP runtime options ...
    'exclude' => ['vendor/**'],

    'lang' => [
        'paths' => ['src/**'],
        // null = side-by-side .php (auto-shadowed)
        // 'dist' = isolated AOT build output
        'out_dir' => null,
        'hooks' => [
            'after_build' => [
                // AfterBuildHook class-string, instance, or callable
            ],
        ],
    ],
];`;

const configLineCount = computed(() => configSnippet.split('\n').length);
const configHtml = computed(() => highlightPhp(configSnippet));

const cliCommands = [
  { usage: 'tphp config:init', desc: "Create typephp.php or append the 'lang' section (alias: init)" },
  { usage: 'tphp run <script.tphp>', desc: 'Execute .tphp/.php via JIT with filtered source traces' },
  { usage: 'tphp fmt [--check] [--tabs]', desc: 'Regex-free PSR-12 + .tphp formatter (CI check supported)' },
  { usage: 'tphp build [--out=dir] [--force]', desc: 'AOT-compile .tphp → .php and run after_build hooks' },
  { usage: 'tphp clean [--out=dir]', desc: 'Remove generated .php artifacts safely (keeps handwritten .php)' },
  { usage: 'tphp lsp [--install-backend]', desc: 'Start the stdio phpantom_lsp proxy server' },
  { usage: 'tphp cache:warm | clear | rebuild', desc: 'Proxied TypePHP JIT transform cache commands' },
  { usage: 'tphp report | merge | clear', desc: 'Proxied TypePHP violation audit report commands' },
];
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
  margin-bottom: 22px;
}
.tp-eyebrow-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--vp-c-brand-1);
  box-shadow: 0 0 8px var(--vp-c-brand-1);
}
.tp-eyebrow-dot.violet,
.tp-live-dot.violet {
  background: var(--typephp-violet);
  box-shadow: 0 0 8px var(--typephp-violet);
}
.tp-eyebrow-sep {
  opacity: 0.45;
}
.tp-hero-title {
  margin: 0 0 18px;
  font-size: clamp(1.85rem, 3.9vw, 3.1rem);
  font-weight: 800;
  line-height: 1.08;
  letter-spacing: -0.04em;
  color: var(--vp-c-text-1);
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
  font-size: 1.03rem;
  line-height: 1.65;
  color: var(--vp-c-text-2);
  max-width: 510px;
}
.tp-hero-lead code,
.tp-section-sub code,
.tp-first-desc code,
.tp-bento-desc code,
.tp-sandbox-caption code,
.tp-footer-tagline code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.88em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-brand-1);
}
.tp-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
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
.tp-btn-ghost {
  background: transparent;
  color: var(--vp-c-text-2);
  border: 1px solid transparent;
  padding: 0 12px;
}
.tp-btn-ghost:hover {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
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
  color: var(--typephp-violet);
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
  flex-shrink: 0;
}

/* Code Cards (mirrors TypePHPSnippet chrome) */
.tl-code-card {
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-code-block-bg, var(--vp-c-bg-soft));
  overflow: hidden;
  min-width: 0;
}
:global(html.dark) .tl-code-card {
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
}
.tl-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 38px;
  padding: 6px 12px;
  background: var(--vp-c-bg-mute);
  border-bottom: 1px solid var(--vp-c-divider);
}
.tl-code-title-cluster {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.tl-file-icon {
  color: var(--typephp-violet);
  flex-shrink: 0;
}
.tl-code-title {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tl-drift-pill,
.tl-pane-pill {
  font-family: var(--vp-font-family-mono);
  font-size: 9.5px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
  flex-shrink: 0;
}
.tl-drift-pill {
  color: #10b981;
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.28);
}
.tl-pane-pill.source {
  color: var(--typephp-violet);
  background: rgba(168, 85, 247, 0.14);
}
.tl-pane-pill.compiled {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
.tl-code-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.tl-view-toggle {
  display: inline-flex;
  border: 1px solid var(--vp-c-divider);
  border-radius: 5px;
  overflow: hidden;
  background: var(--vp-c-bg);
}
.tl-toggle-btn {
  padding: 2px 8px;
  font-size: 10.5px;
  font-weight: 600;
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
}
.tl-toggle-btn.active {
  background: #0284c7;
  color: #ffffff;
}
.tl-copy-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 4px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s ease;
}
.tl-copy-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.tl-code-body {
  position: relative;
  display: flex;
  overflow-x: auto;
}
.tl-line-numbers {
  flex: 0 0 34px;
  padding: 16px 0;
  text-align: center;
  font-family: var(--vp-font-family-mono);
  font-size: 12.2px;
  line-height: 1.62;
  color: var(--vp-code-line-number-color, var(--vp-c-text-3));
  border-right: 1px solid var(--vp-c-divider);
  background: var(--vp-code-block-bg, var(--vp-c-bg-soft));
  user-select: none;
}
.tl-line-numbers span {
  display: block;
}
.tl-pre {
  margin: 0;
  padding: 16px 18px;
  font-family: var(--vp-font-family-mono);
  font-size: 12.2px;
  line-height: 1.62;
  background: transparent;
  color: #1d2023;
  flex: 1 1 auto;
  min-width: 0;
  overflow-x: auto;
  font-variant-ligatures: none;
}
:global(html.dark) .tl-pre {
  color: #cbd3dd;
}
.tl-pre code {
  display: block;
  width: fit-content;
  min-width: 100%;
}

/* Metrics */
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

/* Sections */
.tp-section {
  padding: 76px 0;
  border-bottom: 1px solid var(--vp-c-divider);
}
.tp-section-alt {
  background: var(--vp-c-bg-alt);
}
.tp-section-head {
  max-width: 680px;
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

/* 3-col cards */
.tp-first-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
.tp-first-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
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
  margin: 0 0 16px;
  font-size: 14px;
  line-height: 1.62;
  color: var(--vp-c-text-2);
}
.tl-card-link {
  margin-top: auto;
}
.tl-lint-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: auto;
}
.tl-lint-pills code {
  font-family: var(--vp-font-family-mono);
  font-size: 10.5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(245, 158, 11, 0.12);
  color: #d97706;
}
:global(html.dark) .tl-lint-pills code {
  color: #fbbf24;
}

/* Tabs & Compare Grid */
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
  margin-bottom: 14px;
}
.tp-demo-desc {
  margin: 0;
  font-size: 14px;
  color: var(--vp-c-text-2);
  max-width: 740px;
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
.tl-compare-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

/* Bento */
.tp-bento {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 18px;
}
.tp-bento-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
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
.tp-mini-diff {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  background: var(--vp-code-block-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 11.8px;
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
  min-width: 54px;
  text-align: center;
}
.tp-diff-pill.source {
  background: rgba(168, 85, 247, 0.14);
  color: var(--typephp-violet);
}
.tp-diff-pill.compiled {
  background: rgba(16, 185, 129, 0.16);
  color: #10b981;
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
.tp-code-chip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: var(--vp-code-block-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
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
  margin-top: 2px;
}
.tp-term-ok {
  color: #10b981;
  font-weight: 600;
}
.tp-term-dim {
  color: #64748b;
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

/* Quick Start */
.tl-quickstart-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 18px;
  align-items: start;
}
.tl-cmd-panel {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  overflow: hidden;
}
.tl-cmd-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--vp-c-divider);
}
.tl-cmd-row:last-child {
  border-bottom: none;
}
.tl-cmd-usage {
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
}
.tl-cmd-desc {
  font-size: 13px;
  color: var(--vp-c-text-2);
  line-height: 1.45;
}

/* CTA & Footer */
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
  max-width: 580px;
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

@media (max-width: 1024px) {
  .tp-hero-grid,
  .tl-compare-grid,
  .tl-quickstart-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .tp-hero-copy {
    position: static;
    padding-top: 0;
  }
  .tp-first-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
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
  .tp-footer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .tp-container {
    padding: 0 16px;
  }
  .tl-drift-pill {
    display: none;
  }
  .tp-tabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 6px;
  }
  .tp-tab-btn {
    flex-shrink: 0;
    padding: 7px 11px;
    font-size: 12.5px;
  }
  .tp-cta-box {
    padding: 36px 18px;
  }
}
@media (max-width: 480px) {
  .tp-eyebrow {
    font-size: 10.5px;
    gap: 5px;
    padding: 4px 10px;
  }
  .tp-install-bar {
    display: flex;
    width: 100%;
    font-size: 11.5px;
  }
  .tp-footer-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
}
</style>
