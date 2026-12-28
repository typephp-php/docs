---
title: "CLI Commands, AOT Builds & Production Deployments"
description: "Complete tphp CLI reference, --check compile guard, zero-overhead production deployment plans (dist/ vs side-by-side), --no-hooks, bridge:install/remove, shim:install, OPcache notes, Symfony and Laravel guidance, and BuildAuditor checks."
---

# CLI Commands, AOT Builds & Production Deployments

`typephp/lang` ships a single unified CLI binary (`bin/tphp`, installed to `vendor/bin/tphp`) that handles `.tphp` execution, formatting, static analysis (PHPStan & Psalm), AOT builds, bridge management, production auditing, LSP serving, shim management, and TypePHP's runtime cache and audit report commands.

## Global `tphp` Shims (`ShimInstaller`, `tphp shim:install` & `tphp shim:uninstall`)

`typephp/lang` never installs global shims automatically during Composer lifecycle scripts or runtime `bootstrap.php`. For shorter commands without the `vendor/bin/` prefix, install the user-global `tphp` launcher shim (and `tphp.bat` on Windows) explicitly once:

```bash
vendor/bin/tphp shim:install
```

`ShimInstaller` installs idempotently under writable user `PATH` directories in `$HOME`:

* Never rewrites unchanged files or modifies shell rc files (`~/.bashrc`, `~/.zshrc`).
* Leaves `vendor/bin/tphp` intact and delegates to `./bin/tphp` or `./vendor/bin/tphp` first.
* Reports each written file (`created`, `updated`, or `already up to date`) and prints a reminder if none of the installed directories are currently on `PATH`.

Remove globally installed shims anytime with the idempotent `shim:uninstall` command:

```bash
vendor/bin/tphp shim:uninstall
```

`ShimInstaller::uninstall()` only deletes launcher shims containing the `TYPEPHP_GLOBAL_SHIM` marker (and matching `tphp.bat` wrappers), while preserving custom `tphp` binaries, symlinks, and project `bin/tphp` / `vendor/bin/tphp`.

::: info Docker & CI Behavior
In Docker containers and CI scripts (where `$HOME/.local/bin` is rarely on `PATH`), always invoke **`vendor/bin/tphp`** directly.
:::

## Command Reference

| Command | Description |
| :--- | :--- |
| **`tphp config:init`** *(alias: `tphp init`)* | Create `typephp.php` (`out_dir => 'dist'`) or append `'lang'`, and auto-scaffold/register `tphp_autoload.php` when `composer.json` exists (`--no-bridge`, `--init-bridge`, `--bridge=path`, `--no-composer-update`). |
| **`tphp run <script.tphp>`** *(or `tphp <script.tphp>`)* | Execute a `.tphp` or `.php` script via JIT with filtered source stack traces. |
| **`tphp build [options]`** | Optionally run `tphp check` first (`--check` / `lang.check_before_build`), AOT-compile `.tphp` to `.php`, rewrite static requires, stamp `/* @tphp-generated */`, emit `<out_dir>/autoload.php`, run `BuildAuditor`, and invoke `after_build` hooks (unless `--no-hooks` or excluded via `--exclude=pattern`). |
| **`tphp clean [--out=dir\|--side-by-side\|--shadow [--all]]`** | Remove generated `.php` build artifacts (keeps handwritten `.php`) or temporary shadow workspaces. |
| **`tphp bridge:install [--bridge=path] [--out=dir\|-o dir\|--side-by-side] [--no-composer-update] [--force]`** | Idempotently create or update `tphp_autoload.php` and register it in `composer.json` `"autoload.files"`. |
| **`tphp bridge:remove [--bridge=path] [--no-composer-update] [--keep-file]`** | Idempotently unregister `tphp_autoload.php` from `composer.json` `"autoload.files"` and delete the generated bridge file. |
| **`tphp fmt [--check\|--dry-run] [--tab-size=N] [--tabs] [--no-cache] [--no-progress] [paths...]`** | Format `.tphp` files using the linear-time PER-CS 3.1 + `.tphp` formatter with `max_line_length`, `.editorconfig`, optional `lang.fmt` overrides, and temp-dir manifest caching. See [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter). |
| **`tphp check [--tool=auto\|phpstan\|psalm] [--format=text\|json\|github] [--no-cache] [--fresh] [paths...] [-- <args>]`** | Run static analysis (PHPStan & Psalm; Mago planned) via multi-line shadow PHP with whole-workspace result caching and exact clickable `.tphp:line[:col]` reporting. |
| **`tphp lsp [--backend=cmd] [--shadow-dir=dir] [--install-backend] [--no-auto-install]`** | Launch the stdio `phpantom_lsp` proxy server. See [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors). |
| **`tphp shim:install`** | Idempotently install global `tphp` (and `tphp.bat`) launcher shims for shorter CLI commands. |
| **`tphp shim:uninstall`** | Idempotently remove globally installed `tphp` (and `tphp.bat`) launcher shims. |
| **`tphp cache:warm` / `cache:clear` / `cache:rebuild`** | Proxied TypePHP JIT transform cache commands. |
| **`tphp report:show`** *(alias: `tphp report`)* / **`report:merge <files...> [-o file]`** / **`report:clear`** | Proxied TypePHP violation audit report commands. |

