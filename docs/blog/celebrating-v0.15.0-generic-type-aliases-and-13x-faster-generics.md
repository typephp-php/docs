---
title: "4 Months of TypePHP & v0.15.0: Generic & Scoped Type Aliases, Callable Imports, and 13.5x Faster Generics"
description: "Celebrating 4 months since TypePHP v0.1.0 and the release of v0.15.0! Riding PHPStan 2.4 and phpstan/phpdoc-parser 2.5.0/2.6.0 to enforce generic, recursive, and function/method-scoped type aliases at runtime, while cutting 6,928 generic collection tests down to 5.21 seconds."
date: 2026-12-08
author: Reymart Calicdan
layout: doc
sidebar: false
aside: true
prev: false
next: false
---

<script setup>
const callableImportFiles = {
  'index.php': `<?php

declare(strict_types=1);

use App\\Cart\\CartService;

/**
 * Imports CartItem directly from CartService::addItem() in another file & namespace:
 *
 * @phpstan-import-type CartItem from CartService::addItem() as ImportedCartItem
 * @param ImportedCartItem $item
 */
function previewCartItem(array $item): void
{
    echo "✓ Previewed item: {$item['sku']}\\n";
}

$cart = new CartService();
$validItem = [
    'sku' => 'BOOK-01',
    'price' => ['cents' => 2500, 'currency' => 'USD'],
];

$cart->checkout([$validItem]);
previewCartItem($validItem);

echo "\\n";

try {
    previewCartItem([
        'sku' => 'BOOK-01',
        'price' => ['cents' => -500, 'currency' => 'USD'],
    ]);
} catch (\\TypeError $e) {
    echo "✗ Cross-file callable import violation:\\n   " . $e->getMessage() . "\\n";
}`,

  'Pricing.php': `<?php

declare(strict_types=1);

namespace App\\Pricing;

/**
 * @phpstan-type MoneyAmount array{cents: positive-int, currency: 'USD'|'EUR'}
 * @return MoneyAmount
 */
function defaultPrice(): array
{
    return ['cents' => 1000, 'currency' => 'USD'];
}`,

  'CartService.php': `<?php

declare(strict_types=1);

namespace App\\Cart;

use function App\\Pricing\\defaultPrice;

class CartService
{
    /**
     * @phpstan-import-type MoneyAmount from function defaultPrice
     * @phpstan-type CartItem array{sku: non-empty-string, price: MoneyAmount}
     * @param CartItem $item
     */
    public function addItem(array $item): void
    {
        echo "✓ Added {$item['sku']} ({$item['price']['cents']} {$item['price']['currency']})\\n";
    }

    /**
     * @phpstan-import-type CartItem from self::addItem
     * @param list<CartItem> $items
     */
    public function checkout(array $items): void
    {
        foreach ($items as $item) {
            $this->addItem($item);
        }
    }
}`
}
</script>

# 4 Months of TypePHP & v0.15.0: Generic & Scoped Type Aliases, Callable Imports, and 13.5x Faster Generics

<div class="blog-post-meta" style="margin-bottom: 24px;">
  <span class="blog-badge badge-announcement">Release</span>
  <span>December 8, 2026</span>
  <span class="dot">•</span>
  <span>10 min read</span>
</div>

Today, **TypePHP v0.15.0** is officially loose in the wild.

And it happens to land on a wild little anniversary: **exactly 4 months to the day** since I first pushed `v0.1.0` to GitHub on **August 8** with the deeply eloquent, grammatically unhinged release note *"Initial beta release of first ever pure php runtime doctype typechecker!!"* (yes, two exclamation marks, zero chill). Twelve pages of GitHub releases later, what started as a stubborn weekend experiment has evolved into something I honestly did not expect to move this fast.

First, credit where massive, undeniable credit is due. Just a few days ago, the PHPStan team dropped **PHPStan 2.4.0** to celebrate 10 years of PHPStan, backed by the shiny new **`phpstan/phpdoc-parser` 2.5.0 and 2.6.0** releases. Those releases unleashed features PHP developers have been begging for since the Pleistocene era: generic type aliases, recursive type aliases, function and method scoped aliases, and template-keyed arrays like `class-string-map`.

Naturally, PHPStan verifies all of those glorious new types statically, which is fantastic right up until a feral webhook, a haunted database row, or a creative coworker shoves an associative dumpster fire into your function at runtime. Because PHP itself still regards your PHPDocs with the same quiet contempt a cat has for a closed door.

