---
title: "Stub Files (Vendor & Native PHP Overrides)"
description: "Override PHPDoc contracts and generic variance in third-party Composer packages and reify built-in PHP classes & functions (ArrayObject, SplStack, array_map, usort) using .stub files."
---

<script setup>
const paramStubFiles = {
  'index.php': `<?php

declare(strict_types=1);

use Acme\\Legacy\\BillingService;

$billing = new BillingService();

$billing->applyDiscount(null);
echo "✓ Null accepted via stubs/BillingService.stub\\n";

$billing->applyDiscount(25);
echo "✓ Positive discount 25 accepted\\n\\n";

echo "Passing invalid negative discount -10...\\n";
$billing->applyDiscount(-10);`,

  'Acme/BillingService.php': `<?php

declare(strict_types=1);

namespace Acme\\Legacy;

class BillingService
{
    /**
     * @param positive-int $discountCode
     */
    public function applyDiscount(?int $discountCode = null): void
    {
    }
}`,

  'stubs/BillingService.stub': `<?php

namespace Acme\\Legacy;

class BillingService
{
    /**
     * @param positive-int|null $discountCode
     */
    public function applyDiscount(?int $discountCode = null): void {}
}`
}

const covariantStubFiles = {
  'index.php': `<?php

declare(strict_types=1);

use Acme\\Collections\\Collection;

abstract class Animal {}
class Dog extends Animal {}
class Car {}

/**
 * @param Collection<Animal> $animals
 */
function inspectAnimals(Collection $animals): void
{
    echo "✓ Accepted covariant collection with " . count($animals->items) . " item(s)\\n";
}

/** @var Collection<Dog> */
$dogs = new Collection([new Dog()]);
inspectAnimals($dogs);

echo "\\nPassing Collection<Car> where Collection<Animal> is expected...\\n";
/** @var Collection<Car> */
$cars = new Collection([new Car()]);
inspectAnimals($cars);`,

  'Acme/Collection.php': `<?php

declare(strict_types=1);

namespace Acme\\Collections;

/**
 * @template T
 */
class Collection
{
    /**
     * @param list<T> $items
     */
    public function __construct(public array $items = []) {}
}`,

  'stubs/Collection.stub': `<?php

namespace Acme\\Collections;

/**
 * @template-covariant T
 */
class Collection
{
}`
}

const aliasStubFiles = {
  'index.php': `<?php

declare(strict_types=1);

use App\\Services\\AppService;

$service = new AppService();

$service->initialize([
    'apiKey' => 'sk_live_987654',
    'retries' => 3,
]);

echo "\\nPassing empty apiKey violating stub-defined VendorConfig...\\n";
$service->initialize([
    'apiKey' => '',
    'retries' => 3,
]);`,

  'Acme/VendorService.php': `<?php

declare(strict_types=1);

namespace Acme\\Package;

class VendorService
{
}`,

  'App/AppService.php': `<?php

declare(strict_types=1);

namespace App\\Services;

use Acme\\Package\\VendorService;

/**
 * @phpstan-import-type VendorConfig from VendorService as AppConfig
 */
class AppService
{
    /**
     * @param AppConfig $config
     */
    public function initialize(array $config): void
    {
        echo "✓ Initialized with {$config['retries']} retries\\n";
    }
}`,

  'stubs/VendorService.stub': `<?php

namespace Acme\\Package;

/**
 * @phpstan-type VendorConfig array{apiKey: non-empty-string, retries: positive-int}
 */
class VendorService
{
}`
}

const magicStubFiles = {
  'index.php': `<?php

declare(strict_types=1);

use Acme\\Package\\DynamicClient;

$client = new DynamicClient();

$client->timeout = 30;
echo "✓ Valid timeout set: {$client->timeout}s\\n";
echo "✓ Valid score: " . $client->calculateScore(50, 'sports') . "\\n\\n";

try {
    $client->timeout = -10;
} catch (\\TypeError $e) {
    echo "✗ Property stub check caught:\\n   " . $e->getMessage() . "\\n\\n";
}

echo "Calling dynamic @method with negative score...\\n";
$client->calculateScore(-5, 'sports');`,

  'Acme/DynamicClient.php': `<?php

declare(strict_types=1);

namespace Acme\\Package;

class DynamicClient
{
    public int $timeout = 10;

    public function __call(string $name, array $arguments): mixed
    {
        return $arguments[0] ?? 0;
    }
}`,

  'stubs/DynamicClient.stub': `<?php

namespace Acme\\Package;

/**
 * @method positive-int calculateScore(positive-int $baseScore, non-empty-string $category)
 */
class DynamicClient
{
    /**
     * @var positive-int
     */
    public int $timeout;
}`
}
</script>

# Stub Files (Third-Party DocBlock Overrides)