*(Note: `tphp watch` is deferred past v0.1.)*

## Executing Scripts (`tphp run`)

```bash
vendor/bin/tphp run src/script.tphp
```

`RunCommand` enables `zend.exception_ignore_args=0`, formats uncaught `TypeError` and `TranspileError` stack traces directly against `.tphp` source files and line numbers, and filters out internal `TypePHP\Internal\`, `TypePHP\Lang\Internal\`, `TypePHP\Exception\`, and sanitized generic wrapper-closure frames.

## Static Analysis (`tphp check`)

Run **PHPStan** or **Psalm** across `.tphp` and `.php` files together (with expanded multi-line PHPDocs, native `.tphp` NEON/XML baseline rewriting, whole-workspace result caching, and clickable `file.tphp:line[:col]` remapping that preserves resolved `$symbolMap` ancestor overrides even when run via a global `tphp` shim):

```bash
vendor/bin/tphp check                            # Auto-detects PHPStan / Psalm (or uses lang.check.tool)
vendor/bin/tphp check --tool=psalm               # Run Psalm explicitly
vendor/bin/tphp check --format=github            # GitHub Actions PR annotations
vendor/bin/tphp check --no-cache                 # Bypass whole-workspace result cache
vendor/bin/tphp check app -- --level=max         # Forward raw flags after `--`
```

By default (`lang.check.tool => 'auto'`), `tphp check` selects an analyzer that has both a matching project config and an installed binary (preferring PHPStan when both PHPStan and Psalm are configured/installed, and automatically selecting Psalm when only Psalm is installed or configured). You can pin a project default via `'lang' => ['check' => ['tool' => 'psalm']]` in `typephp.php`.

See the dedicated [Static Analysis (`tphp check`)](/lang/docs/toolchain/static-analysis) guide for the full auto-discovery hierarchy, all flags, result caching, the three enforcement modes (erased static-only / hybrid / full runtime), NEON/XML rewriting rules, static-vs-runtime parity, and CI workflow examples.

> Note that `tphp check` analyzes plain `.php` and `.tphp` files equally, while `@template-bind`, inline unassigned `new Box<T>()`, and persistent typed-local reassignments remain runtime-only under PHPStan and Psalm.

## Ahead-of-Time Builds (`tphp build`)

```bash
vendor/bin/tphp build                        # Incremental AOT build (lang.out_dir, 'dist' by default)
vendor/bin/tphp build --check --strict       # Run tphp check first (aborting on errors), then build + audit
vendor/bin/tphp build --no-check             # Skip lang.check_before_build => true for one run
vendor/bin/tphp build --strict --no-hooks    # CI/Docker build + audit without deploy hooks
vendor/bin/tphp build --init-bridge          # Scaffolds & registers tphp_autoload.php before auditing
vendor/bin/tphp build --side-by-side         # Overrides out_dir to null (writes next to .tphp)
vendor/bin/tphp build --out=build/php        # Custom output directory
vendor/bin/tphp build --copy-php             # Mirror handwritten .php inside user lang.paths
vendor/bin/tphp build --no-autoload          # Skip <out_dir>/autoload.php generation
vendor/bin/tphp build --force                # Recompile all files and refresh the build manifest
vendor/bin/tphp build --no-incremental       # Stateless one-shot build without reading/writing a manifest
```

### Build Flags

| Flag | Behavior |
| :--- | :--- |
| **`--check` / `--no-check`** | Override `lang.check_before_build`. When enabled, runs `tphp check` before `--init-bridge`, compilation, or hooks; aborts with exit `1` and zero side effects on errors (use `--no-check` to bypass `check_before_build => true`). |
| **`--out=dir` / `-o dir`** | Override `lang.out_dir`. Rejects empty values and cannot be combined with `--side-by-side`. |
| **`--side-by-side`** | Force `out_dir => null` (side-by-side `.php` next to `.tphp`). Cannot be combined with `--out`/`-o`. |
| **`--force` / `-f`** | Recompile (and re-copy if `--copy-php`) all files and refresh the incremental build manifest. |
| **`--no-incremental`** | Bypass and skip writing the incremental build manifest (stateless one-shot build). |
| **`--emit-autoload` / `--no-autoload`** | Override `lang.emit_autoload` for isolated builds. |
| **`--copy-php`** | Override `lang.copy_php` to mirror handwritten `.php` files inside user `lang.paths` into `out_dir`. |
| **`--init-bridge` / `--bridge=path`** | Scaffold `tphp_autoload.php` (or custom path) and register it in `composer.json` `"autoload.files"` before auditing. |
| **`--no-composer-update`** | Keep `--init-bridge` from editing `composer.json`. |
| **`--no-hooks`** | Skip executing `lang.hooks.after_build` (ideal in CI and Docker build stages before runtime caches or services exist). |
| **`--no-progress`** | Disables transient ANSI progress bars and spinners on `stderr` (for both the `--check` and build phases). Auto-disabled in CI, dumb terminals, and non-TTY pipes. |
| **`--strict`** | Exit with code `1` if any `error`-severity production diagnostic is reported. |
| **`--exclude=pattern` / `--exclude pattern`** | Repeatable unconditional exclude overriding both user and extension `lang.paths` (even `vendor/**`) and `copy_php`. Accepts globs (`tests/**`, `**/*Factory.tphp`), bare or trailing-slash directories (`tests`, `database/seeders/`), and specific files (`app/Debug.tphp`). Always quote globs in your shell. |

### What `Builder::build()` Does

When `--check` (or `lang.check_before_build => true`) is enabled, `BuildCommand` runs `ShadowChecker::check()` **first**, before `--init-bridge`, `Builder::build()`, or `after_build` hooks. On static-analysis errors (or missing analyzer/config), it prints grouped `CheckOutputFormatter` diagnostics and exits `1` with zero disk writes or `composer.json` edits. On success, it prints `✓ Check passed` above `✓ Build complete` (honoring `--no-progress` for both phases).

1. **Discovers sources:** Scans user `lang.paths` and registered extension `lang.paths`, skipping missing concrete prefixes and pruning excluded subtrees (`vendor/**`, `.git`) via `RecursiveCallbackFilterIterator`. Out-of-root or symlinked extension files under `out_dir` are mapped to `<out_dir>/_external/...`.
2. **Manifest-backed incremental build (`BuildManifest`):** Persists `<out_dir>/.tphp-build-manifest.json` in isolated builds (or `<tmp>/tphp-build-<hash>.json` in `--side-by-side` mode, keeping your git tree clean). On subsequent runs:
   * Uses fast `mtime` + `size` stat checks with racy-second `sha1` verification, catching older-mtime `git checkout` rollbacks and same-second same-length edits while avoiding spurious recompiles and subclass cascades on `touch()`.
   * Automatically invalidates on `Transpiler::CACHE_VERSION` bumps, corrupt manifests, `rewrite_requires` / `copy_php` option toggles, compiled source-set changes, tampered output `.php` files, and transitive `.tphp` or external plain `.php` ancestor content changes (resolved via `ComposerProjectIndex` as well as active autoloaders, even when an ancestor's `mtime` moves backward or `tphp build` runs from a global shim).
   * Reuses cached declared symbols across `Builder`, `AutoloadGenerator`, and `BuildAuditor` (eliminating redundant full-project reads and tokenizing on warm builds).
   * Re-transpiles skipped files with `require`/`include` when `lang.paths`, `--exclude`, or `copy_php` changes so newly included targets get rewritten and newly excluded targets immediately trigger `uncompiled_tphp_require` under `--strict`.
3. **AOT `require`/`include` rewriting (`AotRequireRewriter`):** Pure `\PhpToken` rewriter (never runs during JIT `Transpiler::transpile()`) converting static literal `require`, `require_once`, `include`, and `include_once` paths ending in `.tphp` to `.php` when the target is in the build. Handles `__DIR__`, `dirname(__DIR__[, N])`, `dirname(__FILE__[, N])`, `DIRECTORY_SEPARATOR`, project-root relative side-by-side paths, ternary truthy branches (`:`), and trailing `match` arms without a comma (`}`) with zero line drift.
4. **Generated artifact marker (`/* @tphp-generated */`):** Stamps pure-PHP emitted files inline immediately after `declare(strict_types=1);` (preserving CLI shebangs and 1-to-1 line numbers; skipping mixed-HTML templates).
5. **Opt-in `copy_php` mirroring:** Incrementally mirrors handwritten `.php` files inside user `lang.paths` when `copy_php` is enabled, tracking source/output content hashes (so older-mtime `git checkout` edits re-copy) and caching declared symbols (compiled `.tphp` outputs always take precedence; never copies `vendor/`).
6. **Persisted `<out_dir>/autoload.php` (`AutoloadGenerator`):** Emitted idempotently when `out_dir !== null` and `emit_autoload` is `true`, reusing cached declared symbols from the build manifest (excluded from `$emittedFiles` and `$compiled`; returned as `'autoload_file'`).
7. **Orphan pruning:** Deletes orphaned `/* @tphp-generated */` `.php` files (and deleted `copy_php` mirrors matching `lang.paths`) inside safe `out_dir` directories without touching custom `AfterBuildHook` artifacts.
8. **Production audit (`BuildAuditor`):** Surfaces warnings and production-blocking errors.
9. **Post-build hooks:** Executes `lang.hooks.after_build` with `($emittedFiles, $resolvedOutDir)` unless `--no-hooks` is passed.

---

## Zero-Overhead Production Deployment Strategy

> **Always Build Before Uninstalling:** Run `vendor/bin/tphp build --force --strict --no-hooks` (add `--check` if PHPStan or Psalm is installed to fail fast before emitting) **before** running `composer install --no-dev`. Never put an unguarded `tphp build` call inside `composer.json` lifecycle scripts (`post-install-cmd`, `post-update-cmd`, `post-autoload-dump`), because `vendor/bin/tphp` will not exist under `--no-dev`.

### Choose Your Dependency Setup

* **Zero runtime overhead (pure native PHP 8.3+):** Put **both** `"typephp/lang"` and `"typephp/typephp"` in `"require-dev"`. Production executes compiled `.php` files with native PHP type hints only (no `StreamWrapper`, no `Transpiler`, no runtime checks). Guard any direct `TypePHP::*` calls with `class_exists(TypePHP::class)`.
* **Zero transpilation overhead + live runtime checks:** Put `"typephp/lang"` in `"require-dev"` and `"typephp/typephp"` in `"require"`. Production skips Phase 1 transpilation completely while keeping Phase 2 PHPDoc checks active on compiled `.php` files (ensure top-level `'include'` in `typephp.php` covers `'dist/**'` or `'dist/src/**'` when using `out_dir => 'dist'`).

### Plan A: Isolated `dist/` Build *(Recommended Default)*

Best for most apps. Keeps `src/` and `app/` clean, keeps `/dist/` out of Git, handles `lang.files`, multi-class files, and `_external/` extensions, and works seamlessly with `--classmap-authoritative`.

```bash
# 1. Compile .tphp -> dist/ and fail on production-blocking errors
vendor/bin/tphp build --force --strict --no-hooks

