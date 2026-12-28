---
title: "Type Aliases & Imports (type / import type)"
description: "Declare declaration-scoped, file-scoped, generic, and recursive type aliases in .tphp and import them from classes, functions, or methods."
---

<script setup>
const callableImportFiles = {
  'index.tphp': `<?php

use function App\\Pricing\\defaultPrice;

import type MoneyAmount from function defaultPrice;

function formatTotal(MoneyAmount $amount): string
{
    return "{$amount['cents']} {$amount['currency']}";
}

class CartService
{
    import type MoneyAmount from function defaultPrice;
    type CartItem = array{sku: non-empty-string, price: MoneyAmount};

    public function addItem(CartItem $item): void
    {
        echo "✓ Added {$item['sku']} (" . formatTotal($item['price']) . ")\\n";
    }
}

$cart = new CartService();
$cart->addItem([
    'sku' => 'BOOK-01',
    'price' => defaultPrice(),
]);

echo "\\nPassing negative cents...\\n";
$cart->addItem([
    'sku' => 'BOOK-01',
    'price' => ['cents' => -500, 'currency' => 'USD'],
]);`,

  'src/Pricing/helpers.tphp': `<?php

namespace App\\Pricing;

type MoneyAmount = array{cents: positive-int, currency: 'USD'|'EUR'};

function defaultPrice(): MoneyAmount
{
    return ['cents' => 1000, 'currency' => 'USD'];
}`,
}
</script>

# Type Aliases & Imports (`type` / `import type`)

`.tphp` brings TypeScript-style `type` and `import type` declarations to PHP, hoisting them cleanly to `@phpstan-type` and `@phpstan-import-type` tags while keeping exact 1-to-1 line numbers.

For runtime evaluation of plain, generic, and recursive aliases, see the core [Type Aliases](/docs/supported-types/type-aliases) guide.

## Syntax Overview

| `.tphp` Declaration | Emitted PHPDoc (on Enclosing / Referencing Header) |
| :--- | :--- |
| `type UserId = positive-int;` | `@phpstan-type UserId positive-int` |
| `type Pair<T, U = T> = array{0: T, 1: U};` | `@phpstan-type Pair<T, U = T> array{0: T, 1: U}` |
| `import type VendorCfg from VendorService;` | `@phpstan-import-type VendorCfg from VendorService` |
| `import type VendorCfg as AppCfg from VendorService;` | `@phpstan-import-type VendorCfg from VendorService as AppCfg` |
| `import type { A, B as C } from Source;` | `@phpstan-import-type A from Source @phpstan-import-type B from Source as C` |
| `import type Row from function buildRow;` | `@phpstan-import-type Row from function buildRow` |
| `import type Out from Pipeline::run;` | `@phpstan-import-type Out from Pipeline::run` |

Multi-line alias bodies (such as multi-line `array{ ... }` shapes) collapse internal newlines outside quoted string literals before hoisting, and their original lines inside the body become blank lines so source line numbers stay unchanged.

## Declaration-Scoped Aliases

You can declare `type` and `import type` inside any:

* `class`, `interface`, `trait`, or `enum`
* standalone `function` or class `method`
* classic `function (...) { ... }` closure
* multi-line auto-capturing `fn (...) { ... }` closure

Forward-chained aliases inside a declaration are resolved via **fixed-point prescanning**, so a class's [primary constructor](/lang/docs/syntax/primary-constructors) or a function/method signature can reference and lower aliases declared inside its own body.

```tphp:line-numbers
class OrderService
{
    type Money = array{cents: positive-int, currency: 'USD'|'EUR'};
    type LineItem = array{sku: non-empty-string, price: Money};

    public function add(LineItem $item): void
    {
        // Money and LineItem are hoisted onto OrderService automatically
    }
}
```

::: warning Forbidden Inside Property Hooks
`type` and `import type` cannot be declared inside PHP 8.4 property hooks. Declare them on the enclosing class or at file/namespace scope instead.
:::

## File- & Namespace-Scoped Top-Level Aliases

Top-level aliases work at both file scope and namespace scope, and stay strictly isolated across braced `namespace A { ... } namespace B { ... }` blocks. Forward references and transitive dependencies are resolved via fixed-point prescanning.

::: tip Keep Declaration Bodies Clean
Place `type` and `import type` above standalone functions and classes at file or namespace scope for clean bodies, and reserve in-body `type` declarations inside methods for method-specific shadowing or closures.
:::

### On-Demand Hoisting

When top-level aliases are referenced by a class, anonymous class, function, closure, or arrow function, `.tphp` hoists **only the aliases actually referenced** (plus their transitive dependencies) onto that declaration's docblock:

* Unreferenced top-level aliases produce **zero docblock bloat**.
* A declaration-local alias with the same name cleanly shadows the file-level alias.

### Bare Top-Level Script Statements

Non-recursive, non-generic local file-level aliases used in bare top-level statements (`UserId $id = 42;`, `StringOrInt[] $list = ...;`, `?StringOrInt $m = null;`, `new Box<UserRow>(...)`, `emptyBox<UserId>();`, or global `const`) are expanded inline into their resolved PHPDoc RHS. Top-level unions and intersections are automatically parenthesized when preceded by `?` or followed by `[]` or `&`.

<TypePHPSnippet title="Aliases.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

type UserId = positive-int;
type Unused = string; // Never hoisted!

class UserService
{
    type Pair<T, U = T> = array{0: T, 1: U};

