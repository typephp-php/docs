---
title: "Installation & Requirements"
description: "Install TypePHP Lang (typephp/lang) via Composer on PHP 8.3+. Learn how the two-phase .tphp pipeline, require-dev AOT builds, global tphp shims, and mixed .php/.tphp projects work."
---

# Installation & Requirements

TypePHP Lang (`typephp/lang`) is a structural **`.tphp` to PHP 8.3+ transpiler**, formatter, and LSP proxy built on top of `typephp/typephp`.

## Requirements

* **PHP `^8.3`** (required for DNF native type lowering, native typed class constants, and modern PHP 8.3+ syntax output)
* **`typephp/typephp`** (declared as a Composer dependency of `typephp/lang`)

> **Note:** Core `typephp/typephp` supports PHP 8.1+, while `typephp/lang` targets PHP 8.3+ so lowered native type hints can emit valid PHP 8.3 DNF unions such as `(Countable&ArrayAccess)|null`.

## Installing via Composer

For local development, testing, and CI/CD pipelines (recommended, similar to TypeScript):

```bash
composer require --dev typephp/lang
```

If you want `typephp/typephp` runtime enforcement to remain active in production after uninstalling `typephp/lang`, also require `typephp/typephp` directly:

```bash
composer require typephp/typephp
composer require --dev typephp/lang
```

::: warning Build Before Uninstalling `typephp/lang`
When `typephp/lang` is installed in `require-dev` and removed in production (`composer install --no-dev`), PHP can no longer autoload or transpile `.tphp` files on the fly. **Always run `vendor/bin/tphp build --force --strict --no-hooks` before uninstalling `typephp/lang` or deploying with `--no-dev`, and restart PHP / clear `opcache.file_cache` afterward.** See [CLI Commands, AOT Builds & Production Deployments](/lang/docs/toolchain/cli-and-builds) for Plan A (`dist/`), Plan B (`--side-by-side` + `bridge:remove`), Symfony, and Laravel deployment recipes.
:::

## Pre-1.0 Stability Notice

`typephp/lang` is currently in active pre-1.0 development. It has been **dogfooded in production** using AOT-compiled builds, so the core pipeline is battle-tested in real applications. However, you should still **test thoroughly** before relying on it in mission-critical production traffic (especially JIT transpilation), and expect occasional **breaking changes** to configuration, CLI flags, formatter defaults, or syntax edge cases until `1.0` stabilizes. Pin your version constraint carefully and review release notes before upgrading.

## Design Philosophy

`typephp/lang` does not apologize for lacking a static ahead-of-time type checker, and it does not pretend PHP is a statically compiled language. Instead, it leans directly into what PHP is actually good at:

1. **Embrace PHP's dynamic runtime instead of replacing it:**
   PHP is built for the Zend Engine, Composer autoloading, dynamic dispatch, magic methods, and rapid iteration. Rather than trapping your codebase in a static subset or bolting on an external C#/Rust/C++ compiler toolchain, `.tphp` stays 100% PHP and lowers structurally to standard PHP 8.3+ with PHPDoc annotations.
2. **Stay consistent with how PHP's native type system works:**
   Native PHP enforces parameter, return, and property types **at runtime** when values cross boundaries. `typephp/lang` extends that exact contract to generics (`\WeakMap` reification), refinements (`positive-int`), array shapes, callables, `mutates` typestates, and `out` parameters. Every violation fails consistently with a standard `TypeError` on the exact 1-to-1 `.tphp` line, while `tphp lsp` intentionally suppresses static type-inference noise so you can write expressive dynamic PHP without fighting a linter.
3. **Turn PHP's live heap and JIT workflow into an advantage:**
   Because types live at runtime alongside PHP's garbage-collected objects, you get capabilities static compilers struggle to express cleanly: in-place `mutates` typestates visible across shared aliases, generic bindings that survive untyped `mixed` layers, direct `<T>` calls on standard `@template` `.php` libraries without `.d.ts` overlays, and instant edit-and-run execution via JIT (`StreamWrapper` + `TphpAutoloader`) with `tphp build` kept strictly optional for production.

### Three Ways to Run `.tphp`

The exact same `.tphp` codebase supports three adoption modes via `typephp.php` and `composer.json`:

* **Static-only (erased generics, zero runtime cost):** `'enabled' => false` + `vendor/bin/tphp check` (both `typephp/lang` and `typephp/typephp` in `require-dev`).
* **Hybrid (runtime checks in dev/tests + static analysis in CI, zero prod cost):** `'enabled' => true` in dev/tests + `tphp check` in CI, AOT-built for prod with both packages in `require-dev`.
* **Full (static + live runtime reification):** `tphp check` in CI + `typephp/typephp` in `require` so `\WeakMap` generics, refinements, shapes, `out`, and `mutates` stay active in production.

