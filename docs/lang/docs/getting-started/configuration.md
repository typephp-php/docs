---
title: "Configuration (typephp.php 'lang')"
description: "Configure typephp/lang under the unified 'lang' key in typephp.php: paths, exclude inheritance, isolated dist/ vs side-by-side out_dir, emit_autoload, copy_php, lang.files, check_before_build, lang.check.tool, lang.fmt, hooks, and cache versioning."
---

# Configuration

`typephp/lang` uses your existing **`typephp.php`** configuration file under the **`'lang'`** key. There is no separate `tphp.php` file to manage.

## Initializing or Appending `'lang'`

Run `tphp config:init` (or its alias `tphp init`) from your project root:

```bash
vendor/bin/tphp config:init
```

Behavior is intentionally safe and idempotent:

* **No `typephp.php` yet:** Creates a new `typephp.php` containing both TypePHP runtime settings and the `'lang'` block (`'out_dir' => 'dist'`).
* **Existing array-returning `typephp.php` without `'lang'`:** Token-safely appends only the `'lang' => [...]` section without modifying your existing options.
* **Existing `typephp.php` that already defines `'lang'`:** Leaves the file completely untouched.
* **Dynamic non-literal return expression:** Reports cleanly without rewriting the file.
* **Automatic bridge setup:** When `composer.json` exists in the project root and an isolated `out_dir` (or `lang.files`) is configured without an existing `out_dir` PSR-4 mapping, `config:init` automatically scaffolds `tphp_autoload.php` and idempotently registers it in `composer.json` `"autoload.files"` (preserving `{}` objects, indentation, and LF/CRLF line endings). Run `composer dump-autoload` once to activate the registered bridge. Pass `--no-bridge` to skip bridge creation or `--no-composer-update` to skip editing `composer.json` (and `--bridge=path` to customize the bridge location).

## Full `'lang'` Configuration Example

```php:line-numbers
<?php

declare(strict_types=1);

return [
    // Standard TypePHP runtime options...
    'enabled' => true,
    'include' => ['src/**', 'app/**', 'tests/**'],
    'exclude' => ['vendor/**', 'storage/**', 'var/**', 'cache/**'],

    // Optional: stub files for vendor overrides, PHP built-ins, and C extensions
    'stubs' => ['stubs/**'],

    'lang' => [
        // Directories or glob patterns scanned by `tphp build`, `tphp fmt`, and `tphp clean`
        'paths' => ['src/**'],

        // Optional: omit to inherit top-level 'exclude' above
        // 'exclude' => ['vendor/**', 'src/Legacy/**'],

        // 'dist' = isolated AOT output directory (default; keeps src/ clean)
        // null   = compile side-by-side `.php` next to each `.tphp` (for libraries)
        'out_dir' => 'dist',

        // Generate <out_dir>/autoload.php when out_dir is set (ignored when out_dir is null)
        'emit_autoload' => true,

        // Mirror handwritten `.php` files inside user lang.paths into out_dir (for Docker images omitting src/)
        'copy_php' => false,

        // Eager-loaded `.tphp` / `.php` files (use instead of putting raw `.tphp` in composer.json autoload.files)
        'files' => [
            // 'src/helpers.tphp',
        ],

        // Rewrite static literal require/include `.tphp` paths to `.php` during AOT builds
        'rewrite_requires' => true,

        // Run `tphp check` before every `tphp build` and abort on errors (override with --check / --no-check)
        'check_before_build' => false,

        // Optional static analysis defaults for `tphp check`
        'check' => [
            // 'auto' (default) | 'phpstan' | 'psalm'
            'tool' => 'auto',
        ],

        // Build hooks run ONLY on explicit `tphp build`, never during JIT execution
        'hooks' => [
            'after_build' => [
                // \App\Build\GenerateManifestHook::class,
                // new \App\Build\CopyAssetsHook('public'),
                // static function (array $files, ?string $outDir): void {},
            ],
        ],
    ],
];
```

For runtime enforcement options (`enabled`, `on_violation`, `array_validation`, `inline_vars`, `cache`, etc.), see the core [TypePHP Configuration Reference](/docs/getting-started/configuration). For using `'stubs'` with built-in PHP APIs and C extensions, see [Native PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs).

