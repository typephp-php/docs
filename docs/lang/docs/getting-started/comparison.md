---
title: "Comparison with PHP Supersets, Subsets & Compilers"
description: "Compare TypePHP Lang (.tphp) with xphp, mrsuh/php-generics, userland-php-generics, Pre/Yay!, Phabel, Swoole TypePHP, elephc, KPHP, PeachPie, Zephir, Hack, and Phel."
---

# Comparison with PHP Supersets, Subsets & Compilers

PHP has attracted many attempts to add generics, stronger typing, custom syntax, or native-binary performance. They generally fall into four buckets: **pure-PHP supersets/transpilers**, **general preprocessors**, **static subsets / AOT compilers**, and **separate dialects or runtimes**.

> Looking for comparisons with **PHPStan, Psalm, Phan, Mago, `webmozart/assert`, Valinor, PSL, or Box Augmented Types**? See the core [Comparison with Other Tools](/docs/comparison) page.

## At a Glance

| Project | Category | Output / Runtime | Full PHP 8.2+ Compat? | Generic Strategy | Dedicated LSP / IDE Support | License |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| **`typephp/lang` (`.tphp`)** | Typed PHP superset | PHP 8.2+ + PHPDoc (Zend Engine) | **Yes** | Runtime reified (`\WeakMap`) | **Yes** (`tphp lsp`, VS Code, PhpStorm) | MIT |
| **`xphp`** | Generic superset transpiler | Vanilla PHP (Zend Engine) | Yes (transpiled) | Compile-time monomorphization | No built-in LSP | N/A *(early v0.1)* |
| **`mrsuh/php-generics`** | Generic transpiler | Generated PHP in `cache/` | Yes (with build step) | Monomorphization or erasure | No | MIT |
| **`lisachenko/userland-php-generics`** | FFI / Z-Engine PoC | Zend Engine (`ext-ffi`) | PHP 8.4+ *(experimental)* | Runtime `zend_class_entry` cloning | Stub generator for PHPStan | MIT |
| **Pre (`preprocess.io`) / Yay!** | Macro preprocessor | Standard PHP (Zend Engine) | Yes | Macro-defined (not built-in) | No *(hard for IDEs)* | Open source |
| **Phabel** | Version/syntax transpiler | Downleveled PHP | Yes (Composer hook) | Not the primary focus | Standard PHP IDEs | Open source |
| **Swoole TypePHP (`swoole/typephp`)** | AOT compiler | C++17 → native binary / `.so` / WASI | **No** (static subset) | Compile-time C++ lowering | Standard PHP / stubs | GPL-3.0 |
| **`elephc`** | AOT compiler | Native assembly (no Zend Engine) | **No** (static subset) | Static subset | Standard PHP | MIT |
| **KPHP** | AOT compiler | C++ → Linux native binary | **No** (strict subset) | Compile-time inference | KPHPStorm plugin | GPL-3.0 |
| **PeachPie** | Cross-runtime compiler | .NET IL assemblies (CLR) | Broad (incl. legacy) | .NET interop | Visual Studio / Roslyn | Apache-2.0 |
| **Zephir** | Extension language | C → PHP extension (`.so` / `.dll`) | **No** (PHP-like DSL) | C-extension types | Community tools | MIT |
| **Hack / HHVM** | Separate language & VM | HHVM bytecode | **No** *(dropped PHP after 3.24)* | Erased + reified generics | Yes (`hh_client`) | MIT |
| **Phel** | Lisp-to-PHP language | PHP (Zend Engine) | Separate Lisp syntax | Dynamic FP + persistent structures | Yes (VS Code ext) | Open source |

---

## 1. PHP Generic Supersets & Transpilers

These projects are the closest philosophical peers to `typephp/lang`: they all aim to bring generic syntax to the standard Zend Engine without forcing you onto a different virtual machine.

### `xphp` ([`xphp-lang/xphp`](https://github.com/xphp-lang/xphp))

`xphp` transpiles `.xphp` files into vanilla PHP using **compile-time monomorphization**: writing `class Box<T>` and `new Box<User>()` (or turbofish `new Box::<Plastic>()`) stamps out a concrete PHP class per instantiation (`final class T_... implements \App\Box`) with native PHP type hints and zero runtime dependency.

* **Where `xphp` shines:** Zero runtime wrapper or validator dependency in the generated code, real native PHP `TypeError`s, and concrete reflection types on every specialized class.
* **How `typephp/lang` differs:** Monomorphization creates a separate concrete class for every instantiation, and `xphp` intentionally bans `array<K, V>` syntax. `typephp/lang` keeps a single class using `\WeakMap` reification so it can also express typed arrays, array shapes, scalar refinements (`positive-int`, `int<1, 100>`), arrow callables, multi-line auto-capturing `fn (...) { ... }` closures, `mutates` typestates, and `out` parameters, along with a dedicated `tphp lsp` server for VS Code and PhpStorm.

