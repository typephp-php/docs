---
title: "Architecture & Source Maps"
description: "Public PHP API for typephp/lang, modular syntax feature architecture, DocblockMerger zero-drift and LSP formatting rules, and bidirectional UTF-16 SourceMap relocations."
---

# Architecture & Source Maps

This page summarizes the public PHP API, modular syntax feature architecture, docblock merging guarantees, bidirectional `SourceMap` mechanics, and repository layout for `typephp/lang`.

## Public API Surface

Only a small surface lives outside `src/Internal/`:

| Class | Role |
| :--- | :--- |
| **`TypePHP\Lang\Lang`** | Public facade for booting, registering autoload paths, reading/setting `'lang'` build config, and invoking `transpile()` / `transpileWithMap()`. |
| **`TypePHP\Lang\TranspileResult`** | Returned by `Lang::transpileWithMap()`; exposes `code`, `sourceMap`, `diagnostics` (`list<TranspileError>`), and `syntheticClosureVarOffsets` (`list<int>`, source byte offsets of assignments receiving synthesized `@var \Closure` tags in LSP mode). |
| **`TypePHP\Lang\SourceMap`** | Bidirectional O(log N) binary-searched UTF-8 byte offset and UTF-16 0-based LSP `(line, column)` mapping with `isRangeEnd`, `relocations()`, `isSyntheticInsertion()`, and `findRelocationContaining()`. |
| **`TypePHP\Lang\Build\AfterBuildHook`** | Interface for explicit post-build hooks configured under `lang.hooks.after_build`. |
| **`TypePHP\Lang\Exception\TranspileError`** | Structural transpilation error extending `\ParseError`, with optional `errorCode`, `startOffset`, and `endOffset` for exact UTF-16 token-range LSP underlines. |

### Programmatic Transpilation & Tolerant Mode

```php:line-numbers
use TypePHP\Lang\Lang;

// Standard 1-to-1 line-preserving transpilation (JIT / AOT)
$php = Lang::transpile($source, $filePath);

// IDE / LSP mode with error recovery, multi-line PHPDocs, and bidirectional SourceMap
$result = Lang::transpileWithMap(
    source: $source,
    filePath: $filePath,
    tolerant: true,
    lspMode: true,
);

$compiledPhp = $result->code;
$sourceMap = $result->sourceMap;
$diagnostics = $result->diagnostics; // list<TranspileError>
```

When `tolerant: true`, `Transpiler` uses `PatchSet::checkpoint()` and `rollback()` with block-aware recovery so mid-typing syntax errors are collected in `$result->diagnostics` without aborting surrounding declarations.

## Docblock Merging & Zero-Drift Rules (`DocblockMerger` & `DocblockTag`)

### Default Runtime & AOT Mode (Exact 1-to-1 Line Numbers)

* **No existing docblock:** Inserts `/** ... */ ` inline at the declaration offset, before any leading `#[Attr]` attribute groups so `nikic/php-parser` and Reflection attach it to the declaration.
* **Single-line `@tag` docblock (`/** @typephp-ignore */`):** Merges generated tags before `*/`, skipping slots already documented by the user.
* **Single-line prose docblock (`/** Manages orders. */`):** Demotes prose to `/* Manages orders. */ /** @tags */` on the same line so `PhpDocParser` does not absorb `@tags` into the summary text.
* **Multi-line docblock:** Splices tags onto the last `@tag` line (or closing `*/` line when no closing prose follows), or demotes prose-only blocks (`/* ... */ /** @tags */`) cleanly even when prose contains `@` (such as email addresses), with zero added newlines.
* **Multi-line type bodies:** Collapses internal newlines outside quoted string literals before hoisting, padding original spans inside bodies with exact `\n` / `\r\n` counts.
* **AOT artifact stamping (`Builder`):** During `tphp build`, pure-PHP compiled outputs are additionally stamped inline right after `declare(strict_types=1);` with `/* @tphp-generated */` (zero line drift; mixed-HTML templates are skipped).
* **Static-analyzer integration (`tphp check`):** Because PHPStan, Psalm, and Mago are line-oriented and do not parse multiple `@tags` placed on the same line (`/** @template T @param T $x @return T */`), default runtime/AOT `tphp build` stays 1-to-1 squished while **`tphp check`** uses `lspMode: true` inside an isolated `<tmp>/tphp-check-<hash>` workspace and remaps reported diagnostics back to exact `.tphp` paths/lines via `SourceMap` (including `relocations()`).

