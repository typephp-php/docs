---
title: "Frequently Asked Questions"
description: "Answers to common questions about TypePHP Lang (.tphp), generics, instanceof, multi-line short closures, PHP 8.3+ lowering, require-dev production builds, PHPStan & Psalm static analysis, autoloading, testing, and LSP setup."
---

# Frequently Asked Questions

Common questions about `.tphp` syntax, runtime behavior, Composer integration, `require-dev` production builds, static analysis (PHPStan & Psalm), and editor tooling.

---

## General & Positioning

### Should I use `.tphp` or DocBlock-only `.php`?

Both run on the exact same `typephp/typephp` runtime engine. Use DocBlock-only `.php` if you want zero extra syntax or transpilation; use `.tphp` if you want concise inline generics (`class Box<T>`), upper bounds (`of`), arrow callables (`(T) => R`), multi-line auto-capturing `fn (...) { ... }` closures, `mutates`, `out`, and `type` / `import type` syntax. You can mix `.php` and `.tphp` freely inside the same Composer package.

### Can I install `typephp/lang` as a `require-dev` dependency like TypeScript?

Yes. Put `"typephp/lang"` in `"require-dev"` and run `vendor/bin/tphp build --force --strict --no-hooks` **before** running `composer install --no-dev`:

* **Plan A (isolated `dist/`, default):** Zero transpilation, zero `StreamWrapper`, and zero runtime checks (when `typephp/typephp` is also in `require-dev`). `tphp_autoload.php` -> `dist/autoload.php` runs once per PHP-FPM request (microseconds) or once per worker boot on Octane / FrankenPHP / RoadRunner / Swoole.
* **Plan B (side-by-side, zero bridge):** Run `vendor/bin/tphp build --side-by-side --force --strict --no-hooks`, then `vendor/bin/tphp bridge:remove` (if you have no standalone `.tphp` entries in `lang.files`), then `composer install --no-dev -o --classmap-authoritative`. Literally zero `typephp` code runs on any request.
* **Keep runtime checks in prod:** Put `"typephp/typephp"` in `"require"` and make sure `'include'` in `typephp.php` covers `'dist/**'` when using `out_dir => 'dist'`.

### Why did I still see `TypePHP\Internal\Checker\ParamChecker` not found after `composer install --no-dev`?

Stale OPcache. Because `StreamWrapper` sets `$openedPath = $resolvedPath` (keeping `__FILE__`, `__DIR__`, and stack traces accurate), OPcache caches instrumented bytecode under the original file path and `mtime`. Unchanged `vendor/` files can keep serving instrumented opcodes after `--no-dev` until you **restart PHP-FPM / FrankenPHP / Octane / `php -S`** (and clear `opcache.file_cache` if enabled).

### How do I use `.tphp` with Symfony or Laravel?

* **Symfony 7.4 / 8.x:** Install `typephp/lang-symfony-bundle` (Flex auto-registers it because `"type": "symfony-bundle"`). It auto-discovers `.tphp` controllers, services, interfaces, and Doctrine ORM entities in dev, and reads compiled `dist/` files in prod without editing `Kernel.php`, `routes.yaml`, or `services.yaml`. Always run `--no-dev` cache warmup with `APP_ENV=prod APP_DEBUG=0` so Symfony does not attempt to load `DebugBundle`.
* **Laravel 11 to 13:** Controllers, models, services, jobs, policies, and providers work out of the box via `::class` and PSR-4. Keep `routes/*.php`, `config/*.php`, and `database/migrations/*.php` as `.php`, set `'paths' => ['app/**']` under `'lang'` in `typephp.php`, register `.tphp` Artisan commands (`->withCommands([...])`) and listeners (`Event::listen(...)`) explicitly, and run `php artisan optimize` after `composer install --no-dev`.

### Why wasn't my `.tphp` controller, command, entity, or attribute class auto-discovered?

Some frameworks, ORMs, and attribute-driven libraries bypass Composer autoloading and scan directories directly for `*.php` files (via `glob()`, Symfony Finder, or `token_get_all()`). Those scanners silently ignore `.tphp` files unless configured with explicit `::class` references, backed by a framework bridge (like `typephp/lang-symfony-bundle` for Symfony 7.4/8.x and Doctrine ORM), or pointed at compiled `dist/` `.php` files.

