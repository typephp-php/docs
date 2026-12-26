---
title: "Class Generics & Upper Bounds in Pure PHP"
description: "True reified generics in pure PHP using WeakMap: prebind Collection<User>, enforce @template T of Bound (unions, intersections, DNF), and inspect types in RAM."
---

# Class Generics & Upper Bounds

Class generics parameterize classes and interfaces, transforming standard PHP classes into reusable, strongly-typed containers that enforce contracts directly in memory throughout an object's entire lifecycle.

---

## What Are Reified Generics vs. Erased Generics?

To understand why TypePHP is fundamentally different from static analysis tools and compiled languages, it helps to understand **Type Erasure**:

- **Type Erasure (Java, TypeScript, Python, Static Analyzers):** Generic type parameters like `<User>` are erased during compilation. At runtime, the container becomes an untyped `Object` or raw array. The running program has zero memory of what types the container was created to hold.
- **Reified Generics (C#, TypePHP):** Generic type parameters are preserved in live memory. The object instance itself knows its bound type (`T = User`), enabling active runtime boundary enforcement and live runtime introspection.

### The Untyped Boundary Problem (Why Erasure Fails)

In modern PHP applications, objects routinely pass through untyped or third-party boundaries: framework middleware pipelines, queue handlers, event dispatchers, or legacy helpers:

```php:line-numbers
function processCollection(Collection $collection): void
{
    // In an erased type system, the generic parameter is gone!
    // A caller could accidentally push an incompatible Product here,
    // and neither PHP nor an erased system could prevent memory corruption.
}
```

**TypePHP eliminates this blind spot completely.** Because generic bindings are attached to the object instance in `\WeakMap` memory, the object **never forgets its generic type**, even when passing through untyped functions:

<TypePHPSnippet title="Reified Generics Across Untyped Boundaries" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

class User { public function __construct(public string $name) {} }
class Product { public function __construct(public string $sku) {} }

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

/**
 * An untyped helper function (simulating a framework pipeline or middleware).
 * Notice: No generic DocBlock here! Native PHP only sees "Collection $c".
 */
function untypedFrameworkPipeline(Collection $c): void
{
    echo "1. Object crossed untyped boundary without losing generic identity\n";
    echo "   Reified memory type inside pipeline: " . TypePHP::getGenericType($c) . "\n\n";

    echo "2. Attempting to pollute untyped collection with Product...\n";
    // Even though this function has no generic annotations,
    // the collection instance remembers T = User in memory!
    $c->add(new Product('SKU-100'));
}

// Notice: Using clean, unnamed @var syntax!
/** @var Collection<User> */
$users = new Collection();
$users->add(new User('Alice'));

untypedFrameworkPipeline($users);
```

</TypePHPSnippet>

---

## Prebinding Generic Instances (`/** @var Type */`)

To parameterize a generic class upon instantiation, place an inline `@var` annotation above the assignment statement.

### Clean, DRY Syntax (Unnamed `@var`)

TypePHP does not require you to repeat the variable name in the DocBlock. TypePHP's AST parser automatically infers the target variable name from the assignment statement directly beneath it:

```php:line-numbers
// Recommended: Clean, Modern & DRY
/** @var Collection<User> */
$users = new Collection();

// Also Supported: Explicit Variable Name
/** @var Collection<User> $users */
$users = new Collection();
```

Both forms behave identically at runtime. Omitting the variable name keeps your code clean and ensures your DocBlocks never get out of sync when renaming variables during refactoring.

### Expression-Level Prebinding Without Variable Assignment

You do not need to assign a generic instantiation to a local variable just to bind its type parameters. Placing an **unnamed** `/** @var Generic<T> */` annotation directly before `new` prebinds the instance in any expression position, including standalone statements, fluent chains (PHP 8.4+ `new Box()->...`), function arguments, array literals, `return` statements, and arrow functions:

```php:line-numbers
// Standalone expression & fluent chain
/** @var Box<int> */
new Box();

/** @var Box<positive-int> */
new Box()->add(42);

// Directly inside arguments, array literals, returns, and arrow functions
processUsers(/** @var Collection<User> */ new Collection());

$buckets = [
    /** @var Box<string> */
    new Box()->add('alpha'),
    /** @var Box<int> */
    new Box()->add(10),
];

$factory = fn () => /** @var Box<User> */ new Box();
```

TypePHP attaches the generic bindings to the object **before its constructor executes**, so both constructor validation and any chained method calls immediately enforce the bound contract:

<TypePHPSnippet title="Expression-Level Generic Prebinding (new Box())" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

/**
 * @template T
 */
class Box
{
    /** @var list<T> */
    public array $items = [];

    /** @param T $item */
    public function add(mixed $item): self
    {
        $this->items[] = $item;

        return $this;
    }
}

/** @param Box<positive-int> $box */
function acceptPositiveBox(Box $box): void
{
    echo "✓ Accepted Box<" . TypePHP::getGenericType($box) . "> with " . count($box->items) . " item(s)\n";
}

// 1. Standalone chained instantiation (no temporary variable needed)
/** @var Box<positive-int> */
new Box()->add(42);
echo "✓ Standalone chained new Box()->add(42) passed\n";

// 2. Inline inside function arguments & array literals
acceptPositiveBox(
    /** @var Box<positive-int> */
    new Box()->add(10)
);

$boxes = [
    /** @var Box<string> */
    new Box()->add('hello'),
    /** @var Box<int> */
    new Box()->add(99),
];
echo "✓ Array literal types: Box<" . TypePHP::getGenericType($boxes[0]) . ">, Box<" . TypePHP::getGenericType($boxes[1]) . ">\n\n";

// 3. Invalid chained write on an unassigned new Box() is caught immediately
echo "Attempting to push 0 into unassigned Box<positive-int>...\n";
/** @var Box<positive-int> */
new Box()->add(0);
```

</TypePHPSnippet>

::: tip Need Call-Site Binding on Functions or Factory Methods?
`/** @var Box<int> */ new Box()` prebinds **`new` instantiations**. To explicitly specify generic arguments when calling **standalone functions, static factories, instance methods, or generic closures** (like `mutableListOf()` or `$box->map(...)`), see [Explicit Call-Site Generic Binding (`@template-bind`)](/docs/generics/explicit-template-binding).
:::

---

## The Reified Introspection API

Because TypePHP preserves generic parameters in memory, you can inspect an object's bound generic types and declared variances at runtime using TypePHP's public static methods:

### Method Signatures

```php:line-numbers
namespace TypePHP;

final class TypePHP
{
    /**
     * Returns the bound generic type for a template on an object instance.
     * If no template name is specified on a single-template class, returns the type automatically.
     */
    public static function getGenericType(object $instance, ?string $templateName = null): ?string;

    /**
     * Returns all bound generic template parameters for an object instance as a key-value array.
     * 
     * @return array<string, string>
     */
    public static function getGenericTypes(object $instance): array;

    /**
     * Returns the declared variance ('covariant', 'contravariant', or 'invariant') for a template.
     */
    public static function getGenericVariance(object $instance, ?string $templateName = null): string;

    /**
     * Returns all declared template variances for an object instance.
     * 
     * @return array<string, string>
     */
    public static function getGenericVariances(object $instance): array;
}
```

### Interactive Introspection Example

<TypePHPSnippet title="Runtime Generic Introspection API" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

class User {}
class Product {}

/**
 * @template T
 */
class SingleBag
{
    public function __construct(public mixed $item) {}
}

/**
 * @template-covariant T
 */
class Producer
{
    /** @param T $item */
    public function __construct(public mixed $item) {}
}

/**
 * @template K of array-key
 * @template V
 */
class KeyValueCatalog
{
    /**
     * @param K $k
     * @param V $v
     */
    public function __construct(public string|int $k, public mixed $v) {}
}

/** @var SingleBag<User> */
$bag = new SingleBag(new User());

/** @var KeyValueCatalog<string, Product> */
$catalog = new KeyValueCatalog('prod_01', new Product());

/** @var Producer<User> */
$producer = new Producer(new User());

// 1. Single-Template Smart Fallback (No template name required!)
echo "Single Bag Type: " . TypePHP::getGenericType($bag) . "\n\n";

// 2. Multi-Template Explicit Key Lookup
echo "Catalog Key Type:   " . TypePHP::getGenericType($catalog, 'K') . "\n";
echo "Catalog Value Type: " . TypePHP::getGenericType($catalog, 'V') . "\n\n";

// 3. Inspect All Bound Templates as Array
echo "Catalog Full Bindings:\n";
print_r(TypePHP::getGenericTypes($catalog));

// 4. Inspect Declared Variance
echo "\nProducer T Variance: " . TypePHP::getGenericVariance($producer, 'T') . "\n";
```

</TypePHPSnippet>

---

## Memory Management via `\WeakMap`

TypePHP manages generic state using PHP's native `\WeakMap`:

- **Weak References:** In `\WeakMap`, the object instances serve as keys.
- **Automatic Garbage Collection:** The exact microsecond an object instance is unset or goes out of scope, PHP's garbage collector automatically deletes its generic bindings from RAM with **zero memory leaks**.
- **Zero Subclass Explosion:** TypePHP never modifies class prototypes or generates dynamic subclasses.

---

## Deep Enforcement vs. Boundary Enforcement

It is crucial to understand **when and where** TypePHP intercepts a generic type violation. This depends on whether the generic class itself is **included** or **excluded** in your `typephp.php` configuration.

### Included Classes (Deep Enforcement)

If you want TypePHP to throw an error the exact moment an internal method is invoked (e.g. `$collection->add(new Product())`), **the generic class must be whitelisted in your `typephp.php` `include` array.**

When a class is included, TypePHP weaves guard rails directly into its internal methods and constructors:

```php:line-numbers
// In typephp.php:
// 'include' => ['app/Collections/MyCollection.php']

/** @var MyCollection<User> */
$users = new MyCollection();

// Throws TypeError IMMEDIATELY inside MyCollection::add():
// "Argument $item (template T = User) must be of type User, Product given"
$users->add(new Product()); 
```

### Excluded Classes (Boundary Enforcement)

::: tip Native PHP Built-In Classes (`ArrayObject`, `SplStack`, `WeakMap`)
Want full `\WeakMap` reification and method enforcement on PHP's built-in C classes (and their `@extends` subclasses) with zero C extensions? See [Reifying Built-In PHP Classes & Functions](/docs/generics/native-php-reification).
:::

Most third-party generic containers (like Laravel's `Illuminate\Support\Collection` or Doctrine's `ArrayCollection`) live in `vendor/**`, which is excluded by default for maximum framework performance.

When a generic class is excluded, TypePHP **does not intercept its internal methods or constructors**. Instead, it tracks the object's generic "badge" in memory and strictly enforces the contract **at the application boundary** when the container crosses into an included function or service method:

```php:line-numbers
// 1. Framework collection is excluded in vendor/
// 'exclude' => ['vendor/**']

// 2. Label the collection in your application code:
/** @var Illuminate\Support\Collection<string> */
$strings = new Collection(['valid_string', 12345]); // No error thrown yet!

// 3. Application service acts as a strict boundary gatekeeper:
class NumberService 
{
    /** @param Collection<int> $numbers */
    public function process(Collection $numbers): void {}
}

$service = new NumberService();

// Throws TypeError at the service boundary!
// "Argument $numbers expects Collection<covariant int>, but Collection<string> was given"
$service->process($strings); 
```

::: tip Choosing Deep vs. Boundary Enforcement
- **Exclude third-party vendor classes (`vendor/**`):** Keeps framework internals executing at 100% native C-speed while TypePHP defends your application services against incompatible containers.
- **Include application classes (`app/**`, `src/**`):** Provides immediate deep validation inside every internal method and constructor.
:::

---

## Recursive Nested & Compound Generics

Generic containers are not limited to wrapping scalar types or simple entities. TypePHP **recursively supports arbitrarily nested generic types** (e.g. containers of containers, maps of boxes, or lists of generic instances).

### Multi-Level Nested Containers (`Container<Box<T>>`)

TypePHP maintains full reification across every level of nesting. Each individual object in the chain is assigned its exact generic badge in `\WeakMap` memory:

<TypePHPSnippet title="Recursive Nested Generics" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

/**
 * @template T
 */
class Box
{
    /** @param T $content */
    public function __construct(public mixed $content) {}
}

/**
 * @template T
 */
class Container
{
    /** @param T $item */
    public function __construct(public mixed $item) {}
}

// Prebinding 2-level nested generics: Container holding a Box of integers
/** @var Container<Box<int>> */
$container = new Container(new Box(42));

echo "Outer Container Type: " . TypePHP::getGenericType($container) . "\n";
echo "Inner Box Type:       " . TypePHP::getGenericType($container->item) . "\n";
echo "Inner Box Content:    " . $container->item->content . "\n\n";

// Direct nested instantiations work seamlessly:
// TypePHP parses the full AST tree and prebinds every constructor level simultaneously!
/** @var Container<Container<Box<string>>> */
$deep = new Container(new Container(new Box('deep_payload')));

echo "3-Level Nested Deep Value: " . $deep->item->item->content . "\n\n";

// Mismatch at any nested level triggers an immediate TypeError:
echo "Attempting to create Container<Box<int>> with Box<string>...\n";
/** @var Container<Box<int>> */
$invalid = new Container(new Box('not_an_int'));
```

</TypePHPSnippet>

### Multi-Branch Compound Generics (`Pair<Left, Right>`)

You can nest distinct generic instances across multi-template objects without cross-contamination. Each template branch is evaluated and bound independently:

```php:line-numbers
/**
 * @template TLeft
 * @template TRight
 */
class Pair
{
    /**
     * @param TLeft $left
     * @param TRight $right
     */
    public function __construct(public mixed $left, public mixed $right) {}
}

/** @var Pair<Box<int>, Box<string>> */
$pair = new Pair(new Box(10), new Box('hello'));

echo TypePHP::getGenericType($pair->left);  // "int"
echo TypePHP::getGenericType($pair->right); // "string"
```

---

## Generic Template Upper Bounds (`@template T of Bound`)

Use `@template T of Bound` to restrict template arguments to a specific class hierarchy, interface, or scalar type.

TypePHP actively validates template upper bounds **directly at the moment of object instantiation and assignment via inline `@var` annotations**:

<TypePHPSnippet title="Generic Template Upper Bounds" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

abstract class Animal 
{
    public function __construct(public string $name) {}
}

class Dog extends Animal {}
class Cat extends Animal {}
class Car {} // Not an Animal!

/**
 * @template T of Animal
 */
class Shelter
{
    /** @var array<int, T> */
    public array $animals = [];

    /**
     * @param T $animal
     */
    public function admit(Animal $animal): void
    {
        $this->animals[] = $animal;
        echo "✓ Admitted {$animal->name} (" . get_class($animal) . ")\n";
    }
}

// 1. Valid: Dog satisfies upper bound Animal
/** @var Shelter<Dog> */
$dogShelter = new Shelter();
$dogShelter->admit(new Dog('Buddy'));

// 2. Valid: Cat satisfies upper bound Animal
/** @var Shelter<Cat> */
$catShelter = new Shelter();
$catShelter->admit(new Cat('Luna'));

// 3. Invalid: Car violates upper bound Animal at assignment!
echo "\nAttempting to instantiate Shelter<Car>...\n";
/** @var Shelter<Car> */
$carShelter = new Shelter();
```

</TypePHPSnippet>

---

## Complex Upper Bounds: Unions, Intersections & DNF

Upper bounds are not restricted to a single class or interface name. TypePHP's type engine supports full **Union**, **Intersection**, and **Disjunctive Normal Form (DNF)** upper bounds directly on `@template` declarations.

### 1. Union Upper Bounds (`@template T of A|B`)

Restricts the template argument to types that satisfy at least one member of the union:

```php:line-numbers
/**
 * @template T of Dog|Cat
 */
class PetHotel
{
    /** @param T $pet */
    public function checkIn(mixed $pet): void {}
}

/** @var PetHotel<Dog> */ // Valid: Dog is in Dog|Cat
$hotel1 = new PetHotel();

/** @var PetHotel<Cat> */ // Valid: Cat is in Dog|Cat
$hotel2 = new PetHotel();

/** @var PetHotel<Car> */ // Throws TypeError: Car is neither Dog nor Cat!
$badHotel = new PetHotel();
```

### 2. Intersection Upper Bounds (`@template T of Countable&ArrayAccess`)

Requires the template argument to satisfy **all** intersected contracts simultaneously:

<TypePHPSnippet title="Intersection Upper Bounds" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

/**
 * @template T of \Countable&\ArrayAccess
 */
class CollectionViewer
{
    /** @param T $collection */
    public function __construct(public object $collection) {}

    public function describe(): void
    {
        echo "Collection count: " . count($this->collection) . "\n";
    }
}

// ArrayObject implements both Countable and ArrayAccess
/** @var CollectionViewer<\ArrayObject> */
$viewer = new CollectionViewer(new ArrayObject(['id' => 1]));
$viewer->describe();

// stdClass implements neither Countable nor ArrayAccess!
echo "Attempting to bind stdClass to Countable&ArrayAccess...\n";
/** @var CollectionViewer<\stdClass> */
$badViewer = new CollectionViewer(new stdClass());
```

</TypePHPSnippet>

### 3. Disjunctive Normal Form (DNF) Upper Bounds (`(A&B)|(C&D)`)

For advanced architectural contracts, TypePHP validates DNF expressions where the template must satisfy any one **complete intersection cluster**.

A critical guarantee of TypePHP's DNF engine is preventing **cross-over false positives**: if an object satisfies one interface from Cluster 1 (`Countable`) and one interface from Cluster 2 (`Stringable`), it is strictly rejected because it failed to satisfy either complete branch.

<TypePHPSnippet title="Disjunctive Normal Form (DNF) Upper Bounds" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

/**
 * Cluster 1: Implements Countable & ArrayAccess
 */
class BufferCollection implements Countable, ArrayAccess
{
    private array $data = ['first' => 1];

    public function count(): int { return count($this->data); }
    public function offsetExists(mixed $offset): bool { return isset($this->data[$offset]); }
    public function offsetGet(mixed $offset): mixed { return $this->data[$offset] ?? null; }
    public function offsetSet(mixed $offset, mixed $value): void { $this->data[$offset] = $value; }
    public function offsetUnset(mixed $offset): void { unset($this->data[$offset]); }
}

/**
 * Cluster 2: Implements Iterator & Stringable
 */
class StringStream extends ArrayIterator implements Stringable
{
    public function __toString(): string { return 'string_stream'; }
}

/**
 * Invalid Crossover: Implements Countable (from Cluster 1) & Stringable (from Cluster 2),
 * but misses ArrayAccess (fails Cluster 1) and misses Iterator (fails Cluster 2)!
 */
class CrossoverObject implements Countable, Stringable
{
    public function count(): int { return 1; }
    public function __toString(): string { return 'crossover'; }
}

/**
 * @template T of (\Countable&\ArrayAccess)|(\Iterator&\Stringable)
 */
class StreamPipeline
{
    /** @param T $stream */
    public function __construct(public object $stream) {}
}

// 1. Valid: BufferCollection satisfies Cluster 1 (Countable & ArrayAccess)
/** @var StreamPipeline<BufferCollection> */
$p1 = new StreamPipeline(new BufferCollection());
echo "✓ Pipeline 1 initialized with Cluster 1\n";

// 2. Valid: StringStream satisfies Cluster 2 (Iterator & Stringable)
/** @var StreamPipeline<StringStream> */
$p2 = new StreamPipeline(new StringStream(['a', 'b']));
echo "✓ Pipeline 2 initialized with Cluster 2\n\n";

// 3. Invalid: CrossoverObject fails both clusters completely!
echo "Attempting to bind CrossoverObject (Countable & Stringable)...\n";
/** @var StreamPipeline<CrossoverObject> */
$badPipeline = new StreamPipeline(new CrossoverObject());
```

</TypePHPSnippet>

If an object satisfies `Countable & ArrayAccess` OR satisfies `Iterator & Stringable`, it passes. An object that only satisfies `Countable & Stringable` (cross-over without completing either branch) is strictly rejected.

---

## Scalar & Array Shape Upper Bounds on Classes

Generic parameters (`T`) are not limited to object classes. You can bind class templates to refined scalars (`positive-int`, `non-empty-string`), int ranges, or complex array shapes (`array{id: positive-int}`):

<TypePHPSnippet title="Scalar & Shape Upper Bounds" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

/**
 * @template T of positive-int
 */
class ScoreTracker
{
    /** @var array<int, T> */
    public array $scores = [];

    /** @param T $score */
    public function record(int $score): void
    {
        $this->scores[] = $score;
        echo "✓ Recorded score: {$score}\n";
    }
}

// 1. Valid instantiation
/** @var ScoreTracker<positive-int> */
$tracker = new ScoreTracker();
$tracker->record(100);

// 2. Invalid assignment: string violates upper bound positive-int!
echo "\nAttempting to instantiate ScoreTracker<string>...\n";
/** @var ScoreTracker<string> */
$badTracker = new ScoreTracker();
```

</TypePHPSnippet>

---

## Default Generic Templates (`@template T = DefaultType`)

If a class template is unannotated, TypePHP falls back to the declared default type:

```php:line-numbers
/**
 * @template T = string
 */
class StorageBox
{
    /** @param T $item */
    public function store(mixed $item): void { ... }
}

$box = new StorageBox(); // Unbound T falls back to default: string
$box->store('valid');    // Valid
$box->store(12345);      // Throws TypeError: Argument $item must be of type string
```

---

## First-Use Type Inference on Instances

If you instantiate an **included** generic class without an inline `@var` prebinding annotation:

```php:line-numbers
$collection = new Collection(); // No @var Collection<User> annotation!
```

TypePHP automatically infers the template parameter `T` from the **very first method call** executed on that object instance and locks `T` to that type in `\WeakMap` memory for all subsequent calls:

<TypePHPSnippet title="First-Use Generic Type Inference" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

class User { public function __construct(public string $name) {} }
class Product { public function __construct(public string $sku) {} }

/**
 * @template T
 */
class Collection
{
    /** @param T $item */
    public function add(mixed $item): void {}
}

// Unannotated instance
$collection = new Collection();
echo "Initial Type before first use: " . (TypePHP::getGenericType($collection) ?? 'null (unbound)') . "\n";

// 1. First method call infers T = User and locks T in WeakMap memory!
$collection->add(new User('Alice'));
echo "Type locked after first add(): " . TypePHP::getGenericType($collection) . "\n\n";

// 2. Subsequent call with User succeeds
$collection->add(new User('Bob'));
echo "✓ Added second user successfully\n\n";

// 3. Subsequent call with Product fails because T was locked to User on first use!
echo "Attempting to add Product to instance locked to User...\n";
$collection->add(new Product('SKU-100'));
```

</TypePHPSnippet>

::: info Optional Constructor Defaults & Direct Property Writes
- **Nullable Constructor Defaults (`@param ?T $item = null` vs `@param T $item = null`):** If a constructor declares `@param T $item` (non-nullable) with `= null`, calling `new Box()` passes `null` for `T` and binds `T = null` (`Box<null>`). Use **`@param ?T $item`** (or `@param T|null $item`) for optional parameters. When `null` is passed to `?T`, TypePHP leaves `T` unbound (`TypePHP::getGenericTypes($box) === []`) until specialized later.
- **Calls Only, Not Property Writes:** TypePHP's first-use inference runs on **constructors and method calls** (such as `$box->set('string')`), not on direct public property assignments (`$box->item = 'string'`). If a generic instance with unbound `T` has a public property written directly, `T` falls back to its declared upper bound (`mixed` if unbounded) unless prebound with `/** @var Box<string> */`, given a `@template T = Default`, or locked by a prior method/constructor call.
:::

---

## Simultaneous Multi-Template First-Use Inference

For multi-template classes (like `Dictionary<K, V>`), the very first method call simultaneously infers and locks **all active template parameters**:

<TypePHPSnippet title="Simultaneous Multi-Template Inference" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

use TypePHP\TypePHP;

/**
 * @template K of array-key
 * @template V
 */
class Dictionary
{
    private array $items = [];

    /**
     * @param K $key
     * @param V $val
     */
    public function set(int|string $key, mixed $val): void
    {
        $this->items[$key] = $val;
    }
}

$dict = new Dictionary();

// 1. First method call infers K = string and V = int simultaneously:
$dict->set('timeout', 30);

$types = TypePHP::getGenericTypes($dict);
echo "✓ Locked Types: K = {$types['K']}, V = {$types['V']}\n\n";

// 2. Subsequent call matching K = string and V = int succeeds:
$dict->set('retries', 5);

// 3. Call violating locked K = string fails:
echo "Attempting to pass integer key into string-keyed dictionary...\n";
$dict->set(100, 30);
```

</TypePHPSnippet>