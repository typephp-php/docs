---
title: "Reifying Built-In PHP Classes & Functions"
description: "Enforce generics, refinements, and callback contracts on native PHP C classes (ArrayObject, SplStack, SplFixedArray, WeakMap) and functions (array_map, usort, array_push) via stubs with zero C extensions or FFI."
---

<script setup>
const arrayObjectReificationFiles = {
  'index.php': `<?php

declare(strict_types=1);

use TypePHP\\TypePHP;

class Dog { public function __construct(public string $name) {} }
class Car {}

// 1. Constructor infers <string, Dog> automatically without @var!
$dogs = new ArrayObject(['a' => new Dog('Rex')]);
$types = TypePHP::getGenericTypes($dogs);
echo "✓ Inferred ArrayObject<{$types['TKey']}, {$types['TValue']}>\\n";

// 2. Cloning preserves WeakMap generic bindings on internal C objects
$cloned = clone $dogs;
echo "✓ Cloned ArrayObject preserved TValue = " . TypePHP::getGenericType($cloned, 'TValue') . "\\n";

// 3. getIterator() propagates <string, Dog> onto the returned ArrayIterator
$it = $dogs->getIterator();
echo "✓ Propagated to ArrayIterator<" . TypePHP::getGenericType($it, 'TKey') . ", " . TypePHP::getGenericType($it, 'TValue') . ">\\n\\n";

try {
    $it->offsetSet('b', new Car());
} catch (\\TypeError $e) {
    echo "✗ ArrayIterator caught invalid write:\\n   " . $e->getMessage() . "\\n\\n";
}

echo "Attempting to write Car into cloned ArrayObject<string, Dog>...\\n";
$cloned->offsetSet('b', new Car());`,

  'stubs/builtins.stub': `<?php

/**
 * @template TKey of array-key
 * @template TValue
 * @implements IteratorAggregate<TKey, TValue>
 * @implements ArrayAccess<TKey, TValue>
 */
class ArrayObject implements IteratorAggregate, ArrayAccess, Serializable, Countable
{
    /** @param array<TKey, TValue>|object $array */
    public function __construct(array|object $array = [], int $flags = 0, string $iteratorClass = ArrayIterator::class) {}

    /**
     * @param TKey|null $key
     * @param TValue $value
     */
    public function offsetSet(mixed $key, mixed $value): void {}

    /** @return ArrayIterator<TKey, TValue> */
    public function getIterator(): Iterator {}
}

/**
 * @template TKey of array-key
 * @template TValue
 */
class ArrayIterator implements SeekableIterator, ArrayAccess, Serializable, Countable
{
    /**
     * @param TKey|null $key
     * @param TValue $value
     */
    public function offsetSet(mixed $key, mixed $value): void {}
}`
}

const subclassAndStaticFiles = {
  'index.php': `<?php

declare(strict_types=1);

use TypePHP\\TypePHP;

class Dog { public function __construct(public string $name = 'Rex') {} }
class Car {}

/**
 * @extends ArrayObject<string, Dog>
 */
class DogArrayObject extends ArrayObject {}

// 1. Static factory on internal class stamps SplFixedArray<Dog> in WeakMap
$fixed = SplFixedArray::fromArray([new Dog('Rex'), new Dog('Ada')]);
echo "✓ SplFixedArray::fromArray() inferred: SplFixedArray<" . TypePHP::getGenericType($fixed) . ">\\n";

// 2. Userland subclass inherits C methods & @extends ArrayObject<string, Dog>
$dogs = new DogArrayObject();
$dogs->offsetSet('leader', new Dog('Rex'));
echo "✓ DogArrayObject accepted Dog under @extends ArrayObject<string, Dog>\\n\\n";

// 3. Upper-bound enforcement on built-in WeakMap<TKey of object, TValue>
try {
    /** @var WeakMap<int, string> */
    $badMap = new WeakMap();
} catch (\\TypeError $e) {
    echo "✗ WeakMap rejected non-object key bound:\\n   " . $e->getMessage() . "\\n\\n";
}

echo "Attempting to pass Car to DogArrayObject::offsetSet()...\\n";
$dogs->offsetSet('intruder', new Car());`,

  'stubs/builtins.stub': `<?php

/**
 * @template TKey of array-key
 * @template TValue
 */
class ArrayObject
{
    /** @param array<TKey, TValue>|object $array */
    public function __construct(array|object $array = []) {}

    /**
     * @param TKey|null $key
     * @param TValue $value
     */
    public function offsetSet(mixed $key, mixed $value): void {}
}

/**
 * @template T
 */
class SplFixedArray
{
    /**
     * @template TItem
     * @param array<int|string, TItem> $array
     * @return SplFixedArray<TItem>
     */
    public static function fromArray(array $array, bool $preserveKeys = true): SplFixedArray {}
}

/**
 * @template TKey of object
 * @template TValue
 */
class WeakMap {}`
}

