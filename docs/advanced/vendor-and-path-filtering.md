---
title: "Vendor Isolation & Path Filtering"
description: "Control which PHP files TypePHP instruments using longest-match glob specificity, single-file overrides, and vendor DocBlock isolation."
---

<script setup>
const vendorExclusionFiles = {
  'index.php': `<?php

declare(strict_types=1);

use LegacySdk\\LegacyClient;
use App\\StrictService;

$vendorClient = new LegacyClient();
echo "✓ Excluded vendor/ file bypassed check: " . $vendorClient->connect(-1) . "\\n\\n";

$appService = new StrictService();
echo "Calling included App/StrictService with -1...\\n";
$appService->connect(-1);`,

  'vendor/LegacySdk/LegacyClient.php': `<?php

declare(strict_types=1);

namespace LegacySdk;

class LegacyClient
{
    /**
     * @param positive-int $retries
     */
    public function connect(int $retries): string
    {
        return "Connected (retries={$retries})";
    }
}`,

  'App/StrictService.php': `<?php

declare(strict_types=1);

namespace App;

class StrictService
{
    /**
     * @param positive-int $retries
     */
    public function connect(int $retries): string
    {
        return "Connected (retries={$retries})";
    }
}`
}

const vendorIsolationFiles = {
  'index.php': `<?php

declare(strict_types=1);

use App\\ProductController;

$controller = new ProductController();

echo "✓ Inherited method ignored buggy vendor parent DocBlock: " . $controller->listItems(0) . "\\n\\n";

echo "Calling app method with negative product ID...\\n";
$controller->findProduct(-5);`,

  'vendor/ThirdParty/BaseController.php': `<?php

declare(strict_types=1);

namespace ThirdParty;

abstract class BaseController
{
    /**
     * @param positive-int $page
     */
    public function listItems(int $page): string
    {
        return "page={$page}";
    }
}`,

  'App/ProductController.php': `<?php

declare(strict_types=1);

namespace App;

use ThirdParty\\BaseController;

class ProductController extends BaseController
{
    public function listItems(int $page): string
    {
        return "products_page_{$page}";
    }

    /**
     * @param positive-int $id
     */
    public function findProduct(int $id): string
    {
        return "product_{$id}";
    }
}`
}
</script>

# Vendor & Path Filtering

TypePHP provides surgical control over which files are intercepted and type-checked. Using pattern specificity, you can whitelist specific vendor packages, blacklist single legacy files, and isolate your application from third-party vendor docblock errors.

> **Package Authors & Extensions:** Building a third-party package or framework integration and want to automatically whitelist your package directory without requiring users to edit `typephp.php`? See the [TypePHP Extensions](/docs/advanced/extensions) guide.

::: tip Interactive Multi-File Vendor Sandboxes
Both sandboxes below run live in **PHP 8.5 WebAssembly**. Any tab located under `vendor/` is automatically excluded by `FileFilter` and left untransformed, while tabs under `App/` are strictly enforced.
* Switch to a `vendor/...` tab and click **Transformed** to verify that zero runtime checks are injected into excluded vendor files.
* Click **↗** to open the tabs in the full-screen Playground and try renaming a `vendor/` tab outside `vendor/` to see enforcement activate immediately.
:::

---

## The Pattern Specificity Algorithm

When a file path matches both an `include` pattern and an `exclude` pattern, TypePHP determines the outcome by calculating **pattern specificity length** (`strlen($pattern)`):

**`Winning Pattern = max(Specificity Length)`**

* **Longer Pattern Wins:** A more specific pattern like `'vendor/acme/package/**'` (length 22) takes precedence over a broader glob like `'vendor/**'` (length 9).
* **Single File Override:** A specific file path like `'src/Legacy/UnsafeFile.php'` (length 25) takes precedence over a directory glob like `'src/**'` (length 6).
* **Tie-Breaker:** If pattern lengths are equal, `exclude` takes precedence to ensure application safety.