## Option Reference

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| **`lang.paths`** | `list<string>` | `['src/**', 'app/**']` | Source globs or paths scanned by `tphp build`, `tphp clean`, and `tphp fmt`. Missing concrete prefixes are skipped cleanly. |
| **`lang.exclude`** | `list<string>` | Inherits top-level `'exclude'` | Patterns pruned during `.tphp` scanning (such as `vendor/**` or `.git`). When omitted, inherits `typephp.php`'s top-level `'exclude'`. |
| **`lang.out_dir`** | `?string` | `'dist'` | Output target for `tphp build` and `tphp clean`. `'dist'` writes an isolated build tree; `null` writes side-by-side `.php` files. |
| **`lang.emit_autoload`** | `bool` | `true` | Generates `<out_dir>/autoload.php` idempotently whenever `out_dir !== null` (ignored for side-by-side builds). Injects compiled classes directly into Composer's `ClassLoader` with standalone fallback. |
| **`lang.copy_php`** | `bool` | `false` | Opt-in mirroring of handwritten `.php` files inside user `lang.paths` into `out_dir` (compiled `.tphp` outputs take precedence; never copies `vendor/`). |
| **`lang.files`** | `list<string>` | `[]` | Eager-loaded `.tphp` or `.php` bootstrap files loaded through `tphp_autoload.php` in dev and `<out_dir>/autoload.php` in production. |
| **`lang.rewrite_requires`** | `bool` | `true` | Rewrites static literal `require` / `include` `.tphp` paths to `.php` during AOT `tphp build` (never alters JIT `Transpiler::transpile()`). |
| **`lang.check_before_build`** | `bool` | `false` | Runs `tphp check` (honoring `lang.check.tool`) before `tphp build`, aborting with zero side effects (no `dist/` writes, bridge/composer edits, or hooks) on failure. Overridden by `--check` / `--no-check`. |
| **`lang.check.tool`** | `string` | `'auto'` | Default static analyzer for `tphp check`: `'auto'`, `'phpstan'`, or `'psalm'`. Always overridden by the CLI `--tool` flag. |
| **`lang.fmt`** | `array` | PER-CS 3.1 defaults | Optional formatter overrides (`indent_size`, `use_tabs`, `max_line_length`, `sort_imports`, `sort_methods`, `sort_properties`, `exclude`, etc.). See [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter). |
| **`lang.hooks.after_build`** | `list<class-string<AfterBuildHook>\|AfterBuildHook\|callable>` | `[]` | Post-build hooks executed only after explicit `tphp build`. Receives `(list<string> $emittedFiles, ?string $outDir)`. |

### `out_dir`: Isolated (`'dist'`, Default) vs. Side-by-Side (`null`)

* **`'dist'` (default isolated output):** Mirrors compiled `.php` files into `dist/` without cluttering `src/` or causing stale side-by-side `.php` files to shadow `.tphp` edits in local development. Add `/dist/` to `.gitignore`.
* **`null` (side-by-side `.php`):** Writes `src/Foo.php` right next to `src/Foo.tphp`. Best for Packagist libraries that want Composer's native PSR-4 and classmap loaders to work with zero bridge files when published. Remember to run `tphp clean` before resuming JIT edits in local dev.
* **Switching `out_dir` (for example `'dist'` -> `'build'`):** Re-run `vendor/bin/tphp build --init-bridge` so `tphp_autoload.php` updates to point to `build/autoload.php`.
* **Laravel directory layout:** Laravel stores application code in `app/` rather than `src/`. The default `lang.paths` (`['src/**', 'app/**']`) now covers `app/**` automatically, so Laravel users no longer need to add `'app/**'` manually.
* **Skipping hooks in CI/Docker:** Pass `--no-hooks` to `tphp build` to skip `lang.hooks.after_build`.

::: tip Out-of-Root & Extension Files in Isolated Builds
During isolated `out_dir` builds, `Builder` checks both raw and canonicalized project roots and maps out-of-root or symlinked extension files into `<out_dir>/_external/...` (neutralizing drive colons and `..` segments) so directory structure is preserved without filename collisions.
:::

### Static Analysis Default (`lang.check.tool`)

`lang.check.tool` sets the default analyzer invoked by `vendor/bin/tphp check` when `--tool` is not passed on the command line:

