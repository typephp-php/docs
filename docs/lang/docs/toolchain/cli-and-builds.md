---
title: "CLI Commands, AOT Builds & Production Deployments"
description: "Complete tphp CLI reference, production builds for require-dev deployments, AotRequireRewriter, AutoloadGenerator, BuildAuditor, AfterBuildHook, shim management, and proxied TypePHP commands."
---

# CLI Commands, AOT Builds & Production Deployments

`typephp/lang` ships a single unified CLI binary (`bin/tphp`, installed to `vendor/bin/tphp`) that handles `.tphp` execution, formatting, AOT builds, production auditing, LSP serving, shim cleanup, and TypePHP's runtime cache and audit report commands.

## Global `tphp` Shims (`ShimInstaller` & `tphp shim:uninstall`)

During Composer's `post-autoload-dump` event in the root `typephp/lang` repo, `ShimInstaller` idempotently installs a user-global `tphp` launcher shim (and `tphp.bat` on Windows) under writable user `PATH` directories in `$HOME`:

* Never runs during runtime `bootstrap.php`.
* Never rewrites unchanged files or modifies shell rc files (`~/.bashrc`, `~/.zshrc`).
* Leaves `vendor/bin/tphp` intact and delegates to `./bin/tphp` or `./vendor/bin/tphp` first.
* Opt out anytime with `TPHP_NO_SHIM=1`.

Remove globally installed shims anytime with the idempotent `shim:uninstall` command:

```bash
vendor/bin/tphp shim:uninstall
```

`ShimInstaller::uninstall()` only deletes launcher shims containing the `TYPEPHP_GLOBAL_SHIM` marker (and matching `tphp.bat` wrappers), even when `TPHP_NO_SHIM=1` is set, while preserving custom `tphp` binaries, symlinks, and project `bin/tphp` / `vendor/bin/tphp`.

::: info Docker & Dependency Behavior
Because Composer never runs `post-autoload-dump` scripts from dependencies (and container `$HOME/.local/bin` is rarely on `PATH`), always invoke **`vendor/bin/tphp`** in Dockerfiles and project CI scripts.
:::

## Command Reference

| Command | Description |
| :--- | :--- |
| **`tphp config:init`** *(alias: `tphp init`)* | Create `typephp.php` (`out_dir => 'dist'`) or append `'lang'`, and auto-scaffold/register `tphp_autoload.php` when `composer.json` exists (`--no-bridge`, `--init-bridge`, `--bridge=path`, `--no-composer-update`). |
| **`tphp run <script.tphp>`** *(or `tphp <script.tphp>`)* | Execute a `.tphp` or `.php` script via JIT with filtered source stack traces. |
| **`tphp build [options]`** | AOT-compile `.tphp` to `.php`, rewrite static requires, stamp `/* @tphp-generated */`, emit `<out_dir>/autoload.php`, run `BuildAuditor`, and invoke `after_build` hooks. |
| **`tphp clean [--out=dir\|--side-by-side]`** | Remove generated `.php` artifacts (and orphaned `/* @tphp-generated */` files) without touching handwritten `.php` files. |
| **`tphp fmt [--check\|--dry-run] [--tab-size=N] [--tabs] [paths...]`** | Format `.tphp` files using the linear-time PSR-12 + `.tphp` formatter. See [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter). |
| **`tphp lsp [--backend=cmd] [--shadow-dir=dir] [--install-backend] [--no-auto-install]`** | Launch the stdio `phpantom_lsp` proxy server. See [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors). |
| **`tphp shim:uninstall`** | Idempotently remove globally installed `tphp` (and `tphp.bat`) launcher shims. |
| **`tphp cache:warm` / `cache:clear` / `cache:rebuild`** | Proxied TypePHP JIT transform cache commands. |
| **`tphp report:show`** *(alias: `tphp report`)* / **`report:merge <files...> [-o file]`** / **`report:clear`** | Proxied TypePHP violation audit report commands. |

