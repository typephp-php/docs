---
title: "Type Lowering & Forbidden Rules"
description: "Complete NativeTypeLowerer mapping table for PHP 8.3+ output, instanceof semantics, and all forbidden .tphp constructs that throw TranspileError."
---

# Type Lowering & Forbidden Rules

This page is the reference for how `NativeTypeLowerer` translates `.tphp` types into valid PHP 8.3+ native hints, and which invalid constructs `Transpiler` rejects at Phase 1 with `TypePHP\Lang\Exception\TranspileError` (extending `\ParseError`).

## Native PHP 8.3+ Type Lowering (`NativeTypeLowerer`)

Every `.tphp` type keeps its full precision inside emitted PHPDoc tags while lowering to the tightest legal PHP 8.3+ native hint:

| `.tphp` Type | Native PHP Hint |
| :--- | :--- |
| `int`, `integer`, `positive-int`, `negative-int`, `non-negative-int`, `non-positive-int`, `non-zero-int`, `unsigned-int`, `int<...>`, `int-mask*`, `1\|2` | `int` |
| `string`, `non-empty-string`, `numeric-string`, `lowercase-string`, `literal-string`, `truthy-string`, `class-string*`, `interface-string`, `trait-string`, `enum-string`, `callable-string`, `'a'\|'b'`, `Foo::class` | `string` |
| `float`, `double`, `positive-float`, `finite-float`, `float<...>`, `1.5` | `float` |
| `bool`, `boolean`, `true\|false` | `bool` |
| `true` / `false` | `true` / `false` |
| `array`, `list`, `non-empty-array`, `non-empty-list`, `array<...>`, `list<...>`, `array{...}`, `list{...}`, `T[]`, `class-string-map<...>` | `array` |
| `iterable`, `iterable<...>` | `iterable` |
| `(A, B) => R`, `Closure(...)`, `static-closure`, `static-pure-closure` | `\Closure` *(deduplicates `\Closure\|Closure`)* |
| `callable(...)`, `pure-callable`, `?callable` / `callable\|int` aliases | `callable` *(params/returns)* / `mixed` *(properties & promoted props)* |
| `Box<T>`, `stdClass{...}` | `Box`, `stdClass` |
| `array-key` | `int\|string` |
| `scalar` | `int\|string\|float\|bool` |
| `number` / `numeric` | `int\|float` / `int\|float\|string` |
| `object`, `object{...}`, `new<...>` | `object` |
| `$this` | `static` *(return)* / `self` *(non-return)* |
| `self&Foo`, `static&Foo`, `parent&Foo`, `$this&Foo` | `mixed` *(PHP forbids relative class types in native intersections)* |
| Active `@template T`, `*`, `mixed`, `key-of<...>`, `value-of<...>`, `open-resource`, `Flags::MODE_*`, `MY_FLAG_*`, `import type` aliases | `mixed` |
| `(A&B)\|null`, `((A&B)\|null)\|string`, `(A&Box<int>)\|(Box<string>&A)` | `(A&B)\|null`, `(A&B)\|null\|string`, `A&Box` *(PHP 8.2 DNF with reordered intersection deduplication; keeps `DateTime\|\DateTime` distinct)* |
| `(positive-int\|non-empty-string)`, `?(int\|string)`, `(Countable&ArrayAccess)` | `int\|string`, `int\|string\|null`, `Countable&ArrayAccess` *(strips illegal outer parens)* |
| `int\|mixed`, `?T` *(where `T -> mixed`)* | `mixed` *(never `mixed\|null`)* |
| `iterable\|array` | `iterable` |

> **Note:** Global `const` always strips native hints.

## `instanceof` Semantics

Matching TypeScript, Java, and Kotlin, generic brackets are **not** allowed on `instanceof`:

```tphp:line-numbers
// Forbidden: throws TranspileError
if ($box instanceof Box<Dog>) {}
if ($box instanceof self<T>) {}
if ($box instanceof Box<>) {}

// Valid: check base class, then inspect reified binding with TypePHP::getGenericType()
if ($box instanceof Box && TypePHP::getGenericType($box) === Dog::class) {
    // ...
}

// Valid native PHP dynamic check: compares BASE CLASS identity/hierarchy only,
// NOT reified generic type arguments!
if ($intBox instanceof $strBox) {
    // True when both are instances of Box, even if bindings differ!
}

// Valid comparison: spaced `<` is untouched
if ($box instanceof Box < $limit) {}
```

::: warning Strict Types Divergence (`declare(strict_types=1);`)
`.tphp` automatically injects and enforces `declare(strict_types=1);` on every pure PHP file, disabling PHP's default weak-mode type juggling (only whole `int` to `float` widening is allowed). Renaming legacy `.php` code that relies on implicit coercion (such as `'42'` passed to `int`, `1` to `bool`, or `123` to `strlen()`) to `.tphp` will throw a `TypeError`. See [Quick Start](/lang/docs/getting-started/quick-start) for migration notes.
:::

## Forbidden Constructs (`TranspileError extends \ParseError`)

