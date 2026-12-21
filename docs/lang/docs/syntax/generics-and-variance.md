---
title: "Generics, Bounds & Variance"
description: "Declare generic classes, interfaces, traits, and enums in .tphp with `of` upper bounds, `covariant`/`contravariant` variance, anonymous classes, and multi-level override safety."
---

# Generics, Bounds & Variance

`.tphp` replaces verbose `@template`, `@extends`, `@implements`, and `@use` docblocks with inline angle-bracket syntax that compiles straight to PHP 8.3+ plus standard PHPDocs.

For how generics are reified and enforced in `\WeakMap` memory at runtime, see the core [Class Generics & Upper Bounds](/docs/generics/class-generics-and-upper-bounds) and [Generic Variance](/docs/generics/generic-variance) guides.

## Syntax Overview

| `.tphp` Syntax | Emitted PHP + PHPDoc |
| :--- | :--- |
| `class Box<T>` | `/** @template T */ class Box` |
| `class Shelter<covariant T of Animal = Dog>` | `/** @template-covariant T of Animal = Dog */ class Shelter` |
| `class Consumer<contravariant T of Animal>` | `/** @template-contravariant T of Animal */ class Consumer` |
| `interface Repo<K of array-key, V>` | `/** @template K of array-key @template V */ interface Repo` |
| `class DogBox extends Box<Dog>` | `/** @extends Box<Dog> */ class DogBox extends Box` |
| `class C implements Map<K, V>, Countable` | `/** @implements Map<K, V> */ class C implements Map, Countable` |
| `use LogTrait<Dog>;` *(inside class/trait)* | `/** @use LogTrait<Dog> */ use LogTrait;` |

## Upper Bounds (`of`), Variance & Defaults

* **Upper bound keyword:** Use **`of`** (for example, `<T of Animal>`). Colons (`<T: Animal>`) are forbidden to avoid clashing with `Closure(int): bool` and `array{id: int}`, and `extends` is reserved for inheritance.
* **Variance keywords:** Use **`covariant`** and **`contravariant`** on class-like declarations (`class`, `interface`, `trait`, `enum`). `out` is strictly reserved for `@param-out` parameters, and declaration-site variance is forbidden on functions.
* **Defaults:** Append `= DefaultType` (for example, `<covariant T of Animal = Dog>`).
* **Reserved names:** Template parameter names cannot shadow PHP keywords or built-in types such as `int`, `string`, `array`, `return`, `class`, `self`, `static`, `parent`, or `mixed`.

<TypePHPSnippet title="BoundsVariance.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

abstract class Animal
{
    public function __construct(public string $name) {}
}

class Dog extends Animal {}
class Cat extends Animal {}

interface Comparable<T>
{
    public function compareTo(T $other): int;
}

class RankedDog extends Dog implements Comparable<RankedDog>
{
    public function __construct(string $name, public int $score)
    {
        parent::__construct($name);
    }

    public function compareTo(RankedDog $other): int
    {
        return $this->score <=> $other->score;
    }
}

class ChampionDog extends RankedDog
{
    public function compareTo(RankedDog $other): int
    {
        return parent::compareTo($other);
    }
}

class Shelter<covariant T of Animal = Dog>
{
    public function __construct(public ?T $resident = null) {}
}

$a = new ChampionDog('Buddy', 95);
$b = new RankedDog('Rex', 80);
echo "✓ compareTo(): " . $a->compareTo($b) . "\n";

$dogShelter = new Shelter<Dog>(new Dog('Luna'));
Shelter<Animal> $anyShelter = $dogShelter;
echo "✓ Covariant shelter: " . ($anyShelter->resident?->name ?? 'empty') . "\n\n";

