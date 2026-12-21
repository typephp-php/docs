---
title: "Inheritance, Interfaces & Traits"
description: "Inherit generic and refined contracts across extends, implements, and use in .tphp without repeating types on concrete child or implementing classes, plus F-bounds, generic traits, and edge cases."
---

# Inheritance, Interfaces & Traits

In `.tphp`, generic bindings and rich type contracts flow down your entire hierarchy automatically via **Liskov Substitution**. When you declare a generic interface, an abstract class, a parent class, or a trait once, **you do not have to repeat those refined or generic types on implementing concrete classes or subclasses**.

For the underlying runtime inheritance mechanics (caching, gap-filling, trait aliasing, conflict resolution, and vendor isolation), see the core [Liskov Substitution & DocBlock Inheritance](/docs/core-concepts/liskov-and-inheritance) and [Generic Inheritance, Interfaces & Traits](/docs/generics/inheritance-interfaces-and-traits) guides.

## Syntax Overview

| `.tphp` Syntax | Emitted PHP + PHPDoc |
| :--- | :--- |
| `class DogBox extends Box<Dog>` | `/** @extends Box<Dog> */ class DogBox extends Box` |
| `class CatProcessor implements Processor<Cat>` | `/** @implements Processor<Cat> */ class CatProcessor implements Processor` |
| `class Map<K, V> implements Iterable<K, V>, Countable` | `/** @implements Iterable<K, V> */ class Map implements Iterable, Countable` |
| `use ItemLoggerTrait<Dog>;` *(inside class or trait)* | `/** @use ItemLoggerTrait<Dog> */ use ItemLoggerTrait;` |
| `new class extends Box<Dog> {}` | `new /** @extends Box<Dog> */ class extends Box {}` |

## Don't Repeat Contracts in Implementing Concrete Classes

When an interface or parent class declares rich types or generic parameters (`positive-int`, `array{...}`, `T`), implementing concrete classes only need PHP's native override signature. Phase 2 (`typephp/typephp`) automatically enforces the inherited contract from the ancestor declaration.

### Generic Interfaces

<TypePHPSnippet title="GenericInterfaceNoRepeat.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Cat {}
class Dog {}

interface ProcessorInterface<T>
{
    public function process(T $item): T;
}

class CatProcessor implements ProcessorInterface<Cat>
{
    // No repeated types or generic annotations needed!
    public function process(mixed $item): mixed
    {
        return $item;
    }
}

$processor = new CatProcessor();
$processor->process(new Cat());
echo "✓ Processed Cat cleanly via inherited ProcessorInterface<Cat>\n\n";

echo "Attempting to pass Dog into CatProcessor...\n";
$processor->process(new Dog());
```

</TypePHPSnippet>

The same rule applies to non-generic refined contracts on interfaces and abstract methods:

```tphp:line-numbers
interface UserRepositoryInterface
{
    public function findUser(positive-int $id): array{id: positive-int, name: non-empty-string};
}

class UserRepository implements UserRepositoryInterface
{
    // Plain native PHP hints only: positive-int and the return shape are inherited!
    public function findUser(int $id): array
    {
        return ['id' => $id, 'name' => 'Alice'];
    }
}
```

### Abstract & Parent Classes

Subclasses inherit contracts for **both** overridden methods (without repeating `T` or refinements) and methods they do not redeclare at all:

<TypePHPSnippet title="AbstractAndParentInheritance.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class User
{
    public function __construct(public string $name) {}
}

class Product
{
    public function __construct(public string $sku) {}
}

abstract class BaseRepository<T>
{
    abstract public function find(positive-int $id): T;

    public function save(T $entity): void
    {
        echo "✓ Saved " . get_class($entity) . "\n";
    }
}

class UserRepository extends BaseRepository<User>
{
    // Does not repeat positive-int or T!
    // save() is not even redeclared, and still enforces User.
    public function find(int $id): mixed
    {
        return new User("User #{$id}");
    }
}

$repo = new UserRepository();
$user = $repo->find(42);
echo "✓ Found: {$user->name}\n";
$repo->save($user);

echo "\nCalling save() with Product on UserRepository...\n";
try {
    $repo->save(new Product('SKU-100'));
} catch (\TypeError $e) {
    echo "✗ Inherited save() rejected Product:\n   " . $e->getMessage() . "\n\n";
}

echo "Calling find(-5) to trigger inherited positive-int...\n";
$repo->find(-5);
```

