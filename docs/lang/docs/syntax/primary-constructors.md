---
title: "Primary Constructors"
description: "Declare class constructor parameters, promoted properties, optional semicolon-terminated bodyless classes, and init {} initialization blocks directly in .tphp classes with generics, PHP 8 attributes, extends Parent(...) forwarding, PHP 8.4 hooks, asymmetric visibility, and 1-to-1 line preservation."
---

# Primary Constructors

`.tphp` supports **primary constructors**, letting you declare constructor parameters and promoted properties directly on the `class` header instead of writing boilerplate `public function __construct(...)` methods. When a primary-constructor class has no class body, you can omit the empty `{}` braces and terminate the declaration with `;`. When you need validation, normalization, or derived `readonly` properties, add a single **`init {}`** block inside the class body.

```tphp:line-numbers
<?php

class User(
    public non-empty-string $name,
    public readonly int $age = 0,
);
```

During Phase 1 transpilation, `User` lowers into a standard PHP 8.3+ class with a `public function __construct(...)` method, native promoted properties, and same-line `@param` PHPDoc contracts enforced at runtime by `typephp/typephp`.

## Syntax Overview

| `.tphp` Syntax | Emitted PHP + PHPDoc (Runtime / AOT) |
| :--- | :--- |
| `class User(public string $name);` | `class User { public function __construct(public string $name) {} }` |
| `final class EmptyBox();` | `final class EmptyBox { public function __construct() {} }` |
| `readonly class Money(public positive-int $cents) {}` | `readonly class Money { /** @param positive-int $cents */ public function __construct(public int $cents) {} }` |
| `class Box<covariant T>(public readonly T $value);` | `/** @template-covariant T */ class Box { /** @param T $value */ public function __construct(public readonly mixed $value) {} }` |
| `class Admin(string $name, public string $role) extends User($name);` | `class Admin extends User { public function __construct(string $name, public string $role) { parent::__construct($name); } }` |
| `class Child<T>(T $val) extends Base<T>($val) {}` | `/** @template T @extends Base<T> */ class Child extends Base { /** @param T $val */ public function __construct(mixed $val) { parent::__construct($val); } }` |
| `readonly class Email(non-empty-string $raw) { public string $value; init { $this->value = strtolower(trim($raw)); } }` | `readonly class Email { public string $value; /** @param non-empty-string $raw */ public function __construct(string $raw) { $this->value = strtolower(trim($raw)); } }` |

## Basic Declarations & Generics

Primary constructors work on `class`, `final class`, `abstract class`, `readonly class`, `final readonly class`, and attributed (`#[Attr]`) named class declarations.

When combining a primary constructor with class generics, `<...>` **must appear before** `(...)`:

```tphp:line-numbers
// Valid: generics before primary constructor
class Box<covariant T>(public readonly T $value);

// Forbidden: throws TranspileError (invalid_primary_constructor_order)
class Box(public readonly T $value)<T>;
```

### Semicolon Shorthand (Optional `{}` Braces)

When a named primary-constructor class has no class body (no methods, properties, constants, `type` / `import type` aliases, `init {}`, or comments inside the body), `{}` is optional and you can terminate the declaration with `;`:

```tphp:line-numbers
// Valid: bodyless primary constructor classes using `;` or `{}`
final readonly class Point(public int $x, public int $y);
final class EmptyBox();
class Admin(string $name, public string $role) extends User($name) implements JsonSerializable;
readonly class Tag(public non-empty-string $name) {}

// Invalid: plain empty classes without a primary constructor still require `{}`
class EmptyClass;
```

* **Primary constructor classes only:** `(...)` makes the end of the declaration explicit. Plain classes without a primary constructor (`class EmptyClass;`) are left untouched and remain invalid PHP.
* **Both `;` and `{}` are valid:** Existing classes using `{}` continue to work identically. Use `lang.fmt.primary_constructor_body` if you want the formatter to enforce one style automatically.
* **Non-classes and anonymous classes:** `interface`, `trait`, `enum`, and anonymous classes (`new class(1);`) are not allowed to use this shorthand.
* **No body comments:** If you keep a comment inside the braces (for example, `class Note(public int $id) { /* TODO */ }`), keep `{ ... }`.

<TypePHPSnippet title="PrimaryConstructors.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

readonly class Money(
    public positive-int $cents,
    public 'USD'|'EUR' $currency = 'USD',
);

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

