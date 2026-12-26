---
title: "Cloning Generic Objects & PHP 8.5 clone()"
description: "How TypePHP preserves WeakMap generic bindings on clone $obj, isolates cloned instances, guards __clone() magic methods, and validates PHP 8.5 clone() overrides."
---

# Cloning Generic Objects

Because TypePHP manages generic state using `\WeakMap` memory bound to specific object instances, cloning a generic object requires special architectural handling. 

When you clone a generic instance (`$cloned = clone $original`), TypePHP automatically intercepts the operation and copies all bound generic parameters (`T`) to the new cloned instance.

---

## Standard Cloning (`clone $obj`)

When you clone an object, the new instance immediately inherits the exact same generic state as the original instance:

<TypePHPSnippet title="Basic Generic Cloning" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

class User {}
class Product {}

/**
 * @template T
 */
class Collection
{
    /** @var array<int, T> */
    public array $items = [];

    /** @param T $item */
    public function add(mixed $item): void
    {
        $this->items[] = $item;
    }
}

/** @var Collection<User> */
$users = new Collection();
$users->add(new User());

// Clone the generic collection
$clonedUsers = clone $users;

// The cloned collection safely retained T = User!
$clonedUsers->add(new User());
echo "✓ Cloned collection successfully accepted User\n\n";

// Adding a Product to the clone is blocked!
echo "Attempting to add Product to the cloned collection...\n";
$clonedUsers->add(new Product());
```

</TypePHPSnippet>

---

## Cloned Instance Memory Isolation

When an object is cloned, its generic bindings are copied *by value* to the new instance's `\WeakMap` entry. 

Because TypePHP keys the `\WeakMap` by object instance ID, **the original and cloned instances are 100% isolated in memory**. Modifying the generic state of the clone (e.g., using `@self-out` to transition a typestate) will **never** affect the original instance.

<TypePHPSnippet title="Cloned Instance Isolation" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

class Dog {}
class Cat {}

/**
 * @template T
 */
class AnimalGroup
{
    /**
     * Dynamically widens the generic state of the instance!
     *
     * @template TNew
     * @param TNew $animal
     * @self-out self<T|TNew>
     */
    public function add(mixed $animal): void {}

    /**
     * @param T $animal
     */
    public function requireSame(mixed $animal): void {}
}

/** @var AnimalGroup<Dog> */
$group1 = new AnimalGroup();

// Clone Group 1 into Group 2
$group2 = clone $group1;

// Widen Group 2's generic state by adding a Cat!
$group2->add(new Cat());

echo "✓ Group 2 Type: " . TypePHP::getGenericType($group2) . "\n";
echo "✓ Group 1 Type: " . TypePHP::getGenericType($group1) . "\n\n";

// Group 2's T is now (Dog | Cat), so requireSame accepts Cat:
$group2->requireSame(new Cat()); 
echo "✓ Group 2 accepted Cat via requireSame()\n\n";

// Group 1 is completely isolated! Its T is still Dog, so it rejects Cat!
echo "Attempting to pass Cat into requireSame() on ORIGINAL Group 1...\n";
$group1->requireSame(new Cat());
```

</TypePHPSnippet>

---

## The `__clone()` Magic Method (Pre-Copying Guarantees)

If a generic class defines an explicit `__clone()` magic method, TypePHP guarantees that the generic template bindings are copied to the new object instance **before the `__clone()` method body executes**.

This ensures that any property assignments or method calls performed *inside* your `__clone()` implementation are fully protected by the generic state:

<TypePHPSnippet title="Magic __clone() Method Protection" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

class Dog {}
class Car {}

/**
 * @template T
 */
class SmartBox
{
    /** @var T|null */
    public mixed $item = null;

    /** @param T $item */
    public function set(mixed $item): void
    {
        $this->item = $item;
    }

    public function __clone(): void
    {
        // TypePHP pre-copied T = Dog before __clone() ran!
        // If we try to assign a Car here, TypePHP will block it instantly!
        $this->set(new Car()); 
    }
}

/** @var SmartBox<Dog> */
$box = new SmartBox();

