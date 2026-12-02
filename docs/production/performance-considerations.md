---
title: "Performance Considerations & PHP 8 JIT Benchmarks"
description: "TypePHP performance architecture and benchmarks: 3.5M+ ops/sec with PHP 8 Tracing JIT, ~1.2% Laravel test overhead, hybrid O(1) array sampling, and WeakMap caches."
---

# Performance Considerations

TypePHP is engineered for sub-second CLI test execution, zero memory leaks, and high-throughput production workloads. This document details the internal performance architecture, compile-time AST check elimination, Zend Engine mechanical sympathy (`ZEND_MATCH` jump tables), collection validation strategies, JIT compiler optimizations, and real-world benchmarking results.

---

## Performance Architecture Overview

TypePHP minimizes execution overhead across three layers:

```mermaid
flowchart TD
    A["`**Source Code / Included File**`"]

    subgraph Phase1["Compile-Time Optimizations"]
        B["`**1. Compile-Time AST Elimination**
        *0 opcodes for proven literals, $this, params, & native hints*`"]
        C["`**2. Guarded Opcode Parameter Arrays**
        *['id' => $id] guarded by inline isset() caches*`"]
    end

    subgraph Phase2["Call-Boundary & Dispatch Optimizations"]
        D["`**3. Inline O(1) Fast-Path Short-Circuiting**
        *Single-op bailouts & precompiled monomorphic plans*`"]
        E["`**4. Local Opcode ZEND_MATCH Jump Tables**
        *Compile-time IS_LONG jump tables & folded bitmasks*`"]
        F["`**5. Selective Proxies & Vendor Isolation**
        *Wraps only callables/iterables; skips vendor internals*`"]
    end

    subgraph Phase3["Runtime Memory Optimizations"]
        G["`**6. Zero-Allocation Lazy Context**
        *Error strings formatted only on failure*`"]
        H["`**7. WeakMap Compiled Plans & Reified Generics**
        *GC-safe per-AST-node & per-instance caching*`"]
    end

    A --> Phase1
    Phase1 --> Phase2
    Phase2 --> Phase3

    style A fill:#3b82f6,color:#fff,stroke-width:0px
    style B fill:#10b981,color:#fff,stroke-width:0px
    style C fill:#10b981,color:#fff,stroke-width:0px
    style D fill:#10b981,color:#fff,stroke-width:0px
    style E fill:#10b981,color:#fff,stroke-width:0px
    style F fill:#10b981,color:#fff,stroke-width:0px
    style G fill:#10b981,color:#fff,stroke-width:0px
    style H fill:#10b981,color:#fff,stroke-width:0px
```

---

## Real-World Benchmarks

### 1. Real-World Laravel Application (Typical I/O-Bound Workload)

Tested on a real-world Laravel application (**430 tests, 2,652 assertions**, **216 instrumented application files**, running `php artisan test --compact` with warm cache):

| Mode | Duration | Overhead |
| --- | --- | --- |
| **TypePHP Disabled (`TYPEPHP_DISABLE=true`)** | `54.46s` | Baseline |
| **TypePHP Enabled** | `55.12s` | **`+0.66s` (~1.2%)** |

In typical web frameworks (**Laravel**, **Symfony**, **Shopware**) where database queries, HTTP routing, container resolution, and I/O dominate execution time, TypePHP's runtime overhead is **negligible (~1%)**, staying well within normal run-to-run variance.

### 2. Pure-CPU Stress Benchmark ([`noctud/collection`](https://github.com/noctud/collection))

Tested against `noctud/collection` (**6,928 tests, 12,510 assertions**, `'array_validation' => 'hybrid'`), which is a worst-case, zero-I/O, pure-CPU benchmark packed with `@template` inference, variance rules, `WeakMap` reified generics, conditional return types, fluent `self<T>` chains, iterables, and closures:

| Mode | Native PHP (`TYPEPHP_DISABLE=true`) | Early TypePHP | TypePHP Now | Wall-Time Speedup | Overhead Eliminated |
| --- | --- | --- | --- | --- | --- |
| **Sequential (`phpunit`)** | `00:06.554` (`82 MB`) | `02:19.481` (`112 MB`) | `00:25.618` (`130 MB`) | **5.44× faster** | **−85.7%** (`132.9s` → `19.1s`) |
| **Parallel (`paratest -p4`)** | `00:02.001` (`62 MB`) | `01:10.483` (`62 MB`) | `00:08.613` (`62 MB`) | **8.18× faster** | **−90.3%** (`68.5s` → `6.6s`) |

---

## 1. Flagship: Compile-Time AST Check Elimination

The single largest performance optimization in TypePHP is **omitting runtime checks entirely** when code is mathematically or logically proven to satisfy its contract during AST transformation (`eliminate_statically_proven_checks => true`).

### The Zend VM Opcode Difference: Before vs. After

Consider a standard getter returning a string literal:
```php
/** @return non-empty-string */
public function getVersion(): string
{
    return '1.0.0';
}
```

#### Without Elimination (Runtime Checking):
```php
return ($__typephpRet = '1.0.0') && false || isset(\TypePHP\Internal\Checker\ReturnChecker::$noReturnContractCache[__METHOD__])
    ? $__typephpRet
    : (($__typephpRet = \TypePHP\Internal\RuntimeTypeChecker::checkReturn(__METHOD__, $__typephpRet, $this, [])) instanceof \TypePHP\Internal\Diagnostic\ErrorMessage
        ? throw ...
        : $__typephpRet);
```
* Pushes arguments to the VM stack → calls `RuntimeTypeChecker::checkReturn()`.
* Resolves method/plan cache → executes string validation.
* Evaluates `instanceof` and ternary branches on **every single call**.

#### With Compile-Time Elimination:
Because `'1.0.0'` is proven valid during file transformation, TypePHP leaves the statement completely raw:
```php
return '1.0.0';
```
* **Cost:** **1 single Zend VM opcode (`ZEND_RETURN`)**.
* **Performance Gain:** Eliminates the call frame, array/closure allocations, and validation branches entirely while unlocking PHP 8 JIT leaf inlining.

### Statically Eliminated Scenarios
* **Native Parameter Type Subsumption (`setupScope` Elimination):** When native PHP parameter types already satisfy the PHPDoc contract (and no callable/iterable wrapping, templates, or LSP inheritance apply), `setupScope()` injection is skipped altogether.
* **Literal & Folded Arithmetic Returns:** `return 42;` vs `positive-int`, `return 60 * 60;` vs `int<1, 86400>`, `return 'active';` vs `'active'|'pending'`, and IEEE 754 float folding with epsilon tolerance.
* **Ternary & String Interpolation Confluence:** `return $isAdmin ? 'admin' : 'user';` when both branches satisfy the contract, and `"user_{$id}"` / `'user_' . $id` against `non-empty-string`.
* **Trusted Unmutated Parameters & Local Flow:** Returning an unmutated validated parameter (`$id` or `['order_id' => $orderId]`) or an immediately assigned variable (`$name = 'Alice'; return $name;`).
* **Fluent Method Chaining & Late Static Binding:** `return $this;` against `@return $this` / `self`, and `return new static();` against `@return static`.
* **Exact Object Instantiations & Constants:** `return new User('Alice');` vs `@return User` (static FQCN equality, zero reflection), enum cases, `Enum::Case->value` against `value-of<Enum>`, and `int-mask-of` bitwise OR combinations.
* **Arrays, Lists, Shapes, & Safe `unset()`:** `return [];`, `list<positive-int>`, sealed/unsealed shapes with proven literals, generator `yield`/`yield from`/`TReturn`, property defaults (`public int $retries = 3;`), and `unset($map['key'])` on `array<K, V>` or `T[]`.

> **Safety Invariant:** TypePHP never eliminates checks on generic object classes (e.g. `Collection<Dog>`) or polymorphic inherited methods (`EliminationSafetyPolicy`), ensuring runtime `WeakMap` template bindings and Liskov Substitution Principle contracts are always preserved.

---

## 2. Mechanical Sympathy & Core In-Memory Optimizations