So I cracked my knuckles, pulled in `phpstan/phpdoc-parser` 2.5.0 and 2.6.0, drank an irresponsible amount of coffee, and wired **all of it straight into TypePHP's runtime engine**. Oh, and while I was already elbow-deep in the internals, I also made the runtime **signficantly faster** again, slicing nearly half of the remaining overhead off my worst-case generics benchmark.

Every code block below runs live in **PHP 8.5 WebAssembly** right inside your browser. Click **Run**, smash **Edit** to break things on purpose, or flip to **Transformed** to stare directly into the abyss of the compiled output.

---

## 1. Generic (Parameterized) Type Aliases (`@phpstan-type Name<T>`)

Before PHPStan 2.4 and `phpstan/phpdoc-parser` 2.5.0/2.6.0, `@phpstan-type` was basically a glorified find-and-replace sticker. If you wanted an `ApiResult` for integers and another `ApiResult` for strings, your options were either copy-pasting the same 4-line array shape seventeen times or giving up and typing `array<string, mixed>` like a coward.

In **TypePHP v0.15.0**, type aliases finally accept their own template parameters at runtime, complete with **upper bounds (`of Bound`)**, **default values**, and **dependent defaults (`TSecond = TFirst`)**:

* `@phpstan-type ApiResult<T> array{ok: true, data: T}|array{ok: false, error: non-empty-string}`
* `@phpstan-type Pair<TFirst, TSecond = TFirst> array{0: TFirst, 1: TSecond}`
* `@psalm-type AnimalSlot<T of Animal> array{resident: T}`
* `@phpstan-type IntPair Pair<positive-int>`

Even better, importing and renaming generic aliases across classes preserves their original declaring scope. So when `TimedEnvelope<T>` references a sibling helper `Envelope<T>`, it keeps expanding automaticaly without forcing every downstream consumer to import your private plumbing.

<TypePHPSnippet title="Generic Type Aliases, Dependent Defaults & Upper Bounds" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\GenericAliases;

abstract class Animal { public function __construct(public string $name) {} }
class Dog extends Animal {}
class Car {}

/**
 * @phpstan-type ApiResult<T> array{ok: true, data: T}|array{ok: false, error: non-empty-string}
 * @phpstan-type Pair<TFirst, TSecond = TFirst> array{0: TFirst, 1: TSecond}
 * @psalm-type AnimalSlot<T of Animal> array{resident: T}
 * @phpstan-type IntPair Pair<positive-int>
 */
class RegistryService
{
    /**
     * @param ApiResult<positive-int> $result
     */
    public function handleResult(array $result): void
    {
        echo $result['ok']
            ? "✓ Result data: {$result['data']}\n"
            : "✓ Error payload: {$result['error']}\n";
    }

    /**
     * @param IntPair $pair
     * @param Pair<non-empty-string, positive-int> $labeled
     */
    public function recordPairs(array $pair, array $labeled): void
    {
        echo "✓ Pairs recorded: [{$pair[0]}, {$pair[1]}] and [{$labeled[0]}, {$labeled[1]}]\n";
    }

    /**
     * @param AnimalSlot<Dog> $slot
     */
    public function boardDog(array $slot): void
    {
        echo "✓ Boarded: {$slot['resident']->name}\n";
    }

    /**
     * Concrete bound check: Car violates `T of Animal`!
     *
     * @param AnimalSlot<Car> $slot
     */
    public function boardInvalid(array $slot): void {}
}

$service = new RegistryService();

// 1. Happy paths
$service->handleResult(['ok' => true, 'data' => 42]);
$service->handleResult(['ok' => false, 'error' => 'Rate limited']);
$service->recordPairs([10, 20], ['score', 99]);
$service->boardDog(['resident' => new Dog('Buddy')]);

echo "\n";

// 2. Parameterized alias failure: -5 violates ApiResult<positive-int>
try {
    $service->handleResult(['ok' => true, 'data' => -5]);
} catch (\TypeError $e) {
    echo "✗ ApiResult<positive-int> failure:\n   " . $e->getMessage() . "\n\n";
}

