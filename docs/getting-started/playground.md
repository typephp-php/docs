---
title: "Playground Guide"
description: "Guide to the in-browser PHP 8.5 WebAssembly Playground: .php and .tphp multi-file tabs, zero-config autoloading, Compiled PHP view, .stub overrides, autocompletion, go-to-definition, and sharing."
---

# Playground Guide

The [TypePHP Playground](/playground) is a full in-browser PHP 8.5 WebAssembly IDE running both the real **TypePHP** runtime engine and the **`typephp/lang` (`.tphp`)** transpiler directly inside a browser Web Worker. Nothing is sent to a backend server for execution, and you can test single scripts, mixed `.php` and `.tphp` multi-file workspaces, stub overrides, SQLite queries, Phase 1 **Compiled** output, Phase 2 **Transformed** ASTs, and Audit Mode reports with zero local installation.

---

## Multi-File Workspaces & Tabs

The Playground supports multi-file projects through the horizontal file tab bar directly above the editor:

* **Entry Point (`index.php` / first runnable tab):** Executes first when you click **Run** (or press `Ctrl+Enter` / `Cmd+Enter`). The pinned entry tab stays first and cannot be deleted.
* **Add Files (`+ New File`):** Creates a new tab and immediately opens inline rename mode, create either a `.php` file (`Models.php`) or a `.tphp` file (`Collection.tphp`).
* **Rename Files:** Double-click any non-pinned tab to rename it. You can use flat filenames like `Models.php` / `Box.tphp`, virtual nested paths like `App/Models/User.tphp`, or special paths like `stubs/Vendor.stub` and `vendor/Acme/Legacy.php`. Renaming a tab between `.php` and `.tphp` switches transpilation, syntax highlighting, and toolbar views automatically.
* **Delete Files (`×`):** Removes a secondary tab and cleans it from the virtual filesystem on the next run.

---

## Non-PSR-4 Classmap Autoloading (No `require` Needed)

In standard Composer projects, PSR-4 requires one class per file and matching directory paths for every namespace. To keep prototyping fast and frictionless, the Playground uses a **zero-config classmap autoloader** built with PHP's native `\PhpToken::tokenize()`.

### What This Means in Practice

1. **Multiple classes in a single file work automatically:** You can place `User`, `Product`, `Order`, an interface, and an enum inside a single tab like `Models.php` or `Models.tphp`, and call any of them from any other tab without writing `require` or `include`.
2. **Filenames do not need to match namespaces:** A tab named `Models.tphp` can declare `namespace App\Domain\Entities;`, and `index.php` can import `use App\Domain\Entities\User;` immediately.
3. **Virtual folders are optional:** Naming a tab `Repositories/UserRepository.tphp` works just as smoothly as `UserRepository.tphp`, and preserves the exact relative path in stack traces and Audit Reports.
4. **Full TypePHP pipeline across all tabs:** Every non-vendor `.tphp` tab is transpiled via `typephp/lang` first, and every non-vendor `.php` and `.tphp` tab is AST-transformed by TypePHP before execution, so `.php` and `.tphp` tabs interoperate freely across interfaces, traits, generics, and zero line-drift stack traces.

<script setup>
const nonPsr4DemoFiles = {
  'index.php': `<?php

declare(strict_types=1);

use App\\Domain\\User;
use App\\Domain\\Product;
use App\\Domain\\Collection;
use function App\\Helpers\\describeItem;

/** @var Collection<User> */
$users = new Collection();
$users->add(new User('Alice'));

echo describeItem($users->items[0]) . "\\n\\n";

echo "Adding Product into Collection<User>...\\n";
$users->add(new Product('SKU-100'));`,

  'Models.php': `<?php

declare(strict_types=1);

namespace App\\Domain;

class User
{
    public function __construct(public string $name) {}
}

class Product
{
    public function __construct(public string $sku) {}
}

/**
 * @template T
 */
class Collection
{
    /** @var array<int, T> */
    public array $items = [];

    /**
     * @param T $item
     */
    public function add(mixed $item): void
    {
        $this->items[] = $item;
    }
}`,

  'helpers.php': `<?php

declare(strict_types=1);

namespace App\\Helpers;

use App\\Domain\\User;

/**
 * @return non-empty-string
 */
function describeItem(User $user): string
{
    return "✓ Verified user: {$user->name}";
}`
}

