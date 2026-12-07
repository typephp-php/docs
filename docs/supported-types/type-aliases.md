---
title: "Type Aliases (@phpstan-type & @psalm-type)"
description: "Define class, function, method, generic (@phpstan-type Pair<T, U = T>), and recursive type aliases, and import them from classes, functions, or methods at runtime."
---

# Type Aliases

TypePHP supports declaring local, parameterized (generic), and recursive type aliases (`@phpstan-type` / `@psalm-type`) on classes, interfaces, traits, enums, standalone functions, class methods, and closures, as well as importing them from classes, functions, or methods (`@phpstan-import-type` / `@psalm-import-type`). This allows you to centralize and reuse complex array shapes, unions, and generic structures across your application.

> **Tooling Compatibility:** Both PHPStan syntax (`@phpstan-type`, `@phpstan-import-type`) and Psalm syntax (`@psalm-type`, `@psalm-import-type`) are parsed identically and enforced at runtime.

---

## How Type Aliases Work

When you declare or import a type alias:
1. **AST Pre-Substitution:** During reflection and file analysis, `DocblockExtractor` and `DocblockParser` expand plain, generic (`Alias<T>`), and recursive aliases into their underlying concrete TypeNodes.
2. **$O(1)$ Static Caching:** The resolved contract is memoized in static memory. Subsequent function calls execute at native speed with zero alias re-parsing overhead.
3. **Recursive Resolution:** Type aliases can reference other aliases, compose shapes, and form multi-hop import chains across classes, functions, and methods.

---

## Lexical Scope Isolation (Non-Global Rule)

In strict accordance with the PHPStan and Psalm type system specifications, **type aliases are strictly scoped to the declaration where they are defined**:

* An alias declared on `ClassA` is **only visible inside `ClassA`**, and an alias declared on a function or method is **only visible inside that function or method** (including its parameters, return type, inline `@var` tags, closures, and anonymous classes).
* Type aliases **do NOT leak into the global namespace** or into other classes in the same file.
* If a standalone function or another class attempts to reference `UserShape` without importing it, TypePHP will not recognize it as an alias. Instead, TypePHP treats `UserShape` as a nominal class name (looking for an actual `class UserShape {}`), causing validation to fail.

To consume an alias outside its declaring class, function, or method, consumers **must explicitly import it** via `@phpstan-import-type`:

<TypePHPSnippet title="Lexical Scope Isolation & Non-Global Behavior" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Demo;

/**
 * 1. UserShape is declared strictly inside the scope of AccountManager!
 *
 * @phpstan-type UserShape array{id: positive-int, name: non-empty-string}
 */
class AccountManager
{
    /**
     * @param UserShape $user
     */
    public function register(array $user): void
    {
        echo "✓ Registered within declaring class: {$user['name']} (#{$user['id']})\n";
    }
}

/**
 * 2. Another class that forgets to import UserShape:
 */
class ExternalService
{
    /**
     * Inactive alias! UserShape was not imported via @phpstan-import-type.
     * TypePHP treats 'UserShape' as a class name (App\Demo\UserShape), NOT the alias!
     *
     * @param UserShape $user
     */
    public function process(array $user): void
    {
        echo "Processing...\n";
    }
}

$manager = new AccountManager();
$external = new ExternalService();

// 1. Inside declaring class: UserShape is active and enforced!
$manager->register(['id' => 10, 'name' => 'Alice']);

echo "\n";

