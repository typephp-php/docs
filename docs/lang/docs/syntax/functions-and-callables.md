---
title: "Functions, Arrow Callables & Generic Arrows"
description: "Write typed functions, methods, TypeScript-precedence arrow callables, PHPStan Closure/callable signatures, and generic arrow functions in .tphp."
---

# Functions, Arrow Callables & Generic Arrows

Functions and methods in `.tphp` lower rich types directly into valid PHP 8.3+ signatures paired with same-line PHPDoc annotations. When a signature uses only plain native PHP types, `.tphp` emits **no redundant PHPDoc**.

For multi-line auto-capturing closures (`fn (...) { ... }`), see the dedicated [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures) page.

## Syntax Overview

| `.tphp` Syntax | Emitted PHP + PHPDoc |
| :--- | :--- |
| `function id<T>(T $x): T` | `/** @template T @param T $x @return T */ function id(mixed $x): mixed` |
| `function f(positive-int $n): non-empty-string` | `/** @param positive-int $n @return non-empty-string */ function f(int $n): string` |
| `function f(int $x): string` *(native only)* | `function f(int $x): string` *(no PHPDoc emitted)* |
| `public function me(): $this` | `/** @return $this */ public function me(): static` |
| `function map<T, R>(list<T> $xs, (T) => R $fn): list<R>` | `/** @template T @template R @param list<T> $xs @param \Closure(T): R $fn @return list<R> */ function map(array $xs, \Closure $fn): array` |
| `(int) => string\|null` | `@param \Closure(int): (string\|null)` *(native `\Closure`)* |
| `Closure<T of Animal>(T): list<T>` | `@param Closure<T of Animal>(T): list<T>` *(native `\Closure`)* |
| `<T>(T $x): T => $x` | `/** @template T @param T $x @return T */ fn (mixed $x): mixed => $x` |

## Arrow Callables vs. PHPStan Callable Precedence

`.tphp` supports both concise arrow callable syntax (`(A, B) => R`) and standard PHPStan syntax (`Closure(A, B): R` / `callable(A, B): R`). Their union precedence intentionally follows each syntax's convention:

* **Arrow callables (`(A) => B|C`) use TypeScript precedence:** Unions and intersections bind to the **return type**. Always emits fully qualified `\Closure(A): (B|C)` (native `\Closure`) so arrow callables work in any namespace without `use Closure;`.
* **Explicit outer unions on arrow callables:** Wrap the callable in parentheses: `((int) => string)|null` lowers to `(\Closure(int): string)|null` (native `\Closure|null`).
* **PHPStan `Closure(int): string|null` keeps PHPStan precedence:** The `|null` applies to the **outer callable** (`\Closure|null`), not the return type.
* **Intersection returns:** `Closure(int): Countable&ArrayAccess` and `callable(int): Countable&ArrayAccess` bind the intersection **inside** the return type (`: (Countable&ArrayAccess)`) rather than intersecting the outer `\Closure` or `callable`.

::: tip `callable` vs. Arrow Callables on Properties
PHP forbids `callable` anywhere in property types, so `callable(int): void $cb;` lowers natively to `mixed`. Arrow callables like `(int) => void $cb;` lower to `\Closure`, which PHP allows natively on properties. See [Properties, Hooks & Constants](/lang/docs/syntax/properties-hooks-and-constants) for property-level callable handling.
:::

<TypePHPSnippet title="ArrowCallables.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

namespace App\Callables;

function transform<T, R>(list<T> $items, (T) => R|null $fn): list<R|null>
{
    $out = [];
    foreach ($items as $item) {
        $out[] = $fn($item);
    }

    return $out;
}

function acceptOptional(Closure(int): string|null $fn): ?string
{
    return $fn ? $fn(42) : null;
}

$res = transform([1, 2, 3], static fn (int $n): ?string => $n > 1 ? "n={$n}" : null);
echo "✓ Arrow callable result: " . json_encode($res) . "\n";
echo "✓ Optional PHPStan Closure (null): " . var_export(acceptOptional(null), true) . "\n\n";

echo "Passing a callback returning empty string to transform<int, non-empty-string>()...\n";
transform<int, non-empty-string>([1], static fn (int $n): string => '');
```

</TypePHPSnippet>

Switch to **Compiled** to verify that `transform()` emits `\Closure(T): (R|null)` while `acceptOptional()` emits native `\Closure|null`.

## Generic Arrow Functions

Short arrow functions accept `<T>` template lists right after `fn` or `static`:

* Both **spaced** (`static <T>(T $x): T => $x`) and **unspaced** (`static<T>(T $x): T => $x`) forms are supported and preserve whitespace between `static` and `fn`.
* **Ternary scope isolation:** In unparenthesized ternaries (`$cond ? fn<T>(T $x): T => $x : fn (T $y): T => $y`), template scopes isolate cleanly at the outer ternary `:` while keeping inner ternaries inside arrow bodies intact.

<TypePHPSnippet title="GenericArrows.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

$pick = fn<T of int|string>(T $x): T => $x;
$double = static<T of int>(T $x): T => $x * 2;

$useDouble = true;
$handler = $useDouble
    ? fn<T of int>(T $x): T => $x * 2
    : fn<T of int>(T $x): T => $x + 1;

echo "✓ Pick: " . $pick('hello') . "\n";
echo "✓ Double: " . $double(21) . "\n";
echo "✓ Ternary handler: " . $handler(10) . "\n\n";

echo "Calling \$double<positive-int>(-5)...\n";
$double<positive-int>(-5);
```

</TypePHPSnippet>

## Unspaced Return Shapes & Default Expressions

* **Unspaced return shapes:** Return types immediately followed by `{` are disambiguated cleanly by `TypeParser::tryParseReturnShape()`:
  * `public function arr():array{return [];}` (body block)
  * `public function emptyArr():array{}` (empty body block)
  * `public function shapeRet():array{id: positive-int}{return ['id' => 1];}` (return shape followed by body block)
* **Parameter default expressions:** Generic `new`, anonymous classes, closures, and generic first-class callables inside parameter defaults (for example, `Closure $id = id<positive-int>(...)`) are transpiled using `static fn` because `$this` is unavailable in default values.

## Known Limitations

* **Shorthand `<T>(...)` syntax is expression-only:** Shorthand generic arrows without the `fn` keyword (`<T>(T $x): T => $x`) only support `=> expr` arrow bodies. Multi-line block closures with templates must include `fn`: `fn<T>(T $x): T { ... }`.
* **No declaration-site variance on callables or type aliases:** `<covariant T>` and `<contravariant T>` are allowed only on `class`, `interface`, and `trait` declarations, not on functions, methods, closures, or generic `type` aliases.
* **No `mutates` on functions or closures:** Typestate `mutates` requires a non-static `$this` instance method.

## Related Documentation

* Multi-line auto-capturing closures: [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures)
* By-reference & `out` parameters: [Typestates & Out Parameters](/lang/docs/syntax/typestates-and-out-params)
* Call-site generics & FCCs: [Call-Site Generics, FCCs & Pipes](/lang/docs/syntax/expressions-locals-and-pipes)
* Runtime callable enforcement: [Callables & Closures](/docs/supported-types/callables-and-closures)