### `mrsuh/php-generics` ([GitHub](https://github.com/mrsuh/php-generics))

An autoloader/build-time transpiler supporting both monomorphization (`BoxForInt`, `BoxForString` generated into `cache/`) and type-erasure modes via `composer dump-generics` + `composer dump-autoload`.

* **Where it shines:** Simple setup for experimenting with class-level `<T>` generation on older PHP (`>= 7.4`).
* **How `typephp/lang` differs:** Requires running a separate generation step (`composer dump-generics`) whenever usages change, generates renamed classes in monomorphization mode, and has no dedicated LSP, formatter, or rich PHPDoc refinement/shape syntax.

### `lisachenko/userland-php-generics` ([GitHub](https://github.com/lisachenko/userland-php-generics))

An experimental MIT-licensed proof of concept (requiring PHP `^8.4`, `ext-ffi`, and `lisachenko/z-engine`) that deep-clones a template's `zend_class_entry` at runtime, rewrites `zend_type` slots, and shares compiled method `op_array`s via refcount. It uses `#[TemplateParameter]` attributes and `Box::of('int')` rather than `<T>` syntax.

* **Where it shines:** Publishes real Zend Engine memory benchmarks proving shared `op_array` specialization is much cheaper than generating full copies of PHP classes.
* **How `typephp/lang` differs:** `typephp/lang` needs no `ext-ffi` or Zend internals manipulation, runs on standard PHP 8.2+ anywhere Composer runs, provides clean `<T>` syntax + IDE support, and covers shapes, refinements, callables, and typestates beyond class templates.

### `TimeToogo/PHP-Generics` ([GitHub](https://github.com/TimeToogo/PHP-Generics))

An older autoloading preprocessor using `.generic.php` files and `__TYPE__` magic constant substitution to emit concrete class files. Historical prior art with no modern PHP 8 syntax, LSP, or refinement support.

---

## 2. General PHP Preprocessors & Syntax Transpilers

### Pre (`preprocess.io`) & Yay! ([`marcioAlmada/yay`](https://github.com/marcioAlmada/yay))

`Yay!` is a parser-combinator macro preprocessor that lets you invent custom PHP syntax extensions distributed as Composer packages, which `Pre` automates on `.pre` files.

* **Where they shine:** Maximum freedom to prototype arbitrary language macros or DSLs in pure PHP.
* **How `typephp/lang` differs:** Open-ended macro systems are notoriously hard to support in IDEs (autocomplete, go-to-definition, hover, and formatting break easily). `typephp/lang` keeps its grammar tightly focused on typed PHP syntax, preserving exact 1-to-1 line numbers and shipping a dedicated LSP proxy (`tphp lsp`), formatter (`tphp fmt`), and VS Code / PhpStorm plugins.

### Phabel ([`phabelio/phabel`](https://github.com/phabelio/phabel))

A Composer-integrated transpiler built primarily to **downlevel** modern PHP 8 code to older PHP versions during installation (with experimental async/await syntax).

* **Where it shines:** Library authors shipping modern PHP syntax to users running older PHP runtimes.
* **How `typephp/lang` differs:** Phabel solves backward PHP-version compatibility; `typephp/lang` adds ergonomic type syntax, runtime reified generics, and IDE tooling targeting PHP 8.2+.

---

## 3. Static Subsets, AOT Compilers & Alternative Runtimes

These tools trade full dynamic PHP compatibility for **native machine-code binaries**, **PHP C-extensions**, or **cross-runtime execution**.

### Swoole TypePHP ([`swoole/typephp`](https://github.com/swoole/typephp))

Despite sharing the "TypePHP" name, `swoole/typephp` is a completely separate **GPL-3.0 self-hosting AOT compiler** (`tpc`) that lowers a testable **subset of PHP** into C++17 and native binaries, PHP extensions (`.so`), shared libraries, or WASI components (bridging dynamic values back to `libphp` via PHPX).

* **Where it shines:** Compiling compute-heavy PHP routines or standalone native binaries with C++ interop.
* **How `typephp/lang` differs:** No C++17 toolchain, CMake, or PHPX required; full PHP 8.2+ drop-in compatibility (Laravel, Symfony, Pest, PHPUnit, Composer); MIT licensed; focused on runtime type correctness rather than C++ compilation.

### `elephc` ([`elephc.dev`](https://elephc.dev) / [`illegalstudio/elephc`](https://github.com/illegalstudio/elephc))

A 2026 MIT-licensed Rust compiler that lowers a **static subset of PHP** (plus an optional tagless `.lfc` mode) directly to native assembly (`macOS ARM64`, `Linux ARM64`, `Linux x86_64`) without shipping the Zend Engine.

* **Where it shines:** Small standalone native CLI binaries and compiled libraries without a Zend Engine dependency.
* **How `typephp/lang` differs:** `typephp/lang` runs on standard PHP and targets existing PHP web apps and test suites with full language parity rather than ahead-of-time native assembly compilation.

