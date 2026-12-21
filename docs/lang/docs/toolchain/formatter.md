---
title: "Formatter (tphp fmt)"
description: "Format .tphp files with the linear-time, regex-free PSR-12 and PER-CS 2.0 formatter supporting generics, shapes, multi-line short closures, and PHP 8.4 hooks."
---

# Formatter (`tphp fmt`)

`tphp fmt` is a built-in, linear-time, token-based, **100% regex-free** formatter built on `TokenStream::fromTokens()` and O(1) `seek()` lookahead.

## Usage & Flags

```bash
vendor/bin/tphp fmt                     # Formats configured lang.paths
vendor/bin/tphp fmt src/ app/File.tphp  # Formats specific files or directories
vendor/bin/tphp fmt --check src/        # CI mode: exits 1 if any file needs formatting
vendor/bin/tphp fmt --dry-run src/      # Alias for --check
vendor/bin/tphp fmt --tab-size=2 src/   # Use 2 spaces per indent level (default: 4)
vendor/bin/tphp fmt --tabs src/         # Indent with tabs instead of spaces
```

| Flag | Behavior |
| :--- | :--- |
| **`--check` / `--dry-run`** | Leaves files untouched and exits with code `1` if any file would change. |
| **`--tab-size=N`** | Sets spaces per indentation level (`1` to `16`). |
| **`--tabs`** | Uses tab characters for indentation. |
| **`[file.tphp\|dir ...]`** | Optional explicit targets. Defaults to user `lang.paths` from `typephp.php`. |

## What It Formats

Follows PSR-12 / PER-CS 2.0 conventions along with `.tphp`-specific constructs:

* Generic class, interface, trait, enum, function, and method declarations (`<covariant T of Bound = Default>`)
* Array shapes and return-shape spacing (`: array{id: int} { ... }`)
* Arrow callables (`(T) => R|null`)
* `type` and `import type` aliases
* `mutates` and `out` parameters
* PHP 8.5 pipe chains (`|>`) and typed local declarations
* **Multi-line short closures (`fn (...) { ... }`):** keeps `};`, `},`, `})`, and `}]` attached and preserves clean spacing before `{`
* PHP 8.4 property hooks and asymmetric visibility

## Safety Guarantees & Limitations

* **Skips unchanged files:** Never rewrites files whose output already matches disk content, keeping file `mtime`s and caches intact.
* **Never touches vendor extensions:** `FmtCommand` passes `includeExtensions: false`, so registered third-party extension `lang.paths` are never reformatted.
* **Fail-safe on invalid or mixed files:** Returns input completely unchanged if delimiters are unbalanced, if the file is a mixed HTML template, or if tolerant re-transpilation reports any error.
* **Docblock & comment contents:** Re-indents block comments cleanly to match their surrounding scope, but does not rewrite or re-align `@tag` internals inside PHPDoc comments.
* **`.tphp` files only:** Targets `.tphp` files; plain `.php` files are ignored (use Pint or PHP-CS-Fixer for `.php`).

## CI Integration

Add a format check step to your CI pipeline:

```yaml
- name: Check .tphp Formatting
  run: vendor/bin/tphp fmt --check src/ tests/
```

## Editor Formatting

When running `tphp lsp`, `textDocument/formatting` and `textDocument/rangeFormatting` are served directly by `Formatter` using minimal line-diff LSP `TextEdit`s without forwarding upstream. See [LSP Proxy & Editor Setup](/lang/docs/ide/lsp-and-editors).