// 2. Outside declaring class without import:
// Passing an array fails because TypePHP looks for an instance of class UserShape!
try {
    $external->process(['id' => 10, 'name' => 'Alice']);
} catch (\TypeError $e) {
    echo "✗ Un-imported alias failure:\n   " . $e->getMessage() . "\n";
    echo "  (TypePHP expected an instance of Global UserShape Class because the alias was not imported)\n";
}
```

</TypePHPSnippet>

---

## Local Type Aliases (`@phpstan-type` / `@psalm-type`)

Declare a local type alias above a class or interface definition using `@phpstan-type` or `@psalm-type`. Once declared, you can reference the alias in any parameter, return, property, or `@var` docblock within that class:

<TypePHPSnippet title="Local Type Aliases (@phpstan-type & @psalm-type)" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Services;

/**
 * Local Type Aliases:
 *
 * @phpstan-type UserShape array{id: positive-int, username: non-empty-string, role: 'admin'|'editor'|'viewer'}
 * @psalm-type UserStatus 'active'|'pending'|'archived'
 */
class UserService
{
    /**
     * @param UserShape $user
     * @param UserStatus $status
     */
    public function updateUser(array $user, string $status): void
    {
        echo "✓ Updated user #{$user['id']} ({$user['username']}) with status '{$status}'\n";
    }
}

$service = new UserService();

// 1. Happy Path: Valid payload matching UserShape and UserStatus
$service->updateUser(
    ['id' => 10, 'username' => 'Alice', 'role' => 'admin'],
    'active'
);

echo "\n";

// 2. Shape Failure: Negative integer violates positive-int inside UserShape
try {
    $service->updateUser(
        ['id' => -5, 'username' => 'Alice', 'role' => 'admin'],
        'active'
    );
} catch (\TypeError $e) {
    echo "✗ UserShape contract violation:\n   " . $e->getMessage() . "\n\n";
}

// 3. Status Failure: 'suspended' violates literal union in UserStatus
try {
    $service->updateUser(
        ['id' => 10, 'username' => 'Alice', 'role' => 'admin'],
        'suspended'
    );
} catch (\TypeError $e) {
    echo "✗ UserStatus contract violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Function & Method Scoped Type Aliases

In addition to class-level declarations, you can declare `@phpstan-type` / `@psalm-type` and `@phpstan-import-type` / `@psalm-import-type` directly above **standalone functions**, **class methods**, and **closures** (matching PHPStan 2.3+ and Psalm):

* **Full Body Visibility:** A function or method alias is active across its own PHPDoc (`@param`, `@return`, `@param-out`, `@self-out`, `@template` bounds and defaults) as well as inside its body on inline `@var` annotations, nested closures or arrow functions, and anonymous classes.
* **Shadowing Precedence:** An alias declared or imported on a method shadows a class-level alias of the same name for that method and its body, while sibling methods continue using the class-level alias. Nested closures and anonymous classes inherit enclosing function or method aliases and can shadow them with their own `@phpstan-type` declarations.
* **Template Integration:** Function and method aliases can reference class or method `@template` parameters, and `@template` bounds or defaults on the same function or method can reference the alias (`@template T of LocalBox = LocalBox`).

<TypePHPSnippet title="Function & Method Scoped Type Aliases & Shadowing" default-view="source">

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
 * Class-level Status is 'class_draft'|'class_published'
 *
 * @phpstan-type Status 'class_draft'|'class_published'
 */
class ArticleWorkflow
{
    /**
     * Method-level @phpstan-type shadows the class-level Status for this method and its body!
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
     * Sibling method still uses the class-level Status!
     *
     * @param Status $status
     */
    public function publish(string $status): void
    {
        echo "✓ Published with class-level status: {$status}\n";
    }
}

// 1. Valid function-scoped alias call
echo "✓ Normalized score: " . normalizeScore(85) . "\n";

// 2. Method-level alias shadows class-level alias, while sibling keeps class-level alias
$workflow = new ArticleWorkflow();
echo "✓ Archived with method-shadowed status: " . $workflow->archive('archived') . "\n";
$workflow->publish('class_published');

echo "\n";

// 3. Passing class-level literal 'class_draft' into archive() fails because method shadowed Status!
try {
    $workflow->archive('class_draft');
} catch (\TypeError $e) {
    echo "✗ Method shadowing check:\n   " . $e->getMessage() . "\n\n";
}

// 4. Function-scoped alias rejects 150 (outside int<1, 100>)
try {
    normalizeScore(150);
} catch (\TypeError $e) {
    echo "✗ Function-scoped alias check:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Imported Type Aliases (`@phpstan-import-type` / `@psalm-import-type`)

To share type aliases across multiple classes, declare your schemas in a central definition class (e.g. `GlobalTypes` or a domain model) and import them into other classes using `@phpstan-import-type` or `@psalm-import-type`:

<TypePHPSnippet title="Imported Type Aliases (@phpstan-import-type)" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Types;

/**
 * Central schema registry
 *
 * @phpstan-type SharedUserShape array{id: positive-int, email: non-empty-string}
 * @psalm-type SharedRole 'admin'|'user'
 */
class GlobalTypes {}

namespace App\Api;

use App\Types\GlobalTypes;

/**
 * Import shared schemas from GlobalTypes
 *
 * @phpstan-import-type SharedUserShape from GlobalTypes
 * @psalm-import-type SharedRole from GlobalTypes
 */
class UserApi
{
    /**
     * @param SharedUserShape $user
     * @param SharedRole $role
     */
    public function saveUser(array $user, string $role): void
    {
        echo "✓ Saved {$role} user #{$user['id']}: {$user['email']}\n";
    }
}

$api = new UserApi();

// 1. Happy Path: Matches both imported schemas
$api->saveUser(['id' => 42, 'email' => 'alice@example.com'], 'admin');

echo "\n";

// 2. Failure: Empty string violates non-empty-string in SharedUserShape
try {
    $api->saveUser(['id' => 42, 'email' => ''], 'admin');
} catch (\TypeError $e) {
    echo "✗ Imported SharedUserShape violation:\n   " . $e->getMessage() . "\n\n";
}

// 3. Failure: 'manager' is not allowed in SharedRole union
try {
    $api->saveUser(['id' => 42, 'email' => 'alice@example.com'], 'manager');
} catch (\TypeError $e) {
    echo "✗ Imported SharedRole violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Importing Type Aliases from Functions & Methods

Beyond importing from classes, TypePHP allows importing type aliases directly from **standalone functions** (`from function ...`) and **class, interface, trait, or enum methods** (`from Class::method`), with optional `()` parentheses and `as` renaming:

| Import Source | Supported Syntax Examples |
| :--- | :--- |
| **Standalone Function** | `@phpstan-import-type Money from function defaultPrice`<br>`@phpstan-import-type Money from function \App\Helpers\defaultPrice() as LocalMoney` |
| **Class / Interface / Trait Method** | `@phpstan-import-type CartItem from CartService::addItem`<br>`@phpstan-import-type CartItem from CartService::addItem() as ImportedCartItem` |
| **Relative Method (`self` / `parent`)** | `@phpstan-import-type CartItem from self::addItem`<br>`@phpstan-import-type BasePayload from parent::accept as LocalPayload` |

Function imports respect `use function` imports (including `use function ... as alias`), current namespace resolution, global function fallback, and forward references to functions declared later in the same file. Method imports resolve across inherited parent methods, interfaces, and aliased trait methods (`use Trait { oldMethod as newMethod; }`).

<TypePHPSnippet title="Importing Type Aliases from Functions & Methods" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\CallableImports;

/**
 * Standalone function declaring a reusable type alias:
 *
 * @phpstan-type MoneyAmount array{cents: positive-int, currency: 'USD'|'EUR'}
 * @return MoneyAmount
 */
function defaultPrice(): array
{
    return ['cents' => 1000, 'currency' => 'USD'];
}

class CartService
{
    /**
     * Method importing MoneyAmount from defaultPrice() and declaring CartItem:
     *
     * @phpstan-import-type MoneyAmount from function defaultPrice
     * @phpstan-type CartItem array{sku: non-empty-string, price: MoneyAmount}
     * @param CartItem $item
     */
    public function addItem(array $item): void
    {
        echo "✓ Added {$item['sku']} ({$item['price']['cents']} {$item['price']['currency']})\n";
    }

    /**
     * Sibling method importing CartItem from self::addItem:
     *
     * @phpstan-import-type CartItem from self::addItem
     * @param list<CartItem> $items
     */
    public function checkout(array $items): void
    {
        foreach ($items as $item) {
            $this->addItem($item);
        }
    }
}

/**
 * External function importing CartItem directly from CartService::addItem():
 *
 * @phpstan-import-type CartItem from CartService::addItem() as ImportedCartItem
 * @param ImportedCartItem $item
 */
function previewCartItem(array $item): void
{
    echo "✓ Previewed item: {$item['sku']}\n";
}

$cart = new CartService();
$validItem = [
    'sku' => 'BOOK-01',
    'price' => ['cents' => 2500, 'currency' => 'USD'],
];

// 1. Valid calls across function import, self::method import, and Class::method() import
$cart->checkout([$validItem]);
previewCartItem($validItem);

echo "\n";

// 2. Invalid nested price cents (-500 violates MoneyAmount imported from function defaultPrice)
try {
    previewCartItem([
        'sku' => 'BOOK-01',
        'price' => ['cents' => -500, 'currency' => 'USD'],
    ]);
} catch (\TypeError $e) {
    echo "✗ Cross-callable import violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Importing with Local Renaming (`as`)

Use the `as` keyword to rename an imported type alias locally. This is useful for avoiding naming collisions or adopting a naming convention that fits the consumer class:

<TypePHPSnippet title="Importing with Renaming (as)" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Definitions;

/**
 * @phpstan-type ConfigShape array{apiKey: non-empty-string, timeout: int<1, 60>}
 */
class ServiceDefinitions {}

namespace App\Services;

use App\Definitions\ServiceDefinitions;

/**
 * Renaming imported ConfigShape to LocalConfig to fit class terminology
 *
 * @phpstan-import-type ConfigShape from ServiceDefinitions as LocalConfig
 */
class PaymentGateway
{
    /**
     * @param LocalConfig $config
     */
    public function initialize(array $config): void
    {
        echo "✓ Initialized gateway with timeout: {$config['timeout']}s\n";
    }
}

$gateway = new PaymentGateway();

// 1. Happy Path
$gateway->initialize(['apiKey' => 'sec_live_987654', 'timeout' => 30]);

echo "\n";

// 2. Failure: Timeout 120 exceeds int<1, 60> bound in LocalConfig
try {
    $gateway->initialize(['apiKey' => 'sec_live_987654', 'timeout' => 120]);
} catch (\TypeError $e) {
    echo "✗ Renamed alias (LocalConfig) violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Naming Collisions (When `as` is Omitted)

If a class defines a local `@phpstan-type Status` AND imports a type alias with the exact same name (`@phpstan-import-type Status from RemoteService`) **without using the `as` keyword**:

1. **Resolution Priority (Local Overwrites / Blocks Import):** Local `@phpstan-type` definitions are registered first. Any unaliased import sharing the same name is **silently skipped and discarded**.
2. **The Danger:** If you intended to consume the remote definition, your methods will continue enforcing the local definition instead, causing valid remote values to be rejected with a `TypeError`.
3. **The Solution:** Always rename imported aliases using the `as` keyword (e.g. `as RemoteStatus`) whenever names collide.

<TypePHPSnippet title="Naming Collisions: Local Definition Takes Priority" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Remote;

/**
 * Remote service defines Status as 'open'|'closed'
 *
 * @phpstan-type Status 'open'|'closed'
 */
class RemoteService {}

namespace App\Local;

use App\Remote\RemoteService;

/**
 * LocalOrderService defines local Status as 'active'|'pending',
 * AND imports Status from RemoteService without the 'as' keyword!
 *
 * @phpstan-type Status 'active'|'pending'
 * @phpstan-import-type Status from RemoteService
 */
class LocalOrderService
{
    /**
     * Because 'as' was omitted, the LOCAL definition ('active'|'pending')
     * takes precedence and BLOCKS the imported definition!
     *
     * @param Status $status
     */
    public function updateStatus(string $status): void
    {
        echo "✓ Accepted status: '{$status}'\n";
    }
}

$service = new LocalOrderService();

// 1. The local definition ('active'|'pending') is what remains active:
$service->updateStatus('active');

echo "\n";

// 2. Passing 'open' (from the unaliased import) FAILS because the local definition won:
try {
    echo "Attempting to pass remote status 'open'...\n";
    $service->updateStatus('open');
} catch (\TypeError $e) {
    echo "✗ Collision: Local definition took precedence over unaliased import:\n   " . $e->getMessage() . "\n";
    echo "  (Fix: Use '@phpstan-import-type Status from RemoteService as RemoteStatus' to import safely!)\n";
}
```

