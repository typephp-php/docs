---
title: "Editor Plugins & LSP (Zero-Config Setup)"
description: "Install the official TypePHP (.tphp) extensions for VS Code and PhpStorm with zero manual LSP configuration, backed by the built-in phpantom_lsp proxy."
---

# Editor Plugins & LSP (Zero-Config Setup)

You do **not** need to configure an LSP client manually. Official, ready-to-install extensions are available for both **VS Code** and **PhpStorm / JetBrains IDEs**: once `typephp/lang` is installed in your project (`composer require --dev typephp/lang`), opening any `.tphp` file automatically launches `vendor/bin/tphp lsp` and provisions `phpantom_lsp` on first use.

## Installing in Your Editor

### VS Code (`ReymartCalicdan.typephp-lang`)

Install **[TypePHP (.tphp) on the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=ReymartCalicdan.typephp-lang)**, search **`TypePHP (.tphp)`** in the VS Code Extensions panel, or run:

```bash
code --install-extension ReymartCalicdan.typephp-lang
```

* Source repo: [`typephp-php/typephp-vscode`](https://github.com/typephp-php/typephp-vscode)
* Uses an `esbuild`-bundled `vscode-languageclient` with multi-root workspace resolution, automatic WSL workspace activation, and file watchers (`**/*.tphp`, `**/*.php`, `**/composer.{json,lock}`) so external creates, renames, and deletes sync into the shadow workspace immediately even for unopened files.
* Ships full `.tphp` TextMate highlighting (PHPDoc tags/types, generic type aliases, multi-line PHPDoc shapes/generics, `#tphp-closure-declaration` for `fn(...)`, `fn (...)`, `static fn`, `fn<T>`, `function (...) use (...)`, `new Box<Dog>()`, double-quoted `<<<"EOT"` heredocs, and backtick strings).
* Includes CodeLens hydration middleware (`provideCodeLenses` / `resolveCodeLens`) converting `editor.action.showReferences` arguments into live `vscode.Uri`, `vscode.Position`, and `vscode.Location` instances while filtering commandless lenses.
* Requires **PHP 8.3+**, includes macOS/Linux GUI `PATH` fallbacks (Homebrew, Herd) and Windows `%APPDATA%\Composer\vendor\bin\tphp` global shim discovery, and launches Composer-installed `tphp lsp` via `php -r` + `vendor/autoload.php` so Windows never holds an open lock on `vendor\bin\tphp` during `composer update`.

### PhpStorm / JetBrains IDEs (`37465-typephp--tphp-`)

Install **[TypePHP (.tphp) on the JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37465-typephp--tphp-)**:

1. Open **Settings / Preferences -> Plugins -> Marketplace** in PhpStorm (or IntelliJ IDEA 2026.1+ / build `261.26222+`).
2. Search for **`TypePHP (.tphp)`** and click **Install**.
3. Open any `.tphp` file in a project with `typephp/lang` installed. No manual server path configuration is required.

* Source repo: [`typephp-php/typephp-phpstorm`](https://github.com/typephp-php/typephp-phpstorm)
* Built on JetBrains' native IntelliJ Platform LSP API (`com.intellij.modules.lsp`, zero LSP4IJ dependency) with exclusive `.tphp` LSP formatting (`Ctrl+Alt+L` / `Cmd+Opt+L` via `LspCustomization` + `LspFormattingSupport`) and a Language Services status bar widget (`LspClientWidgetItem`).
* Exposes project settings under **Settings / Preferences -> Tools -> TypePHP (.tphp)** (`enabled`, `phpPath`, `tphpPath`, `backendPath`, `autoDownloadBackend`) with live client stop/restart on apply.
* Includes the synced `.tphp` TextMate grammar (`TextMateBundleProvider`, including `<<<"EOT"` heredocs and backticks), custom `.tphp` SVG icon (`IconProvider`), `TypePhpDocblockEnterHandler`, automatic macOS/Linux/Windows GUI `PATH` PHP detection (Homebrew, Herd, Windows) and Composer global shim discovery, and WSL command/flag patching (`dev.typephp.lang`).
* Requires **PHP 8.3+** and launches Composer-installed `tphp lsp` via `php -r` + `vendor/autoload.php` so Windows never holds an open lock on `vendor\bin\tphp` during `composer update`.

---

## Using Other Editors & Manual `tphp lsp` Options

If you are configuring Neovim, Zed, Helix, or an air-gapped environment, point your editor's stdio LSP client to `vendor/bin/tphp lsp` (or global `tphp lsp`):

```bash
vendor/bin/tphp lsp
vendor/bin/tphp lsp --backend=/path/to/phpantom_lsp
vendor/bin/tphp lsp --shadow-dir=/tmp/my-tphp-shadow
vendor/bin/tphp lsp --install-backend
vendor/bin/tphp lsp --no-auto-install
```

| Flag / Env Var | Description |
| :--- | :--- |
| **`--backend=cmd` / `TPHP_LSP_BACKEND`** | Explicitly specify the `phpantom_lsp` executable. |
| **`--shadow-dir=dir`** | Override the temporary shadow workspace directory. |
| **`--install-backend`** | Pre-download and install `phpantom_lsp` for your platform (useful in Docker/offline setups). |
| **`--no-auto-install` / `TPHP_NO_AUTO_DOWNLOAD=1`** | Disable automatic first-run backend download. |

### Backend Resolution Order (`BackendLocator` + `BackendInstaller`)

1. `--backend` flag or `TPHP_LSP_BACKEND`
2. System `PATH`
3. `$XDG_CACHE_HOME/tphp/bin` (`%LOCALAPPDATA%/tphp/bin` on Windows)
4. `~/.local/bin`
5. `~/.cargo/bin`
6. VS Code `globalStorage` (recursive lookup)

If not found (and auto-download is enabled), `BackendInstaller` downloads the matching Linux, macOS, or Windows (`x86_64` / `aarch64`) GitHub Release binary once on first run.

## How the Proxy Works (`ShadowWorkspace` & Composer Index)

`typephp/lang` runs a **100% regex-free** Volar-style stdio proxy (`ProxyServer`) over `phpantom_lsp`. `ShadowWorkspace`, `UriMapper`, and `ComposerProjectIndex` keep your git working tree clean:

* Mirrors `composer.json`, `composer.lock`, `vendor/` (falling back to unprivileged **NTFS junctions** via `mklink /J` on Windows without Admin or Developer Mode), handwritten `.php` symlinks, and `lspMode: true` compiled `.tphp` to `.php` files inside canonicalized `/tmp/tphp-lsp-<hash>`. Stamps `.tphp-version` (`Transpiler::CACHE_VERSION`) inside the shadow directory so `typephp/lang` upgrades auto-refresh stale files, and supports `tphp clean --shadow` for safe cleanup.
* Strips Windows verbatim extended-length URI prefixes (`//?/`, `/?/`, `///?/`, and percent-encoded backslashes) in `UriMapper::uriToPath()` and canonicalizes `sys_get_temp_dir()` so Go to Definition, References, and CodeLenses always map back to real project files rather than opening `%TEMP%` shadow copies.
* Ignores `dist/`, `build/`, `.tphp-check/`, and project-root `storage/`, `var/`, and `cache/` directories (in both `syncAll()` and `syncPhpFile()`, while still syncing nested application folders like `src/Storage/` and `src/cache/`), so framework caches and AOT builds never pollute LSP indexing, completions, or hover resolution.
* Uses lossless `{}` vs. `[]` JSON-RPC framing (`JsonRpcTransport`).
* Normalizes Windows-to-WSL UNC URIs (`file://wsl.localhost/<distro>/...`, `file://wsl$/<distro>/...`).
* Mirrors `workspace/didChangeWatchedFiles` events and polls Composer metadata out of band (`composer.json`, `composer.lock`, `vendor/composer/installed.json`, `vendor/composer/autoload_psr4.php`).
* Shares an `mtime`-cached `ComposerProjectIndex` across `HoverEnricher`, `CompletionEnricher`, `DefinitionEnricher`, `GenericArityChecker`, and `TypeAliasResolver` (`listProjectSourceFiles()` stays strictly scoped to project-owned files without crawling `vendor/`). `TypeAliasResolver` resets its symbol cache alongside the other enrichers whenever Composer metadata changes.

## Autocompletion (`CompletionEnricher`)

* **Type-position awareness:** Token-aware detection across parameters, primary constructors, returns, unions/intersections, shapes, properties, aliases, single- and multi-line unclosed `<...` generics, and statement-start typed locals.
* **Synthetic type-probing (`buildTypeProbe()`):** Uses a temporary PHP parameter probe inside the active namespace/`use` scope (with line neutralization and post-response restore) for class, interface, and enum completion inside closed and unclosed generics (`new Box<D` -> `Dog`, `new Box<|`).
* **Scoped symbols & keywords:** Merges `\PhpToken`-extracted brace-scoped `<T>` templates and `type`/`import type` aliases (including file-scoped, forward-declared class/file, and upcoming callable body aliases without leaking across closed scopes or namespaces), built-in `.tphp` types, and position-validated contextual keywords (`type`, `import type`, `from`, `as`, `covariant`, `contravariant`, `of`, `mutates`).
* **Multi-line `fn (...) { ... }` outer variables:** Reuses `ClosureCaptureScanner::collectOuterVars()` and `resolveOuterScanEnd()` to suggest outer variables (ranked above superglobals, with UTF-16 `textEdit` replacement) before `use (...)` is emitted in the shadow file, excluding the uninitialized LHS target (including `$fn = static fn () { ... }` and `$fn = #[Attr] static fn () { ... }`) and stopping cleanly at nested long `function () {}` and `class` boundaries.
* **Full `import type` completion:** Resolves exported aliases from project files, open buffers, and `vendor/` packages both when `from Source;` is present and before it is typed (`import type { |` / `import type |`), completing `from Source;` automatically.
* **Auto-import at usage sites:** Suggests unimported cross-file aliases with `additionalTextEdits` inserting `import type Alias from Source;` into the enclosing class, standalone callable, or file header (never inside property hooks).
* **Snippet & class-paren sanitization (`stripCallableSnippetArgs()`):** Strips auto-inserted `$param` placeholders on method/function/constructor snippets (`add(${1:\$element})$0` -> `add($0)`), and strips trailing `(...)` on class completions (`kind: 7`, `insertTextFormat: 1`) so you can immediately type `<T>()`, `()`, or `;` (applied on both `textDocument/completion` and `completionItem/resolve`).
* **PSR-12 auto-import spacing (`normalizeAutoImportEdit()`):** Ensures blank lines after `<?php`, `declare(...);`, or `namespace ...;` headers and before non-`use` declarations without adding extra blank lines between existing `use` statements (LF/CRLF safe).

## `.tphp`-Native Hover Signatures (`HoverEnricher`)

`HoverEnricher` intercepts upstream `textDocument/hover` responses (after `TypeAliasResolver` handles `type` and `import type` aliases), locates the declaring `.tphp` or `.php` file across open buffers and `ComposerProjectIndex` (covering direct and transitive `vendor/` packages), and enriches the hover:

* Renders `.tphp`-style signatures for classes, primary constructors (both `{}` and `;`-terminated forms such as `class Point(public int $x);` and `class Empty();`), constructors, methods, functions, properties (including promoted constructor, primary constructor, and `@property` declarations, pulling parameter descriptions from class docblock `@param` tags when present), and constants: showing `<T>`, `<covariant T of Bound = Default>`, `extends Base<T>`, `implements Iface<T>`, and rich `@param`/`@return`/`@var`/`@param-out`/`@self-out` (`mutates`) types even for plain `.php` vendor libraries.
* Displays full docblock prose (`summary`, paragraphs, `@deprecated`, `@param`/`@return` descriptions, `@throws`, `@see`) and resolves `{@inheritDoc}` across `extends`, `implements`, `use` traits, and PHPDoc `@implements`/`@extends`/`@mixin`/`@use` targets.
* Deduplicates `@param`/`@param-out`/`@return` descriptions individually against non-header upstream lines (ignoring `**template**`, `**$var**`, and `**return**` header pills), filters stale cached upstream descriptions against the live unsaved source docblock, and preserves live instantiated generic pills and Composer package badges.
* Passes local variables, internal PHP symbols, and unrecognized hovers through untouched.

## Type Alias Hover & Go to Definition (`TypeAliasResolver`)

`ProxyServer` routes `textDocument/hover`, `textDocument/definition`, and `textDocument/typeDefinition` through the **100% regex-free** `TypeAliasResolver` so `type` and `import type` aliases behave like first-class symbols:

* **Go to Definition & Type Definition (`Ctrl+Click` / `F12`):** Runs before upstream location results for both `textDocument/definition` and `textDocument/typeDefinition`, overriding upstream redirects that would otherwise stop on a local `import type` line so jumping from an imported alias lands straight on its true origin. Emits `LocationLink[]` (with exact `originSelectionRange`) when `capabilities.textDocument.definition.linkSupport` is enabled, or `Location` otherwise (preserving WSL `clientUriPrefix` URIs).
* **Rich Markdown hover:** Intercepts `type` and `import type` aliases before `HoverEnricher` (including when upstream returns `null`) and renders a ```` ```php ```` definition fence, parsed docblock prose (via `HoverEnricher::parseDocblock()`), and origin metadata (`Defined in \`...\``, `Imported from \`...\``, `Imported as \`...\` from \`...\``, or `Imported from \`...\` *(source could not be located)*`). For `from` targets (classes, methods, functions), `ProxyServer` keeps upstream PHP hover when present and falls back to `TypeAliasResolver`'s ```` ```php ```` target label only when upstream returns `null`.
* **Local & scoped aliases:** Resolves local `type` declarations and usages, including forward-declared primary-constructor/class-body aliases, method-signature usages, generic aliases, nested-scope shadowing, and docblock prose.
* **Cross-file `import type`, inheritance & re-exports:** Handles original names, `as` renames, and `from` class, method, and function targets (clicking the class, method, or function in `from ...` jumps directly to its declaration). Searches unsaved open buffers, `ComposerProjectIndex`, `TphpAutoloader`, and Reflection; walks classlike hierarchies via breadth-first search across `extends`, `implements`, and `use Trait;`; follows re-export chains with cycle detection up to depth `8`; and resolves `.php` `@phpstan-type`, `@psalm-type`, `@phpstan-import-type`, and `@psalm-import-type` origins.

## Go to Definition for Templates & `@see` Paths (`DefinitionEnricher`)

When upstream `phpantom_lsp` returns no result (`null` or `[]`) for `textDocument/definition` (after `TypeAliasResolver` runs), `ProxyServer` falls back to the **100% regex-free** `DefinitionEnricher` so PHP symbol definitions (including `@see SomeClass`) always take precedence:

* **Twig templates (`.twig`):** Resolves any constant string literal ending in `.twig` (including Symfony `@Namespace/...` and `@!Namespace/...` prefixes). Statically parses `config/packages/twig.{yaml,yml,php}` (`default_path`, `paths`, `%kernel.project_dir%`, `__DIR__`, `dirname(__DIR__, N)`) and `config/bundles.php` via `mtime`-cached `\PhpToken`/YAML scanning (never executing user config files), checks `templates/bundles/<Name>Bundle/...` overrides, resolves vendor bundles through `ComposerProjectIndex`, and falls back to `templates/`, `resources/views/`, `views/`, and `app/Resources/views/`.
* **Laravel Blade views:** Resolves explicit `.blade.php` string literals anywhere and call-site-gated view names (avoiding false positives on `route()`, `config()`, `__()`, `App::make()`, or data arrays) in `view()`, `View::make()`, `View::exists()`, `View::first([...])`, `response()->view()`, `Response::view()`, `Route::view()`, Mailable/Notification/Livewire methods (`->view()`, `->markdown()`, `->text()`, `->layout()`, `->extends()`), `new Content(view:|html:|text:|markdown:)`, and Livewire `#[Layout(...)]`. Statically parses `config/view.php` `'paths'` (`resource_path()`, `base_path()`, `app_path()`, `__DIR__`, strings) plus default `resources/views/`, maps dots to slashes (`.blade.php`, `.php`, `.html`), and supports vendor overrides (`'mail::html.button'` → `resources/views/vendor/mail/html/button.blade.php`).
* **`@see` & `{@see ...}` file paths:** Resolves paths in block tags (`* @see ../../config/doctrine/Post.orm.xml`), single-line docblocks (`/** @see ... */`), and inline `{@see ...}` tags (with optional trailing descriptions and `:line` / `#Lline` 1-based line anchors). Checks relative to the `.tphp` file's directory first, then project root and Twig template roots for `.twig` targets; ignores URLs (`://`, `mailto:`), `$vars`, and nonexistent files.
* **`Location` / `LocationLink` & WSL support:** Checks `capabilities.textDocument.definition.linkSupport` during `initialize` to emit `LocationLink[]` with exact `originSelectionRange` highlighting when supported (or standard `Location` otherwise), preserving WSL `clientUriPrefix` URIs.
* **Cache invalidation:** Config caches reset automatically when `mtime` changes, on Composer metadata changes, and on `Lang::reset()`.

## Rename (`F2`), CodeLens, Formatting & Passthrough

* **Safe `F2` / `Shift+F6` rename refactoring (`prepareRename` & `rename`):** Enabled whenever the upstream PHP LSP advertises `renameProvider`. `ProxyServer` translates `textDocument/prepareRename` and `textDocument/rename` positions into shadow coordinates and safely remaps both `changes` and `documentChanges` (`TextDocumentEdit` and `RenameFile` ops) back to real `.tphp` and `.php` URIs:
  * Preserves the client's `clientVersion` on open `TextDocumentEdit`s (never leaking probe-bumped `upstreamVersion`), and preserves `.tphp` extensions on PSR-4 `RenameFile` operations.
  * Drops edits inside synthetic generated-only PHP spans via `SourceMap::isSyntheticInsertion()` (such as auto-captured `use ($count)`, synthetic `@var` names, or lowered `mixed`), while resolving transformed expressions like `(Dog) => list<Dog>` via `SourceMap::findRelocationContaining()`.
  * Verifies `substr($source, $start, $len) === $genSlice` before keeping any `.tphp` edit and deduplicates overlapping spans (such as a parameter signature plus its `@param` tag) so `.tphp` files are never corrupted.
* **CodeLens remapping:** Remaps `editor.action.showReferences` arguments (`arguments[0]` URI, `arguments[1]` position, `arguments[2]` locations array) back to real `.tphp` URIs and positions on both `textDocument/codeLens` and `codeLens/resolve`, and drops empty or commandless lenses.
* **Native formatting:** Serves `textDocument/formatting` and `textDocument/rangeFormatting` directly via `Formatter` using minimal line-diff LSP `TextEdit`s without forwarding upstream.
* **Generic passthrough:** Rewrites URIs and UTF-16 ranges across requests such as `documentHighlight`, `callHierarchy/*`, and `foldingRange`.

## Diagnostics: High-Signal Only

The proxy supports both LSP 3.17 pull diagnostics (`textDocument/diagnostic`) and push `publishDiagnostics` (deduplicated). All static type-mismatch noise is intentionally suppressed so runtime-first workflows stay quiet and accurate:

| Severity | Source | What It Reports |
| :--- | :--- | :--- |
| **Red Error (`1`)** | `Transpiler`, PHP parser, `DiagnosticFilter` | `.tphp` structural errors with exact UTF-16 token-range underlines (including UTF-16 code-unit line-fallback ranges on lines with multi-byte UTF-8 or emoji characters; `duplicate_template_parameter`, `duplicate_type_alias`, `cyclic_type_alias`, `export_type_not_supported`, `postfix_nullable_type`, `invalid_template_variance`, `invalid_template_bound`, primary constructor errors such as `duplicate_constructor` and `unused_primary_constructor_param`, and syntax/lowering errors; tolerant mode continues transpiling the enclosing body so IDE features stay responsive while cascading PHP parse noise is suppressed), PHP syntax errors, missing arguments (`argument_count_mismatch`), and unknown named arguments (`unknown_named_argument`). |
| **Yellow Warning (`2`)** | `GenericArityChecker` | `non_generic_type_arguments` and `invalid_type_argument_count` on userland and `vendor/` classes (including vendor classes made generic via `.stub` files through `StubManager::getClassDoc()`), interfaces, traits, enums, functions, static methods (inheriting class template slots when referencing an unshadowed class template, for example `Box::pick<string>(...)`), and instance methods (via conservative receiver resolution across `$this`, typed params/locals, promoted primary constructor properties, `new`, `$this->prop->`, `Enum::Case->`, known return classes, and closure `use (...)`). Reads same-file, open unsaved buffers, `ComposerProjectIndex` (including `vendor/composer/installed.json`), and Reflection. |
| **Yellow Warning (`2`)** | `UnusedTemplateChecker` | `unused_template_parameter` when a declared `<T>` on a function, method, closure, arrow, multi-line `fn`, non-empty classlike (including classes with primary constructor parameters), or generic `type` alias is never used. Respects inner shadowing, duplicate names in the same scope (no stacked warning alongside `duplicate_template_parameter`), cross-template bounds/defaults, PHPDoc tags, `mutates`/`@self-out`, attributed anonymous classes, untyped property hooks, and empty marker classes (`class Marker<T> {}`, `class Marker<T>() {}`, and `class Marker<T>();`). |
| **Yellow Warning (`2`)** | `TphpStructureChecker` | `shadowed_template_parameter` when an inner `<T>` shadows an enclosing template parameter (ignoring sibling methods and anonymous classes); `unknown_imported_type_alias` when `import type Missing from Source;` references an alias not exported by a resolvable class, method, or function (including open unsaved buffers, re-exports, inherited parents/traits, and `vendor/` packages via `ComposerProjectIndex`); and `relative_import_type_target` when a namespaced `import type` uses an unimported, qualified relative `from` target (such as `App\Services\TaskService` without a leading `\`) that does not exist relative to the current namespace but **does** exist at root (`\App\Services\TaskService`), suggesting an existing `use` alias or `\FQCN`. |
| **Yellow Warning (`2`)** | `DiagnosticFilter` | Undefined variables, classes, functions, and members (`unknown_variable`, `unknown_class`, `unknown_function`, `unknown_member`), respecting magic `__get`/`__set`/`__call`/`__callStatic`, `@property`/`@method`, and TypePHP-only refinement keywords (`unsigned-int`, `positive-float`, etc.). Suppresses false-positive `unknown_class` warnings on in-scope `type`/`import type` aliases and templates while keeping warnings for out-of-scope aliases, missing classes, and `new Alias()`. |

All four `.tphp` linters share `TphpWalker`, a single recursive-descent `.tphp` grammar walker (including multi-line `fn (...) { ... }` closure bodies and `;`-terminated primary constructor classes) with lazy UTF-16 position mapping.

## Current LSP Limitations

* **Disabled LSP capabilities:** `codeActionProvider` (quick fixes), `semanticTokensProvider`, and `inlayHintProvider` are disabled by default. `renameProvider` tracks upstream PHP symbol renaming (`classes`, `methods`, `properties`, `functions`, `variables`); while `type` and `import type` aliases support hover and Go to Definition / Type Definition via `TypeAliasResolver`, renaming `.tphp`-specific `<T>` template parameters or `type` / `import type` alias declarations directly still depends on upstream PHPDoc rename support.
* **Conservative `GenericArityChecker` & `TphpStructureChecker` exclusions:** To guarantee zero false positives, arity checking bails out silently on internal PHP/SPL/extension symbols, unresolved symbols or receivers, dynamic member/variable calls (`$obj->$m<T>()`, `$fn<T>()`), branched or conditional variable reassignments, `__call` / `__callStatic`, `@method`, and `import type` aliases. (Userland and `vendor/` classes annotated via `.stub` files consult `StubManager::getClassDoc()` so stub-defined generics validate cleanly.) Likewise, `unknown_imported_type_alias` and `relative_import_type_target` bail out silently whenever targets cannot be located on disk or in open buffers.
* **`.stub` hover enrichment:** `HoverEnricher` enriches userland and vendor `.php` / `.tphp` source files; `.stub` declaration files (see [Native PHP, C Extensions & Stubs](/lang/docs/toolchain/native-php-and-stubs)) are not currently parsed for hover enrichment.
