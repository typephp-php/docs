---
title: "Primary Constructors"
description: "Declare class constructor parameters and promoted properties directly in the class header in .tphp with generics, PHP 8 attributes, extends Parent(...) forwarding, PHP 8.4 hooks, asymmetric visibility, and 1-to-1 line preservation."
---

# Primary Constructors

`.tphp` supports **primary constructors**, letting you declare constructor parameters and promoted properties directly on the `class` header instead of writing boilerplate `public function __construct(...)` methods.

```tphp:line-numbers
<?php

class User(
    public non-empty-string $name,
    public readonly int $age = 0,
) {}
```

During Phase 1 transpilation, `User` lowers into a standard PHP 8.3+ class with a `public function __construct(...)` method, native promoted properties, and same-line `@param` PHPDoc contracts enforced at runtime by `typephp/typephp`.

## Syntax Overview

| `.tphp` Syntax | Emitted PHP + PHPDoc (Runtime / AOT) |
| :--- | :--- |
| `class User(public string $name) {}` | `class User { public function __construct(public string $name) {} }` |
| `readonly class Money(public positive-int $cents) {}` | `readonly class Money { /** @param positive-int $cents */ public function __construct(public int $cents) {} }` |
| `class Box<covariant T>(public readonly T $value) {}` | `/** @template-covariant T */ class Box { /** @param T $value */ public function __construct(public readonly mixed $value) {} }` |
| `class Admin(string $name, public string $role) extends User($name) {}` | `class Admin extends User { public function __construct(string $name, public string $role) { parent::__construct($name); } }` |
| `class Child<T>(T $val) extends Base<T>($val) {}` | `/** @template T @extends Base<T> */ class Child extends Base { /** @param T $val */ public function __construct(mixed $val) { parent::__construct($val); } }` |

## Basic Declarations & Generics

Primary constructors work on `class`, `final class`, `abstract class`, `readonly class`, `final readonly class`, and attributed (`#[Attr]`) named class declarations.

When combining a primary constructor with class generics, `<...>` **must appear before** `(...)`:

```tphp:line-numbers
// Valid: generics before primary constructor
class Box<covariant T>(public readonly T $value) {}

// Forbidden: throws TranspileError (invalid_primary_constructor_order)
class Box(public readonly T $value)<T> {}
```

<TypePHPSnippet title="PrimaryConstructors.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

readonly class Money(
    public positive-int $cents,
    public 'USD'|'EUR' $currency = 'USD',
) {}

class Box<covariant T>(
    public readonly T $value,
) {
    public function get(): T
    {
        return $this->value;
    }
}

$price = new Money(2500, 'EUR');
echo "✓ Price: {$price->cents} {$price->currency}\n";

$box = new Box<Money>($price);
echo "✓ Box<" . TypePHP::getGenericType($box) . ">: {$box->get()->cents} {$box->get()->currency}\n\n";

echo "Creating Money with 0 cents...\n";
new Money(0, 'USD');
```

</TypePHPSnippet>

Switch to **Compiled** above to inspect the in-place Phase 1 output with 1-to-1 line numbers.

## Promoted Properties, Modifiers & PHP 8.4 Hooks

Every parameter in a standalone primary constructor (without `extends Parent(...)`) must declare a visibility modifier (`public`, `protected`, or `private`, including PHP 8.4 asymmetric visibility such as `public private(set)` or shorthand `private(set)`).

Supported parameter features:

* **Rich `.tphp` types:** Refinements (`positive-int`, `non-empty-string`), generics, array shapes, arrow callables (`(T) => R`), and unions/intersections lower natively and emit `@param` tags on the synthesized constructor.
* **Attributes & defaults:** Leading `#[Attributes]` (see [Attributes](#attributes)) and default expressions (including closures, generic `new`, and anonymous classes) work identically to standard `__construct()`.
* **`readonly` and `final`:** Supported when paired with visibility (for example, `public readonly positive-int $id`). Using `readonly` or `final` without visibility throws `unpromoted_primary_constructor_param`.
* **PHP 8.4 property hooks:** Promoted parameters accept inline or multi-line `{ get ... set ... }` hooks, including widened `set(string $value)` parameters.
* **Inheritance variance:** Promoted properties automatically respect ancestor property invariance via `HierarchySymbolScanner`, erasing to `mixed` or stripping native hints when overriding invariant `mixed` or untyped ancestor properties (such as `Model::$fillable`).

<TypePHPSnippet title="PrimaryHooks.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

class Account(
    public private(set) positive-int $id,
    public non-empty-string $username {
        set(string $value) {
            $this->username = strtolower(trim($value));
        }
    },
) {}

$account = new Account(1, '  Alice  ');
echo "✓ Account #{$account->id}: {$account->username}\n\n";

echo "Setting whitespace-only username...\n";
$account->username = '   ';
```

</TypePHPSnippet>

## Attributes

PHP 8 attributes (`#[...]`) work across every part of a primary constructor declaration, including stacked attribute groups, named arguments, and multi-line parameter lists:

| Target | Example | Behavior |
| :--- | :--- | :--- |
| **Class declaration** | `#[Attribute] class Label(public string $text) {}` | Stays attached to the class; generated `@template`, `@extends`, and `@implements` docblocks emit before the attribute group. |
| **Promoted properties** | `class User(#[Column(length: 120)] public non-empty-string $name) {}` | Preserved verbatim on the synthesized promoted constructor parameter (targeting both parameter and property according to PHP's `Attribute::TARGET_*` flags). |
| **Forwarded unpromoted parameters** | `class ApiClient(#[SensitiveParameter] non-empty-string $secret) extends Base($secret) {}` | Preserved verbatim when relocated into `public function __construct(...)` alongside `parent::__construct($secret)`. |
| **PHP 8.4 property hooks** | `class User(public string $name { #[MyHookAttr] set(string $v) { ... } }) {}` | Preserved on the hook; generated `@param` docblocks emit before the hook's attribute group. |

<TypePHPSnippet title="PrimaryAttributes.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use Attribute;
use ReflectionClass;
use SensitiveParameter;

#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
class Label(
    public non-empty-string $text,
) {}

abstract class BaseCredentials(
    protected non-empty-string $secret,
) {}

class ApiClient(
    #[SensitiveParameter]
    non-empty-string $secret,
    #[Label('Client Name')]
    public non-empty-string $name,
) extends BaseCredentials($secret) {}

$client = new ApiClient('top-secret', 'Acme');
$ref = new ReflectionClass($client);

$propAttrs = $ref->getProperty('name')->getAttributes(Label::class);
$ctorParams = $ref->getConstructor()?->getParameters() ?? [];
$secretAttrs = $ctorParams[0]->getAttributes(SensitiveParameter::class);

echo "✓ Property attribute: " . $propAttrs[0]->newInstance()->text . "\n";
echo "✓ Forwarded param attribute: " . $secretAttrs[0]->getName() . "\n\n";

echo "Creating ApiClient with empty name...\n";
new ApiClient('top-secret', '');
```

</TypePHPSnippet>

Switch to **Compiled** above to see how `#[Attribute(...)]` stays attached to `class Label` while `#[SensitiveParameter]` and `#[Label('Client Name')]` relocate cleanly into `ApiClient::__construct(...)`.

::: info Attributes Targeting `__construct()` Itself
Placing an attribute directly between the class name and `(` (for example, `class User #[Deprecated] (...) {}`) is not supported. When you need a method-level attribute (`Attribute::TARGET_METHOD`) attached specifically to `__construct()`, declare an explicit `#[Attr] public function __construct(...)` inside the class body.
:::

## Inheritance, `extends Parent(...)` Forwarding & Class-Body Aliases

When a class inherits from a parent or implements interfaces, place `extends` and `implements` after the primary constructor parameter list.

* **Forwarding to `parent::__construct(...)`:** Add parent arguments right after the parent class name (`extends Entity($id, strtoupper($label))`). When the parent is generic, place `<...>` before `(...)` (`extends Base<T>($value)`).
* **Unpromoted parameters:** Parameters without a visibility modifier (`positive-int $id`) are allowed **only** when `extends Parent(...)` is present, and every unpromoted parameter must be referenced inside `extends Parent(...)` (unless the parent argument list uses dynamic variable access such as `func_get_args()`, `func_get_arg()`, `get_defined_vars()`, `compact()`, `$$var`, or `${$var}`).
* **Variadic forwarding:** Unpromoted variadic parameters (`string ...$args`) are allowed when forwarded via `extends Parent(...$args)`. Promoted parameters cannot be variadic.
* **Promoted forwarding:** Promoted parameters (`public string $name`) can also be passed into `extends Parent($name)`.
* **Expressions in parent arguments:** Parent arguments support full `.tphp` expressions, including generic `new`, call-site `<T>`, closures, and multi-line `fn (...) { ... }` blocks capturing primary constructor parameters.
* **Class-body `type` and `import type` aliases:** `Transpiler` pre-scans depth-1 `type` and `import type` declarations inside the class body so primary constructor parameters can use aliases defined in the class body directly.

<TypePHPSnippet title="PrimaryInheritance.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

abstract class Entity(
    public readonly positive-int $id,
    public non-empty-string $label,
) {}

class TaggedEntity(
    positive-int $id,
    non-empty-string $label,
    public TagList $tags = [],
) extends Entity($id, strtoupper($label)) {
    type TagList = list<non-empty-string>;

    public function summary(): string
    {
        return "#{$this->id} {$this->label} [" . implode(', ', $this->tags) . ']';
    }
}

$item = new TaggedEntity(7, 'launch', ['php', 'tphp']);
echo "✓ {$item->summary()}\n\n";

echo "Passing an empty string tag to TaggedEntity...\n";
new TaggedEntity(8, 'bad', ['ok', '']);
```

</TypePHPSnippet>

::: tip When to Use a Traditional `__construct()` Instead
Primary constructors intentionally have no constructor body of their own (beyond optional `parent::__construct(...)` forwarding). If you need custom initialization logic, validation statements, a `private`/`protected` constructor (for example, a named-constructor factory or singleton), or a method-level `#[Attribute]` targeting `__construct()` itself, declare a standard `__construct()` method inside the class body instead.
:::

## Validation Rules & Compile-Time Errors (`TranspileError`)

| Invalid Construct | Error Code | Rule |
| :--- | :--- | :--- |
| `interface Foo(public int $a) {}`, `trait`, or `enum` | `invalid_primary_constructor` | Primary constructors are supported only on `class` declarations. |
| `class Foo private (public int $a) {}` | `invalid_primary_constructor_visibility` | Primary constructors are always `public`. Remove visibility before `(` or declare an explicit `__construct()`. |
| `class Foo(public int $a)<T> {}` | `invalid_primary_constructor_order` | Declare generic `<...>` before primary constructor `(...)`: `class Foo<T>(...)`. |
| `class Foo(public int $a);` or missing `{` | `missing_class_body` | Primary constructor classes require a `{}` body (use `{}`, not `;`). |
| `class Foo(public int $a) { public function __construct() {} }` | `duplicate_constructor` | Cannot declare `__construct()` alongside a primary constructor. |
| `class Foo(int $a) {}` or `class Foo(readonly int $a) {}` | `unpromoted_primary_constructor_param` | Every primary constructor parameter must declare visibility (for example, `public`), unless forwarded via `extends Parent(...)`. |
| `class Child(int $a, int $unused) extends Base($a) {}` | `unused_primary_constructor_param` | Every unpromoted primary constructor parameter must be referenced inside `extends Parent(...)`. |
| `static`, `abstract`, `var`, `out`, or promoted `...$x` | `invalid_primary_constructor_param` | Disallowed on primary constructor parameters (variadic `...$x` is allowed only on unpromoted forwarded params). |
| `class Foo(int $a) implements Bar($a) {}` | `invalid_implements_constructor_args` | Interfaces cannot receive constructor arguments in `implements`. |
| `class Foo extends Bar($a) {}` *(no primary constructor)* | `invalid_parent_constructor_args` | `extends Parent(...)` forwarding requires a primary constructor on the class. |
| Unclosed `(` in primary constructor or `extends Parent(` | `unclosed_primary_constructor` / `unclosed_parent_constructor_args` | Balanced parentheses are required. |

::: info Anonymous Classes
On anonymous classes (`new class($arg) {}`), parentheses after `class` are standard PHP constructor call arguments rather than a primary constructor declaration.
:::

## How It Compiles & Line-Number Preservation

`Transpiler` picks one of two lowering strategies depending on whether the class header has `extends` or `implements`:

1. **Standalone classes (no `extends` / `implements`):** Lowered **in-place** in runtime/AOT mode. The opening `(` becomes `{ public function __construct(`, the closing `)` becomes `) {}`, and the original `{` is removed, preserving exact 1-to-1 line numbers.
2. **Subclasses & interface implementations (with `extends` / `implements`):** Relocated immediately inside `{`. In runtime/AOT mode, multi-line parameter and parent-argument slices are safely collapsed to one line (converting `//` and `#` comments to `/* ... */` while leaving strings and heredocs verbatim) and balanced with newlines so method line numbers in the class body stay 1-to-1.
3. **IDE & static analysis (`lspMode: true`):** Emits cleanly indented multi-line PHPDocs and constructors while recording bidirectional `SourceMap` relocations for every relocated parameter and `parent::__construct(...)` argument.

## Tooling & IDE Support

* **Formatter (`tphp fmt`):** Formats single-line and multi-line primary constructors, parameter attributes (`#[...]`), promoted hooks, asymmetric visibility, and `extends Parent(...)` clauses. `LineWrapper` automatically wraps single-line primary constructor parameter lists exceeding `max_line_length` (protecting commas inside `#[Attr(a: 1, b: 2)]`) and places `{` on the closing `)` line per PER-CS 3.1. `sort_properties` never reorders promoted constructor properties.
* **LSP (`tphp lsp`):**
  * `CompletionEnricher` treats primary constructor parameter lists as type positions for built-in refinements, aliases, templates, and class imports.
  * `HoverEnricher` synthesizes both `__construct()` and promoted property hover signatures (reading parameter descriptions from the class docblock `@param` tags when present).
  * `GenericArityChecker` indexes promoted primary constructor property types so chained calls like `$this->repo->find<User>()` validate accurately.
  * `UnusedTemplateChecker` counts primary constructor parameters as class body content (so `class Box<T>(public T $v) {}` marks `T` used, while `class Box<T>(public int $id) {}` warns on unused `T` and empty `class Marker<T>() {}` stays silent).
* **Static analysis (`tphp check`):** PHPStan and Psalm analyze the relocated multi-line constructor and map diagnostics back to the exact `.tphp` class header line and column.

## Related Documentation

* Generic classes, bounds & variance: [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance)
* Property hooks, asymmetric visibility & override variance: [Properties, Hooks & Constants](/lang/docs/syntax/properties-hooks-and-constants)
* Multi-level inheritance & traits: [Inheritance, Interfaces & Traits](/lang/docs/syntax/inheritance-interfaces-and-traits)
* Full forbidden syntax reference: [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