## The Two-Phase Pipeline

Every `.tphp` file passes through two clean, decoupled stages:

```mermaid
flowchart TD
    A["`**Source File (.tphp)**
    *Lines 1..N*`"] --> B["`**Phase 1: TypePHP\Lang Transpiler**
    *Pure \PhpToken byte-offset patching*
    *JIT via StreamWrapper OR AOT via tphp build*`"]
    B --> C["`**Pure Valid PHP 8.3+ & PHPDoc**
    *Exact 1:1 line numbers preserved*`"]
    C --> D{"TypePHP Enabled?"}
    D -->|No / Uninstalled| E["`**Zend Engine**
    *Native PHP 8.3+ types active*`"]
    D -->|Yes / Included| F["`**Phase 2: TypePHP Runtime Engine**
    *WeakMap reified generics & full PHPDoc enforcement*`"]

    style A fill:#7c3aed,color:#fff,stroke-width:0px
    style B fill:#1e293b,color:#e2e8f0,stroke:#7c3aed
    style C fill:#0284c7,color:#fff,stroke-width:0px
    style E fill:#475569,color:#fff,stroke-width:0px
    style F fill:#10b981,color:#fff,stroke-width:0px
```

1. **Phase 1 (Structural Transpilation):** Patches only `.tphp` syntax using non-overlapping byte offsets (`PatchSet`), injects `declare(strict_types=1);`, lowers native PHP 8.3+ hints, and emits squished same-line PHPDocs with exact 1-to-1 line numbers. Untouched PHP stays byte-for-byte identical.
2. **Phase 2 (Runtime Enforcement):** Passes the emitted PHP directly into `typephp/typephp` for `\WeakMap` reification, typed arrays, shapes, refinements, property hooks, and typestates. Both phases are cached together on disk.

## Global `tphp` CLI Shims & Docker Behavior

`typephp/lang` never installs global shims automatically during Composer lifecycle scripts or runtime `bootstrap.php`. If you want short `tphp` commands without the `vendor/bin/` prefix, install the user-global `tphp` launcher shim (and `tphp.bat` on Windows) explicitly once:

```bash
vendor/bin/tphp shim:install
```

`ShimInstaller` installs idempotently inside writable user `PATH` directories under `$HOME` (such as `~/.local/bin`):

* Never rewrites unchanged shim files or touches shell rc files (`~/.bashrc`, `~/.zshrc`).
* Always keeps `vendor/bin/tphp` intact.
* Delegates to `./bin/tphp` or `./vendor/bin/tphp` in the current working directory first.
* Remove any installed global shims anytime with `tphp shim:uninstall`.

::: info Docker & CI Behavior
In Docker containers and CI scripts (where `$HOME/.local/bin` is rarely on `PATH`), always invoke **`vendor/bin/tphp`** directly.
:::

## Automatic Bootstrapping & Mixing `.php` / `.tphp`

Requiring Composer's `vendor/autoload.php` loads `src/bootstrap.php`, which detects the active execution mode (`full`, `preprocessor`, or `skip`) automatically:

* **Normal scripts, web apps, and serial/worker tests (`full`):** Registers `TphpAutoloader`, hooks `Transpiler::transpile` into `TypePHP::registerPreprocessor()`, and boots `TypePHP`.
* **Parallel test coordinators (`preprocessor`):** Transpiles `.tphp` test files for discovery (for example in `pest --parallel` and `paratest`) while letting worker processes run full Phase 1 + Phase 2 checks.
* **Static analysis & tooling binaries (`skip`):** Stands down for tools like `phpstan`, `psalm`, `pint`, and `composer`.

You can freely mix `.php` and `.tphp` files inside the same Composer package. If a compiled `.php` file sits beside a `.tphp` file with the same base name, Composer autoloading symmetrically defers to the `.php` file for both PSR-4 and classmap entries.

::: warning Migrating Existing `.php` Files
All `.tphp` files automatically enforce `declare(strict_types=1);` and forbid `strict_types=0`. If an existing `.php` file relies on PHP's default weak typing and type juggling (for example, passing numeric strings to `int` parameters), keep it as `.php` until you add explicit casts or clean up those call sites.
:::

See [Composer Autoloading & Testing](/lang/docs/toolchain/autoloading-and-testing) for details.

## Next Steps

* Run your first `.tphp` file in the [Quick Start](/lang/docs/getting-started/quick-start) guide.
* Set up `typephp.php` under the `'lang'` key in [Configuration](/lang/docs/getting-started/configuration).