| Forbidden Construct | Reason |
| :--- | :--- |
| **`declare(strict_types=0);` or invalid `declare(strict_types=...)`** | `.tphp` files are strictly typed; only `strict_types=1` is allowed. |
| **Generic `instanceof` (`$box instanceof Box<Dog>`, `instanceof self<T>`, `instanceof Box<>`)** | PHP forbids generic brackets on `instanceof`. Use `$box instanceof Box` + `TypePHP::getGenericType($box)`. |
| **Explicit `use (...)` on multi-line `fn (...) { ... }` closures** | Outer variables are auto-captured by value on `fn (...) { ... }`. Use `function (...) use (...) { ... }` for explicit or by-reference captures. |
| **Unknown hyphenated type (`class-strin`, `positive-innt`, `foo-bar`)** | PHP class and alias names cannot contain `-`. Fails immediately with a `"did you mean ...?"` Levenshtein suggestion instead of emitting invalid PHP or silently bypassing runtime checks. Shape keys (`array{content-type: string}`) and constant subtractions (`FOO-BAR;`) are unaffected. |
| **PHP keywords / built-in types as `type` alias names, template names, or standalone type names** | Prevents shadowing built-ins (`type int = ...`, `class Box<return>`) or invalid RHS expressions (`type Bad = echo;`). |
| **Standalone wildcard `*` as `type` alias RHS, or `$this` outside class/instance scope** | `*` is valid only inside generic type arguments; `$this` requires a class or non-static instance method/closure scope. |
| **`type` / `import type` inside property hooks** | Property hooks cannot host `@phpstan-type` / `@phpstan-import-type`. Declare them on the enclosing class or file. |
| **Imported, generic, or recursive file-level aliases in bare top-level statements** | Bare top-level statements have no declaration header for hoisting and cannot inline-expand imports, generics, or cycles. Use them inside a class, function, or closure. |
| **`mutates` on `static` methods, standalone functions, or closures** | `@self-out` transitions require a `$this` object instance. |
| **`out` inside `<...>` (`<out T>`) or `covariant`/`contravariant` on functions** | `out` is reserved for `@param-out`; declaration-site variance applies only to class-like declarations. |
| **`<T: Bound>` colon upper bound** | Must use `of` (`<T of Bound>`). |
| **`out Type $param` without `&`, or on promoted constructor props** | `@param-out` applies only to by-reference non-promoted parameters (`out Type &$param`). |
| **Generic enums (`enum Status<T>`)** | Enums cannot declare generic type parameters because PHP enum cases are singletons. |
| **Invalid primary constructors (`interface Foo(...)`, `class Foo private (...)`, `class Foo(...)<T>`, `class Foo(...);`, duplicate `__construct()`, unpromoted or unused unpromoted params, `static`/`abstract`/`var`/`out`/promoted `...`, `implements I(...)`, `extends P(...)` without primary ctor)** | Reports specific error codes (`invalid_primary_constructor`, `invalid_primary_constructor_visibility`, `invalid_primary_constructor_order`, `missing_class_body`, `duplicate_constructor`, `unpromoted_primary_constructor_param`, `unused_primary_constructor_param`, `invalid_primary_constructor_param`, `invalid_implements_constructor_args`, `invalid_parent_constructor_args`). See [Primary Constructors](/lang/docs/syntax/primary-constructors). |
| **`export type Name = ...;`** | Reports `export_type_not_supported`. Remove `export`; `.tphp` type aliases are automatically importable via `import type`. |
| **Postfix nullable types (`string?`, `Box<string?>`)** | Reports `postfix_nullable_type`. Use prefix `?T` (`?string`, `Box<?string>`) instead; inside `<T?>`, `?>` also closes the PHP tag. |
| **`<+T>`, `<-T>`, `<in T>`, `<out T>`, or `covariant`/`contravariant` on functions, closures, or generic `type` aliases** | Reports `invalid_template_variance`. Use `covariant` or `contravariant` on `class`, `interface`, and `trait` declarations only (`out` is reserved for `@param-out`). |
| **`<T: Bound>`, `<T extends Bound>`, or `<T as Bound>`** | Reports `invalid_template_bound`. Must use `of` (`<T of Bound>`). |
| **`out Type $param` without `&`, on promoted constructor props, or on primary constructors** | `@param-out` applies only to by-reference non-promoted parameters (`out Type &$param`). |
| **Turbofish `::<...>`** | Dropped in favor of unified direct `<...>` brackets. |
| **Nullsafe first-class callable (`$obj?->m<T>(...)`)** | PHP forbids combining `?->` with `(...)` Closure creation. |
| **Empty generic args (`Box<>`, `Box< >`, `fn<>()`, `Box<> $b = ...`) or empty `()` type** | Structurally invalid. Legacy PHP inequality (`$a<>($b)`, `FOO<>($b)`) remains valid. |
| **Unclosed `<...>`, `{...}`, `(...)`, `[...]` (including `foo<string([1])`) or dangling `\|`/`&`/`?`/`::`** | Structurally invalid; reported immediately with `.tphp` file and line. |
| **Duplicate template parameter in the same `<...>` list (`class Box<T, T>`, `function f<A, A>`, `<T, T>(...) => ...`, `type Pair<U, U>`)** | Reports `duplicate_template_parameter` (exact token range in LSP) and fails `tphp run` / `tphp build`, preventing positional generic slot collisions. |
| **Duplicate `type` / `import type` alias in the same scope (e.g. `type Row` + `import type { SomeRow as Row }`)** | Reports `duplicate_type_alias` instead of silently overwriting one definition. Cross-scope shadowing (e.g. class or method shadowing a file-level alias) remains valid. |
| **Degenerate unguarded cyclic type aliases (`type Loop = Loop;`, `type A = ?B\|int; type B = (A);`)** | Reports `cyclic_type_alias` instead of silently degrading to `mixed`. Productive recursive aliases wrapped in a constructor (`JsonValue`, `Category`↔`Entry`, `TreeNode<T>`, `NestedArr[]`, callables) remain valid. |

## Related Documentation

* In-depth syntax: [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance), [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures), and [Call-Site Generics, FCCs & Pipes](/lang/docs/syntax/expressions-locals-and-pipes)
* Tolerant mode & `SourceMap` diagnostics: [Architecture & Source Maps](/lang/docs/reference/architecture-and-sourcemaps)
* Primary constructor syntax & compile-time error codes: [Primary Constructors](/lang/docs/syntax/primary-constructors)
