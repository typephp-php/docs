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
| **Invalid short functions (`abstract public function f(): int => ...;`, interface short methods, `__construct()` / `__destruct()` with `=>`, empty `=> ;` on named, anonymous `function`, or `void`/`never` `fn`, missing trailing `;` on named short functions)** | Reports `invalid_short_function` for disallowed targets (`abstract`, interface methods, `__construct()`, `__destruct()`); `missing_short_function_expression` for empty `=> ;` (`function f(): int => ;`, `$f = function (): int => ;`, `$f = fn (): void => ;`); and `missing_semicolon` when a named short function/method omits its terminating `;`. `void`, `never`, `never-return`, `never-returns`, `no-return`, `(void)`, and local `type` aliases resolving to `void`/`never` **are allowed** on short functions and `fn()` arrow closures, lowering to `{ expr; }` (discarding any expression value). Anonymous `function (...) [use (...)] : T => expr` does not auto-capture outer variables and forbids `mutates`. See [Short Functions](/lang/docs/syntax/short-functions). |
| **Unknown hyphenated type (`class-strin`, `positive-innt`, `foo-bar`)** | PHP class and alias names cannot contain `-`. Fails immediately with a `"did you mean ...?"` Levenshtein suggestion instead of emitting invalid PHP or silently bypassing runtime checks. Shape keys (`array{content-type: string}`) and constant subtractions (`FOO-BAR;`) are unaffected. |
| **PHP keywords / built-in types as `type` alias names, `import type` local alias names, template names, or standalone type names** | Prevents shadowing built-ins (`type int = ...`, `import type int from UserTypes;`, `import type { UserId as string } from UserTypes;`, `import type UserId as void from UserTypes;`, `class Box<return>`) or invalid RHS expressions (`type Bad = echo;`). `import type` reports `invalid_type_alias_name` (exact token range in LSP) and avoids poisoning surrounding native types in tolerant mode. Renaming to a safe local name (`import type { int as CustomInt } from UserTypes;`) remains valid. |
| **Empty `import type {}` declaration (`import type {} from UserTypes;`, `import type {   } from UserTypes;`)** | Reports `empty_import_type` (exact `{...}` range in LSP). An `import type {}` declaration must list at least one type alias. |
| **Return-only types (`void`, `never`, `never-return`, `never-returns`, `no-return`) in non-return or composite positions** | Reports `invalid_return_only_type` (exact token range in LSP). Forbidden in parameters (`function f(void $x)`, `out void &$x`), properties and promoted params (`public void $x`, `public never $x`), hook `set` params (`set(void $v)`), class/global constants (`const void X = 1`), typed locals (`void $x = 1`, `never $x`), callable parameters (`Closure(void): void`, `callable(void): void`, `Closure<T>(void): T`, `(void) => void`, `(never) => void`, including PHP 8.5 `T_VOID_CAST`), nullables (`?void`, `?never`, `?(void)`), unions (`int\|void`, `never\|null`, `Box<int\|void>`, `($ok is int\|void ? int : string)`), and intersections (`void&Foo`, `Foo&never`). Standalone returns (`: void`, `: never`, `: never-return` on block bodies `{ ... }` and short functions / `fn()` closures `=> expr`), callable returns (`Closure(): void`, `callable(): never`, `(int) => void`), conditional return branches (`($ok is true ? int : never)`), `type VoidReturn = void;`, generic args (`Promise<void>`, `Generator<int, string, mixed, void>`, `list<never>`), and shape fields (`array{error?: never}`) remain valid. |
| **Standalone wildcard `*` as `type` alias RHS, or `$this` outside class/instance scope** | `*` is valid only inside generic type arguments; `$this` requires a class or non-static instance method/closure scope. |
| **`type` / `import type` inside property hooks** | Property hooks cannot host `@phpstan-type` / `@phpstan-import-type`. Declare them on the enclosing class or file. |
| **Imported, generic, or recursive file-level aliases in bare top-level statements** | Bare top-level statements have no declaration header for hoisting and cannot inline-expand imports, generics, or cycles. Use them inside a class, function, or closure. |
| **`mutates` on `static` methods, standalone functions, closures, arrow functions, or property hooks** | `@self-out` transitions require a `$this` object instance. |
| **`out` inside `<...>` (`<out T>`) or `covariant`/`contravariant` on functions** | `out` is reserved for `@param-out`; declaration-site variance applies only to class-like declarations. |
| **`<T: Bound>` colon upper bound** | Must use `of` (`<T of Bound>`). |
| **`out Type $param` without `&`, on promoted constructor props, or on primary constructors** | `@param-out` applies only to by-reference non-promoted parameters (`out Type &$param`). |
| **Generic enums (`enum Status<T>`)** | Enums cannot declare generic type parameters because PHP enum cases are singletons. |
| **Generic template declarations on properties (`public <T> $foo;`, `public <T> int $foo;`, `public int $foo<T>;`, `public $foo<T>;`, `public int $a = 1, $b<T> = 2;`, promoted `public <T> int $foo` / `public int $foo<T>` in `__construct()` or primary constructors)** | Reports `invalid_generic_property` (exact `<...>` / `<>` token range in LSP). Properties cannot declare generic type parameters; declare `<T>` on the enclosing class instead (e.g. `class Box<T> { public T $value; }`). Generic type *usages* (`public Box<int> $box;`, `public list<T> $items;`, `public Closure<R>(R): R $cb;`), default comparisons (`$a < $b`), and constructor-level templates (`public function __construct<T>(...)`) remain valid. |
| **Generic template declarations on class or global constants (`public const <T> FOO = 1;`, `public <T> const FOO = 1;`, `public const int FOO<T> = 1;`, `const FOO<T> = 1;`, `public const A = 1, B<T> = 2;`)** | Reports `invalid_generic_constant` (exact `<...>` / `<>` token range in LSP). Constants cannot declare generic type parameters. Constant comparisons (`const FOO = 1 < 2;`) remain valid. |
| **Generic template declarations on anonymous classes (`new class<T> {}`, `new class<T>(1) {}`, `new readonly class<T> {}`, `new #[Attr] class<T> {}`, `new class<> {}`, `new class(1)<T> {}`)** | Reports `invalid_generic_anonymous_class` (exact `<...>` / `<>` token range in LSP). Anonymous classes cannot declare generic type parameters; pass concrete types in `extends Base<int>` or `implements Contract<int>`. |
| **Java-style template placement before `function` or class-like keywords (`public <T> function foo(...)`, `public static <T, U> function bar(...)`, `final <T> class Box {}`)** | Reports `invalid_template_placement` (exact `<...>` / `<>` token range in LSP). Place `<T>` after the method or class-like name (`public function foo<T>(...)`, `final class Box<T> {}`). Enum headers report that enums cannot declare generic type parameters. |
| **Invalid primary constructors (`interface Foo(...)` with `{}` or `;`, `class Foo private (...)`, `class Foo(...)<T>`, `class Foo(...)` missing `{` or `;`, duplicate `__construct()`, unpromoted or unused/write-only unpromoted params, `static`/`abstract`/`var`/`out`/promoted `...`, `implements I(...)`, `extends P(...)` without primary ctor)** | Reports specific error codes (`invalid_primary_constructor`, `invalid_primary_constructor_visibility`, `invalid_primary_constructor_order`, `missing_class_body`, `duplicate_constructor`, `unpromoted_primary_constructor_param`, `unused_primary_constructor_param`, `invalid_primary_constructor_param`, `invalid_implements_constructor_args`, `invalid_parent_constructor_args`). Bodyless named primary-constructor classes may terminate with `;` instead of `{}` (plain `class Empty;` without a primary constructor is left untouched and remains invalid PHP). Unpromoted params are allowed when read inside `extends Parent(...)` or `init {}`. See [Primary Constructors](/lang/docs/syntax/primary-constructors). |
| **Invalid primary constructor `init {}` blocks (`class NoPrimary { init {} }`, `interface`/`trait`/`enum` with `init {}`, `new class { init {} }`, multiple `init {}` blocks, `public init {}`/`static init {}`/`init() {}`, `init {}` outside classlike scope such as top level, functions, closures, methods, or property hooks, mixing `init {}` with `__construct()`, calling `parent::__construct()` inside `init {}` when `extends Parent(...)` already forwards arguments)** | Reports specific error codes (`init_without_primary_constructor`, `init_not_allowed_in_anonymous_class`, `duplicate_init_block`, `invalid_init_block`, `duplicate_constructor`, `duplicate_parent_constructor_call`). Normal `init()` function calls outside classlike scope remain valid. Manual `parent::__construct()` inside `init {}` is allowed only when `extends Parent` omits `(...)`. See [Primary Constructors](/lang/docs/syntax/primary-constructors#initialization-block-init). |
| **`export type Name = ...;`** | Reports `export_type_not_supported`. Remove `export`; `.tphp` type aliases are automatically importable via `import type`. |
| **Postfix nullable types (`string?`, `Box<string?>`)** | Reports `postfix_nullable_type`. Use prefix `?T` (`?string`, `Box<?string>`) instead; inside `<T?>`, `?>` also closes the PHP tag. |
| **`<+T>`, `<-T>`, `<in T>`, `<out T>`, or `covariant`/`contravariant` on functions, closures, or generic `type` aliases** | Reports `invalid_template_variance`. Use `covariant` or `contravariant` on `class`, `interface`, and `trait` declarations only (`out` is reserved for `@param-out`). |
| **`<T: Bound>`, `<T extends Bound>`, or `<T as Bound>`** | Reports `invalid_template_bound`. Must use `of` (`<T of Bound>`). |
| **Turbofish `::<...>`** | Dropped in favor of unified direct `<...>` brackets. |
| **Nullsafe first-class callable (`$obj?->m<T>(...)`)** | PHP forbids combining `?->` with `(...)` Closure creation. |
| **Empty generic args (`Box<>`, `Box< >`, `fn<>()`, `Box<> $b = ...`) or empty `()` type** | Structurally invalid. Legacy PHP inequality (`$a<>($b)`, `FOO<>($b)`) remains valid. |
| **Unclosed `<...>`, `{...}`, `(...)`, `[...]` (including `foo<string([1])`) or dangling `\|`/`&`/`?`/`::`** | Structurally invalid; reported immediately with `.tphp` file and line. |
| **Duplicate template parameter in the same `<...>` list (`class Box<T, T>`, `function f<A, A>`, `<T, T>(...) => ...`, `type Pair<U, U>`)** | Reports `duplicate_template_parameter` (exact token range in LSP) and fails `tphp run` / `tphp build`, preventing positional generic slot collisions. |
| **Duplicate `type` / `import type` alias in the same scope (e.g. `type Row` + `import type { SomeRow as Row }`)** | Reports `duplicate_type_alias` instead of silently overwriting one definition. Cross-scope shadowing (e.g. class or method shadowing a file-level alias) remains valid. |
| **Degenerate unguarded cyclic type aliases (`type Loop = Loop;`, `type A = ?B\|int; type B = (A);`)** | Reports `cyclic_type_alias` instead of silently degrading to `mixed`. Productive recursive aliases wrapped in a constructor (`JsonValue`, `Category`↔`Entry`, `TreeNode<T>`, `NestedArr[]`, callables) remain valid. |

## LSP-Only Built-In Generic Arity & Range Warnings (`GenericArityChecker`)

Consistent with userland generic arity checks, `Transpiler` stays permissive on built-in type argument counts and numeric range bounds. The LSP emits `severity: 2` warnings (`source: "tphp"`) for the following mistakes:

| Warning Code | Valid Arity / Rule | Examples Flagged |
| :--- | :--- | :--- |
| `invalid_type_argument_count` | **Exactly 1:** `list`, `non-empty-list`, `non-empty-array-list`, `class-string`, `interface-string`, `trait-string`, `enum-string`, `key-of`, `value-of`, `new`, `int-mask-of`<br>**1 or 2:** `array`, `non-empty-array`, `iterable`<br>**Exactly 2:** `class-string-map`, `int`, `float` | `list<int, string>`, `array<int, string, bool>`, `class-string<Animal, Dog>`, `int-mask-of<1, 2>`, `class-string-map<T>`, `int<0>`, `float<0.0>` |
| `invalid_type_range` | Minimum bound cannot exceed maximum bound in `int<min, max>` or `float<min, max>` (literal numbers, `min`, and `max`; symbolic constants and template params are skipped) | `int<10, 1>`, `int<5, -2>`, `int<max, min>`, `float<5.5, 1.2>`, `float<max, min>` |
| `non_generic_type_arguments` | Built-in types without generic parameters (plus `Closure`, `\Closure`, `callable`, `pure-callable`, `static-closure`, `static-pure-closure` when not followed by `(...)`) | `string<int>`, `bool<true>`, `positive-int<1, 5>`, `truthy<int>`, `never-return<int>`, `Closure<int>`, `static-closure<int>`, `static-pure-closure<int>` |

> **Exempt contextual/variadic built-ins:** `self<...>`, `static<...>`, `parent<...>`, and variadic `int-mask<1, 2, 4>` are accepted without built-in arity warnings (`self<...>` and `parent<...>` continue to be checked against the enclosing/parent class template count). Generic callable signatures (`Closure<R>(R): R`, `callable<R>(R): list<R>`) are also valid.

## Related Documentation

* In-depth syntax: [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance), [Short Functions](/lang/docs/syntax/short-functions), [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures), and [Call-Site Generics, FCCs & Pipes](/lang/docs/syntax/expressions-locals-and-pipes)
* Tolerant mode & `SourceMap` diagnostics: [Architecture & Source Maps](/lang/docs/reference/architecture-and-sourcemaps)
* Primary constructor syntax & compile-time error codes: [Primary Constructors](/lang/docs/syntax/primary-constructors)