# 2. Remove dev dependencies (uninstalls typephp/lang and, if in require-dev, typephp/typephp)
composer install --no-dev --optimize-autoloader --classmap-authoritative

# 3. Warm framework caches in prod env
# Symfony: APP_ENV=prod APP_DEBUG=0 php bin/console cache:clear
# Laravel: php artisan optimize
```

* **Runtime bridge cost:** `tphp_autoload.php` -> `dist/autoload.php` runs **once per HTTP request** on PHP-FPM / `php -S` / Apache (two `class_exists(..., false)` checks, `getenv('TPHP_USE_DIST')`, `is_file()`, cached `realpath()` lookups, and one `ClassLoader::addClassMap()` merge), or **once per worker boot** on Laravel Octane, FrankenPHP worker mode, RoadRunner, and Swoole.
* **Custom `out_dir`:** If you change `lang.out_dir` in `typephp.php` (for example, `'dist'` -> `'build'`), re-run `vendor/bin/tphp build --init-bridge` so `tphp_autoload.php` updates to point to `build/autoload.php`.

### Plan B: Side-by-Side Build *(Literally Zero Bridge Code Per Request)*

Best for Packagist libraries and ephemeral CI/Docker build stages where you want every compiled class baked straight into `vendor/composer/autoload_classmap.php` with **no** `tphp_autoload.php` executing at all.

```bash
# 1. Compile .php files right beside their .tphp sources
vendor/bin/tphp build --side-by-side --force --strict --no-hooks

