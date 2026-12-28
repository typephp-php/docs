---
title: "Native PHP, C Extensions & Stub Reification"
description: "Reify generics and enforce type contracts on PHP's built-in C classes (ArrayObject, SplFixedArray, WeakMap), native functions (array_map, usort), and C extensions (ext-json, ext-pdo, ext-redis) directly from .tphp using .stub files."
---

<script setup>
const splReificationFiles = {
  'index.tphp': `<?php

use App\\Collections\\DogArrayObject;
use App\\Models\\Car;
use App\\Models\\Dog;
use TypePHP\\TypePHP;

// 1. Reify built-in SPL C class ArrayObject<string, Dog> directly from .tphp
$dogs = new ArrayObject<string, Dog>(['leader' => new Dog('Rex', 5)]);
$dogs->offsetSet('rookie', new Dog('Ada', 2));
$types = TypePHP::getGenericTypes($dogs);
echo "✓ Reified ArrayObject<{$types['TKey']}, {$types['TValue']}>\\n";

// 2. Cloning preserves WeakMap generic bindings on internal C objects
$cloned = clone $dogs;
echo "✓ Cloned ArrayObject preserved TValue = " . TypePHP::getGenericType($cloned, 'TValue') . "\\n";

// 3. Static factory on internal C class stamps SplFixedArray<Dog> in WeakMap
$fixed = SplFixedArray::fromArray([new Dog('Rex', 5), new Dog('Ada', 2)]);
echo "✓ SplFixedArray::fromArray(): SplFixedArray<" . TypePHP::getGenericType($fixed) . ">\\n";

// 4. .tphp subclass inherits C methods & @extends ArrayObject<string, Dog>
$vip = new DogArrayObject();
$vip->offsetSet('champ', new Dog('Max', 4));
echo "✓ DogArrayObject accepted Dog\\n\\n";

// 5. Upper-bound enforcement on built-in WeakMap<TKey of object, TValue>
try {
    $badMap = new WeakMap<int, string>();
} catch (\\TypeError $e) {
    echo "✗ WeakMap rejected non-object key bound:\\n   " . $e->getMessage() . "\\n\\n";
}

echo "Attempting to write Car into cloned ArrayObject<string, Dog>...\\n";
$cloned->offsetSet('intruder', new Car());`,

  'src/Models/Dog.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class Dog
{
    public function __construct(public string $name, public int $age = 1) {}
}`,

  'src/Models/Car.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class Car {}`,

  'src/Collections/DogArrayObject.tphp': `<?php

namespace App\\Collections;

use App\\Models\\Dog;

class DogArrayObject extends \\ArrayObject<string, Dog> {}`,

  'stubs/builtins.stub': `<?php

/**
 * @template TKey of array-key
 * @template TValue
 */
class ArrayObject
{
    /** @param array<TKey, TValue>|object $array */
    public function __construct(array|object $array = [], int $flags = 0, string $iteratorClass = ArrayIterator::class) {}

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

const builtinFnFiles = {
  'index.tphp': `<?php

use App\\Models\\Car;
use App\\Models\\Dog;

// 1. Bidirectional inference on native array_map()
$names = array_map(
    fn (Dog $d): string => $d->name,
    ['first' => new Dog('Apollo', 3), 'second' => new Dog('Luna', 2)]
);
echo "✓ array_map() dog names: " . implode(', ', $names) . "\\n";

// 2. Explicit .tphp call-site type binding on native array_map()
try {
    array_map<string, int, positive-int>(
        fn (int $n): int => $n - 10,
        ['score' => 5]
    );
} catch (\\TypeError $e) {
    echo "✗ array_map<string, int, positive-int>() rejected -5:\\n   " . $e->getMessage() . "\\n\\n";
}

// 3. By-reference native C functions: usort() and array_push()
$dogs = [new Dog('Zoe', 5), new Dog('Ada', 2)];
usort($dogs, fn (Dog $a, Dog $b): int => $a->age <=> $b->age);
echo "✓ usort() sorted by age: {$dogs[0]->name}, {$dogs[1]->name}\\n";

array_push($dogs, new Dog('Max', 4));
echo "✓ array_push() count: " . count($dogs) . "\\n\\n";

echo "Attempting to array_push() a Car into list<Dog>...\\n";
array_push($dogs, new Car());`,

  'src/Models/Dog.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class Dog
{
    public function __construct(public string $name, public int $age = 1) {}
}`,

  'src/Models/Car.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class Car {}`,

  'stubs/functions.stub': `<?php

/**
 * @template TKey of array-key
 * @template TValue
 * @template TReturn
 * @param (callable(TValue): TReturn)|null $callback
 * @param array<TKey, TValue> $array
 * @return array<TKey, TReturn>
 */
function array_map(?callable $callback, array $array, array ...$arrays): array {}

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

const cExtensionFiles = {
  'index.tphp': `<?php

// 1. Enforce C extension function (ext-json) with .tphp superset syntax
$user = json_decode<array{id: positive-int, role: 'admin'|'user'}>(
    '{"id": 7, "role": "admin"}',
    true
);
echo "✓ ext-json json_decode(): #{$user['id']} ({$user['role']})\\n";

// 2. Enforce C extension classes (ext-pdo + ext-pdo_sqlite) via stubbed PDO & PDOStatement
$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec('CREATE TABLE users (id INTEGER, username TEXT, role TEXT)');
$pdo->exec("INSERT INTO users VALUES (1, 'Alice', 'admin')");
$pdo->exec("INSERT INTO users VALUES (-10, '', 'superadmin')");

PDOStatement<array{id: positive-int, username: non-empty-string, role: 'admin'|'member'}> $stmt = $pdo->query(
    'SELECT id, username, role FROM users ORDER BY id DESC',
    PDO::FETCH_ASSOC
);

// Row 1 satisfies TRow cleanly
$row1 = $stmt->fetch();
echo "✓ ext-pdo row 1: #{$row1['id']} {$row1['username']} ({$row1['role']})\\n\\n";

// Row 2 (id=-10, username='', role='superadmin') is caught right at PDOStatement::fetch()!
echo "Fetching corrupted row 2 from SQLite via stubbed PDOStatement::fetch()...\\n";
$row2 = $stmt->fetch();`,

  'stubs/extensions.stub': `<?php

class PDO
{
    /** @param non-empty-string $statement */
    public function exec(string $statement): int|false {}

    /** @param non-empty-string $query */
    public function query(string $query, ?int $fetchMode = null, mixed ...$fetchModeArgs): PDOStatement|false {}
}

/**
 * @template TRow of array<string, mixed> = array<string, mixed>
 */
class PDOStatement
{
    /** @return TRow|false */
    public function fetch(int $mode = PDO::FETCH_DEFAULT, int $cursorOrientation = PDO::FETCH_ORI_NEXT, int $cursorOffset = 0): mixed {}
}

/**
 * @template T = mixed
 * @param non-empty-string $json
 * @return T
 */
function json_decode(string $json, ?bool $associative = null, int $depth = 512, int $flags = 0): mixed {}`
}
</script>

# Native PHP, C Extensions & Stub Reification

PHP's built-in SPL/Core symbols (`ArrayObject`, `SplFixedArray`, `WeakMap`, `array_map`, `usort`) and loaded C extensions (`ext-json`, `ext-pdo`, `ext-redis`, `ext-imagick`, etc.) live in compiled C inside the Zend Engine rather than `.php` files on disk.

Because `typephp/lang` compiles `.tphp` syntax directly onto `typephp/typephp`, registering standard `.stub` files in `typephp.php` lets you **enforce refined types and reify generics on native PHP classes, functions, and C extensions directly from `.tphp`** with zero custom C extensions and zero FFI.

## How It Works Across Phase 1 & Phase 2

1. **In `.tphp` (Phase 1):** You write ordinary superset syntax (`new ArrayObject<string, Dog>(...)`, `class DogArrayObject extends \ArrayObject<string, Dog>`, `json_decode<array{...}>(...)`, `PDOStatement<array{...}> $stmt = ...`). `Transpiler` emits `@var`, `@extends`, and `@template-bind` annotations with 1-to-1 line numbers.
2. **At Runtime (Phase 2):** `StubManager` detects `Reflection::isInternal() === true` on stubbed built-in or C-extension symbols. `ContractVisitor` wraps **only** matching call sites in your `.tphp` / `.php` code, binds generic state in `\WeakMap`, and guards inputs, returns, and by-reference mutations on the fly.
3. **Zero Overhead on Unstubbed C Calls:** Any built-in or extension call you do not declare in a `.stub` file emits zero wrapper code and runs untouched at native C speed.

::: tip Core Architecture Details
For deep internals on how `beginInternalStubByRefFunction()`, `IteratorProxy`, `Reflection::isInternal()`, and parameter alignment work under the hood, see [Reifying Built-In PHP Classes & Functions](/docs/generics/native-php-reification).
:::

## Configuration (`typephp.php` & Extensions)

Add your `.stub` globs under top-level `'stubs'` in `typephp.php` (you can also reuse community PHPStan/Psalm stubs, or ship stubs from an [Extension](/lang/docs/toolchain/extensions)):

```php:line-numbers
<?php

declare(strict_types=1);

return [
    'include' => ['src/**', 'tests/**'],
    'exclude' => ['vendor/**'],

    'stubs' => [
        'stubs/**',
    ],

    'lang' => [
        'paths' => ['src/**'],
        'out_dir' => 'dist',
    ],
];
```

## 1. Reifying Built-In PHP & SPL Classes

Stubbing internal classes such as `ArrayObject`, `ArrayIterator`, `SplStack`, `SplFixedArray`, and `WeakMap` enables full `.tphp` generic instantiation, subclassing (`extends \ArrayObject<string, Dog>`), static factories, `clone` preservation, and upper-bound checks:

<TypePHPSnippet
  title="Built-In SPL Classes: ArrayObject, SplFixedArray & WeakMap"
  :files="splReificationFiles"
/>

## 2. Enforcing Native PHP Functions & By-Reference Calls

Declaring stubs for built-in PHP functions activates both bidirectional callback inference and explicit `.tphp` call-site bindings (`array_map<string, int, positive-int>(...)`), while by-reference C functions (`usort`, `array_push`, `sort`) preserve direct variable mutation in place:

<TypePHPSnippet
  title="Native Functions: array_map, usort & array_push"
  :files="builtinFnFiles"
/>

## 3. Enforcing Loaded PHP C Extensions (`ext-json`, `ext-pdo`, `ext-redis`, ...)

Every PHP C extension registers its symbols as internal C classes and functions (`Reflection::isInternal() === true`). That means you can attach `.stub` contracts to `ext-json`, `ext-pdo`, `ext-redis`, `ext-curl`, `ext-mysqli`, or any custom company C extension in the exact same way:

<TypePHPSnippet
  title="C Extensions: ext-json (json_decode) & ext-pdo (SQLite)"
  :files="cExtensionFiles"
/>

## Notes & Current Tooling Scope

* **Global userland functions vs. C symbols:** Call-site wrapping applies strictly to internal C symbols (`isInternal() === true`). Global userland functions (such as framework helpers) are enforced at definition time when their source file matches `'include'` in `typephp.php`.
* **By-reference generic FCC limitation:** Calling a by-reference built-in with a generic first-class callable (`usort<Dog>(...)`) is not supported because FCC lowering forwards via `...$__tphpArgs`. Call by-reference built-ins directly as shown above.
* **LSP & IDE status (`tphp lsp`):** `GenericArityChecker` intentionally skips internal PHP/SPL/extension symbols (`Reflection::isInternal() === true`) so you never get false-positive arity warnings on stubbed built-ins, while consulting `StubManager::getClassDoc()` for non-internal `vendor/` classes made generic via `.stub` files. Note that `HoverEnricher` currently enriches userland and `vendor/` `.php`/`.tphp` files and does not parse `.stub` files for hover previews yet.