</TypePHPSnippet>

---

## Chained Type Alias Imports (Multi-Level Resolution)

TypePHP recursively resolves multi-level type alias import chains down to the root definition across any number of classes:

* **Level 1 (`CoreTypes`):** Defines `@phpstan-type Identifiable array{id: positive-int}`.
* **Level 2 (`MidService`):** Imports `@phpstan-import-type Identifiable from CoreTypes`.
* **Level 3 (`ClientService`):** Imports `@phpstan-import-type Identifiable from MidService as ClientEntity`.

When `ClientService` validates `$payload` against `ClientEntity`, TypePHP automatically traverses the 3-class import chain back to `CoreTypes` in static RAM and enforces `array{id: positive-int}`:

<TypePHPSnippet title="Chained Multi-Level Alias Imports" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Core;

/**
 * Level 1: Root definition
 *
 * @phpstan-type Identifiable array{id: positive-int}
 */
class CoreTypes {}

namespace App\Domain;

use App\Core\CoreTypes;

/**
 * Level 2: Intermediary class importing from CoreTypes
 *
 * @phpstan-import-type Identifiable from CoreTypes
 */
class MidService {}

namespace App\Client;

use App\Domain\MidService;

/**
 * Level 3: Consumer importing from MidService and renaming
 *
 * @phpstan-import-type Identifiable from MidService as ClientEntity
 */
