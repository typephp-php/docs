---
title: "Composer Autoloading & Testing"
description: "Use .tphp with Composer PSR-4, classmap, and autoload.files, persisted AOT dist/autoload.php with ClassLoader::addClassMap(), tphp_autoload.php bridge, 3-mode bootstrap, and serial or parallel Pest and PHPUnit runs."
---

# Composer Autoloading & Testing

`typephp/lang` plugs directly into Composer's autoloader in both development (JIT) and production (AOT without `typephp/lang` installed), and runs `*Test.tphp` suites natively under Pest, PHPUnit, and ParaTest.

## Three-Mode Bootstrap (`Lang::resolveBootMode()`)

When `vendor/autoload.php` loads `src/bootstrap.php`, TypePHP Lang detects the active process mode via `Lang::resolveBootMode($argv)` (performing **zero** runtime shim installation side effects):

| Boot Mode | When Active | Behavior |
| :--- | :--- | :--- |
| **`full`** | Normal scripts, web apps, serial tests, and parallel test workers (`TEST_TOKEN`, `PARATEST`, or `PEST_PARALLEL_WORKER_ID` set) | Calls `Lang::boot()`, or `Lang::bootPreprocessorOnly()` if `auto_boot` is disabled. |
| **`preprocessor`** | Parallel coordinator parent processes (`pest --parallel`, `-p`, `--processes`, `paratest` without worker env vars) | Calls `Lang::bootPreprocessorOnly()`: enables `TphpAutoloader` + Phase 1 `.tphp` transpilation with TypePHP `enabled => false` so `*Test.tphp` discovery succeeds while worker processes run full Phase 1 + Phase 2 checks and write isolated report shards. |
| **`skip`** | Static analysis, formatting, and packaging binaries (`phpstan`, `psalm`, `pint`, `composer`, etc.) | Stands down completely (`TphpAutoloader` stays unregistered). |

### What `Lang::boot()` Registers

1. Registers `TphpAutoloader` via `spl_autoload_register()`.
2. Hooks `Transpiler::transpile` into `TypePHP::registerPreprocessor('tphp', ..., Transpiler::CACHE_VERSION)` so TypePHP's `CacheManager` automatically invalidates cached `.tphp` outputs whenever `Transpiler::CACHE_VERSION` bumps, even if source file `mtime`s are unchanged.
3. Registers `TphpAutoloader::findFile` via `TypePHP::registerClassLocator()`.
4. Registers `src/` via `TypePHP::registerInternalPath()`.
5. Calls `TypePHP::boot()`.

## Development Autoloading (JIT)

| Strategy | How `typephp/lang` Handles It |
| :--- | :--- |
| **PSR-4** | Reads Composer's active `ClassLoader::getPrefixesPsr4()` and `getFallbackDirsPsr4()` (plus `Lang::addPsr4()`). Defers to a side-by-side `.php` file when present. |
| **Classmap** | Reads `autoload.classmap` and `autoload-dev.classmap` from `composer.json` (plus `Lang::addClassMapPath()`). Scans `.tphp` files using `\PhpToken::tokenize()` via `ClassMapScanner`, tracking subdirectory `mtime`s and all `.tphp` files (including 0-class files) for accurate cache invalidation. Symmetrically defers to side-by-side compiled `.php` files when present. |
| **`files`** | Eager files listed under `lang.files` (loaded via `tphp_autoload.php`) or `composer.json` `autoload.files` route through TypePHP's `StreamWrapper` automatically in dev JIT mode. |

::: info Namespace Scanning Safety
`ClassMapScanner` matches only real PHP 8.3+ `namespace` declarations (`namespace Foo;`, `namespace Foo {`, `namespace {`), ignoring relative calls such as `namespace\foo()` and semi-reserved member names (`function namespace()`, `$this->namespace`, `self::namespace`).
:::

### Bidirectional `.php` and `.tphp` Generics Interop

Plain `.php` and `.tphp` files interoperate natively inside the same Composer package (`new Box<User>()`, `extends`, `import type` from `.php` into `.tphp`, and `/** @var Box<Dog> */` / `/** @template-bind <Dog> */` from `.php` into `.tphp`).

