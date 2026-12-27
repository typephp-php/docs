<template>
  <div class="tp-home">
    <!-- Hero -->
    <section class="tp-hero">
      <div class="tp-hero-bg" aria-hidden="true"></div>
      <div class="tp-container tp-hero-grid">
        <div class="tp-hero-copy">
          <div class="tp-eyebrow">
            <span class="tp-eyebrow-dot violet"></span>
            <span>PHP 8.3+</span>
            <span class="tp-eyebrow-sep">·</span>
            <span>PHPDoc Interop</span>
            <span class="tp-eyebrow-sep">·</span>
            <span>No Dev Build Step</span>
          </div>
          <h1 class="tp-hero-title">
            <span class="tp-hero-brand">TypePHP Lang</span>
            Typed Syntax for PHP.<br />
            <span class="tp-gradient-text">Native PHPDoc Interop &amp; Runtime Safety.</span>
          </h1>
          <p class="tp-hero-lead">
            Write concise generics, upper bounds, shapes, arrow callables, multi-line
            auto-capturing closures, scoped type aliases, typestates, and <code>out</code>
            parameters in <code>.tphp</code> files, and call standard <code>@template</code>
            or <code>@phpstan-type</code> <code>.php</code> code directly with superset
            <code>&lt;T&gt;</code> syntax. <strong>No mandatory build step or watcher
            during development..</strong> edit or add a file and run it immediately via
            just-in-time transpilation to standard PHP 8.3+ with exact 1-to-1 line numbers,
            powered by <code>typephp/typephp</code> at runtime and a built-in LSP proxy in your
            editor.
          </p>
          <div class="tp-hero-actions">
            <a href="/lang/docs/getting-started/installation" class="tp-btn tp-btn-primary">
              <span>Get Started</span>
              <span aria-hidden="true">→</span>
            </a>
            <a href="/lang/docs/syntax/generics-and-variance" class="tp-btn tp-btn-secondary">
              <span>Explore Syntax</span>
            </a>
            <a href="/" class="tp-btn tp-btn-ghost">
              <span>TypePHP Core</span>
            </a>
            <a href="https://github.com/typephp-php/lang" target="_blank" rel="noopener noreferrer" class="tp-btn tp-btn-secondary">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12z"/></svg>
              <span>GitHub</span>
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
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#10b981" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Live Interactive .tphp Hero Sandbox -->
        <div class="tp-hero-sandbox">
          <TypePHPSnippet
            title="Collection.tphp"
            lang="tphp"
            :code="heroSnippet"
            default-view="source"
          />
          <div class="tp-sandbox-caption">
            <span class="tp-live-dot violet"></span>
            <span>
              Live PHP 8.5 WebAssembly · Click <strong>Run</strong>, <strong>Edit</strong>,
              <strong>Compiled</strong>, or inspect <strong>Transformed</strong> AST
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
            <span class="tp-metric-value">2-Way</span>
            <span class="tp-metric-label">PHPDoc .php and .tphp interoperability</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">1:1</span>
            <span class="tp-metric-label">exact line numbers in JIT &amp; AOT output</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">0</span>
            <span class="tp-metric-label">build steps or watchers needed in dev (JIT)</span>
          </div>
          <div class="tp-metric-cell">
            <span class="tp-metric-value">Built-in</span>
            <span class="tp-metric-label"><code>tphp check</code> (PHPStan &amp; Psalm), formatter &amp; LSP proxy</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Philosophy -->
    <section id="philosophy" class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Philosophy</span>
          <h2 class="tp-section-title">
            Doesn't pretend PHP is a compiled language. Leans into what PHP is actually good at.
          </h2>
          <p class="tp-section-sub">
            Instead of reinventing a custom static type checker from scratch, <code>typephp/lang</code>
            delegates offline static analysis straight to <strong>PHPStan and Psalm</strong> via
            <code>tphp check</code> (auto-detecting the configured analyzer and inheriting Larastan,
            Symfony, Doctrine, and NEON/XML baselines with exact <code>.tphp:line[:col]</code> reporting)
            and leans into PHP's runtime for reified generics,
            shapes, and typestates, or lets you set <code>'enabled' =&gt; false</code> for
            zero-overhead erased generics.
          </p>
        </div>

        <div class="tp-first-grid">
          <article class="tp-first-card">
            <span class="tp-first-index">01 · Unapologetically PHP</span>
            <h3 class="tp-first-title">Dynamic First, Not a Static Subset</h3>
            <p class="tp-first-desc">
              No crippled static dialect, no forced <code>main()</code> entrypoint, and no static
              type-checker blocking valid dynamic PHP. Generators, magic methods, dynamic dispatch,
              and <code>tphp lsp</code> (which intentionally suppresses static mismatch noise) keep
              expressive PHP working naturally.
            </p>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">02 · Consistent Runtime Truth</span>
            <h3 class="tp-first-title">Matches PHP's Native Type Model</h3>
            <p class="tp-first-desc">
              Native PHP validates <code>int</code> and <code>User</code> <strong>at runtime</strong>
              when values cross boundaries. <code>.tphp</code> extends that exact promise to
              <code>&lt;T&gt;</code> generics, shapes, refinements, <code>mutates</code>, and
              <code>out</code> params.. guarding live JSON, DB rows, and DI containers with standard
              <code>TypeError</code>s on exact 1-to-1 lines.
            </p>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">03 · Runtime Superpowers</span>
            <h3 class="tp-first-title">Things Static Languages Struggle With</h3>
            <p class="tp-first-desc">
              Leaning into PHP's live heap unlocks in-place <code>mutates</code> typestates across
              shared aliases, <code>\WeakMap</code> generics surviving untyped <code>mixed</code>
              boundaries, covariant inspection without variance dogma, instant edit-and-run JIT,
              and direct <code>&lt;T&gt;</code> calls onto standard <code>.php</code> PHPDocs.
            </p>
          </article>
        </div>

        <!-- Runtime Type Consistency Contrast -->
        <div class="tl-consistency-grid" aria-label="Runtime type consistency comparison">
          <div class="tl-consistency-card warn">
            <div class="tl-consistency-head">
              <span class="tl-consistency-badge warn">Type-Erased Approach</span>
              <span class="tl-consistency-note">Inconsistent at runtime</span>
            </div>
            <div class="tl-consistency-code">
              <code>function pay(int $id, Box&lt;int&gt; $box): void</code>
            </div>
            <p class="tl-consistency-desc">
              <code>$id</code> is enforced by PHP at runtime, while <code>&lt;int&gt;</code> on
              <code>$box</code> is erased.. passing <code>Box&lt;string&gt;</code> slips straight
              through silently.
            </p>
          </div>

          <div class="tl-consistency-card ok">
            <div class="tl-consistency-head">
              <span class="tl-consistency-badge ok">TypePHP Lang (.tphp)</span>
              <span class="tl-consistency-note">Consistent end-to-end</span>
            </div>
            <div class="tl-consistency-code">
              <code>function pay(positive-int $id, Box&lt;positive-int&gt; $box): void</code>
            </div>
            <p class="tl-consistency-desc">
              Both <code>$id</code> and <code>Box&lt;positive-int&gt;</code> obey the exact same
              PHP rule: every declared type is an active runtime boundary backed by
              <code>\WeakMap</code>.
            </p>
          </div>
        </div>
      </div>
    </section>

    <!-- Live Interactive Syntax & Interop Showcase -->
    <section id="syntax" class="tp-section tp-section-alt">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Interactive Demo</span>
          <h2 class="tp-section-title">Run .tphp with standard PHP live and inspect every stage.</h2>
          <p class="tp-section-sub">
            Switch tabs below and click <strong>Run</strong>, <strong>Edit</strong>,
            <strong>Compiled</strong> (Phase 1 PHP 8.3+), or <strong>Transformed</strong>
            (Phase 2 runtime guards) directly in your browser.
          </p>
        </div>

        <div class="tp-tabs" role="tablist" aria-label="Language syntax demos">
          <button
            v-for="demo in demos"
            :key="demo.id"
            type="button"
            role="tab"
            :aria-selected="activeDemoId === demo.id"
            :class="['tp-tab-btn', { active: activeDemoId === demo.id }]"
            @click="activeDemoId = demo.id"
          >
            <span class="tp-tab-badge">{{ demo.badge }}</span>
            <span>{{ demo.label }}</span>
          </button>
        </div>

        <div class="tp-demo-panel">
          <div class="tp-demo-meta">
            <p class="tp-demo-desc" v-html="formatInlineCode(activeDemo.description)"></p>
            <a :href="activeDemo.docLink" class="tp-demo-link">
              Read documentation →
            </a>
          </div>
          <TypePHPSnippet
            :key="activeDemo.id"
            :title="activeDemo.filename"
            :lang="activeDemo.files ? undefined : 'tphp'"
            :code="activeDemo.code"
            :files="activeDemo.files"
            default-view="source"
          />
        </div>
      </div>
    </section>

    <!-- Two-Way Native PHP & PHPDoc Interop Spotlight -->
    <section id="interop" class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Bidirectional Interoperability</span>
          <h2 class="tp-section-title">Adopt .tphp one file at a time inside any PSR-4 PHP codebase.</h2>
          <p class="tp-section-sub">
            No flag-day migration and no walled garden. Standard <code>.php</code> files using
            PHPDocs and new <code>.tphp</code> files call each other seamlessly in the same
            Composer package with shared runtime enforcement.
          </p>
        </div>

        <div class="tl-interop-grid">
          <div class="tl-interop-card tl-interop-card-highlight">
            <div class="tl-interop-head">
              <span class="tl-interop-pill active">PHPDoc .php → .tphp</span>
              <span class="tl-interop-tools">Zero Declaration Stubs</span>
            </div>
            <h3 class="tl-interop-title">Call Standard PHPDoc Code with Superset Syntax</h3>
            <p class="tl-interop-desc">
              Point <code>.tphp</code> directly at ordinary PSR-4 <code>.php</code> classes, helper
              functions, and Composer packages documented with <code>@template</code>,
              <code>@phpstan-type</code>, or <code>@psalm-type</code>.
            </p>
            <div class="tl-interop-pair">
              <div class="tl-interop-row">
                <span class="tl-diff-pill php">Box.php</span>
                <code>/** @template T */ class Box { ... }</code>
              </div>
              <div class="tl-interop-row">
                <span class="tl-diff-pill tphp">App.tphp</span>
                <code>$b = new Box&lt;User&gt;(); class VipBox extends Box&lt;User&gt; {}</code>
              </div>
            </div>
            <ul class="tl-interop-list highlight">
              <li>Instantiate standard <code>.php</code> <code>@template</code> classes with <code>new Box&lt;User&gt;()</code></li>
              <li>Bind <code>@template</code> <code>.php</code> functions via <code>firstItem&lt;positive-int&gt;(...)</code></li>
              <li><code>import type</code> aliases straight from <code>@phpstan-type</code> / <code>@psalm-type</code></li>
            </ul>
            <a href="/lang/docs/toolchain/php-interop" class="tp-bento-link tl-interop-link">
              See PHPDoc interop guide →
            </a>
          </div>

          <div class="tl-interop-plus" aria-hidden="true">⇄</div>

          <div class="tl-interop-card">
            <div class="tl-interop-head">
              <span class="tl-interop-pill">.tphp → Native PHP 8.3+</span>
              <span class="tl-interop-tools">Zend Engine · OPcache</span>
            </div>
            <h3 class="tl-interop-title">Consume .tphp from Standard PHP &amp; Frameworks</h3>
            <p class="tl-interop-desc">
              Every <code>.tphp</code> file compiles to standard PHP 8.3+ and PHPDoc with 1-to-1
              line numbers, so existing <code>.php</code> callers, frameworks, and tools work out of
              the box.
            </p>
            <div class="tl-interop-pair">
              <div class="tl-interop-row">
                <span class="tl-diff-pill tphp">Repo.tphp</span>
                <code>class Repo&lt;T&gt; { public function add(T $x): void {} }</code>
              </div>
              <div class="tl-interop-row">
                <span class="tl-diff-pill php">Caller.php</span>
                <code>/** @var Repo&lt;User&gt; */ $r = new Repo();</code>
              </div>
            </div>
            <ul class="tl-interop-list">
              <li>Standard <code>.php</code> callers prebind <code>.tphp</code> generics via <code>@var</code> and <code>@template-bind</code></li>
              <li>Mix <code>.php</code> and <code>.tphp</code> in the same PSR-4, classmap, and Pest/PHPUnit suites</li>
              <li>Optional <code>require-dev</code> AOT builds run on pure PHP 8.3+ with zero dev tooling in prod</li>
            </ul>
            <a href="/lang/docs/toolchain/autoloading-and-testing" class="tp-bento-link tl-interop-link">
              Explore Composer &amp; testing interop →
            </a>
          </div>
        </div>

        <div class="tl-native-stubs-card">
          <div class="tl-native-stubs-copy">
            <div class="tl-interop-head">
              <span class="tl-interop-pill active">PHP Core &amp; C Extensions → .tphp</span>
              <span class="tl-interop-tools">Zero C Extensions · Zero FFI</span>
            </div>
            <h3 class="tl-interop-title">Reify Built-In PHP &amp; C Extension APIs via <code>.stub</code> Files</h3>
            <p class="tl-interop-desc">
              Even compiled C symbols with no PHP source files on disk (<code>ArrayObject</code>,
              <code>SplFixedArray</code>, <code>WeakMap</code>, <code>array_map</code>,
              <code>usort</code>, <code>ext-json</code>, <code>ext-pdo</code>,
              <code>ext-redis</code>) accept <code>.tphp</code> generics and refined contracts
              when declared in standard <code>.stub</code> files. Unstubbed calls stay 100%
              untouched at native C speed.
            </p>
            <a href="/lang/docs/toolchain/native-php-and-stubs" class="tp-bento-link">
              Explore native PHP &amp; C extension reification →
            </a>
          </div>
          <div class="tl-interop-pair tl-native-stubs-code">
            <div class="tl-interop-row">
              <span class="tl-diff-pill php">builtins.stub</span>
              <code>/** @template T */ function json_decode(...): mixed {}</code>
            </div>
            <div class="tl-interop-row">
              <span class="tl-diff-pill tphp">App.tphp</span>
              <code>$u = json_decode&lt;array{id: positive-int}&gt;($raw, true);</code>
            </div>
            <div class="tl-interop-row">
              <span class="tl-diff-pill tphp">App.tphp</span>
              <code>$dogs = new ArrayObject&lt;string, Dog&gt;(['a' =&gt; new Dog()]);</code>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Architecture Bento -->
    <section id="architecture" class="tp-section tp-section-alt">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Architecture</span>
          <h2 class="tp-section-title">Designed to fit seamlessly into real PHP projects.</h2>
          <p class="tp-section-sub">
            Zero lock-in and zero build fatigue: run straight via JIT as you edit or add files,
            and opt into isolated AOT builds only when deploying.
          </p>
        </div>

        <div class="tp-bento">
          <article class="tp-bento-card tp-bento-wide">
            <div class="tp-bento-tag violet">Transpiler</div>
            <h3 class="tp-bento-title">Structural-Only Rules &amp; Variance Safety</h3>
            <p class="tp-bento-desc">
              <code>HierarchySymbolScanner</code> resolves multi-level parent, interface, and
              trait signatures without regexes, erasing contravariant parameters and invariant
              properties to <code>mixed</code> (or stripping native hints on untyped overrides).
              <code>ClosureCaptureScanner</code> lowers multi-line <code>fn (...) { ... }</code>
              bodies into by-value <code>use (...)</code> lists, while
              <code>NativeTypeLowerer</code> emits valid PHP 8.3 DNF unions and flags unknown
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
            <a href="/lang/docs/syntax/type-lowering-and-rules" class="tp-bento-link">
              Type lowering &amp; forbidden rules →
            </a>
          </article>

          <article class="tp-bento-card tp-bento-narrow">
            <div class="tp-bento-tag">Interop</div>
            <h3 class="tp-bento-title">Composer &amp; Parallel Tests</h3>
            <p class="tp-bento-desc">
              Supports PSR-4, classmap, and <code>lang.files</code> with automatic side-by-side
              <code>.php</code> shadowing and persisted <code>dist/autoload.php</code> in prod.
              Three-mode bootstrap (<code>full</code> / <code>preprocessor</code> /
              <code>skip</code>) keeps <code>pest --parallel</code> and <code>paratest</code>
              discovery clean.
            </p>
            <div class="tp-eco-pills">
              <span>PSR-4</span>
              <span>Classmap</span>
              <span>Pest</span>
              <span>ParaTest</span>
              <span>PHPUnit</span>
              <span>OPcache</span>
            </div>
            <a href="/lang/docs/toolchain/autoloading-and-testing" class="tp-bento-link">
              Autoloading &amp; testing guide →
            </a>
          </article>

          <article class="tp-bento-card tp-bento-narrow">
            <div class="tp-bento-tag">Incremental AOT</div>
            <h3 class="tp-bento-title">Manifest-Backed Builds &amp; Hooks</h3>
            <p class="tp-bento-desc">
              Skip building completely in dev, when deploying compile incrementally to isolated
              <code>dist/</code> or <code>--side-by-side</code> with a content-hashed
              <code>BuildManifest</code> (safe across <code>git checkout</code>, version bumps,
              and tampered outputs) plus <code>BuildAuditor</code> and
              <code>ExtensionInterface</code> whitelisting.
            </p>
            <div class="tp-code-chip">
              <code>'out_dir' =&gt; 'dist'</code>
              <span class="tp-chip-arrow">↳</span>
              <code class="tp-chip-result">.tphp-build-manifest.json + dist/autoload.php</code>
            </div>
            <a href="/lang/docs/toolchain/cli-and-builds" class="tp-bento-link">
              AOT builds &amp; prod recipes →
            </a>
          </article>

          <article class="tp-bento-card tp-bento-wide">
            <div class="tp-bento-tag">CLI &amp; Tooling</div>
            <h3 class="tp-bento-title">One Unified <code>tphp</code> CLI for Everything</h3>
            <p class="tp-bento-desc">
              Run scripts via JIT, run static analysis via <code>tphp check</code> (PHPStan &amp; Psalm, auto-detected),
              format with a regex-free fail-safe PSR-12 formatter, run manifest-backed incremental
              AOT builds with <code>--strict</code> auditing, launch the stdio LSP server, and proxy
              TypePHP's <code>cache:*</code> and <code>report:*</code> commands from one binary.
            </p>
            <div class="tp-terminal-preview" aria-label="tphp CLI preview">
              <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp check</div>
              <div class="tp-term-line">  <span class="tp-term-ok">PASS</span> No errors found. <span class="tp-term-dim">(phpstan · 0.34s)</span></div>
              <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp fmt --check src/</div>
              <div class="tp-term-line">  <span class="tp-term-ok">✓</span> All 18 file(s) already formatted.</div>
              <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp build --strict</div>
              <div class="tp-term-line">  <span class="tp-term-ok">✓ Build complete</span> <span class="tp-term-dim">•</span> Scanned: 18 <span class="tp-term-dim">•</span> Compiled: 1 <span class="tp-term-dim">•</span> Skipped: 17 <span class="tp-term-dim">•</span> dist/autoload.php</div>
            </div>
            <a href="/lang/docs/toolchain/cli-and-builds" class="tp-bento-link">
              CLI commands &amp; builds →
            </a>
          </article>
        </div>

        <div class="tl-native-stubs-card">
          <div class="tl-native-stubs-copy">
            <div class="tl-interop-head">
              <span class="tl-interop-pill active">Static Analysis · PHPStan &amp; Psalm</span>
              <span class="tl-interop-tools">Larastan · psalm/plugin-symfony · Symfony · Doctrine · NEON/XML Baselines</span>
            </div>
            <h3 class="tl-interop-title">Full PHPStan &amp; Psalm Analysis via <code>tphp check</code>: With Exact <code>.tphp</code> Lines</h3>
            <p class="tl-interop-desc">
              Run real PHPStan or Psalm (auto-detected, or pinned via <code>--tool</code> /
              <code>lang.check.tool</code>) on <code>.tphp</code> and <code>.php</code> files together inside an
              isolated multi-line shadow workspace with automatic <code>phpstan-baseline.neon</code> /
              <code>psalm-baseline.xml</code> <code>.tphp</code> path rewriting, clickable
              <code>file.tphp:line[:col]</code> diagnostics,
              and <code>--format=json|github</code> CI output. Pair it with runtime checks in
              dev/prod, or set <code>'enabled' =&gt; false</code> for pure erased static-only generics.
            </p>
            <div class="tp-eco-pills">
              <span>Erased Static-Only</span>
              <span>Hybrid Dev/Prod</span>
              <span>Full Runtime Reified</span>
              <span>--format=github</span>
            </div>
            <a href="/lang/docs/toolchain/static-analysis" class="tp-bento-link">
              Explore tphp check &amp; CI setup →
            </a>
          </div>
          <div class="tp-terminal-preview tl-native-stubs-code" aria-label="tphp check output preview">
            <div class="tp-term-line"><span class="tp-term-dim">$</span> tphp check --format=text</div>
            <div class="tp-term-line tp-term-header">  TPHP Check  <span class="tp-term-dim">phpstan · 0.42s</span></div>
            <div class="tp-term-line">  <span class="tp-term-dim">Paths</span>  src, app</div>
            <div class="tp-term-line">  <span class="tp-term-dim">╭─</span> src/Session.tphp <span class="tp-term-dim">· 1 error</span></div>
            <div class="tp-term-line">  <span class="tp-term-dim">│</span>  ✗ Parameter #1 $s expects Session&lt;'auth'&gt;, Session&lt;'guest'&gt; given.</div>
            <div class="tp-term-line">  <span class="tp-term-dim">│</span>     <span class="tp-term-header">src/Session.tphp:21</span>  <span class="tp-term-dim">[argument.type]</span></div>
            <div class="tp-term-line">  <span class="tp-term-dim">╰─</span></div>
          </div>
        </div>
      </div>
    </section>

    <!-- Zero Line-Drift .tphp Stack Traces (Framed Switcher) -->
    <section id="traces" class="tp-section">
      <div class="tp-container">
        <div class="tp-section-head">
          <span class="tp-kicker">Developer Experience</span>
          <h2 class="tp-section-title">Exact .tphp line numbers. Zero line-drift.</h2>
          <p class="tp-section-sub">
            Phase 1 transpilation preserves exact 1-to-1 line numbers on every emitted file, so
            Laravel, Symfony Exception Handler, Pest, and PHPUnit always highlight the exact failing
            line inside your original <code>.tphp</code> source, even when enforcing generics on
            <code>vendor/</code> PHPDoc libraries like Doctrine <code>ArrayCollection</code>.
          </p>
        </div>

        <div class="tp-trace-tabs" role="tablist" aria-label="Framework error traces">
          <button
            v-for="trace in traces"
            :key="trace.id"
            type="button"
            role="tab"
            :aria-selected="activeTraceId === trace.id"
            :class="['tp-trace-tab', { active: activeTraceId === trace.id }]"
            @click="activeTraceId = trace.id"
          >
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
            <img
              :src="activeTrace.image"
              :alt="activeTrace.alt"
              class="tp-trace-img"
              loading="lazy"
            />
          </div>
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
            key in <code>typephp.php</code> and never invalidate TypePHP's JIT transform cache.
          </p>
          <a href="/lang/docs/getting-started/configuration" class="tp-bento-link tl-section-link">
            Full configuration reference →
          </a>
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
          <h2 class="tp-section-title">Zero-config editor plugins for .tphp files.</h2>
          <p class="tp-section-sub">
            Install the VS Code or PhpStorm extension and open any <code>.tphp</code> file.
            <code>tphp lsp</code> runs a regex-free stdio proxy over <code>phpantom_lsp</code>
            with an isolated shadow workspace, multi-line <code>lspMode</code> docblocks,
            outer-variable completion inside <code>fn (...) { ... }</code>, and bidirectional
            UTF-16 <code>SourceMap</code> relocations.. auto-downloading the backend once per
            machine (opt out with <code>TPHP_NO_AUTO_DOWNLOAD=1</code>).
          </p>
          <a href="/lang/docs/ide/lsp-and-editors" class="tp-bento-link tl-section-link">
            Editor plugins &amp; LSP setup guide →
          </a>
        </div>

        <div class="tp-first-grid">
          <article class="tp-first-card">
            <span class="tp-first-index">VS Code Extension</span>
            <h3 class="tp-first-title">typephp-vscode</h3>
            <p class="tp-first-desc">
              Available on the Visual Studio Marketplace as
              <code>ReymartCalicdan.typephp-lang</code>. Adds <code>.tphp</code> TextMate
              highlighting, live <code>.tphp</code>/<code>.php</code>/Composer file watchers,
              <code>editor.action.showReferences</code> CodeLens hydration, multi-root &amp; WSL
              support, and non-locking Windows launching.
            </p>
            <div class="tl-card-links">
              <a
                href="https://marketplace.visualstudio.com/items?itemName=ReymartCalicdan.typephp-lang"
                target="_blank"
                rel="noopener noreferrer"
                class="tp-bento-link"
              >
                Marketplace ↗
              </a>
              <a
                href="https://github.com/typephp-php/typephp-vscode"
                target="_blank"
                rel="noopener noreferrer"
                class="tp-bento-link"
              >
                GitHub ↗
              </a>
            </div>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">JetBrains Plugin</span>
            <h3 class="tp-first-title">typephp-phpstorm</h3>
            <p class="tp-first-desc">
              Available on the JetBrains Marketplace built on PhpStorm's native IntelliJ Platform
              LSP API (zero LSP4IJ dependency), with exclusive <code>Ctrl+Alt+L</code> LSP
              formatting, a status bar widget, project settings under
              <strong>Tools → TypePHP (.tphp)</strong>, <code>TypePhpDocblockEnterHandler</code>,
              and automatic WSL/GUI <code>PATH</code> resolution.
            </p>
            <div class="tl-card-links">
              <a
                href="https://plugins.jetbrains.com/plugin/37465-typephp--tphp-"
                target="_blank"
                rel="noopener noreferrer"
                class="tp-bento-link"
              >
                Marketplace ↗
              </a>
              <a
                href="https://github.com/typephp-php/typephp-phpstorm"
                target="_blank"
                rel="noopener noreferrer"
                class="tp-bento-link"
              >
                GitHub ↗
              </a>
            </div>
          </article>

          <article class="tp-first-card">
            <span class="tp-first-index">Built-in Linters</span>
            <h3 class="tp-first-title">High-Signal Diagnostics Only</h3>
            <p class="tp-first-desc">
              Red errors for exact-range <code>.tphp</code> structural/cycle/duplicate issues, PHP
              syntax, and missing/unknown named args. Yellow warnings from
              <code>GenericArityChecker</code>, <code>UnusedTemplateChecker</code>,
              <code>TphpStructureChecker</code>, and undefined symbols, with zero static mismatch
              noise.
            </p>
            <span class="tl-lint-pills">
              <code>non_generic_type_arguments</code>
              <code>unused_template_parameter</code>
              <code>cyclic_type_alias</code>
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
            Drop one <code>.tphp</code> file into any existing PHP 8.3+ project alongside your
            current <code>.php</code> code, Composer autoloader, and Pest or PHPUnit suite. No
            build step, no watcher.. just save and run.
          </p>
          <div class="tp-cta-actions">
            <a href="/lang/docs/getting-started/installation" class="tp-btn tp-btn-primary">
              Read the Docs →
            </a>
            <a href="/lang/docs/getting-started/comparison" class="tp-btn tp-btn-secondary">
              Compare with Alternatives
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
            Structural <code>.tphp</code> → PHP 8.3+ transpiler, formatter, and LSP proxy built
            on <code>typephp/typephp</code>.
          </p>
        </div>
        <div class="tp-footer-col">
          <h4>Documentation</h4>
          <a href="/lang/docs/getting-started/installation">Installation</a>
          <a href="/lang/docs/getting-started/quick-start">Quick Start</a>
          <a href="/lang/docs/getting-started/configuration">Configuration</a>
          <a href="/lang/docs/getting-started/comparison">Comparison</a>
          <a href="/lang/docs/reference/architecture-and-sourcemaps">Architecture &amp; Source Maps</a>
        </div>
        <div class="tp-footer-col">
          <h4>Syntax &amp; Tooling</h4>
          <a href="/lang/docs/syntax/generics-and-variance">Generics &amp; Variance</a>
          <a href="/lang/docs/syntax/multi-line-short-closures">Multi-Line Short Closures</a>
          <a href="/lang/docs/toolchain/cli-and-builds">CLI &amp; AOT Builds</a>
          <a href="/lang/docs/toolchain/static-analysis">Static Analysis (tphp check)</a>
          <a href="/lang/docs/toolchain/formatter">Formatter (tphp fmt)</a>
          <a href="/lang/docs/ide/lsp-and-editors">LSP &amp; Editors</a>
        </div>
        <div class="tp-footer-col">
          <h4>Ecosystem</h4>
          <a href="/">TypePHP Core</a>
          <a href="/playground">WASM Playground</a>
          <a href="https://github.com/typephp-php/lang" target="_blank" rel="noopener noreferrer">typephp/lang</a>
          <a href="https://github.com/typephp-php/typephp-vscode" target="_blank" rel="noopener noreferrer">typephp-vscode</a>
          <a href="https://github.com/typephp-php/typephp-phpstorm" target="_blank" rel="noopener noreferrer">typephp-phpstorm</a>
        </div>
      </div>
      <div class="tp-container tp-footer-bottom">
        <span>Released under the MIT License.</span>
        <span>Built for modern PHP 8.3+ &amp; typephp/typephp.</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { highlightPhp } from '../utils/docblock-highlighter';