class ClientService
{
    /**
     * @param ClientEntity $entity
     */
    public function process(array $entity): void
    {
        echo "✓ Successfully processed entity #{$entity['id']}\n";
    }
}

$client = new ClientService();

// 1. Happy Path: Resolves 3 levels down to array{id: positive-int}
$client->process(['id' => 100]);

echo "\n";

// 2. Failure: Negative integer violates root definition in CoreTypes
try {
    $client->process(['id' => -5]);
} catch (\TypeError $e) {
    echo "✗ Chained import resolution failure:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Composing Type Aliases with Shapes & Intersections

You can compose multiple imported or local type aliases using intersections (`&`) to construct unified domain schemas:

<TypePHPSnippet title="Composing Type Aliases via Intersections" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Models;

/**
 * @phpstan-type HasId       array{id: positive-int}
 * @phpstan-type HasAudit    array{created_at: non-empty-string}
 * @phpstan-type HasTags     array{tags: list<non-empty-string>}
 * @phpstan-type FullArticle HasId & HasAudit & HasTags
 */
class ArticleRepository
{
    /**
     * @param FullArticle $article
     */
    public function save(array $article): void
    {
        echo "✓ Saved Article #{$article['id']} with " . count($article['tags']) . " tag(s)\n";
    }
}

$repo = new ArticleRepository();

// 1. Valid: Satisfies all 3 composed type aliases
$repo->save([
    'id' => 101,
    'created_at' => '2026-10-27',
    'tags' => ['php', 'typephp', 'runtime'],
]);

echo "\n";

// 2. Failure: Missing 'tags' from HasTags alias
try {
    $repo->save([
        'id' => 101,
        'created_at' => '2026-10-27',
    ]);
} catch (\TypeError $e) {
    echo "✗ Missing key from composed alias:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Generic (Parameterized) Type Aliases (`@phpstan-type Name<T>`)

Type aliases can declare their own template parameters, turning reusable shapes and unions into parameterized type factories:

```php:line-numbers
/**
 * @phpstan-type ApiResult<T> array{ok: true, data: T}|array{ok: false, error: non-empty-string}
 * @phpstan-type Pair<TFirst, TSecond = TFirst> array{0: TFirst, 1: TSecond}
 * @psalm-type AnimalSlot<T of Animal> array{resident: T}
 * @phpstan-type IntPair Pair<positive-int>
 */
```

### Supported Generic Alias Capabilities

* **Multiple Template Parameters:** Parameterize an alias with any number of placeholders (`@phpstan-type Entry<K, V> array{key: K, value: V}`).
* **Default & Dependent Defaults (`= Default`):** Trailing parameters can omit arguments and fall back to defaults, including defaults referencing earlier alias parameters (for example, `Pair<TFirst, TSecond = TFirst>` expands `Pair<positive-int>` to `array{0: positive-int, 1: positive-int}`).
* **Upper Bounds (`of Bound`):** Concrete type arguments passed to a generic alias are checked against `of Bound` (e.g. `AnimalSlot<Car>` is rejected when `T of Animal`), while outer method/class `@template` parameters remain deferred for runtime inference.
* **Composition with Plain Aliases:** Plain aliases can instantiate generic aliases directly (`@phpstan-type IntPair Pair<positive-int>`).

<TypePHPSnippet title="Generic Type Aliases, Defaults & Upper Bounds" default-view="source">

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
     * Invalid concrete type argument: Car violates `T of Animal`!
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

// 2. Failure on parameterized ApiResult<positive-int>
try {
    $service->handleResult(['ok' => true, 'data' => -5]);
} catch (\TypeError $e) {
    echo "✗ ApiResult<positive-int> failure:\n   " . $e->getMessage() . "\n\n";
}

// 3. Failure on generic alias upper bound (Car does not satisfy T of Animal)
try {
    $service->boardInvalid(['resident' => new Car()]);
} catch (\TypeError $e) {
    echo "✗ Generic alias bound violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Importing & Renaming Generic Type Aliases

Generic aliases can be imported across classes with `@phpstan-import-type` / `@psalm-import-type` and renamed with `as`. TypePHP preserves the declaring scope of imported generic aliases so nested references to sibling helper aliases continue expanding automatically, even when the importing class never imported those helper aliases directly:

<TypePHPSnippet title="Importing & Renaming Generic Type Aliases" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Shared;

/**
 * @phpstan-type Envelope<T> array{status: 'ok', payload: T}
 * @phpstan-type TimedEnvelope<T> array{timestamp: positive-int, envelope: Envelope<T>}
 */
class ResponseTypes {}

namespace App\Controllers;

use App\Shared\ResponseTypes;

/**
 * Imports only TimedEnvelope as ApiEnvelope; sibling helper Envelope<T> resolves automatically!
 *
 * @phpstan-import-type TimedEnvelope from ResponseTypes as ApiEnvelope
 */
class MetricsController
{
    /**
     * @param ApiEnvelope<list<positive-int>> $response
     */
    public function emit(array $response): void
    {
        echo "✓ Emitted " . count($response['envelope']['payload']) . " metric(s) at {$response['timestamp']}\n";
    }
}

$controller = new MetricsController();

// 1. Valid nested generic alias payload
$controller->emit([
    'timestamp' => 1700000000,
    'envelope' => ['status' => 'ok', 'payload' => [10, 20, 30]],
]);

echo "\n";

// 2. Invalid nested item: -5 violates list<positive-int> inside imported Envelope<T>
try {
    $controller->emit([
        'timestamp' => 1700000000,
        'envelope' => ['status' => 'ok', 'payload' => [10, -5]],
    ]);
} catch (\TypeError $e) {
    echo "✗ Imported generic alias violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

---

## Recursive & Mutually Recursive Type Aliases

TypePHP supports **self-referential**, **mutually recursive**, and **recursive generic** type aliases. Instead of unrolling recursive definitions infinitely at parse time, TypePHP binds cyclic placeholder nodes (`typephp_recursive_alias`) inside the AST and evaluates them lazily as it traverses nested runtime values.

### Plain Self-Referential Aliases (`JsonValue`)

Use self-referential aliases to validate arbitrarily nested recursive payloads such as JSON documents, configuration trees, or nested menus:

<TypePHPSnippet title="Self-Referential Recursive Alias (JsonValue)" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Json;

/**
 * @phpstan-type JsonValue int|float|string|bool|null|array<array-key, JsonValue>
 */
class JsonValidator
{
    /**
     * @param JsonValue $payload
     */
    public function validate(mixed $payload): void
    {
        echo "✓ Valid JSON value\n";
    }
}

$validator = new JsonValidator();

// 1. Valid arbitrarily nested JSON structure
$validator->validate([
    'user' => [
        'id' => 1,
        'tags' => ['php', 'typephp'],
        'meta' => ['active' => true, 'note' => null],
    ],
]);

echo "\n";

// 2. Invalid deeply nested object inside recursive JsonValue
try {
    $validator->validate([
        'user' => [
            'invalid' => new \stdClass(),
        ],
    ]);
} catch (\TypeError $e) {
    echo "✗ Recursive JsonValue violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

### Mutually Recursive Aliases (`Category` & `Entry`)

Two or more aliases on the same class can reference each other in a cycle. TypePHP links both sides of the cycle and reports exact nested key breadcrumbs on failure:

<TypePHPSnippet title="Mutually Recursive Type Aliases" default-view="source">

```php:line-numbers
<?php

declare(strict_types=1);

namespace App\Catalog;

/**
 * @phpstan-type Category array{name: non-empty-string, items: list<Entry>}
 * @phpstan-type Entry array{title: non-empty-string, subcategory?: Category}
 */
class CatalogValidator
{
    /**
     * @param Category $category
     */
    public function register(array $category): void
    {
        echo "✓ Registered category '{$category['name']}'\n";
    }
}

$catalog = new CatalogValidator();

// 1. Valid mutually recursive structure (Category -> Entry -> Category -> Entry)
$catalog->register([
    'name' => 'Languages',
    'items' => [
        [
            'title' => 'PHP',
            'subcategory' => [
                'name' => 'Tooling',
                'items' => [
                    ['title' => 'TypePHP'],
                ],
            ],
        ],
    ],
]);

echo "\n";

// 2. Invalid nested subcategory name (empty string violates non-empty-string)
try {
    $catalog->register([
        'name' => 'Languages',
        'items' => [
            [
                'title' => 'PHP',
                'subcategory' => [
                    'name' => '',
                    'items' => [],
                ],
            ],
        ],
    ]);
} catch (\TypeError $e) {
    echo "✗ Mutually recursive alias violation:\n   " . $e->getMessage() . "\n";
}
```

</TypePHPSnippet>

### Recursive Generic Aliases (`TreeNode<T>`)

Generic type aliases can also reference themselves recursively with their template parameters (for example, typed trees or recursive AST nodes):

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

// 2. Invalid deeply nested node: -99 violates positive-int at level 2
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

::: info Cycle Safety & Recursion Guards
* **Readable Diagnostics:** Cyclic placeholders retain their alias name, so error messages display compact types like `array<array-key, JsonValue>` instead of infinitely expanded strings.
* **Bounded Runtime Depth:** `TypeValidatorRegistry` caps recursive alias traversal depth (128 levels) and depth hits (32) so cyclic PHP array references (such as `$node['self'] = &$node;`) or extremely deep trees never trigger a stack overflow.
* **Generic Expansion & Direct Cycle Safety:** Non-converging generic expansions (such as `Wrap<T>` expanding into `Wrap<list<T>>`) are bounded cleanly, and degenerate direct cycles (`@phpstan-type Loop Loop`) safely degrade to `mixed`.
* **Imports & Outer Templates:** Recursive aliases work across `@phpstan-import-type` imports and inside generic classes or methods without losing their recursive bindings during template substitution.
:::