* **`'auto'` (default):** Checks adapters in priority order (**PHPStan → Psalm**): first matching an adapter that has both a project config file (`phpstan.neon*` / `psalm.xml*`) and an installed binary, then falling back to the first installed binary. In practice, projects with only Psalm installed or only `psalm.xml` present select **Psalm** automatically, while projects with both PHPStan and Psalm installed and configured (or neither configured) default to **PHPStan**.
* **`'phpstan'` / `'psalm'`:** Pins the project default analyzer regardless of what else is installed globally or in `vendor/`.
* **CLI override:** Passing `--tool=phpstan`, `--tool=psalm`, or `--tool=auto` always overrides `lang.check.tool`. Unknown tool names fail fast with a list of supported analyzers rather than silently falling back.

See [Static Analysis (`tphp check`)](/lang/docs/toolchain/static-analysis#analyzer-selection-auto-discovery-hierarchy) for the full discovery matrix and result caching details.

### Build Hook Validation (`hooks.after_build`)

`Build\Config::normalize()` validates `\is_string()` **before** `\is_callable()` on every entry in `hooks.after_build`:

* Strings must be valid class names implementing `TypePHP\Lang\Build\AfterBuildHook`. Global PHP function names like `'trim'` or `'strlen'` fail fast with `InvalidArgumentException` instead of slipping through as callables.
* Instances must implement `AfterBuildHook`.
* Closures and callable arrays (`callable(list<string>, ?string): void`) are accepted directly.

See [CLI Commands, AOT Builds & Hooks](/lang/docs/toolchain/cli-and-builds) for full hook examples.

## Third-Party Extension Whitelisting

Packages registered under top-level `'extensions'` in `typephp.php` can whitelist their own `'lang' => ['paths' => [...]]` alongside `'include'` and `'stubs'`.

For safety, `Build\Config::getExtensionPaths()` strictly limits extensions to `lang.paths` only. Extensions cannot override `lang.exclude`, `lang.out_dir`, `lang.emit_autoload`, `lang.copy_php`, `lang.files`, `lang.rewrite_requires`, `lang.check_before_build`, `lang.check`, `lang.fmt`, or `lang.hooks`, and specific user exclusions (like `'vendor/acme/lib/src/Skipped.tphp'`) always win over the broad default `'vendor/**'`.

See [Extensions (`lang.paths`)](/lang/docs/toolchain/extensions) for authoring details.

## Cache Fingerprint Isolation & Automatic Invalidation

Four caching layers keep development fast and upgrades safe:

1. **Runtime cache isolation:** The `'lang'` section is excluded from TypePHP's JIT transform cache fingerprint. Changing `out_dir`, `paths`, `files`, `check`, `fmt`, or `after_build` hooks never invalidates your cached runtime transforms.
2. **Transpiler version invalidation (`Transpiler::CACHE_VERSION`):** `Lang::boot()` registers `Transpiler::CACHE_VERSION` with `TypePHP::registerPreprocessor()`. Whenever a `typephp/lang` upgrade bumps `CACHE_VERSION`, `CacheManager` automatically invalidates stale cached `.tphp` files even if their source `mtime` has not changed.
3. **Incremental AOT build manifest (`BuildManifest`):** `tphp build` stores a versioned manifest (`.tphp-build-manifest.json` inside `out_dir`, or `<tmp>/tphp-build-<hash>.json` for side-by-side builds) recording `Transpiler::CACHE_VERSION`, build options, file/output content hashes, and cached class/hierarchy metadata. Upgrading `typephp/lang`, toggling `rewrite_requires` / `copy_php`, tampering with emitted outputs, or rolling files back via `git checkout` automatically triggers exact recompilation (pass `--no-incremental` to opt out).
4. **Static-analysis shadow & result cache (`ShadowManifest`):** `tphp check` stores a versioned manifest (`<tmp>/tphp-check-<hash>/.tphp-check-manifest.json`) tracking `.tphp` transpilation outputs, transitive ancestor hashes, non-`.tphp` source/config/baseline/Composer fingerprints, and up to 8 recent whole-workspace analyzer results across PHPStan and Psalm, returning unchanged runs in ~30–50ms while preserving relative analyzer cache directories (`cacheDirectory` / `tmpDir`). Pass `--no-cache` to bypass the result cache or `--fresh` to rebuild the shadow directory from scratch.
