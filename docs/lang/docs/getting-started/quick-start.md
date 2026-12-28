---
title: "Quick Start"
description: "Write and run your first .tphp file with generics, arrow callables, automatic strict_types, and exact 1:1 line numbers."
---

# Quick Start

`typephp/lang` treats PHP as the dynamic, runtime-checked language it is: write `.tphp` files and run them immediately via JIT with **zero mandatory build step** during development and prototyping, with runtime enforcement that follows PHP's own `TypeError` semantics.

Once `typephp/lang` is installed, you can start writing `.tphp` files right next to your existing `.php` files.

## 1. Initialize Configuration

Generate a `typephp.php` configuration file (or append the `'lang'` section to an existing one):

```bash
vendor/bin/tphp config:init
# or:
vendor/bin/tphp init
```

If `typephp.php` already exists and returns an array literal, `tphp config:init` appends only the `'lang'` block and leaves your existing TypePHP runtime options untouched. When `composer.json` is present and an isolated `out_dir` (`'dist'` by default) is configured, it also scaffolds `tphp_autoload.php` and registers it in `composer.json` `"autoload.files"` (run `composer dump-autoload` once to activate it).

::: warning Exclude `dist/` from PHP Formatters (Pint, PHP-CS-Fixer, etc.)
**Explicitly exclude your build output directory (`dist/` or your custom `lang.out_dir`) from standard PHP formatters** such as Laravel Pint, PHP-CS-Fixer, or PHPCBF.

Compiled `.php` files emitted by `tphp build` are generated artifacts designed to preserve **exact 1:1 line numbers** with their `.tphp` sources and carry an inline `/* @tphp-generated */` marker right after `declare(strict_types=1);`. Letting a PHP formatter rewrite files in `dist/` will:

* **Break 1:1 line mapping** and shift line numbers in runtime stack traces and errors.
* **Disrupt the `/* @tphp-generated */` marker** if moved or reformatted onto another line (breaking safe orphan pruning in `tphp build` / `tphp clean`).
* **Trigger unnecessary recompiles** on the next incremental `tphp build` (due to output SHA-1 tamper detection).

Add your output directory to your formatter config right away:

```json
// pint.json
{
    "exclude": ["dist"]
}
```

```php
// .php-cs-fixer.dist.php
$finder = (new PhpCsFixer\Finder())
    ->in(__DIR__)
    ->exclude('dist');
```

Use `vendor/bin/tphp fmt` to format `.tphp` source files instead.
:::

## 2. Write Your First `.tphp` File

Create `Collection.tphp` anywhere under your configured paths (for example, `src/`):

<TypePHPSnippet title="Collection.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

class User
{
    public function __construct(public string $name) {}
}

class Product
{
    public function __construct(public string $sku) {}
}

class Collection<T>
{
    public list<T> $items = [];

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}

$users = new Collection<User>();
$users->add(new User('Alice'));
echo "✓ Added: {$users->items[0]->name}\n";
echo "✓ Reified type: " . TypePHP::getGenericType($users) . "\n\n";

echo "Attempting to add Product into Collection<User>...\n";
$users->add(new Product('SKU-100'));
```

</TypePHPSnippet>

Try switching views in the snippet above:
* **Source:** Concise `.tphp` syntax with zero DocBlock repetition.
* **Compiled:** Phase 1 output showing valid PHP 8.3+ type hints and same-line PHPDocs on the exact same line numbers.
* **Transformed (AST):** Phase 2 output showing the `typephp/typephp` runtime guards injected after transpilation.
* **Run:** Executes live in PHP 8.5 WebAssembly and throws `TypeError` pointing to the exact failing line.

## 3. Run from the CLI

Execute any standalone `.tphp` script via JIT with `tphp run` (or directly with `tphp <script.tphp>`):

```bash
vendor/bin/tphp run Collection.tphp
# shorthand (if global shim or vendor/bin is on PATH):
tphp Collection.tphp
```

`tphp run` enables `zend.exception_ignore_args=0`, maps uncaught `TypeError` and `TranspileError` stack traces back to the exact `.tphp` file and line number, and filters out internal `TypePHP\Internal\`, `TypePHP\Lang\Internal\`, `TypePHP\Exception\`, and wrapper-closure frames.

## Inspecting Phase 1 Output: Arrow Callables & Refinements

The snippet below defaults to the **Compiled** view so you can see how `.tphp` lowers arrow callables (`(T) => R`) into fully qualified `\Closure(T): R` with native PHP hints:

<TypePHPSnippet title="ArrowCallables.tphp" lang="tphp" default-view="compiled">

```tphp:line-numbers
<?php

