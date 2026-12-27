---
title: "Comparison with PHP Supersets, Subsets & Compilers"
description: "Compare TypePHP Lang (.tphp) with Tyhp, xphp, mrsuh/php-generics, userland-php-generics, Pre/Yay!, Plus, Phabel, PXP, Swoole TypePHP, elephc, KPHP, PeachPie, Zephir, Hack, and Phel, including native PHP and PHPDoc interoperability."
---

# Comparison with PHP Supersets, Subsets & Compilers

PHP has attracted many attempts to add generics, stronger typing, custom syntax, or native-binary performance. They generally fall into four buckets: **pure-PHP supersets/transpilers**, **general preprocessors**, **static subsets / AOT compilers**, and **separate dialects or runtimes**.

Two practical divides matter most when adopting one of these tools in an existing PHP codebase:

1. **Development workflow:** Many PHP transpilers and AOT compilers require a mandatory build step whenever you add or edit code, whereas `typephp/lang` relies on **Just-In-Time (JIT) transpilation** so you can edit or add `.tphp` files and run them immediately (with `tphp build` strictly optional for deployment).
2. **Native PHP & PHPDoc interoperability:** Other supersets either require `.d.ts`-style declaration overlays to type external PHP code or require generic classes to be written in the superset's own syntax before you can instantiate them with `<T>`. `typephp/lang` works directly on top of PHP's existing PHPDoc ecosystem (`@template`, `@phpstan-type`, `@psalm-type`), letting `.tphp` files apply superset `<...>` syntax straight onto standard `.php` code with zero declaration overlays or rewrites.

> Looking for comparisons with **PHPStan, Psalm, Phan, Mago, `webmozart/assert`, Valinor, PSL, or Box Augmented Types**? See the core [Comparison with Other Tools](/docs/comparison) page.

## At a Glance