    public function register(UserId $id, Pair<non-empty-string> $names): void
    {
        echo "✓ Registered #{$id}: {$names[0]} {$names[1]}\n";
    }
}

UserId $adminId = 1;
$service = new UserService();
$service->register($adminId, ['Alice', 'Chen']);

echo "\nPassing negative UserId into register()...\n";
$service->register(-5, ['Bob', 'Lee']);
```

</TypePHPSnippet>

Switch to **Compiled** to verify that `Unused` is completely omitted while `UserId` is hoisted onto `UserService` and expanded inline on `$adminId`.

::: warning Top-Level Statement Restriction
**Imported**, **generic**, and **recursive** file-level aliases cannot be used in bare top-level script statements (because bare statements have no declaration header for `@phpstan-type` / `@phpstan-import-type` hoisting). Attempting to do so throws a `TranspileError`. Use them inside a class, function, or closure instead.
:::

## Importing from Functions & Methods

`import type` works across classes, standalone functions (`from function ...`), and methods (`from Class::method`, `from self::method`, `from parent::method`), with grouped imports and `as` renaming:

<TypePHPSnippet title="CallableImports.tphp" :files="callableImportFiles" />

## Recursive Type Aliases

`type` aliases can reference themselves directly (or mutually across two aliases) for trees, menus, and JSON payloads, including generic recursive structures:

<TypePHPSnippet title="RecursiveAlias.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class TreeValidator
{
    type TreeNode<T> = array{value: T, children: list<TreeNode<T>>};

    public function inspect(TreeNode<positive-int> $root): void
    {
        echo "✓ Valid tree rooted at node #{$root['value']}\n";
    }
}

$validator = new TreeValidator();
$validator->inspect([
    'value' => 1,
    'children' => [
        ['value' => 2, 'children' => [
            ['value' => 3, 'children' => []],
        ]],
    ],
]);

echo "\nPassing negative nested node -99...\n";
$validator->inspect([
    'value' => 1,
    'children' => [
        ['value' => -99, 'children' => []],
    ],
]);
```

</TypePHPSnippet>

::: info Productive Recursion vs. Degenerate Direct Cycles
Self-referential and mutually recursive aliases wrapped in a type constructor (`array<array-key, JsonValue>`, `list<Entry>`, `array{next: ?Node}`, `NestedArr[]`, `(Handler) => void`, `Closure(CallableRec): CallableRec`) are fully supported. Degenerate cycles with **no** wrapping constructor (`type Loop = Loop;`, `type A = ?B|int; type B = (A);`, or aliases referencing such a cycle directly) throw a `TranspileError` (`cyclic_type_alias`) instead of silently degrading to `mixed`.
:::

## Validation Rules & Known Limitations

`Transpiler` rejects invalid alias declarations immediately with a `TranspileError`:

* Alias names and generic alias template names cannot shadow PHP keywords or built-in types (for example, `type int = ...;` or `type Bad = echo;`).
* Standalone wildcard `*` is forbidden as an alias RHS (`*` is valid only inside generic type arguments).
* `$this` is forbidden in aliases outside a class or non-static instance method/closure scope.
* `type` / `import type` are forbidden inside property hooks.
* Duplicate `type` or `import type` local names declared in the same scope throw `TranspileError` (`duplicate_type_alias`). Cross-scope shadowing remains allowed.
* Degenerate unguarded cyclic aliases (`type Loop = Loop;`, `type A = B; type B = A;`) throw `TranspileError` (`cyclic_type_alias`).
* Prefixing `export` before a type alias (`export type Foo = ...;`) throws `TranspileError` (`export_type_not_supported`); `.tphp` aliases are automatically importable via `import type`.
* Generic `type` aliases forbid declaration-site variance (`covariant`, `contravariant`, `+`, `-`, `in`, `out`, throwing `invalid_template_variance`) and require `of` for upper bounds (rejecting `:`, `extends`, and `as` with `invalid_template_bound`).

Keep these design limitations in mind:

* **Not runtime classes:** Aliases compile to PHPDoc `@phpstan-type` / `@phpstan-import-type` annotations, not PHP classes. Expressions like `new UserId()`, `UserId::class`, or `$x instanceof UserId` will fail at runtime.
* **Depth-1 body placement:** Declaration-scoped `type` and `import type` statements are hoisted only when placed at direct depth 1 of a file, namespace, classlike, function, method, or closure body (do not nest them inside `if { ... }` blocks).
* **Native lowering for `import type`:** Because Phase 1 transpiles each file independently without cross-file alias parsing, `import type` aliases lower natively to `mixed` on parameter, return, and property hints while keeping full `@phpstan-import-type` contracts for TypePHP Phase 2 and static analyzers. (When `typephp/typephp` is uninstalled in `require-dev` production builds, imported alias slots rely on `mixed` natively unless the alias is declared locally in the same scope.)

## IDE Support

In VS Code and PhpStorm via `tphp lsp`, `CompletionEnricher` resolves exported aliases from your project, open buffers, and `vendor/` packages (both with and without `from Source;`), auto-inserts `import type Alias from Source;` when you pick an unimported alias at a usage site, and suppresses false-positive `unknown_class` diagnostics for in-scope aliases. `TphpStructureChecker` also warns (`unknown_imported_type_alias`) when `import type Missing from Source;` references an alias not exported by a resolvable target (including re-exports and inherited parents/traits). See [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors).