### LSP Mode (`expandMultiline: true` via `lspMode: true`)

Expands multi-tag declaration docblocks and existing single-line/multi-line docblocks into standard indented multi-line PHPDocs (`/**\n * @tag1\n * @tag2\n */`), preserving user prose summaries so upstream PHP LSPs (`phpantom_lsp`) parse every `@template`, `@extends`, `@implements`, `@param`, `@return`, `@var`, `@phpstan-type`, and `@phpstan-import-type` tag cleanly. Bodyless semicolon-terminated primary constructor classes (`class Foo(...);`, `class Child(...) extends Base(...);`) also expand into indented multi-line PSR-12 `{ ... }` braces in `lspMode: true`, replacing `;` with the closing `}`.

### Slot Deduplication & Relocations

* **Zero-regex slot deduplication:** Skips redundant generated tags across `@param`, `@param-out`, `@return`, `@var`, `@template*`, `@self-out`, `@phpstan-type`, and `@phpstan-import-type` / `@psalm-import-type` (keyed by local alias name, respecting `as <Alias>`).
* **Bidirectional relocations:** `DocblockTag` carries exact source-to-tag relative spans through `DocblockMerger` into `Patch` and `PatchSet::applyWithSegments()`, automatically populating `SourceMap::relocations()`. When multi-line tags are collapsed via `collapseTagWithOffsetMap()`, internal relocation offsets remap accurately to the collapsed byte positions. Relocated primary constructor parameters and `extends Parent(...)` arguments (for both `{}` and `;`-terminated classes) include adjusted offsets so hovers, go-to-definition, and diagnostics map bidirectionally back to the original `.tphp` spans.

## Modular Syntax Feature Architecture (`Language/` & `Features/`)

Language extensions are organized into **10 vertical feature slices** under `src/Internal/Features/`, plugged into shared hosts (`Transpiler`, `HierarchySymbolScanner`, `Formatter`, `TphpWalker`, `HoverEnricher`, `CompletionEnricher`) through **17 `@internal` contracts and context bridges** under `src/Internal/Language/`:

* **Registry & bridges:** `FeatureRegistry` lazily indexes feature handlers by scope/keyword/token, while `TranspilerContext` and `WalkerContext` expose narrow state bridges without leaking internal host fields.
* **Slot contracts:** `StatementFeatureHandler` (keyword-, token-, and fallback-indexed), `CallableBodyFeatureHandler`, `ClassHeaderFeatureHandler`, `ShorthandArrowFeatureHandler`, `ReturnClauseFeatureHandler`, `ParamModifierFeatureHandler`, `HierarchyFeatureHandler`, `FormatterFeatureHandler` (with `FormatterDirective`), `LspWalkerFeatureHandler`, `HoverFeatureHandler`, and `CompletionFeatureHandler`.
* **Feature slices:** `PrimaryConstructor`, `InitBlock`, `ShortFunction`, `ShortClosure`, `ShorthandGenericArrow`, `TypeAlias`, `ImportType`, `MutatesClause`, `OutParam`, and `TypedLocal`.

## Internal Architecture Overview

