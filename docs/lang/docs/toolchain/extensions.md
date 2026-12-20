---
title: "Extensions (lang.paths Whitelisting)"
description: "Author reusable .tphp packages by whitelisting lang.paths through TypePHP's ExtensionInterface with strict safety isolation."
---

# Extensions (`lang.paths` Whitelisting)

Package authors shipping `.tphp` source files can let consumers opt in cleanly through the existing `TypePHP\Extension\ExtensionInterface` (no changes required in `typephp/typephp`).

For general extension authoring and runtime `include` / `stubs` rules, see the core [Building Extensions](/docs/advanced/extensions) guide.

## Declaring `lang.paths` in an Extension

Return `'lang' => ['paths' => [...]]` alongside your standard `'include'` and `'stubs'` entries:

```php:line-numbers
<?php

declare(strict_types=1);

namespace Acme\Collections;

use TypePHP\Extension\ExtensionInterface;

final class TypePHPExtension implements ExtensionInterface
{
    /**
     * @return array<string, mixed>
     */
    public function getConfig(): array
    {
        return [
            'include' => [
                'vendor/acme/collections/src/**',
            ],
            'stubs' => [
                __DIR__ . '/../stubs/Collections.stub',
            ],
            'lang' => [
                'paths' => [
                    'vendor/acme/collections/src/**',
                ],
            ],
        ];
    }
}
```

End-users register your extension inside `typephp.php`:

```php:line-numbers
return [
    'extensions' => [
        \Acme\Collections\TypePHPExtension::class,
    ],

    'exclude' => ['vendor/**'],

    'lang' => [
        'paths' => ['src/**'],
    ],
];
```

## Safety & Isolation Rules

`Build\Config::getExtensionPaths()` enforces strict boundaries on extension-supplied config:

* **Whitelist-only authority:** Extensions can only append to `lang.paths`. Any `lang.exclude`, `lang.out_dir`, or `lang.hooks` keys returned by an extension are ignored.
* **Public API stability:** `Lang::getConfig()`'s return shape remains unchanged.
* **User excludes always win:** `Builder::findSourceFiles()` strips only the broad default `'vendor/**'` exclude for extension roots. Specific user exclusions (such as `'vendor/acme/collections/src/Skipped.tphp'` or `'vendor/acme/collections/**'`) always take precedence.

## How CLI Commands Treat Extension Paths

| Command | Behavior for Extension `lang.paths` |
| :--- | :--- |
| **`tphp build`** | Compiles `.tphp` files inside extension `lang.paths` alongside user `lang.paths`. |
| **`tphp build --out=dist`** | Checks both raw and canonicalized project roots; maps out-of-root or symlinked extension files into `<out_dir>/_external/...` (neutralizing drive colons and `..` segments) so directory structure is preserved without `basename()` collisions. |
| **`tphp fmt`** | Passes `includeExtensions: false`, so third-party extension packages are **never** reformatted. |
| **`tphp clean`** | `Builder::assertSafeCleanDir()` protects both user and extension source roots from accidental deletion. |
