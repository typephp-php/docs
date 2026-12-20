---
title: "Installation & Requirements"
description: "Install TypePHP Lang (typephp/lang) via Composer on PHP 8.2+. Learn how the two-phase .tphp pipeline, global tphp shims, and mixed .php/.tphp projects work."
---

# Installation & Requirements

TypePHP Lang (`typephp/lang`) is a structural **`.tphp` to PHP 8.2+ transpiler**, formatter, and LSP proxy built on top of `typephp/typephp`.

## Requirements

* **PHP `^8.2`** (required for DNF native type lowering and modern PHP 8.2+ syntax output)
* **`typephp/typephp`** (declared as a hard Composer dependency and installed automatically)

> **Note:** Core `typephp/typephp` supports PHP 8.1+, while `typephp/lang` targets PHP 8.2+ so lowered native type hints can emit valid PHP 8.2 DNF unions such as `(Countable&ArrayAccess)|null`.

## Installing via Composer

For local development, testing, and CI pipelines (recommended):

```bash
composer require --dev typephp/lang
```

If you also run `.tphp` files directly via JIT in staging or internal applications, install it as a regular dependency instead:

```bash
composer require typephp/lang
```

::: tip Dev-Only Deployments with AOT Builds
Because `.tphp` compiles to plain PHP 8.2+ with PHPDoc annotations, you can keep `typephp/lang` in `require-dev` and run `tphp build` during deployment. Compiled `.php` output runs natively on Zend Engine and OPcache even when runtime checking is disabled.
:::

## Pre-1.0 Stability Notice

`typephp/lang` is currently in active pre-1.0 development. It is recommended for development, Pest/PHPUnit suites, CI pipelines, and internal tools. Test thoroughly before relying on JIT transpilation in mission-critical production traffic.

## The Two-Phase Pipeline

Every `.tphp` file passes through two clean, decoupled stages:

```mermaid
flowchart TD
    A["`**Source File (.tphp)**
    *Lines 1..N*`"] --> B["`**Phase 1: TypePHP\Lang Transpiler**
    *Pure \PhpToken byte-offset patching*
    *JIT via StreamWrapper OR AOT via tphp build*`"]
    B --> C["`**Pure Valid PHP 8.2+ & PHPDoc**
    *Exact 1:1 line numbers preserved*`"]
    C --> D{"TypePHP Enabled?"}
    D -->|No / Excluded| E["`**Zend Engine**
    *Native PHP 8.2+ types active*`"]
    D -->|Yes / Included| F["`**Phase 2: TypePHP Runtime Engine**
    *WeakMap reified generics & full PHPDoc enforcement*`"]

    style A fill:#7c3aed,color:#fff,stroke-width:0px
    style B fill:#1e293b,color:#e2e8f0,stroke:#7c3aed
    style C fill:#0284c7,color:#fff,stroke-width:0px
    style E fill:#475569,color:#fff,stroke-width:0px
    style F fill:#10b981,color:#fff,stroke-width:0px
```

1. **Phase 1 (Structural Transpilation):** Patches only `.tphp` syntax using non-overlapping byte offsets (`PatchSet`), injects `declare(strict_types=1);`, lowers native PHP 8.2+ hints, and emits squished same-line PHPDocs with exact 1-to-1 line numbers. Untouched PHP stays byte-for-byte identical.
2. **Phase 2 (Runtime Enforcement):** Passes the emitted PHP directly into `typephp/typephp` for `\WeakMap` reification, typed arrays, shapes, refinements, property hooks, and typestates. Both phases are cached together on disk.

## Global `tphp` CLI Shims (`ShimInstaller`)

When Composer finishes running `post-autoload-dump`, `ShimInstaller` idempotently installs a global `tphp` launcher shim (and `tphp.bat` on Windows) so you can run `tphp` directly without typing `vendor/bin/tphp`:

* Never runs during runtime `bootstrap.php`.
* Never rewrites unchanged shim files or touches shell rc files (`~/.bashrc`, `~/.zshrc`).
* Always keeps `vendor/bin/tphp` intact.

To opt out of global shim installation, set `TPHP_NO_SHIM=1`:

```bash
TPHP_NO_SHIM=1 composer install
```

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