| Project | Category | Output / Runtime | Mandatory Dev Build Step? | Modern PHP Compat? | Standard `.php` PHPDoc Interop? | Generic Strategy | Dedicated LSP / IDE Support | License |
| :--- | :--- | :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **`typephp/lang` (`.tphp`)** | Typed PHP superset | PHP 8.3+ + PHPDoc (Zend Engine) | **No (JIT on the fly)**; AOT `tphp build` optional | **Yes (PHP 8.3+)** | **Yes (native):** call & extend `@template` / `@phpstan-type` `.php` directly | Runtime reified (`\WeakMap`) *(or erased via `'enabled' => false` + `tphp check`)* | **Yes** (`tphp lsp`, VS Code, PhpStorm) | MIT |
| **`Tyhp` (`.tyhp`)** *(beta)* | Typed PHP superset | Readable PHP 8.2 to 8.5 + small runtime pkgs | **Yes** (C#/.NET 9 compiler) | Broad (some PHP features restricted) | Via `.tyhpdef` declaration overlays | Compile-time (opt-in runtime checks) | **Yes** (`tyhp language_server`, VS Code, PhpStorm) | Apache-2.0 |
| **`xphp`** | Generic superset transpiler | Vanilla PHP (Zend Engine) | **Yes** (generates `var/xphp/`; Symfony hooks `cache:warmup`) | Yes (transpiled) | Plain calls pass through; `<T>` needs `.xphp` templates | Compile-time monomorphization | **Yes** (PHAR LSP, VS Code, PhpStorm) | MIT |
| **`mrsuh/php-generics`** | Generic transpiler | Generated PHP in `cache/` | **Yes** (`composer dump-generics`) | Yes (with build step) | No (`<T>` needs transpiled templates) | Monomorphization or erasure | No | MIT |
| **`lisachenko/userland-php-generics`** | FFI / Z-Engine PoC | Zend Engine (`ext-ffi`) | **No** (runtime) | PHP 8.4+ *(experimental)* | Stubs for PHPStan; uses `Box::of()` | Runtime `zend_class_entry` cloning | Stub generator for PHPStan | MIT |
| **Pre (`preprocess.io`) / Yay!** | Macro preprocessor | Standard PHP (Zend Engine) | **No** (`pre/plugin` stream filter) | Yes | Macro-defined | Macro-defined (not built-in) | No *(hard for IDEs)* | Open source |
| **Plus (`nunomaduro/plus-1`)** *(inactive)* | Runtime syntax sugar | Standard PHP (runtime transform) | **No** (`declare(plus=1);`) | Historical PoC | None | None | No | MIT |
| **Phabel** | Version/syntax transpiler | Downleveled PHP | **Install / build-time** (`phabel run` or Composer plugin) | Yes | N/A | Not the primary focus | Standard PHP IDEs | Open source |
| **Swoole TypePHP (`swoole/typephp`)** | AOT compiler | C++17 -> native binary / `.so` / WASI | **Yes** (`tpc` AOT) | **No** (static subset) | Subset + PHPX bridge | Compile-time C++ lowering | Standard PHP / stubs | GPL-3.0 |
| **`elephc`** | AOT compiler | Native assembly (no Zend Engine) | **Yes** (Rust AOT) | **No** (static subset) | Static subset only | Static subset | Standard PHP | MIT |
| **KPHP** | AOT compiler | C++ -> Linux native binary | **Yes** (C++ AOT) | **No** (strict subset) | Static subset (PHPDoc annotations) | Compile-time inference | KPHPStorm plugin | GPL-3.0 |
| **PeachPie** | Cross-runtime compiler | .NET IL assemblies (CLR) | **Yes** (Roslyn compile) | Broad (incl. legacy) | .NET / standard PHP interop | .NET interop | Visual Studio / Roslyn | Apache-2.0 |
| **Zephir** | Extension language | C -> PHP extension (`.so` / `.dll`) | **Yes** (C extension build) | **No** (PHP-like DSL) | C-extension DSL | C-extension types | Community tools | MIT |
| **Hack / HHVM** | Separate language & VM | HHVM bytecode | **No** (native VM) | **No** *(dropped PHP after 3.24)* | No *(dropped PHP after 3.24)* | Erased + reified generics | Yes (`hh_client`) | MIT |
| **Phel** | Lisp-to-PHP language | PHP (Zend Engine) | **Optional** (`phel run` / `repl`; `phel build` emits PHP) | Separate Lisp syntax | Lisp interop | Dynamic FP + persistent structures | Yes (VS Code ext) | Open source |
| **PXP** *(archived 2025)* | Superset / Rust suite | Standard PHP | Yes (transpiled) | Discontinued | Discontinued | Planned, never completed | Planned | Open source |

---

## Native PHP & PHPDoc Interoperability: The Superset Advantage

A defining strength of `typephp/lang` is **true bidirectional interoperability with standard PHPDoc-annotated PHP code**. Because `.tphp` compiles down to standard PHP 8.3+ + PHPDocs and delegates enforcement to `typephp/typephp` at runtime, there is no translation wall between `.php` and `.tphp` files:

* **Use `.tphp` superset syntax directly on standard `.php` code:** If an existing PSR-4 class, helper function, or Composer package already has `/** @template T */`, `/** @phpstan-type ... */`, or `/** @psalm-type ... */` annotations in plain `.php`, a `.tphp` file can instantiate, call, extend, and import from it immediately with native `<...>` syntax:
  * **Generic classes:** `$users = new Box<User>();` against a plain `.php` `/** @template T */ class Box`
  * **Inheritance:** `class VipBox extends Box<User> {}` and `implements Repository<Order>`
  * **Generic functions & static factories:** `firstItem<positive-int>($scores)` and `Collection::make<User>(...)`
  * **Type aliases:** `import type Money from Pricing;` straight from a `.php` class, function, or method
  * **Built-in PHP C classes, functions & C extensions:** `new ArrayObject<string, User>()`, `usort($dogs, ...)`, and `json_decode<array{...}>(...)` (`ext-json`, `ext-pdo`, `ext-redis`) through standard `.stub` files (see [Native PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs))
* **Use `.tphp` code directly from standard `.php`:** Every `.tphp` file lowers to clean PHP 8.3+ hints plus PHPDocs on 1-to-1 line numbers, so ordinary `.php` callers, Laravel/Symfony containers, Pest/PHPUnit suites, and static analyzers work with `.tphp` classes as standard PHP without special FFI bridges or custom autoloader hacks.
* **IDE tooling included:** `tphp lsp` renders `.tphp`-style `<T>` hover signatures and completes `import type` aliases directly from plain `.php` source and `vendor/` packages automatically.

```tphp:line-numbers
<?php

// src/Collections/Box.php, src/Types/Pricing.php, and src/helpers.php
// are ordinary .php files using standard PHPDoc @template and @phpstan-type tags.
use App\Collections\Box;
use App\Models\User;
use App\Types\Pricing;
use function App\firstItem;

class VipBox extends Box<User> {}

import type Money from Pricing;

function charge(Money $amount): void
{
    // Enforced at runtime against App\Types\Pricing's @phpstan-type Money!
}

$users = new Box<User>();          // Enforces T = App\Models\User on plain .php Box
$top = firstItem<positive-int>([100, 200]); // Binds T = positive-int on plain .php helper
```

### Why Other Approaches Require Extra Steps

* **Declaration overlays (`.tyhpdef`):** Compile-time supersets like `Tyhp` compile away types that were not checked statically, so external `.php` libraries and PHP extensions require maintaining or generating `.tyhpdef` declaration files (similar to TypeScript `.d.ts` files) before generics and signatures are known to the type system.
* **Template monomorphization (`xphp`, `mrsuh/php-generics`):** Monomorphizing compilers generate concrete specialized classes (`Box_User`, `BoxForInt`) from generic templates written in their own syntax. They cannot retroactively specialize an ordinary `.php` class in `vendor/` that only carries `/** @template T */` comments unless that class is rewritten or wrapped in the transpiler's syntax.
* **Runtime reification (`typephp/lang` + `typephp/typephp`):** Because `typephp/lang` separates surface syntax from `\WeakMap` runtime enforcement, superset calls on `.tphp` emit `@var`, `@extends`, `@template-bind`, and `@phpstan-import-type` tags that TypePHP enforces directly on untouched PHPDoc-annotated `.php` files.

See [Gradual Adoption in Generics](/lang/docs/syntax/generics-and-variance) and [Composer Autoloading & Testing](/lang/docs/toolchain/autoloading-and-testing) for full multi-file examples.

---

## TypePHP Lang vs. TypeScript: Similar Syntax, Opposite Philosophy

On the surface, `.tphp` borrows familiar ergonomics from TypeScript: `type` aliases, `import type`, arrow callables (`(T) => R`), generic defaults (`<T, U = T>`), and TypeScript-style union precedence on arrow returns.

Under the hood, however, **TypeScript and TypePHP Lang operate on opposite philosophies**:

* **TypeScript is compile-time-first with type erasure:** `tsc` verifies types ahead of execution, then deletes every type annotation, interface, and `<T>` generic when emitting JavaScript. At runtime, JS knows nothing about your types unless you maintain a second validation schema (such as Zod or Valibot).
* **TypePHP Lang is runtime-first with reification:** `.tphp` lowers syntax into native PHP 8.3+ runtime hints plus PHPDoc contracts enforced live in RAM by `typephp/typephp` (`\WeakMap` generics, refined scalars, shapes, and `mutates` typestates). Your type contract *is* the runtime guard.

### What Happens to the Code

```ts
// TypeScript (.ts) -> Emitted JavaScript (.js)
// Source:
function register(id: number, tags: string[]): void {}
// Emitted JS (all types erased; runtime accepts any payload unless you add Zod):
function register(id, tags) {}
```

```tphp
// TypePHP Lang (.tphp) -> Emitted PHP (.php)
// Source:
function register(positive-int $id, list<non-empty-string> $tags): void {}
// Emitted PHP (native types stay active + PHPDocs enforced live by typephp/typephp):
/** @param positive-int $id @param list<non-empty-string> $tags */ function register(int $id, array $tags): void {}
```

### Side-by-Side Comparison

| Dimension | **TypeScript (`.ts` -> `.js`)** | **TypePHP Lang (`.tphp` -> `.php`)** |
| :--- | :--- | :--- |
| **Core Model** | Compile-time static type checker (`tsc`) + **Type Erasure** | Structural transpiler + **Runtime Reification & Enforcement** |
| **Runtime Survival** | All types, interfaces, and `<T>` are deleted in `.js` output | Native PHP 8.3+ hints always stay in `.php`; full PHPDoc generics, shapes, and refinements stay live via `typephp/typephp` |
| **Untyped I/O Boundaries (JSON, DB, APIs)** | Blind at runtime unless you duplicate schemas in Zod, Valibot, or ArkType | Enforced automatically at boundaries using the exact same `.tphp` types |
| **Untyped Callers & `any` / `mixed`** | Static guarantees vanish once a value crosses `any` or untyped JS | `\WeakMap` bindings follow objects across `mixed`, `object`, and untyped PHP callers |
| **Ecosystem Interop** | Needs `.d.ts` declaration files (`@types/*`) for untyped JS packages | Reads `@template` and `@phpstan-type` PHPDocs straight from `.php` and `vendor/` files (`.stub` needed only for C built-ins/extensions) |
| **Dev Build Step & Traces** | Requires `tsc` / bundler (`vite`, `tsx`, `esbuild`) + runtime source maps | **Zero dev build step** (JIT via StreamWrapper) and **1:1 exact line numbers** in stack traces |
| **In-Place Typestates** | Static control-flow narrowing only (cannot verify shared aliases in RAM) | In-place `\WeakMap` transitions (`mutates <'auth'>`) enforced across every variable pointing to the instance |
| **Offline Whole-Program Checking** | Built into `tsc` (catches type mismatches before running code) | Built-in CLI bridge **`tphp check`** running real PHPStan or Psalm (inherits Larastan, Symfony, Doctrine & baselines; Mago planned) with exact clickable `.tphp:line` remapping; `tphp lsp` stays fast and structural |

### Where Each Excels

* **Where TypeScript excels:** Zero runtime overhead in production JS and catching type errors statically across unexecuted branches before code runs.
* **Where TypePHP Lang excels:** Offering **three modes from one codebase**: erased static-only generics (`'enabled' => false` + `tphp check`), hybrid dev/test runtime checks with zero prod cost, or full live runtime reification, while eliminating the build step in dev, reusing existing `@template` `.php` libraries with zero overlays, and inheriting the full PHPStan plugin ecosystem via `tphp check`.

---

## 1. PHP Generic Supersets & Transpilers

These projects are the closest philosophical peers to `typephp/lang`: they all bring typed or generic syntax to the standard Zend Engine without forcing you onto a different virtual machine.

### `Tyhp` ([`tyhplang.com`](https://tyhplang.com) / [`tyhpproject/tyhp`](https://github.com/tyhpproject/tyhp))

`Tyhp` is an Apache-2.0 typed PHP superset (public beta launched late 2026) written in **C# (.NET 9)**; installing `tyhp/compiler` via Composer downloads standalone binaries so neither developers nor servers need .NET installed. It takes a TypeScript-style, compile-time-first approach: `.tyhp` files (`<?tyhp`) are whole-program type-checked ahead of time and compiled to readable PHP 8.2 to 8.5.

Beyond compile-time generics (with opt-in boundary checks via `build.runtimeGenericChecks`), Tyhp adds non-nullable-by-default types, structural `struct`s (compiled to arrays), `async`/`await` built on Fibers, extension methods, operator and function overloads, `using` disposables, and `.tyhpdef` declaration overlays (`tyhpdef/*` on Packagist) for external Composer packages. It ships `tyhp language_server`, VS Code/Cursor (`Tyhp.tyhp`) and PhpStorm (`com.tyhp.lang`) plugins, `tyhp lint`, sourcemaps, and `tyhp xdebug_proxy`.

* **Where `Tyhp` shines:** Whole-program compile-time type safety ahead of execution, readable generated PHP with minimal runtime overhead when boundary checks are off, plus broader language features like `async`/`await` on Fibers, `struct`s, and extension methods.
* **How `typephp/lang` differs:** `typephp/lang` is **100% pure PHP** with **no mandatory dev build step** (JIT transpilation as you edit or add files; `tphp build` is optional), preserves **exact 1-to-1 line numbers** without an Xdebug proxy, applies `.tphp` superset `<...>` calls directly onto existing PHPDoc-annotated `.php` files and Composer packages (no `.tyhpdef` declaration files to maintain), enforces **runtime-first `\WeakMap` reified generics**, shapes, refinements, `mutates` typestates, and `out` parameters by default, and stays close to standard PHP rather than adding `async`/`await` or operator overloading.

### `xphp` ([`xphp-lang/xphp`](https://github.com/xphp-lang/xphp))

`xphp` is an MIT-licensed PHP superset that transpiles `.xphp` files into vanilla PHP using **compile-time monomorphization**: writing `class Box<T>` and `new Box<User>()` stamps out a concrete PHP class per instantiation with native PHP type hints and zero runtime dependency. The template class itself compiles to an empty interface so `instanceof Box` continues working across specializations. It ships a self-contained PHAR LSP, VS Code extension, PhpStorm plugin, and a Symfony bundle that hooks compilation into `cache:warmup`.

* **Where `xphp` shines:** Zero runtime validator or wrapper dependency in the generated PHP, native PHP `TypeError`s, concrete reflection types on every specialized class, and built-in LSP/IDE tooling.
* **How `typephp/lang` differs:** `xphp` uses a **build-time transpiler model** that emits generated specializations into an output directory (such as `var/xphp/`) and requires generic templates to be written in `.xphp` so they can be monomorphized. `typephp/lang` requires **no mandatory build step during development** and lets `.tphp` instantiate, call, and extend existing `@template` `.php` classes and functions directly with `<...>` syntax, while keeping a single class via `\WeakMap` reification to support scalar refinements (`positive-int`, `int<1, 100>`), array shapes, arrow callables, multi-line auto-capturing `fn (...) { ... }` closures, `mutates` typestates, and `out` parameters.

### `mrsuh/php-generics` ([GitHub](https://github.com/mrsuh/php-generics))

A build-time transpiler supporting both monomorphization (`BoxForInt`, `BoxForString` generated into `cache/`) and type-erasure modes via `composer dump-generics` + `composer dump-autoload`. Because it modifies a YACC-based parser grammar, nested generics are not supported.

* **Where it shines:** Simple setup for experimenting with class-level `<T>` generation on older PHP (`>= 7.4`).
* **How `typephp/lang` differs:** `mrsuh/php-generics` requires template classes to use its syntax, re-running `composer dump-generics` whenever generic usages change, generates renamed classes in monomorphization mode, does not support nested generics, and has no LSP, formatter, or rich PHPDoc refinement/shape syntax. `typephp/lang` works on the fly with no dev build step, interoperates with standard `@template` `.php` code, supports arbitrarily nested generics, and ships `tphp fmt` and `tphp lsp`.

### `lisachenko/userland-php-generics` ([GitHub](https://github.com/lisachenko/userland-php-generics))

An experimental MIT-licensed proof of concept (requiring PHP `^8.4`, `ext-ffi`, and `lisachenko/z-engine`) that deep-clones a template's `zend_class_entry` at runtime, rewrites `zend_type` slots, and shares compiled method `op_array`s via refcount. It uses `#[TemplateParameter]` attributes and `Box::of('int')` rather than `<T>` syntax.

* **Where it shines:** Publishes real Zend Engine memory benchmarks proving shared `op_array` specialization is much cheaper than generating full copies of PHP classes.
* **How `typephp/lang` differs:** `typephp/lang` needs no `ext-ffi` or Zend internals manipulation, runs on standard PHP 8.3+ anywhere Composer runs, provides clean `<T>` syntax with IDE support, and covers shapes, refinements, callables, and typestates beyond class templates.

### `TimeToogo/PHP-Generics` ([GitHub](https://github.com/TimeToogo/PHP-Generics))

An older autoloading preprocessor using `.generic.php` files and `__TYPE__` magic constant substitution to emit concrete class files. Historical prior art with no modern PHP 8 syntax, LSP, or refinement support.

---

## 2. General PHP Preprocessors & Syntax Transpilers

### Pre (`preprocess.io`) & Yay! ([`marcioAlmada/yay`](https://github.com/marcioAlmada/yay))

`Yay!` is a parser-combinator macro preprocessor that lets you invent custom PHP syntax extensions distributed as Composer packages. `Pre` uses a stream filter (`pre/plugin`) to transform `.pre` files during autoloading without a separate dev build step.

* **Where they shine:** Maximum freedom to prototype arbitrary language macros or DSLs in pure PHP without a manual build command.
* **How `typephp/lang` differs:** Open-ended macro systems are notoriously difficult to support in IDEs (autocomplete, go-to-definition, hover, and formatting break easily). `typephp/lang` keeps its grammar tightly focused on typed PHP syntax, preserving exact 1-to-1 line numbers and shipping a dedicated LSP proxy (`tphp lsp`), formatter (`tphp fmt`), and VS Code / PhpStorm plugins.

### Plus ([`nunomaduro/plus-1`](https://github.com/nunomaduro/plus-1)) *(inactive)*

An unfinished MIT-licensed runtime compiler by Christopher Pitt, Nuno Maduro, and Oliver Nybroe that hooked into Composer autoloading and activated per file via `<?php declare(plus=1);`. It focused on syntactic sugar (such as pre-PHP 8.1 `readonly` properties, omitting the `function` keyword on methods, and arrow methods) rather than a full type system.

* **Historical significance:** Plus (alongside `Pre`) proved early interest in zero-build-step runtime PHP transformations via Composer. However, it remained an unfinished experiment with no generics, refinement type checking, `\WeakMap` reification, formatter, or LSP proxy.

### Phabel ([`phabelio/phabel`](https://github.com/phabelio/phabel))

A Composer-integrated transpiler built primarily to **downlevel** modern PHP 8 code to older PHP versions during installation (or via `phabel run`), with experimental async/await syntax.

* **Where it shines:** Library authors shipping modern PHP syntax to users running older PHP runtimes.
* **How `typephp/lang` differs:** Phabel solves backward PHP-version compatibility; `typephp/lang` focuses on ergonomic type syntax, runtime reified generics, zero dev build steps, and IDE tooling targeting PHP 8.3+.

---

## 3. Static Subsets, AOT Compilers & Alternative Runtimes

These tools trade full dynamic PHP compatibility and edit-and-run development for **native machine-code binaries**, **PHP C-extensions**, or **cross-runtime execution**.

### Swoole TypePHP ([`swoole/typephp`](https://github.com/swoole/typephp))

Despite sharing the "TypePHP" name, `swoole/typephp` is a completely separate **GPL-3.0 self-hosting AOT compiler** (`tpc`) that lowers a testable **subset of PHP** into C++17 and native binaries, PHP extensions (`.so`), shared libraries, or WASI components (bridging dynamic values back to `libphp` via PHPX).

* **Where it shines:** Compiling compute-heavy PHP routines or standalone native binaries with C++ interop.
* **How `typephp/lang` differs:** No mandatory C++17 build step, CMake, or PHPX required; full PHP 8.3+ drop-in compatibility (Laravel, Symfony, Pest, PHPUnit, Composer); MIT licensed; focused on runtime type correctness and instant JIT dev feedback.

### `elephc` ([`elephc.dev`](https://elephc.dev) / [`illegalstudio/elephc`](https://github.com/illegalstudio/elephc))

A 2026 MIT-licensed Rust compiler that lowers a **static subset of PHP** (plus an optional tagless `.lfc` mode) directly to native assembly (`macOS ARM64`, `Linux ARM64`, `Linux x86_64`) without shipping the Zend Engine.

* **Where `elephc` shines:** Small standalone native CLI binaries and compiled libraries without a Zend Engine dependency.
* **How `typephp/lang` differs:** `typephp/lang` runs on standard PHP with JIT transpilation during development and targets existing PHP web apps and test suites with full language parity rather than ahead-of-time native assembly compilation.

### KPHP ([`VKCOM/kphp`](https://github.com/VKCOM/kphp))

VK's GPL-3.0 PHP-to-C++ compiler producing native Linux binaries with an embedded HTTP server. Infers types across the whole codebase and rejects dynamic features that cannot be statically compiled (calling functions or methods by dynamic name, mocks, `eval`, generators, anonymous classes, SPL classes, and mixed-type arrays).

* **Where `KPHP` shines:** High-throughput services written specifically within KPHP's strict subset (often 3x to 10x faster than standard PHP).
* **How `typephp/lang` differs:** Works with generators, anonymous classes, dynamic dispatch, SPL, mocks, and full Composer frameworks without rewriting your codebase to fit a static subset or compiling C++ on every change.

### PeachPie ([`peachpie.io`](https://www.peachpie.io) / [`peachpiecompiler/peachpie`](https://github.com/peachpiecompiler/peachpie))

An Apache-2.0, .NET Foundation compiler that compiles PHP into **.NET IL assemblies** running on the CLR with two-way PHP and C# interoperability.

* **Where `PeachPie` shines:** Teams running hybrid PHP + .NET/C# solutions or deploying PHP workloads onto the .NET ecosystem.
* **How `typephp/lang` differs:** Stays 100% inside the standard PHP/Zend Engine and Composer ecosystem with no .NET SDK, CLR runtime, or MSBuild step required.

### Zephir ([`zephir-lang.com`](https://zephir-lang.com) / [`zephir-lang/zephir`](https://github.com/zephir-lang/zephir))

An MIT-licensed, typed PHP-like language created by the Phalcon team that compiles to C for building native PHP extensions (`.so` / `.dll`).

* **Where `Zephir` shines:** Authoring compiled PHP extensions without writing raw C boilerplate.
* **How `typephp/lang` differs:** Targets everyday application and library code rather than C-extension authoring, requires no C compiler (`gcc` / `clang` / `vc++`) or rebuild loop during development, and preserves full PHP 8.3+ syntax and closures.

---

## 4. Diverged Dialects & Languages Compiling to PHP

### Hack & HHVM

Created at Facebook in 2014 as a gradually typed superset of PHP with generics, shapes, and async running on HHVM. After HHVM 3.24 dropped PHP compatibility, Hack evolved into a **separate language on a separate virtual machine**.

* **Where `Hack` shines:** Mature, dedicated static type checker (`hh_client`) and high-performance runtime for large greenfield Hack codebases.
* **How `typephp/lang` differs:** Runs on standard PHP (PHP-FPM, CLI, FrankenPHP, Swoole, shared hosting, WASM) and interoperates directly with existing Composer libraries, Laravel, Symfony, Shopware, WordPress, Pest, and PHPUnit.

### Phel ([`phel-lang.org`](https://phel-lang.org) / [`phel-lang/phel-lang`](https://github.com/phel-lang/phel-lang))

A functional, Clojure/Janet-inspired **Lisp dialect** that compiles to PHP, bringing S-expressions, macros, persistent immutable data structures, a REPL, and a VS Code extension to the PHP ecosystem. You can run code directly via `phel run` / `phel repl` or emit PHP ahead of time with `phel build`.

* **Where `Phel` shines:** Developers who explicitly want functional Lisp programming on top of standard PHP hosting and Composer packages.
* **How `typephp/lang` differs:** Keeps familiar PHP syntax and OOP ergonomics while adding concise static-like type syntax, JIT transpilation, and runtime enforcement.

---

## 5. Archived Projects & Language-Level Proposals

* **PXP (`pxp-lang/pxp` / `ryangjchandler/pxp`, archived March 2025):** Originally started by Ryan Chandler as a Rust-based PHP superset, parser, formatter, static analyzer, and LSP. It temporarily pivoted in May 2023 to a `nikic/php-parser` transpiler (shipping multi-line short closures as its first feature) before being archived in March 2025, with Chandler concluding that improvements belong in core PHP and existing static analyzers.
* **`P++` (Zeev Suraski, 2019):** Proposed shipping a strict, BC-break-free sister dialect inside the Zend Engine alongside legacy PHP. It was never adopted.
* **PHP RFC: Bound-Erased Generic Types (2026):** Proposed adding erased `<T>` generic syntax to PHP core (similar to TypeScript and Java), leaving array generics and runtime generic enforcement out of core. It was declined, leaving PHP without native generics.

---

## Which One Should You Choose?

| Goal | Best Fit |
| :--- | :--- |
| **Concise generics, shapes, callables, short closures, typestates, and IDE support on PHP 8.3+ with direct PHPDoc `.php` interop and no dev build step** | **`typephp/lang` (`.tphp`)** |
| **Runtime type checking without changing `.php` syntax at all** | **[`typephp/typephp`](/docs/getting-started/installation)** *(DocBlock-only mode)* |
| **TypeScript-style whole-program compile-time checking plus `async`/`await` & `struct`s (`.tyhpdef` overlays + build step)** | **`Tyhp`** *(beta)* |
| **Build-time monomorphized concrete classes with zero runtime validator dependency** | **`xphp`** |
| **Standalone native binaries or C++ / assembly speed on a strict PHP subset** | **`swoole/typephp`**, **`elephc`**, or **`KPHP`** |
| **Writing compiled PHP extensions (`.so` / `.dll`) without raw C** | **`Zephir`** |
| **Running PHP apps with deep C# / .NET interoperability** | **`PeachPie`** |
| **Downleveling modern PHP 8 syntax to older PHP versions** | **`Phabel`** |
| **Functional Lisp programming on PHP hosting** | **`Phel`** |