const tphpTabDemoFiles = {
  'index.tphp': `<?php

use App\\Collections\\Box;
use App\\Models\\User;
use App\\Models\\Product;

// Box.php is a standard plain .php tab using PHPDoc @template, zero changes needed!
$users = new Box<User>();
$users->add(new User('Alice'));
echo "✓ Added user: {$users->items[0]->name}\\n\\n";

echo "Attempting to add Product into Box<User>...\\n";
$users->add(new Product('SKU-100'));`,

  'Box.php': `<?php

declare(strict_types=1);

namespace App\\Collections;

/**
 * @template T
 */
class Box
{
    /** @var list<T> */
    public array $items = [];

    /** @param T $item */
    public function add(mixed $item): void
    {
        $this->items[] = $item;
    }
}`,

  'Models.tphp': `<?php

namespace App\\Models;

class User
{
    public function __construct(public non-empty-string $name) {}
}

class Product
{
    public function __construct(public non-empty-string $sku) {}
}`
}
</script>

<TypePHPSnippet title="Multi-Class File & Function Helper Autoloading" :files="nonPsr4DemoFiles" />

---

## Standalone Functions & Top-Level Constants

PHP's native `spl_autoload_register()` only autoloads classes, interfaces, traits, and enums. It cannot autoload standalone functions or top-level constants.

To eliminate manual `require` boilerplate, the Playground scans every secondary `.php` and `.tphp` tab during boot:

* **Standalone functions (`function helper()`)** and **top-level constants (`const API_VERSION = 'v2';`)** are detected automatically and pre-loaded via `require_once` before the entry tab executes, similar to Composer's `"autoload": { "files": [...] }`.
* **Mixed files** that contain both classes and standalone functions or constants also pre-load cleanly with zero duplicate declaration errors.
* **Explicit `require_once` still works:** The working directory and `include_path` point directly to the transformed workspace, so writing `require_once 'helpers.php';` (or `helpers.tphp`) resolves cleanly to the instrumented file.

---

## Using `.tphp` Tabs (Zero-Config `typephp/lang` Support)

You can use [TypePHP Lang (`.tphp`)](/lang/) in any Playground workspace with **zero setup**, just create a new tab ending in `.tphp` or double-click any existing secondary `.php` tab and rename its extension to `.tphp`:

* **Seamless JIT transpilation:** Every `.tphp` tab (for example, `Collection.tphp` or `App/Models/User.tphp`) displays the cyan `tphp` badge/dot and is transpiled by `typephp/lang` right before TypePHP Phase 2 instrumentation runs. No config toggle or build step is needed.
* **Automatic `strict_types=1`:** Just like local `.tphp` execution, `declare(strict_types=1);` is injected automatically on line 1.
  * *Heads-up when renaming a `.php` tab to `.tphp`:* Code relying on weak-mode scalar coercion (such as passing `'42'` to `int` or `123` to `strlen()`) will throw a strict `TypeError` once renamed to `.tphp`.
* **Mix `.tphp` and `.php` freely:** A `.tphp` tab can instantiate, extend, and import aliases from standard PHPDoc `.php` tabs using `<...>` syntax directly (and `.php` tabs can consume `.tphp` classes normally). See [PHP & PHPDoc Interop](/lang/docs/toolchain/php-interop).
* **Compiled PHP view:** Selecting any `.tphp` tab adds a **Compiled** toggle next to **Source** / **Edit** / **Transformed**, letting you inspect the exact Phase 1 PHP 8.3+ + PHPDoc output alongside Phase 2 AST-transformed code, all at exact 1-to-1 line numbers. The toggle hides automatically when switching back to a plain `.php` tab.
* **`.tphp`-aware editor:** The Edit/CodeMirror view automatically switches to the dedicated `.tphp` syntax highlighter on `.tphp` tabs, with async `.tphp` completions covering type positions, generics, refinements, and `import type`.

Try switching between **Source**, **Compiled**, **Transformed**, and **Run** in this mixed `.tphp` + `.php` example:

<TypePHPSnippet title="Mixed .tphp and .php Workspace" :files="tphpTabDemoFiles" />

For the full `.tphp` syntax reference, see [Generics, Bounds & Variance](/lang/docs/syntax/generics-and-variance), [Multi-Line Short Closures](/lang/docs/syntax/multi-line-short-closures), and [Type Aliases & Imports](/lang/docs/syntax/type-aliases-and-imports).

---

## Special File Conventions (`.stub` & `vendor/`)

Two filename conventions receive special treatment in the Playground so you can test advanced TypePHP architecture features in the browser:

| File Pattern | Tab Badge | Playground Behavior |
| :--- | :--- | :--- |
| **`*.stub`** or **`*.stub.php`** | `stub` | Automatically registered in TypePHP's `stubs` configuration. Not executed or added to the classmap, letting you override DocBlocks on `.php` / `.tphp` tabs or reify built-in PHP C classes and functions. See [Stub Files](/docs/advanced/stubs) and [Native PHP & C Extensions](/lang/docs/toolchain/native-php-and-stubs). |
| **`vendor/...`** | `vendor` | Automatically excluded from AST transformation and left as raw native PHP, letting you test [Vendor Isolation & Path Filtering](/docs/advanced/vendor-and-path-filtering) (`.tphp` tabs can still call `@template` classes inside `vendor/` with `<T>` syntax). |

