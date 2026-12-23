---
title: "Typestates (mutates) & Out Parameters (out)"
description: "Model in-place runtime typestates with mutates and by-reference exit contracts with out Type &$param in .tphp."
---

# Typestates (`mutates`) & Out Parameters (`out`)

`.tphp` gives first-class syntax to TypePHP's `@self-out` typestate transitions (`mutates`) and `@param-out` exit contracts (`out`).

For runtime `\WeakMap` mechanics and aliasing semantics, see [Mutable Generics & Typestates (`@self-out`)](/docs/generics/mutable-generics-and-typestates) and [By-Reference Contracts & Mutations](/docs/core-concepts/by-reference-contracts).

## Out Parameters (`out`)

Use **`out Type &$param`** to express a `@param-out` post-condition on a non-promoted by-reference parameter:

| `.tphp` Parameter | Emitted PHP + PHPDoc |
| :--- | :--- |
| `out positive-int &$id` | `/** @param-out positive-int $id */ ... mixed &$id` |
| `positive-int &$id` *(no `out`)* | `/** @param positive-int $id */ ... int &$id` |

* **`out` lowers natively to `mixed &$param`** so callers can pass an uninitialized or `null` variable into the parameter before the function populates it.
* A normal typed by-reference parameter **without** `out` (`positive-int &$id`) emits `@param positive-int $id` and is enforced on both entry and exit.

### `out` Restrictions

`Transpiler` rejects these with a `TranspileError`:

* `out Type $param` without `&`
* `out` on promoted constructor properties
* `out` inside generic angle brackets (`<out T>`); use `covariant` or `contravariant` for class-like variance instead

::: info Generic First-Class Callables Limitation
Because generic first-class callables (`id<T>(...)`) forward arguments via `...$__tphpArgs`, they cannot forward `out` or by-reference (`&$var`) parameters. Invoke functions with `out` parameters directly.
:::

## Typestates (`mutates`)

Place **`mutates`** right after a non-static instance method signature (before `{` or `;`) to transition `$this`'s generic binding in `\WeakMap` memory when the method returns.

`mutates` is contextual, so calling a method named `mutates()` remains completely valid.

| `.tphp` Method Signature | Emitted PHP + PHPDoc |
| :--- | :--- |
| `public function login(): void mutates <'authenticated'>` | `/** @phpstan-self-out self<'authenticated'> */ public function login(): void` |
| `public function prepare(): $this mutates <'ready'>` | `/** @return $this @phpstan-self-out self<'ready'> */ public function prepare(): static` |
| `public function push<TNew>(TNew $x): void mutates <T \| TNew>` | `/** @template TNew @param TNew $x @phpstan-self-out self<T \| TNew> */ public function push(mixed $x): void` |
| `public function finish(bool $ok): void mutates ($ok is true ? self<'ok'> : self<'err'>)` | `/** @phpstan-self-out ($ok is true ? self<'ok'> : self<'err'>) */ public function finish(bool $ok): void` |
| `public function logout() mutates <'guest'>;` *(abstract/interface)* | `/** @phpstan-self-out self<'guest'> */ public function logout();` |

### `mutates` Scope & Runtime Limitations

* **Non-static instance methods only:** `@self-out` transitions require a `$this` object instance. Using `mutates` on `static` methods, standalone functions, closures, or property hooks throws a `TranspileError`.
* **Post-return transition only:** `mutates` updates `$this`'s `\WeakMap` generic binding when the method returns normally. If the method throws an uncaught exception, the typestate transition is not applied.
* **Static analysis vs. runtime aliasing:** `tphp check` (PHPStan) enforces `@phpstan-self-out` transitions on the variable the method is called on; cross-alias heap enforcement across separate variables referencing the same object remains runtime-only via `typephp/typephp`'s `\WeakMap`.

## Live Example: `mutates` & `out` Together

<TypePHPSnippet title="Session.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

class Session<TState of 'guest'|'auth' = 'guest'>
{
    public function login(): $this mutates <'auth'>
    {
        return $this;
    }

    public function logout(): void mutates <'guest'> {}
}

function parsePositiveId(string $raw, out positive-int &$id): bool
{
    $id = (int) $raw;
    return $id > 0;
}

function requireAuth(Session<'auth'> $session): void
{
    echo "✓ Access granted (" . TypePHP::getGenericType($session) . ")\n";
}

$session = new Session();
$session->login();
requireAuth($session);

$id = null;
parsePositiveId('42', $id);
echo "✓ out param \$id = {$id}\n\n";

$session->logout();
echo "Attempting requireAuth() after logout()...\n";
requireAuth($session);
```

</TypePHPSnippet>

## Dynamic Widening & Conditional Typestates

You can widen an instance's generic binding dynamically (`mutates <T | TNew>`) or pick the next state conditionally based on a parameter value:

<TypePHPSnippet title="WideningAndConditional.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

use TypePHP\TypePHP;

class Dog {}
class Cat {}

class Bag<T>
{
    public list<T> $items = [];

    public function push<TNew>(TNew $item): void mutates <T | TNew>
    {
        $this->items[] = $item;
    }
}

$bag = new Bag<Dog>();
echo "Initial: " . TypePHP::getGenericType($bag) . "\n";

$bag->push(new Cat());
echo "After push(Cat): " . TypePHP::getGenericType($bag) . "\n\n";

class Job<TStatus of 'pending'|'ok'|'err' = 'pending'>
{
    public function finish(bool $ok): void mutates ($ok is true ? self<'ok'> : self<'err'>) {}
}

$job = new Job();
$job->finish(true);
echo "Job status: " . TypePHP::getGenericType($job) . "\n";
```

</TypePHPSnippet>

## Related Documentation

* In-place typestate runtime semantics & speculative rollbacks: [Mutable Generics & Typestates (`@self-out`)](/docs/generics/mutable-generics-and-typestates)
* By-reference aliasing, `foreach`, and `@param-out`: [By-Reference Contracts & Mutations](/docs/core-concepts/by-reference-contracts)
* Immutable clone widening: [Automatic Generic Widening on Clone](/docs/generics/cloning-generic-objects#automatic-generic-widening-on-clone-immutable-collections) and [Runtime Type Inference & Clone Widening](/lang/docs/syntax/runtime-inference-and-cloning#5-cloning-automatic-generic-widening-on-clone)
