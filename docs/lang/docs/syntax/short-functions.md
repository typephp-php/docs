---
title: "Short Functions"
description: "Expression-bodied named functions, class methods, and anonymous closures using `function ... => expr;` with zero auto-capture, exact 1:1 line numbers, and full toolchain parity."
---

# Short Functions (`function ... => expr;`)

TypePHP Lang adds expression-bodied syntax for named functions, methods, and anonymous `function` closures using `=>`. It closes the remaining gap in PHP's callable syntax matrix alongside [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures) (`fn (...) { ... }`) and PHP 8.4 property hooks (`get => ...;`).

| Form | Block Body (`{ ... }`) | Single Expression (`=> expr`) |
| :--- | :--- | :--- |
| **`fn` (auto-capture by value)** | `fn ($x) { ... }` | `fn ($x) => $x + 1` |
| **Property hook `get`** | `get { ... }` | `get => $expr;` |
| **`function` (no auto-capture)** | `function f($x) { ... }` | `function f($x) => $x + 1;` |

> **Core Rule:** `function` never auto-captures outer variables, whether written with `{ ... }` or `=>`. Use explicit `use ($x)` / `use (&$ref)` on anonymous `function` closures, or use `fn` when you want automatic by-value capture.

---

## Named Functions & Methods

Any single-expression named function or concrete method (in classes, traits, enums, or anonymous classes) can replace `{ return expr; }` with `=> expr;`:

```tphp:line-numbers
<?php

namespace App\Math;

function add(positive-int $a, positive-int $b): int => $a + $b;

function identity<T>(T $value): T => $value;

class Box<T>(public T $item)
{
    /** @var array<int, string> */
    private array $labels = ['a', 'b'];

    public function get(): T => $this->item;

    public function &labels(): array => $this->labels;

    public function withItem<U>(U $next): Box<U> mutates Box<T> => new self<U>($next);
}

trait Doubler
{
    public function twice(int $n): int => $n * 2;
}

enum Color: string
{
    case Red = 'red';
    case Blue = 'blue';

    public function hex(): string => match ($this) {
        self::Red => '#ff0000',
        self::Blue => '#0000ff',
    };
}
```

### Supported Modifiers & Features

- Visibility and method modifiers: `public`, `protected`, `private`, `static`, `final`
- Return-by-reference: `public function &items(): array => $this->items;`
- Generics: `function identity<T>(T $value): T => $value;`
- Typestate transitions: `public function withItem<U>(U $next): Box<U> mutates Box<T> => new self<U>($next);`
- Arrow-callable return types: `function makeFormatter(): (int) => string => fn (int $n): string => (string) $n;`
- Multi-line expressions: `match`, arrays, ternaries, nested `fn () =>`, anonymous classes, and trailing `//` comments

```tphp:line-numbers
public function withComment(): int => // compute result
    10 + 20 // trailing comment
;
```

---

## Anonymous Short `function` Closures

Anonymous `function` closures also support `=> expr` with explicit `use (...)` captures (by value or by reference) and no trailing semicolon required when passed inline:

```tphp:line-numbers
<?php

function runClosures(int $factor, array $items): array
{
    $scale = function (int $x) use ($factor): int => $x * $factor;
    $id = function <T>(T $v): T => $v;
    $mapped = array_map(function (int $n): int => $n + 1, $items);

    $ref = 0;
    $bump = function (int $delta) use (&$ref): int => $ref += $delta;

    return [$scale(3), $id('ok'), $mapped, $bump(5), $ref];
}
```

### No Auto-Capture & Leak Prevention

Outer variables are never auto-captured by `function (...) => expr`, and variables referenced inside a short `function` closure or method never leak into an enclosing `fn (...) { ... }` closure's `use (...)` list:

```tphp:line-numbers
function outerCaptureCheck(int $outer, int $explicit): \Closure
{
    return fn (int $arg): int {
        // Only $explicit is captured by $shortClosure; $leaked does not leak into fn's use(...)
        $shortClosure = function (int $p) use ($explicit): int => $p + $explicit;
        $anon = new class() {
            public function compute(int $z): int => $z * 2;
        };

        return $outer + $arg + $shortClosure(1) + $anon->compute(2);
    };
}
```