</TypePHPSnippet>

::: tip Recommended for Code Quality: Keep Matching Types Explicit
Even though TypePHP enforces inherited contracts without repeating them on child or implementing classes, **repeating the same matching types explicitly is recommended for code quality** in team and production codebases:

* **Self-documenting classes:** Readers and reviewers can see that `int $id` is actually `positive-int` (or that `find()` returns `User`) without jumping up through parent classes, interfaces, or traits.
* **Better IDE & static-analysis clarity:** Tools like PHPStan, Psalm, Mago, PhpStorm, and VS Code give clearer hover signatures, diagnostics, and refactoring feedback when concrete classes state their contract explicitly.
* **Lower drift risk:** Stating matching contracts makes it obvious when someone intentionally refines or accidentally changes a subclass signature.

If you are prototyping or writing thin internal adapters, omitting repeated types still stays 100% enforced at runtime. In `.tphp`, you can even write narrowed parameter types like `RankedDog $other` directly (see below) and let `HierarchySymbolScanner` handle PHP's native override rules automatically.
:::

## Optional Narrowed Overrides (`HierarchySymbolScanner`)

Sometimes you still *want* to write the concrete narrowed type on a child method (like `RankedDog $other` instead of `mixed $other`) for readability.

In standard PHP, overriding a `mixed` or untyped ancestor parameter with a concrete class hint triggers a fatal compatibility error. In `.tphp`, **`HierarchySymbolScanner`** resolves multi-level parent, interface, and trait signatures (including **forward-declared** parents below their subclasses in the same file, external `.tphp`/`.php` files, and anonymous classes) with zero regexes, automatically lowering the native parameter hint to `mixed` while keeping `@param RankedDog $other`:

<TypePHPSnippet title="ConcreteNarrowedOverride.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class RankedDog
{
    public function __construct(public string $name, public int $score) {}
}

class Cat {}

interface Comparable<T>
{
    public function compareTo(T $other): int;
}

class DogCompetitor extends RankedDog implements Comparable<RankedDog>
{
    // Recommended: write RankedDog directly for readability & IDE clarity.
    // .tphp lowers the native param to mixed and emits @param RankedDog!
    public function compareTo(RankedDog $other): int
    {
        return $this->score <=> $other->score;
    }
}

$a = new DogCompetitor('Buddy', 95);
$b = new RankedDog('Rex', 80);
echo "✓ compareTo(): " . $a->compareTo($b) . "\n\n";

echo "Passing Cat into DogCompetitor::compareTo()...\n";
$a->compareTo(new Cat());
```

</TypePHPSnippet>

Switch to **Compiled** to verify that `DogCompetitor::compareTo()` emits `/** @param RankedDog $other */ public function compareTo(mixed $other): int`.

::: info Constructors Are Exempt (Except Promoted Properties)
`HierarchySymbolScanner` applies parameter contravariance lowering only to non-constructor methods; constructor parameters keep their native PHP hints. However, **promoted constructor properties** (`public int $value`) still follow PHP's property invariance rules automatically when overriding `mixed`/template or untyped ancestor properties.
:::

## Generic Traits, Aliasing & Interface Fusion

Use `use TraitName<Type>;` directly inside a class or another trait to bind template arguments. Inherited trait contracts stay active across trait method aliasing (`as`), conflict resolution (`insteadof`), and trait-plus-interface fusion:

<TypePHPSnippet title="GenericTraits.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Dog {}
class Car {}

trait ItemLoggerTrait<T>
{
    public function logItem(T $item): void
    {
        echo "✓ Logged: " . get_class($item) . "\n";
    }
}

trait StrictLevelTrait
{
    public function record(positive-int $level, non-empty-string $msg): void
    {
        echo "✓ [L{$level}] {$msg}\n";
    }
}

class AuditService
{
    use ItemLoggerTrait<Dog>;
    use StrictLevelTrait {
        record as recordAudit;
    }
}

$service = new AuditService();
$service->logItem(new Dog());
$service->recordAudit(1, 'audit_ok');

echo "\nCalling aliased recordAudit(-1, 'bad')...\n";
try {
    $service->recordAudit(-1, 'bad');
} catch (\TypeError $e) {
    echo "✗ Aliased trait method rejected -1:\n   " . $e->getMessage() . "\n\n";
}

echo "Passing Car into ItemLoggerTrait<Dog>::logItem()...\n";
$service->logItem(new Car());
```

