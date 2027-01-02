---
title: "Formatter (tphp fmt)"
description: "Format .tphp files with the linear-time, regex-free PER-CS 3.1 formatter supporting max_line_length wrapping, .editorconfig, generics, shapes, multi-line short closures, primary constructor body normalization, PHP 8.4 hooks, opt-in method/body sorting, and incremental manifest caching."
---

# Formatter (`tphp fmt`)

`tphp fmt` is a built-in, linear-time, token-based, **100% regex-free** formatter built on `TokenStream::fromTokens()` and O(1) `seek()` lookahead. Out of the box it enforces **PER Coding Style 3.1** (including automatic `max_line_length` wrapping and `.editorconfig` discovery) with zero configuration, and supports opt-in project-level overrides in `typephp.php`.

## Usage & Flags

```bash
vendor/bin/tphp fmt                     # Formats configured lang.paths
vendor/bin/tphp fmt src/ app/File.tphp  # Formats specific files or directories
vendor/bin/tphp fmt --check src/        # CI mode: exits 1 if any file needs formatting
vendor/bin/tphp fmt --dry-run src/      # Alias for --check
vendor/bin/tphp fmt --tab-size=2 src/   # Use 2 spaces per indent level (default: 4)
vendor/bin/tphp fmt --tabs src/         # Indent with tabs instead of spaces
vendor/bin/tphp fmt --no-cache src/     # Bypass the incremental formatter cache
vendor/bin/tphp fmt --no-progress src/  # Disable the transient TTY progress bar
```

| Flag | Behavior |
| :--- | :--- |
| **`--check` / `--dry-run`** | Leaves files untouched and exits with code `1` if any file would change. |
| **`--tab-size=N`** | Sets spaces per indentation level (`1` to `16`). Overrides `lang.fmt.indent_size` and `.editorconfig`. |
| **`--tabs`** | Uses tab characters for indentation. Overrides `lang.fmt.use_tabs` and `.editorconfig`. |
| **`--no-cache`** | Bypasses reading and writing the incremental `FmtManifest` cache. |
| **`--no-progress`** | Disables the transient ANSI progress indicator on TTYs. |
| **`[file.tphp\|dir ...]`** | Optional explicit targets. Defaults to user `lang.paths` from `typephp.php`. |

## What It Formats

Follows **PER Coding Style 3.1** conventions along with `.tphp`-specific constructs:

