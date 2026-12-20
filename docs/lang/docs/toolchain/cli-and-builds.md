---
title: "CLI Commands, AOT Builds & Hooks"
description: "Complete tphp CLI reference: config:init, run, build, clean, fmt, lsp, AfterBuildHook, ShimInstaller, and proxied TypePHP cache and report commands."
---

# CLI Commands, AOT Builds & Hooks

`typephp/lang` ships a single unified CLI binary (`bin/tphp`) that handles `.tphp` execution, formatting, AOT builds, LSP serving, and TypePHP's runtime cache and audit report commands.

## Global `tphp` Shims (`ShimInstaller`)

During Composer's `post-autoload-dump` event, `ShimInstaller` idempotently installs a global `tphp` launcher shim (and `tphp.bat` on Windows):

* Never runs during runtime `bootstrap.php`.
* Never rewrites unchanged files or modifies shell rc files (`~/.bashrc`, `~/.zshrc`).
* Leaves `vendor/bin/tphp` intact.
* Opt out anytime with `TPHP_NO_SHIM=1`.

## Command Reference

| Command | Description |
| :--- | :--- |
| **`tphp config:init`** *(alias: `tphp init`)* | Create `typephp.php` with TypePHP + `'lang'` config, or token-safely append only `'lang'` to an existing array-returning `typephp.php`. |
| **`tphp run <script.tphp>`** *(or `tphp <script.tphp>`)* | Execute a `.tphp` or `.php` script via JIT with filtered source stack traces. |
| **`tphp build [--out=dir] [--force]`** | AOT-compile `.tphp` to `.php` across user and extension `lang.paths`, then run `lang.hooks.after_build`. |
| **`tphp clean [--out=dir]`** | Remove generated `.php` artifacts without touching handwritten `.php` files. |
| **`tphp fmt [--check\|--dry-run] [--tab-size=N] [--tabs] [paths...]`** | Format `.tphp` files using the linear-time PSR-12 + `.tphp` formatter. See [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter). |
| **`tphp lsp [--backend=cmd] [--shadow-dir=dir] [--install-backend] [--no-auto-install]`** | Launch the stdio `phpantom_lsp` proxy server. See [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors). |
| **`tphp cache:warm` / `cache:clear` / `cache:rebuild`** | Proxied TypePHP JIT transform cache commands. |
| **`tphp report:show`** *(alias: `tphp report`)* / **`report:merge <files...> [-o file]`** / **`report:clear`** | Proxied TypePHP violation audit report commands. |

*(Note: `tphp watch` is deferred past v0.1.)*

## Executing Scripts (`tphp run`)

```bash
tphp run src/script.tphp
# shorthand:
tphp src/script.tphp
```

`RunCommand` enables `zend.exception_ignore_args=0`, formats uncaught `TypeError` and `TranspileError` stack traces directly against `.tphp` source files and line numbers, and filters out internal `TypePHP\Internal\`, `TypePHP\Lang\Internal\`, `TypePHP\Exception\`, and sanitized generic wrapper-closure frames.

## Ahead-of-Time Builds (`tphp build`)

```bash
tphp build                 # Uses lang.out_dir (null = side-by-side .php)
tphp build --out=dist      # Isolated build output into dist/
tphp build --force         # Recompile all files even if mtimes match
```

How `Builder` scans and writes files:

* Scans both user `lang.paths` and registered extension `lang.paths`.
* Incremental by default: skips unchanged files based on `mtime` unless `--force` is passed.
* Skips missing concrete path prefixes and prunes excluded subtrees (such as `vendor/**` and `.git`) via `RecursiveCallbackFilterIterator`.
* **Side-by-side (`out_dir => null`):** Writes `.php` next to each `.tphp` so Composer auto-shadows it.
* **Isolated (`out_dir => 'dist'`):** Writes an isolated tree under `dist/`. Using `'dist'` is recommended over `'build/'` to avoid colliding with common PHP CI artifact folders.
* **Out-of-root / symlinked extensions:** Checks both raw and canonicalized project roots and maps out-of-root files into `<out_dir>/_external/...` (neutralizing drive colons and `..` segments) so directory structure is preserved without `basename()` collisions.

## Cleaning Generated Artifacts (`tphp clean`)

```bash
tphp clean
tphp clean --out=dist
```

* Deletes generated `.php` artifacts while leaving handwritten `.php` files untouched.
* `Builder::assertSafeCleanDir()` refuses unsafe isolated `--out` targets pointing at the filesystem root, project root, parent directories, `vendor/`, or configured user/extension source roots.

## Post-Build Hooks (`AfterBuildHook`)

Hooks listed under `lang.hooks.after_build` execute **only on explicit `tphp build`**, never during JIT transpilation.

Accepted entry types:

1. `class-string<AfterBuildHook>` (validated with `\is_string()` **before** `\is_callable()`, so global function strings like `'trim'` or `'strlen'` fail fast with `InvalidArgumentException`)
2. Configured `AfterBuildHook` instances
3. Closures and callable arrays matching `callable(list<string> $files, ?string $outDir): void`

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Build;

use TypePHP\Lang\Build\AfterBuildHook;

final class GenerateManifestHook implements AfterBuildHook
{
    /**
     * @param list<string> $compiledFiles
     */
    public function afterBuild(array $compiledFiles, ?string $outDir): void
    {
        $target = $outDir ?? 'side-by-side';
        echo "Built " . count($compiledFiles) . " file(s) -> {$target}\n";
    }
}
```

Register it in `typephp.php`:

```php:line-numbers
'lang' => [
    'paths' => ['src/**'],
    'out_dir' => 'dist',
    'hooks' => [
        'after_build' => [
            \App\Build\GenerateManifestHook::class,
            // or new \App\Build\GenerateManifestHook(),
            // or static function (array $files, ?string $outDir): void {},
        ],
    ],
],
```

## Proxied TypePHP Runtime Commands

`tphp` proxies TypePHP's `cache:*` and `report:*` commands with `tphp` usage formatting:

* **Cache warming (`cache:warm`, `cache:clear`, `cache:rebuild`):** `Lang::restoreEnabledForCacheWarm()` restores instrumentation when `auto_boot => false` disabled it, while still respecting an explicit `'enabled' => false`.
* **Audit reports (`report` / `report:show`, `report:merge`, `report:clear`):** Manage deduplicated JSON audit reports identically to `vendor/bin/typephp`.

See the core [CLI Commands Reference](/docs/getting-started/cli-commands) for output formats and CI usage.