---

## Excluded Vendor Code vs. Included App Code

By default, `vendor/**` is excluded so third-party packages run at 100% native PHP speed with zero AST parsing or runtime validation overhead, while your application directories (`src/**`, `app/**`) remain strictly guarded:

<TypePHPSnippet
  title="Vendor Exclusion vs. Included Application Code"
  :files="vendorExclusionFiles"
/>

---

## Vendor Package Whitelisting

To opt a specific third-party vendor package into runtime enforcement (for example, reifying Doctrine or Ramsey collections), add its package path to your `include` configuration:

```php
return [
    'include' => [
        'src/**',
        'app/**',
        'vendor/acme/domain-models/**',
    ],

    'exclude' => [
        'vendor/**',
        'storage/**',
    ],
];
```

### How TypePHP Evaluates This

* **`vendor/acme/domain-models/src/User.php`**:
  * Matches `include`: `'vendor/acme/domain-models/**'` (Length: 28)
  * Matches `exclude`: `'vendor/**'` (Length: 9)
  * **Result:** `28 > 9` -> **Included and Type-Checked!**

* **`vendor/guzzlehttp/guzzle/src/Client.php`**:
  * Matches `include`: None
  * Matches `exclude`: `'vendor/**'` (Length: 9)
  * **Result:** **Excluded and Ignored!**

---

## Single-File Whitelisting & Blacklisting

Pattern specificity allows you to target or exclude individual PHP files with single-file precision:

### Single-File Whitelisting (Inside Excluded Folder)

Whitelist a single file inside `vendor/` without transforming the rest of the package:

```php
'include' => [
    'vendor/monolog/monolog/src/Monolog/Logger.php',
],
'exclude' => [
    'vendor/**',
],
```

### Single-File Blacklisting (Inside Included Folder)

Blacklist a single legacy file inside an included application directory:

```php
'include' => [
    'src/**',
],
'exclude' => [
    'src/Legacy/UnsafeFile.php',
    'vendor/**',
],
```

> **Granular Code Suppression:** Need to skip type enforcement on a specific method or file without editing path configuration? See the [Ignore Annotations](/docs/advanced/ignore-annotations) guide for `@typephp-ignore` and `@typephp-ignore-file` docblock tags.

---

## Vendor DocBlock Isolation (Preventing DocBlock Bleed)

Third-party vendor libraries often contain outdated, loose, or buggy PHPDoc annotations. If your application class extends a vendor class, inheriting those vendor docblocks could trigger unexpected `TypeError` exceptions in your code.

TypePHP prevents this via **Vendor Isolation**:

* When `ContractParser` resolves method or property inheritance, it checks `FileFilter::isFileExcluded()` on each parent class and interface file.
* If a parent class or interface is located inside an excluded folder (such as `/vendor/`), TypePHP **ignores its inherited docblocks**.
* Your application methods declared in included directories remain fully enforced, keeping your codebase insulated from third-party vendor docblock bugs.
* If you *do* want to supply corrected contracts for a third-party vendor class, override them cleanly using [Stub Files](/docs/advanced/stubs).

In the live sandbox below, `App\ProductController` extends `vendor/ThirdParty/BaseController.php`, which contains an overly strict `@param positive-int $page` DocBlock. Because the parent lives under `vendor/`, TypePHP isolates `listItems(0)` from the vendor DocBlock while still enforcing `findProduct(-5)` declared in `App/ProductController.php`:

<TypePHPSnippet
  title="Vendor DocBlock Isolation (No DocBlock Bleed)"
  :files="vendorIsolationFiles"
/>

---

## Automatic Non-PHP File Exclusion

Non-PHP files (`.json`, `.md`, `.css`, `.xml`, `.html`) are automatically rejected by `FileFilter` and `StreamWrapper` before glob evaluation occurs, ensuring zero performance overhead when non-PHP assets are loaded by your application.
