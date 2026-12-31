---
title: "Short Functions"
description: "Expression-bodied named functions, class methods, anonymous closures, and void/never fn() arrow closures using `=>` with exact 1:1 line numbers and full toolchain parity."
---

# Short Functions (`function ... => expr;`)

TypePHP Lang adds expression-bodied syntax for named functions, methods, and anonymous `function` closures using `=>`. It closes the remaining gap in PHP's callable syntax matrix alongside [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures) (`fn (...) { ... }`) and PHP 8.4 property hooks (`get => ...;`).

| Form | Block Body (`{ ... }`) | Single Expression (`=> expr`) |
| :--- | :--- | :--- |
| **`fn` (auto-capture by value)** | `fn ($x) { ... }` | `fn ($x) => $x + 1` *(and `fn (): void\|never => ...`)* |
| **Property hook `get`** | `get { ... }` | `get => $expr;` |
| **`function` (no auto-capture)** | `function f($x) { ... }` | `function f($x) => $x + 1;` *(and `: void\|never => ...;`)* |

> **Core Rule:** `function` never auto-captures outer variables, whether written with `{ ... }` or `=>`. Use explicit `use ($x)` / `use (&$ref)` on anonymous `function` closures, or use `fn` when you want automatic by-value capture.

---

## Named Functions & Methods

Any single-expression named function or concrete method (in classes, traits, enums, or anonymous classes) can replace `{ return expr; }` (or `{ expr; }` for `void`/`never`) with `=> expr;`:

<TypePHPSnippet title="ShortFunctions.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

namespace App\Math;

function add(positive-int $a, positive-int $b): int => $a + $b;

function identity<T>(T $value): T => $value;

function makeFormatter(): (int) => string => fn (int $n): string => (string) $n;

trait Doubler
{
    public function twice(int $n): int => $n * 2;
}

class Box<T>(public T $item)
{
    use Doubler;

    private list<string> $labels = ['a', 'b'];

    public function get(): T => $this->item;

    public function &labels(): array => $this->labels;