* **Userland `.php` <-> `.tphp` & `strict_types` rules:** See [PHP & PHPDoc Interop](/lang/docs/toolchain/php-interop).
* **Built-in PHP & C extensions via `.stub` files:** See [Built-In PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs).

## Production Autoloading (AOT Without `typephp/lang`)

All PSR-4, `classmap`, and `files` mappings are persisted at build time as static PHP, so there is **zero directory scanning or `.tphp` tokenizing at runtime in production**:

### Default Isolated `dist/` Mode (`'out_dir' => 'dist'`)

1. **`dist/autoload.php` (`AutoloadGenerator`):** Generated idempotently on every `tphp build`. Persists an exact-cased, sorted, `__DIR__`-relative static `$__tphpClassMap` across all compiled `.tphp` files (PSR-4, `classmap`, `_external/` extensions) plus any `copy_php` mirrors (compiled `.tphp` takes precedence).
   * When Composer is loaded, `dist/autoload.php` injects `$__tphpClassMap` directly into the project's active `Composer\Autoload\ClassLoader` via `ClassLoader::getRegisteredLoaders()` + `$loader->addClassMap($__tphpClassMap)`. That means **zero extra SPL autoloaders**, OPcache shared-memory caching, native `$loader->findFile()`, and full compatibility with `--optimize-autoloader`, `--classmap-authoritative`, and `--apcu-autoloader`.
   * **Per-request vs. per-worker cost:** On PHP-FPM / `php -S` / Apache, `tphp_autoload.php` -> `dist/autoload.php` runs once per HTTP request during `require 'vendor/autoload.php'` (microseconds for typical apps: two `class_exists(..., false)` checks, `getenv()`, `is_file()`, cached `realpath()` calls, and one `addClassMap()` merge). On long-running workers (Octane, FrankenPHP worker mode, RoadRunner, Swoole), it runs only once at worker boot.
   * When executed standalone without Composer, it falls back cleanly to a lowercased `spl_autoload_register(..., prepend: true)` with `require_once`.
   * Appends direct static `require_once` statements for `lang.files` (falling back to relative handwritten `.php` paths when `copy_php` is `false`).
2. **`tphp_autoload.php` bridge (`--init-bridge` / `config:init`):** Registered under `composer.json` `"autoload.files"`. Because Composer runs vendor `autoload.files` (`typephp/lang/src/bootstrap.php`) before root `autoload.files`:
   * **Dev (`TphpAutoloader::isRegistered() === true`):** Ignores stale `dist/autoload.php` and executes live `.tphp` via `StreamWrapper` (set `TPHP_USE_DIST=1` to verify the built `dist/` locally before removing dev dependencies).
   * **Static analysis (`skip` mode, `Lang` loaded, `TphpAutoloader` unregistered):** Loads `dist/autoload.php` if present; otherwise exits cleanly without executing raw `.tphp`.
   * **Production (`typephp/lang` uninstalled):** Loads `dist/autoload.php` cleanly.
   * **Forgotten build before uninstall:** Throws a clear `RuntimeException` telling you to run `vendor/bin/tphp build` before uninstalling `typephp/lang`.

### Side-by-Side Mode (`'out_dir' => null` / `--side-by-side`)

* Writes `src/Box.php` right next to `src/Box.tphp`.
* Once you run `tphp build --side-by-side --no-hooks` (plus `vendor/bin/tphp bridge:remove` if you have no standalone `.tphp` entries in `lang.files`) followed by `composer install --no-dev --optimize-autoloader --classmap-authoritative`, Composer's native PSR-4 and `autoload_classmap.php` own every class directly with literally zero bridge code executing per request.
* **Local dev staleness caveat:** Because Composer autoloading prefers side-by-side `.php` over `.tphp`, remember to run `tphp clean --side-by-side` before resuming JIT edits locally.

### Composer Autoload Caveats for Production

* **Never put raw `.tphp` files directly in `composer.json` `autoload.files`:** Once `typephp/lang` is uninstalled, `vendor/autoload.php` executes those paths directly on Zend Engine and crashes with a `ParseError`. Move them into `'lang.files'` in `typephp.php` and use `tphp_autoload.php` (`BuildAuditor` flags raw `.tphp` entries as errors under `--strict`).
* **Avoid single `.tphp` file entries in `composer.json` `autoload.classmap` under side-by-side mode:** Composer's native `ClassMapGenerator` ignores `.tphp` files when `typephp/lang` is absent. Point `classmap` at the parent directory instead (or use `dist/` with `emit_autoload => true`).

