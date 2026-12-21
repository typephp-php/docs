---
title: "Runtime Type Inference & Clone Widening"
description: "How .tphp infers generics automatically at runtime without explicit <...> arguments: first-use instance inference, function and static factory inference, bidirectional callable inference, literal class-strings, and immutable clone widening."
---

# Runtime Type Inference & Clone Widening

Because `.tphp` enforces types on live values inside the Zend Engine, you do not have to write `<...>` type arguments at every call site or instantiation. When type arguments are omitted, `typephp/typephp` infers and binds templates automatically in memory at runtime.

For explicit call-site binding when you want to override inference (`emptyBox<Dog>()`, `map<string, int, positive-int>(...)`), see [Call-Site Generics, FCCs & Pipes](/lang/docs/syntax/expressions-locals-and-pipes) and [Explicit Template Binding (`@template-bind`)](/docs/generics/explicit-template-binding).

## 1. First-Use Inference on Generic Instances

If you instantiate a generic class without explicit `<...>` type arguments (`new Collection()` instead of `new Collection<User>()`), its templates start unbound (`TypePHP::getGenericType($col) === null`).

On the **very first constructor or method call** that references class templates, TypePHP infers each template from the passed arguments and locks them onto that instance in `\WeakMap` memory for its lifetime:

<TypePHPSnippet title="FirstUseInference.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

class User
{
    public function __construct(public string $name) {}
}

class Product
{
    public function __construct(public string $sku) {}
}

class Collection<T>
{
    public list<T> $items = [];

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}

class Dictionary<K of array-key, V>
{
    public array<K, V> $entries = [];

    public function set(K $key, V $value): void
    {
        $this->entries[$key] = $value;
    }
}

// 1. Single-template first-use inference
$users = new Collection();
echo "Before first use: " . (TypePHP::getGenericType($users) ?? 'null (unbound)') . "\n";

$users->add(new User('Alice'));
echo "Locked after first add(): " . TypePHP::getGenericType($users) . "\n";
$users->add(new User('Bob'));

// 2. Simultaneous multi-template inference on Dictionary<K, V>
$dict = new Dictionary();
$dict->set('timeout', 30);
$types = TypePHP::getGenericTypes($dict);
echo "Locked Dictionary bindings: K={$types['K']}, V={$types['V']}\n\n";

try {
    $dict->set(100, 30);
} catch (\TypeError $e) {
    echo "✗ Dictionary rejected int key after locking K=string:\n   " . $e->getMessage() . "\n\n";
}

// 3. Subsequent incompatible write on Collection fails against locked T=User
echo "Attempting to add Product to Collection locked to User...\n";
$users->add(new Product('SKU-100'));
```

</TypePHPSnippet>

### Optional Defaults & Direct Property Writes

* **Nullable optional parameters (`?T $item = null` vs `T $item = null`):** Use `?T $item = null` when an optional constructor parameter should leave `T` unbound if `null` is passed or omitted (`new Box()` leaves `TypePHP::getGenericTypes($box) === []` until the first typed method call). By contrast, a non-nullable `T $item = null` binds `T = null` (`Box<null>`).
* **Calls only, not direct property assignments:** First-use inference runs on constructors and method calls, not direct public property writes (`$box->item = 'hello'`). A direct property write on an unbound instance checks only the template's upper bound (`mixed` if unbounded) unless prebound with `new Box<string>()`, given a default (`class Box<T = string>`), or locked by an earlier constructor/method call.

## 2. Function & Static Factory Inference

Standalone functions and static methods infer templates ephemerally per call inside an isolated call frame (`$callStackBindings`), then pop automatically on exit:

* **First-argument binding precedence:** When multiple parameters share `T` (`pairSame(T $first, T $second)`), `$first` establishes `T` and subsequent parameters are checked against it.
* **Static factory propagation (`static<T>` / `self<T>`):** When a static method returns `static<TValue>` or `self<TValue>`, TypePHP infers `TValue` from the factory arguments and stamps the binding directly onto the returned object in `\WeakMap`.

<TypePHPSnippet title="FunctionAndFactoryInference.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

class User
{
    public function __construct(public string $name) {}
}

class Product
{
    public function __construct(public string $sku) {}
}

class Box<T>
{
    public list<T> $items = [];

    public static function of<TValue>(TValue $item): static<TValue>
    {
        $instance = new static();
        $instance->add($item);

        return $instance;
    }

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}

function pairSame<T>(T $first, T $second): list<T>
{
    return [$first, $second];
}

// 1. Ephemeral call-frame inference
$pair = pairSame(10, 20);
echo "✓ Paired ints: " . implode(', ', $pair) . "\n";

// 2. Static factory stamps Box<User> onto the returned instance in WeakMap
$userBox = Box::of(new User('Alice'));
echo "✓ Box::of() stamped type: " . TypePHP::getGenericType($userBox) . "\n\n";

try {
    pairSame(10, 'wrong');
} catch (\TypeError $e) {
    echo "✗ First-arg precedence caught mismatch:\n   " . $e->getMessage() . "\n\n";
}

echo "Adding Product into Box stamped by Box::of(User)...\n";
$userBox->add(new Product('SKU-999'));
```