TypePHP provides a **Stub System** (mirroring PHPStan and Psalm stub files) that allows you to:
* Override, fix, or augment the DocBlocks of third-party vendor packages **without modifying a single file in `vendor/`**.
* **Reify generics and enforce type contracts on native PHP C classes and functions** (`ArrayObject`, `SplStack`, `SplFixedArray`, `WeakMap`, `array_map`, `usort`, `array_push`) with **zero C extensions and zero FFI**.

---

## What Are Stub Files and Why Do You Need Them?

Third-party libraries in `vendor/` frequently contain incomplete, outdated, or inaccurate DocBlocks:
* A vendor method promises `list<string>`, but the code accepts `null`.
* A third-party generic collection declares an invariant `@template T`, preventing you from using it covariantly (`Collection<Dog>` $\to$ `Collection<Animal>`).
* A vendor class lacks `@param` or `@return` DocBlocks entirely.

Modifying files directly in `vendor/` is dangerous because running `composer update` will overwrite your changes.

**Stub files solve this problem.** A stub file is a clean PHP file containing empty method bodies and corrected DocBlocks. When TypePHP runs, it reads the contracts from your stub files and enforces them at runtime, completely overriding the vendor package's raw DocBlocks.

---

## How Stubs Work at Runtime

```mermaid
flowchart TD
    A["`**ContractParser::parse**
    *('Vendor\\BadService::execute')*`"] --> B{"Check StubManager in RAM"}
    
    B -->|Stub Found| C["`**Use Stub DocBlock**
    *Corrected Contract Applied*`"]
    
    B -->|No Stub Found| D["`**Use Real Reflection**
    *DocBlock read from vendor/*`"]

    style A fill:#3b82f6,color:#fff,stroke-width:0px
    style B fill:#1e293b,color:#e2e8f0,stroke:#3b82f6
    style C fill:#10b981,color:#fff,stroke-width:0px
    style D fill:#f59e0b,color:#fff,stroke-width:0px
```

1. **PHPDoc-Only Extraction**: TypePHP extracts **only the DocBlocks** from the stub file. Method bodies remain empty shells (`public function find(int $id): void {}`), and native parameter/return types in the stub are ignored in favor of the real runtime class reflection.
2. **Any File Extension Supported**: You can name your stub files with `.stub`, `.stub.php`, `.php`, `.stubs`, or any custom extension. Using `.stub` is recommended to prevent IDEs from indexing duplicate class definitions.
3. **O(1) Execution Speed**: Stubs are parsed once during boot/cache warm-up into `StubManager` in static memory, adding zero disk I/O to repeated runtime method calls.

---

## Reusing Existing PHPStan & Psalm Stubs

Because TypePHP's docblock parser natively supports `@phpstan-*` and `@psalm-*` annotations, **you do not need to rewrite stub files from scratch** if your vendor packages or ecosystem extensions already ship with PHPStan or Psalm stubs.

You can point the `'stubs'` array in `typephp.php` directly to existing stub directories in `vendor/`:

```php:line-numbers
return [
    'stubs' => [
        'stubs/**',
        'vendor/phpstan/phpstan-doctrine/stubs/**',
        'vendor/phpstan/phpstan-symfony/stubs/**',
        'vendor/ramsey/collection/stubs/**',
    ],
];
```

### Supported Community Stub Repositories
You can require third-party stub packages via Composer and immediately reference them in `typephp.php`:
* **`phpstan/phpstan-doctrine`**: Corrects Doctrine ORM collections and entity manager return contracts.
* **`phpstan/phpstan-symfony`**: Corrects Symfony container, request, and response contracts.
* **`phpdoc/stubs`**: Community stubs for legacy PHP extensions and packages.

---

## Namespace & File Structure Guidelines

To ensure TypePHP accurately maps your stub overrides to target vendor classes, follow these rules:

### 1. In-File Namespace and Class Name Must Match the Target FQCN
TypePHP indexes stubs using their **Fully Qualified Class Name (FQCN)**:
* If the target class is `Vendor\Billing\BillingService`, the stub file **must** declare `namespace Vendor\Billing;` and `class BillingService`.
* If the namespace is missing or renamed (e.g. `namespace App\Stubs;`), TypePHP will index the stub under the wrong key and will not apply the override.

```php:line-numbers
namespace Vendor\Billing;

class BillingService
{
    /** @param positive-int $id */
    public function find(int $id): void {}
}
```

### 2. File Names and Folder Structures Do NOT Need to Follow PSR-4
Unlike application code, stub files do not have to mirror vendor directory structures on disk:
* Target File: `vendor/vendor-name/package-name/src/Services/BillingService.php`
* Valid Stub File Paths:
  * `stubs/BillingService.stub`
  * `stubs/vendor_fixes.stub.php`
  * `stubs/billing.stub`
  * `stubs/overrides/anything.stubs`

As long as the file is located within a path matched by the `'stubs'` configuration glob in `typephp.php`, TypePHP will load and index it.

### 3. Multiple Namespaces and Classes Can Live in a Single File
You can consolidate multiple vendor overrides into a single stub file by declaring multiple `namespace` blocks:

```php:line-numbers
<?php

