---
title: "Explicit Call-Site Generic Binding (@template-bind)"
description: "Explicitly bind generic template arguments on PHP function, method, and closure calls with @template-bind <...>, overriding inference, enforcing refinements, and typing empty factories."
---

# Explicit Call-Site Generic Binding (`@template-bind`)

PHP has no native syntax for explicit call-site generic arguments (like C#'s `SomeFunction<string>(...)`, TypeScript's `fn<int | string>(...)`, or Rust's `collect::<Vec<Dog>>()`).

While TypePHP's call-site inference handles most generic calls automatically, there are cases where inference cannot know your intent like empty factories with zero arguments, variadic widening unions, PHPDoc refinements that PHP's native types cannot express (`positive-int`, `non-empty-string`, array shapes), or locking bounded templates against implicit widening.

TypePHP solves this with **`/** @template-bind <...> */`**: an inline call-site annotation that binds and locks a callee's generic templates **before the call executes**.

---

## When to Use Inference vs. `@var` vs. `@template-bind`

`@template-bind` is designed as a **precision escape hatch**, not a replacement for normal inference or `@var`:

| Approach | Best Used For | Static Analyzer / IDE Support |
| :--- | :--- | :--- |
| **Automatic Inference** *(default)* | Everyday generic calls where arguments already determine `T` (e.g. `pair(1, 2)`, `$dogs->map(fn (Dog $d): string => $d->name)`). | Full (PHPStan, Psalm, IDEs) |
| **Inline `@var`** (`/** @var Box<Dog> */`) | Instantiating `new Box()` or typing a local variable assignment (`$list = mutableListOf();`). | Full (PHPStan, Psalm, IDEs) |
| **`@template-bind <...>`** | Overriding inference on `void`/variadic functions, locking bounded templates, enforcing PHPDoc refinements (`positive-int`, shapes) mid-chain, or typing empty factories inline without temporary variables. | TypePHP runtime *(ignored by PHPStan/Psalm)* |

::: info Static Analyzer Note
`@template-bind` is a TypePHP-specific runtime annotation. PHPStan, Psalm, and IDEs safely ignore it as an unknown PHPDoc tag. For simple variable assignments where you also want IDE autocomplete and static analysis narrowing, prefer `/** @var MutableList<Dog> $list */`.
:::

---

## Pre-Call Override, Widening & Locking

Unlike `@var` (which validates a value *after* a call returns), `@template-bind` binds the callee's templates **before parameter validation runs**. This unlocks three capabilities inference alone cannot express:

1. **Widening Unions (`<int|string>`):** Without `@template-bind`, `variadicBox(1, 2, '3')` infers `T = int` from the first argument and rejects `'3'`. Binding `<int|string>` explicitly widens `T` before argument 0 is checked.
2. **Scalar Refinements (`<positive-int>`, `<non-empty-string>`):** Runtime values only infer coarse PHP types (`int`, `string`). `@template-bind` lets you enforce refined PHPDoc constraints on every argument.
3. **Locking Bounded Templates:** Normally, a bounded method template like `@template T of Animal` widens `Dog` + `Cat` into `Dog|Cat`. Explicitly binding `<Dog>` **locks** `T` against implicit widening, rejecting `Cat` immediately.

<TypePHPSnippet title="Pre-Call Override, Widening & Bound Locking" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

interface Animal {}
class Dog implements Animal {}
class Cat implements Animal {}
class Car {}

/**
 * @template T
 * @param T ...$items
 * @return list<T>
 */
function collectItems(mixed ...$items): array
{
    return array_values($items);
}

/**
 * @template T of Animal
 * @param T ...$animals
 * @return list<T>
 */
function adoptAnimals(Animal ...$animals): array
{
    return array_values($animals);
}

// 1. Explicit widening: Allows heterogeneous int|string without failing on first-arg inference
/** @template-bind <int|string> */
$mixed = collectItems(1, 2, '3');
echo "✓ Widened list: " . implode(', ', $mixed) . "\n";

// 2. Explicit scalar refinement: Enforces positive-int across all variadic items
/** @template-bind <positive-int> */
$positives = collectItems(1, 2, 3);
echo "✓ Positive ints: " . implode(', ', $positives) . "\n";

// 3. Explicit union on bounded template: Dog|Cat satisfies Animal
/** @template-bind <Dog|Cat> */
$pets = adoptAnimals(new Dog(), new Cat());
echo "✓ Adopted " . count($pets) . " pets under <Dog|Cat>\n\n";

// 4. Locking bounded template: <Dog> disables implicit widening and rejects Cat!
echo "Attempting to pass Cat into adoptAnimals() locked to <Dog>...\n";
/** @template-bind <Dog> */
adoptAnimals(new Dog(), new Cat());
```

</TypePHPSnippet>

### Upper-Bound Validation at the Call Site

Explicitly bound arguments are validated against the callee's `@template T of Bound` constraints (including cross-referenced bounds like `@template U of T`) before parameters are checked:

```php:line-numbers
/** @template-bind <Car> */
adoptAnimals(new Dog());
// Throws TypeError: adoptAnimals(): Generic type argument Car does not satisfy upper bound Animal of template T
```

---

## Multi-Template Binding, Defaults & Wildcards (`*`)

Bind multiple templates positionally in declaration order, separated by commas:

```php:line-numbers
/**
 * @template K
 * @template V = string
 * @param K $key
 * @param V $value
 * @return array{0: K, 1: V}
 */
function makePair(mixed $key, mixed $value): array
{
    return [$key, $value];
}
```

### Partial Binding vs. Explicit Wildcards (`*`)

When you pass fewer arguments than the callee declares:

- **Omitted template with a default (`@template V = string`):** Binds and locks to its declared default (`string`), matching TypeScript and PHPStan generic default semantics.
- **Omitted template without a default (`@template V`):** Remains unbound and falls back to normal argument inference.
- **Explicit wildcard (`*`):** Explicitly skips binding that slot, even if it has a default, letting normal inference run for that position while locking the others.

<TypePHPSnippet title="Multi-Template Binding, Defaults & Wildcards" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

/**
 * @template K
 * @template V = string
 * @param K $key
 * @param V $value
 * @return array{0: K, 1: V}
 */
function makePair(mixed $key, mixed $value): array
{
    return [$key, $value];
}

// 1. Full explicit bind: K = string, V = positive-int
/** @template-bind <string, positive-int> */
$p1 = makePair('score', 100);
echo "✓ Full bind: " . json_encode($p1) . "\n";

// 2. Partial bind with default: K = int, V automatically uses default `string`
/** @template-bind <int> */
$p2 = makePair(1, 'ok');
echo "✓ Partial bind (default V = string): " . json_encode($p2) . "\n";

// 3. Explicit wildcard `*`: K = int, V opts out of default and infers `int`
/** @template-bind <int, *> */
$p3 = makePair(1, 999);
echo "✓ Wildcard bind (<int, *>): " . json_encode($p3) . "\n\n";

// 4. Partial bind enforces default V = string and rejects 999!
echo "Passing 999 with partial @template-bind <int> (default V = string)...\n";
/** @template-bind <int> */
makePair(1, 999);
```

</TypePHPSnippet>

---

## Empty Factories, Static Methods & Chained Instance Methods

`@template-bind` works seamlessly on **zero-parameter factories**, **static methods**, and **instance methods** (without clobbering the receiver's class-level templates).

### Inline Chained Placement (`-> /** @template-bind <...> */ method()`)

On fluent method chains, place the annotation **directly between `->` (or `::`) and the method name** so it unambiguously targets that step in the chain:

```php:line-numbers
$dogs
    ->filter(fn (Dog $d): bool => $d->age > 0)
    ->
    /** @template-bind <positive-int> */
    map(fn (Dog $d): int => $d->age);
```

<TypePHPSnippet title="Factories, Static Methods & Chained Instance Methods" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

class Dog { public function __construct(public string $name = 'Rex', public int $age = 3) {} }
class Cat {}

/** @template E */
class Box
{
    /** @param list<E> $items */
    public function __construct(public array $items = []) {}

    /** @param E $item */
    public function add(mixed $item): void { $this->items[] = $item; }

    /**
     * @template R
     * @param Closure(E): R $fn
     * @return Box<R>
     */
    public function map(Closure $fn): self
    {
        $out = [];
        foreach ($this->items as $item) {
            $out[] = $fn($item);
        }

        return new self($out);
    }
}

/**
 * @template E = mixed
 * @return Box<E>
 */
function emptyBox(): Box
{
    return new Box();
}

// 1. Zero-argument factory propagates <Dog> to the returned Box<Dog>
$dogs = /** @template-bind <Dog> */ emptyBox();
$dogs->add(new Dog('Buddy', 4));
echo "✓ Factory Box type: " . TypePHP::getGenericType($dogs) . "\n";

// 2. Method-level @template R binds <non-empty-string> without clobbering class E = Dog
$names = $dogs->
    /** @template-bind <non-empty-string> */
    map(fn (Dog $d): string => $d->name);

echo "✓ Mapped Box type:  " . TypePHP::getGenericType($names) . "\n";
echo "✓ Original \$dogs:   " . TypePHP::getGenericType($dogs) . " (preserved!)\n\n";

// 3. Returning an empty string from map() violates <non-empty-string>!
echo "Running map() with callback returning empty string...\n";
$dogs->
    /** @template-bind <non-empty-string> */
    map(fn (Dog $d): string => '');
```

</TypePHPSnippet>

---

---

## Scope & Lifetime Rules

`@template-bind` is **strictly single-call scoped** and applies **only to callable invocations** (functions, static methods, instance methods, and generic closures):

| Rule | Behavior |
| :--- | :--- |
| **Per-Call Lifetime** | The binding exists only for that single call's execution frame (`$topCallFrame`). The moment the call returns or throws, the binding is popped and subsequent calls run with normal inference. |
| **Recursion Safe** | Recursive calls push independent stack frames, so an inner `@template-bind <Cat>` never overwrites an outer `@template-bind <Dog>`. |
| **Instance Methods** | Binds **only method-level `@template` parameters** (e.g. `R` in `Box::map()`). The receiver's class-level templates (`E` on `$this`) are never modified or clobbered. |
| **Static Methods** | Binds method-level `@template` parameters first; if a static factory declares none and references class-level templates directly (e.g. `PairMap::empty()`), it binds those for that call frame. |
| **Returned Objects** | If the callee's `@return` type is a generic object parameterized by the bound template (e.g. `@return Box<E>`), the returned instance is stamped with `Box<Dog>` in `\WeakMap` for the object's lifetime, while the call-frame binding itself is discarded on return. |
| **Not for `new`** | `@template-bind` intentionally ignores `new ClassName()` instantiations. Use `/** @var Box<int> */ new Box()` for constructor prebinding instead (see [Expression-Level Prebinding](/docs/generics/class-generics-and-upper-bounds#expression-level-prebinding-without-variable-assignment)). |

---

## Supported Placement Sites & Syntax Variations

### Supported Expression Positions

You can attach `@template-bind` directly above or inline at any call expression:

- **Standalone statements & assignments:** `/** @template-bind <string> */ $x = fn(...);` (and combined with `@var` in the same docblock)
- **`return` statements:** `/** @template-bind <string> */ return fn(...);`
- **Function arguments:** `consume(/** @template-bind <Dog> */ emptyBox());`
- **Array literals:** `[/** @template-bind <Dog> */ emptyBox(), /** @template-bind <Cat> */ emptyBox()]`
- **`match` arms:** `/** @template-bind <string> */ 1 => fn('a')`
- **Arrow functions:** `fn () => /** @template-bind <Dog> */ emptyBox()`
- **Chained `->`, nullsafe `?->`, and `::` calls:** `$box?-> /** @template-bind <string> */ map(...)` *(nullsafe short-circuiting is preserved: if `$box` is `null`, arguments are not evaluated and no binding leaks)*
- **Generic closures:** `/** @template-bind <string> */ $closureAdd('a', 'b')`
- **By-reference & named arguments:** Fully preserved natively without argument-forwarding wrapper overhead

### Tag Priority & Formatting

TypePHP supports the standard 3-tier tooling priority hierarchy:

$$\mathbf{@phpstan\text{-}template\text{-}bind} \quad \longrightarrow \quad \mathbf{@psalm\text{-}template\text{-}bind} \quad \longrightarrow \quad \mathbf{@template\text{-}bind}$$

Multi-line shapes, trailing descriptions, nested angle brackets (`Box<Box<int>>`), callable signatures (`Closure(Dog): positive-int`), and compact no-space tags (`/**@template-bind <int>*/`) are all parsed through `DocblockExtractor`:

```php:line-numbers
// Multi-line array shape with trailing description
/**
 * @template-bind <
 *     array{
 *         id: positive-int,
 *         name: non-empty-string
 *     }
 * > user payload
 */
$payload = identity(['id' => 1, 'name' => 'Alice']);

// Callable signature: returned closure is automatically wrapped and validated!
$fn = /** @template-bind <Closure(Dog): positive-int> */ identity(fn (Dog $d): int => $d->age);
```

---

## Call-Site Context Resolution

Type arguments inside `@template-bind <...>` are always resolved in the **caller's** lexical scope, never the callee's:

- **Namespace & `use` Imports:** Short class names resolve against the calling file's namespace and `use` imports.
- **`self`, `static`, `parent`, `$this`:** Resolve against the calling class.
- **Type Aliases:** Class-level, method-level, function-level, and closure-local `@phpstan-type` / `@psalm-type` aliases are expanded automatically.
- **Outer Generic Templates:** Inside a generic class or method (`@template T`), you can forward `/** @template-bind <T> */` into another generic function and TypePHP substitutes the caller's live bound type for `T`.

---

## Preloaded Vendor Factories (`autoload.files`) & Scope Isolation

In Composer projects, helper files listed in third-party `autoload.files` (such as collection factory functions like `mutableListOf()` or `mutableMapOf()`) are sometimes loaded by PHP **before** TypePHP's `StreamWrapper` boots, meaning those factory functions are not AST-instrumented.

TypePHP handles this transparently via **target-aware pending binds**:

```mermaid
flowchart LR
    A["<b>Call Site</b><br/><code>/** @template-bind &lt;Dog&gt; */<br/>mutableListOf()</code>"] --> B["<b>beginPendingTemplateBind</b><br/><i>Pushes &lt;Dog&gt; tagged with<br/>target: mutableListOf</i>"]
    B --> C{"Is callee<br/>instrumented?"}
    C -->|Yes| D["<b>Callee setupScope()</b><br/><i>Target matches → consumes &amp; locks.<br/>Inner calls never steal it.</i>"]
    C -->|No / Preloaded| E["<b>finishPendingTemplateBind()</b><br/><i>Sees unconsumed bind → reflects<br/>@return MutableList&lt;Dog&gt; &amp; binds WeakMap!</i>"]

    style A fill:#1e293b,color:#e2e8f0,stroke:#64748b,stroke-width:1.5px
    style B fill:#3b82f6,color:#fff,stroke-width:0px
    style C fill:#f59e0b,color:#fff,stroke-width:0px
    style D fill:#10b981,color:#fff,stroke-width:0px
    style E fill:#10b981,color:#fff,stroke-width:0px
```

- **No Stealing by Inner Calls:** Because each pending bind carries its resolved target callable, inner helpers or constructors invoked inside an uninstrumented factory (like `new MutableArrayList([])`) cannot steal or discard the outer bind.
- **Call-Site Return Reification:** If the callee was preloaded before boot (or excluded from instrumentation), `finishPendingTemplateBind()` reflects the callee's DocBlock, checks upper bounds, and validates/reifies the returned object's `@return` generic contract directly at the call site.
- **Argument Hoisting & Exception Safety:** Any eager call expressions inside arguments (e.g. `/** @template-bind <string> */ collectItems(getInt(), 'ok')`) or chained receivers are hoisted and evaluated **before** the pending bind is pushed, and an RAII `PendingTemplateBindScope` guard guarantees the stack unwinds cleanly even if an exception is thrown.

---

## Ignore Tags & Violation Modes

`@template-bind` respects all standard TypePHP boundaries and configuration toggles:

- **`@typephp-ignore`:** Placing `@typephp-ignore` on the `@template-bind` docblock skips instrumentation on that call; placing `@typephp-ignore` on the enclosing caller function suppresses violations triggered by the bound call.
- **`on_violation` Modes:** Both upper-bound mismatches and argument/return violations route through `ViolationCollector`, honoring `'throw'`, `'warn'`, and `'report'` modes uniformly.
- **Zero Cost When Unused:** Functions not called with `@template-bind` perform only a single static boolean check (`TemplateManager::$hasPendingTemplateBinds`) with no allocations.