function mapValues<T, R>(list<T> $items, (T) => R $transform): list<R>
{
    $out = [];
    foreach ($items as $item) {
        $out[] = $transform($item);
    }

    return $out;
}

$labels = mapValues([1, 2, 3], static fn(int $n): string => "item_{$n}");
echo "✓ Labels: " . implode(', ', $labels) . "\n\n";

echo "Passing a negative int to a positive-int callback...\n";
mapValues([1, -2], fn(positive-int $n): string => "item_{$n}");
```

</TypePHPSnippet>

Switch back to **Source** to compare side by side, or click **Run** to trigger the `positive-int` check on `-2`.

## Automatic `declare(strict_types=1);` (`StrictTypesEnforcer`)

All `.tphp` files are strictly typed by default. You do not need to write `declare(strict_types=1);` manually at the top of every file:

* **Missing declaration:** Injected inline right after the opening tag on line 1 (`<?php declare(strict_types=1);`), preserving LF/CRLF endings and exact line numbers. Supports uppercase `<?PHP` and short `<?` tags (when `short_open_tag=1`).
* **Leading UTF-8 BOM (`\xEF\xBB\xBF`):** Automatically stripped on pure PHP and CLI shebang `.tphp` files so `declare(strict_types=1);` stays valid. BOM-prefixed HTML templates and short echo tags (`<?=`) are left untouched.
* **CLI shebangs (`#!/usr/bin/env php`):** Preserved intact; `declare(strict_types=1);` is inserted on the opening `<?php` line beneath the shebang.
* **Mixed HTML templates / short echo (`<?=`):** Auto-injection is skipped whenever non-shebang HTML precedes `<?php` (such templates are also left untouched by `/* @tphp-generated */` marking and `tphp fmt`).
* **Forbidden declarations:** `declare(strict_types=0);` or invalid values like `declare(strict_types=2);` or `declare(strict_types='1');` raise a `TranspileError` (collected as a diagnostic in tolerant LSP mode).

::: warning Main Divergence from Standard PHP (No Type Juggling)
Unlike standard `.php` files (which default to weak, coercive typing), every `.tphp` file is strictly typed via `declare(strict_types=1);`. **This is the single biggest behavioral difference when moving code from `.php` to `.tphp`.**

Existing code that relies on PHP's implicit type juggling will throw a `TypeError` once renamed to `.tphp`, including calls to plain PHP built-ins made from inside that file:

```tphp:line-numbers
// Works in weak-typed .php, throws TypeError in .tphp:
strlen(12345);           // int given where string expected
takesInt('42');          // string given where int expected
takesBool(1);            // int given where bool expected
```

The only widening PHP's strict mode permits is whole `int` to `float`. Keep legacy code that relies on coercion in `.php` files and adopt `.tphp` incrementally (or add explicit casts like `(string) $id` / `(int) $raw`).
:::

## `.tphp` vs. DocBlock-Only `.php`

Because Phase 1 outputs ordinary PHP 8.3+ plus standard PHPDocs, both styles share the exact same runtime behavior:

| Task | DocBlock-Only `.php` | `.tphp` |
| :--- | :--- | :--- |
| **Generic class** | `/** @template T */ class Box` | `class Box<T>` |
| **Typed property** | `/** @var list<T> */ public array $items = [];` | `public list<T> $items = [];` |
| **Arrow callable** | `/** @param \Closure(T): R $fn */ \Closure $fn` | `(T) => R $fn` |
| **Multi-line short closure** | `function (...) use ($a, $b) { ... }` | `fn(...) { ... }` |
| **Typestate** | `/** @phpstan-self-out self<'auth'> */` | `mutates <'auth'>` |
| **Out parameter** | `/** @param-out positive-int $id */ mixed &$id` | `out positive-int &$id` |
| **Runtime engine** | `typephp/typephp` | `typephp/typephp` *(identical)* |
| **Primary constructor** | `class User { /** @param positive-int $id */ public function __construct(public int $id) {} }` | `class User(public positive-int $id) {}` |

## Gradual Adoption: `.tphp` Syntax on Existing `@template` PHP Code

You can adopt `.tphp` one file at a time. Existing `.php` classes and functions documented with standard `@template` PHPDocs work immediately with `.tphp` call-site syntax:

```tphp:line-numbers
<?php

/** @template T */
class Box
{
    /** @var list<T> */
    public array $items = [];
}

// Written in .tphp against an ordinary PHPDoc class:
$box = new Box<int>();
$box->items[0] = 'not_an_int'; // Throws TypeError: Property Box::$items[0] must be of type int
```

See [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance) for full `.php` and `.tphp` interop examples.

## Common Next Commands

```bash
vendor/bin/tphp fmt --check src/          # Verify PER-CS 3.1 + .tphp formatting in CI
vendor/bin/tphp check                     # Run PHPStan or Psalm (auto-detected) with exact .tphp lines
vendor/bin/tphp check --tool=psalm        # Run Psalm explicitly (or configure lang.check.tool in typephp.php)
vendor/bin/tphp build --check --strict    # Run tphp check first (aborting on errors), then AOT-compile + audit
vendor/bin/tphp build --strict            # AOT-compile .tphp -> .php into dist/ + verify prod readiness
vendor/bin/tphp build --side-by-side      # AOT-compile side-by-side .php next to .tphp
vendor/bin/tphp clean --shadow            # Remove temporary tphp-lsp-* / tphp-check-* shadow dirs
vendor/bin/tphp lsp                       # Launch the stdio phpantom_lsp proxy
vendor/bin/tphp cache:rebuild             # Rebuild TypePHP's JIT transform cache
```

To make the static-analysis guard run on every build automatically, set `'check_before_build' => true` under `'lang'` in `typephp.php` (you can bypass it per invocation with `--no-check`). When `--check` fails, `tphp build` exits before writing `dist/`, updating `composer.json` / `tphp_autoload.php`, or running `after_build` hooks.

## Where to Go Next

* Reduce constructor boilerplate with [Primary Constructors](/lang/docs/syntax/primary-constructors).
* Configure paths, exclusions, output directories, and hooks in [Configuration](/lang/docs/getting-started/configuration).
* Review deployment recipes (`require-dev` builds, Docker, `dist/autoload.php`) in [CLI Commands, AOT Builds & Hooks](/lang/docs/toolchain/cli-and-builds).
* Explore [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance), [Functions & Arrow Callables](/lang/docs/syntax/functions-and-callables), and [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures).
* Set up VS Code or PhpStorm in [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors).

::: tip Zero-Config Editor Support
Install the official **TypePHP (.tphp)** extension for [VS Code](https://marketplace.visualstudio.com/items?itemName=ReymartCalicdan.typephp-lang) (`code --install-extension ReymartCalicdan.typephp-lang`) or [PhpStorm](https://plugins.jetbrains.com/plugin/37465-typephp--tphp-) and open any `.tphp` file. Syntax highlighting, autocompletion, hover types, and diagnostics work automatically with no manual LSP setup.
:::