</TypePHPSnippet>

## 3. Variadics, Bound Widening & Literal `class-string` Inference

* **Homogeneous unbounded variadics (`T ...$items`):** Locks `T` from the first argument and rejects differing types.
* **Bounded widening (`T of Bound ...$items` or `list<T>` with bound):** When a template has an upper bound (`T of int|float` or `T of Animal`), TypePHP dynamically widens `T` into a union (`int|float`, `Dog|Cat`) as long as every item satisfies the upper bound.
* **Literal `class-string` + `new<T>` inference:** When a template is bounded by `class-string` or `class-string<Bound>`, passing `EmailHandler::class` preserves the exact literal class-string `'EmailHandler'` rather than widening to `string`, allowing `: new<T>` to enforce returning that exact class.

<TypePHPSnippet title="VariadicAndNewTInference.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

interface Handler
{
    public function label(): string;
}

class EmailHandler implements Handler
{
    public function label(): string { return 'email'; }
}

class WebhookHandler implements Handler
{
    public function label(): string { return 'webhook'; }
}

function sumNumbers<T of int|float>(T ...$nums): float
{
    return (float) array_sum($nums);
}

function buildHandler<T of class-string<Handler>>(T $class): new<T>
{
    return new $class();
}

function buggyHandler<T of class-string<Handler>>(T $class): new<T>
{
    return new WebhookHandler();
}

// 1. Bounded variadic widens int + float cleanly
echo "✓ Sum (int|float): " . sumNumbers(10, 2.5, 30) . "\n";

// 2. Literal class-string inference resolves new<T> to EmailHandler
$handler = buildHandler(EmailHandler::class);
echo "✓ Built handler: " . get_class($handler) . "\n\n";

try {
    sumNumbers(10, 'bad');
} catch (\TypeError $e) {
    echo "✗ Bounded variadic rejected string:\n   " . $e->getMessage() . "\n\n";
}

echo "Calling buggyHandler(EmailHandler::class) returning WebhookHandler...\n";
buggyHandler(EmailHandler::class);
```

</TypePHPSnippet>

## 4. Bidirectional Callable Inference

For higher-order functions like `mapList<T, R>(list<T> $items, (T) => R $fn): list<R>`:

1. **Typed callback hints take priority:** If the passed closure has an explicit native parameter hint (e.g. `fn (string $s)`), TypePHP locks `T = string` from the closure first and validates `$items` against `list<string>` immediately at the function boundary.
2. **Untyped callbacks widen returns dynamically:** If the passed closure omits parameter and return hints (`fn ($x) => ...`), TypePHP infers `T` from `$items` and dynamically widens `R` across iterations via `unifyLocalTypes()` unless `R` declares an upper bound.

<TypePHPSnippet title="BidirectionalInference.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

function mapList<T, R>(list<T> $items, (T) => R $fn): list<R>
{
    $out = [];
    foreach ($items as $item) {
        $out[] = $fn($item);
    }

    return $out;
}

// 1. Explicit closure hints: T = int, R = string
$labels = mapList([1, 2], fn (int $n): string => "v{$n}");
echo "✓ Typed closure result: " . implode(', ', $labels) . "\n";

// 2. Untyped closure: T inferred from array, R dynamically widens to (int | string)
$mixed = mapList([1, 2], fn ($x) => $x === 1 ? 100 : 'two');
echo "✓ Widened untyped returns: " . json_encode($mixed) . "\n\n";

// 3. Callback hint wins: fn (string $s) locks T = string and blames $items[0]
echo "Passing [10] with closure expecting string...\n";
mapList([10], fn (string $s): string => $s);
```

</TypePHPSnippet>

::: tip Enforcing Refined Scalars When Values Are Coarse
Runtime values alone only tell TypePHP `10` is an `int`, not `positive-int`. Whenever you want to enforce a PHPDoc refinement or type an empty factory without arguments, supply explicit type arguments directly at the call site: `mapList<positive-int, non-empty-string>($ids, $fn)` or `emptyBox<Dog>()`.
:::