*(Note: `tphp watch` is deferred past v0.1.)*

## Executing Scripts (`tphp run`)

```bash
vendor/bin/tphp run src/script.tphp
```

`RunCommand` enables `zend.exception_ignore_args=0`, formats uncaught `TypeError` and `TranspileError` stack traces directly against `.tphp` source files and line numbers, and filters out internal `TypePHP\Internal\`, `TypePHP\Lang\Internal\`, `TypePHP\Exception\`, and sanitized generic wrapper-closure frames.

## Ahead-of-Time Builds (`tphp build`)

```bash
vendor/bin/tphp build                      # Uses lang.out_dir ('dist' by default)
vendor/bin/tphp build --strict             # Fails (exit 1) on production-blocking errors
vendor/bin/tphp build --init-bridge        # Scaffolds & registers tphp_autoload.php before auditing
vendor/bin/tphp build --side-by-side       # Overrides out_dir to null (writes next to .tphp)
vendor/bin/tphp build --out=build/php      # Custom output directory
vendor/bin/tphp build --copy-php           # Mirror handwritten .php inside user lang.paths
vendor/bin/tphp build --no-autoload        # Skip <out_dir>/autoload.php generation
vendor/bin/tphp build --force              # Recompile all files even if mtimes match
```

### Build Flags

| Flag | Behavior |
| :--- | :--- |
| **`--out=dir` / `-o dir`** | Override `lang.out_dir`. Rejects empty values and cannot be combined with `--side-by-side`. |
| **`--side-by-side`** | Force `out_dir => null` (side-by-side `.php` next to `.tphp`). Cannot be combined with `--out`/`-o`. |
| **`--force` / `-f`** | Recompile (and re-copy if `--copy-php`) all files regardless of `mtime`. |
| **`--emit-autoload` / `--no-autoload`** | Override `lang.emit_autoload` for isolated builds. |
| **`--copy-php`** | Override `lang.copy_php` to mirror handwritten `.php` files inside user `lang.paths` into `out_dir`. |
| **`--init-bridge` / `--bridge=path`** | Scaffold `tphp_autoload.php` (or custom path) and register it in `composer.json` `"autoload.files"` before auditing. |
| **`--no-composer-update`** | Keep `--init-bridge` from editing `composer.json`. |
| **`--strict`** | Exit with code `1` if any `error`-severity production diagnostic is reported. |

### What `Builder::build()` Does

1. **Discovers sources:** Scans user `lang.paths` and registered extension `lang.paths`, skipping missing concrete prefixes and pruning excluded subtrees (`vendor/**`, `.git`) via `RecursiveCallbackFilterIterator`. Out-of-root or symlinked extension files under `out_dir` are mapped to `<out_dir>/_external/...`.
2. **Incremental check + require re-checking:** Skips unchanged `.tphp` files by `mtime` unless `--force` is passed. If a skipped `.php` file contains `require` or `include`, `AotRequireRewriter` still re-checks it so newly added `lang.paths` targets get rewritten and `--strict` diagnostics stay accurate.
3. **AOT `require`/`include` rewriting (`AotRequireRewriter`):** Pure `\PhpToken` rewriter (never runs during JIT `Transpiler::transpile()`) converting static literal `require`, `require_once`, `include`, and `include_once` paths ending in `.tphp` to `.php` when the target is in the build. Handles `__DIR__`, `dirname(__DIR__[, N])`, `dirname(__FILE__[, N])`, `DIRECTORY_SEPARATOR`, and project-root relative side-by-side paths with zero line drift.
4. **Generated artifact marker (`/* @tphp-generated */`):** Stamps pure-PHP emitted files inline immediately after `declare(strict_types=1);` (preserving CLI shebangs and 1-to-1 line numbers; skipping mixed-HTML templates).
5. **Opt-in `copy_php` mirroring:** Mirrors handwritten `.php` files inside user `lang.paths` when `copy_php` is enabled (compiled `.tphp` outputs always take precedence; never copies `vendor/`).
6. **Persisted `<out_dir>/autoload.php` (`AutoloadGenerator`):** Emitted idempotently when `out_dir !== null` and `emit_autoload` is `true` (excluded from `$emittedFiles` and `$compiled`; returned as `'autoload_file'`).
7. **Orphan pruning:** Deletes orphaned `/* @tphp-generated */` `.php` files (and deleted `copy_php` mirrors matching `lang.paths`) inside safe `out_dir` directories without touching custom `AfterBuildHook` artifacts.
8. **Production audit (`BuildAuditor`):** Surfaces warnings and production-blocking errors.
9. **Post-build hooks:** Executes `lang.hooks.after_build` with `($emittedFiles, $resolvedOutDir)`.

### Production Builds & Using `typephp/lang` as `require-dev`

> **Always Build Before Uninstalling:** Run `vendor/bin/tphp build --force --strict` **before** uninstalling `typephp/lang` or running `composer install --no-dev`. Never put an unguarded `tphp build` call inside `composer.json` lifecycle scripts (`post-install-cmd`, `post-update-cmd`, `post-autoload-dump`), because `vendor/bin/tphp` will not exist under `--no-dev`.

Choose your dependency setup:
* **Zero runtime overhead:** Put `"typephp/lang"` in `"require-dev"` (and omit `"typephp/typephp"` from `"require"`). Production executes pure PHP 8.3+ with native types only (guard any `TypePHP::*` calls with `class_exists(TypePHP::class)`).
* **Dev transpiler + Prod runtime checker:** Put `"typephp/lang"` in `"require-dev"` and `"typephp/typephp"` in `"require"`. Production keeps Phase 2 PHPDoc checks active on compiled `.php` files (ensure top-level `'include'` in `typephp.php` covers `'dist/**'` or `'dist/src/**'`).

| Recipe | Best For | `out_dir` | `composer.json` | Deploy Sequence |
| :--- | :--- | :--- | :--- | :--- |
| **A. Isolated `dist/` + Bridge *(Default)*** | Apps with clean `src/`, `classmap`, `lang.files`, or `.tphp` vendor extensions | `'dist'` | `"files": ["tphp_autoload.php"]` *(auto-registered by `config:init` / `--init-bridge`)* | `vendor/bin/tphp build --force --strict` then `composer install --no-dev -o --classmap-authoritative` |
| **B. Side-by-Side** | Packagist libraries & zero-bridge PSR-4/classmap apps | `null` *(or `--side-by-side`)* | Unchanged *(use `tphp_autoload.php` if using `lang.files`)* | `vendor/bin/tphp build --side-by-side --force --strict` then `composer install --no-dev -o` |
| **C. Isolated `dist/` + PSR-4 Fallback** | PSR-4-only apps wanting zero bridge files | `'dist'` (`emit_autoload => false`) | `"App\\": ["dist/src/", "src/"]` | `vendor/bin/tphp build --no-autoload --force --strict` then `composer install --no-dev -o` |

> **Verifying `dist/` locally:** Set `TPHP_USE_DIST=1` to make the `tphp_autoload.php` bridge load the built `dist/autoload.php` instead of live `.tphp` sources, so you can smoke-test the production layout before removing dev dependencies. See [Composer Autoloading & Testing](/lang/docs/toolchain/autoloading-and-testing).

**Multi-stage Docker example (Recipe A):**

```dockerfile
FROM php:8.4-cli AS build
WORKDIR /app
COPY . /app
RUN composer install --no-interaction --prefer-dist
RUN vendor/bin/tphp build --force --strict
RUN composer install --no-dev --optimize-autoloader --classmap-authoritative

