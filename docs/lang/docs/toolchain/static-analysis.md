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

::: info Analyzes Plain `.php` and `.tphp` Files Equally
`tphp check` is not limited to `.tphp` files. Plain `.php` files are mirrored into the same shadow workspace and analyzed side by side with `.tphp` files in one unified PHPStan pass, including cross-file calls in both directions (`.php` ↔ `.tphp`). Diagnostics in plain `.php` files are reported under their original relative `.php` paths untouched.
:::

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
| **Typed local variables (`Type $x = ...;`)** | `/** @var Type $x */ $x = ...;` | One-shot assertion/narrowing at the assignment site only (not persistent across reassignments) | Persistent contract across reassignment, compound ops, and destructuring |
| **Assigned generic `new` (`$b = new Box<T>()`)** | `/** @var Box<T> $b */ $b = new Box();` | Recognized on `$b` as an inline `@var` tag | Prebound before `__construct()` executes |
| **Unassigned / inline generic `new` (`foo(new Box<T>())`)** | `/** @var Box<T> */ new Box()` | **Ignored** (PHPStan only reads `@var` on assignments/properties/standalone vars) | Prebound before `__construct()` executes |
| **Call-site binding (`fn<T>()`, `$o->m<T>()`, FCCs)** | `/** @template-bind <T> */` | **Ignored** (falls back to PHPStan's normal argument inference) | Enforced explicitly (incl. wildcard `*` slots) |

## PHPStan-Specific Limitations & Workarounds

Because `tphp check` delegates directly to PHPStan using standard PHPDoc tags, three `.tphp` constructs behave differently under PHPStan than under TypePHP's runtime engine:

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

PHPStan does not recognize `@template-bind`, so those explicit `<...>` arguments are ignored. PHPStan falls back strictly to normal argument/context-based generic inference (for example, `id<positive-int>(-5)` is inferred from `-5` rather than rejected against `positive-int`, and `emptyBox<Dog>()` stays unresolved unless captured into a typed variable, property, or return slot).

* **Workaround:** Assign factory results to a typed local (`Box<Dog> $box = emptyBox<Dog>();`), type the enclosing function's parameter/return signature, or rely on `typephp/typephp` runtime enforcement for explicit `@template-bind` checks.

### 2. Unassigned / Inline Generic `new Box<T>(...)` Annotations Are Ignored

When a generic `new` expression is **assigned straight to a variable** (`$b = new Box<int>(1);`), `.tphp` emits `/** @var Box<int> $b */ $b = new Box(1);`, which PHPStan understands.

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

PHPStan only supports `@var` on variable assignments, properties, and standalone variable statements, not inline on arbitrary expressions. As a result, PHPStan ignores the inline `/** @var ... */` and infers generics purely from constructor arguments (meaning `new Box<Dog>()` with no arguments stays unresolved, and `new Box<positive-int>(-5)` is inferred as `Box<-5>` rather than failing against `positive-int`).

* **Workaround:** Assign to a local variable first when PHPStan needs the explicit generic argument:

```tphp
$box = new Box<Dog>(new Dog());
consume($box);
```

### 3. Typed Local Variables Are Treated as One-Shot `@var` Assertions, Not Persistent Contracts

At runtime, TypePHP treats `positive-int $x = 1;` as a persistent lexical variable contract across subsequent assignments (`$x = -5;` throws a `TypeError`).

PHPStan, however, treats the emitted `/** @var Type $x */ $x = ...;` tag as a **one-shot type assertion / narrowing cast** at that single assignment point:

```tphp
positive-int $count = getCount(); // Emits: /** @var positive-int $count */ $count = getCount();
$count = -5;                      // PHPStan accepts this! It simply re-infers $count as -5.
$count = 'oops';                  // PHPStan accepts this too until a downstream consumer expects int.
```

* By default, PHPStan only validates an inline `@var` tag against the **native** type of the RHS expression (and against PHPDoc types too when `reportWrongPhpDocTypeInVarTag: true` is enabled in `phpstan.neon`). In PHPStan's model, `@var` is meant for narrowing/overriding an expression's type at that line, PHPStan **trusts** it and does **not** persist it as an invariant across later reassignments.
* For uninitialized declarations (`positive-int $count;`, emitted as `/** @var positive-int $count */ null;`), PHPStan sees a standalone `@var` before `null;` and does not bind later assignments to `positive-int`.

* **Workaround:** Use typed **parameters**, **return types**, and **class properties** for contracts PHPStan must enforce everywhere, or keep `typephp/typephp` enabled in dev/tests (Hybrid / Full mode) to enforce persistent local variable contracts at runtime.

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

For `.tphp`-specific semantic differences under PHPStan, see [PHPStan-Specific Limitations & Workarounds](#phpstan-specific-limitations-workarounds) above.

* **PHPStan adapter shipped today; Psalm & Mago planned:** `ShadowChecker` is analyzer-agnostic via `AnalyzerAdapter` (`src/Internal/Check/AnalyzerAdapter.php`). `PsalmAdapter` and `MagoAdapter` are on the post-v0.1 roadmap.
* **`--generate-baseline` not yet redirected:** Running `tphp check -- --generate-baseline` currently writes inside `$shadowRoot` rather than your project root.
* **Inline NEON map items:** Block-style `path:` / `paths:` / `excludePaths:` / `scanFiles:` / `bootstrapFiles:` and inline `[...]` lists rewrite `.tphp` → `.php` automatically; inline NEON map items (such as `- { message: '...', path: '...' }`) are not rewritten.
* **Editor integration:** `tphp lsp` stays intentionally fast and structural (suppressing static type-mismatch noise during typing). Run `vendor/bin/tphp check` from your terminal, task runner, or CI for full whole-program static analysis.

## Related Documentation

* CLI overview & AOT builds: [CLI, AOT Builds & Deployments](/lang/docs/toolchain/cli-and-builds)
* Formatter (`tphp fmt`): [Formatter (`tphp fmt`)](/lang/docs/toolchain/formatter)
* Editor plugins & Tier A LSP warnings: [Editor Plugins & LSP](/lang/docs/ide/lsp-and-editors)
* SourceMap relocations & `lspMode`: [Architecture & Source Maps](/lang/docs/reference/architecture-and-sourcemaps)