## 5. Cloning & Automatic Generic Widening on Clone

### Standard Clone Isolation

Cloning a generic object (`$copy = clone $original` or PHP 8.5 `clone($original, [...])`) copies its `\WeakMap` template bindings by value into an isolated instance:

* Generic bindings are pre-copied **before** `__clone()` runs and before PHP 8.5 `clone()` override validation runs.
* Mutating or transitioning the typestate (`mutates`) of a clone never alters the original object's bindings.

### Automatic Clone Widening (Immutable Collections)

While [`mutates`](/lang/docs/syntax/typestates-and-out-params) updates `$this` in place, immutable copy-on-write containers need the opposite: keeping `$this` pinned to its original type while widening **only the cloned copy** returned to the caller.

When a method declares method-level `@template` parameters (e.g. `with<TNew>`) and returns a generic object type referencing them (`self<T|TNew>`, `static<...>`, or `ClassName<...>`), `clone $this` inside that method **automatically widens the clone's `\WeakMap` bindings** before any writes on `$copy` execute:

<TypePHPSnippet title="CloneWidening.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

class Dog {}
class Cat {}
class Car {}

interface MapContract<K of array-key, V> {}

class ImmutableBag<T>
{
    public function __construct(public list<T> $items = []) {}

    public function with<TNew>(TNew $item): self<T|TNew>
    {
        $copy = clone $this;
        $copy->items[] = $item;

        return $copy;
    }
}

class ImmutableMap<TKey of array-key, TValue> implements MapContract<TKey, TValue>
{
    public function __construct(public array<TKey, TValue> $entries = []) {}

    public function with<TNewKey of array-key, TNewValue>(
        TNewKey $key,
        TNewValue $value
    ): self<TKey|TNewKey, TValue|TNewValue> {
        $copy = clone $this;
        $copy->entries[$key] = $value;

        return $copy;
    }
}

// 1. Single-template clone widening keeps $dogs pinned to Dog
$dogs = new ImmutableBag<Dog>([new Dog()]);
$pets = $dogs->with(new Cat());

echo "✓ Original bag: " . TypePHP::getGenericType($dogs) . "\n";
echo "✓ Widened bag:  " . TypePHP::getGenericType($pets) . "\n";

// 2. Multi-template clone widening syncs both own and inherited MapContract<K, V> bindings
$map = new ImmutableMap<string, int>(['a' => 1]);
$widenedMap = $map->with(2, 'two');
echo "✓ Widened map bindings:\n";
print_r(TypePHP::getGenericTypes($widenedMap));

// 3. Original $dogs stays isolated and still rejects Cat
try {
    $dogs->items[] = new Cat();
} catch (\TypeError $e) {
    echo "\n✗ Original blocked Cat:\n   " . $e->getMessage() . "\n\n";
}

// 4. Widened $pets accepts Dog & Cat, and still rejects Car
$pets->items[] = new Dog();
$pets->items[] = new Cat();
echo "Attempting to push Car into widened ImmutableBag<Dog|Cat>...\n";
$pets->items[] = new Car();
```

</TypePHPSnippet>

### Clone Widening Rules & Boundaries

* **Innermost call frame only:** TypePHP inspects only the innermost active call frame, so cloning inside a nested helper function uses that helper's frame rather than the outer widening method's frame.
* **Method-level template reference required:** At least one return slot must reference an active method-level template (like `TNew`), and all referenced templates in that slot must resolve with matching class/arity.
* **Upper-bound compliance:** If a target class template declares an upper bound (`T of Bound`), a widened type that violates the bound is rejected for that slot (keeping its prior binding).
* **Local typed assignments inside the method:** Writing `self<T> $copy = clone $this;` inside the widening method does not shrink or reject the already-widened clone.

## Related Documentation

* Core generic class internals: [Class Generics & Upper Bounds](/docs/generics/class-generics-and-upper-bounds)
* Core function inference internals: [Function & Static Method Generics](/docs/generics/function-and-static-method-generics)
* Core cloning & PHP 8.5 `clone()` internals: [Cloning Generic Objects](/docs/generics/cloning-generic-objects)
* Explicit `<...>` call-site bindings: [Call-Site Generics, FCCs & Pipes](/lang/docs/syntax/expressions-locals-and-pipes)
* In-place mutable typestates (`mutates`): [Typestates & Out Parameters](/lang/docs/syntax/typestates-and-out-params)
