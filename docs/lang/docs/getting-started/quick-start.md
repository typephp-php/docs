---
title: "Quick Start"
description: "Write your first .tphp file, run it, and find the same type error at runtime and with static analysis."
---

# Quick Start

A `.tphp` file is a PHP file with a richer type syntax. In this guide you write one small function, run it, and see TypePHP catch a mistake: first while the code runs, then without running it.

You need PHP 8.3 or newer. If you haven't installed the package yet:

```bash
composer require --dev typephp/lang
```

## 1. Write Your First `.tphp` File

Create `src/greet.tphp`:

<TypePHPSnippet title="src/greet.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

function greet(non-empty-string $name): non-empty-string
{
    return "Hello $name";
}

echo greet('Alice'), "\n";
echo greet('');
```

</TypePHPSnippet>

`non-empty-string` is a string that can't be `''`. Plain PHP has no such type, but in `.tphp` you can write it directly in the function signature.

## 2. Run It

From your project root:

```bash
vendor/bin/tphp run src/greet.tphp
```

There is nothing to build or configure first: TypePHP translates the file to plain PHP on the fly (this is called transpiling) and runs it. The first call works, and the second one fails:

```text
Hello Alice
Fatal error: Uncaught TypePHP\Exception\TypeError: greet(): Argument $name must be of type non-empty-string, empty string ('') given in src/greet.tphp on line 9
```

The error names the argument, the expected type, and the line in your `.tphp` file. You can also click **Run** in the snippet above to see it in the browser.

## 3. Find the Same Mistake Without Running It

`tphp check` uses [PHPStan](https://phpstan.org) or [Psalm](https://psalm.dev), tools that read your code and report type errors without executing it. If you have neither, install PHPStan:

```bash
composer require --dev phpstan/phpstan
```

PHPStan needs to know which files to check and how strict to be. Create `phpstan.neon` in your project root:

```neon
parameters:
    level: max
    paths:
        - src
```

`level: max` turns on the strictest checks. Now run:

```bash
vendor/bin/tphp check
```

It reports the same line:

```text
src/greet.tphp
  Parameter #1 $name of function greet expects non-empty-string, '' given.
  src/greet.tphp:9  [argument.type]
```

If you use Psalm instead, it needs a `psalm.xml` file. If you don't have one, create it with `vendor/bin/psalm --init src`, then run the same `tphp check` command. See [Static Analysis](/lang/docs/toolchain/static-analysis) for more options.

Remove line 9, and both commands pass.

## 4. Try a Generic Class

A generic class works with a type that you choose when you create the object. Here, `T` stands for that type, and `list<T>` is an array of `T` values with keys 0, 1, 2 and so on:

<TypePHPSnippet title="src/Collection.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Collection<T>
{
    public list<T> $items = [];

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}

$numbers = new Collection<int>();
$numbers->add(1);
$numbers->add('two');
```

</TypePHPSnippet>

`new Collection<int>()` accepts only integers, so line 15 throws a `TypeError`. Run it with `vendor/bin/tphp run src/Collection.tphp`, or check it with the same `tphp check` command as before.

## Before You Rename Existing Files

Every `.tphp` file uses `declare(strict_types=1);`, even if you don't write it. Code that relies on PHP converting types for you, such as `strlen(12345)`, throws a `TypeError` after you rename the file from `.php` to `.tphp`.

You don't have to convert everything. `.php` and `.tphp` files work side by side, so you can move one file at a time. See [the FAQ on strict types](/lang/docs/faq#why-is-declare-strict-types-0-forbidden-in-tphp-can-it-break-existing-php-code) and [PHP & PHPDoc Interop](/lang/docs/toolchain/php-interop).

## Coming From PHPDoc

If you already write types in docblocks, this is how they look in `.tphp`. The runtime checks are the same for both styles:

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

## Set Up Your Project

When you are ready to use `.tphp` in a project, create the configuration file:

```bash
vendor/bin/tphp config:init
composer dump-autoload
```

This sets up two files:

* `typephp.php` holds the settings, such as where your `.tphp` files are. If you already have this file, only a `'lang'` section is added.
* `tphp_autoload.php` lets PHP find your compiled classes in production, where `typephp/lang` is usually not installed. The command adds it to `composer.json`, and `composer dump-autoload` activates it.

Commit both files. See [Configuration](/lang/docs/getting-started/configuration) for all options.

Builds go to `dist/` by default. If you use a PHP formatter such as Pint or PHP-CS-Fixer, exclude that folder, because reformatting the compiled files breaks their line numbers. See [Formatter](/lang/docs/toolchain/formatter#safety-guarantees-limitations).

These are the commands you will use most:

| Command | What it does |
| :--- | :--- |
| `vendor/bin/tphp run <file>` | Run a `.tphp` script |
| `vendor/bin/tphp check` | Find type errors with PHPStan or Psalm |
| `vendor/bin/tphp fmt` | Format `.tphp` files |
| `vendor/bin/tphp build` | Compile `.tphp` files to plain `.php`, usually for production |

The full list is in [CLI Commands](/lang/docs/toolchain/cli-and-builds).

## Where to Go Next

* **More types:** [simple types](/docs/supported-types/primitives-and-scalars) like `positive-int`, and [arrays](/docs/supported-types/arrays-and-shapes) like `list<T>` and `array{id: int}`.
* **More syntax:** [Primary Constructors](/lang/docs/syntax/primary-constructors), [Generics](/lang/docs/syntax/generics-and-variance), and [Functions & Arrow Callables](/lang/docs/syntax/functions-and-callables).
* **Coming from TypeScript?** See [how TypePHP Lang compares](/lang/docs/getting-started/comparison#typephp-lang-vs-typescript-similar-syntax-opposite-philosophy).
* **Frameworks:** [Symfony](/lang/docs/toolchain/symfony).
* **Production:** [builds and deployment](/lang/docs/toolchain/cli-and-builds).

::: tip Zero-Config Editor Support
Install the official **TypePHP (.tphp)** extension for [PhpStorm](https://plugins.jetbrains.com/plugin/37465-typephp--tphp-) or [VS Code](https://marketplace.visualstudio.com/items?itemName=ReymartCalicdan.typephp-lang) and open any `.tphp` file. Syntax highlighting, autocompletion, hover types, and diagnostics work automatically with no manual LSP setup.
:::