In the editor, auto-capture variable completions are intentionally disabled inside anonymous `function (...) => ...` closures.

---

## How It Lowers (Phase 1)

Short functions compile in Phase 1 with **zero runtime overhead** and **exact 1:1 line numbers** in non-LSP runtime and AOT builds:

- **Named functions and methods:** `=>` becomes `{ return` (adding a trailing space if the next character is not whitespace) and the terminating `;` becomes `; }`.
- **Anonymous closures:** `=>` becomes `{ return` (or `{ return `) and `; }` is inserted right after the last non-trivia expression token, keeping outer `;`, `,`, `)`, and trailing `//` comments intact.

```tphp:line-numbers
// Input (.tphp)
$scale = function (int $x) use ($factor): int => $x * $factor;
$mapped = array_map(function (int $n): int => $n + 1, $items);
function add(positive-int $a, positive-int $b): int => $a + $b;
```

```php:line-numbers
// Output (PHP 8.3+)
$scale = function (int $x) use ($factor): int { return $x * $factor; };
$mapped = array_map(function (int $n): int { return $n + 1; }, $items);
/** @param positive-int $a @param positive-int $b */ function add(int $a, int $b): int { return $a + $b; }
```

In LSP mode (`tphp lsp` and `tphp check`), assigned generic or richly typed short closures also hoist `@var \Closure<...>(...): ... $var` docblocks, just like block closures and `fn`.

---

## Syntax Rules & Forbidden Forms

| Rule / Invalid Construct | Error Code | Reason |
| :--- | :--- | :--- |
| **Return-only types (`: void`, `: never`, `: never-return`, `: never-returns`, `: no-return`, including `: (void)`)** | `invalid_short_function` | `=> expr` always lowers to `{ return expr; }`, and PHP forbids returning a value from `void` or `never` functions. Use a block body `{ ... }` instead. |
| **`abstract` methods with `=>` (`abstract public function foo(): int => 1;`)** | `invalid_short_function` | Abstract methods cannot declare a body. |
| **`interface` methods with `=>` (`interface I { public function foo(): int => 1; }`)** | `invalid_short_function` | Interface methods cannot declare a body. |
| **`__construct()` or `__destruct()` with `=>`** | `invalid_short_function` | Constructors and destructors cannot return values. Use a block body or [Primary Constructors](/lang/docs/syntax/primary-constructors) with `init {}`. |
| **Empty expression (`function f(): int => ;`, `$f = function (): int => ;`)** | `missing_short_function_expression` | A short function body requires an expression after `=>`. |
| **Missing semicolon (`function f(): int => 1 + 2`)** | `missing_semicolon` | Named short functions and methods must end with `;`. |
| **`mutates` on closures (`function () mutates Box<int> => ...`)** | *(TranspileError)* | `@self-out` transitions are only allowed on non-static instance methods. |

::: tip When to Use a Property Hook vs a Short Method
Use PHP 8.4 property hooks (`public string $fullName { get => ...; }`) for zero-argument computed properties on concrete classes. Use short methods (`public function fullName(): string => ...;`) when implementing interfaces, accepting parameters, declaring generics, or returning by reference.
:::

---

## Formatter, Sorting & LSP Parity

- **Formatter (`tphp fmt`):** Normalizes spacing around `=>`, maintains blank-line separation between top-level short functions and between class methods, wraps long parameter lists according to `max_line_length`, and indents multi-line `match` bodies cleanly.
- **Member Sorters:** `sort_methods` sorts short methods alongside block and abstract methods; `sort_properties` safely skips short methods with `match` bodies and properties initialized with `function (...) => ...;`.
- **Static Analysis & LSP:** `tphp check` (PHPStan/Psalm), `GenericArityChecker`, `UnusedTemplateChecker`, `TphpStructureChecker`, `HoverEnricher` (preserving rich signatures, docblocks, and arrow-callable return types like `: (positive-int) => non-empty-string`), and `SourceMap` position mapping all support short functions with full parity.

## Related Documentation

* Closures with automatic by-value capture: [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures)
* Callable syntax and arrow types: [Functions & Arrow Callables](/lang/docs/syntax/functions-and-callables)
* Concise class initialization: [Primary Constructors](/lang/docs/syntax/primary-constructors)
* Full forbidden-construct reference: [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