const builtinMapFiles = {
  'index.php': `<?php

declare(strict_types=1);

class Dog { public function __construct(public string $name) {} }

// 1. Bidirectional inference: callback infers TValue = Dog & TReturn = string
$names = array_map(
    fn (Dog $d): string => $d->name,
    ['first' => new Dog('Apollo'), 'second' => new Dog('Luna')]
);
echo "✓ Mapped dog names: " . implode(', ', $names) . "\\n\\n";

// 2. Explicit @template-bind refinement on native array_map()
echo "Calling array_map() with @template-bind <string, int, positive-int>...\\n";
/** @template-bind <string, int, positive-int> */
array_map(
    fn (int $n): int => $n - 10,
    ['score' => 5]
);`,

  'stubs/functions.stub': `<?php

/**
 * @template TKey of array-key
 * @template TValue
 * @template TReturn
 * @param (callable(TValue): TReturn)|null $callback
 * @param array<TKey, TValue> $array
 * @return array<TKey, TReturn>
 */
function array_map(?callable $callback, array $array, array ...$arrays): array {}`
}

const byRefBuiltinFiles = {
  'index.php': `<?php

declare(strict_types=1);

class Dog { public function __construct(public string $name, public int $age) {} }
class Car {}

$dogs = [new Dog('Zoe', 5), new Dog('Ada', 2)];

// 1. usort() sorts $dogs in-place by reference while enforcing callable(Dog, Dog): int
usort(
    $dogs,
    fn (Dog $a, Dog $b): int => $a->age <=> $b->age
);
echo "✓ Sorted in-place: " . implode(', ', array_map(fn (Dog $d): string => $d->name, $dogs)) . "\\n";

// 2. array_push() mutates $dogs in-place while enforcing list<Dog> + T ...$values
array_push($dogs, new Dog('Max', 4));
echo "✓ Pushed in-place: " . count($dogs) . " dogs\\n\\n";

// 3. Rejects pushing a Car into a list of Dogs!
echo "Attempting to array_push() a Car into \\$dogs...\\n";
array_push($dogs, new Car());`,

  'stubs/functions.stub': `<?php

/**
 * @template T
 * @param list<T> &$array
 * @param callable(T, T): int $callback
 * @return true
 */
function usort(array &$array, callable $callback): bool {}

/**
 * @template T
 * @param list<T> &$array
 * @param T ...$values
 * @return int
 */
function array_push(array &$array, mixed ...$values): int {}`
}
</script>

# Reifying Built-In PHP Classes & Functions

Normally, PHP's built-in classes (`ArrayObject`, `ArrayIterator`, `SplStack`, `SplFixedArray`, `WeakMap`, `PDO`, etc.) and functions (`array_map`, `array_filter`, `usort`, `array_push`, etc.) are implemented in C inside the Zend Engine and PHP extensions. Because they have no PHP source files on disk, stream-wrapper instrumentation cannot rewrite their bodies directly.