FROM php:8.4-fpm
WORKDIR /app
COPY --from=build /app /app
```

*(To omit `src/` completely in the final image, enable `--copy-php` / `'copy_php' => true`, keep `composer.json` `autoload.files` free of copied `.php` paths, and copy `dist/`, `vendor/`, `tphp_autoload.php`, and your runtime entrypoints.)*

### Production Audit Checks (`BuildAuditor` & `AotRequireRewriter`)

* **Errors (fail exit `1` under `--strict`):**
  * `composer_autoload_tphp_file`: raw `.tphp` path in `composer.json` `autoload.files`.
  * `composer_classmap_tphp_file`: single `.tphp` file entry in `composer.json` `autoload.classmap` (side-by-side / `--no-autoload`).
  * `duplicate_copy_php_autoload_file`: `composer.json` `autoload.files` loads a `.php` file that `copy_php` also mirrored into `out_dir` (causing `Cannot redeclare` fatals when both paths are required).
  * `missing_lang_file` / `uncompiled_lang_file`: configured `lang.files` entry missing or excluded from `lang.paths`.
  * `uncompiled_tphp_require` / `unrewritable_tphp_require`: static `require`/`include` referencing an uncompiled `.tphp` file or splitting `.tphp` across concatenated tokens (like `'file' . '.t' . 'php'`).
* **Warnings:**
  * `autoload_bridge_not_registered` / `out_dir_without_autoload`: `dist/autoload.php` lacks a bridge or PSR-4 mapping in `composer.json` *(automatically suppressed on procedural script-only projects declaring zero classes and empty `lang.files`)*.
  * `lang_files_bridge_not_registered`: side-by-side `lang.files` lacks a bridge registered in `composer.json`.
  * `composer_script_tphp`: unguarded `tphp` / `vendor/bin/tphp` in Composer lifecycle scripts.
  * `overwritten_unmarked_php`: side-by-side build overwrote a `.php` file lacking `/* @tphp-generated */`.
  * `duplicate_compiled_class`: two compiled `.tphp` files declare the same FQCN.
  * `vendor_extension_side_by_side`: extension `lang.paths` compiling inside `vendor/` in side-by-side mode.
  * `typephp_include_missing_out_dir`: `typephp/typephp` in `composer.json` `require` when `typephp.php`'s `'include'` does not cover the emitted files under `out_dir`.
  * `missing_php_sibling` / `external_out_dir_require`: static `__DIR__` reference to a handwritten `.php` sibling without `copy_php`, or an `_external/` path mismatch under `out_dir`.

### Known Build Limitations

* **Non-PHP assets in `copy_php`:** `copy_php` mirrors only `.php` files inside user `lang.paths`. Non-PHP files (such as `.json`, `.sql`, or `.html` templates referenced relative to `__DIR__`) are not copied into `dist/`.
* **Mixed-HTML side-by-side orphan cleanup:** Mixed-HTML `.tphp` templates do not receive the `/* @tphp-generated */` marker, so if you delete a mixed-HTML `.tphp` file in side-by-side mode, delete its compiled `.php` counterpart manually before deleting the `.tphp` file (or run `tphp clean` beforehand).
* **Dynamic `require`/`include` paths:** Expressions like `require $path;` or `require "$dir/helpers.tphp";` cannot be rewritten statically by `AotRequireRewriter`.

## Cleaning Generated Artifacts (`tphp clean`)

```bash
vendor/bin/tphp clean                  # Cleans configured out_dir ('dist' by default)
vendor/bin/tphp clean --out=build/php  # Cleans custom isolated out_dir
vendor/bin/tphp clean --side-by-side   # Cleans side-by-side compiled + orphaned @tphp-generated files
```

* Deletes generated `.php` artifacts (including `dist/autoload.php` in isolated mode, and orphaned `/* @tphp-generated */` files whose `.tphp` source was deleted in side-by-side mode) while leaving handwritten `.php` files untouched.
* Checks directory emptiness before `rmdir()` and rejects missing/empty `-o`/`--out=` values or conflicting `--side-by-side` + `--out`/`-o`.
* `Builder::assertSafeCleanDir()` refuses unsafe isolated `--out` targets pointing at the filesystem root, project root, parent directories, `vendor/`, or configured user/extension source roots.

## Post-Build Hooks (`AfterBuildHook`)

Hooks listed under `lang.hooks.after_build` execute **only on explicit `tphp build`**, never during JIT transpilation.

Accepted entry types:

1. `class-string<AfterBuildHook>` (validated with `\is_string()` **before** `\is_callable()`, so global function strings like `'trim'` or `'strlen'` fail fast with `InvalidArgumentException`)
2. Configured `AfterBuildHook` instances
3. Closures and callable arrays matching `callable(list<string> $emittedFiles, ?string $outDir): void`

> **Tip for `require-dev` deployments:** Place `AfterBuildHook` classes inside `autoload-dev` (or a non-autoloaded build directory) so production code does not reference `TypePHP\Lang\Build\AfterBuildHook` once `typephp/lang` is uninstalled.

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

### Running Static Analysis (PHPStan / Psalm / Mago) via `AfterBuildHook`

Because `tphp build` compiles `.tphp` files into standard PHP 8.3+ with PHPDoc annotations, you can run PHPStan, Psalm, or Mago automatically after Phase 1 builds using an `AfterBuildHook` (if the hook throws a `RuntimeException`, `tphp build` exits with code `1`):

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Build;

use RuntimeException;
use TypePHP\Lang\Build\AfterBuildHook;

final class RunPhpStanHook implements AfterBuildHook
{
    /**
     * @param list<string> $emittedFiles
     */
    public function afterBuild(array $emittedFiles, ?string $outDir): void
    {
        if ($emittedFiles === []) {
            return;
        }

        $target = $outDir ?? 'src';
        $cmd = escapeshellarg(\PHP_BINARY)
            . ' vendor/bin/phpstan analyse --no-progress '
            . escapeshellarg($target);

        passthru($cmd, $exitCode);

        if ($exitCode !== 0) {
            throw new RuntimeException("PHPStan failed on '{$target}' with exit code {$exitCode}.");
        }
    }
}
```

