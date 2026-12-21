---
title: "Properties, Hooks & Constants"
description: "Type instance, static, readonly, and promoted properties, PHP 8.4 property hooks, widened set parameters, variance erasure, and class/global constants in .tphp."
---

# Properties, Hooks & Constants

`.tphp` lets you write rich types directly on class properties, promoted constructor parameters, PHP 8.4 property hooks, and constants, lowering them to valid PHP 8.2+ (and 8.3+/8.4+) hints paired with `@var` and `@param` PHPDocs.

For runtime enforcement details, see the core [Property Validation & Hooks](/docs/core-concepts/property-validation) and [Constant Contracts](/docs/core-concepts/constant-contracts) guides.

## Syntax Overview

| `.tphp` Declaration | Emitted PHP + PHPDoc |
| :--- | :--- |
| `public list<T> $items = [];` | `/** @var list<T> */ public array $items = [];` |
| `public readonly positive-int $id;` | `/** @var positive-int */ public readonly int $id;` |
| `public function __construct(public list<T> $items = [])` | `/** @param list<T> $items */ public function __construct(public array $items = [])` |
| `public function __construct(public positive-int $age = 1 { set(positive-int $v) { ... } })` | `/** @param positive-int $age */ public function __construct(public int $age = 1 { /** @param positive-int $v */ set(int $v) { ... } })` |
| `public callable(int): void $cb;` *(or union/nullable `callable` alias)* | `/** @var callable(int): void */ public mixed $cb;` |
| `public (int) => void $cb;` | `/** @var \Closure(int): void */ public \Closure $cb;` |
| `public non-empty-string $name { get; set; }` *(interface)* | `/** @var non-empty-string */ public string $name { get; set; }` |
| `public non-empty-string $tag = 'default' { set(string $v) { ... } }` | `/** @var non-empty-string */ public string $tag = 'default' { /** @param string $v */ set(string $v) { ... } }` |
| `public Box<int> $box = new Box<int>(1);` | `/** @var Box<int> */ public Box $box = /** @var Box<int> */ new Box(1);` |
| `public positive-int $val;` *(overriding untyped `public $val;`)* | `/** @var positive-int */ public $val;` |
| `public const positive-int MAX = 100;` *(class constant, PHP 8.3+)* | `/** @var positive-int */ public const int MAX = 100;` |
| `const positive-int LIMIT = 10;` *(global constant)* | `/** @var positive-int */ const LIMIT = 10;` |

::: info Why `callable` Properties Lower to `mixed`
PHP forbids `callable` anywhere in property type declarations. When a property uses `callable(...)`, `pure-callable`, or a union/nullable alias containing `callable`, `.tphp` lowers the native property hint to `mixed` while keeping the full `@var` contract. By contrast, arrow callables like `(int) => void` lower to `\Closure`, which PHP allows natively on properties.
:::

## PHP 8.4 Property Hooks & Asymmetric Visibility

`.tphp` supports the full PHP 8.4 property surface:

* Asymmetric visibility (`public private(set)`, `public protected(set)`)
* Backed defaults with hooks and promoted constructor property hooks
* `&get`, `final set`, arrow `=>`, block `{ ... }`, and shorthand `set { ... }`
* Interface and abstract hooks (`{ get; set; }`, `{ get; }`, `{ set; }`, `{ set(Type $v); }`)
* **Untyped hooked properties** (`public $x { set(positive-int $v) { ... } }`), scanned with `$this` scope, lowering hook parameter types, and emitting `@param` tags

### Widened `set` Hook Propagation

When a refined property defines a plain widened `set` parameter (for example, `non-empty-string $tag` with `set(string $v)` so whitespace can be trimmed before storing):

1. Phase 1 emits `/** @param string $v */` on the `set` hook (including promoted constructor hooks).
2. Phase 2 validates external writes against the `set` hook's own parameter contract (or passes straight through when natively widened without `@param`).
3. Backing-store writes (`$this->tag = ...` directly inside the hook body) and non-assignment expression-body results (`set(...) => expr;`) always enforce the property's strict `@var` contract.

