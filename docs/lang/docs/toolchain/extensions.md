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

::: tip Reifying C Extensions & Native PHP APIs via Extension Stubs
Bundled `'stubs'` work for both Composer packages and PHP's internal C classes or extensions (`ext-pdo`, `ext-redis`, `ext-imagick`, `ArrayObject`, etc.). Shipping a `.stub` file for a C extension lets consumers apply `<...>` generics and refined contracts directly in both `.tphp` and `.php` with zero C extensions or FFI. See [Native PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs).
:::

## Safety & Isolation Rules

`Build\Config::getExtensionPaths()` enforces strict boundaries on extension-supplied config:

* **Whitelist-only authority:** Extensions can only append to `lang.paths`. Any `lang.exclude`, `lang.out_dir`, `lang.emit_autoload`, `lang.copy_php`, `lang.files`, `lang.rewrite_requires`, or `lang.hooks` keys returned by an extension are ignored.
* **User excludes always win:** `Builder::findSourceFiles()` strips only the broad default `'vendor/**'` exclude for extension roots. Specific user exclusions (such as `'vendor/acme/collections/src/Skipped.tphp'` or `'vendor/acme/collections/**'`) always take precedence.

## How CLI Commands Treat Extension Paths

| Command | Behavior for Extension `lang.paths` |
| :--- | :--- |
| **`tphp build`** | Compiles `.tphp` files inside extension `lang.paths` alongside user `lang.paths`. In default `dist/` mode with `emit_autoload => true`, compiled extension classes are indexed automatically into `dist/autoload.php` (even when `typephp/lang` is uninstalled in production). |
| **`tphp build --out=dist`** | Checks both raw and canonicalized project roots; maps out-of-root or symlinked extension files into `<out_dir>/_external/...` (neutralizing drive colons and `..` segments) so directory structure is preserved without `basename()` collisions. |
| **`tphp build --copy-php`** | Scoped strictly to user `lang.paths`: handwritten `.php` files inside `vendor/` extensions are never copied into `dist/` (Composer loads `vendor/` directly). |
| **`tphp fmt`** | Passes `includeExtensions: false`, so third-party extension packages are **never** reformatted. |
| **`tphp clean`** | `Builder::assertSafeCleanDir()` protects both user and extension source roots from accidental deletion. |

## Publishing Recommendations & Caveats

* **Publishing `.tphp` packages to Packagist:** Library authors who want consumers to run without `typephp/lang` should pre-compile side-by-side (`tphp build --side-by-side`) before tagging releases, or rely on consumers building with `out_dir => 'dist'` + `emit_autoload => true`. Compiling inside `vendor/` in side-by-side mode triggers `vendor_extension_side_by_side` in `BuildAuditor` because a fresh `composer install --no-dev` removes generated `.php` files inside `vendor/`.
* **Relative `require` across `_external/`:** Avoid static `__DIR__`-relative `require` statements crossing from project `src/` into an out-of-root symlinked package mapped under `_external/` (`external_out_dir_require`); use Composer autoloading instead.