const installCmd = 'composer require --dev typephp/lang';

const copiedInstall = ref(false);
const copiedConfig = ref(false);

function copyText(text: string, target: 'install' | 'config') {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return;
  navigator.clipboard.writeText(text).then(() => {
    const flag = target === 'install' ? copiedInstall : copiedConfig;
    flag.value = true;
    setTimeout(() => {
      flag.value = false;
    }, 2000);
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineCode(text: string): string {
  return escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');
}

const heroSnippet = `<?php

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

$users = new Collection<User>();
$users->add(new User());
echo "✓ Added User (" . TypePHP::getGenericType($users) . ")\\n\\n";
$users->add(new Product()); // Throws TypeError on line 21!`;

interface DemoItem {
  id: string;
  badge: string;
  label: string;
  filename: string;
  description: string;
  docLink: string;
  code?: string;
  files?: Record<string, string>;
}

const demos: DemoItem[] = [
  {
    id: 'interop',
    badge: 'Interop',
    label: 'PHPDoc <-> .tphp',
    filename: 'index.tphp + src/ (PSR-4)',
    description:
      'Call standard PSR-4 `.php` classes, functions, and `@phpstan-type` aliases directly from `.tphp` using `<...>` superset syntax (every file under `src/` uses plain PHP + PHPDoc).',
    docLink: '/lang/docs/toolchain/php-interop',
    files: {
      'index.tphp': `<?php

use App\\Collections\\Box;
use App\\Models\\Product;
use App\\Models\\User;
use App\\Types\\Pricing;
use function App\\firstItem;

// 1. Subclass a standard PSR-4 .php @template class using .tphp syntax
class VipBox extends Box<User> {}

import type Money from Pricing;

// 2. Import a @phpstan-type alias straight from a standard .php class
function charge(Money $amount): void
{
    echo "✓ Imported Money from .php: {$amount['cents']} {$amount['currency']}\\n\\n";
}

// 3. Instantiate a standard .php @template class with <User>
$users = new Box<User>();
$users->add(new User('Alice'));
echo "✓ Standard .php Box<User>: {$users->items[0]->name}\\n";

$vip = new VipBox();
$vip->add(new User('Bob'));
echo "✓ Subclassed VipBox extends Box<User>: {$vip->items[0]->name}\\n";

// 4. Bind a standard .php @template function via <positive-int>
$topScore = firstItem<positive-int>([100, 200]);
echo "✓ Standard .php firstItem<positive-int>(): {$topScore}\\n";

charge(['cents' => 2500, 'currency' => 'USD']);

// 5. TypePHP enforces T = User on the .php Box instance at runtime!
echo "Attempting to add Product into .php Box<User>...\\n";
$users->add(new Product('SKU-100'));`,

      'src/Collections/Box.php': `<?php

declare(strict_types=1);

namespace App\\Collections;

/**
 * Standard PSR-4 PHP class with PHPDoc @template (zero .tphp syntax)
 *
 * @template T
 */
class Box
{
    /** @var list<T> */
    public array $items = [];

    /** @param T $item */
    public function add(mixed $item): void
    {
        $this->items[] = $item;
    }
}`,

      'src/Models/User.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class User
{
    public function __construct(public string $name) {}
}`,

      'src/Models/Product.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class Product
{
    public function __construct(public string $sku) {}
}`,

      'src/Types/Pricing.php': `<?php

declare(strict_types=1);

namespace App\\Types;

/**
 * @phpstan-type Money array{cents: positive-int, currency: 'USD'|'EUR'}
 */
class Pricing {}`,

      'src/helpers.php': `<?php

declare(strict_types=1);

namespace App;

/**
 * @template T
 * @param list<T> $items
 * @return T
 */
function firstItem(array $items): mixed
{
    return $items[0];
}`,
    },
  },
  {
    id: 'native-stubs',
    badge: 'Native & C Ext',
    label: 'Built-ins & C Extensions',
    filename: 'index.tphp + stubs/builtins.stub',
    description:
      'Use `.stub` files to enforce generics and refined types on PHP built-in C classes (`ArrayObject`), native functions (`usort`), and C extensions (`ext-json` `json_decode`) directly from `.tphp` with zero C extensions or FFI.',
    docLink: '/lang/docs/toolchain/native-php-and-stubs',
    files: {
      'index.tphp': `<?php

use TypePHP\\TypePHP;

class Dog
{
    public function __construct(public string $name, public int $age = 1) {}
}

class Car {}

class DogArrayObject extends ArrayObject<string, Dog> {}

// 1. Reify built-in SPL C class ArrayObject<string, Dog> via WeakMap
$dogs = new ArrayObject<string, Dog>(['leader' => new Dog('Rex', 5)]);
$dogs->offsetSet('rookie', new Dog('Ada', 2));
$types = TypePHP::getGenericTypes($dogs);
echo "✓ Reified C class ArrayObject<{$types['TKey']}, {$types['TValue']}>\\n";

// 2. Userland .tphp subclass extending C class
$vip = new DogArrayObject();
$vip->offsetSet('champ', new Dog('Max', 4));
echo "✓ Subclassed DogArrayObject extends ArrayObject<string, Dog>\\n";

// 3. By-reference native C function usort()
$pack = array_values($dogs->getArrayCopy());
usort($pack, fn (Dog $a, Dog $b): int => $a->age <=> $b->age);
echo "✓ Sorted in-place with native usort(): {$pack[0]->name}, {$pack[1]->name}\\n";

// 4. C extension function (ext-json) with explicit .tphp type binding
$payload = json_decode<array{id: positive-int, tag: non-empty-string}>(
    '{"id": 42, "tag": "alpha"}',
    true
);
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
  {
    id: 'generics',
    badge: 'Generics',
    label: 'Bounds & Contravariance',
    filename: 'Comparable.tphp',
    description:
      'Use `of` for upper bounds, `covariant`/`contravariant` on classlikes, and automatic contravariance lowering to `mixed` on overridden methods.',
    docLink: '/lang/docs/syntax/generics-and-variance',
    code: `<?php

abstract class Animal { public function __construct(public string $name) {} }
class Dog extends Animal {}
class Cat extends Animal {}

interface Comparable<T>
{
    public function compareTo(T $other): int;
}

class RankedDog extends Dog implements Comparable<RankedDog>
{
    public function __construct(string $name, public int $score)
    {
        parent::__construct($name);
    }

    public function compareTo(RankedDog $other): int
    {
        return $this->score <=> $other->score;
    }
}

class Shelter<covariant T of Animal = Dog>
{
    public function __construct(public ?T $resident = null) {}
}

$a = new RankedDog('Buddy', 95);
$b = new RankedDog('Rex', 80);
echo "✓ compareTo(): " . $a->compareTo($b) . "\\n";

$dogShelter = new Shelter<Dog>(new Dog('Luna'));
Shelter<Animal> $anyShelter = $dogShelter;
echo "✓ Covariant shelter: " . ($anyShelter->resident?->name ?? 'empty') . "\\n\\n";

echo "Attempting to pass Cat into Comparable<RankedDog>...\\n";
$a->compareTo(new Cat('Mittens'));`,
  },
  {
    id: 'closures',
    badge: 'Closures',
    label: 'Multi-Line Short Closures',
    filename: 'Closures.tphp',
    description:
      'Multi-line `fn (...) { ... }` closures auto-capture outer variables by value, bubble captures through nested closures, and lower straight to `function (...) use (...) { ... }` with zero `use (...)` boilerplate.',
    docLink: '/lang/docs/syntax/multi-line-short-closures',
    code: `<?php

$prefix = 'ORDER';
$taxRate = 0.12;

$buildReceipt = fn (positive-int $id, positive-int $cents): array<string, mixed> {
    $withTax = fn (positive-int $amount): float {
        return round(($amount / 100) * (1 + $taxRate), 2);
    };

    $label = "{$prefix}-{$id}";

    return [
        'id' => $id,
        'label' => $label,
        'total' => $withTax($cents),
    ];
};

$receipt = $buildReceipt(42, 2500);
echo "✓ {$receipt['label']} total: \\\${$receipt['total']}\\n\\n";

echo "Passing -10 cents to trigger positive-int check...\\n";
$buildReceipt(42, -10);`,
  },
  {
    id: 'callables',
    badge: 'Callables',
    label: 'Arrows, Generic FCC & Pipes',
    filename: 'Pipelines.tphp',
    description:
      'Arrow callables use TypeScript precedence and emit fully qualified `\\Closure`. Generic first-class callables work on PHP 8.3 to 8.4 and PHP 8.5 `|>` pipelines.',
    docLink: '/lang/docs/syntax/functions-and-callables',
    code: `<?php

function map<T, R>(list<T> $xs, (T) => R|null $fn): list<R|null>
{
    $out = [];
    foreach ($xs as $x) {
        $out[] = $fn($x);
    }
    return $out;
}

$doublePos = static<T of int>(T $x): T => $x * 2;

$mapped = map([1, 2, 3], static fn (int $n): ?int => $n > 1 ? $n * 10 : null);
echo "✓ Mapped list: " . json_encode($mapped) . "\\n";

$piped = 21
    |> $doublePos<positive-int>(...);
echo "✓ Piped generic FCC: {$piped}\\n\\n";

echo "Passing -5 through \\$doublePos<positive-int>(...)...\\n";
(-5) |> $doublePos<positive-int>(...);`,
  },
  {
    id: 'typestates',
    badge: 'Typestates',
    label: 'mutates & out Params',
    filename: 'Session.tphp',
    description:
      '`mutates` compiles to `@self-out` on non-static instance methods, while `out Type &$var` lowers to `mixed &$var` with `@param-out`.',
    docLink: '/lang/docs/syntax/typestates-and-out-params',
    code: `<?php

use TypePHP\\TypePHP;

class Session<TState of 'guest'|'auth' = 'guest'>
{
    public function login(): $this mutates <'auth'>
    {
        return $this;
    }

    public function logout(): void mutates <'guest'> {}
}

function parsePositiveId(string $raw, out positive-int &$id): bool
{
    $id = (int) $raw;
    return $id > 0;
}

function requireAuth(Session<'auth'> $session): void
{
    echo "✓ Access granted (" . TypePHP::getGenericType($session) . ")\\n";
}

$session = new Session();
$session->login();
requireAuth($session);

$id = null;
parsePositiveId('42', $id);
echo "✓ out param \\$id = {$id}\\n\\n";

$session->logout();
echo "Attempting requireAuth() after logout()...\\n";
requireAuth($session);`,
  },
  {
    id: 'aliases',
    badge: 'Aliases',
    label: 'Scoped & File-Level Aliases',
    filename: 'Aliases.tphp',
    description:
      'Declaration aliases hoist to their enclosing header; file-level aliases hoist on demand (check Compiled.. `Unused` is omitted) and expand inline on bare top-level statements.',
    docLink: '/lang/docs/syntax/type-aliases-and-imports',
    code: `<?php

type UserId = positive-int;
type Unused = string; // Never hoisted!

class UserService
{
    type Pair<T, U = T> = array{0: T, 1: U};

    public function register(UserId $id, Pair<non-empty-string> $names): void
    {
        echo "✓ Registered #{$id}: {$names[0]} {$names[1]}\\n";
    }
}

UserId $adminId = 1;
$service = new UserService();
$service->register($adminId, ['Alice', 'Chen']);

echo "\\nPassing negative UserId into register()...\\n";
$service->register(-5, ['Bob', 'Lee']);`,
  },
  {
    id: 'hooks',
    badge: 'PHP 8.4',
    label: 'Shapes & Property Hooks',
    filename: 'Profile.tphp',
    description:
      'Enforces asymmetric visibility, widened `set` hook `@param` propagation (while backing writes stay strictly guarded), and negative/unsealed shape keys.',
    docLink: '/lang/docs/syntax/properties-hooks-and-constants',
    code: `<?php

class Profile
{
    public private(set) positive-int $id = 1;

    public non-empty-string $tag = 'default' {
        set(string $v) {
            $this->tag = trim($v);
        }
    }

    public array{id: positive-int, -1: string, ...<string, string>} $meta = [
        'id' => 1,
        -1 => 'legacy',
    ];
}

$profile = new Profile();
$profile->tag = '  vip  ';
echo "✓ Profile #{$profile->id} tag='{$profile->tag}'\\n\\n";

echo "Setting whitespace-only tag (trimmed to '' inside set hook)...\\n";
$profile->tag = '   ';`,
  },
];

const activeDemoId = ref<string>(demos[0].id);
const activeDemo = computed(() => demos.find((d) => d.id === activeDemoId.value) ?? demos[0]);

const traces = [
  {
    id: 'laravel',
    label: 'Laravel 13',
    caption: 'Laravel 13 (PHP 8.5): Exact HomeController.tphp line 22 attribution',
    image: '/screenshots/tphp-lang/laravel-error-screen.png',
    alt: 'Laravel 13 exception trace highlighting line 22 of HomeController.tphp with TypePHP generic TypeError',
  },
  {
    id: 'symfony',
    label: 'Symfony + Doctrine',
    caption: 'Symfony Exception Handler: Doctrine ArrayCollection<array-key, Dog> enforced in WebController.tphp line 25',
    image: '/screenshots/tphp-lang/symfony-error-screen.png',
    alt: 'Symfony exception trace highlighting line 25 of WebController.tphp with Doctrine ArrayCollection generic TypeError',
  },
  {
    id: 'pest',
    label: 'Pest CLI',
    caption: 'Pest PHP: Native .tphp test failure on SomeTest.tphp line 4',
    image: '/screenshots/tphp-lang/pestpest-error-screen.png',
    alt: 'Pest CLI test failure trace highlighting line 4 of SomeTest.tphp on list<int> typed local violation',
  },
];

const activeTraceId = ref<string>(traces[0].id);
const activeTrace = computed(() => traces.find((t) => t.id === activeTraceId.value) ?? traces[0]);

const configSnippet = `<?php

declare(strict_types=1);

return [
    // ... existing TypePHP runtime options ...
    'exclude' => ['vendor/**', 'storage/**', 'var/**', 'cache/**'],

    'lang' => [
        'paths' => ['src/**', 'app/**'],
        // Omit to inherit top-level 'exclude' above
        // 'dist' = isolated AOT build output (default; emits dist/autoload.php)
        // null   = side-by-side .php (for Packagist libraries)
        'out_dir' => 'dist',
        'emit_autoload' => true,
        'copy_php' => false,
        'files' => [],
        'rewrite_requires' => true,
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
  { usage: 'tphp config:init', desc: "Create typephp.php or append 'lang', and scaffold tphp_autoload.php (alias: init)" },
  { usage: 'tphp run <script.tphp>', desc: 'Execute .tphp/.php via JIT with filtered source traces' },
  { usage: 'tphp check [--tool=auto|phpstan|psalm] [--format=text|json|github] [--no-cache]', desc: 'Run PHPStan or Psalm (auto-detected) across .tphp/.php with .tphp baseline support & clickable lines' },
  { usage: 'tphp fmt [--check] [--tabs]', desc: 'Regex-free fail-safe PSR-12 + .tphp formatter (CI check supported)' },
  { usage: 'tphp build [--strict] [--side-by-side] [--force] [--no-incremental]', desc: 'Incremental manifest-backed AOT build, dist/autoload.php, audit & hooks' },
  { usage: 'tphp clean [--side-by-side] [--out=dir] [--shadow]', desc: 'Remove generated .php artifacts & manifests or temporary shadow workspaces' },
  { usage: 'tphp bridge:remove [--keep-file]', desc: 'Unregister and remove tphp_autoload.php from composer.json and disk' },
  { usage: 'tphp lsp [--install-backend]', desc: 'Start the stdio phpantom_lsp proxy server' },
  { usage: 'tphp shim:install | shim:uninstall', desc: 'Install or remove global tphp / tphp.bat launcher shims safely' },
  { usage: 'tphp cache:warm | clear | rebuild · report | merge | clear', desc: 'Proxied TypePHP JIT transform cache and violation audit report commands' },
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
.tp-eyebrow-dot,
.tp-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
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
.tp-demo-desc :deep(code),
.tp-footer-tagline code,
.tl-interop-desc code,
.tp-metric-label code,
.tl-interop-list code {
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
  --vp-code-font-size: 12.5px;
  --vp-code-line-height: 1.55;
}
.tp-hero-sandbox :deep(.typephp-snippet-card),
.tp-demo-panel :deep(.typephp-snippet-card) {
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

/* Two-Way Interop Spotlight */
.tl-interop-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
}
.tl-native-stubs-card {
  margin-top: 18px;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 20px;
  align-items: center;
  padding: 26px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}
.tl-native-stubs-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.tl-native-stubs-code {
  margin-bottom: 0;
}
@media (max-width: 1024px) {
  .tl-native-stubs-card {
    grid-template-columns: minmax(0, 1fr);
    padding: 20px 16px;
  }
}
.tl-interop-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 26px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}
.tl-interop-card-highlight {
  border-color: rgba(56, 189, 248, 0.35);
}
.tl-interop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.tl-interop-pill {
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
.tl-interop-pill.active {
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}
.tl-interop-tools {
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  color: var(--vp-c-text-3);
}
.tl-interop-title {
  margin: 0 0 8px;
  font-size: 1.18rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
}
.tl-interop-desc {
  margin: 0 0 16px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}
.tl-interop-pair {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  background: var(--vp-code-block-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  overflow-x: auto;
  margin-bottom: 16px;
}
.tl-interop-row {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
}
.tl-diff-pill {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 4px;
  min-width: 72px;
  text-align: center;
  flex-shrink: 0;
}
.tl-diff-pill.php {
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-text-2);
}
.tl-diff-pill.tphp {
  background: rgba(168, 85, 247, 0.14);
  color: var(--typephp-violet);
}
.tl-interop-list {
  margin: 0 0 18px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.tl-interop-list li {
  position: relative;
  padding-left: 20px;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}
.tl-interop-list li::before {
  content: '✓';
  position: absolute;
  left: 0;
  top: 0;
  font-weight: 700;
  color: var(--vp-c-text-3);
}
.tl-interop-list.highlight li::before {
  color: var(--vp-c-brand-1);
}
.tl-interop-plus {
  align-self: center;
  justify-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  font-family: var(--vp-font-family-mono);
  font-size: 16px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
}
.tl-interop-link {
  margin-top: auto;
}

/* Config Card (Quick Start) */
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
.tl-code-title {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tl-pane-pill.compiled {
  font-family: var(--vp-font-family-mono);
  font-size: 9.5px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 6px;
  border-radius: 4px;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  flex-shrink: 0;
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
}
.tl-copy-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}
.tl-code-body {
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
.tl-consistency-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
.tl-consistency-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 20px 22px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
}
.tl-consistency-card.ok {
  border-color: rgba(16, 185, 129, 0.38);
}
.tl-consistency-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.tl-consistency-badge {
  font-family: var(--vp-font-family-mono);
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 3px 8px;
  border-radius: 5px;
}
.tl-consistency-badge.warn {
  background: rgba(245, 158, 11, 0.14);
  color: #d97706;
}
:global(html.dark) .tl-consistency-badge.warn {
  color: #fbbf24;
}
.tl-consistency-badge.ok {
  background: rgba(16, 185, 129, 0.14);
  color: #059669;
}
:global(html.dark) .tl-consistency-badge.ok {
  color: #34d399;
}
.tl-consistency-note {
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  color: var(--vp-c-text-3);
}
.tl-consistency-code {
  padding: 10px 12px;
  background: var(--vp-code-block-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  overflow-x: auto;
  white-space: nowrap;
}
.tl-consistency-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}
.tl-consistency-desc code {
  font-family: var(--vp-font-family-mono);
  font-size: 0.88em;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-brand-1);
}

@media (max-width: 1024px) {
  .tl-consistency-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
}
@media (max-width: 768px) {
  .tl-consistency-card {
    padding: 18px 16px;
  }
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
.tl-card-links {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: auto;
}
.tl-card-links .tp-bento-link {
  margin-top: 0;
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

/* Tabs */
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
  line-height: 1.55;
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
.tl-section-link {
  display: inline-block;
  margin-top: 12px;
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

/* Framed Screenshot Showcase */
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
  .tl-quickstart-grid,
  .tl-interop-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .tl-interop-grid {
    gap: 12px;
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
  .tl-interop-card {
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
  }
  .tp-tab-btn {
    flex-shrink: 0;
    padding: 7px 11px;
    font-size: 12.5px;
  }
  .tp-cta-box {
    padding: 36px 18px;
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
}
@media (max-width: 480px) {
  .tp-eyebrow {
    flex-wrap: nowrap;
    white-space: nowrap;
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