# 2. Remove tphp_autoload.php (only if you have no standalone .tphp entries in lang.files)
vendor/bin/tphp bridge:remove

# 3. Remove dev dependencies and bake every class into Composer's authoritative classmap
composer install --no-dev --optimize-autoloader --classmap-authoritative

# 4. Optional (Docker/CI build stage ONLY): strip .tphp sources from final image
find src app -name '*.tphp' -delete
```

* **Runtime bridge cost:** Literally zero `typephp` code runs on any request.
* **Local dev note:** Never run step 4 in your working copy, and always run `vendor/bin/tphp clean --side-by-side` before resuming JIT `.tphp` edits locally (otherwise Composer loads stale side-by-side `.php` files ahead of `TphpAutoloader`).

### Recipe C: Isolated `dist/` + Manual Composer `psr-4`

If you have a PSR-4-only app and explicitly want to remove `tphp_autoload.php` (`vendor/bin/tphp bridge:remove`), set `'emit_autoload' => false` in `typephp.php`, and map `dist/src/` under `composer.json` `"autoload.psr-4"`:

* `BuildAuditor` suppresses `autoload_bridge_not_registered` and `out_dir_without_autoload` automatically when `autoload.psr-4` points into `out_dir`.
* **Dev-mode caveat:** Because Composer's `ClassLoader` runs ahead of `TphpAutoloader`, putting `dist/` in `composer.json` `"autoload.psr-4"` causes any existing compiled file in `dist/` to shadow live `.tphp` edits in dev (regardless of whether `dist/src/` is listed before or after `src/`). It also cannot load `lang.files`, multi-class files, or `_external/` extension files. For dev + prod parity without stale shadowing, stick with Plan A in dev and Plan A or Plan B in CI/Docker.

### Multi-Stage Dockerfile Example (Plan A)

```dockerfile
FROM php:8.4-cli AS build
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app
COPY . .
RUN composer install --no-interaction --prefer-dist \
 && vendor/bin/tphp build --force --strict --no-hooks --no-progress --exclude="tests/**" \
 && composer install --no-dev --optimize-autoloader --classmap-authoritative --no-interaction

