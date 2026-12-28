---
title: "Inheritance, Interfaces & Traits"
description: "Declare explicit generic and refined contracts across extends, implements, and use in .tphp with automatic PHP override lowering, F-bounds, generic traits, and edge cases."
---

# Inheritance, Interfaces & Traits

In `.tphp`, generic bindings and type contracts stay clean and explicit across interfaces, abstract parents, traits, and concrete implementations via `extends`, `implements`, and `use`. Under the hood, `HierarchySymbolScanner` preserves PHP's native override compatibility automatically while `typephp/typephp` enforces the full hierarchy at runtime.

For the underlying runtime inheritance mechanics (caching, gap-filling, trait aliasing, conflict resolution, and vendor isolation), see the core [Liskov Substitution & DocBlock Inheritance](/docs/core-concepts/liskov-and-inheritance) and [Generic Inheritance, Interfaces & Traits](/docs/generics/inheritance-interfaces-and-traits) guides.

## Syntax Overview

| `.tphp` Syntax | Emitted PHP + PHPDoc |
| :--- | :--- |
| `class DogBox extends Box<Dog>` | `/** @extends Box<Dog> */ class DogBox extends Box` |
| `class CatProcessor implements Processor<Cat>` | `/** @implements Processor<Cat> */ class CatProcessor implements Processor` |
| `class Map<K, V> implements Iterable<K, V>, Countable` | `/** @implements Iterable<K, V> */ class Map implements Iterable, Countable` |
| `use ItemLoggerTrait<Dog>;` *(inside class or trait)* | `/** @use ItemLoggerTrait<Dog> */ use ItemLoggerTrait;` |
| `new class extends Box<Dog> {}` | `new /** @extends Box<Dog> */ class extends Box {}` |
| `class Admin(string $name, public string $role) extends User($name) {}` | `class Admin extends User { public function __construct(string $name, public string $role) { parent::__construct($name); } }` |

## Implementing Interfaces & Extending Generic Classes

Write explicit `.tphp` types directly on your concrete methods. Whenever a non-constructor method narrows a `mixed`, template (`T`), or untyped ancestor parameter, `HierarchySymbolScanner` lowers the native parameter hint to `mixed` while keeping your full `@param` and `@return` PHPDocs intact.

### Generic & Refined Interfaces

<TypePHPSnippet title="GenericInterfaceInheritance.tphp" lang="tphp" default-view="source">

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
    public function process(Cat $item): Cat
    {
        return $item;
    }
}

$processor = new CatProcessor();
$processor->process(new Cat());
echo "✓ Processed Cat cleanly via ProcessorInterface<Cat>\n\n";

echo "Attempting to pass Dog into CatProcessor...\n";
$processor->process(new Dog());
```

</TypePHPSnippet>

Switch to **Compiled** above to see `CatProcessor::process()` lower its native parameter to `mixed $item` while keeping `/** @param Cat $item @return Cat */` and a covariant `: Cat` return hint.

Non-generic refined contracts work the same way:

```tphp:line-numbers
interface UserRepositoryInterface
{
    public function findUser(positive-int $id): array{id: positive-int, name: non-empty-string};
}

class UserRepository implements UserRepositoryInterface
{
    public function findUser(positive-int $id): array{id: positive-int, name: non-empty-string}
    {
        return ['id' => $id, 'name' => 'Alice'];
    }
}
```

### Abstract & Parent Classes

Subclasses declare explicit types on overridden methods while automatically inheriting contracts for ancestor methods they do not redeclare:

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
    public function find(positive-int $id): User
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

echo "Calling find(-5) to trigger positive-int...\n";
$repo->find(-5);
```

</TypePHPSnippet>

::: info Implicit Inheritance & Overriding Ancestor Types
Keeping matching types explicit on implementing classes is recommended for readability and IDE clarity, though two shortcuts are also supported:

* **Omitting repeated types:** Because TypePHP inherits `@param`, `@return`, `@param-out`, and `@var` contracts across `extends`, `implements`, and `use`, you can omit repeated refinements or generics on a concrete override (such as `int $id` or `mixed $item`) and the ancestor contract still runs at runtime.
* **Refining or overriding interface & parent types:** A sub-interface or child class can narrow inherited types (for example, tightening `non-empty-string $name` in a parent interface to `'Alice'|'Bob' $name` in a child, or narrowing a `mixed`/template ancestor parameter like `T $other` to `RankedDog $other`). `HierarchySymbolScanner` resolves multi-level chains (including forward-declared same-file parents, external `.tphp`/`.php` files, and anonymous classes) with zero regexes, leaving constructors exempt except for promoted constructor properties.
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
| **Primary constructor forwarding** | `extends Parent(...)` (and `extends Base<T>(...)`) forwards promoted and unpromoted primary constructor parameters into a synthesized `parent::__construct(...)` call, with promoted properties honoring ancestor property invariance. |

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
* Primary constructors & `extends Parent(...)` forwarding: [Primary Constructors](/lang/docs/syntax/primary-constructors)
