---
title: "Multi-Line Short Closures (fn (...) { ... })"
description: "Write multi-line auto-capturing short closures in .tphp with fn (...) { ... }. Lowered automatically to function (...) use (...) { ... } with 1:1 line numbers."
---

# Multi-Line Short Closures (`fn (...) { ... }`)

Standard PHP forces you to repeat every captured variable inside `use ($a, $b, $c)` whenever a closure spans more than a single expression.

`.tphp` supports the PHP RFC **multi-line auto-capturing short closure** syntax: `fn (...) { ... }` (without `=>`). It uses explicit `return` statements like a normal closure, automatically captures outer variables **by value**, and lowers straight to `function (...) use (...) { ... }` with exact 1-to-1 line numbers.

## Expression Body vs. Block Body

| Form | Syntax | Return Behavior | Capturing |
| :--- | :--- | :--- | :--- |
| **Single-expression arrow** | `fn ($x) => $x * 2` | Implicit `return` | Native PHP auto-capture by value |
| **Multi-line short closure** | `fn ($x) { return $x * 2; }` | Explicit `return` | Lowered to `use (...)` by value |
| **Classic long closure** | `function ($x) use (&$y) { ... }` | Explicit `return` | Manual `use (...)` (supports by-ref `&`) |

<TypePHPSnippet title="Closures.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

$prefix = 'ORDER';
$taxRate = 0.12;

$buildReceipt = fn (positive-int $id, positive-int $cents): array<string, mixed> {
    $withTax = fn (positive-int $amount): float {
        return round(($amount / 100) * (1 + $taxRate), 2);
    };

    $label = "{$prefix}-{$id}";

    return [
        'id' => $id,
        'label' => $label,
        'total' => $withTax($cents),
    ];
};

$receipt = $buildReceipt(42, 2500);
echo "✓ {$receipt['label']} total: \${$receipt['total']}\n\n";

echo "Passing -10 cents to trigger positive-int check...\n";
$buildReceipt(42, -10);
```

</TypePHPSnippet>

Click **Compiled** to see `$taxRate` bubble up from the inner `$withTax` closure into the outer `$buildReceipt` closure's `use ($prefix, $taxRate)` list while `$withTax` and `$label` remain local.

## Supported Forms

`fn (...) { ... }` works with the full `.tphp` closure syntax:

* `static fn (...) { ... }`
* `fn &(...) { ... }` (return by reference)
* `fn<T>(T $x): T { ... }` (generic multi-line short closures)
* Shape return types (`fn (): array{val: int} { return ['val' => 1]; }`)
* Body-scoped `type` aliases hoisted onto the closure itself
* Nested `fn (...) { ... }` closures and mixed nesting inside single-expression arrows (`fn ($x) => fn () { ... }`) bubble up captures and parameters automatically
* `use ()` is omitted completely when nothing is captured, and placed strictly after `)` and before `: ReturnType`

<TypePHPSnippet title="GenericClosureWithAlias.tphp" lang="tphp" default-view="source">

```tphp:line-numbers
<?php

$multiplier = 10;
$tag = 'ITEM';

$process = fn<T of int>(list<T> $values): array<string, mixed> {
    type Summary = array{tag: non-empty-string, total: int};

    $total = 0; // Depth-0 local: not captured
    foreach ($values as $value) {
        $total += $value * $multiplier;
    }

    $helper = function (int $n) use ($tag): string {
        return "{$tag}#{$n}";
    };

    Summary $summary = [
        'tag' => $helper(count($values)),
        'total' => $total,
    ];

    return $summary;
};

