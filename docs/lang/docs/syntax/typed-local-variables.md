---
title: "Typed Local Variables"
description: "Declare initialized, uninitialized, and multi-variable typed locals in .tphp with full support for generics, parenthesized unions, cast disambiguation, control structures, and file-level aliases."
---

# Typed Local Variables

`.tphp` lets you place PHP, PHPDoc, and generic types directly in front of local variable declarations instead of writing `/** @var Type $var */` comments above every assignment.

During Phase 1, declarations lower cleanly to inline `@var` annotations with exact 1-to-1 line numbers. Phase 2 (`typephp/typephp`) then enforces the contract on initialization, reassignment, compound operations, destructuring, and `unset()`.

For full runtime scoping and enforcement details, see the core [Inline Variables & Destructuring](/docs/core-concepts/inline-variables) guide.

## Syntax Overview

| `.tphp` Statement | Emitted PHP + PHPDoc |
| :--- | :--- |
| `positive-int $x = 1;` | `/** @var positive-int $x */ $x = 1;` |
| `int $number;` *(uninitialized)* | `/** @var int $number */ null;` |
| `positive-int $a, $b;` *(multi-variable)* | `/** @var positive-int $a @var positive-int $b */ null;` |
| `class-string $cls = Foo::class;` | `/** @var class-string $cls */ $cls = Foo::class;` |
| `Box<int> $b = new Box(1);` | `/** @var Box<int> $b */ $b = new Box(1);` |
| `$b = new Box<int>(1);` | `/** @var Box<int> $b */ $b = new Box(1);` *(statement-level when LHS is `$var`)* |
| `Box<Dog> $b = emptyBox<Dog>();` | `/** @var Box<Dog> $b @template-bind <Dog> */ $b = emptyBox();` |
| `if ($ok) positive-int $x = 1;` | `if ($ok) /** @var positive-int $x */ $x = 1;` |

::: tip Prefer `$users = new Collection<User>();` for `new` Instantiations
When instantiating a generic class directly, prefer placing type arguments on `new` (`$users = new Collection<User>();`) rather than repeating the class name on the left (`Collection<User> $users = new Collection();`). Both emit identical `/** @var Collection<User> $users */ $users = new Collection();` output. Use left-side typed locals for scalars/shapes, uninitialized declarations, factory results, or widening an existing variable (such as `Shelter<Animal> $anyShelter = $dogShelter;`).
:::

## Uninitialized & Multi-Variable Declarations

You can declare a variable's type before assigning it inside a branch or later in the function:

* **`int $number;`** compiles to `/** @var int $number */ null;`. This pins `$number`'s contract in TypePHP's scope without triggering an undefined-variable notice.
* **`positive-int $a, $b;`** compiles to `/** @var positive-int $a @var positive-int $b */ null;`, pinning the same contract on every listed variable.

## Parenthesized Types & PHP Cast Disambiguation

Unions, intersections, and arrow callables can be wrapped in parentheses at statement start:

```tphp:line-numbers
(int|string) $value = 1;
(Countable&ArrayAccess) $collection = new ArrayObject();
((int) => non-empty-string) $format = fn (int $n): string => "id_{$n}";
```

Standalone PHP casts and cast-assignments are detected and left completely untouched:

```tphp:line-numbers
(int) $x;          // Standard PHP cast expression: untouched
(int) $x = $raw;   // Cast assignment: untouched
$n = (int) '42';   // RHS cast: untouched
```

## Control Structures & `switch` / `case`

Typed local declarations work inside:

* Standard braced blocks (`if { ... }`, `foreach { ... }`, `try { ... }`, `while { ... }`)
* **Braceless control-structure bodies** (`if`, `elseif`, `else`, `while`, `for`, `foreach`, `do`, and alternative `:` syntax)
* Immediately after `switch` `case` labels, including parenthesized or unparenthesized ternary expressions in `case`

<TypePHPSnippet title="TypedLocals.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Box<T>
{
    public function __construct(public T $value) {}
}

positive-int $score = 10;
(int|string) $status = 'ok';
$casted = (int) '42'; // Standard PHP cast: left untouched