FROM php:8.4-fpm AS runtime
WORKDIR /app
COPY --from=build /app /app
# Run framework cache warmup with prod env (e.g. APP_ENV=prod APP_DEBUG=0)
```

*(To omit `src/` / `app/` completely in the final image, pass `--copy-php` or set `'copy_php' => true` in `typephp.php`, keep `composer.json` `autoload.files` free of copied `.php` paths, and copy only `dist/`, `vendor/`, `tphp_autoload.php`, and runtime entrypoints. For Plan B, swap in `--side-by-side` and `vendor/bin/tphp bridge:remove` before the second `composer install`.)*

### Production Checklist

1. **Reset OPcache on deploy or `--no-dev` switches:**
   `typephp/typephp`'s `StreamWrapper` intentionally sets `$openedPath = $resolvedPath` so `__FILE__`, `__DIR__`, and stack traces point to real source paths. Because OPcache keys bytecode by original file path + `mtime`, **always restart PHP-FPM / FrankenPHP / Octane / `php -S` (and clear `opcache.file_cache` if enabled)** after running `composer install --no-dev` or toggling `typephp` off; otherwise unchanged `vendor/` files can keep serving previously instrumented opcodes (`TypePHP\Internal\Checker\ParamChecker` not found). On immutable prod deploys, enable `opcache.validate_timestamps=0`.
2. **Smoke-test with `TPHP_USE_DIST=1`:**
   Run your CI suite against the built `dist/` tree (`TPHP_USE_DIST=1`) before removing dev dependencies.
3. **Check `require` vs `require-dev` for packages used in `.tphp`:**
   Make sure libraries used at runtime (such as `doctrine/collections` or `ramsey/collection`) are listed in `require`, not only pulled in transitively via a `require-dev` package.
4. **Framework-specific notes:**
   * **Symfony 7.4 / 8.x:** Install `composer require typephp/lang-symfony-bundle` (Flex auto-registers `TypePhpBundle` because `"type": "symfony-bundle"`). It auto-discovers `.tphp` controllers/services/Doctrine entities in dev and switches to `dist/` automatically in prod (`typephp/lang` absent or `TPHP_USE_DIST=1`), with zero per-request runtime overhead and zero edits to `Kernel.php`, `routes.yaml`, or `services.yaml`. Always run `--no-dev` cache warmup with `APP_ENV=prod APP_DEBUG=0` (otherwise `APP_ENV=dev` in `.env` attempts to boot `DebugBundle` after `--no-dev` removes it).
   * **Laravel 11 to 13:** Controllers, models, services, jobs, policies, and providers work out of the box via `::class` and PSR-4. Keep `routes/*.php`, `config/*.php`, `database/migrations/*.php`, and **`tests/Pest.php`** as `.php` (Pest hardcodes `tests/Pest.php`; load `.tphp` test helpers from it via `require_once`), register `.tphp` Artisan commands (`->withCommands([...])`) and listeners (`Event::listen(...)`) explicitly, and run `php artisan optimize` after `composer install --no-dev`.
   * For other attribute-driven libraries or ORMs that scan `*.php` on disk, see [Framework & Library Discovery Compatibility](/lang/docs/toolchain/autoloading-and-testing#framework-library-discovery-compatibility) to check status or report an integration request.

### Removing the Bridge (`tphp bridge:remove`)

```bash
vendor/bin/tphp bridge:remove                              # Unregisters & deletes tphp_autoload.php
vendor/bin/tphp bridge:remove --bridge=bootstrap/tphp.php  # Custom bridge path
vendor/bin/tphp bridge:remove --keep-file                  # Only unregister from composer.json
vendor/bin/tphp bridge:remove --no-composer-update         # Only delete the bridge file
```

`BridgeRemoveCommand` preserves indentation, LF/CRLF endings, and empty `{}` JSON objects in `composer.json`, drops empty `"files"` / `"autoload"` containers cleanly, validates that the target file is a generated TypePHP bridge before mutating `composer.json` (atomic refusal on non-bridge files or invalid `composer.json`), and reminds you to run `composer dump-autoload`.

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
vendor/bin/tphp clean --shadow         # Removes current project's tphp-lsp-* & tphp-check-* shadow dirs
vendor/bin/tphp clean --shadow --all   # Removes all managed tphp-lsp-* & tphp-check-* shadow dirs in temp
```

* Deletes generated `.php` artifacts (including `dist/autoload.php` in isolated mode, and orphaned `/* @tphp-generated */` files whose `.tphp` source was deleted in side-by-side mode) plus the incremental build manifest (`.tphp-build-manifest.json` in `out_dir`, or the temp manifest in side-by-side mode, without affecting the reported `.php` removal count), while leaving handwritten `.php` files untouched.
* Checks directory emptiness before `rmdir()` and rejects missing/empty `-o`/`--out=` values or conflicting `--side-by-side` + `--out`/`-o`.
* `Builder::assertSafeCleanDir()` refuses unsafe isolated `--out` targets pointing at the filesystem root, project root, parent directories, `vendor/`, or configured user/extension source roots.
* `--shadow` (plus optional `--all`) uses `ShadowWorkspace::deleteDirectorySafe()` to remove temporary `<tmp>/tphp-lsp-<hash>` and `<tmp>/tphp-check-<hash>` directories safely while unlinking symlinks and removing Windows NTFS junctions (`vendor/`) without ever traversing into real project files. Cannot be combined with `--out`/`-o` or `--side-by-side` (and `--all` requires `--shadow`).

## Post-Build Hooks (`AfterBuildHook`)

Hooks listed under `lang.hooks.after_build` execute **only on explicit `tphp build`** (skipped when `--no-hooks` is passed), never during JIT transpilation.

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

> **Built-in option:** To fail fast **before** emitting files, pass `vendor/bin/tphp build --check` (or set `lang.check_before_build => true` in `typephp.php`) instead of writing a custom hook. Use an `AfterBuildHook` below only when you need custom flags, extra steps, or post-build execution.

Because `tphp build` compiles `.tphp` files into standard PHP 8.3+ with PHPDoc annotations, you can run static analysis automatically after Phase 1 builds using an `AfterBuildHook` (if the hook throws a `RuntimeException`, `tphp build` exits with code `1`):

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Build;

use RuntimeException;
use TypePHP\Lang\Build\AfterBuildHook;

final class RunStaticCheckHook implements AfterBuildHook
{
    /**
     * @param list<string> $emittedFiles
     */
    public function afterBuild(array $emittedFiles, ?string $outDir): void
    {
        if ($emittedFiles === []) {
            return;
        }

        $cmd = escapeshellarg(\PHP_BINARY) . ' vendor/bin/tphp check --no-progress';
        passthru($cmd, $exitCode);

        if ($exitCode !== 0) {
            throw new RuntimeException("Static analysis failed with exit code {$exitCode}.");
        }
    }
}
```