* **Headers & imports:** Single blank line separating `declare(strict_types=1);`, `namespace`, and `use` blocks; preserves group `use Foo\{A, B};` statements and keeps trailing same-line comments attached (`use Zoo\Service; // note`).
* **Classes, traits, enums, primary constructors, `init {}` & anonymous classes:** Allman braces for named declarations, inline empty bodies (`class EmptyException extends \RuntimeException {}`, `class User(public string $name) {}`, `function noop(): void {}`), `;`-terminated primary constructor classes (`class Point(public int $x);`, `final class EmptyBox();`, `class Child(int $id) extends Base($id);`) with tight spacing before `;` and blank-line separation before following top-level declarations (preserved as written by default, or normalized via `primary_constructor_body`), new-line `{` after named-class `extends` / `implements` clauses following multi-line primary constructors (while keeping `) {` when `)` immediately precedes `{`; configurable via `primary_constructor_brace`), same-line `init {` / `init {}` (normalizing Allman `init\n{`) with blank-line separation from following members, same-line braces and attached `};` for anonymous classes, grouped consecutive enum `case` statements, and blank-line separation between constants and properties (each configurable).
* **Methods, short functions, keyword names & calls:** Multi-line parameter lists keep `) {` / `): Type {` on the same line. Short functions and methods (`function ... => expr;`, including `match` bodies and arrow-callable return types) preserve single-line and multi-line expression layout with blank-line separation between members. Semi-reserved keyword method declarations and calls stay tight (`new()`, `print()`, `match()`, `fn()`, `class()`, `use()`, `declare()`, `return()`, `default()`, `static()`, `mutates()`, `$this->new()`, `self::match()`), `clone($obj)` stays tight, and named arguments inside ternaries keep `:` tight (`$flag ? foo(first: 1) : foo(first: 2)`).
* **Automatic line wrapping (`max_line_length`, default `120`):** Splits single-line parameter lists (including primary constructors `class User(...)` and `class Box<T>(...)` for both `{}` and `;` forms, preserving `);`, as well as short functions `function foo(...): T => expr;`), **closure `use (...)` variable lists** (PER-CS 3.1 §7, keeping `&$ref` and trailing commas), and standalone call/`new` argument lists onto one item per line with trailing commas and PER-CS 3.1 `) {` / `): ReturnType {` placement (respecting `primary_constructor_brace` for primary constructors: stopping before `extends` / `implements` under `'auto'`, and not pulling `{` onto `) {` under `'new_line'`). Call/`new` argument lists are wrapped **only** when their closing `)` crosses `max_line_length`, never splitting calls ending at or before `max_line_length` (for example, before a long trailing comment), calls directly inside array literals (`[...]` or `array(...)`, leaving validation-rule arrays intact while still wrapping closure parameter lists inside arrays), or calls belonging to a fluent method chain (followed by `->`/`?->` or invoked on a chained `)->`/`?->` receiver, including generic chains). Also protects generic type args (`array<string, int>`, `int<1, 10>`, `Box<A, B>`), comparisons (`$a < $b, $c > $d`), first-class callables `(...)`, non-call keywords (`if`, `while`, `for`, `foreach`, `switch`, `match`, `catch`, `declare`, etc.), attribute groups `#[...]`, and lists containing comments.
* **Continuation chains & semicolons:** Multiline delimiters (`(`, `[`, `{`, `<`) opened inside continuation chains (`->`, `?->`, `|>`) indent relative to the opener's line and align closing `)` / `]` / `}` directly beneath it while restoring outer continuation for subsequent chained calls. Statement semicolons default to `'same_line'` per PER-CS 3.1 (configurable via `multiline_semicolon`).
* **Control structures:** Same-line `} elseif`, `} else`, `} catch`, `} finally`, and `} while` at both method and top-level scope, while preserving comments before `catch`.
* **Closures & short closures:** `function ($x)` keeps a space; short closures use `fn($x)` without a space per PER-CS 3.1 §7.1 (configurable via `short_closure_space`). **Multi-line short closures (`fn($x) { ... }`)** keep `};`, `},`, `})`, and `}]` attached.
* **Generics, types & refinements:** Generic declarations (`<covariant T of Bound = Default>`), tight compound types (`int|string|null`, `(Countable&ArrayAccess)|null`, `?(int|string)`), hyphenated keyword types (`class-string`, `interface-string`, `trait-string`, `enum-string`) without corrupting enclosing `match`/`try`/`catch` framing, typed class constants (`const positive-int B = 2;`), array shapes and return-shape spacing (`: array{id: int} { ... }`), arrow callables (`(T) => R|null`), conditional return shapes (including compact `($x is true??string:?int)` → `($x is true ? ?string : ?int)`), callable cast tokens (`Closure(int): array{}`, `Closure<T>(int): T`, `(int)[]`), `type` / `import type` aliases, `mutates` / `out` parameters, PHP 8.5 pipe chains (`|>`), and typed local declarations.
* **PHP 8.4 property hooks & asymmetric visibility:** Preserves inline bodyless/short hooks (`{ get; set; }`, `{ get => trim($this->raw); }`), indents multi-line hook bodies, and keeps asymmetric visibility modifiers tight (`public private(set) int $count = 0;`).
* **Interpolated strings, backticks & heredocs/nowdocs:** Coalesces double-quoted interpolated strings (`"hello $name"`, `"hello {$user->name}!"`, nested strings inside `{$...}`), backtick shell strings, and heredocs/nowdocs (including interpolated and PHP 7.3+ flexible indented blocks) verbatim without inserting spaces or breaking newlines.
* **Operators & inline docblocks:** Distinguishes binary subtraction (`$a - 1`, `$a - $b`, `($a + $b) - 1`) from unary `+`/`-` (`-10`, `-$a`, `+$a`, `-($a + $b)`, `-foo()`, `(int) -1`), keeps prefix/postfix `++`/`--` tight (`++$j`, `$i++`, `$i++ + 1`), keeps Elvis `?:` intact alongside regular ternary `? :`, and keeps inline docblocks tight after `(` / `[` (`(/** @var Box<int> */ new Box(1))`).