print_r($process([1, 2, 3]));
```

</TypePHPSnippet>

## How Auto-Capture Works (`ClosureCaptureScanner`)

`ClosureCaptureScanner` performs pure `\PhpToken` analysis during Phase 1 transpilation:

1. **Captures outer variables by value** wherever they are read inside the closure body, including inside **string interpolation** (`"{$this->tag}:{$this->$prop}"`) and **dynamic property reads** (`$obj->$prop`).
2. **Bubbles captures upward** through nested `fn (...) { ... }` closures (including mixed nesting inside single-expression `fn (...) => ...` arrows) so outer closures capture variables and parameters needed only by inner ones.
3. **Filters against enclosing scope** (`collectOuterVars()`), avoiding spurious `use ($undefined)` warnings on conditional locals or genuine undefined variable typos.

### Automatically Excluded Variables

The scanner never captures any of the following:

| Excluded Category | Example |
| :--- | :--- |
| **`$this`** | `$this->service` |
| **Superglobals** | `$GLOBALS`, `$_SERVER`, `$_GET`, `$_POST`, `$_FILES`, `$_COOKIE`, `$_SESSION`, `$_REQUEST`, `$_ENV` |
| **Parameters** | `fn (int $x) { return $x; }` |
| **Control & declaration locals** | `foreach` key/value, `for` loop initializers (`for ($i = 0, $j = $start; ...)` in braced, braceless, and alternative syntax; outer reads like `for ($i = $i + 1; ...)` and empty inits `for (; $i < $n; ...)` still capture), `catch ($e)`, `global $g`, `static $s` |
| **Unconditional assignments, chained writes & typed locals** | `$tmp = 1;`, `$a = $b = 1;`, `[$a, $b] = $pair;`, `list($a, $b) = $pair;`, `positive-int $count = 5;`, `int $a, $b;`, `class-string $cls = ...;` *(RHS reads like `positive-int $count = $count + 1;` still capture)* |
| **Block-local writes** | Writes used only inside their own branch (`if ($flag) { $tmp = $start + 1; return $tmp; }`) |
| **Static property accesses** | `Foo::$bar` |
| **Nested long closure internals** | Variables used inside `function () {}` unless listed in its `use (...)` |
| **Self-assignment LHS target** | `$fn` in `$fn = fn () { ... }`, `$fn = static fn () { ... }`, and `$fn = #[Attr] static fn () { ... }` *(prior outer assignments to `$fn` remain capturable)* |

## Forbidden: Explicit `use (...)` on `fn (...) { ... }`

Adding an explicit `use (...)` clause to a multi-line short closure throws a `TranspileError`:

```tphp:line-numbers
// Forbidden: throws TranspileError
$bad = fn (int $x) use ($factor): int {
    return $x * $factor;
};

// Valid: drop `use (...)` for by-value auto-capture
$auto = fn (int $x): int {
    return $x * $factor;
};

// Valid: use `function (...) use (&$var)` when you need by-reference or explicit capture
$byRef = function (int $x) use (&$total): void {
    $total += $x;
};
```

## Known Limitations

Keep these constraints in mind:

1. **By-value only:** Outer variables are always captured by value (matching PHP's `fn () => expr`). Use `function (...) use (&$var) { ... }` whenever you need by-reference or explicit capture.
2. **Dynamic variable access:** `compact('foo')`, `get_defined_vars()`, `$$name`, and `extract()` cannot be statically detected via token scanning.
3. **Externally included top-level variables:** Because `collectOuterVars()` scans only tokens visible before `fn (...) { ... }` in the enclosing scope, variables injected by a separate `require` / `include` file at bare top-level scope will not be auto-captured. Use `function (...) use ($var) { ... }` instead.
4. **Conditional writes read outside their branch:** Assignments inside a nested block (`if`, `try`, `for`, `foreach`, `catch`) stay local to that block and do not capture an outer variable of the same name when only read inside that block. However, if the variable is read **after** the conditional block (`if ($flag) { $tmp = 99; } return $tmp;`) or in another `switch` `case` (`case 1: $tmp = 10; ... case 2: return $tmp;`), it is conservatively captured by value so runtime semantics match PHP.
5. **Requires `fn` keyword:** Block bodies cannot omit `fn` (`<T>(T $x) { ... }` is invalid; write `fn<T>(T $x) { ... }`). Shorthand without `fn` is valid only for single-expression arrows (`<T>(T $x): T => $x`).

## Editor & Formatter Support

* **LSP autocomplete (`tphp lsp`):** `CompletionEnricher::shortClosureOuterVariableCompletions()` reuses `ClosureCaptureScanner::collectOuterVars()` and `resolveOuterScanEnd()` to suggest outer variables (ranked above superglobals) when typing `$...` inside `fn (...) { ... }` bodies before `use (...)` has been emitted into the shadow file, excluding uninitialized `$fn = static fn () { ... }` / `#[Attr] static fn () { ... }` self-assignments and stopping cleanly at nested long `function () {}` and `class` boundaries.
* **Formatter (`tphp fmt`):** Formats multi-line `fn (...) { ... }` bodies cleanly, preserving spacing before `{` and keeping closing `};`, `},`, `})`, and `}]` attached.
* **Syntax highlighting:** The VS Code and PhpStorm TextMate grammars highlight `fn(...)`, `fn (...)`, `static fn`, `fn<T>`, and `function (...) use (...)` consistently.
