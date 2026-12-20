---
title: "Configuration (typephp.php 'lang')"
description: "Configure typephp/lang under the unified 'lang' key in typephp.php: paths, exclude inheritance, side-by-side vs isolated out_dir builds, hooks, and cache versioning."
---

# Configuration

`typephp/lang` uses your existing **`typephp.php`** configuration file under the **`'lang'`** key. There is no separate `tphp.php` file to manage.

## Initializing or Appending `'lang'`

Run `tphp config:init` (or its alias `tphp init`) from your project root:

```bash
tphp config:init
```

Behavior is intentionally safe and idempotent:

* **No `typephp.php` yet:** Creates a new `typephp.php` containing both TypePHP runtime settings and the `'lang'` block.
* **Existing array-returning `typephp.php` without `'lang'`:** Token-safely appends only the `'lang' => [...]` section without modifying your existing options.
* **Existing `typephp.php` that already defines `'lang'`:** Leaves the file completely untouched.
* **Dynamic non-literal return expression:** Reports cleanly without rewriting the file.

## Full `'lang'` Configuration Example

```php:line-numbers
<?php

declare(strict_types=1);

return [
    // Standard TypePHP runtime options...
    'enabled' => true,
    'include' => ['src/**', 'app/**', 'tests/**'],
    'exclude' => ['vendor/**', 'storage/**', 'var/**', 'cache/**'],

    'lang' => [
        // Directories or glob patterns scanned by `tphp build`, `tphp fmt`, and `tphp clean`
        'paths' => ['src/**'],

        // Optional: omit to inherit top-level 'exclude' above
        // 'exclude' => ['vendor/**', 'src/Legacy/**'],

        // null   = compile side-by-side `.php` next to each `.tphp` (auto-shadowed by Composer)
        // 'dist' = isolated AOT output directory (recommended over 'build/' to avoid CI collisions)
        'out_dir' => null,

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

For runtime enforcement options (`enabled`, `on_violation`, `array_validation`, `stubs`, `inline_vars`, `cache`, etc.), see the core [TypePHP Configuration Reference](/docs/getting-started/configuration).

## Option Reference

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| **`lang.paths`** | `list<string>` | `['src/**']` | Source globs or paths scanned by `tphp build`, `tphp clean`, and `tphp fmt`. Missing concrete prefixes are skipped cleanly. |
| **`lang.exclude`** | `list<string>` | Inherits top-level `'exclude'` | Patterns pruned during `.tphp` scanning (such as `vendor/**` or `.git`). When omitted, inherits `typephp.php`'s top-level `'exclude'`. |
| **`lang.out_dir`** | `?string` | `null` | Output target for `tphp build` and `tphp clean`. `null` writes side-by-side `.php` files; a relative directory such as `'dist'` writes an isolated build tree. |
| **`lang.hooks.after_build`** | `list<class-string<AfterBuildHook>\|AfterBuildHook\|callable>` | `[]` | Post-build hooks executed only after explicit `tphp build`. Receives `(list<string> $files, ?string $outDir)`. |

### `out_dir`: Side-by-Side (`null`) vs. Isolated (`'dist'`)

* **`null` (side-by-side `.php`):** Writes `src/Foo.php` right next to `src/Foo.tphp`. Composer autoloading (both PSR-4 and classmap) automatically prefers the compiled `.php` file. Run `tphp clean` to delete generated artifacts without touching handwritten `.php` files.
* **`'dist'` (isolated output):** Mirrors your `.tphp` files into `dist/` without cluttering `src/`. Using `'dist'` is recommended over `'build'` to avoid colliding with common PHP CI artifact folders.

::: tip Out-of-Root & Extension Files in Isolated Builds
During isolated `out_dir` builds, `Builder` checks both raw and canonicalized project roots and maps out-of-root or symlinked extension files into `<out_dir>/_external/...` (neutralizing drive colons and `..` segments) so directory structure is preserved without filename collisions.
:::

### Build Hook Validation (`hooks.after_build`)

`Build\Config::normalize()` validates `\is_string()` **before** `\is_callable()` on every entry in `hooks.after_build`:

* Strings must be valid class names implementing `TypePHP\Lang\Build\AfterBuildHook`. Global PHP function names like `'trim'` or `'strlen'` fail fast with `InvalidArgumentException` instead of slipping through as callables.
* Instances must implement `AfterBuildHook`.
* Closures and callable arrays (`callable(list<string>, ?string): void`) are accepted directly.

See [CLI Commands, Builds & Hooks](/lang/docs/toolchain/cli-and-builds) for full hook examples.

## Third-Party Extension Whitelisting

Packages registered under top-level `'extensions'` in `typephp.php` can whitelist their own `'lang' => ['paths' => [...]]` alongside `'include'` and `'stubs'`.

For safety, `Build\Config::getExtensionPaths()` strictly limits extensions to `lang.paths` only. Extensions cannot override `lang.exclude`, `lang.out_dir`, or `lang.hooks`, and specific user exclusions (like `'vendor/acme/lib/src/Skipped.tphp'`) always win over the broad default `'vendor/**'`.

See [Extensions (`lang.paths`)](/lang/docs/toolchain/extensions) for authoring details.

## Cache Fingerprint Isolation & Automatic Invalidation

Two caching details keep development fast and upgrades safe:

1. **Runtime cache isolation:** The `'lang'` section is excluded from TypePHP's JIT transform cache fingerprint. Changing `out_dir`, `paths`, or `after_build` hooks never invalidates your cached runtime transforms.
2. **Transpiler version invalidation (`Transpiler::CACHE_VERSION`):** `Lang::boot()` registers `Transpiler::CACHE_VERSION` with `TypePHP::registerPreprocessor()`. Whenever a `typephp/lang` upgrade bumps `CACHE_VERSION`, `CacheManager` automatically invalidates stale cached `.tphp` files even if their source `mtime` has not changed.
