---
title: "Expressions, Typed Locals, FCCs & Pipes"
description: "Typed local variables, cast disambiguation, generic new/call-site expressions, generic first-class callables, PHP 8.5 pipe pipelines, array shapes, and wildcard constants in .tphp."
---

# Expressions, Typed Locals, FCCs & Pipes

`.tphp` uses direct angle brackets (`<...>`) everywhere: on declarations, `new` expressions, call sites, and first-class callables. There is no turbofish (`::<...>`) syntax and no generic `instanceof`.

## Typed Local Variables

| `.tphp` Statement | Emitted PHP + PHPDoc |
| :--- | :--- |
| `positive-int $x = 1;` | `/** @var positive-int $x */ $x = 1;` |
| `if ($ok) positive-int $x = 1;` | `if ($ok) /** @var positive-int $x */ $x = 1;` |
| `int $number;` *(uninitialized)* | `/** @var int $number */ null;` |
| `positive-int $a, $b;` | `/** @var positive-int $a @var positive-int $b */ null;` |
| `class-string $cls = Foo::class;` | `/** @var class-string $cls */ $cls = Foo::class;` |
| `Box<int> $b = new Box(1);` | `/** @var Box<int> $b */ $b = new Box(1);` |

Key parsing rules:

* **Control structures & `switch`:** Typed locals work in braced blocks, **braceless control-structure bodies** (`if`, `elseif`, `else`, `while`, `for`, `foreach`, `do`, and alternative `:` syntax), and immediately after `switch` `case` labels (including parenthesized or unparenthesized ternary expressions in `case`).
* **Uninitialized typed locals:** `int $number;` compiles to `/** @var int $number */ null;`, pinning `$number`'s contract in scope without triggering an undefined-variable notice.
* **PHP cast safety:** Standalone PHP casts and cast-assignments (`(int) $x;`, `(int) $x = $raw;`) are left untouched. Real parenthesized types such as `(int|string) $u = 1;`, `(Countable&ArrayAccess) $i = $obj;`, and `((int) => string) $cb = ...;` transpile normally.

For runtime enforcement of inline `@var` contracts, compound operators, destructuring, and `unset()`, see [Inline Variables & Destructuring](/docs/core-concepts/inline-variables).

## Generic `new` & Dereferenced Chains

| `.tphp` Expression | Emitted PHP + PHPDoc |
| :--- | :--- |
| `$b = new Box<int>(1);` | `/** @var Box<int> $b */ $b = new Box(1);` *(statement-level when LHS is `$var`)* |
| `foo(new Box<int>(1));` | `foo(/** @var Box<int> */ new Box(1));` |
| `new Box<int>;` | `/** @var Box<int> */ new Box;` |
| `new Box<Dog>(new Dog())->get()` | `(/** @var Box<Dog> */ new Box(new Dog()))->get()` |
| `new Invokable<int>(1)(42)` | `(/** @var Invokable<int> */ new Invokable(1))(42)` |
| `new Box<Dog>(new Dog()) \|> consume(...)` | `(/** @var Box<Dog> */ new Box(new Dog())) \|> consume(...)` |

Unparenthesized `new Box<T>(...)` and direct or closure calls (`emptyBox<T>()`) immediately followed by `->`, `?->`, `::`, `[`, `(`, or PHP 8.5 `|>` are automatically wrapped in parentheses so `nikic/php-parser` and TypePHP Phase 2 attach the contract strictly to the inner `New_` or `FuncCall` node.

<TypePHPSnippet title="LocalsAndChains.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Box<T>
{
    public function __construct(public T $value) {}

    public function get(): T
    {
        return $this->value;
    }
}

positive-int $score = 10;
(int|string) $mixed = 'ok';
$casted = (int) '42'; // Standard PHP cast: left untouched

int $pending;
if ($score > 5) positive-int $bonus = 2;

$pending = $casted + $bonus;
echo "✓ Pending: {$pending}, mixed: {$mixed}\n";

$val = new Box<non-empty-string>('hello')->get();
echo "✓ Chained new Box<non-empty-string>()->get(): {$val}\n\n";