<TypePHPSnippet title="Profile.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Profile
{
    public private(set) positive-int $id = 1;

    public non-empty-string $tag = 'default' {
        set(string $v) {
            $this->tag = trim($v);
        }
    }

    public array{id: positive-int, -1: string, ...<string, string>} $meta = [
        'id' => 1,
        -1 => 'legacy',
    ];
}

$profile = new Profile();
$profile->tag = '  vip  ';
echo "✓ Profile #{$profile->id} tag='{$profile->tag}'\n\n";

echo "Setting whitespace-only tag (trimmed to '' inside set hook)...\n";
$profile->tag = '   ';
```

</TypePHPSnippet>

Notice how `'  vip  '` passes through the widened `set(string $v)` parameter, trims to `'vip'`, and satisfies the backing `non-empty-string` write. Passing `'   '` trims to `''` and is caught at the backing write.

::: warning No Type Aliases Inside Property Hooks
Declaring `type` or `import type` inside a PHP 8.4 property hook body throws a `TranspileError`. Declare aliases on the enclosing class or file instead.
:::

## Property Defaults

Both non-promoted and promoted constructor property defaults are transpiled using the enclosing class's templates and aliases. That includes generic instantiations (`= new Box<int>(1)`), anonymous classes (`= new class extends Box<Dog> {}`), and default closures.

## Property Variance & Override Compatibility

`HierarchySymbolScanner` handles PHP's property invariance rules automatically across same-file (including forward-declared), cross-file, and anonymous classes, covering instance properties, `static` properties, multi-property declarations with initializers, promoted constructor properties, and PHP 8.4 hooks:

* **Covariant `{ get; }` overrides:** Narrowed native hints are preserved (for example, `mixed` to `int`).
* **Invariant `mixed` or template ancestor properties:** Overriding property hints (and their `set(...)` parameter hints) erase to `mixed` while emitting full `@var` and `@param` tags.
* **Untyped ancestor properties:** When overriding an untyped property (`public $untyped;`), the native PHP hint is stripped completely (`/** @var positive-int */ public $untyped;`, or `public $item` on promoted constructor properties with `@param`), matching PHP's rule forbidding native types on subclasses of untyped properties.

<TypePHPSnippet title="PropertyVariance.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class BaseNode
{
    public $untyped = null;
    public mixed $data = null;
}

class StrictNode extends BaseNode
{
    public positive-int $untyped = 1;
    public non-empty-string $data = 'root';
}

$node = new StrictNode();
echo "✓ untyped={$node->untyped}, data={$node->data}\n\n";

echo "Assigning empty string to StrictNode::\$data...\n";
$node->data = '';
```

</TypePHPSnippet>

Click **Compiled** to verify that `StrictNode::$untyped` omits its native hint while `StrictNode::$data` lowers natively to `mixed`, with both keeping their full `@var` contracts.

## Class & Global Constants

* **Class constants (PHP 8.3+ runtime):** Typed class constants lower rich types to native PHP 8.3+ constant hints alongside `@var` (for example, `public const positive-int MAX = 100;` compiles to `/** @var positive-int */ public const int MAX = 100;`). On **PHP 8.2**, PHP itself does not support native type hints on class constants, so use untyped `public const MAX = 100;` with `/** @var positive-int */` if your target runtime is PHP 8.2.
* **Top-level global constants:** Strip native hints (`const positive-int LIMIT = 10;` compiles to `/** @var positive-int */ const LIMIT = 10;`) because PHP forbids native type hints on global `const`.

## Related Documentation

* Runtime property & hook validation: [Class Property Validation & Hooks](/docs/core-concepts/property-validation)
* Runtime constant contracts & PHP 8.5 static closures: [Constant Contracts](/docs/core-concepts/constant-contracts)
* Array shape syntax & rest variants: [Expressions, Locals & Pipes](/lang/docs/syntax/expressions-locals-and-pipes)
