---
title: "Static Analysis (tphp check: PHPStan & Psalm)"
description: "Run PHPStan (with optional typephp/phpstan parity) or Psalm on .tphp and .php files together via tphp check with automatic analyzer discovery, lang.check.tool config, whole-workspace result caching, expanded multi-line PHPDocs, native .tphp NEON/XML baseline rewriting, and clickable file.tphp:line[:col] diagnostics."
---

# Static Analysis (`tphp check`)

`tphp check` runs real static analysis (**PHPStan** and **Psalm**; Mago planned) across both `.tphp` and plain `.php` files **without giving up exact 1-to-1 line numbers** in JIT runtime execution or `tphp build` output.

Because it delegates straight to your installed analyzer, it inherits your existing ecosystem immediately: **Larastan**, **`phpstan-symfony`**, **`phpstan-doctrine`**, **`phpstan-phpunit`**, **`psalm/plugin-symfony`**, **`psalm/plugin-laravel`**, **`ValinorPsalmPlugin`**, strict rules, taint analysis, and native `.tphp` baselines (`phpstan-baseline.neon` / `psalm-baseline.xml`).

::: tip Full TypePHP Parity on PHPStan with `typephp/phpstan`
By default, plain PHPStan and Psalm ignore TypePHP-specific annotations like `@template-bind` and inline `@var` on unassigned `new`, and treat local `@var` tags as one-shot casts. Install the standalone **[`typephp/phpstan`](https://packagist.org/packages/typephp/phpstan)** extension (`composer require --dev typephp/phpstan`) to enforce those contracts statically inside PHPStan—with **zero runtime dependency** on `typephp/typephp`. A companion **Psalm plugin** for equivalent TypePHP parity is planned. See [PHPStan Extension (`typephp/phpstan`)](#phpstan-extension-typephp-phpstan) below.
:::

## Quick Start

```bash
vendor/bin/tphp check                            # Auto-detects PHPStan / Psalm (or uses lang.check.tool)
vendor/bin/tphp check --tool=phpstan             # Explicit PHPStan run
vendor/bin/tphp check --tool=psalm               # Explicit Psalm run
vendor/bin/tphp check app/ src/Box.tphp          # Check specific paths (.tphp mapped automatically)
vendor/bin/tphp check --format=json              # Machine-readable JSON output
vendor/bin/tphp check --format=github            # GitHub Actions PR annotations (CI)
vendor/bin/tphp check --no-cache                 # Bypass whole-workspace result cache
vendor/bin/tphp check --no-progress              # Disable transient stderr progress bar/spinner
vendor/bin/tphp check --fresh                    # Rebuild the shadow workspace from scratch
vendor/bin/tphp check --shadow-dir=/tmp/tphp-sa  # Custom scratch directory
vendor/bin/tphp check app -- --level=max         # Forward raw PHPStan flags after `--`
vendor/bin/tphp check --tool=psalm -- --show-info=true  # Forward raw Psalm flags after `--`
```

::: info Analyzes Plain `.php` and `.tphp` Files Equally
`tphp check` is not limited to `.tphp` files. Plain `.php` files are mirrored into the same shadow workspace and analyzed side by side with `.tphp` files in one unified pass, including cross-file calls in both directions (`.php` ↔ `.tphp`). Diagnostics in plain `.php` files are reported under their original relative `.php` paths untouched.
:::

::: tip Zero Silent Level-`0` Runs
If no static analyzer is installed, or if a required config file is missing (for PHPStan: no `phpstan.neon*`/`--configuration` and no explicit CLI paths; for Psalm: no `psalm.xml*`/`--config`, which Psalm always requires), `tphp check` fails fast **before** creating a shadow directory with an actionable install or setup hint rather than silently passing.
:::

## PHPStan Extension (`typephp/phpstan`)

For the closest possible match between `tphp check --tool=phpstan` and TypePHP's runtime semantics—or when using TypePHP PHPDoc annotations in a plain `.php` codebase—install **`typephp/phpstan`** alongside PHPStan (`PHP ^8.1`, `PHPStan ^2.4.1`, no runtime dependency on `typephp/typephp`):

```bash
composer require --dev typephp/phpstan
```

If you use [`phpstan/extension-installer`](https://github.com/phpstan/extension-installer), `extension.neon` is registered automatically. Otherwise, include it in your `phpstan.neon`:

```neon
includes:
    - vendor/typephp/phpstan/extension.neon
```

*(A companion **Psalm plugin** bringing the same TypePHP parity to Psalm is planned.)*

### What `typephp/phpstan` Adds

Built strictly on PHPStan's `@api` extension points, it enforces:

* **Direct `@var` on generic `new` (`annotatedNew`)**: Pre-binds inline, argument, array-item, match-arm, return, property/offset-assign, chained root `new` (including PHP 8.4 `new Box()->...`), and local-assignment `@var` types *before* validating constructor arguments. Supports interface/parent reverse-projection and `new static()`.
* **`@template-bind <...>` on calls (`templateBind`)**: Enforces explicit template bindings across function, method, nullsafe, and static calls (including `*` wildcards, locked omitted trailing defaults, upper/F-bounds, cross-template bounds, and closure parameter narrowing for `FuncCall`, `MethodCall`, and `StaticCall`). Rejects `@template-bind` on `new` with a `/** @var Class<...> */` suggestion.
* **Single-argument key-value shorthand (`singleArgKeyValueShorthand`)**: Expands `Map<V>` → `Map<DefaultKey, V>` across all PHPDoc positions for 2-template key-value generics.
* **Return-only `@template` declarations (`allowReturnOnlyTemplates`)**: Suppresses `method.templateTypeNotInParameter` and `function.templateTypeNotInParameter` for factory methods bound via `@template-bind`.
* **Strict first-argument template inference (`strictTemplateInference`)**: Matches TypePHP's non-widening semantics for unbounded/F-bounded function & method templates and class-level `__construct` templates.
* **Persistent `@var` enforcement (`persistentVar`)**: Enforces local `@var` contracts across reassignments, compound ops, inc/dec, destructuring, array/list/shape/object-shape writes & `unset()`, by-reference variable/property/element aliases, `foreach ($items as &$item)`, and userland by-reference `@param-out` calls.

### Feature Flags

All features are enabled by default except `respectTypePhpIgnore` (kept `false` so runtime-ignored hot paths can still be checked statically). Override any flag in your `phpstan.neon`:

```neon
parameters:
    typephp:
        annotatedNew: true
        templateBind: true
        singleArgKeyValueShorthand: true
        allowReturnOnlyTemplates: true
        strictTemplateInference: true
        persistentVar: true
        respectTypePhpIgnore: false
```

## Analyzer Selection & Auto-Discovery Hierarchy

You can leave analyzer selection automatic or pin a default in `typephp.php`:

```php
// typephp.php
return [
    // ...
    'lang' => [
        'paths' => ['src/**', 'app/**'],
        'out_dir' => 'dist',
        'check' => [
            'tool' => 'auto', // 'auto' (default) | 'phpstan' | 'psalm'
        ],
    ],
];
```

### Resolution Precedence

1. **CLI flag (`--tool=<phpstan|psalm|auto>`):** highest priority; overrides `typephp.php` (including `--tool=auto` to temporarily override a pinned project tool).
2. **`typephp.php` (`lang.check.tool`):** the project default when `--tool` is omitted. Extensions registered in `extensions` cannot override `lang.check`.
3. **Default (`'auto'`):** discovers the active analyzer using the two-pass hierarchy below.

### Auto-Discovery Order (`'auto'`)

Registered adapter priority is **PHPStan → Psalm**:

1. **Pass 1: Matching config + installed binary:** Checks each adapter in priority order for both a project config file (or matching pass-through flag) and an installed binary:
   * **PHPStan:** `phpstan.neon`, `phpstan.neon.dist`, `phpstan.dist.neon`, `--configuration`, or `-c` (non-`.xml`) + `vendor/phpstan/phpstan/phpstan[.phar]`, `vendor/bin/phpstan`, or `PATH`.
   * **Psalm:** `psalm.xml`, `psalm.xml.dist`, `psalm.dist.xml`, `--config`, or `-c` (non-`.neon`) + `vendor/vimeo/psalm/psalm`, `vendor/psalm/phar/psalm.phar`, `vendor/bin/psalm[.phar]`, or `PATH`.
2. **Pass 2: Installed binary only (no config found):** Picks the first installed binary in priority order (**PHPStan → Psalm**).
3. **None installed:** Fails fast with install hints for both `composer require --dev phpstan/phpstan` and `composer require --dev vimeo/psalm`.

| Installed Binaries | Project Configs Present | `lang.check.tool` | Selected Tool |
| :--- | :--- | :--- | :--- |
| Only Psalm | `psalm.xml` *(or none)* | `'auto'` | **psalm** *(fails fast with `psalm --init` hint if no `psalm.xml`)* |
| Only PHPStan | `phpstan.neon` *(or none)* | `'auto'` | **phpstan** |
| Both PHPStan & Psalm | Both `phpstan.neon` & `psalm.xml` | `'auto'` | **phpstan** |
| Both PHPStan & Psalm | Neither config | `'auto'` | **phpstan** |
| Both PHPStan & Psalm | Only `psalm.xml` | `'auto'` | **psalm** |
| Both PHPStan & Psalm | Both configs | `'psalm'` | **psalm** *(CLI `--tool=phpstan` still overrides)* |

> **Shared `-c` flag disambiguation:** When using `--tool=auto`, `tphp check -- -c psalm.xml` routes to Psalm (`.xml` / `.xml.dist`), while `tphp check -- -c phpstan.neon` routes to PHPStan (`.neon` / `.neon.dist`).

## Three Enforcement Modes (One `.tphp` Codebase)

Because Phase 1 always lowers `.tphp` to valid PHP 8.3+ native hints + standard PHPDocs, you control how much happens statically vs. at runtime:

| Mode | `typephp.php` | `composer.json` | Runtime Cost | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Static-only (erased generics)** | `'enabled' => false` | `typephp/lang` + `typephp/typephp` *(+ optional `typephp/phpstan`)* in `require-dev` | **Zero** (native PHP 8.3+ hints only) | TypeScript-style workflows relying entirely on PHPStan or Psalm in CI/dev |
| **Hybrid (recommended default)** | `'enabled' => true` in dev/tests | `typephp/lang` + `typephp/typephp` *(+ optional `typephp/phpstan`)* in `require-dev` | **Zero in prod** (AOT-compiled plain PHP) | Catching dynamic JSON/DB/API bugs in dev/tests while shipping zero-overhead prod PHP |
| **Full (static + runtime reified)** | `'enabled' => true` | `typephp/lang` *(+ optional `typephp/phpstan`)* in `require-dev`, `typephp/typephp` in `require` | Active `\WeakMap` & PHPDoc guards | Strict live runtime enforcement (`throw` or `report` audit mode) in production |

## CLI Flags

| Flag | Behavior |
| :--- | :--- |
| **`--tool=auto\|phpstan\|psalm`** | Select the analyzer (overrides `lang.check.tool` in `typephp.php`). |
| **`--format=text\|json\|github`** | `text` (default): grouped per-file cards with clickable `file.tphp:line[:col]` links, resolved `Paths`, and duration. `json`: `{ tool, ok, diagnostics[, error] }`. `github`: GitHub Actions `::error` / `::warning` annotations (empty output when clean). |
| **`--no-cache`** | Bypass the whole-workspace result cache and re-run the analyzer while keeping the incremental shadow workspace warm. |
| **`--no-progress`** | Disables the live `stderr` progress bar and spinner. Auto-disabled on `--format=json\|github`, `CI=1`, `TERM=dumb`, non-TTY pipes, and non-VT100 Windows consoles. |
| **`--shadow-dir=dir`** | Override the isolated scratch directory (defaults to `<tmp>/tphp-check-<hash>`, separate from `tphp lsp`'s `tphp-lsp-<hash>`). |
| **`--fresh`** | Safely deletes and rebuilds the shadow workspace (preserving symlinked/NTFS-junction `vendor/` targets) before syncing, clearing both shadow files and cached results. |
| **`[paths...]`** | Optional explicit files/directories (`.tphp` paths map automatically to shadow `.php` files). Non-existent targets fail fast before syncing. |
| **`-- <extra-args>`** | Forwarded verbatim to the analyzer (for example, `-- --level=8 --memory-limit=1G` for PHPStan, or `-- --show-info=true --no-taint-analysis` for Psalm). |

## Why `tphp check` Exists (vs. Running Analyzers Directly on `dist/`)

To preserve exact 1-to-1 line numbers with `.tphp` sources, runtime (JIT) and AOT (`tphp build`) output squishes multiple PHPDoc tags onto a single line:

```php
// Default runtime / AOT output (1:1 lines, NOT split by line-oriented PHPDoc parsers):
/** @template T @param T $x @return T */ function id(mixed $x): mixed
```

Line-oriented static analyzers (PHPStan, Psalm, Mago) treat everything after the first `@tag` on a single line as description text. **`tphp check`** solves this automatically without sacrificing 1-to-1 lines anywhere else:

1. Mirrors `composer.json`, `composer.lock`, `vendor/` (symlink or unprivileged Windows NTFS junction), handwritten `.php` files, `*.stub` / `*.phpstub` / `*.stubphp` files, analyzer configs/baselines, and **`lspMode: true` expanded multi-line PHPDocs** into `<tmp>/tphp-check-<hash>`.
2. Emits a prepended `.tphp-check-autoload.php` classmap (automatically loaded by `src/bootstrap.php` in `'skip'` mode via `TPHP_CHECK_AUTOLOAD`) so framework plugins like **Larastan**, **`phpstan-symfony`**, and **`psalm/plugin-symfony`** can boot `.tphp` providers/kernels cleanly even when Composer holds a stale optimized classmap.
3. Skips `.git`, `vendor`, `node_modules`, cache folders, and default soft-skipped dirs (`build/`, `dist/`, project-root `storage/`, `var/`, `cache/`), while **selectively mirroring** any subtree explicitly targeted by `psalm.xml`, `phpstan.neon`, or CLI paths (e.g., `var/psalm/src`) without crawling unrelated siblings like `var/cache/`.
4. Preserves configured relative analyzer cache directories (`cacheDirectory` in `psalm.xml`, `parameters.tmpDir` in `phpstan.neon`, plus `.psalm-cache`/`.psalm.cache`/`.phpstan-cache`/`.phpstan.cache`) across shadow orphan pruning so the analyzer's own AST/symbol cache stays warm.
5. Tracks `.tphp-version` (`Transpiler::CACHE_VERSION`) and uses `HierarchySymbolScanner::extractFileRelations()` for **transitive ancestor invalidation** whenever `.tphp` or `.php` parent classes change.
6. Fails immediately on `TranspileError`s inside checked `.tphp` files with exact line/column locations rather than passing broken PHP to the analyzer.
7. Lazily computes `SourceMap` **only for `.tphp` files with diagnostics**, mapping both line-only diagnostics (PHPStan) and line + column diagnostics (Psalm) back to exact clickable `.tphp:line[:col]` locations, including hoisted `@template`, `@param`, `@return`, `@var`, `@phpstan-type`, `@phpstan-self-out` (`mutates`), and relocated primary constructor parameters / `extends Parent(...)` arguments. In `lspMode: true`, statement-level generic or rich closure/arrow assignments also receive a synthesized `@var \Closure<...>(...): ... $var` annotation (excluding `out` and by-reference parameters), with PHPStan's `varTag.nativeType` false positives automatically filtered via `TranspileResult::$syntheticClosureVarOffsets`.
8. Scrubs temporary shadow directory prefixes (including Windows mixed slashes/casing and `\\?\` verbatim paths) from raw analyzer errors.

### Whole-Workspace Result Cache (`ShadowManifest`)

`tphp check` stores both incremental `.tphp` sync metadata and a **sound whole-workspace result cache** inside `<shadowRoot>/.tphp-check-manifest.json` (schema v2).

* **Instant unchanged re-runs (~30–50ms):** When no workspace inputs have changed since the previous run, especially noticeable with **Psalm 7**, which disabled its built-in `--diff` mode and otherwise re-analyzes every file on each run, `tphp check` replays the cached remapped diagnostics without spawning the analyzer.
* **What invalidates the cache:** Any content change (including older-mtime `git checkout` rollbacks and same-second same-length edits) in any `.tphp`, `.php`, `.stub`/`.phpstub`/`.stubphp`, config, or baseline file; changes to `composer.json`, `composer.lock`, `typephp.php`, or `vendor/composer/{installed.json,autoload_*.php}`; analyzer binary updates; PHP version changes; `Transpiler::CACHE_VERSION` bumps; or different target paths / CLI flags.
* **Multi-tool coexistence:** Keeps up to 8 recent invocation entries keyed by `(tool, paths, extra_args)`, so alternating between `tphp check --tool=phpstan` and `tphp check --tool=psalm` keeps warm hits for both.
* **Automatic bypass:** Never reads or writes result cache entries for crashed runs (`ok: false`) or side-effect / debug flags (`--no-cache`, `--fresh`, `--generate-baseline`, `-b`, `--clear-result-cache`, `--set-baseline`, `--update-baseline`, `--remove-unused-baseline`, `--alter`, `--init`, `--clear-cache`, `--consolidate-cache`, `--report`, `--debug*`, `--profile`, `--record-references`, `--overlay`).

## Configuration & Native `.tphp` Baselines (PHPStan & Psalm)

Write your config and baseline files using normal `.tphp` paths: **`tphp check` never modifies your real config files on disk**.

### PHPStan (`phpstan.neon` & `phpstan-baseline.neon`)

```neon
includes:
    - vendor/typephp/phpstan/extension.neon # Optional: full TypePHP static parity
    - phpstan-baseline.neon

parameters:
    level: max
    paths:
        - src
        - app
```

*(If `phpstan/extension-installer` is installed, you can omit the `vendor/typephp/phpstan/extension.neon` include line.)*

When copying `*.neon` / `*.neon.dist` files into the shadow workspace, `PhpStanAdapter` automatically rewrites `.tphp` → `.php` on shadow copies inside:

* `path:` (e.g. `ignoreErrors` / baseline entries)
* `paths:` (both block lists and inline `[...]` lists)
* `excludePaths:` (`analyse:` and `analyseAndScan:`)
* `scanFiles:`
* `bootstrapFiles:`

Comments, `message:` regex patterns, `fileExtensions`, and unrelated keys remain untouched. `PhpStanAdapter` also preserves relative `parameters.tmpDir` across shadow pruning, mirrors `parameters.symfony.containerXmlPath` when present, and resolves `parameters.paths` across `--configuration` / `-c`, `includes:` (skipping `vendor/`), and `paths!:` overrides for the `Paths` header.

### Psalm (`psalm.xml` & `psalm-baseline.xml`)

```xml
<?xml version="1.0"?>
<psalm
    errorLevel="1"
    resolveFromConfigFile="true"
    errorBaseline="psalm-baseline.xml"
    xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns="https://getpsalm.org/schema/config"
    xsi:schemaLocation="https://getpsalm.org/schema/config vendor/vimeo/psalm/config.xsd"
>
    <projectFiles>
        <directory name="src"/>
        <ignoreFiles>
            <directory name="vendor"/>
        </ignoreFiles>
    </projectFiles>
</psalm>
```

`PsalmAdapter` uses a pure character-level XML scanner (zero regexes) to handle Psalm projects seamlessly:

* **Non-destructive `.tphp` → `.php` XML rewriting:** Rewrites `.tphp` suffixes on shadow copies inside `<file name="...">` (`<projectFiles>`, `<ignoreFiles>`, `<issueHandlers>`, `<taintAnalysis>`), `<file src="...">` (`psalm-baseline.xml`), and `<psalm autoloader="...">` while leaving XML comments, `<![CDATA[...]]>` baseline code snippets, quotes, indentation, and LF/CRLF line endings byte-for-byte intact.
* **Automatic file & directory mirroring:** Mirrors custom `--config` / `-c` files, `errorBaseline` / `--use-baseline` XML files, `<stubs>` entries (`.stub`, `.phpstub`, `.stubphp`), custom `autoloader` files, empty directories referenced in `<projectFiles>` / `<ignoreFiles>` / `<issueHandlers>`, and Symfony's compiled container XML (`<containerXml>` or default `var/cache/dev/App_KernelDevDebugContainer.xml` when `Psalm\SymfonyPsalmPlugin\Plugin` is enabled).
* **Severities & exit codes:** Psalm `error` issues map to `severity: 'error'` (exit code `1`); Psalm `info` issues (e.g. `-- --show-info=true`) map to `severity: 'warning'` and return exit code `0` when no `error`-severity issues exist.
* **Psalm 7 taint analysis:** Psalm 7 enables security taint analysis by default (`runTaintAnalysis="true"`), which works automatically on `.tphp` web applications with exact `file.tphp:line:col` reporting. For CLI tools or build utilities that intentionally read file paths from `$argv`/env/STDIN, set `runTaintAnalysis="false"` on `<psalm>` (or pass `-- --no-taint-analysis`).
* **Psalm `disableVarParsing="true"`:** Still parses `@var` on class properties (as well as `@param`, `@return`, `@template`, `@phpstan-type`, and `@phpstan-self-out`), while ignoring inline local `@var` tags on variable assignments.

## Static vs. Runtime Feature Parity

| `.tphp` Feature | Emitted PHPDoc Tag / Hint | Plain PHPStan & Psalm | PHPStan + [`typephp/phpstan`](https://packagist.org/packages/typephp/phpstan) | `typephp/typephp` (Runtime) |
| :--- | :--- | :---: | :---: | :---: |
| **Generics, bounds, defaults, variance** | `@template*`, `@extends`, `@implements`, `@use` | Checked | Checked *(strict non-widening first-arg inference)* | Reified (`\WeakMap`) |
| **Scalar refinements & ranges** | `positive-int`, `non-empty-string`, `int<1, 10>`, etc. | Checked | Checked | Enforced |
| **Array shapes & callables** | `array{...}`, `\Closure(...): ...`, `callable(...)` | Checked | Checked | Enforced |
| **Type aliases & imports** | `@phpstan-type`, `@phpstan-import-type` | Checked *(supported by both PHPStan & Psalm)* | Checked | Enforced |
| **Out parameters (`out Type &$v`)** | `@param-out` (`mixed &$v`) | Checked | Checked *(incl. persistent `@var`, aliases, `foreach (&$v)`, & properties)* | Enforced |
| **Typestates (`mutates`)** | `@phpstan-self-out` | Checked on the call target variable *(supported by both PHPStan & Psalm)* | Checked on the call target variable | Enforced across **all shared aliases** in RAM |
| **Typed local variables (`Type $x = ...;`)** | `/** @var Type $x */ $x = ...;` | One-shot assertion/narrowing at the assignment site only *(ignored if Psalm `disableVarParsing="true"`)* | **Persistent contract** across reassignment, compound ops, inc/dec, destructuring, dim/shape writes, `unset()`, ref aliases, & `foreach (&$item)` | Persistent contract across reassignment, compound ops, and destructuring |
| **Assigned generic `new` (`$b = new Box<T>()`)** | `/** @var Box<T> $b */ $b = new Box();` | Recognized on `$b` as an inline `@var` tag *(unless Psalm `disableVarParsing="true"`)* | **Prebound before `__construct()`** (validates constructor args) | Prebound before `__construct()` executes |
| **Unassigned / inline generic `new` (`foo(new Box<T>())`)** | `/** @var Box<T> */ new Box()` | **Ignored** (both analyzers only read `@var` on assignments/properties/standalone vars) | **Enforced** (inline, args, array items, match arms, returns, chained `new`) | Prebound before `__construct()` executes |
| **Call-site binding (`fn<T>()`, `$o->m<T>()`, FCCs)** | `/** @template-bind <T> */` | **Ignored** (falls back to normal argument/context inference) | **Enforced** (incl. `*` wildcards, locked defaults, bounds, & closure params) | Enforced explicitly (incl. wildcard `*` slots) |
| **Single-arg key-value shorthand (`Map<V>`)** | `Map<V>` | Not expanded | **Expanded** to `Map<DefaultKey, V>` | Expanded |
| **Primary constructors (`class User(public Type $x) extends Base($x) {}`)** | Relocated multi-line `public function __construct(...)` + `@param` | Checked (mapped back to the `.tphp` class header via `SourceMap`) | Checked (mapped back via `SourceMap`) | Enforced |
| **Assigned generic/rich closures & arrows (`$fn = fn<T>(T $x): T => $x;`)** | Synthesized `@var \Closure<...>(...): ... $fn` in `lspMode` | Checked (`ShadowChecker` auto-suppresses PHPStan `varTag.nativeType` on synthetic narrowed-param tags) | Checked | Enforced |

*(A companion **Psalm plugin** bringing equivalent parity to Psalm is planned.)*

## Static Analyzer Limitations & Workarounds (Plain PHPStan & Psalm)

When running **plain PHPStan** (without [`typephp/phpstan`](#phpstan-extension-typephp-phpstan)) or **Psalm** (until the planned Psalm parity plugin ships), three `.tphp` constructs behave differently statically than under TypePHP's runtime engine:

### 1. Explicit Call-Site Generics (`@template-bind`) Are Ignored

TypePHP lowers call-site bindings on functions, methods, static calls, closures, and generic first-class callables to the TypePHP-specific `@template-bind` tag:

```tphp
// .tphp
emptyBox<Dog>();
$box->map<string>($fn);
$id = id<positive-int>(...);

// Emitted PHP (expanded in tphp check)
/** @template-bind <Dog> */
emptyBox();
$box-> /** @template-bind <string> */ map($fn);
$id = (static fn (mixed ...$__tphpArgs): mixed => /** @template-bind <positive-int> */ id(...$__tphpArgs));
```

Neither plain PHPStan nor Psalm recognizes `@template-bind`, so those explicit `<...>` arguments are ignored. Both analyzers fall back strictly to normal argument/context-based generic inference (for example, `id<positive-int>(-5)` is inferred from `-5` rather than rejected against `positive-int`, and `emptyBox<Dog>()` stays unresolved unless captured into a typed variable, property, or return slot).

* **Workaround:** For PHPStan, install [`typephp/phpstan`](#phpstan-extension-typephp-phpstan). On Psalm or plain PHPStan, assign factory results to a typed local (`Box<Dog> $box = emptyBox<Dog>();`), type the enclosing function's parameter/return signature, or rely on `typephp/typephp` runtime enforcement.

### 2. Unassigned / Inline Generic `new Box<T>(...)` Annotations Are Ignored

When a generic `new` expression is **assigned straight to a variable** (`$b = new Box<int>(1);`), `.tphp` emits `/** @var Box<int> $b */ $b = new Box(1);`, which both PHPStan and Psalm understand (unless Psalm's `disableVarParsing="true"` is enabled).

However, when `new Box<T>(...)` appears **inline without a variable assignment** (function arguments, `return` statements, chained dereferences, bare `new Box<int>;`, or property defaults), `.tphp` emits an inline unnamed `@var`:

```tphp
// .tphp
consume(new Box<Dog>(new Dog()));
return new Box<positive-int>(1);
$val = new Box<int>(1)->get();

// Emitted PHP
consume(/** @var Box<Dog> */ new Box(new Dog()));
return /** @var Box<positive-int> */ new Box(1);
$val = (/** @var Box<int> */ new Box(1))->get();
```

Both plain PHPStan and Psalm only read `@var` on variable assignments, properties, and standalone variable statements, not inline on arbitrary expressions. They fall back to inferring generics purely from constructor arguments.

* **Workaround:** For PHPStan, install [`typephp/phpstan`](#phpstan-extension-typephp-phpstan). On Psalm or plain PHPStan, assign to a local variable first when static analysis needs the explicit generic argument:

```tphp
$box = new Box<Dog>(new Dog());
consume($box);
```

### 3. Typed Local Variables Are Treated as One-Shot `@var` Assertions, Not Persistent Contracts

At runtime, TypePHP treats `positive-int $x = 1;` as a persistent lexical variable contract across subsequent assignments (`$x = -5;` throws a `TypeError`).

Plain PHPStan and Psalm, however, treat the emitted `/** @var Type $x */ $x = ...;` tag as a **one-shot type assertion / narrowing cast** at that single assignment point:

```tphp
positive-int $count = getCount(); // Emits: /** @var positive-int $count */ $count = getCount();
$count = -5;                      // Accepted statically! Re-inferred as -5.
$count = 'oops';                  // Accepted until a downstream consumer expects int.
```

* For uninitialized declarations (`positive-int $count;`, emitted as `/** @var positive-int $count */ null;`), plain static analyzers do not persist the constraint onto later assignments.
* **Workaround:** For PHPStan, install [`typephp/phpstan`](#phpstan-extension-typephp-phpstan) (which enables `persistentVar: true` by default). On Psalm or plain PHPStan, use typed **parameters**, **return types**, and **class properties**, or keep `typephp/typephp` enabled in dev/tests (Hybrid / Full mode) to enforce persistent local variable contracts at runtime.

> **Known `typephp/phpstan` limitations:** PHPStan's `ParameterClosureTypeExtension` hooks are not invoked for `NullsafeMethodCall` (`$obj?->apply(fn ($x) => ...)`) or variable callable invocations (`$fn(fn ($x) => ...)`), so `@template-bind` closure parameter narrowing only applies to `FuncCall`, `MethodCall`, and `StaticCall`. PHPStan also does not parse `@template` tags attached directly to closure expressions.

## Output Formats & CI Integration

### Terminal Output (`--format=text`)

```text
  TPHP Check  phpstan · 0.42s
  Paths  src, app

  ╭─ src/Session.tphp · 1 error
  │  ✗ Parameter #1 $session expects Session<'auth'>, Session<'guest'> given.
  │    src/Session.tphp:21  [argument.type]
  ╰─

  ────────────────────────────────────────────────────────────────────
  FAIL 1 error in 1 file  (phpstan · 0.42s)
```

With Psalm, 1-based columns are also preserved (`src/Box.tphp:23:19  [InvalidArgument]`). Paths stay uninterrupted inside a single ANSI span so Ctrl+Click / Cmd+Click jumps straight to the exact line/column in VS Code, PhpStorm, Windows Terminal, iTerm2, Ghostty, and WezTerm.

### JSON Output (`--format=json`)

```json
{
    "tool": "psalm",
    "ok": false,
    "diagnostics": [
        {
            "file": "src/Box.tphp",
            "line": 23,
            "column": 19,
            "severity": "error",
            "code": "InvalidArgument",
            "source": "psalm",
            "message": "Argument 1 of takeStringBox expects Box<string>, but Box<int> provided"
        }
    ]
}
```

### GitHub Actions Workflow (`--format=github`)

```yaml
name: Static Analysis

on: [push, pull_request]

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: shivammathur/setup-php@v2
        with:
          php-version: '8.4'

      - run: composer install --no-interaction --prefer-dist

      - name: Run tphp check (auto-detects PHPStan or Psalm)
        run: vendor/bin/tphp check --format=github
```

*(Note: `Lang::resolveBootMode()` automatically enters `'skip'` mode when PHPStan or Psalm executes inside the shadow workspace, so TypePHP does not instrument the analyzer itself while still loading `TPHP_CHECK_AUTOLOAD` for framework plugins.)*

### Cleaning the Shadow Cache

`tphp check` stores its persistent scratch directory at `<tmp>/tphp-check-<hash>` (separate from `tphp lsp`'s `tphp-lsp-<hash>`). Remove both safely anytime without touching real `vendor/` directories:

```bash
vendor/bin/tphp clean --shadow        # Current project only
vendor/bin/tphp clean --shadow --all  # All managed tphp-lsp-* & tphp-check-* dirs in temp
```

## Current Limitations & Roadmap

For `.tphp`-specific semantic differences under plain PHPStan and Psalm, see [Static Analyzer Limitations & Workarounds](#static-analyzer-limitations-workarounds-plain-phpstan-psalm) above.

* **Psalm parity plugin planned:** `typephp/phpstan` brings full TypePHP static parity to PHPStan today; a dedicated **Psalm plugin** providing the same parity (`@template-bind`, inline `@var` on `new`, single-arg `Map<V>` shorthand, strict first-arg template inference, and persistent `@var`) is planned.
* **PHPStan & Psalm adapters shipped; Mago planned:** `ShadowChecker` is analyzer-agnostic via `AnalyzerAdapter` (`src/Internal/Check/AnalyzerAdapter.php`). `MagoAdapter` is on the roadmap.
* **Baseline generation flags not yet redirected:** Running `tphp check -- --generate-baseline` (PHPStan) or `tphp check --tool=psalm -- --set-baseline=psalm-baseline.xml` currently writes inside `$shadowRoot` rather than your project root.
* **Inline NEON map items:** Block-style `path:` / `paths:` / `excludePaths:` / `scanFiles:` / `bootstrapFiles:` and inline `[...]` lists rewrite `.tphp` → `.php` automatically; inline NEON map items (such as `- { message: '...', path: '...' }`) are not rewritten.
* **Editor integration:** `tphp lsp` stays intentionally fast and structural (suppressing static type-mismatch noise during typing). Run `vendor/bin/tphp check` from your terminal, task runner, or CI for full whole-program static analysis.

## Related Documentation

* CLI overview & AOT builds: [CLI, AOT Builds & Deployments](/lang/docs/toolchain/cli-and-builds)
* Formatter (`tphp fmt`): [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter)
* Editor plugins & Tier A LSP warnings: [Editor Plugins & LSP](/lang/docs/ide/lsp-and-editors)
* SourceMap relocations & `lspMode`: [Architecture & Source Maps](/lang/docs/reference/architecture-and-sourcemaps)