echo "Assigning -1 to positive-int \$score...\n";
$score = -1;
```

</TypePHPSnippet>

## Call-Site Generic Binding (`target<T>(...)`)

| `.tphp` Call | Emitted PHP + PHPDoc |
| :--- | :--- |
| `emptyBox<Dog>()` | `/** @template-bind <Dog> */ emptyBox()` |
| `emptyBox<Dog>()->add($x)` | `(/** @template-bind <Dog> */ emptyBox())->add($x)` |
| `emptyBox<Dog>() \|> consume(...)` | `(/** @template-bind <Dog> */ emptyBox()) \|> consume(...)` |
| `makePair<int, *>(1, 999)` | `/** @template-bind <int, *> */ makePair(1, 999)` |
| `$dogs->map<string>($fn)` | `$dogs-> /** @template-bind <string> */ map($fn)` |
| `$dogs?->map<string>($fn)` | `$dogs?-> /** @template-bind <string> */ map($fn)` |
| `SplFixedArray::fromArray<Dog>($xs)` | `SplFixedArray:: /** @template-bind <Dog> */ fromArray($xs)` |
| `$closure<string>('a')` | `/** @template-bind <string> */ $closure('a')` |
| `Box<Dog> $b = emptyBox<Dog>();` | `/** @var Box<Dog> $b @template-bind <Dog> */ $b = emptyBox();` |

::: info No-Whitespace Rule Before `<`
Call-site generic syntax (`target<...>(...)`) requires **zero whitespace** immediately before `<`. Spaced and compact PHP comparisons (`$a < B && C > ($b)`, `$a<b-c && $d>($e)`, `$a<>($b)`, `FOO<>($b)`) remain untouched.

Speculative lookahead commits call-site `<...>` only when balanced type arguments are immediately followed by `(`, while unambiguously malformed unclosed calls using built-in type keywords (such as `foo<string([1])`, `$obj->map<string($fn)`, or `Cls::make<positive-int($x)`) raise a `TranspileError`.
:::

For runtime `@template-bind` precedence, wildcard `*` slots, and scope lifetime, see [Explicit Template Binding (`@template-bind`)](/docs/generics/explicit-template-binding).

## Generic First-Class Callables & PHP 8.5 Pipelines

| `.tphp` Expression | Emitted PHP |
| :--- | :--- |
| `id<positive-int>(...)` | `(static fn (mixed ...$__tphpArgs): mixed => /** @template-bind <positive-int> */ id(...$__tphpArgs))` |
| `$box->map<string>(...)` | `(static fn (mixed ...$__tphpArgs): mixed => $box-> /** @template-bind <string> */ map(...$__tphpArgs))` |
| `makeBox<int>()->map<string>(...)` | `(static fn (mixed $__tphpRecv): \Closure => static fn (mixed ...$__tphpArgs): mixed => $__tphpRecv-> /** @template-bind <string> */ map(...$__tphpArgs))((/** @template-bind <int> */ makeBox()))` |
| `id<int>(...$args)` *(unpacking)* | `/** @template-bind <int> */ id(...$args)` *(remains a normal call)* |

* **Works on PHP 8.2 to 8.4 and PHP 8.5:** Lowering generic FCCs to parenthesized `(static fn (mixed ...$__tphpArgs): mixed => ...)` (or `(fn ...)` when `$this` is available inside instance methods or hooks) allows them to run on PHP 8.2+ and drop directly onto the RHS of PHP 8.5 `|>` pipelines.
* **Single receiver evaluation:** Complex receivers (`getBox()->map<T>(...)`, `makeBox<int>()->map<T>(...)`, `new Box<int>(1)->map<T>(...)`) wrap in a one-shot receiver IIFE so the receiver expression is evaluated once when the callable is created.
* **By-reference limitation:** Because forwarding uses `...$__tphpArgs`, generic FCCs forward positional and named value arguments cleanly, but **cannot forward `out` or by-reference (`&$var`) parameters**.
* **Nullsafe FCC forbidden:** `$obj?->m<T>(...)` throws a `TranspileError` because PHP forbids combining `?->` with `(...)` Closure creation.

## Array Shapes & Global Wildcard Constants

`.tphp` supports the full PHPDoc shape and constant-mask grammar:

* **Special shape keys:** Negative integer keys (`-1: string`), digit-hyphenated keys (`sha-256: non-empty-string`), quoted keys, constant keys, and keyword keys.
* **Unsealed rest forms:** `...<K, V>`, `... <K, V>`, `...string[]`, `...array<K, V>`, `...list<V>`, and bare `...`.
* **Global wildcard constants:** `int-mask-of<MY_FLAG_*>` parses cleanly without affecting spaced multiplication (`MY_CONST * $n`).

<TypePHPSnippet title="GenericFccAndPipes.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

const MY_FLAG_READ = 1;
const MY_FLAG_WRITE = 2;

function applyFlags(int-mask-of<MY_FLAG_*> $mask): void
{
    echo "✓ Mask applied: {$mask}\n";
}

$double = static<T of int>(T $x): T => $x * 2;

applyFlags(MY_FLAG_READ | MY_FLAG_WRITE);

$result = 21
    |> $double<positive-int>(...);
echo "✓ Piped generic FCC: {$result}\n\n";

echo "Passing -5 through \$double<positive-int>(...)...\n";
(-5) |> $double<positive-int>(...);
```

</TypePHPSnippet>

## Related Documentation

* Native type lowering & forbidden rules: [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
* Array shape composition & `class-string-map`: [Arrays, Lists & Shape Composition](/docs/supported-types/arrays-and-shapes)
* Explicit call-site binding rules: [Explicit Template Binding (`@template-bind`)](/docs/generics/explicit-template-binding)