// 3. Upper bound violation on generic alias
try {
    $service->boardInvalid(['resident' => new Car()]);
} catch (\TypeError $e) {
    echo "✗ Generic alias bound violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## 2. Function, Method & Closure Scoped Type Aliases (with Shadowing)

For years, if you wanted to use `@phpstan-type` on a standalone function, you had to invent a fake dummy class (`final class PleaseJustLetMeHaveATypeAlias {}`) purely to hold a comment. Truly peak software engineering.

Thanks to PHPStan 2.4, that dark era is over, and **TypePHP v0.15.0** enforces scoped aliases right where you actually need them: on **standalone functions**, **class methods**, **closures**, and **anonymous classes**:

* **Full Body Visibility:** An alias declared above a function or method is alive across its `@param`, `@return`, `@param-out`, `@self-out`, `@template` bounds/defaults, inline `@var` tags, nested closures, and inner anonymous classes.
* **Lexical Shadowing:** A method-level `@phpstan-type Status` cleanly shadows a class-level `Status` inside that method and its body, while sibling methods keep using the class-level defintion like nothing happened.

<TypePHPSnippet title="Function & Method Scoped Aliases + Shadowing" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\ScopedAliases;

/**
 * Function-scoped alias visible in @param, @return, inline @var, and inner closures:
 *
 * @phpstan-type ScoreRange int<1, 100>
 * @param ScoreRange $initial
 * @return ScoreRange
 */
function normalizeScore(int $initial): int
{
    /** @var ScoreRange $clamped */
    $clamped = $initial;

    /**
     * @param ScoreRange $x
     * @return ScoreRange
     */
    $verify = static fn (int $x): int => $x;

    return $verify($clamped);
}

/**
 * @phpstan-type Status 'class_draft'|'class_published'
 */
class ArticleWorkflow
{
    /**
     * Shadows the class-level Status for this method and its body!
     *
     * @phpstan-type Status 'archived'|'purged'
     * @param Status $status
     * @return Status
     */
    public function archive(string $status): string
    {
        /** @var Status $localStatus */
        $localStatus = $status;

        return $localStatus;
    }

    /**
     * Sibling method continues using the class-level Status:
     *
     * @param Status $status
     */
    public function publish(string $status): void
    {
        echo "✓ Published with class-level status: {$status}\n";
    }
}

echo "✓ Normalized score: " . normalizeScore(85) . "\n";

$workflow = new ArticleWorkflow();
echo "✓ Archived with shadowed status: " . $workflow->archive('archived') . "\n";
$workflow->publish('class_published');

echo "\n";

try {
    $workflow->archive('class_draft');
} catch (\TypeError $e) {
    echo "✗ Method shadowing check:\n   " . $e->getMessage() . "\n\n";
}

try {
    normalizeScore(150);
} catch (\TypeError $e) {
    echo "✗ Function-scoped alias check:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## 3. Importing Type Aliases from Functions & Methods

Declaring aliases on functions and methods is nice. Actually being able to **import** them from other functions and methods without crying is even nicer.

In v0.15.0, `@phpstan-import-type` and `@psalm-import-type` now resolve directly from **standalone functions** and **class/interface/trait methods**, complete with optional `()` and `as` renaming:

* `@phpstan-import-type MoneyAmount from function defaultPrice`
* `@phpstan-import-type CartItem from self::addItem`
* `@phpstan-import-type BasePayload from parent::accept as LocalPayload`
* `@phpstan-import-type CartItem from CartService::addItem() as ImportedCartItem`

Function imports respect `use function` imports, current namespaces, global fallbacks, and forward references in the same file. Method imports walk parents, interfaces, and aliased traits across seperate files without complaining.

<TypePHPSnippet
  title="Cross-File Imports from Functions & Methods"
  :files="callableImportFiles"
/>

---

## 4. Recursive & Mutually Recursive Type Aliases

JSON documents, navigation menus, ASTs, and category trees all have one infuriating trait in common: they nest inside themselves until the heat death of the universe.

Now TypePHP supports **self-referential** (`JsonValue`), **mutually recursive** (`Category` <-> `Entry`), and **recursive generic** (`TreeNode<T>`) type aliases right out of the box.

Instead of naively unrolling cyclic defintions at parse time until PHP segfaults and takes your terminal with it, I bind lazy cyclic placeholder nodes into the AST and cap runtime traversal depth. Even hostile cyclic PHP array references (`$node['self'] = &$node;`) cannot blow the call stack, and error messages stay short enough for a human being to actually read:

<TypePHPSnippet title="Recursive Generic Type Alias (TreeNode<T>)" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Trees;

/**
 * @phpstan-type TreeNode<T> array{value: T, children: list<TreeNode<T>>}
 */
class TreeValidator
{
    /**
     * @param TreeNode<positive-int> $root
     */
    public function inspect(array $root): void
    {
        echo "✓ Valid tree rooted at node #{$root['value']}\n";
    }
}

$validator = new TreeValidator();

// 1. Valid multi-level recursive tree
$validator->inspect([
    'value' => 1,
    'children' => [
        ['value' => 2, 'children' => [
            ['value' => 3, 'children' => []],
        ]],
    ],
]);

echo "\n";

// 2. Invalid deeply nested node: -99 violates positive-int
try {
    $validator->inspect([
        'value' => 1,
        'children' => [
            ['value' => -99, 'children' => []],
        ],
    ]);
} catch (\TypeError $e) {
    echo "✗ Recursive tree violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

*(Check out the updated [Type Aliases Guide](/docs/supported-types/type-aliases) for full examples of `JsonValue`, mutually recusive aliases, generic alias imports, and cycle guards.)*

---

## 5. Another Major Performance Leap: 6,928 Generics Tests in 5.21 Seconds

Every time I post about pure-PHP runtime type checking, at least three people materialize out of thin air to inform me that *"runtime type checking in userland PHP will always be painfuly slow."*

Cool story. Let's look at actual receipts.

In my [previous performance deep dive](/blog/abandoning-dry-on-the-hot-path), I dragged the brutal, zero-I/O, pure-CPU [`noctud/collection`](https://github.com/noctud/collection) stress suite (**6,928 tests, 12,510 assertions**, wall-to-wall generics, variance, `\WeakMap` reification, closures, and iterables) down from an embarassing **2m 19s** on `v0.14.0` to **25.6s** sequentially (`8.6s` in parallel).

In **v0.15.0**, I went back for blood on the hot path and cut nearly **half of the remaining overhead** compared to `v0.14.6` on the exact same PHP 8.5.12 machine (`'array_validation' => 'hybrid'`):

| Mode (`noctud/collection` · 6,928 tests) | Native PHP | `v0.14.0` (Pre-Memoization) | `v0.14.6` | **`v0.15.0`** | vs. `v0.14.6` | vs. `v0.14.0` | Overhead Eliminated |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sequential (`phpunit`)** | `00:06.554` (`82 MB`) | `02:19.481` (`112 MB`) | `00:23.385` (`134 MB`) | **`00:15.841` (`138 MB`)** | **1.48× faster** | **8.81× faster** | **−93.0%** (`132.9s` → `9.3s`) |
| **Parallel (`paratest -p4`)** | `00:02.001` (`62 MB`) | `01:10.483` (`62 MB`) | `00:09.329` (`62 MB`) | **`00:05.206` (`62 MB`)** | **1.79× faster** | **13.54× faster** | **−95.3%** (`68.5s` → `3.2s`) |

Read that bottom row twice. **6,928 pure-CPU generic collection tests**, enforced live in memory with reified generics, variance, callables, and iterables, now finish in **5.21 seconds** across 4 workers. That is **+3.21 seconds** over completely unchecked native PHP, with memory sitting completly flat at **62.00 MB**.

I am starting to think the "PHP is too slow" crowd just likes complaining more than profiling.

### Sequential (`phpunit`): `02:19.481` → `00:15.841` (8.81x Faster)

**Before (`v0.14.0` · `02:19.481`, `112.00 MB`):**

![noctud/collection sequential PHPUnit run on TypePHP v0.14.0 taking 2 minutes 19 seconds](/blog/abandoning-dry-on-the-hot-path/noctud-sequential-before.png)

**After (`v0.15.0` · `00:15.841`, `138.00 MB`):**

![noctud/collection sequential PHPUnit run on TypePHP v0.15.0 finishing 6,928 tests in 15.84 seconds](/blog/celebrating-v0.15.0-generic-type-aliases-and-12x-faster-generics/noctud-sequential.png)

### Parallel (`paratest -p4`): `01:10.483` → `00:05.206` (13.54x Faster)

**Before (`v0.14.0` · `01:10.483`, `62.00 MB`):**

![noctud/collection parallel ParaTest run on TypePHP v0.14.0 taking 1 minute 10 seconds](/blog/abandoning-dry-on-the-hot-path/noctud-parallel-before.png)

**After (`v0.15.0` · `00:05.206`, `62.00 MB`):**

![noctud/collection parallel ParaTest run on TypePHP v0.15.0 finishing 6,928 tests in 5.21 seconds](/blog/celebrating-v0.15.0-generic-type-aliases-and-12x-faster-generics/noctud-parallel.png)

---

## 6. More Goodies Riding Along with PHPStan 2.4 & Recent Releases

Since PHPStan 2.4 and `phpstan/phpdoc-parser` 2.5.0/2.6.0 opened the floodgates, I also brought several other freshly minted type-system features to runtime life:

* **Dependent Maps & Streams:** [`class-string-map<T of Bound, V>`](/docs/supported-types/arrays-and-shapes#class-string-maps-class-string-map-t-of-bound-v), key-dependent [`array<K of Bound, V>`](/docs/supported-types/arrays-and-shapes#key-dependent-generic-arrays-array-k-of-bound-v), key-dependent unsealed shapes `array{..., ...<K of Bound, V>}`, and key-dependent [`Generator<K of Bound, V>`](/docs/supported-types/iterators-and-generators#key-dependent-streams-generator-k-of-bound-v-traversable-k-of-bound-v). Yes, you can now validate a DI container map where every `Foo::class` key actually has to hold a `Foo` instance, instead of hoping nobody swapped `Mailer::class` for `Cache::class` at 4:55 PM on a Friday.
* **`new<T>` Instantiation Types:** Turns `class-string` templates and constant maps directly into object instance return contracts (see [Function & Static Method Generics](/docs/generics/function-and-static-method-generics#new-t-instantiation-types-literal-class-string-inference)).
* **Float Refinements & `unset()` Pre-Validation:** Support for [`finite-float` and `float<min, max>`](/docs/supported-types/primitives-and-scalars#float-refinements-bounded-ranges) (goodbye rogue `NAN` and `INF`), plus pre-validation on [`unset()` mutations](/docs/core-concepts/inline-variables#pre-validation-on-unset-mutations) that guards required shape keys and sequential lists while eliminating safe `unset($map[$k])` checks at compile time.
* **Diagnostic Debugging (`TYPEPHP_DEBUG=true`):** Opt-in fail-open logging for swallowed internal parser, reflection, or stub exceptions, for those rare moments when you want to know why a haunted DocBlock was silently ignored (see [Configuration](/docs/getting-started/configuration#debug-mode-typephp-debug)).

Huge thanks again to Ondřej Mirtes and the PHPStan contributors for pushing PHP's type grammar forward for an entire decade and maintaining `phpstan/phpdoc-parser`. Static analysis writes the laws, and TypePHP is happily here to kick down the door at runtime and enforce them.

---

## 7. Four Months Later: From `v0.1.0` (Aug 8) to `v0.15.0` (Dec 8)

Looking back at `v0.1.0` four months ago is honestly a little humbling (and mildly terrifying). Back on August 8, TypePHP already had early generics and typed arrays, sure, but most of it was buggy, fragile, and extremly slow. Even all the way up to `v0.14.0`, my stubborn adherance to textbook "clean code" abstractions and lack of proper memoization meant hot paths were still burning milions of function calls per test run.

Four months and **12 pages of GitHub releases** later, here is where a pure-PHP userland library now stands:

| Milestone | August 8 (`v0.1.0`) | December 8 (`v0.15.0`) |
| :--- | :--- | :--- |
| **Type System** | Early generics & typed arrays (buggy, incomplete, and fragile) | Full PHPStan 2.4 parity: battle-tested reified `\WeakMap` generics, variance, in-place `@self-out` typestates, shape composition, conditionals, `class-string-map`, `new<T>`, generic/recursive/scoped type aliases, and cross-callable imports |
| **Optimization Engine** | Strict "clean code" OOP on every hot path, zero memoization, naive runtime wrapping | Compile-time AST check elimination, precompiled monomorphic plans, local `ZEND_MATCH` jump tables, and `WeakMap` memoization caches |
| **Pure-CPU Generics (`noctud/collection`, 6,928 tests)** | Unusable on `v0.1.0`; even `v0.14.0` took `02:19.48` seq / `01:10.48` parallel before hot-path memoization | **`00:15.84` seq (8.81x faster than `v0.14.0`) / `00:05.21` parallel (13.54x faster than `v0.14.0`)** |
| **Real-World Web Apps** | Unproven on real frameworks (early Shopware 6 runs took 3+ hours) | Battle-tested on Shopware 6 (down to minutes) and Laravel (~1.2% overhead on a 430-test Laravel suite) |
| **Tooling & DX** | CLI script runner only | Zero line-drift stack traces, lock-free parallel JSON audit mode, `.stub` overrides, and a full multi-file PHP 8.5 WebAssembly Playground |

Not bad for four months of arguing with AST nodes, profiling `php-spx` flamegraphs at 2 AM, and refusing to accept that PHP developers should have to settle for passive comment lies or wait another decade for native generics.

And I am still not even at `v1.0.0` yet.

---

## Upgrading to v0.15.0

Grab `v0.15.0` via Composer and rebuild your AST cache to get the new speedups right away:

```bash
composer update typephp/typephp
vendor/bin/typephp cache:rebuild
```

Still watching from the sidelines? Drop TypePHP into your test suite in 30 seconds and find out how many of your DocBlocks have been lying to your face:

```bash
composer require --dev typephp/typephp
vendor/bin/typephp config:init
```

Go break the new generic, scoped, and recursive type aliases live in the [Interactive PHP 8.5 Playground](/playground), and come yell at me (or share your benchmarks) on [GitHub](https://github.com/typephp-php/typephp)!