namespace Vendor\Auth;

class AuthService
{
    /** @param non-empty-string $token */
    public function verify(string $token): bool {}
}

namespace Vendor\Billing;

class Invoice
{
    /** @var positive-int */
    public int $amount;
}
```

### 4. Method Bodies Must Be Empty Shells
TypePHP only extracts the PHPDoc comments from stubs. Keep method bodies empty (`{}`) and omit unused internal methods to keep stub files clean and maintainable.

---

## Real-World Examples

### 1. Fixing Inaccurate Parameter Contracts in Vendor Packages

Suppose a whitelisted third-party class (`Acme\Legacy\BillingService`) declares an inaccurate `@param positive-int` DocBlock that forbids `null`, even though the underlying method accepts `?int $discountCode = null`.

With `respect_native_nullability => false` (strict DocBlock mode), `stubs/BillingService.stub` overrides the contract with `@param positive-int|null`, allowing `null` while still rejecting invalid negative integers:

::: tip Try the In-Place Challenge
Switch to `stubs/BillingService.stub`, click **Edit**, remove `|null`, and click **Run** to see `applyDiscount(null)` immediately rejected!
:::

<TypePHPSnippet
  title="Stub Override: Fixing Inaccurate @param Contract"
  :files="paramStubFiles"
  :config="{ respectNativeNullability: false }"
/>

---

### 2. Making Third-Party Collections Covariant (`@template-covariant T`)

By default, many third-party collections (like `ramsey/collection` or `doctrine/collections`) declare their template parameter as invariant (`@template T`).

Using `stubs/Collection.stub`, you can mark `Collection` as `@template-covariant T` without editing vendor files, allowing `Collection<Dog>` to satisfy `Collection<Animal>` while still rejecting `Collection<Car>`:

::: tip Try the In-Place Challenge
Switch to `stubs/Collection.stub`, click **Edit**, change `@template-covariant T` back to `@template T`, and click **Run** to see `Collection<Dog>` fail invariance!
:::

<TypePHPSnippet
  title="Stub Override: Making Collections Covariant"
  :files="covariantStubFiles"
/>

---

### 3. Defining and Importing Type Aliases (`@phpstan-type` & `@phpstan-import-type`)

You can attach `@phpstan-type` aliases to un-annotated third-party classes inside a `.stub` file, then import and enforce those schemas inside your application services with `@phpstan-import-type`:

<TypePHPSnippet
  title="Stub Override: Exporting @phpstan-type Aliases"
  :files="aliasStubFiles"
/>

---

### 4. Overriding Property `@var` & Magic `@method` Annotations

If a third-party class lacks property `@var` annotations or exposes dynamic methods through `__call()`, declare `@var` and `@method` contracts in a stub file to enforce them at runtime:

<TypePHPSnippet
  title="Stub Override: Property @var & Magic @method"
  :files="magicStubFiles"
/>

---

## Reifying Native PHP Functions & Classes via Stubs

Stub files are not limited to userland Composer packages and you can also declare `.stub` contracts for **PHP's built-in C classes and functions**:

```php:line-numbers
// stubs/builtins.stub
/**
 * @template T
 */
class SplStack
{
    /** @param T $value */
    public function push(mixed $value): void {}

    /** @return T */
    public function pop(): mixed {}
}

/**
 * @template T
 * @param list<T> &$array
 * @param callable(T, T): int $callback
 * @return true
 */
function usort(array &$array, callable $callback): bool {}
```

Because built-in PHP classes and functions are compiled in C and have no PHP files for `StreamWrapper` to instrument, TypePHP automatically detects `Reflection::isInternal()` on stubbed symbols and wraps matching call sites in your application (preserving `\WeakMap` reification, by-reference mutations, `@extends` userland subclasses, `@template-bind`, and exact line numbers).

* **Native C / Extension Symbols (`isInternal() === true`):** Enforced automatically via call-site wrapping, with zero overhead on unstubbed built-ins.
* **Userland Symbols (`isInternal() === false`):** Enforced via definition-site instrumentation when the target file is matched by `include` in `typephp.php` (even if the function or class is in the global namespace).

::: tip Full Native Reification Guide & Live Playgrounds
See [Reifying Built-In PHP Classes & Functions](/docs/generics/native-php-reification) for interactive examples of `ArrayObject`, `ArrayIterator`, `SplFixedArray`, `WeakMap`, userland `@extends` subclasses, `array_map`, `usort`, and `array_push`.
:::

