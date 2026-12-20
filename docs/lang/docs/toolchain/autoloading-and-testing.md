---
title: "Composer Autoloading & Testing"
description: "Use .tphp with Composer PSR-4, classmap, and autoload.files, side-by-side .php shadowing, 3-mode bootstrap, and serial or parallel Pest and PHPUnit runs."
---

# Composer Autoloading & Testing

`typephp/lang` plugs directly into Composer's autoloader so you can mix `.tphp` and `.php` files inside the same package and run `*Test.tphp` suites with Pest, PHPUnit, and ParaTest.

## Three-Mode Bootstrap (`Lang::resolveBootMode()`)

When `vendor/autoload.php` loads `src/bootstrap.php`, TypePHP Lang detects the active process mode via `Lang::resolveBootMode($argv)` (performing **zero** runtime shim installation side effects):

| Boot Mode | When Active | Behavior |
| :--- | :--- | :--- |
| **`full`** | Normal scripts, web apps, serial tests, and parallel test workers (`TEST_TOKEN`, `PARATEST`, or `PEST_PARALLEL_WORKER_ID` set) | Calls `Lang::boot()`, or `Lang::bootPreprocessorOnly()` if `auto_boot` is disabled. |
| **`preprocessor`** | Parallel coordinator parent processes (`pest --parallel`, `-p`, `--processes`, `paratest` without worker env vars) | Calls `Lang::bootPreprocessorOnly()`: enables `TphpAutoloader` + Phase 1 `.tphp` transpilation with TypePHP `enabled => false` so `*Test.tphp` discovery succeeds while worker processes run full Phase 1 + Phase 2 checks and write isolated report shards. |
| **`skip`** | Static analysis, formatting, and packaging binaries (`phpstan`, `psalm`, `pint`, `composer`, etc.) | Stands down completely. |

### What `Lang::boot()` Registers

1. Registers `TphpAutoloader` via `spl_autoload_register()`.
2. Hooks `Transpiler::transpile` into `TypePHP::registerPreprocessor('tphp', ..., Transpiler::CACHE_VERSION)` so TypePHP's `CacheManager` automatically invalidates cached `.tphp` outputs whenever `Transpiler::CACHE_VERSION` bumps, even if source file `mtime`s are unchanged.
3. Registers `TphpAutoloader::findFile` via `TypePHP::registerClassLocator()`.
4. Registers `src/` via `TypePHP::registerInternalPath()`.
5. Calls `TypePHP::boot()`.

## Composer Autoload Strategies

| Strategy | How `typephp/lang` Handles It |
| :--- | :--- |
| **PSR-4** | Reads Composer's active `ClassLoader::getPrefixesPsr4()` and `getFallbackDirsPsr4()` (plus `Lang::addPsr4()`). Defers to a side-by-side `.php` file when present. |
| **Classmap** | Reads `autoload.classmap` and `autoload-dev.classmap` from `composer.json` (plus `Lang::addClassMapPath()`). Scans `.tphp` files using `\PhpToken::tokenize()` via `ClassMapScanner`, tracking subdirectory `mtime`s and all `.tphp` files (including 0-class files) for accurate cache invalidation. Symmetrically defers to side-by-side compiled `.php` files when present. |
| **`autoload.files`** | Entries ending in `.tphp` route through TypePHP's `StreamWrapper` automatically. |

::: info Namespace Scanning Safety
`ClassMapScanner` matches only real PHP 8.2+ `namespace` declarations (`namespace Foo;`, `namespace Foo {`, `namespace {`), ignoring relative calls such as `namespace\foo()` and semi-reserved member names (`function namespace()`, `$this->namespace`, `self::namespace`).
:::

### Side-by-Side `.php` Shadowing

When a compiled `.php` file exists beside a `.tphp` file (for example, `src/Box.php` next to `src/Box.tphp` after running `tphp build` with `out_dir => null`), Composer autoloading symmetrically prefers `src/Box.php` for both **PSR-4** and **classmap** lookups.

Run `tphp clean` to remove generated side-by-side `.php` files and switch back to JIT transpilation from `.tphp`.

## Running Pest & PHPUnit (`*Test.tphp`)

Add `.tphp` suffixes to `phpunit.xml` so Pest and PHPUnit discover `.tphp` test files and source coverage paths:

```xml:line-numbers
<testsuites>
    <testsuite name="Unit">
        <directory suffix="Test.php">./tests</directory>
        <directory suffix="Test.tphp">./tests</directory>
    </testsuite>
</testsuites>

<source>
    <include>
        <directory suffix=".php">./src</directory>
        <directory suffix=".tphp">./src</directory>
    </include>
</source>
```

Then run your suite normally:

```bash
# Serial
./vendor/bin/pest
./vendor/bin/phpunit

# Parallel (discovery uses 'preprocessor' mode; workers run 'full' mode)
./vendor/bin/pest --parallel
./vendor/bin/paratest -p 4
```

Both serial and parallel runs execute `.tphp` files directly through `StreamWrapper` with exact `.tphp` line numbers in failure frames.

For audit mode, report sharding, and CI workflow examples, see [Pest & PHPUnit Integration](/docs/testing/pest-and-phpunit) and [Violation Reporting & Auditing](/docs/testing/violation-reporting).