    public function withItem<U>(U $next): Box<U> mutates Box<T> => new self<U>($next);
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

$fmt = makeFormatter();
$box = new Box<int>(21);
$labels = &$box->labels();
$labels[] = 'c';

echo "add: " . add(2, 5) . "\n";
echo "identity: " . identity<string>('ok') . "\n";
echo "formatter: " . $fmt(99) . "\n";
echo "box: " . $box->get() . " (twice: " . $box->twice($box->get()) . ")\n";
echo "labels: " . implode(', ', $box->labels()) . "\n";
echo "color: " . Color::Red->hex() . "\n";
$nextBox = $box->withItem<string>('done');
echo "withItem: " . $nextBox->get() . "\n";
```

</TypePHPSnippet>

Click **Compiled** to see every `=> expr;` lower cleanly to `{ return expr; }` with lowered native PHP 8.3+ hints and PHPDocs on the exact same line numbers.

### Supported Modifiers & Features

- Visibility and method modifiers: `public`, `protected`, `private`, `static`, `final`
- Return-by-reference: `public function &items(): array => $this->items;`
- Generics: `function identity<T>(T $value): T => $value;`
- Typestate transitions: `public function withItem<U>(U $next): Box<U> mutates Box<T> => new self<U>($next);`
- Arrow-callable return types: `function makeFormatter(): (int) => string => fn (int $n): string => (string) $n;`
- Return-only types (`void`, `never`, `never-return`, `never-returns`, `no-return`), discarding any expression result
- Multi-line expressions: `match`, arrays, ternaries, nested `fn () =>`, anonymous classes, and trailing `//` comments

```tphp:line-numbers
public function withComment(): int => // compute result
    10 + 20 // trailing comment
;
```

---

## Anonymous Short `function` Closures

Anonymous `function` closures also support `=> expr` with explicit `use (...)` captures (by value or by reference) and no trailing semicolon required when passed inline:

<TypePHPSnippet title="AnonymousShortFunctions.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

function runClosures(int $factor, array $items): array
{
    $scale = function (int $x) use ($factor): int => $x * $factor;
    $id = function <T>(T $v): T => $v;
    $mapped = array_map(function (int $n): int => $n + 1, $items);

    $ref = 0;
    $bump = function (int $delta) use (&$ref): int => $ref += $delta;

    return [
        'scaled' => $scale(3),
        'id' => $id('ok'),
        'mapped' => $mapped,
        'bumped' => $bump(5),
        'ref' => $ref,
    ];
}

print_r(runClosures(4, [1, 2, 3]));
```

</TypePHPSnippet>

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

## `void` & `never` Short Functions and `fn()` Arrow Closures

Matching C# and Dart (and Kotlin lambdas), `=> expr` behaves as a **single-expression body** when the return type is `void`, `never`, `never-return`, `never-returns`, `no-return`, parenthesized `(void)`, or a local `type` alias resolving to native `void` / `never`:

- Any expression value is discarded (lowering to `{ expr; }` instead of `{ return expr; }`).
- Both `function` and `fn` forms are supported, keeping the 2×2 matrix consistent.
- Regular value-returning and untyped `fn (...) => expr` closures remain untouched as native PHP.

<TypePHPSnippet title="VoidAndNeverShortFunctions.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

type VoidRet = void;

class Sink
{
    public list<string> $log = [];

    public function push(string $item): void => array_push($this->log, $item);

    public function pushParen(string $item): (void) => $this->log[] = $item;

    public function pushAlias(string $item): VoidRet => $this->log[] = $item;

    public function fail(string $msg): never => throw new \RuntimeException($msg);

    public function run(): void
    {
        $prefix = 'evt';

        // Anonymous short `function` with explicit `use (...)`
        $anonVoid = function (string $m) use ($prefix): void => $this->log[] = "{$prefix}:{$m}";
        $anonNever = function (string $m): never => throw new \RuntimeException($m);

        // `fn()` arrow closures auto-capture outer variables by value and lower to `{ expr; }`
        $arrowVoid = fn (string $m): void => $this->log[] = "{$prefix}:{$m}";
        $arrowNever = fn (string $m): never => $this->fail($m);
        $staticArrowVoid = static fn (Sink $s, string $m): void => $s->push($m);
        $genericArrowVoid = fn<T of string>(T $m): void => $this->log[] = $m;
        $shorthandVoid = <T of string>(T $m): void => $this->log[] = $m;

        // Value-returning `fn()` stays native PHP
        $double = fn (int $n): int => $n * 2;

        $anonVoid('anon');
        $arrowVoid('arrow');
        $staticArrowVoid($this, 'static');
        $genericArrowVoid('generic');
        $shorthandVoid('shorthand');
        $this->push('method');
        $this->pushParen('paren');
        $this->pushAlias('alias');

        echo "log: " . implode(', ', $this->log) . "\n";
        echo "double: " . $double(21) . "\n";

        foreach ([$anonNever, $arrowNever] as $fn) {
            try {
                $fn('boom');
            } catch (\RuntimeException $e) {
                echo "caught: " . $e->getMessage() . "\n";
            }
        }
    }
}

(new Sink())->run();
```

</TypePHPSnippet>

Click **Compiled** to verify that `$arrowVoid` gains `use ($prefix)` and lowers to `{ ...; }`, `$double` stays a native PHP `fn` arrow, and `$this->push()` discards `array_push()`'s integer return value.

::: warning By-Value Capture & Expression-Only Rules
- `fn (...): void => expr` still captures outer variables **by value** (same as `fn (...) { ... }`). Object method calls and `$this->...` property writes work as expected, while mutating a local scalar or array variable requires `function (...) use (&$arr): void => ...`.
- Only valid PHP **expressions** are allowed after `=>`; statement-only constructs like `echo`, `unset`, and `return` still require a block body `{ ... }`.
- Cross-file `import type` aliases resolving to `void`/`never` lower natively to `mixed` in Phase 1 and cannot trigger discarding lowering automatically; use a local `type` alias or explicit `: void` / `: never` instead.
:::

---

## How It Lowers (Phase 1)

Short functions compile in Phase 1 with **zero runtime overhead** and **exact 1:1 line numbers** in non-LSP runtime and AOT builds:

- **Value-returning / untyped named functions and methods:** `=>` becomes `{ return` (adding a trailing space if the next character is not whitespace) and the terminating `;` becomes `; }`.
- **Value-returning / untyped anonymous `function` closures:** `=>` becomes `{ return` (or `{ return `) and `; }` is inserted right after the last non-trivia expression token, keeping outer `;`, `,`, `)`, and trailing `//` comments intact.
- **`void` / `never` named and anonymous `function`:** `=>` becomes `{` (or `{ `) and ends with `; }`, discarding any expression result.
- **`void` / `never` `fn (...) => expr` (including `static fn`, `fn<T>`, and shorthand `<T>(...) => expr`):** `fn` becomes `function`, captured outer variables are placed in `use (...)`, `=>` becomes `{` (or `{ `), and `; }` is inserted after the last non-trivia expression token.

```tphp:line-numbers
// Input (.tphp)
$scale = function (int $x) use ($factor): int => $x * $factor;
$mapped = array_map(function (int $n): int => $n + 1, $items);
function add(positive-int $a, positive-int $b): int => $a + $b;
public function push(string $item): void => array_push($this->log, $item);
public function fail(string $msg): never => throw new \RuntimeException($msg);
$onEvent = fn (string $m): void => $this->log[] = "{$prefix}:{$m}";
$normal = fn (int $n): int => $n * 2;
```

```php:line-numbers
// Output (PHP 8.3+)
$scale = function (int $x) use ($factor): int { return $x * $factor; };
$mapped = array_map(function (int $n): int { return $n + 1; }, $items);
/** @param positive-int $a @param positive-int $b */ function add(int $a, int $b): int { return $a + $b; }
public function push(string $item): void { array_push($this->log, $item); }
public function fail(string $msg): never { throw new \RuntimeException($msg); }
$onEvent = function (string $m) use ($prefix): void { $this->log[] = "{$prefix}:{$m}"; };
$normal = fn (int $n): int => $n * 2;
```

In LSP mode (`tphp lsp` and `tphp check`), assigned generic or richly typed short closures also hoist `@var \Closure<...>(...): ... $var` docblocks, just like block closures and `fn`.

---

## Syntax Rules & Forbidden Forms

| Rule / Invalid Construct | Error Code | Reason |
| :--- | :--- | :--- |
| **`abstract` methods with `=>` (`abstract public function foo(): int => 1;`)** | `invalid_short_function` | Abstract methods cannot declare a body. |
| **`interface` methods with `=>` (`interface I { public function foo(): int => 1; }`)** | `invalid_short_function` | Interface methods cannot declare a body. |
| **`__construct()` or `__destruct()` with `=>`** | `invalid_short_function` | Constructors and destructors cannot use `=>`. Use a block body or [Primary Constructors](/lang/docs/syntax/primary-constructors) with `init {}`. |
| **Empty expression (`function f(): int => ;`, `$f = function (): int => ;`, `$f = fn (): void => ;`)** | `missing_short_function_expression` | A short function or `void`/`never` arrow closure requires an expression after `=>`. |
| **Missing semicolon (`function f(): int => 1 + 2`)** | `missing_semicolon` | Named short functions and methods must end with `;`. |
| **`mutates` on closures (`function () mutates Box<int> => ...`)** | *(TranspileError)* | `@self-out` transitions are only allowed on non-static instance methods. |

::: tip When to Use a Property Hook vs a Short Method
Use PHP 8.4 property hooks (`public string $fullName { get => ...; }`) for zero-argument computed properties on concrete classes. Use short methods (`public function fullName(): string => ...;`) when implementing interfaces, accepting parameters, declaring generics, returning by reference, or performing one-line `void`/`never` operations.
:::

---

## Formatter, Sorting & LSP Parity

- **Formatter (`tphp fmt`):** Normalizes spacing around `=>` (including `: void => ...;`, `: never => throw ...;`, and `fn(...): void => ...`), maintains blank-line separation between top-level short functions and between class methods, wraps long parameter lists according to `max_line_length`, and indents multi-line `match` bodies cleanly.
- **Member Sorters:** `sort_methods` sorts short methods alongside block and abstract methods; `sort_properties` safely skips short methods with `match` bodies and properties initialized with `function (...) => ...;`.
- **Static Analysis & LSP:** `tphp check` (PHPStan/Psalm), `GenericArityChecker`, `UnusedTemplateChecker`, `TphpStructureChecker`, `HoverEnricher` (preserving rich signatures, docblocks, and arrow-callable return types like `: (positive-int) => non-empty-string`), and `SourceMap` position mapping all support short functions with full parity.

## Related Documentation

* Closures with automatic by-value capture: [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures)
* Callable syntax and arrow types: [Functions & Arrow Callables](/lang/docs/syntax/functions-and-callables)
* Concise class initialization: [Primary Constructors](/lang/docs/syntax/primary-constructors)
* Full forbidden-construct reference: [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