echo "Attempting to pass Cat into Comparable<RankedDog>...\n";
$a->compareTo(new Cat('Mittens'));
```

</TypePHPSnippet>

Click **Compiled** in the snippet above and look at `RankedDog::compareTo()` and `ChampionDog::compareTo()`. Even though you wrote `RankedDog $other`, `.tphp` automatically lowered both native parameter hints to `mixed $other` with `@param RankedDog $other` so PHP accepts the override cleanly.

## Multi-Level Override Safety (`HierarchySymbolScanner`)

In PHP, overriding a method whose ancestor parameter is `mixed` or untyped with a narrower native class hint causes a fatal compatibility error.

`HierarchySymbolScanner` solves this automatically with **zero regexes**:

* Pre-scans all declarations in the current file (including **forward-declared** parent classes or interfaces declared below their subclasses).
* Inspects loaded PHP Reflection and external `.tphp` / `.php` files across the full inheritance chain (`extends`, `implements`, and `use` traits).
* When a non-constructor method on a named or anonymous class (top-level or nested inside functions, methods, closures, arrows, hooks, or defaults) overrides an ancestor parameter that is natively `mixed` or untyped, the overriding parameter lowers to `mixed` while keeping its full `@param <Type>` PHPDoc contract.
* Non-overriding methods and constructors keep their native PHP hints.

::: info Namespace Tracking Safety
`HierarchySymbolScanner`, `ClassMapScanner`, and `Transpiler` match only real PHP 8.3+ `namespace` declarations (`namespace Foo;`, `namespace Foo {`, `namespace {`). Relative calls like `namespace\foo()` and semi-reserved member names (`function namespace()`, `$this->namespace`, `self::namespace`) never disrupt namespace or `use` resolution.
:::

## Generic Anonymous Classes

Anonymous classes support generic `extends`, `implements`, `use`, leading PHP attributes (`#[MyAttr]`), `readonly`, and generic expressions inside constructor arguments.

Docblocks are emitted **directly before `class` / `#[Attr]` / `readonly`** (not before `new`) so both PHP's `ReflectionClass::getDocComment()` and `nikic/php-parser` attach `@extends`, `@implements`, and hoisted aliases properly:

```tphp:line-numbers
// .tphp
$anon = new #[MyAttr] readonly class extends Box<Dog> {};

// Emitted PHP
$anon = new /** @extends Box<Dog> */ #[MyAttr] readonly class extends Box {};
```

<TypePHPSnippet title="AnonymousGenerics.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

abstract class Animal
{
    public function __construct(public string $name) {}
}

class Dog extends Animal {}
class Cat extends Animal {}

class Box<T>
{
    public function __construct(public ?T $item = null) {}

    public function put(T $item): void
    {
        $this->item = $item;
    }
}

$dogBox = new class extends Box<Dog> {};
$dogBox->put(new Dog('Luna'));
echo "✓ Stored in anonymous Box<Dog>: {$dogBox->item?->name}\n";

$wrapped = new class(new Box<positive-int>(10)) {
    public function __construct(public Box<positive-int> $inner) {}
};
echo "✓ Anon ctor box value: {$wrapped->inner->item}\n\n";

echo "Attempting to put Cat into anonymous Box<Dog>...\n";
$dogBox->put(new Cat('Mittens'));
```

</TypePHPSnippet>

## Known Limitations

* **Anonymous classes cannot declare `<T>` templates directly:** You can specialize `extends Base<Type>`, `implements Repo<Type>`, or `use Trait<Type>` on an anonymous class, and declare generic methods inside it, but `new class<T> {}` is not supported.
* **No generic `instanceof`:** Writing `$box instanceof Box<Dog>` throws `TranspileError`. Check `$box instanceof Box` alongside `TypePHP::getGenericType($box)`.
* **No dynamic class instantiations with `<...>`:** `new $className<int>()` is not supported; use a named class or `new static<T>()`.

## Related Documentation

* Runtime reification & `\WeakMap` memory: [Class Generics & Upper Bounds](/docs/generics/class-generics-and-upper-bounds)
* Variance rules & pragmatic mode: [Generic Variance](/docs/generics/generic-variance)
* Property inheritance & hook variance: [Properties, Hooks & Constants](/lang/docs/syntax/properties-hooks-and-constants)
* Forbidden generic constructs (like `instanceof Box<T>`): [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
* How contracts flow down `extends`/`implements`/`use` hierarchies: [Inheritance, Interfaces & Traits](/lang/docs/syntax/inheritance-interfaces-and-traits)