int $pending;
positive-int $a, $b;

if ($score > 5) positive-int $bonus = 2;

$pending = $casted + $bonus;
$a = 5;
$b = 10;

$labelBox = new Box<non-empty-string>('ready');
echo "✓ pending={$pending}, status={$status}, a={$a}, b={$b}, box={$labelBox->value}\n\n";

echo "Assigning -3 to positive-int \$b...\n";
$b = -3;
```

</TypePHPSnippet>

Switch to **Compiled** to verify how `int $pending;` and `positive-int $a, $b;` lower to `/** @var ... */ null;`, and how `(int) '42'` stays untouched.

## File-Level Aliases on Bare Top-Level Locals

Inside a class, function, method, closure, or multi-line `fn (...) { ... }`, any declaration-scoped `type` or `import type` works on typed locals.

At **bare top-level script scope**, non-recursive, non-generic local file-level aliases expand inline directly into their resolved PHPDoc RHS. Unions and intersections are automatically parenthesized when preceded by `?` or followed by `[]` or `&`:

<TypePHPSnippet title="AliasLocals.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

type UserId = positive-int;
type StringOrInt = string|int;

UserId $userId = 7;
StringOrInt[] $items = ['alpha', 42];
?StringOrInt $optional = null;

$kind = 'num';
switch ($kind) {
    case 'num':
        positive-int $value = 10;
        $value += 5;
        echo "✓ userId={$userId}, items=" . count($items) . ", optional=" . var_export($optional, true) . ", value={$value}\n\n";
        break;
}

echo "Multiplying UserId \$userId by -2...\n";
$userId *= -2;
```

</TypePHPSnippet>

Click **Compiled** to see `StringOrInt[]` expand inline to `(string|int)[]` and `?StringOrInt` expand to `?(string|int)`.

::: warning Top-Level Alias Restriction
**Imported**, **generic**, and **recursive** file-level aliases cannot be used in bare top-level script statements (because bare statements have no declaration header for `@phpstan-type` / `@phpstan-import-type` hoisting). Doing so throws a `TranspileError`. Move them inside a class, function, or closure instead.
:::

## Runtime Enforcement & Known Limitations

Once emitted as `@var` annotations, `typephp/typephp` handles all downstream runtime safety automatically:

* **Compound operators & increments:** `$x += 5`, `$x *= -2`, `$x++`, and `$x--` re-validate the contract.
* **Shape destructuring:** Destructuring an array shape (`['id' => $id] = $payload;`) propagates field types to the local variables.
* **`unset()` pre-validation:** Blocks removing required shape keys or breaking sequential `list<T>` indices, while eliminating provably safe `unset($map[$k])` checks at compile time.
* **Lexical block scoping:** Contracts declared inside `if`, `foreach`, `while`, `for`, or `try/catch` apply within that block and restore outer contracts on exit.
* **Fine-grained config toggles:** Toggle individual categories in `typephp.php` under `'inline_vars'` (`scalars`, `arrays`, `objects`, `generics`, `callables`, `properties`).

Limitations to keep in mind:

* **Statement-start only:** Typed local syntax (`Type $x = ...;`) applies only at statement start (not mid-expression, inside `for (...)` headers, or inside `foreach (... as Type $x)`).
* **No `eval()` transpilation:** Code passed as strings to `eval()` is never transpiled.
* **Uninitialized multi-variable syntax:** Comma-separated declarations (`positive-int $a, $b;`) apply only when uninitialized (not `positive-int $a = 1, $b = 2;`).

## Related Documentation

* Full runtime `@var` behavior: [Inline Variables & Destructuring](/docs/core-concepts/inline-variables)
* Generic `new`, call-site bindings, FCCs & pipes: [Call-Site Generics, FCCs & Pipes](/lang/docs/syntax/expressions-locals-and-pipes)
* Alias hoisting rules: [Type Aliases & Imports](/lang/docs/syntax/type-aliases-and-imports)
* Forbidden syntax (`Box<> $b = ...`, unknown hyphenated types): [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