</TypePHPSnippet>

Generic traits can also share type parameters with interfaces (`implements CacheContract<Dog>` + `use ArrayCacheTrait<Dog>;`) and carry generic property contracts (`private list<T> $entries = []`):

<TypePHPSnippet title="GenericTraitFusion.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Dog
{
    public function __construct(public string $name) {}
}

class Cat
{
    public function __construct(public string $name) {}
}

interface CacheContract<T>
{
    public function store(T $item): void;

    public function latest(): ?T;
}

trait ArrayCacheTrait<T>
{
    private list<T> $entries = [];

    public function store(T $item): void
    {
        $this->entries[] = $item;
    }

    public function latest(): ?T
    {
        return $this->entries !== [] ? $this->entries[array_key_last($this->entries)] : null;
    }
}

class DogCache implements CacheContract<Dog>
{
    use ArrayCacheTrait<Dog>;
}

$cache = new DogCache();
$cache->store(new Dog('Rex'));
echo "✓ Latest cached dog: " . ($cache->latest()?->name ?? 'none') . "\n\n";

echo "Attempting to store Cat into DogCache...\n";
$cache->store(new Cat('Mittens'));
```

</TypePHPSnippet>

## F-Bounded Polymorphism & Late Static Binding

`.tphp` supports self-referential **F-bounded generic constraints** (`class FluentEntity<T of FluentEntity<T>>`) combined with PHP's late static binding (`static`) and object cloning (`clone $this`).

Each concrete subclass binds `T` to itself (`Order extends FluentEntity<Order>`), and TypePHP preserves that concrete identity across `static` factory returns, fluent `$this` chains, and cloned instances:

<TypePHPSnippet title="FBoundedFluentEntity.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

abstract class FluentEntity<T of FluentEntity<T>>
{
    public list<T> $related = [];

    public static function create(): static
    {
        return new static();
    }

    public function link(T $peer): static
    {
        $this->related[] = $peer;

        return $this;
    }

    public function duplicate(): static
    {
        return clone $this;
    }
}

final class Order extends FluentEntity<Order> {}
final class Invoice extends FluentEntity<Invoice> {}

$clonedOrder = Order::create()
    ->link(Order::create())
    ->duplicate();

echo "✓ Cloned class: " . get_class($clonedOrder) . ", linked orders: " . count($clonedOrder->related) . "\n\n";

echo "Attempting to link an Invoice onto cloned Order...\n";
$clonedOrder->link(Invoice::create());
```

</TypePHPSnippet>

Notice how `Order::create()`, `->link(...)`, and `->duplicate()` (`clone $this`) keep `Order`'s `FluentEntity<Order>` binding intact so linking an `Invoice` throws a `\TypeError` immediately.

## Additional Inheritance Behaviors

Because `.tphp` compiles directly to standard PHP + PHPDoc, you get all of TypePHP's Liskov inheritance features out of the box:

| Feature | Behavior |
| :--- | :--- |
| **Deep hierarchies** | Traverses multi-level class chains (`Level 1` to `Level 4+`) and interface chains automatically with 3-tier static caching. |
| **Trait & interface fusion** | If a class implements an interface and fulfills its methods via a trait with no types, the interface contract is enforced automatically. |
| **Trait `insteadof` & `as`** | Enforces contracts strictly from the winning trait selected by `insteadof`, and carries contracts onto aliased method names. |
| **Partial overriding (gap-filling)** | If a child method refines only one parameter (for example, tightening `non-empty-string` to `'Alice'\|'Bob'`), missing parameter contracts are filled in from the parent. |
| **Parameter shift & rename protection** | Matches parent contracts by parameter name first and falls back to position only for renamed parameters, preventing mis-mapping when a child inserts a leading parameter. |
| **Property & PHP 8.4 hook inheritance** | Interfaces with `{ get; set; }` hooks and traits with typed properties pass their `@var` contracts to implementing/using classes; `HierarchySymbolScanner` handles invariant `mixed` erasure and strips native hints when overriding untyped ancestor properties. |
| **Anonymous classes** | `new class extends Box<Dog> {}` emits docblocks directly before `class` / `#[Attr]` / `readonly` so `ReflectionClass::getDocComment()` and `nikic/php-parser` inherit `@extends` and `@implements`. |
| **Method-scoped `import type`** | `import type Out from parent::accept as LocalOut;` walks parents, interfaces, and aliased traits across files. |
| **Vendor isolation** | Ancestors inside excluded directories (such as `vendor/`) have their inherited DocBlocks ignored unless you opt them in via `include` or override them with `.stub` files. |