### Local Opcodes & `ZEND_MATCH` Jump Tables
Hot-path classes (`RuntimeTypeChecker`, `MemberAssignChecker`, `GeneratorChecker`, `ArrayShapeValidator`, `GenericValidator`) intentionally define primitive check opcodes and bitmasks as **local `private const` integers** rather than referencing constants across classes:
* **Local `private const`:** PHP resolves `self::PARAM_CHECK_*` / `self::PROP_OP_*` to literal `IS_LONG` values at compile time, compiling `match ($op)` into a single **O(1) `ZEND_MATCH` jump table** and folding bitmask expressions (`self::PROP_BIT_INT | self::PROP_BIT_FLOAT`) at compile time.
* **Cross-class `public const`:** Because PHP compiles files independently, cross-class constants force Zend to abandon `ZEND_MATCH` and emit an O(n) linear chain of `FETCH_CLASS_CONSTANT` + `IS_IDENTICAL` instructions on every call.

### Precompiled Monomorphic Execution Plans
Rather than re-interpreting PHPDoc ASTs at runtime, `RuntimeTypeChecker` compiles hot functions, constructors, and methods on first execution into flat opcode plans:
* **`$simpleScopePlanCache` & `$simpleReturnPlanCache`:** Inline O(1) opcode checks for primitive, refined scalar, nullable, and class/interface contracts.
* **`$simpleCtorTemplatePlanCache` & `$simpleClassStringTemplatePlanCache`:** Fast constructor template binding and `class-string<T>` specialization without full `ParamChecker` overhead.
* **`$simpleGenericIterablePlanCache`:** Single-pass array key/value inference for generic collection functions.
* **`$genericReturnPlanCache`, `$identitySelfReturnCache`, & `$nullableReturnCache`:** Zero-allocation shortcuts for `@return T`, `@return self<T1, T2>`, and nullable return fast paths (with dedicated trait-dispatched variants).
* **Packed Property-Dim Fast Contracts (`MemberAssignChecker::$fastObjectContractCache`):** `RuntimeTypeChecker::checkPropertyDimAssign()` validates 1-level `$obj->prop[$k] = $v` writes in O(1) using packed tuples cached in a `WeakMap`, avoiding `[['dim', $k]]` array allocations and copy-on-write full-array scans.