### KPHP ([`VKCOM/kphp`](https://github.com/VKCOM/kphp))

VK's GPL-3.0 PHP-to-C++ compiler producing native Linux binaries with an embedded HTTP server. Infers types across the whole codebase and rejects dynamic features that cannot be statically compiled (calling functions or methods by dynamic name, mocks, `eval`, generators, anonymous classes, SPL classes, and mixed-type arrays).

* **Where it shines:** High-throughput services written specifically within KPHP's strict subset (often 3x to 10x faster than standard PHP).
* **How `typephp/lang` differs:** Works with generators, anonymous classes, dynamic dispatch, SPL, mocks, and full Composer frameworks without rewriting your codebase to fit a static subset.

### PeachPie ([`peachpie.io`](https://www.peachpie.io) / [`peachpiecompiler/peachpie`](https://github.com/peachpiecompiler/peachpie))

An Apache-2.0, .NET Foundation compiler that compiles PHP into **.NET IL assemblies** running on the CLR with two-way PHP and C# interoperability.

* **Where it shines:** Teams running hybrid PHP + .NET/C# solutions or deploying PHP workloads onto the .NET ecosystem.
* **How `typephp/lang` differs:** Stays 100% inside the standard PHP/Zend Engine and Composer ecosystem with no .NET SDK or CLR runtime required.

### Zephir ([`zephir-lang.com`](https://zephir-lang.com) / [`zephir-lang/zephir`](https://github.com/zephir-lang/zephir))

An MIT-licensed, typed PHP-like language created by the Phalcon team that compiles to C for building native PHP extensions (`.so` / `.dll`).

* **Where it shines:** Authoring compiled PHP extensions without writing raw C boilerplate.
* **How `typephp/lang` differs:** Targets everyday application and library code rather than C-extension authoring, requires no C compiler (`gcc` / `clang` / `vc++`), and preserves full PHP 8.2+ syntax and closures.

---

## 4. Diverged Dialects & Languages Compiling to PHP

### Hack & HHVM

Created at Facebook in 2014 as a gradually typed superset of PHP with generics, shapes, and async running on HHVM. After HHVM 3.24 dropped PHP compatibility, Hack evolved into a **separate language on a separate virtual machine**.

* **Where Hack shines:** Mature, dedicated static type checker (`hh_client`) and high-performance runtime for large greenfield Hack codebases.
* **How `typephp/lang` differs:** Runs on standard PHP (PHP-FPM, CLI, FrankenPHP, Swoole, shared hosting, WASM) and interoperates directly with existing Composer libraries, Laravel, Symfony, Shopware, WordPress, Pest, and PHPUnit.

### Phel ([`phel-lang.org`](https://phel-lang.org) / [`phel-lang/phel-lang`](https://github.com/phel-lang/phel-lang))

A functional, Clojure/Janet-inspired **Lisp dialect** that compiles to PHP, bringing S-expressions, macros, persistent immutable data structures, a REPL, and a VS Code extension to the PHP ecosystem.

* **Where Phel shines:** Developers who explicitly want functional Lisp programming on top of standard PHP hosting and Composer packages.
* **How `typephp/lang` differs:** Keeps familiar PHP syntax and OOP ergonomics while adding concise static-like type syntax and runtime enforcement.

---

## 5. Language-Level Proposals (Historical Context)

* **`P++` (Zeev Suraski, 2019):** Proposed shipping a strict, BC-break-free sister dialect inside the Zend Engine alongside legacy PHP. It was never adopted.
* **PHP RFC: Bound-Erased Generic Types (2026):** Proposed adding erased `<T>` generic syntax to PHP core (similar to TypeScript and Java), leaving array generics and runtime generic enforcement out of core. It was declined, leaving PHP without native generics.

---

## Which One Should You Choose?

| Goal | Best Fit |
| :--- | :--- |
| **Concise generics, shapes, callables, short closures, typestates, and IDE support on standard PHP 8.2+** | **`typephp/lang` (`.tphp`)** |
| **Runtime type checking without changing `.php` syntax at all** | **[`typephp/typephp`](/docs/getting-started/installation)** *(DocBlock-only mode)* |
| **Compile-time monomorphized concrete classes with zero runtime validator dependency** | **`xphp`** *(for simple `<T>` class/fn templates)* |
| **Standalone native binaries or C++ / assembly speed on a strict PHP subset** | **`swoole/typephp`**, **`elephc`**, or **`KPHP`** |
| **Writing compiled PHP extensions (`.so` / `.dll`) without raw C** | **`Zephir`** |
| **Running PHP apps with deep C# / .NET interoperability** | **`PeachPie`** |
| **Downleveling modern PHP 8 syntax to older PHP versions** | **`Phabel`** |
| **Functional Lisp programming on PHP hosting** | **`Phel`** |
