---
title: "Static Analysis (tphp check & PHPStan)"
description: "Run PHPStan on .tphp and .php files together via tphp check with expanded multi-line PHPDocs, native .tphp baseline rewriting, Larastan/Symfony/Doctrine compatibility, erased static-only mode, and clickable file.tphp:line diagnostics."
---

# Static Analysis (`tphp check`)

`tphp check` runs real static analysis (**PHPStan** today; Psalm & Mago planned) across both `.tphp` and plain `.php` files **without giving up exact 1-to-1 line numbers** in JIT runtime execution or `tphp build` output.

Because it delegates straight to PHPStan, it inherits your existing ecosystem immediately: **Larastan**, **`phpstan-symfony`**, **`phpstan-doctrine`**, **`phpstan-phpunit`**, strict rules, and `phpstan-baseline.neon`.

## Quick Start

```bash
vendor/bin/tphp check                            # Auto-detects analyzer & phpstan.neon*
vendor/bin/tphp check --tool=phpstan             # Explicit analyzer (currently: phpstan)
vendor/bin/tphp check app/ src/Box.tphp          # Check specific paths (.tphp mapped automatically)
vendor/bin/tphp check --format=json              # Machine-readable JSON output
vendor/bin/tphp check --format=github            # GitHub Actions PR annotations (CI)
vendor/bin/tphp check --no-progress              # Disable transient stderr progress bar/spinner
vendor/bin/tphp check --fresh                    # Rebuild the shadow workspace from scratch
vendor/bin/tphp check --shadow-dir=/tmp/tphp-sa  # Custom scratch directory
vendor/bin/tphp check app -- --level=max         # Forward raw flags after `--`
```

::: tip Zero Silent Level-`0` Runs
If no static analyzer is installed, or if no config file (`phpstan.neon`, `phpstan.neon.dist`, `phpstan.dist.neon`, or `--configuration`/`-c`) and no explicit CLI paths are provided, `tphp check` fails fast **before** creating a shadow directory with an actionable install or `phpstan.neon` / `-- --level=max` hint rather than silently passing at level `0`.
:::

## Three Enforcement Modes (One `.tphp` Codebase)

Because Phase 1 always lowers `.tphp` to valid PHP 8.3+ native hints + standard PHPDocs, you control how much happens statically vs. at runtime:

| Mode | `typephp.php` | `composer.json` | Runtime Cost | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Static-only (erased generics)** | `'enabled' => false` | `typephp/lang` + `typephp/typephp` in `require-dev` | **Zero** (native PHP 8.3+ hints only) | TypeScript/Tyhp-style workflows relying entirely on PHPStan in CI/dev |
| **Hybrid (recommended default)** | `'enabled' => true` in dev/tests | `typephp/lang` + `typephp/typephp` in `require-dev` | **Zero in prod** (AOT-compiled plain PHP) | Catching dynamic JSON/DB/API bugs in dev/tests while shipping zero-overhead prod PHP |
| **Full (static + runtime reified)** | `'enabled' => true` | `typephp/lang` in `require-dev`, `typephp/typephp` in `require` | Active `\WeakMap` & PHPDoc guards | Strict live runtime enforcement (`throw` or `report` audit mode) in production |

## CLI Flags

