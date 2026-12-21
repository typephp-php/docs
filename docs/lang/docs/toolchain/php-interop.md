---
title: "PHP & PHPDoc Interop"
description: "Bidirectional interoperability between standard PHPDoc-annotated .php code and .tphp: call @template classes and @phpstan-type aliases with <T> syntax, consume .tphp from .php, and handle strict_types boundaries."
---

<script setup>
const phpToTphpFiles = {
  'index.tphp': `<?php

use App\\Collections\\Box;
use App\\Models\\Product;
use App\\Models\\User;
use App\\Types\\Pricing;
use function App\\firstItem;

// 1. Subclass a standard PSR-4 .php @template class using .tphp syntax
class VipBox extends Box<User> {}

// 2. Import a @phpstan-type alias straight from a standard .php class
import type Money from Pricing;

function charge(Money $amount): void
{
    echo "✓ Imported Money from .php: {$amount['cents']} {$amount['currency']}\\n\\n";
}

// 3. Instantiate a standard .php @template class with <User>
$users = new Box<User>();
$users->add(new User('Alice'));
echo "✓ Standard .php Box<User>: {$users->items[0]->name}\\n";

$vip = new VipBox();
$vip->add(new User('Bob'));
echo "✓ Subclassed VipBox extends Box<User>: {$vip->items[0]->name}\\n";

// 4. Bind a standard .php @template function via <positive-int>
$topScore = firstItem<positive-int>([100, 200]);
echo "✓ Standard .php firstItem<positive-int>(): {$topScore}\\n";

charge(['cents' => 2500, 'currency' => 'USD']);

// 5. TypePHP enforces T = User on the .php Box instance at runtime
echo "Attempting to add Product into .php Box<User>...\\n";
$users->add(new Product('SKU-100'));`,

  'src/Collections/Box.php': `<?php

declare(strict_types=1);

namespace App\\Collections;

/**
 * Standard PSR-4 PHP class using PHPDoc @template (zero .tphp syntax)
 *
 * @template T
 */
class Box
{
    /** @var list<T> */
    public array $items = [];

    /** @param T $item */
    public function add(mixed $item): void
    {
        $this->items[] = $item;
    }
}`,

  'src/Models/User.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class User
{
    public function __construct(public string $name) {}
}`,

  'src/Models/Product.php': `<?php

declare(strict_types=1);

namespace App\\Models;

class Product
{
    public function __construct(public string $sku) {}
}`,

  'src/Types/Pricing.php': `<?php

declare(strict_types=1);

namespace App\\Types;

/**
 * @phpstan-type Money array{cents: positive-int, currency: 'USD'|'EUR'}
 */
class Pricing {}`,

  'src/helpers.php': `<?php

declare(strict_types=1);

namespace App;

/**
 * @template T
 * @param list<T> $items
 * @return T
 */
function firstItem(array $items): mixed
{
    return $items[0];
}`,
}

const tphpToPhpFiles = {
  'index.php': `<?php

declare(strict_types=1);

use App\\Collections\\Repository;
use App\\Models\\Invoice;
use App\\Models\\Order;
use function App\\unwrapFirst;

// 1. Standard .php prebinds .tphp generic class via @var
/** @var Repository<Order> $orders */
$orders = new Repository();
$orders->add(new Order('ORD-100'));
echo "✓ Standard .php Repository<Order>: {$orders->items[0]->id}\\n";

// 2. Standard .php binds .tphp generic function via @template-bind
/** @template-bind <positive-int> */
$firstId = unwrapFirst([42, 99]);
echo "✓ Standard .php unwrapFirst() via @template-bind: {$firstId}\\n\\n";

// 3. Passing Invoice into .tphp Repository<Order> throws TypeError
echo "Attempting to add Invoice into .tphp Repository<Order> from .php...\\n";
$orders->add(new Invoice('INV-200'));`,

  'src/Collections/Repository.tphp': `<?php

namespace App\\Collections;

class Repository<T>
{
    public list<T> $items = [];

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}`,

  'src/Models/Order.tphp': `<?php

namespace App\\Models;

class Order
{
    public function __construct(public non-empty-string $id) {}
}`,

  'src/Models/Invoice.tphp': `<?php

namespace App\\Models;

class Invoice
{
    public function __construct(public non-empty-string $number) {}
}`,

  'src/helpers.tphp': `<?php

namespace App;

function unwrapFirst<T>(non-empty-list<T> $items): T
{
    return $items[0];
}`,
}

const strictBoundaryFiles = {
  'index.tphp': `<?php

use App\\StrictTarget;
use App\\WeakHelper;

// 1. Caller is .tphp (strict_types=1 active): passing '21' to int fails immediately
try {
    echo "✓ Valid strict call to WeakHelper::doubleInt(21): " . WeakHelper::doubleInt(21) . "\\n";
    WeakHelper::doubleInt('21');
} catch (\\TypeError $e) {
    echo "✗ .tphp caller rejected string '21' for int:\\n   " . $e->getMessage() . "\\n\\n";
}

// 2. Caller is weak-typed .php: PHP coerces '42' -> 42 before entering StrictTarget,
//    while TypePHP's positive-int guard still blocks '-5'!
echo "✓ Weak .php caller coerced '42' -> " . WeakHelper::forwardRaw('42') . "\\n\\n";

echo "Calling StrictTarget::acceptPositive('-5') from weak .php file...\\n";
WeakHelper::forwardRaw('-5');`,

  'src/WeakHelper.php': `<?php

// Intentionally omits declare(strict_types=1)

namespace App;

class WeakHelper
{
    public static function doubleInt(int $n): int
    {
        return $n * 2;
    }

    public static function forwardRaw(string $raw): int
    {
        return StrictTarget::acceptPositive($raw);
    }
}`,

  'src/StrictTarget.tphp': `<?php

namespace App;

class StrictTarget
{
    public static function acceptPositive(positive-int $id): int
    {
        return $id;
    }
}`,
}
</script>

# PHP & PHPDoc Interop

You do **not** need to rewrite existing `.php` files or maintain `.d.ts`-style declaration overlays to adopt `.tphp`. Standard `.php` files and `.tphp` files live side by side in the same Composer PSR-4, classmap, and test suite, sharing `typephp/typephp`'s runtime `\WeakMap` engine across every boundary.

## 1. Calling Standard PHPDoc `.php` Code from `.tphp`

If an existing `.php` class, interface, function, or Composer package already uses `@template`, `@phpstan-template`, `@psalm-template`, `@phpstan-type`, or `@psalm-type` docblocks, `.tphp` can apply superset syntax directly on top of it with **zero `.stub` files and zero wrappers**:

| Standard `.php` Declaration | `.tphp` Superset Call / Usage |
| :--- | :--- |
| `/** @template T */ class Box` | `$box = new Box<User>();` |
| `/** @template T */ class Box` | `class VipBox extends Box<User> {}` |
| `/** @template T */ interface Repo` | `class UserRepo implements Repo<User> {}` |
| `/** @template T */ function firstItem(...)` | `$id = firstItem<positive-int>($ids);` |
| `/** @phpstan-type Money array{...} */ class Pricing` | `import type Money from Pricing;` |

<TypePHPSnippet
  title="PHPDoc .php to .tphp Interop (PSR-4)"
  :files="phpToTphpFiles"
/>

## 2. Calling `.tphp` Code from Standard `.php`

Because Phase 1 lowers every `.tphp` file into standard PHP 8.3+ type hints and PHPDoc annotations with exact 1-to-1 line numbers, plain `.php` files consume `.tphp` classes and functions just like ordinary PHP:

* Native scalar, class, and `\Closure` hints are checked directly by PHP.
* Generic `.tphp` classes and functions can be bound from plain `.php` callers using standard `/** @var Repository<Order> */` and `/** @template-bind <positive-int> */` annotations, or via argument inference.

<TypePHPSnippet
  title="Standard .php Consuming .tphp (PSR-4)"
  :files="tphpToPhpFiles"
/>

## 3. `strict_types=1` Across `.php` and `.tphp` Boundaries

Every `.tphp` file automatically enforces `declare(strict_types=1);` (see [Quick Start](/lang/docs/getting-started/quick-start)). In PHP, `strict_types` is **caller-scoped**, which creates two predictable behaviors at mixed boundaries:

1. **`.tphp` calling weak-typed `.php`:** Strict typing applies because the caller is `.tphp`. Passing `'21'` to a weak-typed `.php` function expecting `int` throws a `TypeError` at the call site.
2. **Weak-typed `.php` calling `.tphp`:** PHP's native parameter signature allows weak-mode coercion from `'42'` to `int(42)` because the caller lacks `strict_types=1`. However, TypePHP's extended PHPDoc guards (`positive-int`, shapes, generics) still inspect the incoming value and reject `'-5'` or `0` immediately.

<TypePHPSnippet
  title="strict_types Boundaries Across .tphp and .php"
  :files="strictBoundaryFiles"
/>

## 4. Composer `vendor/` Libraries & `tphp lsp`

* **IDE hover & completion on `.php` vendor packages:** `tphp lsp` (`HoverEnricher` and `CompletionEnricher`) parses userland and `vendor/` `.php` PHPDocs automatically, rendering `.tphp`-style `<T>` signatures on hover and suggesting `import type` aliases from installed Composer packages without converting them.
* **Runtime enforcement scope on `vendor/`:** Your own `.php` files under `src/` or `app/` match `'include'` in `typephp.php` and enforce internal methods and properties immediately. Third-party packages in `vendor/` are excluded by default (`'exclude' => ['vendor/**']`) and follow TypePHP's `vendor_boundary_only` or extension/stub configuration unless opted into `'include'`. See [Vendor Isolation & Path Filtering](/docs/advanced/vendor-and-path-filtering).

## 5. Built-In PHP Symbols & C Extensions

Userland `.php` files already carry PHPDoc comments or reflection signatures that TypePHP reads directly. For **compiled C symbols** with no PHP source files on disk (`ArrayObject`, `SplFixedArray`, `WeakMap`, `array_map`, `usort`, `ext-json`, `ext-pdo`, `ext-redis`), declare standard `.stub` files under `'stubs'` in `typephp.php`:

See [Built-In PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs).

## 6. Gradual File-by-File Adoption Tips

* **Migrate one file at a time:** Keep weak-typing-dependent `.php` files as `.php` until you add explicit casts, and convert domain models, services, and tests (`*Test.tphp`) incrementally.
* **Prefer explicit types when overriding:** Even though TypePHP inherits ancestor contracts across `.php` and `.tphp` files, keeping matching types explicit on subclasses improves readability and IDE clarity (see [Inheritance, Interfaces & Traits](/lang/docs/syntax/inheritance-interfaces-and-traits)).
* **Watch side-by-side `.php` shadowing:** If you compile AOT with `--side-by-side`, remember to run `vendor/bin/tphp clean --side-by-side` before resuming JIT edits in `.tphp` (or stick with the default isolated `'out_dir' => 'dist'`).
* **Production AOT (`require-dev`):** When deploying without `typephp/lang`, run `vendor/bin/tphp build --force --strict` before `composer install --no-dev`; generated `dist/` `.php` files remain 100% compatible with your plain `.php` codebase.