echo "Cloning SmartBox...\n";
$clonedBox = clone $box; // Triggers __clone() and throws TypeError!
```

</TypePHPSnippet>

::: info Nested Cloning, Single Evaluation & Exception Safety
TypePHP executes `clone` expressions via `RuntimeTypeChecker::executeClone()` using an internal clone stack:
- **Single Evaluation:** Impure clone operands (e.g. `clone $factory()`) are evaluated **once**, ensuring bindings are copied from the exact instance being cloned.
- **Nested `__clone()` Support:** If `__clone()` deep-clones child objects (`$this->child = clone $this->child;`), each clone pushes and pops its own stack frame so the outer object retains its generic bindings for the rest of `__clone()`.
- **Clean Unwinding on Exceptions:** If `__clone()` throws an exception, the active clone frame is popped inside `finally`, preventing pending bindings from leaking onto subsequent `new` instantiations.
:::

---

## PHP 8.5 `clone()` Property Replacement

PHP 8.5 introduces functional object cloning via the `clone($object, [...])` syntax, allowing developers to clone an object and override specific properties in a single expression.

TypePHP seamlessly intercepts this syntax, including named arguments (`object:`, `withProperties:`), using `RuntimeTypeChecker::executeCloneWith()`. Both the target object and override array expressions are evaluated **once**, and TypePHP performs three operations atomically:
1. Copies the generic `\WeakMap` bindings from the original object to the new clone (using the exception-safe clone stack and applying [clone widening](#automatic-generic-widening-on-clone-immutable-collections) if inside a widening method).
2. Executes the native PHP 8.5 `clone($object, $properties)` inside the caller's lexical scope (preserving `private`/`protected` property visibility).
3. **Validates every overridden property dynamically against its declared `@var` contract** using the newly copied generic context.

<TypePHPSnippet title="PHP 8.5 clone() Property Validation" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

/**
 * @template T
 */
class GenericRecord
{
    /**
     * @param positive-int $id
     * @param T $payload
     */
    public function __construct(
        public int $id,
        public mixed $payload
    ) {}
}

// Instantiate and bind T = string
/** @var GenericRecord<string> */
$record = new GenericRecord(10, 'Initial Payload');

// 1. Valid property replacement: Overriding payload with another string
$newRecord = clone($record, [
    'payload' => 'Updated Payload'
]);
echo "✓ Cloned successfully. New payload: {$newRecord->payload}\n\n";

// 2. Invalid property replacement: Overriding payload with an integer!
echo "Cloning with invalid integer payload override...\n";
$badRecord = clone($record, [
    'payload' => 999
]);
```

</TypePHPSnippet>

---

## Variance Enforcement on Cloned Assignments

When you assign a cloned generic instance to a variable with an inline `@var` annotation, TypePHP enforces generic variance rules during the assignment.

Because generics are **invariant** by default, assigning a cloned `GenericBox<Dog>` instance into a variable explicitly annotated as `GenericBox<Cat>` immediately throws an invariant type mismatch `TypeError`:

<TypePHPSnippet title="Variance Enforcement on Assignment" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

class Dog {}
class Cat {}

/**
 * @template T
 */
class GenericBox {}

/** @var GenericBox<Dog> $box1 */
$box1 = new GenericBox();

echo "✓ Created GenericBox<Dog>\n\n";

echo "Cloning and assigning to GenericBox<Cat>...\n";

// The clone is a GenericBox<Dog>. 
// Assigning it to a variable expecting GenericBox<Cat> violates invariance!
/** @var GenericBox<Cat> */
$box2 = clone $box1;
```
</TypePHPSnippet>

---

## Automatic Generic Widening on Clone (Immutable Collections)

While [`@self-out` / `@this-out`](/docs/generics/mutable-generics-and-typestates) widens a **mutable** object in place, immutable and copy-on-write collections need the opposite: keeping `$this` unchanged while widening **only the cloned copy** returned to the caller.

When a method declares method-level `@template` parameter(s) and returns a generic type that references them (such as `@return self<T|TNew>`, `@return static<...>`, or `@return ImmutableMap<K|NK, V|NV>`), TypePHP **automatically widens the cloned instance's `\WeakMap` bindings** the moment `clone $this` executes inside that method while leaving the original instance pinned to its narrower type.

Without clone widening, `$copy = clone $this; $copy->items[] = $item;` would fail immediately inside the method because `$copy` would still be locked to the original type `T` (e.g. `Dog`) and reject `$item` (`Cat`).

<TypePHPSnippet title="Automatic Generic Widening on Clone" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

class Dog {}
class Cat {}
class Car {}

/**
 * @template T
 */
class ImmutableBag
{
    /** @param list<T> $items */
    public function __construct(public array $items = []) {}

    /**
     * Clones $this and widens T -> (T | TNew) on the clone ONLY.
     *
     * @template TNew
     * @param TNew $item
     * @return self<T|TNew>
     */
    public function with(mixed $item): self
    {
        $copy = clone $this;
        $copy->items[] = $item;

        return $copy;
    }
}

/** @var ImmutableBag<Dog> */
$dogs = new ImmutableBag([new Dog()]);

// 1. Clone is widened to (Dog | Cat); original remains Dog!
$pets = $dogs->with(new Cat());

echo "✓ Original type: " . TypePHP::getGenericType($dogs) . "\n";
echo "✓ Widened clone: " . TypePHP::getGenericType($pets) . "\n\n";

// 2. Original instance is completely isolated and still rejects Cat:
try {
    $dogs->items[] = new Cat();
} catch (\TypeError $e) {
    echo "✗ Original blocked Cat:\n   " . $e->getMessage() . "\n\n";
}

// 3. Widened clone accepts Dog & Cat, and still blocks Car:
$pets->items[] = new Dog();
$pets->items[] = new Cat();
echo "✓ Widened clone accepted Dog & Cat\n\n";

echo "Attempting to push Car into widened clone...\n";
$pets->items[] = new Car();
```