TypePHP overcomes this limitation **in 100% pure PHP and with zero C extensions and zero FFI**. Whenever you provide a `.stub` file declaring PHPDoc contracts for a native PHP class or function, TypePHP automatically enforces those contracts and reifies generic bindings in `\WeakMap` memory directly at every call site in your application.

---

## How It Works Without C Extensions or FFI

```mermaid
flowchart LR
    A["<b>.stub File</b><br/><i>Declares @template / @param / @return<br/>for internal C class or function</i>"] --> B["<b>StubManager</b><br/><i>Detects Reflection::isInternal()<br/>&amp; indexes target names in RAM</i>"]
    B --> C["<b>ContractVisitor (AST)</b><br/><i>Wraps only matching call sites<br/>with zero line-number drift</i>"]
    C --> D["<b>RuntimeTypeChecker</b><br/><i>Validates args, wraps callbacks,<br/>reifies generics in \\WeakMap, checks return</i>"]

    style A fill:#1e293b,color:#e2e8f0,stroke:#64748b,stroke-width:1.5px
    style B fill:#3b82f6,color:#fff,stroke-width:0px
    style C fill:#f59e0b,color:#fff,stroke-width:0px
    style D fill:#10b981,color:#fff,stroke-width:0px
```

1. **Compile-Time Targeted Wrapping:** During AST transformation, `ContractVisitor` checks `StubManager` to see if a `new`, function call, method call, or static call targets a stubbed internal PHP symbol. Unstubbed native calls (like `strlen()`, `count()`, `DateTime`) are left completely untouched and run at 100% native C speed.
2. **GC-Safe `\WeakMap` Reification:** Because internal PHP classes forbid dynamic properties, TypePHP attaches generic bindings (`TKey`, `TValue`, `T`) externally in `\WeakMap`, keeping them strongly typed across method calls, `clone`, and `TypePHP::getGenericTypes()`, and freeing them automatically on garbage collection.
3. **Zero Line-Number Drift:** Multi-line wrapped internal calls (including nested calls, comments, closures, and `@template-bind`) preserve exact 1-to-1 source line numbers for stack traces and Xdebug.

---

## Reifying Built-In PHP Classes

Add a `.stub` file to your `'stubs'` configuration in `typephp.php` declaring `@template`, `@param`, and `@return` contracts for any internal PHP class (`ArrayObject`, `ArrayIterator`, `SplStack`, `SplFixedArray`, `WeakMap`, `SplQueue`, etc.).

TypePHP immediately supports:
* **Inline `@var` prebinding:** `/** @var SplStack<int> */ $stack = new SplStack();`
* **Automatic constructor & first-use inference:** `new ArrayObject(['a' => new Dog('Rex')])` binds `TKey = string, TValue = Dog` without repeating `@var`.
* **Return-type generic propagation:** `$ao->getIterator()` stamps `<string, Dog>` onto the returned `ArrayIterator`.
* **Cloning (`clone $ao`):** Copies `\WeakMap` generic bindings to the cloned internal object.
* **Callbacks on internal methods:** Methods like `ArrayObject::uasort()` and `uksort()` validate and wrap passed closures against `TValue` and `TKey`.
* **Live introspection:** `TypePHP::getGenericType()` and `TypePHP::getGenericTypes()` inspect internal objects identically to userland classes.

<TypePHPSnippet
  title="Reifying Built-In ArrayObject & ArrayIterator via Stubs"
  :files="arrayObjectReificationFiles"
/>

---

## Subclassing Built-In Generic Classes & Static Factories

TypePHP also enforces internal stubs across **userland subclasses** and **internal static factories**:

* **Userland Subclasses (`@extends`):** When a userland class extends a stubbed internal class (e.g. `class DogArrayObject extends ArrayObject {}` with `@extends ArrayObject<string, Dog>`), TypePHP detects that inherited methods like `offsetSet()`, `offsetGet()`, `append()`, and `__construct()` are still internal C methods (`ReflectionMethod::isInternal() === true`) and enforces the subclass's `@extends` bindings automatically.
* **Userland Overrides Never Double-Check:** If a subclass overrides an internal method in PHP (`public function offsetSet(...)`), `ReflectionMethod::isInternal()` is `false`, so TypePHP instruments the userland method body normally instead of wrapping the call site twice.
* **Static Factories & Upper Bounds:** Static methods like `SplFixedArray::fromArray()` infer and stamp generic bindings onto the returned instance, while upper bounds like `WeakMap<TKey of object, TValue>` are enforced on instantiation.