### AST-Inlined `isset()` Short-Circuit Guards & Parameter Arrays
Instead of calling `get_defined_vars()` (which forces PHP's C-engine to scan the local symbol table), TypePHP injects an explicit compile-time parameter array (`['id' => $id, 'name' => $name]`) guarded by inline `isset()` checks against static fast-skip caches (`ParamChecker::$noParamContractCache`, `ReturnChecker::$noReturnContractCache`, `SelfOutChecker::$noSelfOutContractCache`):
```php
if (!isset(\TypePHP\Internal\Checker\ParamChecker::$noParamContractCache[__METHOD__]) || (\TypePHP\Internal\RuntimeTypeChecker::$hasMethodTemplatesCache[__METHOD__] ?? false)) {
    $_typephpArgs = ['id' => $id, 'name' => $name];
    ...
}
```
When a method has no parameter contracts anywhere in its hierarchy, it skips both allocating `$_typephpArgs` and calling `RuntimeTypeChecker::setupScope()`.

### Static Kill-Switch Sync (`RuntimeTypeChecker::$isEnabled`)
Every hot-path entry point in `RuntimeTypeChecker` gates on `if (! self::$isEnabled)`, which is a single static boolean property read with zero method calls or superglobal lookups. `Config::syncFlags()` and `Config::isEnabled()` synchronize this flag whenever configuration or Dotenv overrides (`TYPEPHP_DISABLE`, `TYPEPHP_ENABLED`) change.

### Selective Proxy Wrapper Injection & Bitmask Pre-Inference
* Proxy wrappers (`wrapCallable` and `wrapIterable`) are injected only when a parameter's native typehint or resolved PHPDoc contract actually contains a `callable`, `Closure`, `iterable`, `Traversable`, `Generator`, or template bound referencing one.
* `ParamChecker` precomputes a per-function pre-inference bitmask (`$preInferMaskCache`) to skip unused closure, array, shape, or generic-object inference passes, and self-verifies plain `array<K, V>`/`iterable<K, V>` arguments during inference to avoid scanning arrays twice.

### Vendor Boundary Short-Circuiting (`vendor_boundary_only`)
When whitelisting a third-party vendor package (e.g. `Illuminate\Support\Collection`), calls originating from within the vendor package itself bypass strict type validation via `CallerBoundaryResolver`. TypePHP enforces contracts only when calls cross the boundary from application code into vendor code.

### Zero-Allocation Lazy Context Formatting
In collection validation loops (`CollectionElementValidator`, `ArrayValidator`, `GenericValidator`, `ArrayShapeValidator`), error path strings (e.g. `['items'][2]`) are **not** concatenated during successful iterations. Context strings are built only when a validation check actually fails, eliminating throwaway string allocations on the happy path.

### `WeakMap` Reified Generics & AST Plan Caching
TypePHP uses PHP's native `\WeakMap` for all per-instance and per-AST-node metadata:
* **Reified Generic State:** `TemplateManager::$instanceTemplateBindings` tracks specialized template arguments per object instance in O(1).
* **Compiled Validator & Binding Plans:** `ArrayShapeValidator::$compiledShapeCache`, `GenericValidator::$compiledGenericCache`, `UnionValidator::$compiledUnionCache`, `TemplateManager::$compiledNodeBindPlanCache`, `InlineChecker::$instancePropertyTypeCache`, and `MemberAssignChecker::$fastObjectContractCache` compile AST structures once and cache them in `WeakMap`s.
* **Zero Memory Leaks:** When an object instance or dynamic AST node is garbage-collected, its `WeakMap` entries are automatically purged from RAM.

---

## 3. Production Disk I/O Optimization (`cache_check_mtime => false`)

During local development, TypePHP inspects `@filemtime()` on included files to automatically invalidate the cache when source code changes:

```php
// typephp.php (Production Setting)
return [
    'cache'             => true,
    'cache_check_mtime' => false, // Eliminates disk stat() calls in production
];
```

In immutable production containers (Docker, Kubernetes, AWS Lambda), setting `'cache_check_mtime' => false` eliminates disk `stat()` checks per request, allowing the OS page cache and PHP OPcache to serve transformed files directly.

> **Deployment Note:** When `'cache_check_mtime' => false` is configured, run `vendor/bin/typephp cache:warm` (or `cache:rebuild`) in your deployment pipeline after `composer install`.

---

## 4. Array Validation Strategies (`full` vs `hybrid`)

Validating collection structures (`list<T>`, `array<K, V>`, `Type[]`) can be configured in `typephp.php` via `'array_validation'`:

```mermaid
flowchart TD
    A["`**Array Validation Request**`"] --> B{"`**Array Size**`"}
    
    B -->|"N ≤ 128 items"| C["`**Full Exhaustive Scan**
    *Validates 100% of items O(n)*`"]
    
    B -->|"N > 128 items (Hybrid Mode)"| D["`**O(1) Constant Sampling**
    • Native C-level array_is_list()
    • First & last boundary items
    • 3 random internal samples`"]

    style A fill:#3b82f6,color:#fff,stroke-width:0px
    style B fill:#1e293b,color:#e2e8f0,stroke:#3b82f6
    style C fill:#10b981,color:#fff,stroke-width:0px
    style D fill:#f59e0b,color:#fff,stroke-width:0px
```

### 1. Strict Full Mode (`'array_validation' => 'full'`, Default)
* **Exhaustive O(n) Scan:** Validates every single element in the collection regardless of size.
* **100% Deterministic Precision:** Guarantees that any offending element anywhere in the collection will trigger an immediate `TypeError`.
* **Recommended for:** Unit test suites, CI/CD pipelines, and local development.

### 2. Beartype Hybrid Mode (`'array_validation' => 'hybrid'`)
* **Small Arrays ($N \le 128$ items):** Executes a 100% full scan.
* **Large Arrays ($N > 128$ items):** Executes $O(1)$ constant-time validation:
  1. Shallow check via native `array_is_list()` in C (when checking `list` types).
  2. Boundary checks on the first item and last item.
  3. Random sampling on 3 internal items.
* **O(1) Property-Dimension Writes:** Direct element writes (`$obj->items[] = $val`, `$obj->map[$k] = $val`) validate only the incoming key and value via packed `WeakMap` contracts instead of copying and re-scanning the entire array.
* **Recommended for:** High-throughput production servers and massive database result sets (5,000 to 100,000+ items).

---

## 5. PHP 8 JIT Performance & Inlining Synergy

### How AST Check Elimination Unlocks JIT Inlining
PHP 8's JIT (Just-In-Time) compiler profiles execution paths and compiles hot bytecode loops directly into x86/ARM machine code:
* **With Call Wrappers:** When a getter is wrapped in `RuntimeTypeChecker::checkReturn()`, the JIT compiler cannot inline the method into its caller due to the dynamic call and exception branch.
* **With Check Elimination:** When TypePHP emits clean code (`return '1.0.0';` or `return $this;`), the JIT compiler can **inline the leaf method directly into the caller's machine code**, eliminating call-branch overhead entirely.

### Long-Running Workloads & Batch Processing (JIT Recommended)

In long-running CLI scripts, batch jobs, and high-throughput production servers (PHP-FPM, FrankenPHP, Swoole, RoadRunner), **Tracing JIT (`opcache.jit=tracing`, equivalent to `1254`) provides a 1.8× to 3.0× speedup**, pushing full-mode validation past **3.5M ops/sec** (median of 3 runs on PHP 8.5.12):

| Scenario (Full Mode) | Standard PHP (No JIT) | JIT (`tracing` / `1254`, 128M) | JIT Speedup |
| :--- | :--- | :--- | :--- |
| **Small `list<int>`** (30 items, 10k calls) | 6.03 ms (1.66M ops/s) | **3.39 ms (2.95M ops/s)** | **1.8× Faster** |
| **Large `list<int>`** (1,000 items, 10k calls) | 51.6 ms (194k ops/s) | **18.7 ms (534k ops/s)** | **2.8× Faster** |
| **Massive `list<int>`** (100k items, 2k calls) | 850 ms (2.4k ops/s) | **312 ms (6.4k ops/s)** | **2.7× Faster** |
| **Array Shapes** (3 keys, 10k calls) | 5.07 ms (1.97M ops/s) | **2.83 ms (3.53M ops/s)** | **1.8× Faster** |
| **Unsealed Shapes** (4 keys, 10k calls) | 8.04 ms (1.24M ops/s) | **3.91 ms (2.56M ops/s)** | **2.1× Faster** |
| **Generic Map `array<K, V>`** (50 items, 5k calls) | 9.64 ms (519k ops/s) | **3.22 ms (1.55M ops/s)** | **3.0× Faster** |

### Recommended Production JIT Configuration (`opcache.jit=tracing` / `1254`)

In PHP's JIT configuration syntax (`CRTO`), `opcache.jit=tracing` is a built-in alias for `1254`:
* **`C = 1`**: CPU-specific optimizations (AVX instruction generation).
* **`R = 2`**: Global linear-scan register allocation.
* **`T = 5`**: **Tracing JIT** (profiles on the fly and compiles traces for hot code segments).
* **`O = 4`**: Type inference and call-graph optimization.

```ini
opcache.enable=1
opcache.enable_cli=1
opcache.jit=tracing
opcache.jit_buffer_size=128M
```

---

## Benchmarking Guidelines for Your Application

To measure TypePHP's performance accurately in your own codebase:

### 1. Warm Up the Cache First
Always run `cache:warm` before benchmarking so one-time AST transformation is excluded from runtime measurements:
```bash
vendor/bin/typephp cache:warm
```

### 2. Compare Against a True Baseline
Set `TYPEPHP_DISABLE=true` in your environment to measure raw native PHP execution speed on the exact same test/request workload, then compare with TypePHP enabled.

### 3. Choose the Right Strategy for Your Workload
* **Local Testing & CI Suites:** Use `'array_validation' => 'full'` and run parallel workers (`paratest`, `pest --parallel`, `php artisan test --parallel`) for rapid feedback.
* **Production Web Servers:** Use `'array_validation' => 'hybrid'`, `'cache_check_mtime' => false`, and `opcache.jit=1254` for maximum request throughput.