See the compatibility matrix and how to report unsupported scanners in [Framework & Library Discovery Compatibility](/lang/docs/toolchain/autoloading-and-testing#framework-library-discovery-compatibility).

### What is the difference between `typephp/lang`, `xphp`, and Swoole TypePHP?

* **`typephp/lang` (`.tphp`):** MIT-licensed superset transpiling `.tphp` to PHP 8.3+ + PHPDoc on standard Zend Engine with `\WeakMap` reified generics, shapes, refinements, callables, typestates, and a built-in `tphp lsp` proxy.
* **`xphp`:** Compile-time monomorphization transpiler generating one concrete PHP class per instantiation with zero runtime validator dependency (no `array<K, V>` syntax).
* **`swoole/typephp`:** Independent GPL-3.0 AOT compiler lowering a static PHP subset to C++17 native binaries, `.so` extensions, or WASI components.

See the full [Comparison with PHP Supersets, Subsets & Compilers](/lang/docs/getting-started/comparison).

### Do stack traces, `__LINE__`, and Xdebug match my `.tphp` files?

Yes. In runtime (JIT) and AOT (`tphp build`) modes, every patch preserves the exact newline count of the input `.tphp` file (1-to-1 line numbers). `tphp run` also filters out internal `TypePHP\Internal\`, `TypePHP\Lang\Internal\`, `TypePHP\Exception\`, and generic wrapper-closure frames.

---

## Syntax & Type Rules

### Why is `declare(strict_types=0);` forbidden in `.tphp`? Can it break existing PHP code?

Yes, that is the main behavioral divergence from standard PHP. Every `.tphp` file enforces `declare(strict_types=1);` automatically via `StrictTypesEnforcer` (right after `<?php` or below a CLI shebang, stripping a leading UTF-8 BOM on pure PHP files) and rejects `declare(strict_types=0);` or invalid `strict_types` values with a `TranspileError`.

Because `strict_types=1` disables PHP's implicit scalar coercion for calls made inside the file, **renaming legacy `.php` code that relies on type juggling (like passing `'42'` to `int`, `1` to `bool`, or `123` to `strlen()`) to `.tphp` will throw a `TypeError`**. Only whole `int` to `float` widening is allowed. If a file depends on weak typing, keep it as `.php` or cast inputs explicitly before migrating it to `.tphp`. *(Mixed HTML templates and short echo `<?=` files skip auto-injection.)*

### Why does `.tphp` use `of` instead of `:` or `extends` for upper bounds?

`of` avoids colliding visually with `:` in `Closure(int): bool` and `array{id: int}`, and avoids confusing generic bounds with class-only inheritance (`extends`). Using `<T: Bound>` throws a `TranspileError`.

### Why doesn't `$box instanceof Box<Dog>` work? What does `$intBox instanceof $strBox` check?

PHP forbids generic brackets on `instanceof`, so generic `instanceof` (`$box instanceof Box<Dog>`, `instanceof self<T>`, `instanceof Box<>`) throws a `TranspileError` (matching TypeScript, Java, and Kotlin). Check the base class and inspect the reified binding explicitly:

```tphp
if ($box instanceof Box && TypePHP::getGenericType($box) === Dog::class) {
    // ...
}
```

Valid native dynamic checks (`$box instanceof $cls`, `$intBox instanceof $strBox`) pass through untouched and compare **base class identity/hierarchy only**, not reified generic arguments.

### Why does `out Type &$param` require `&` and lower natively to `mixed`?

`out` is reserved strictly for `@param-out` exit contracts on non-promoted by-reference parameters. Because a caller may pass an uninitialized or `null` variable into an out-parameter before the function populates it, `out Type &$param` lowers natively to `mixed &$param` while emitting `@param-out Type $param`. Use a normal typed by-ref parameter (`positive-int &$n`) when you want both entry and exit validation.

### Why is explicit `use (...)` forbidden on multi-line `fn (...) { ... }` closures?

Multi-line `fn (...) { ... }` closures automatically capture outer variables **by value** (matching PHP's single-expression `fn () => expr`), and `ClosureCaptureScanner` lowers them to `function (...) use (...) { ... }`. When you need explicit or by-reference (`&$var`) captures, use standard `function (...) use (...) { ... }` syntax.

### Can `type` or `import type` be used inside a property hook, `if` block, or at bare top-level?

* **Property hooks & nested `if` blocks:** No. Declaration-scoped aliases are only hoisted when placed at direct depth 1 of a file, namespace, classlike, function, method, or closure body. Property hooks and conditional blocks throw or are ignored, and aliases compile to PHPDoc annotations rather than runtime PHP classes (`new Alias()` or `Alias::class` will fail).
* **Bare top-level script statements:** Non-recursive, non-generic local file-level aliases work and expand inline. **Imported**, **generic**, and **recursive** file-level aliases throw a `TranspileError` in bare top-level statements; use them inside a class, function, or closure.

### When should I use a primary constructor vs. a traditional `__construct()`?

Use a [Primary Constructor](/lang/docs/syntax/primary-constructors) (`class User(public non-empty-string $name) {}`) for DTOs, value objects, entities, and services whose constructor only promotes properties and optionally forwards arguments to a parent (`extends Base($id)`). Use an explicit `__construct()` inside the class body whenever you need custom constructor body statements, non-public constructor visibility (`private`/`protected`), or `out` parameters. Note that primary constructors apply only to named `class` declarations, require `{}` (not `;`), cannot coexist with `__construct()`, and must appear after any class `<...>` generics (`class Box<T>(public T $v) {}`).

### Why can't enums declare generic `<T>` parameters?

PHP enum cases are fixed singletons instantiated once per case, so they cannot carry distinct per-instance generic type bindings. Writing `enum Status<T>` throws a `TranspileError`.

### Why does a `callable` property lower natively to `mixed`?

PHP forbids `callable` anywhere inside property type declarations. So `public callable(int): void $cb;` (or a union/nullable alias containing `callable`) lowers natively to `mixed` while keeping `@var callable(int): void`. Arrow callables like `public (int) => void $cb;` lower to `\Closure`, which PHP allows directly on properties.

### Do generic first-class callables (`id<T>(...)`) work before PHP 8.5? Can they forward `out` params?

Yes, they run on **PHP 8.3 to 8.4** and drop straight onto the RHS of **PHP 8.5 `|>`** pipelines because `.tphp` wraps them into parenthesized `(static fn (mixed ...$__tphpArgs): mixed => ...)` closures (or `(fn ...)` when `$this` is available). However, because forwarding uses `...$__tphpArgs`, generic FCCs **cannot forward `out` or by-reference (`&$var`) parameters**.

### Why did `.tphp` complain about a hyphenated type like `class-strin`?

PHP class and alias names cannot contain `-`. Instead of emitting invalid PHP or silently ignoring a typo in a built-in refinement, `NativeTypeLowerer` fails fast with a `"did you mean ...?"` Levenshtein suggestion. Array shape keys (`array{content-type: string}`) and constant subtractions (`FOO-BAR;`) are unaffected.

### Can `.tphp` reify or enforce contracts on built-in PHP functions, SPL classes, or C extensions?

Yes. Add `.stub` files declaring PHPDoc contracts under `'stubs'` in `typephp.php` (zero C extensions or FFI required). `TypePHP` detects `Reflection::isInternal()` on stubbed PHP core, SPL (`ArrayObject`, `SplFixedArray`, `WeakMap`), native functions (`array_map`, `usort`, `array_push`), and loaded C extensions (`ext-json`, `ext-pdo`, `ext-redis`), and wraps matching call sites automatically while leaving unstubbed calls at native C speed. See [Native PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs).

### Won't adding types to Laravel properties like `protected list<string> $fillable` cause a PHP fatal error?

No. `HierarchySymbolScanner` inspects ancestor classes and traits across `ClassLoader::getRegisteredLoaders()`, `spl_autoload_functions()`, and Reflection, even inside `vendor/` and even when Composer's `ClassLoader` is wrapped (like Symfony `DebugClassLoader`). When a property overrides an untyped parent property such as `Model::$fillable` or `Model::$casts` (including inside multi-property declarations like `$custom = [], $fillable = []`), `.tphp` strips the native PHP hint automatically and emits `/** @var list<string> */ protected $fillable = ...;`, keeping PHP, TypePHP, PHPStan, and Psalm happy.

Two PHP rules still apply: you cannot add `readonly` or asymmetric visibility (`private(set)`) when overriding an untyped parent property, and standalone traits meant to override untyped parent properties should use `/** @var ... */` without a native type. See [Property Variance & Override Compatibility](/lang/docs/syntax/properties-hooks-and-constants#property-variance-override-compatibility).

---

## Autoloading, Builds & Tooling

### How do `pest --parallel` and `paratest` discover `*Test.tphp` files?

`Lang::resolveBootMode($argv)` switches automatically into **`preprocessor`** mode on parallel coordinator parent processes (enabling `TphpAutoloader` + Phase 1 `.tphp` transpilation with TypePHP `enabled => false`). Worker processes detect `TEST_TOKEN` / `PARATEST` / `PEST_PARALLEL_WORKER_ID` and run in **`full`** mode with isolated audit report shards.

### Should I set `out_dir` to `'dist'` or `null`?

* **`'dist'` (default):** Writes an isolated AOT build tree without cluttering `src/` or leaving stale side-by-side `.php` files that silently shadow `.tphp` edits in local dev. Emits `dist/autoload.php`, which integrates directly into Composer's `ClassLoader` via `tphp_autoload.php`.
* **`null` (or `--side-by-side`):** Compiles `.php` files next to each `.tphp` file. Ideal for Packagist library releases so consumers can autoload directly without `tphp_autoload.php`. Remember to run `tphp clean --side-by-side` before resuming JIT dev locally.

### Why did `tphp build` warn `autoload_bridge_not_registered`?

When `out_dir` is `'dist'` and your project defines classes (or `lang.files`), `tphp build` persists the compiled classmap into `dist/autoload.php`. If `composer.json` does not register `tphp_autoload.php` under `"autoload.files"` (or map `'dist/'` under `"autoload.psr-4"`), production without `typephp/lang` will not load `dist/autoload.php`. Run `vendor/bin/tphp build --init-bridge` (then `composer dump-autoload`) to scaffold and register `tphp_autoload.php` automatically. *(Procedural script-only projects with zero classes and empty `lang.files` do not emit this warning.)*

### Does `tphp build` or `dist/autoload.php` scan files at runtime in production?

No. `dist/autoload.php` persists the static classmap and `require_once` statements at build time and injects them directly into Composer's `ClassLoader::addClassMap()`, supporting `$loader->findFile()`, `--optimize-autoloader`, `--classmap-authoritative`, and `--apcu-autoloader` with zero runtime directory scanning or tokenizing.

### Why isn't `tphp` globally available inside Docker or after `composer require --dev typephp/lang`?

Composer runs `post-autoload-dump` scripts only on the **root** `composer.json`, never on dependencies, and `ShimInstaller` only installs inside writable user `$HOME` directories (such as `~/.local/bin`), which standard Docker `PATH`s exclude. After installing as a dev dependency locally, run **`vendor/bin/tphp shim:install`** once for short global `tphp` commands (and `tphp shim:uninstall` to remove them). In Dockerfiles and CI scripts, always invoke **`vendor/bin/tphp`**.

### Does editing `'lang'` in `typephp.php` invalidate TypePHP's runtime cache?

No. The `'lang'` section is excluded from TypePHP's JIT transform cache fingerprint. Meanwhile, upgrading `typephp/lang` bumps `Transpiler::CACHE_VERSION`, which automatically invalidates TypePHP's JIT transform cache, `tphp build`'s incremental build manifest (`.tphp-build-manifest.json` in `out_dir`, or `<tmp>/tphp-build-<hash>.json` for `--side-by-side`), and `tphp check`'s shadow/result manifest even when source file `mtime`s have not changed. Pass `--no-incremental` to `tphp build` if you want a stateless one-shot build without a manifest.

### Does `tphp fmt` reformat vendor extensions or broken files?

No. `FmtCommand` passes `includeExtensions: false` so third-party extension `lang.paths` are never touched, and `Formatter` returns input unchanged (and `[]` LSP edits) if delimiters are unbalanced, if an interpolated string/heredoc is unclosed, if the file is a mixed HTML template, if tolerant `.tphp` transpilation reports any error, or if `nikic/php-parser` detects a plain PHP syntax error.

### How do I opt out of the global `tphp` shim or auto-downloading `phpantom_lsp`?

* **Skip global `tphp` / `tphp.bat` shim on Composer dump:** Set `TPHP_NO_SHIM=1` (or remove existing global shims with `tphp shim:uninstall`).
* **Skip automatic `phpantom_lsp` download on first `tphp lsp` run:** Set `TPHP_NO_AUTO_DOWNLOAD=1` or pass `--no-auto-install` (and point to a binary with `--backend=cmd` or `TPHP_LSP_BACKEND`).

### Why don't I see static type-mismatch errors in VS Code or PhpStorm?

`typephp/lang` is runtime-first, so `DiagnosticFilter` intentionally suppresses static type-mismatch noise. In your editor you get:
* **Red errors:** Exact-range `.tphp` structural errors (`duplicate_template_parameter`, `duplicate_type_alias`, `cyclic_type_alias`, syntax/lowering errors, all also enforced as `TranspileError` on `tphp run` / `tphp build`), PHP syntax errors, missing arguments (`argument_count_mismatch`), and unknown named arguments (`unknown_named_argument`).
* **Yellow warnings:** `GenericArityChecker` (including static class-template bindings, conservative instance-method checks, and `vendor/composer/installed.json`), `UnusedTemplateChecker`, `TphpStructureChecker` (`shadowed_template_parameter`, `unknown_imported_type_alias`), and undefined variables/classes/functions/members (suppressing false positives on in-scope aliases and TypePHP refinements).

`F2` Rename (`textDocument/prepareRename` & `textDocument/rename`) is enabled whenever the upstream LSP supports `renameProvider`, while live static type inference runs via `vendor/bin/tphp check`.

### Can I use `.tphp` with erased generics only (zero runtime overhead)?

Yes. Even with `'enabled' => false` in `typephp.php` (and both `typephp/lang` and `typephp/typephp` in `require-dev`), Phase 1 still lowers `.tphp` to valid PHP 8.3+ native hints and standard PHPDoc annotations:

* **Static-only (erased):** `'enabled' => false` + `vendor/bin/tphp check` in CI gives PHPStan- or Psalm-checked erased generics with zero runtime cost.
* **Hybrid:** `'enabled' => true` in dev/tests + `tphp check` in CI, with both packages in `require-dev` so production executes native PHP 8.3+ hints only.
* **Full (static + runtime):** `tphp check` in CI + `typephp/typephp` in `require` for live `\WeakMap` reified generics, refinements, shapes, `out` params, and `mutates` typestates in production.

*(Note: `mutates` emits `@phpstan-self-out` everywhere so both PHPStan and Psalm track typestate transitions on the call target variable, and `@param-out` works natively. Only `@template-bind` call-site overrides and cross-alias heap mutations remain runtime-only.)*

### How do I run PHPStan, Psalm, or Mago on `.tphp` files?

Use **`vendor/bin/tphp check`** (ships with first-class **`PhpStanAdapter`** and **`PsalmAdapter`**; `MagoAdapter` is planned on the roadmap and plugs into the same `AnalyzerAdapter` interface):

```bash
vendor/bin/tphp check                    # Auto-detects PHPStan or Psalm (or uses lang.check.tool)
vendor/bin/tphp check --tool=psalm       # Run Psalm explicitly
vendor/bin/tphp check --format=json      # Normalized JSON output
vendor/bin/tphp check --format=github    # GitHub Actions PR annotations (silent when clean)
vendor/bin/tphp check --no-cache         # Bypass whole-workspace result cache
vendor/bin/tphp check --no-progress      # Disable transient stderr progress bar
```

In `'auto'` mode, `tphp check` checks **PHPStan → Psalm** for a matching config file + installed binary, then falls back to the first installed binary, so projects with only Psalm installed or only `psalm.xml` select **Psalm** automatically, while projects with both installed and configured (or neither configured) default to **PHPStan**. Pin a project default via `'lang' => ['check' => ['tool' => 'psalm']]` in `typephp.php` (always overridden by `--tool`).

Because default runtime and AOT `tphp build` output squishes multiple `@tags` onto one line to keep 1-to-1 line numbers (which line-oriented PHPDoc parsers do not split), `tphp check` compiles `.tphp` files with `lspMode: true` multi-line PHPDocs into an isolated `<tmp>/tphp-check-<hash>` directory, copies configs/baselines/stubs (rewriting `.tphp` → `.php` on shadow copies only in both NEON and XML), mirrors Symfony container XMLs and explicitly targeted `var/`/`build/`/`dist/` subtrees, analyzes `.tphp` and plain `.php` files together (inheriting Larastan, `phpstan-symfony`, `phpstan-doctrine`, `psalm/plugin-symfony`, Valinor, taint analysis, etc.), and remaps every finding back to clickable `file.tphp:line[:col]` locations via `SourceMap`.

If a required config file is missing (for PHPStan: no `phpstan.neon*` and no explicit CLI paths; for Psalm: no `psalm.xml*`, which Psalm always requires), `tphp check` fails fast with an actionable setup hint instead of silently running at level `0`.

### Why did Psalm 7 report dozens of `Tainted*` errors on a CLI tool or build script?

Psalm 7 enables **security taint analysis by default** (`runTaintAnalysis="true"`). For web apps written in `.tphp`, this gives you SQLi/XSS/SSRF/file-taint checks mapped directly to `.tphp:line:col` for free. For CLI tools, compilers, or LSP servers that intentionally read paths and commands from `$argv`, `getenv()`, or `STDIN`, add **`runTaintAnalysis="false"`** to `<psalm>` in `psalm.xml` (or pass `tphp check --tool=psalm -- --no-taint-analysis`).

### Is `tphp check` fast on repeated runs (especially with Psalm 7)?

Yes. `tphp check` persists a **sound whole-workspace result cache** inside `<tmp>/tphp-check-<hash>/.tphp-check-manifest.json` keyed by content hashes of all `.tphp`, `.php`, stub, config, baseline, and Composer metadata files plus binary/PHP version and CLI flags. Unchanged re-runs replay cached diagnostics in **~30–50ms** without spawning the analyzer (especially helpful with Psalm 7, which disabled `--diff` mode), while still preserving each analyzer's own relative cache directory (`cacheDirectory` / `tmpDir`) across shadow pruning so changed runs stay warm. Pass `--no-cache` to bypass result caching or `--fresh` to rebuild from scratch.

Note that plain `.php` and `.tphp` files are analyzed equally, while `@template-bind`, inline unassigned `new Box<T>()`, and persistent typed-local reassignments remain runtime-only under PHPStan and Psalm; see [Static Analyzer Limitations & Workarounds](/lang/docs/toolchain/static-analysis#static-analyzer-limitations-workarounds-phpstan-psalm).

You can also invoke `vendor/bin/tphp check` from CI or a `lang.hooks.after_build` handler (`AfterBuildHook`). See [Static Analysis (`tphp check`)](/lang/docs/toolchain/static-analysis).

### Where do `tphp lsp` and `tphp check` store temporary files, and how do I clean them?

They maintain separate persistent scratch workspaces in your OS temp directory (`<tmp>/tphp-lsp-<hash>` and `<tmp>/tphp-check-<hash>`), linking `vendor/` via symlinks or Windows NTFS junctions for fast incremental checks and auto-refreshing via `.tphp-version` whenever `Transpiler::CACHE_VERSION` bumps on upgrade. `tphp check` also stores its `.tphp-check-manifest.json` whole-workspace result cache there and preserves relative analyzer cache directories (`cacheDirectory` in `psalm.xml`, `tmpDir` in `phpstan.neon`) across orphan pruning.

To remove them safely without ever recursing into real `vendor/` directories:

```bash
vendor/bin/tphp clean --shadow        # Current project's shadow workspaces
vendor/bin/tphp clean --shadow --all  # All managed shadow workspaces in temp
```