## Subtle Edge Cases & Limitations

Keep these PHP and two-phase transpilation boundaries in mind when designing deep hierarchies:

1. **No static Liskov subtype solver during Phase 1 transpilation:**
   `Transpiler` does not run a whole-program subtype solver on refined or generic types during transpilation. Native PHP checks native LSP (`int`, `Animal`, `\Closure`, property invariance), while TypePHP enforces PHPDoc contracts at runtime.
   * For example, if `class User implements Comparable<User>` accidentally writes `public function compareTo(Cat $other): int`, `HierarchySymbolScanner` still lowers `Cat` to `mixed` with `@param Cat $other`. Phase 1 will not reject `Cat` vs. `User`; Phase 2 catches mismatches when `compareTo()` runs, and PHPStan (`vendor/bin/phpstan analyse dist/`) catches them statically if you run static analysis on AOT output.
   * Likewise, narrowing a refined parameter in a child (parent `int $x` -> child `positive-int $x`) compiles natively in PHP (both lower to `int`) and enforces `positive-int` whenever the child method is invoked at runtime.

2. **Template return (`T` -> `mixed`) vs. concrete interface return (`int`):**
   When a generic trait or base class declares `public function get(): T`, Phase 1 lowers `T` natively to `mixed`. If a concrete class inherits `get(): mixed` directly while implementing a non-generic interface like `interface IntGetter { public function get(): int; }`, **PHP itself throws a fatal compatibility error** because `mixed` is wider than `int` (violating return covariance). Fix this by overriding `public function get(): int` explicitly in the concrete class or returning `mixed` (`/** @return int */`) on `IntGetter`.

3. **Arrow callable (`\Closure`) vs. `callable` on parameter overrides:**
   `(int) => void` lowers natively to `\Closure`, whereas `callable(int): void` lowers to `callable`. Because `\Closure` is narrower than `callable` in PHP, a child method cannot override a `callable(...)` parameter with `(int) => void` (that narrows the parameter and violates PHP contravariance). Use `(int) => void` on the parent (or `callable(...)` on the child).

4. **Property & hook variance nuances:**
   * Mutable unhooked properties, `static` properties, multi-property declarations, promoted constructor properties, and PHP 8.4 `{ get; set; }` / `{ set; }` properties are **invariant**: overriding a `mixed` or template `T` ancestor erases the child property (and `set(...)` hook parameter) to `mixed`, and overriding an untyped ancestor (`public $x;`) strips the native hint completely.
   * Covariant `{ get; }` (get-only) PHP 8.4 hooks preserve narrowed native hints (such as `int` overriding `T`).

5. **Non-autoloaded ancestors:**
   `HierarchySymbolScanner` locates external ancestors via loaded Reflection, `TphpAutoloader`, and Composer PSR-4 / `classmap` without executing autoloaders. If a child `.tphp` file extends a parent in a non-autoloaded path (loaded only via manual `require` at runtime), `HierarchySymbolScanner` cannot inspect the parent during Phase 1, leaving native parameter hints un-erased. Keep cross-file hierarchies inside Composer PSR-4 or `classmap` paths.

## Related Documentation

* Deep runtime Liskov rules, trait conflicts & parameter shifting: [Liskov Substitution & DocBlock Inheritance](/docs/core-concepts/liskov-and-inheritance)
* Core generic `@extends`, `@implements`, `@use` priority rules: [Generic Inheritance, Interfaces & Traits](/docs/generics/inheritance-interfaces-and-traits)
* Bounds, variance & anonymous classes: [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance)
* Property variance & PHP 8.4 hooks: [Properties, Hooks & Constants](/lang/docs/syntax/properties-hooks-and-constants)