## Framework & Library Discovery Compatibility

Any code resolved through Composer autoloading (`::class` references, PSR-4, classmap, and DI container IDs) works with `.tphp` automatically.

However, some frameworks, ORMs, and attribute-driven libraries scan source directories directly on disk using `glob('*.php')`, Symfony Finder (`->name('*.php')`), or `token_get_all(file_get_contents($file))`. Because those scanners bypass `TphpAutoloader` and `StreamWrapper`, they silently skip `.tphp` files during auto-discovery (even though the exact same class works fine when referenced by `::class`).

### Known Compatibility Matrix

| Framework / Library | Discovery Mechanism | `.tphp` Status | Recommended Setup |
| :--- | :--- | :--- | :--- |
| **Symfony 7.4 / 8.x** | `services.yaml` (`resource: '../src/'`) and `routing.controllers` (`#[Route]`, `#[AsCommand]`, `#[AsEventListener]`, `#[AsMessageHandler]`) scan `*.php` | Needs bridge for auto-discovery | Install `typephp/lang-symfony-bundle` (zero edits to `Kernel.php`, `routes.yaml`, or `services.yaml`; switches to `dist/` in prod). Keep `config/*.php` as `.php`. |
| **Doctrine ORM 3** | `AttributeDriver` scans `*.php` entity directories | Needs driver override | Handled automatically by `typephp/lang-symfony-bundle` (`TphpAttributeDriver`). For standalone Doctrine, subclass `AttributeDriver` to include `.tphp`. |
| **Laravel 11 to 13** | Routes, models, services, jobs, policies, and providers resolve via `::class` + PSR-4 | **Works out of the box** | Default `lang.paths` (`['src/**', 'app/**']`) covers `app/**` automatically. Typing untyped Eloquent properties like `protected list<string> $fillable` safely strips the native hint while keeping `@var` (see [Property Variance & Override Compatibility](/lang/docs/syntax/properties-hooks-and-constants#property-variance-override-compatibility)). |
| **Laravel Artisan & Events** | `app/Console/Commands/` and `app/Listeners/` auto-discovery filter `*.php` | Needs explicit registration | Register commands via `->withCommands([MyCommand::class])` in `bootstrap/app.php`, and listeners via `Event::listen(...)` in `AppServiceProvider`. |
| **Laravel Migrations, Routes & Config** | `routes/*.php`, `config/*.php`, `database/migrations/*.php` filter `*.php` | `.php`-only | Keep these entrypoint files as `.php` (they still receive TypePHP Phase 2 PHPDoc checks if inside `'include'`). |
| **Other attribute-driven libraries** *(attribute routers, command loaders, OpenAPI/schema generators, custom DI scanners)* | Varies; many scan directories for `*.php` | Depends on scanner | Configure explicit `::class` lists when supported, or point at compiled `dist/` output after `tphp build --strict --no-hooks`. |

### Workarounds for `.php`-Only Scanners

If you hit a library or framework feature that skips `.tphp` files:

1. **Register by `::class`:** Passing the class name explicitly lets `TphpAutoloader` load the `.tphp` file normally.
2. **Keep entrypoint/config files as `.php`:** Leave files like `routes/*.php`, `config/*.php`, and `migrations/*.php` as plain PHP (TypePHP still enforces PHPDoc contracts inside them when matched by `'include'`).
3. **Target compiled `dist/` output in production:** Running `vendor/bin/tphp build --strict --no-hooks` emits plain `.php` files that every scanner reads natively.

::: tip Report Incompatible Frameworks or Request an Integration
If a framework, ORM, or attribute-driven library hardcodes `*.php` discovery and skips your `.tphp` files, please open an issue or feature request at [`typephp-php/lang` Issues](https://github.com/typephp-php/lang/issues).

Including these three details helps get a workaround or companion bridge built quickly:
* **Framework or package name and version**
* **Which feature skipped `.tphp`** (routing, DI autowiring, entity/schema discovery, CLI commands, etc.)
* **The config or scanner snippet** (if you found where it filters for `.php`)
:::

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