</TypePHPSnippet>

### Multi-Template Widening & Inherited Mapping Sync

Clone widening applies across **all** generic return slots that reference active method-level templates, so an `ImmutableMap<K, V>::with(NK $k, NV $v): self<K|NK, V|NV>` widens both `K` and `V` simultaneously.

If the class also inherits or remaps templates from a parent class, interface, or trait (e.g. `@implements Map<TKey, TValue>`), TypePHP automatically re-evaluates those inherited mappings on the widened clone so both the class's own templates and its ancestor templates stay in sync:

<TypePHPSnippet title="Multi-Template Clone Widening with Inherited Mappings" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

/**
 * @template K of array-key
 * @template V
 */
interface MapContract {}

/**
 * @template TKey of array-key
 * @template TValue
 * @implements MapContract<TKey, TValue>
 */
class ImmutableMap implements MapContract
{
    /** @param array<TKey, TValue> $entries */
    public function __construct(public array $entries = []) {}

    /**
     * @template TNewKey of array-key
     * @template TNewValue
     * @param TNewKey $key
     * @param TNewValue $value
     * @return self<TKey|TNewKey, TValue|TNewValue>
     */
    public function with(int|string $key, mixed $value): self
    {
        $copy = clone $this;
        $copy->entries[$key] = $value;

        return $copy;
    }
}

/** @var ImmutableMap<string, int> */
$map = new ImmutableMap(['a' => 1]);

$widened = $map->with(2, 'two');

echo "Original bindings:\n";
print_r(TypePHP::getGenericTypes($map));

echo "\nWidened clone bindings (inherited K/V synced too):\n";
print_r(TypePHP::getGenericTypes($widened));
```

</TypePHPSnippet>

### Interaction with `__clone()`, PHP 8.5 `clone()`, and Local `@var`

* **Available inside `__clone()`:** When a clone is triggered inside a widening method, TypePHP widens the bindings during the pending-clone copy before `__clone()` writes to any generic properties.
* **Works with PHP 8.5 `clone($this, [...])`:** `RuntimeTypeChecker::executeCloneWith()` copies and widens the clone's bindings **before** validating overridden properties so `return clone($this, ['items' => [...$this->items, $item]]);` validates the new array against the widened `list<T|TNew>` contract automatically.
* **Preserves widened bindings on local `@var` inside the method:** Once widened, assigning the clone to a local variable with a narrower annotation inside the widening method (e.g. `/** @var self<T> $copy */ $copy = clone $this;`) does **not** shrink or reject the clone's widened binding.

### When Clone Widening Applies (and Limitations)

TypePHP activates clone widening **only** when all of the following hold:

| Condition | Requirement |
| :--- | :--- |
| **Innermost active call** | Only the innermost active call frame is inspected. Cloning inside a nested helper function uses the helper's frame, not the outer widening method's frame. |
| **Generic `@return` contract** | The active method's `@return` type must be a generic object type (e.g. `self<...>`, `static<...>`, or `SomeClass<...>`). |
| **Method-level template reference** | A generic argument slot must reference at least one method-level template currently bound in the active call frame (e.g. `TNew`). |
| **Resolved slot & template match** | The slot must match a template on the target class (by name, or positionally when the clone is an instance of the return base class with the same template arity) and must not leave unresolved return template names. |
| **Upper-bound compliance** | If the target class template declares an upper bound (`@template T of Bound`), the widened type must satisfy it; otherwise that slot retains its original binding. |

::: info Mutable vs. Immutable Widening
| Pattern | Mutates `$this`? | Annotation Needed |
| :--- | :--- | :--- |
| **In-place widening** | Yes (`$this` becomes `T\|TNew`) | `@self-out self<T\|TNew>` / `@this-out self<T\|TNew>` |
| **Clone widening** | No (`$this` stays `T`, clone becomes `T\|TNew`) | Method `@template TNew` + `@return self<T\|TNew>` + `clone $this` |
:::