---

## Editor Ergonomics & Keyboard Shortcuts

The Playground editor (built on CodeMirror 6) includes tailored PHP, PHPDoc, and `.tphp` tooling:

| Action / Shortcut | Behavior |
| :--- | :--- |
| **`Ctrl + Enter`** / **`Cmd + Enter`** | Runs the workspace starting from the entry tab. |
| **`/**` + `Enter`** | Expands a full PSR-12 aligned DocBlock with your cursor on the middle `* ` line. |
| **`* ...` + `Enter`** | Continues the DocBlock with `* ` and preserves inner indentation for multi-line `array{ ... }` shapes. |
| **`*/` + `Enter`** | Strips the 1-space DocBlock alignment so the next line aligns cleanly with `class` or `function`. |
| **PSR-12 Header + `Enter`** | Pressing `Enter` after `class`, `interface`, `trait`, `enum`, `function`, or a closing parameter `)` keeps the cursor aligned for Allman `{` braces, and pressing `Enter` inside `{}` indents 4 spaces. |
| **Format Code (Toolbar)** | Formats the active tab with 4-space PSR-12 indentation, aligned DocBlocks, nested array shapes, and PHP 8.5 `|>` pipe chains. |
| **Mouse Hover** | Shows a compact declaration signature preview and clickable `file:line` badge for symbols across all open tabs. |
| **`Ctrl + Click`** / **`Cmd + Click`** / **`F12`** | Jumps directly to the declaring file tab, scrolls to the exact line, and briefly highlights the declaration. |
| **`Ctrl + Space`** | Opens autocomplete manually anywhere (including inside strings or comments). |

### Scope-Aware Cross-File Autocompletion

Autocomplete runs synchronously across all open `.php` tabs (plus async `.tphp` completions inside `.tphp` tabs) without interrupting typing inside strings or single-line comments:

* **Inside `/** ... */` DocBlocks:** Triggers immediately on `@` for all TypePHP, `@template-*`, `@phpstan-*`, `@psalm-*`, and `@typephp-*` tags, plus refined types (`positive-int`, `non-empty-string`, `list<>`, `array{}`, `key-of<>`, `int-mask-of<>`) with automatic cursor placement inside brackets.
* **Inside `.tphp` tabs:** Completes `.tphp` type positions, generic arguments, built-in refinements, and `import type` statements asynchronously.
* **Imports:** Typing `use `, `use function `, or `use const ` suggests fully qualified symbols from all open tabs.
* **Members (`->`, `?->`, `::`):** Resolves `TypePHP::` facade methods, `$this->` / `self::` / `static::` scoped to the enclosing class, and `$var->` narrowed across `extends`, `implements`, and `use Trait` hierarchies in sibling tabs.
* **Variables (`$`):** Strictly scoped to the active function, closure, or global scope so local parameters never leak into unrelated scopes.

---

## Transformed Source, Config & Audit Reports

* **Source vs. Compiled vs. Transformed Source:** On `.php` tabs, switch to **Transformed Source** to inspect the exact zero line-drift PHP emitted by TypePHP. On `.tphp` tabs, use **Compiled** (Phase 1 PHP 8.3+) and **Transformed Source** (Phase 2 runtime guards) side by side. Toggle **Eliminate Proven Checks** inside **Config** to compare [Compile-Time Check Elimination](/docs/advanced/compile-time-elimination) live.
* **Engine Configuration (`Config`):** Toggle TypePHP enforcement ON/OFF (try turning it OFF with `.tphp` tabs to preview erased-only mode!), switch between **Throw**, **Warn**, and **Report** violation modes, test **Full O(n)** vs. **Hybrid O(1)** array validation, enable GDPR value redaction, or toggle individual `@var` inline variable categories.
* **Audit Report Viewer:** When **Report** mode is active, violations appear in the **Audit Report** drawer tab with interactive diff cards, raw formatted JSON, one-click Copy JSON, and JSON file download. See [Violation Reporting & Auditing](/docs/testing/violation-reporting).

---

## Sharing & Reproducing Issues

* **Auto-Saved Drafts:** Your tabs (including `.tphp` and `.stub` files), active file, title, and engine settings are automatically persisted to `localStorage` as you type.
* **One-Click Share Links:** Clicking the **Share** button generates a shortlink (`https://typephp.dev/playground#r=...`) that preserves every open tab, custom config setting, title, and report view mode (with an automatic compressed URL fallback `#c=...` if offline).
* **Bug Reports:** If you encounter an edge case in TypePHP or `typephp/lang`, create a minimal multi-file reproduction in the Playground, click **Share**, and paste the link directly into a [GitHub Issue](https://github.com/typephp-php/typephp/issues) (or [`typephp-php/lang` Issues](https://github.com/typephp-php/lang/issues) for `.tphp` transpiler issues).