| Flag | Behavior |
| :--- | :--- |
| **`--tool=auto\|phpstan`** | Select the analyzer (`auto` prefers an analyzer with a matching config file, then the first installed binary). |
| **`--format=text\|json\|github`** | `text` (default): grouped per-file cards with clickable `file.tphp:line[:col]` links, resolved `Paths`, and duration. `json`: `{ tool, ok, diagnostics[, error] }`. `github`: GitHub Actions `::error` / `::warning` annotations (empty output when clean). |
| **`--no-progress`** | Disables the live `stderr` progress bar and spinner. Auto-disabled on `--format=json\|github`, `CI=1`, `TERM=dumb`, non-TTY pipes, and non-VT100 Windows consoles. |
| **`--shadow-dir=dir`** | Override the isolated scratch directory (defaults to `<tmp>/tphp-check-<hash>`, separate from `tphp lsp`'s `tphp-lsp-<hash>`). |
| **`--fresh`** | Safely deletes and rebuilds the shadow workspace (preserving symlinked/NTFS-junction `vendor/` targets) before syncing. |
| **`[paths...]`** | Optional explicit files/directories (`.tphp` paths map automatically to shadow `.php` files). Non-existent targets fail fast before syncing. |
| **`-- <extra-args>`** | Forwarded verbatim to the analyzer (for example, `-- --level=8 --memory-limit=1G`). |

## Why `tphp check` Exists (vs. Running PHPStan Directly on `dist/`)

To preserve exact 1-to-1 line numbers with `.tphp` sources, runtime (JIT) and AOT (`tphp build`) output squishes multiple PHPDoc tags onto a single line:

```php
// Default runtime / AOT output (1:1 lines, NOT split by line-oriented PHPDoc parsers):
/** @template T @param T $x @return T */ function id(mixed $x): mixed
```

Line-oriented static analyzers (PHPStan, Psalm, Mago) treat everything after the first `@tag` on a single line as description text. **`tphp check`** solves this automatically without sacrificing 1-to-1 lines anywhere else:

1. Mirrors `composer.json`, `composer.lock`, `vendor/` (symlink or unprivileged Windows NTFS junction), handwritten `.php` files, `*.stub` files, and **`lspMode: true` expanded multi-line PHPDocs** into `<tmp>/tphp-check-<hash>`.
2. Tracks `.tphp-version` (`Transpiler::CACHE_VERSION`) for automatic upgrade invalidation, skips `.git`, `vendor`, `node_modules`, `build`, `dist`, `.tphp-lsp`, `.tphp-check`, and project-root `storage/`, `var/`, `cache/`, and prunes deleted files.
3. Reuses `HierarchySymbolScanner::extractFileRelations()` for **transitive ancestor invalidation** when `.tphp` or `.php` parent classes change.
4. Fails immediately on `TranspileError`s inside checked `.tphp` files with exact line/column locations rather than passing broken PHP to PHPStan.
5. Lazily computes `SourceMap` **only for `.tphp` files with diagnostics**, using `relocations()` when PHPStan omits columns so errors on hoisted `@template`, `@param`, `@return`, `@var`, `@phpstan-type`, and `@phpstan-self-out` (`mutates`) tags map back to exact clickable `.tphp:line` locations.
6. Scrubs temporary shadow directory prefixes (including Windows mixed slashes/casing and `\\?\` verbatim paths) from raw analyzer errors.

## `phpstan.neon` & Native `.tphp` Baseline Support

Write your `phpstan.neon`, `phpstan.neon.dist`, `phpstan.dist.neon`, and `phpstan-baseline.neon` using normal `.tphp` paths, **`tphp check` never modifies your real config files**:

```neon
includes:
    - phpstan-baseline.neon

parameters:
    level: max
    paths:
        - src
        - app
```

When copying `*.neon` / `*.neon.dist` files into the shadow workspace, `PhpStanAdapter` automatically rewrites `.tphp` → `.php` on shadow copies only inside:

* `path:` (e.g. `ignoreErrors` / baseline entries)
* `paths:` (both block lists and inline `[...]` lists)
* `excludePaths:` (`analyse:` and `analyseAndScan:`)
* `scanFiles:`
* `bootstrapFiles:`

Comments, `message:` regex patterns, `fileExtensions`, and unrelated keys remain untouched. The header `Paths` display resolves `parameters.paths` across `--configuration` / `-c`, `includes:` (skipping `vendor/`), and `paths!:` overrides.

## Static vs. Runtime Feature Parity

| `.tphp` Feature | Emitted PHPStan Tag / Hint | `tphp check` (PHPStan) | `typephp/typephp` (Runtime) |
| :--- | :--- | :---: | :---: |
| **Generics, bounds, defaults, variance** | `@template*`, `@extends`, `@implements`, `@use` | Checked | Reified (`\WeakMap`) |
| **Scalar refinements & ranges** | `positive-int`, `non-empty-string`, `int<1, 10>`, etc. | Checked | Enforced |
| **Array shapes & callables** | `array{...}`, `\Closure(...): ...`, `callable(...)` | Checked | Enforced |
| **Type aliases & imports** | `@phpstan-type`, `@phpstan-import-type` | Checked | Enforced |
| **Out parameters (`out Type &$v`)** | `@param-out` (`mixed &$v`) | Checked | Enforced |
| **Typestates (`mutates`)** | `@phpstan-self-out` | Checked on the call target variable | Enforced across **all shared aliases** in RAM |
| **Call-site binding (`fn<T>()`, `new Box<T>()`)** | `@template-bind`, `@var` | Inferred statically (`@template-bind` is TypePHP-specific) | Enforced explicitly (incl. wildcard `*` slots) |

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

`src/Session.tphp:21` stays uninterrupted inside a single ANSI span so Ctrl+Click / Cmd+Click jumps straight to line 21 in VS Code, PhpStorm, Windows Terminal, iTerm2, Ghostty, and WezTerm.

### JSON Output (`--format=json`)

```json
{
    "tool": "phpstan",
    "ok": false,
    "diagnostics": [
        {
            "file": "src/Session.tphp",
            "line": 21,
            "column": 0,
            "severity": "error",
            "code": "argument.type",
            "source": "phpstan",
            "message": "Parameter #1 $session expects Session<'auth'>, Session<'guest'> given."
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

      - name: Run tphp check (PHPStan)
        run: vendor/bin/tphp check --format=github
```

*(Note: `Lang::resolveBootMode()` automatically enters `'skip'` mode when PHPStan executes inside the shadow workspace, so TypePHP does not instrument PHPStan itself.)*

### Cleaning the Shadow Cache

`tphp check` stores its persistent scratch directory at `<tmp>/tphp-check-<hash>` (separate from `tphp lsp`'s `tphp-lsp-<hash>`). Remove both safely anytime without touching real `vendor/` directories:

```bash
vendor/bin/tphp clean --shadow        # Current project only
vendor/bin/tphp clean --shadow --all  # All managed tphp-lsp-* & tphp-check-* dirs in temp
```

## Current Limitations & Roadmap

* **PHPStan adapter shipped today; Psalm & Mago planned:** `ShadowChecker` is analyzer-agnostic via `AnalyzerAdapter` (`src/Internal/Check/AnalyzerAdapter.php`). `PsalmAdapter` and `MagoAdapter` are on the post-v0.1 roadmap.
* **`--generate-baseline` not yet redirected:** Running `tphp check -- --generate-baseline` currently writes inside `$shadowRoot` rather than your project root.
* **Inline NEON map items:** Block-style `path:` / `paths:` / `excludePaths:` / `scanFiles:` / `bootstrapFiles:` and inline `[...]` lists rewrite `.tphp` → `.php` automatically; inline NEON map items (such as `- { message: '...', path: '...' }`) are not rewritten.
* **Editor integration:** `tphp lsp` stays intentionally fast and structural (suppressing static type-mismatch noise during typing). Run `vendor/bin/tphp check` from your terminal, task runner, or CI for full whole-program static analysis.

## Related Documentation

* CLI overview & AOT builds: [CLI, AOT Builds & Deployments](/lang/docs/toolchain/cli-and-builds)
* Formatter (`tphp fmt`): [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter)
* Editor plugins & Tier A LSP warnings: [Editor Plugins & LSP](/lang/docs/ide/lsp-and-editors)
* SourceMap relocations & `lspMode`: [Architecture & Source Maps](/lang/docs/reference/architecture-and-sourcemaps)