::: warning Current Limitation: Squished One-Line Multi-Tag DocBlocks
To preserve exact 1-to-1 line numbers with `.tphp` sources, Phase 1 runtime and AOT output (`tphp build`) squishes multiple generated tags onto a single line:

```php
/** @template T @param T $x @return T */ function id(mixed $x): mixed
```

**Static analysis tools (PHPStan, Psalm, and Mago) do not currently support multiple `@tags` squished onto one line**: their PHPDoc parsers treat everything after the first tag as part of the first tag's description text. Native PHP 8.3+ hints and single-tag declarations (`/** @var positive-int */`, `/** @param non-empty-string $s */`) work out of the box, while multi-tag declarations require either future static-analyzer support or expanded multi-line PHPDocs.

**Workaround today / Future roadmap:** You can use the public `Lang::transpileWithMap($source, $file, lspMode: true)` API inside a custom `AfterBuildHook` to emit expanded multi-line PHPDoc files into a separate scratch folder (such as `build/phpstan/`) for static analysis, and map any reported lines back via `SourceMap`. Built-in `--multiline-docs` support for static analysis is planned on the post-v0.1 roadmap.
:::

## Proxied TypePHP Runtime Commands

`tphp` proxies TypePHP's `cache:*` and `report:*` commands with `tphp` usage formatting:

* **Cache warming (`cache:warm`, `cache:clear`, `cache:rebuild`):** `Lang::restoreEnabledForCacheWarm()` restores instrumentation when `auto_boot => false` disabled it, while still respecting an explicit `'enabled' => false`.
* **Audit reports (`report` / `report:show`, `report:merge`, `report:clear`):** Manage deduplicated JSON audit reports identically to `vendor/bin/typephp`.

See the core [CLI Commands Reference](/docs/getting-started/cli-commands) for output formats and CI usage.