<TypePHPSnippet
  title="Subclasses (@extends), Static Factories & WeakMap Bounds"
  :files="subclassAndStaticFiles"
/>

---

## Enforcing Built-In PHP Functions (`array_map`, `array_filter`)

Declaring a stub for a built-in PHP function activates TypePHP's full function-generic engine on every call site:

* **Bidirectional Inference:** Callback parameter and return typehints infer `TValue` and `TReturn` automatically and validate input arrays before the native C function runs.
* **Callback Wrapping:** Callbacks passed to native functions are wrapped by `CallableWrapper` to enforce argument and return refinements.
* **Explicit `@template-bind` Support:** Combine stubbed built-in functions with `/** @template-bind <...> */` to lock scalar refinements (`positive-int`, `non-empty-string`) or array shapes.

<TypePHPSnippet
  title="Built-In array_map() with Bidirectional Inference & @template-bind"
  :files="builtinMapFiles"
/>

---

## By-Reference Built-In Functions (`usort`, `array_push`, `sort`)

Native PHP functions that mutate arguments by reference (such as `usort()`, `array_push()`, `array_pop()`, `array_shift()`, `sort()`, `preg_match()`) cannot be wrapped with variadic forwarding (`...$args`) without breaking PHP's reference binding.

TypePHP detects by-reference parameters via `ReflectionFunction` and emits a specialized 3-phase wrapper (`beginInternalStubByRefFunction()` → native PHP call with direct reference slots → `finishInternalStubByRefFunction()`):

1. **Pre-call:** Infers templates, validates `@param` contracts, and wraps non-by-ref callbacks (like the `usort` comparator).
2. **Native Execution:** Invokes `\usort($dogs, ...)` or `\array_push($dogs, ...)` directly on the caller's variable so in-place mutation works identically to uninstrumented PHP.
3. **Post-call:** Enforces `@param-out` post-conditions on mutated references and validates `@return`.

<TypePHPSnippet
  title="By-Reference Native Functions: usort() & array_push()"
  :files="byRefBuiltinFiles"
/>

---

## Behavior, Scope & Boundaries

Keep these design details in mind when writing stubs for built-in PHP symbols:

| Aspect | Behavior in TypePHP |
| :--- | :--- |
| **Internal vs. Global Userland Symbols** | Call-site `InternalStub` wrapping is determined strictly by PHP Reflection's `isInternal()` (C / extension code), **not** by whether a symbol has a namespace. Global userland functions (such as Laravel's `collect()` or `app()`) are **not** call-site wrapped; they are enforced via definition-site instrumentation when their defining file is whitelisted in `include`. |
| **Stub Parameter Name Alignment** | If your stub uses a different parameter name than PHP's internal reflection (e.g. `@param TKey $offset` vs native `$key`), TypePHP automatically aligns stub parameter names by positional index. |
| **Bracket Syntax on `ArrayAccess` (`$ao[$k]`)** | Bracket **writes** (`$ao['k'] = $v`, `$ao[] = $v`) are enforced when `$ao` has an `@var` contract. Bracket **reads** (`$_ = $ao[123]`) intentionally preserve PHP's native lenient undefined-key behavior (`E_WARNING` / `??`); call `$ao->offsetGet($k)` for strict read-key validation. |
| **By-Ref Spread / Named Args** | On by-reference internal functions (`usort`, `array_push`), calls using argument unpacking (`...$args`) or named arguments fall back safely to native execution so PHP reference semantics are never broken. |
| **Zero Overhead for Unstubbed Built-Ins** | If you don't stub a native function or class, `ContractVisitor` emits **zero** wrapper code for it. |