```text
.github/workflows/ci.yml      # Quality matrix (Pint/PHPStan on PHP 8.6) + Tests (Linux/macOS/Windows x PHP 8.3 to 8.6)
src/
├── bootstrap.php             # 3-mode Composer bootstrap (full / preprocessor / skip)
├── Lang.php                  # Public facade
├── SourceMap.php             # Bidirectional UTF-8/UTF-16 + relocated spans
├── TranspileResult.php
├── Build/AfterBuildHook.php
├── Exception/TranspileError.php
└── Internal/
    ├── Language/             # CallableBodyFeatureHandler, ClassHeaderFeatureHandler, CompletionFeatureHandler,
    │                         # FeatureRegistry, FormatterDirective, FormatterFeatureHandler, HierarchyFeatureHandler,
    │                         # HoverFeatureHandler, LanguageFeature, LspWalkerFeatureHandler,
    │                         # ParamModifierFeatureHandler, ReturnClauseFeatureHandler, ShorthandArrowFeatureHandler,
    │                         # StatementFeatureHandler, TranspilerContext, TranspilerFeatureHandler, WalkerContext
    ├── Features/
    │   ├── ImportType/       # ImportTypeFeature, ImportTypeLsp, ImportTypeSyntax, ImportTypeTranspiler
    │   ├── InitBlock/        # InitBlockFeature, InitBlockFormatter, InitBlockLsp, InitBlockSyntax, InitBlockTranspiler
    │   ├── MutatesClause/    # MutatesClauseFeature, MutatesClauseSyntax, MutatesClauseTranspiler
    │   ├── OutParam/         # OutParamFeature, OutParamSyntax, OutParamTranspiler
    │   ├── PrimaryConstructor/ # PrimaryConstructorFeature, PrimaryConstructorFormatter, PrimaryConstructorHierarchy,
    │   │                       # PrimaryConstructorState, PrimaryConstructorSyntax, PrimaryConstructorTranspiler
    │   ├── ShortClosure/     # ShortClosureFeature, ShortClosureTranspiler
    │   ├── ShortFunction/    # ShortFunctionFeature, ShortFunctionFormatter, ShortFunctionSyntax, ShortFunctionTranspiler
    │   ├── ShorthandGenericArrow/ # ShorthandGenericArrowFeature, ShorthandGenericArrowTranspiler
    │   ├── TypeAlias/        # TypeAliasFeature, TypeAliasLsp, TypeAliasSyntax, TypeAliasTranspiler
    │   └── TypedLocal/       # TypedLocalFeature, TypedLocalLsp, TypedLocalTranspiler
    ├── Transpiler/           # ClosureCaptureScanner, DocblockMerger, DocblockTag, HierarchySymbolScanner,
    │                         # NativeTypeLowerer, Patch, PatchSet, StrictTypesEnforcer, TokenStream,
    │                         # TphpSyntax, Transpiler, TypeExpression, TypeParser
    ├── Autoload/             # ClassMapScanner, ComposerAutoloadMap, TphpAutoloader
    ├── Build/                # AotRequireRewriter, AutoloadGenerator, BuildAuditor, Builder,
    │                         # BuildManifest, BuildProgressRenderer, Config
    ├── Formatter/            # ClassMethodSorter, ClassPropertySorter, EditorConfigReader, FmtManifest,
    │                         # FmtProgressRenderer, FormatOptions, FormatOptionsCache, Formatter, ImportSorter,
    │                         # LineWrapper, NewParenSimplifier
    ├── Util/                 # IncrementalDependencyTracker, PathUtil, Utf16
    ├── Lsp/                  # BackendInstaller, BackendLocator, CompletionEnricher, ComposerProjectIndex,
    │                         # DefinitionEnricher, DiagnosticFilter, GenericArityChecker, HoverEnricher,
    │                         # JsonRpcTransport, ProxyServer, ShadowWorkspace, TphpStructureChecker,
    │                         # TphpWalker, UnusedTemplateChecker, UriMapper
    ├── Check/                # AnalyzerAdapter, CheckOutputFormatter, CheckProgressRenderer,
    │                         # PhpStanAdapter, PsalmAdapter, ShadowChecker, ShadowManifest
    └── Cli/                  # BridgeInstallCommand, BridgeRemoveCommand, BuildCommand, CheckCommand,
                              # CleanCommand, CommandRunner, ConfigInitCommand, DurationFormatter,
                              # FmtCommand, LspCommand, RunCommand, ShimInstallCommand, ShimInstaller,
                              # ShimUninstallCommand, TerminalProgress
```

## Post-v0.1 Roadmap

* `MagoAdapter` for `tphp check` (plugging straight into `AnalyzerAdapter` alongside `PhpStanAdapter` and `PsalmAdapter` with zero `ShadowChecker` engine changes)
* `tphp watch` / `tphp build --watch`