## `.editorconfig` Support

`tphp fmt` and `tphp lsp` automatically read `.editorconfig` files governing each `.tphp` file (walking upward from the file's directory until `root = true` or filesystem root, with closer configs overriding parent configs property-by-property):

```ini
root = true

[*.{php,tphp}]
indent_style = space
indent_size = 4
max_line_length = 120
```

* **Supported keys:** `indent_style` (`space` / `tab`), `indent_size` (integer `1..16` or `tab`), `tab_width` (integer `1..16`), and `max_line_length` (positive integer or `off`).
* **Supported globs:** `*`, `**`, `?`, `[seq]`, `[!seq]`, `{a,b}`, backslash escapes, and leading `/` anchoring (implemented 100% regex-free in `EditorConfigReader` and cached by `filemtime()`).
* **Cache invalidation:** `FmtManifest` fingerprints all governing `.editorconfig` files automatically, so editing `.editorconfig` invalidates affected cached files on the next run.

## Configuration (`lang.fmt`)

All formatting overrides live under `'lang' => ['fmt' => [...]]` in `typephp.php`. Every key is optional and defaults to **PER-CS 3.1**:

```php
<?php

declare(strict_types=1);

return [
    'lang' => [
        'paths' => ['src/**', 'app/**'],
        'fmt' => [
            // Indentation, wrapping & spacing
            'indent_size' => 4,                       // int (1..16)
            'use_tabs' => false,                      // bool
            'max_line_length' => 120,                 // int (>= 1) | false | 'off'
            'multiline_semicolon' => 'same_line',     // 'same_line' | 'new_line' | 'preserve'
            'primary_constructor_brace' => 'auto',    // 'auto' | 'new_line' | 'same_line'
            'primary_constructor_body' => 'preserve', // 'preserve' | 'semicolon' | 'braces'
            'short_closure_space' => false,           // false: fn() | true: fn ()
            'not_operator_space' => true,             // true: ! $a | false: !$a
            'blank_line_between_enum_cases' => false, // false: grouped | true: 1 blank line
            'blank_line_between_constants' => true,   // true: 1 blank line | false: grouped
            'blank_line_between_properties' => true,  // true: 1 blank line | false: grouped
            'multiline_docblocks' => false,           // true: expand single-line /** ... */ on declarations

            // Opt-in transforms
            'sort_imports' => false,                  // false | true | 'alpha' | 'length'
            'new_without_parentheses' => false,       // false | true | 'auto' (PHP 8.4+)
            'sort_methods' => false,                  // false | true | list<MethodSortBucket>
            'sort_properties' => false,               // false | true | list<PropertySortBucket>

            // Formatter-only exclusions (does not exclude from tphp build)
            'exclude' => [
                // 'src/Generated/**',
                // 'tests/Fixtures/**',
            ],
        ],
    ],
];
```

**Precedence:** CLI flags (`--tabs`, `--tab-size`) > explicit `typephp.php` `lang.fmt` keys > `.editorconfig` (closest overrides parent) > LSP editor `FormattingOptions` > PER-CS 3.1 defaults. Third-party `ExtensionInterface` packages cannot override `lang.fmt`.

### Option Reference

| Option | Default | Values & Behavior |
| :--- | :--- | :--- |
| **`indent_size`** | `4` | Spaces per indent level (`1`–`16`). |
| **`use_tabs`** | `false` | Use `\t` instead of spaces for indentation. |
| **`max_line_length`** | `120` | Positive integer or `false` / `'off'`. Splits single-line parameter lists and closure `use (...)` lists on lines exceeding this UTF-8 character width, plus standalone call/`new` argument lists (outside array literals and fluent `->`/`?->` chains) whose closing `)` crosses it. |
| **`multiline_semicolon`** | `'same_line'` | `'same_line'` (PER-CS 3.1: pulls standalone `\n;` up to `)`/`]`/`}`/end of statement, never onto comments), `'new_line'` (PHP-CS-Fixer `new_line_for_chained_calls`: puts `;` on its own line aligned with the chain root on multiline continuation chains only), or `'preserve'`. |
| **`primary_constructor_brace`** | `'auto'` | Controls `{` placement on named classes with multi-line primary constructors (anonymous classes `new class extends Base {` and empty `{}` bodies are unchanged). `'auto'` puts `{` on a new line after `extends` / `implements` (e.g. `) extends AbstractController\n{`) while keeping `) {` when `)` immediately precedes `{`; `'new_line'` always puts `{` on a new line after multi-line primary constructors or inheritance clauses (even without `extends`/`implements`); `'same_line'` preserves the legacy `) extends AbstractController {` behavior. |
| **`primary_constructor_body`** | `'preserve'` | Controls `;` vs `{}` on named primary-constructor classes (runs in `PrimaryConstructorFormatter::normalizeBody()`). `'preserve'` keeps `;` and `{}` as written (zero extra tokenization). `'semicolon'` rewrites whitespace-only `{}` bodies to `;` (including generics and `extends`/`implements`), leaving `{ /* comment */ }` / `{ // comment\n}`, plain `class Empty {}`, anonymous classes (`new class(...) {}`, `new readonly class(...) {}`, `new #[Attr] class(...) {}`), `interface`/`trait`/`enum`, `Foo::class`, and `$obj->class()` untouched while preserving comments between the class header and `{}` (e.g. `// note\n;`, `/* note */;`). `'braces'` rewrites `;` terminators to `{}` (preserving comments before `;`), then formats braces according to `primary_constructor_brace` (empty `{}` stays inline `() {}` even under `'new_line'`). Under `'semicolon'` + `primary_constructor_brace => 'new_line'`, comment-only bodies stay braced because they are non-empty. |
| **`short_closure_space`** | `false` | `false` formats `fn($x)`; `true` formats `fn ($x)` (Laravel/Pint style). Generic `fn<T>($x)` stays tight. |
| **`not_operator_space`** | `true` | `true` formats `! $flag`; `false` formats `!$flag`. |
| **`blank_line_between_enum_cases`** | `false` | `false` groups consecutive enum cases; `true` inserts a blank line between each case. |
| **`blank_line_between_constants`** | `true` | `true` keeps a blank line (`\n\n`) between class constants; `false` collapses consecutive bare constants to single newlines (`\n`) while keeping blank lines around docblocks/attributes/other members. |
| **`blank_line_between_properties`** | `true` | `true` keeps a blank line (`\n\n`) between class properties; `false` collapses consecutive bare properties to single newlines (`\n`, including after `sort_properties`) while keeping blank lines around docblocks/attributes, after hooked `{ ... }` properties, and before other members. |
| **`multiline_docblocks`** | `false` | When `true`, expands single-line `/** ... */` docblocks on declarations into multi-line form. Inline expression docblocks (e.g. `(/** @var int */ $x)`) are left untouched. |
| **`sort_imports`** | `false` | `false`, `'alpha'` (or `true`), or `'length'`. Sorts contiguous namespace-level `use` blocks in PER-CS 3 order (class → function → const), including single-line group `use` imports and braced namespaces. Preserves trailing same-line comments, stops at standalone comment dividers, and leaves trait `use` and closure `use (...)` untouched. |
| **`new_without_parentheses`** | `false` | `false`, `true`, or `'auto'` (enabled when `\PHP_VERSION_ID >= 80400`). Unwraps dereferenced `new` expressions: `(new Foo())->bar()` → `new Foo()->bar()`, `(new Foo)->bar()` → `new Foo()->bar()` (inserting required `()`), `(new Box<int>)->get()` → `new Box<int>()->get()`, and `(new class {})->hi()` → `new class {}->hi()`. Leaves non-dereferenced, call-arg, docblock-annotated, property-class (`(new $obj->cls())->run()`), and compound expressions untouched. |
| **`sort_methods`** | `false` | `false`, `true` (`['construct', 'magic', 'public', 'protected', 'private']`), or a custom list drawn from the **29** lifecycle, abstract, visibility, static, and `short`/`long` buckets. See below. |
| **`sort_properties`** | `false` | `false`, `true` (`['public', 'protected', 'private']`), or a custom list of buckets. See below. |
| **`exclude`** | `[]` | List of glob patterns (same syntax as `exclude` / `lang.exclude`, matched via `PathMatcher`) to skip in `tphp fmt` and LSP formatting without excluding those files from `tphp build`. Applies to default discovery, directory targets, explicit file arguments, and editor format requests. |

> **CI note on `new_without_parentheses => 'auto'`:** If local machines and CI run different PHP versions (e.g. PHP 8.4 locally and PHP 8.3 in CI), `'auto'` can produce different output across environments. Prefer explicit `true` or `false` when your team spans PHP versions.

### Member Sorting (`sort_methods` & `sort_properties`)

Both sorters are **opt-in**, **stable** within each bucket, and run as pure `\PhpToken` pre-passes alongside `PrimaryConstructorFormatter::normalizeBody()` and `LineWrapper` (`ImportSorter` → `ClassPropertySorter` → `ClassMethodSorter` → `NewParenSimplifier` → `PrimaryConstructorFormatter::normalizeBody()` → `emit()` → `LineWrapper`):

* **Available `sort_methods` buckets (29 total):**
  * *Lifecycle & magic:* `'construct'`, `'destruct'`, `'magic'`, `'magic_short'`, `'magic_long'`
  * *Abstract:* `'abstract'`
  * *Static:* `'static'`, `'static_short'`, `'static_long'`, `'public_static'`, `'public_static_short'`, `'public_static_long'`, `'protected_static'`, `'protected_static_short'`, `'protected_static_long'`, `'private_static'`, `'private_static_short'`, `'private_static_long'`
  * *Visibility:* `'public'`, `'public_short'`, `'public_long'`, `'protected'`, `'protected_short'`, `'protected_long'`, `'private'`, `'private_short'`, `'private_long'`
  * *Global body kind:* `'short'`, `'long'`
* **Method body classification & precedence:**
  * Classification is purely syntactic: `=> expr;` (`T_DOUBLE_ARROW`, including multi-line `=> match (...) { ... };` and `void`/`never` short methods) is `'short'`; `{ ... }` (including single-line `{ return 1; }` and `{}`) is `'long'`; `;` is `'abstract'`.
  * `ClassMethodSorter::resolveBucketRank()` picks the first matching bucket in order: `'construct'` → `'destruct'` → `'abstract'` (explicit only) → `'magic_{body}'` → `'magic'` → `'{vis}_static_{body}'` → `'{vis}_static'` → `'static_{body}'` → `'static'` → `'{vis}_{body}'` → `'{vis}'` → `'{body}'` → fallback (unmatched methods placed after listed buckets).
  * When `'abstract'` is not explicitly listed, `;` methods fall back to `'short'` so compact abstract signatures stay at the top of each visibility group rather than sinking below `{ ... }` methods (and inside interfaces all methods use `;`, making it a no-op).
  * Common `sort_methods` presets (there is no separate `sort_methods_body` key):
    * Visibility-first with short methods first in each group: `['construct', 'magic', 'public_short', 'public_long', 'protected_short', 'protected_long', 'private_short', 'private_long']`
    * Short methods first globally: `['construct', 'magic', 'public_short', 'protected_short', 'private_short', 'public_long', 'protected_long', 'private_long']`
    * Body-only grouping: `['construct', 'short', 'long']` (or `['short', 'long']`)
* **Available `sort_properties` buckets:** `'static'`, `'public_static'`, `'protected_static'`, `'private_static'`, `'public'`, `'protected'`, `'private'`.
* **Attached metadata moves together:** Docblocks (`/** ... */`), `#[Attributes]`, and trailing same-line `//` comments move with their member.
* **Safe barriers:** Standalone `//` / `/* ... */` section comments, unattached docblocks, primary constructor `init {}` blocks, and interleaved non-matching members (e.g. properties/constants between methods, or methods/constants between properties) split sorting runs so section banners are never orphaned.
* **Nested & `.tphp` / PHP 8.4 aware:** Handles `class`, `interface`, `trait`, `enum`, nested anonymous classes (including inside `init {}`), short methods (`=> expr;`, including `match` bodies), properties initialized with short function closures, `.tphp` return shapes / `mutates`, PHP 8.4 property hooks, and asymmetric visibility (`public private(set)` and shorthand `private(set)` sort by their `public` read visibility; legacy `var` sorts as `public`).
* **Separate opt-in for properties:** Property declaration order is observable at runtime in PHP (`json_encode()`, `get_object_vars()`, `serialize()`, `Reflection`), so `sort_properties` is independent from `sort_methods`. **Promoted constructor and primary constructor properties are never reordered.**

## Incremental Manifest Cache

`tphp fmt` maintains a per-project manifest (`tphp-fmt-<hash>.json`) in the **system temp directory** (never polluting your repository) to skip already-formatted files on repeat runs:

* Tracks `schema_version`, `transpiler_version`, `options_hash` (including CLI `--tabs`/`--tab-size` overrides, explicit override keys so CLI/config overrides invalidate properly against `.editorconfig`, `FormatOptions::FORMATTER_VERSION` (currently `'8'`), `primary_constructor_brace`, `primary_constructor_body`, `sort_methods`, the resolved `new_without_parentheses` boolean, and a fingerprint of all governing `.editorconfig` files), `saved_at`, and per-file `mtime`, `size`, and `sha1`.
* Changing `lang.fmt.exclude` does **not** invalidate cached entries for unrelated files, because excluded paths are filtered before cache lookup. If a file is later un-ignored after being edited, its changed `mtime`/`size`/`sha1` still triggers formatting.
* Uses a fast `mtime + size` stat check (with a racy same-second guard `mtime < saved_at - 1`) and falls back to `sha1` to catch older-mtime `git checkout` changes and same-second edits.
* Only records clean files in the manifest; in `--check` mode, dirty files are never cached (and any stale cache entry for them is evicted).
* Explicit file/directory runs preserve cached entries for unrelated files, while project-wide runs prune deleted files.
* Corrupt JSON, schema/version mismatches, config changes, or `.editorconfig` edits invalidate transparently. Pass `--no-cache` to bypass the manifest completely.

## Safety Guarantees & Limitations

* **Skips unchanged files:** Never rewrites files whose output already matches disk content, keeping file `mtime`s and caches intact.
* **Never touches vendor extensions:** `FmtCommand` passes `includeExtensions: false`, so registered third-party extension `lang.paths` are never reformatted.
* **Respects formatter-only exclusions:** Files matching `lang.fmt.exclude` are skipped on CLI default discovery, directory targets, explicit file arguments, and LSP format requests while remaining included in `tphp build` and runtime enforcement.
* **Fail-safe on invalid or mixed files:** Returns input completely unchanged (and `[]` LSP edits) if delimiters are unbalanced, if an interpolated string/heredoc is unclosed, if the file is a mixed HTML template, if tolerant `.tphp` transpilation reports any error, **or if `nikic/php-parser` detects a plain PHP syntax error** in the transpiled output.
* **Docblock & comment contents:** Re-indents block comments cleanly to match their surrounding scope (and expands single-line declaration docblocks when `multiline_docblocks` is enabled), but does not rewrite or re-align `@tag` internals inside PHPDoc comments.
* **`.tphp` files only:** Targets `.tphp` files; plain `.php` files are ignored (use Pint or PHP-CS-Fixer for `.php`, and remember to exclude `dist/` from them).

## CI Integration

Add a format check step to your CI pipeline:

```yaml
- name: Check .tphp Formatting
  run: vendor/bin/tphp fmt --check src/ tests/
```

## Editor Formatting

When running `tphp lsp`, `textDocument/formatting` and `textDocument/rangeFormatting` are served directly by `Formatter` using minimal line-diff LSP `TextEdit`s without forwarding upstream:

* `FormatOptions::forProjectRoot()` memoizes `typephp.php` `lang.fmt` by `filemtime()` and layers governing `.editorconfig` settings via `withEditorConfigForFile()`, so live edits to either file take effect without restarting the LSP.
* Files matching `lang.fmt.exclude` return `[]` edits so editor format-on-save leaves them untouched.
* Explicit `indent_size` / `use_tabs` in `typephp.php` override `.editorconfig` and editor settings; otherwise `.editorconfig` takes priority over editor `tabSize` / `insertSpaces`.
* Range-unsafe whole-file reordering (`sort_imports`, `sort_methods`, `sort_properties`) is automatically disabled during `textDocument/rangeFormatting`, while `primary_constructor_body` (matching `new_without_parentheses` and `primary_constructor_brace`) remains active.

See [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors).