Every parameter in a standalone primary constructor (without `extends Parent(...)` or `init {}`) must declare a visibility modifier (`public`, `protected`, or `private`, including PHP 8.4 asymmetric visibility such as `public private(set)` or shorthand `private(set)`).

Supported parameter features:

* **Rich `.tphp` types:** Refinements (`positive-int`, `non-empty-string`), generics, array shapes, arrow callables (`(T) => R`), and unions/intersections lower natively and emit `@param` tags on the synthesized constructor.
* **Attributes & defaults:** Leading `#[Attributes]` (see [Attributes](#attributes)) and default expressions (including closures, generic `new`, and anonymous classes) work identically to standard `__construct()`.
* **`readonly` and `final`:** Supported when paired with visibility (for example, `public readonly positive-int $id`). Using `readonly` or `final` without visibility throws `unpromoted_primary_constructor_param`.
* **PHP 8.4 property hooks:** Promoted parameters accept inline or multi-line `{ get ... set ... }` hooks, including widened `set(string $value)` parameters.
* **Inheritance variance:** Promoted properties automatically respect ancestor property invariance via `HierarchySymbolScanner`, erasing to `mixed` or stripping native hints when overriding invariant `mixed` or untyped ancestor properties (such as `Model::$fillable`), including on `;`-terminated base classes.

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
);

$account = new Account(1, '  Alice  ');
echo "✓ Account #{$account->id}: {$account->username}\n\n";

echo "Setting whitespace-only username...\n";
$account->username = '   ';
```

</TypePHPSnippet>

## Initialization Block (`init {}`)

Add an **`init { ... }`** block inside a named primary-constructor class when you need initialization logic—such as cross-field invariants, input normalization, derived `readonly` properties (where PHP 8.4 forbids property hooks), or setup after `extends Parent(...)`—without rewriting the class back to `public function __construct(...)`.

* **Named classes with a primary constructor only:** `init {}` is valid only at depth 1 inside a named `class` declaring `(...)`. It is rejected on plain classes without `(...)`, `interface`, `trait`, `enum`, and anonymous classes (`new class { init {} }`).
* **At most one `init {}` block per class:** Declaring two `init {}` blocks throws `duplicate_init_block`, and mixing `init {}` with an explicit `__construct()` throws `duplicate_constructor`.
* **No modifiers or parentheses:** Write bare `init { ... }` (or `init {}` when empty). Modifiers like `public init {}` / `static init {}` and parentheses like `init() {}` throw `invalid_init_block`.
* **Zero-parameter primary constructors:** `class RequestId() { public string $value; init { $this->value = bin2hex(random_bytes(16)); } }` is supported.
* **Full constructor scope:** Inside `init {}`, you have access to `$this` (including instance FCCs like `$this->wrap<string>(...)`), class `<T>` templates, promoted and unpromoted primary constructor parameters, typed locals, `type` / `import type` aliases (hoisted onto the synthesized `__construct` docblock), bare `return;`, and multi-line `fn (...) { ... }` closures auto-capturing primary constructor parameters by value.
* **Docblocks & typed parameter guards:** A PHPDoc block immediately above `init {` is merged onto the synthesized `__construct()` method (and displayed in constructor hovers). Typed primary constructor parameters remain protected against invalid `Box<Other>` reassignments inside `init {}`.
* **Contextual keyword safety:** `init` is treated as an initialization block only at class-member start when followed by `{` (or `(` for the syntax-hint error). Regular members named `init` (`public function init()`, `public const init`, `public int $init`, `$this->init()`) continue to work normally.

<TypePHPSnippet title="PrimaryInit.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

final readonly class Email(
    non-empty-string $raw,
) {
    public non-empty-string $value;
    public non-empty-string $domain;

    /**
     * Normalizes whitespace and validates the @ separator.
     */
    init {
        $normalized = strtolower(trim($raw));
        if (! str_contains($normalized, '@')) {
            throw new InvalidArgumentException("Invalid email: {$raw}");
        }

        $this->value = $normalized;
        $this->domain = explode('@', $normalized, 2)[1];
    }
}

$email = new Email('  ADA@Example.COM  ');
echo "✓ Email: {$email->value} (domain: {$email->domain})\n\n";

echo "Creating Email without @...\n";
new Email('not-an-email');
```

</TypePHPSnippet>

Switch to **Compiled** above to see how `init {` becomes `public function __construct(...) {` in-place, keeping every line inside `init {}` at its exact original line number with zero synthetic helper methods.

## Attributes

PHP 8 attributes (`#[...]`) work across every part of a primary constructor declaration, including stacked attribute groups, named arguments, and multi-line parameter lists:

| Target | Example | Behavior |
| :--- | :--- | :--- |
| **Class declaration** | `#[Attribute] class Label(public string $text);` | Stays attached to the class; generated `@template`, `@extends`, and `@implements` docblocks emit before the attribute group. |
| **Promoted properties** | `class User(#[Column(length: 120)] public non-empty-string $name);` | Preserved verbatim on the synthesized promoted constructor parameter (targeting both parameter and property according to PHP's `Attribute::TARGET_*` flags). |
| **Forwarded unpromoted parameters** | `class ApiClient(#[SensitiveParameter] non-empty-string $secret) extends Base($secret);` | Preserved verbatim when relocated into `public function __construct(...)` alongside `parent::__construct($secret)`. |
| **PHP 8.4 property hooks** | `class User(public string $name { #[MyHookAttr] set(string $v) { ... } });` | Preserved on the hook; generated `@param` docblocks emit before the hook's attribute group. |

<TypePHPSnippet title="PrimaryAttributes.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
class Label(
    public non-empty-string $text,
);

abstract class BaseCredentials(
    protected non-empty-string $secret,
);

class ApiClient(
    #[SensitiveParameter]
    non-empty-string $secret,
    #[Label('Client Name')]
    public non-empty-string $name,
) extends BaseCredentials($secret);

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
* **Combining `extends Parent(...)` with `init {}`:** `parent::__construct(...)` automatically runs **before** the `init {}` body. Calling `parent::__construct(...)` manually inside `init {}` when `extends Parent(...)` is already present throws `duplicate_parent_constructor_call` (nested anonymous classes inside `init {}` are ignored because `parent::` binds to the inner class).
* **Manual `parent::__construct(...)` in `init {}`:** When you need to compute or validate arguments *before* calling the parent constructor, omit `(...)` on `extends Parent` and call `parent::__construct(...)` inside `init {}`.
* **Unpromoted parameters:** Parameters without a visibility modifier (`positive-int $id`) are allowed **only** when `extends Parent(...)` or `init {}` is present, and every unpromoted parameter must be referenced (read, not merely overwritten) inside `extends Parent(...)` or `init {}` (unless dynamic variable access such as `func_get_args()`, `func_get_arg()`, `get_defined_vars()`, `compact()`, `$$var`, or `${$var}` is present).
* **Variadic forwarding:** Unpromoted variadic parameters (`string ...$args`) are allowed when forwarded via `extends Parent(...$args)`. Promoted parameters cannot be variadic.
* **Promoted forwarding:** Promoted parameters (`public string $name`) can also be passed into `extends Parent($name)`.
* **Expressions in parent arguments:** Parent arguments support full `.tphp` expressions, including generic `new`, call-site `<T>`, closures, and multi-line `fn (...) { ... }` blocks capturing primary constructor parameters.
* **Class-body `type` and `import type` aliases:** `Transpiler` pre-scans depth-1 `type` and `import type` declarations inside the class body so primary constructor parameters can use aliases defined in the class body directly. (Classes terminated with `;` have no class body and use file-scope aliases.)

```tphp:line-numbers
// Automatic parent call runs before init {}
final class AdminUser(
    positive-int $id,
    non-empty-string $rawEmail,
    non-empty-string $auditTag,
    public non-empty-string $role,
) extends BaseUser($id, strtolower(trim($rawEmail))) {
    public string $summary;

    init {
        $this->log[] = "admin:{$auditTag}";
        $this->summary = "{$this->email}:{$this->role}";
    }
}

// Omit (...) on extends BaseUser to prepare arguments before parent::__construct()
final class ManualParentUser(
    positive-int $id,
    non-empty-string $rawEmail,
) extends BaseUser {
    init {
        $clean = strtolower(trim($rawEmail));
        parent::__construct($id, $clean);
    }
}
```

<TypePHPSnippet title="PrimaryInheritance.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

abstract class Entity(
    public readonly positive-int $id,
    public non-empty-string $label,
);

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
Use `init {}` for validation, normalization, derived `readonly` properties, or post-parent setup. Declare a standard `__construct()` method inside the class body only when you need a `private`/`protected` constructor (for example, a named-constructor factory or singleton) or a method-level `#[Attribute]` targeting `__construct()` itself.
:::

## Validation Rules & Compile-Time Errors (`TranspileError`)

| Invalid Construct | Error Code | Rule |
| :--- | :--- | :--- |
| `interface Foo(public int $a) {}`, `interface Foo(public int $a);`, `trait`, or `enum` | `invalid_primary_constructor` | Primary constructors are supported only on `class` declarations. |
| `class Foo private (public int $a) {}` | `invalid_primary_constructor_visibility` | Primary constructors are always `public`. Remove visibility before `(` or declare an explicit `__construct()`. |
| `class Foo(public int $a)<T> {}` | `invalid_primary_constructor_order` | Declare generic `<...>` before primary constructor `(...)`: `class Foo<T>(...)`. |
| `class Foo(public int $a)` *(missing `{` or `;`)* | `missing_class_body` | Expected `{` or `;` to open or terminate body of class `'Foo'`. |
| `class Foo(public int $a) { public function __construct() {} }` or mixing `__construct()` with `init {}` | `duplicate_constructor` | Cannot declare `__construct()` alongside a primary constructor. |
| `class Foo(int $a) {}`, `class Foo(int $a);`, or `class Foo(readonly int $a) {}` | `unpromoted_primary_constructor_param` | Every primary constructor parameter must declare visibility (for example, `public`), unless used via `extends Parent(...)` or `init {}`. |
| `class Child(int $a, int $unused) extends Base($a) {}` or unused/write-only in `init {}` | `unused_primary_constructor_param` | Every unpromoted primary constructor parameter must be read inside `extends Parent(...)` or `init {}`. |
| `static`, `abstract`, `var`, `out`, or promoted `...$x` | `invalid_primary_constructor_param` | Disallowed on primary constructor parameters (variadic `...$x` is allowed only on unpromoted forwarded params). |
| `class Foo(int $a) implements Bar($a) {}` | `invalid_implements_constructor_args` | Interfaces cannot receive constructor arguments in `implements`. |
| `class Foo extends Bar($a) {}` *(no primary constructor)* | `invalid_parent_constructor_args` | `extends Parent(...)` forwarding requires a primary constructor on the class. |
| `class Foo { init {} }`, `interface`, `trait`, or `enum` with `init {}` | `init_without_primary_constructor` | `init {}` is allowed only inside a class declaring a primary constructor. |
| `new class { init {} }` or `new class(1) { init {} }` | `init_not_allowed_in_anonymous_class` | `init {}` is allowed only in named classes with a primary constructor. |
| Two or more `init {}` blocks in the same class | `duplicate_init_block` | A class can declare at most one `init {}` block. |
| `public init {}`, `static init {}`, or `init() {}` | `invalid_init_block` | `init {}` cannot have modifiers or parentheses. |
| `class Child(int $id) extends Base($id) { init { parent::__construct($id); } }` | `duplicate_parent_constructor_call` | Cannot call `parent::__construct()` inside `init {}` when `extends Parent(...)` already forwards parent arguments. |
| Unclosed `(` in primary constructor or `extends Parent(` | `unclosed_primary_constructor` / `unclosed_parent_constructor_args` | Balanced parentheses are required. |

::: info Plain Empty Classes & Anonymous Classes
Plain empty classes without a primary constructor (`class Empty;`) are **not** transformed and remain invalid PHP. On anonymous classes (`new class($arg) {}`), parentheses after `class` are standard PHP constructor call arguments rather than a primary constructor declaration, and neither `;` nor `init {}` is allowed.
:::

## How It Compiles & Line-Number Preservation

`Transpiler` picks one of three lowering strategies depending on the class header and whether an `init {}` block is present:

1. **Standalone classes (no `extends`, `implements`, or `init {}`):** Lowered **in-place** in runtime/AOT mode. The opening `(` becomes `{ public function __construct(`, the closing `)` becomes `) {}`, and either the original `{` is removed or the trailing `;` is replaced with ` }` (or `}` if whitespace already precedes it), preserving exact 1-to-1 line numbers and trailing comments before `;`.
2. **Subclasses & interface implementations (with `extends` / `implements`, no `init {}`):** Relocated immediately inside `{` (for `;`-terminated classes, `;` is replaced with `{ ... }`). In runtime/AOT mode, multi-line parameter and parent-argument slices are safely collapsed to one line (converting `//` and `#` comments to `/* ... */` while leaving strings and heredocs verbatim) and balanced with newlines so line numbers stay 1-to-1.
3. **Classes with `init {}`:** Primary constructor `(...)` and optional `extends Parent(...)` are stripped from the class header (balancing newlines) and relocated directly onto `init {`, turning `init` into `public function __construct(...)` and injecting `parent::__construct(...);` right after `{` when `extends Parent(...)` is present. Every line inside the `init {}` body remains at its exact 1-to-1 line number with zero synthetic helper methods.
4. **IDE & static analysis (`lspMode: true`):** Emits cleanly indented multi-line PHPDocs and constructors (either inside `{` or at `init {`). For `;`-terminated classes, both standalone and `extends`/`implements` declarations expand to multi-line PSR-12 `{ ... }` braces matching the class indentation while recording bidirectional `SourceMap` relocations for every relocated parameter and `parent::__construct(...)` argument.

## Tooling & IDE Support

* **Formatter (`tphp fmt`):**
  * Formats single-line and multi-line primary constructors, parameter attributes (`#[...]`), promoted hooks, asymmetric visibility, `extends Parent(...)` clauses, and `;`-terminated declarations (tight spacing before `;`, blank line before following top-level declarations).
  * Optional `lang.fmt.primary_constructor_body` config (`'preserve' | 'semicolon' | 'braces'`, default `'preserve'`):
    * **`'preserve'`:** Keeps `;` and `{}` as written.
    * **`'semicolon'`:** Rewrites whitespace-only `{}` bodies to `;` on named primary-constructor classes (including generics and `extends`/`implements`). Leaves `{ /* comment */ }`, plain `class Empty {}`, anonymous classes, and non-classes untouched, and preserves comments placed between the class header and `{}`.
    * **`'braces'`:** Rewrites `;` terminators to `{}` on named primary-constructor classes (preserving comments before `;`) and then formats braces according to `primary_constructor_brace`.
  * Formats `init {` on the same line (normalizing Allman `init\n{`), collapses empty `init {}`, enforces blank-line separation from neighboring properties/methods, and leaves `public function init()` Allman-braced.
  * `LineWrapper` automatically wraps single-line primary constructor parameter lists (both `{}` and `;`) and long calls inside `init {}` exceeding `max_line_length` (protecting commas inside `#[Attr(a: 1, b: 2)]`) and places `{` on the closing `)` line per PER-CS 3.1.
  * `sort_properties` never reorders promoted constructor properties, and both `sort_properties` and `sort_methods` treat `init {}` as a member barrier while recursively sorting nested anonymous classes inside `init {}`.
* **LSP (`tphp lsp`):**
  * `CompletionEnricher` treats primary constructor parameter lists as type positions, contextually suggests `init` only inside named primary-constructor classes without an existing `init {}` block, exposes class templates and forward-declared aliases inside `init {}`, and suggests primary constructor parameters + `init` locals (without leaking sibling properties) inside multi-line `fn () {}` closures inside `init {}`.
  * `HoverEnricher` synthesizes `__construct()` and promoted property hover signatures (stopping cleanly at `;` without bleeding into following classes) and merges any `init {}` docblock onto the constructor hover without leaking it onto following methods.
  * `GenericArityChecker` indexes promoted primary constructor property types, validates `;`-terminated declarations, typed locals/expressions/aliases inside `init {}`, and tracks both promoted and unpromoted primary constructor parameter types inside `init {}`.
  * `UnusedTemplateChecker` counts primary constructor parameters and `init {}` bodies (typed locals, expressions, aliases) as template usages on both `{}` and `;` classes, flagging unused templates (`class Bad<T>(public int $v);`) while keeping empty `class Marker<T>() {}` / `class Marker<T>();` silent.
  * `TphpStructureChecker` detects shadowed templates and unknown imported aliases inside primary constructor defaults and `init {}` bodies.
* **Static analysis (`tphp check`):** PHPStan and Psalm analyze the lowered `__construct(...)` method (including `readonly` definite-assignment checks) and map diagnostics back to the exact `.tphp` lines and columns.

## Related Documentation

* Generic classes, bounds & variance: [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance)
* Property hooks, asymmetric visibility & override variance: [Properties, Hooks & Constants](/lang/docs/syntax/properties-hooks-and-constants)
* Multi-level inheritance & traits: [Inheritance, Interfaces & Traits](/lang/docs/syntax/inheritance-interfaces-and-traits)
* Full forbidden syntax reference: [Type Lowering & Forbidden Rules](/lang/docs/syntax/type-lowering-and-rules)