::: warning Current Limitation: Squished One-Line Multi-Tag DocBlocks
To preserve exact 1-to-1 line numbers with `.tphp` sources, Phase 1 runtime and AOT output (`tphp build`) squishes multiple generated tags onto a single line:

```php
/** @template T @param T $x @return T */ function id(mixed $x): mixed
```

**Static analysis tools (PHPStan, Psalm, and Mago) do not currently support multiple `@tags` squished onto one line**: their PHPDoc parsers treat everything after the first tag as part of the first tag's description text. Native PHP 8.3+ hints and single-tag declarations (`/** @var positive-int */`, `/** @param non-empty-string $s */`) work out of the box, while multi-tag declarations require expanded multi-line PHPDocs.

**Recommended workflow:** Run **`vendor/bin/tphp check`** (documented above) for first-class **PHPStan** or **Psalm** analysis with expanded multi-line PHPDocs, native `.tphp` NEON/XML baseline rewriting, whole-workspace result caching, and exact `.tphp:line[:col]` remapping (and invoke it from CI or an `AfterBuildHook`). Built-in `MagoAdapter` support is planned on the roadmap.
:::

## Proxied TypePHP Runtime Commands

`tphp` proxies TypePHP's `cache:*` and `report:*` commands with `tphp` usage formatting:

* **Cache warming (`cache:warm`, `cache:clear`, `cache:rebuild`):** `Lang::restoreEnabledForCacheWarm()` restores instrumentation when `auto_boot => false` disabled it, while still respecting an explicit `'enabled' => false`.
* **Audit reports (`report` / `report:show`, `report:merge`, `report:clear`):** Manage deduplicated JSON audit reports identically to `vendor/bin/typephp`.

See the core [CLI Commands Reference](/docs/getting-started/cli-commands) for output formats and CI usage.
