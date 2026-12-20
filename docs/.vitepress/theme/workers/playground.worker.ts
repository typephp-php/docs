import { PHP, loadPHPRuntime } from '@php-wasm/universal';
import { getPHPLoaderModule } from '@php-wasm/web-8-5';
import { hashContent } from '../components/scripts/php-type-algebra';

let php: PHP | null = null;
let isReady = false;
let activeRunStreamId = 0;
let currentRunStreamId = 0;
let pendingStdout = '';
let pendingStderr = '';
let streamFlushTimer: ReturnType<typeof setTimeout> | null = null;
let lastStreamFlushAt = 0;

function resetStreamBuffers() {
  if (streamFlushTimer) {
    clearTimeout(streamFlushTimer);
    streamFlushTimer = null;
  }
  pendingStdout = '';
  pendingStderr = '';
}

function flushWorkerStream(runId: number) {
  if (streamFlushTimer) {
    clearTimeout(streamFlushTimer);
    streamFlushTimer = null;
  }
  if (runId === 0 || runId !== activeRunStreamId) {
    pendingStdout = '';
    pendingStderr = '';
    return;
  }
  if (pendingStdout) {
    self.postMessage({
      type: 'RUN_STREAM_CHUNK',
      runId,
      stream: 'stdout',
      chunk: sanitizeOutput(pendingStdout),
    });
    pendingStdout = '';
  }
  if (pendingStderr) {
    self.postMessage({
      type: 'RUN_STREAM_CHUNK',
      runId,
      stream: 'stderr',
      chunk: sanitizeOutput(pendingStderr),
    });
    pendingStderr = '';
  }
  lastStreamFlushAt = performance.now();
}

const RUNNER_PHP = `<?php
declare(strict_types=1);

ini_set('html_errors', '0');
ini_set('display_errors', '0');
ini_set('default_socket_timeout', '2');
error_reporting(E_ALL);

if (!defined('STDERR')) {
    define('STDERR', fopen('php://stderr', 'wb'));
}
if (!defined('STDOUT')) {
    define('STDOUT', fopen('php://stdout', 'wb'));
}

require_once '/typephp/vendor/autoload.php';

use TypePHP\\Internal\\Util\\Config;
use TypePHP\\Internal\\Io\\StreamWrapper;

function sanitizePath(string $path): string {
    $normalized = str_replace('\\\\', '/', $path);
    foreach (['/workspace/transformed/', '/workspace/files/'] as $prefix) {
        if (str_starts_with($normalized, $prefix)) {
            return substr($normalized, strlen($prefix));
        }
    }
    if (str_ends_with($normalized, 'transformed.php') || str_ends_with($normalized, 'playground.php')) {
        return 'playground.php';
    }
    if (str_ends_with($normalized, 'transformed.tphp') || str_ends_with($normalized, 'playground.tphp')) {
        return 'playground.tphp';
    }
    if (str_ends_with($normalized, '.__tphp__.php')) {
        $normalized = substr($normalized, 0, -13) . '.tphp';
    }
    return basename($normalized);
}

function sanitizeText(string $text): string {
    return str_replace(
        [
            '.__tphp__.php',
            '/workspace/transformed/',
            '/workspace/files/',
            '/workspace/transformed.php',
            '/workspace/playground.php',
            '/workspace/transformed.tphp',
            '/workspace/playground.tphp',
            'transformed.php',
            'transformed.tphp',
        ],
        [
            '.tphp',
            '',
            '',
            'playground.php',
            'playground.php',
            'playground.tphp',
            'playground.tphp',
            'playground.php',
            'playground.tphp',
        ],
        $text
    );
}

set_error_handler(function (int $errno, string $errstr) {
    if (str_contains($errstr, '[TypePHP Violation]')) {
        $cleanStr = sanitizeText($errstr);
        $warnLine = "PHP Warning:  {$cleanStr}\\n";
        file_put_contents('php://stderr', $warnLine);
        if (function_exists('post_message_to_js')) {
            $json = json_encode(['type' => 'stderr', 'data' => $warnLine], JSON_INVALID_UTF8_SUBSTITUTE);
            if ($json !== false) {
                @post_message_to_js($json);
            }
        }
        return true;
    }
    return false;
}, E_USER_WARNING);

function formatExceptionTrace(\\Throwable $e): string {
    $className = get_class($e);
    $message = sanitizeText($e->getMessage());
    $file = sanitizePath($e->getFile());
    $line = $e->getLine();

    $output = "Fatal error: Uncaught {$className}: {$message} in {$file} on line {$line}\\n";
    $output .= "Stack trace:\\n";

    $rawTrace = $e->getTrace();
    $filteredFrames = [];

    foreach ($rawTrace as $frame) {
        $frameFile = isset($frame['file']) ? sanitizePath($frame['file']) : '';
        $frameLine = isset($frame['line']) ? $frame['line'] : null;
        $frameFunc = $frame['function'] ?? '';
        $frameClass = $frame['class'] ?? '';

        if (
            $frameFile === '' ||
            str_contains($frameFile, 'runner.php') ||
            str_contains($frameFile, '/typephp/') ||
            str_contains($frameFile, '/typephp-lang/') ||
            str_starts_with($frameClass, 'TypePHP\\\\')
        ) {
            continue;
        }

        if ($frameFunc === '{closure}' || str_contains($frameFunc, '{closure')) {
            if ($frameLine !== null && $frameLine === $line) {
                continue;
            }
            if (!empty($frame['args']) && is_string($frame['args'][0] ?? null) && str_contains($frame['args'][0], '<')) {
                continue;
            }
        }

        if ($frameLine !== null && $frameLine === $line && $frameFunc === '__construct') {
            continue;
        }

        $filteredFrames[] = $frame;
    }

    if (empty($filteredFrames)) {
        $output .= "#0 {main}\\n";
        $output .= "  thrown in {$file} on line {$line}\\n";
        return $output;
    }

    $visibleIndex = 0;
    foreach ($filteredFrames as $frame) {
        $frameFile = isset($frame['file']) ? sanitizePath($frame['file']) : $file;
        $frameLineStr = isset($frame['line']) ? "({$frame['line']})" : '';

        $call = '';
        if (isset($frame['class'])) {
            $call .= $frame['class'] . ($frame['type'] ?? '->');
        }
        $call .= ($frame['function'] ?? '{main}');

        if ($call !== '{main}') {
            $argsSummary = [];
            if (!empty($frame['args'])) {
                foreach ($frame['args'] as $arg) {
                    $argsSummary[] = match (get_debug_type($arg)) {
                        'string' => "'" . (strlen($arg) > 15 ? substr($arg, 0, 12) . '...' : $arg) . "'",
                        'int', 'float' => (string) $arg,
                        'bool' => $arg ? 'true' : 'false',
                        'null' => 'null',
                        'array' => 'Array',
                        default => is_object($arg) ? get_class($arg) : get_debug_type($arg),
                    };
                }
            }
            $call .= '(' . implode(', ', $argsSummary) . ')';
        }

        $output .= "#{$visibleIndex} {$frameFile}{$frameLineStr}: {$call}\\n";
        $visibleIndex++;
    }

    $output .= "#{$visibleIndex} {main}\\n";
    $output .= "  thrown in {$file} on line {$line}\\n";

    return $output;
}

function scanPhpFileSymbols(string $source): array {
    $tokens = \\PhpToken::tokenize($source);
    $count = count($tokens);
    $namespace = '';
    $classes = [];
    $hasTopLevelFunction = false;
    $hasTopLevelConst = false;
    $braceDepth = 0;
    $inClassLike = false;
    $classBraceStart = 0;
    $prevSigId = null;

    for ($i = 0; $i < $count; $i++) {
        $tok = $tokens[$i];
        if ($tok->id === T_WHITESPACE || $tok->id === T_COMMENT || $tok->id === T_DOC_COMMENT) {
            continue;
        }

        if ($tok->text === '{' || $tok->id === T_CURLY_OPEN || $tok->id === T_DOLLAR_OPEN_CURLY_BRACES) {
            $braceDepth++;
        } elseif ($tok->text === '}') {
            $braceDepth = max(0, $braceDepth - 1);
            if ($inClassLike && $braceDepth <= $classBraceStart) {
                $inClassLike = false;
            }
        } elseif ($tok->id === T_NAMESPACE && $prevSigId !== T_DOUBLE_COLON) {
            $ns = '';
            for ($j = $i + 1; $j < $count; $j++) {
                $t = $tokens[$j];
                if ($t->id === T_WHITESPACE || $t->id === T_COMMENT || $t->id === T_DOC_COMMENT) {
                    continue;
                }
                if ($t->id === T_STRING || $t->id === T_NAME_QUALIFIED || $t->id === T_NAME_FULLY_QUALIFIED) {
                    $ns = ltrim($t->text, '\\\\');
                    break;
                }
                if ($t->text === ';' || $t->text === '{') {
                    $ns = '';
                    break;
                }
            }
            $namespace = $ns;
        } elseif (
            ($tok->id === T_CLASS && $prevSigId !== T_DOUBLE_COLON && $prevSigId !== T_NEW) ||
            $tok->id === T_INTERFACE ||
            $tok->id === T_TRAIT ||
            $tok->id === T_ENUM
        ) {
            for ($j = $i + 1; $j < $count; $j++) {
                $t = $tokens[$j];
                if ($t->id === T_WHITESPACE || $t->id === T_COMMENT || $t->id === T_DOC_COMMENT) {
                    continue;
                }
                if ($t->id === T_STRING) {
                    $fqcn = $namespace !== '' ? $namespace . '\\\\' . $t->text : $t->text;
                    $classes[] = $fqcn;
                    $inClassLike = true;
                    $classBraceStart = $braceDepth;
                    break;
                }
                break;
            }
        } elseif ($tok->id === T_FUNCTION && !$inClassLike) {
            for ($j = $i + 1; $j < $count; $j++) {
                $t = $tokens[$j];
                if ($t->id === T_WHITESPACE || $t->id === T_COMMENT || $t->id === T_DOC_COMMENT || $t->text === '&') {
                    continue;
                }
                if ($t->id === T_STRING) {
                    $hasTopLevelFunction = true;
                }
                break;
            }
        } elseif ($tok->id === T_CONST && !$inClassLike) {
            $hasTopLevelConst = true;
        }

        $prevSigId = $tok->id;
    }

    return [
        'classes' => $classes,
        'hasTopLevelFunction' => $hasTopLevelFunction,
        'hasTopLevelConst' => $hasTopLevelConst,
    ];
}

$userConfig = [];
if (file_exists('/workspace/config.json')) {
    $raw = file_get_contents('/workspace/config.json');
    if ($raw !== false) {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            $userConfig = $decoded;
        }
    }
}

$manifest = ['entryFile' => 'playground.php', 'files' => []];
if (file_exists('/workspace/manifest.json')) {
    $rawManifest = file_get_contents('/workspace/manifest.json');
    if ($rawManifest !== false) {
        $decodedManifest = json_decode($rawManifest, true);
        if (is_array($decodedManifest)) {
            $manifest = $decodedManifest;
        }
    }
}

$entryFile = (string) ($manifest['entryFile'] ?? 'playground.php');
$allFiles = is_array($manifest['files'] ?? null) ? $manifest['files'] : [];

$stubPaths = [];
$phpFiles = [];
foreach ($allFiles as $relPath) {
    if (str_ends_with($relPath, '.stub') || str_ends_with($relPath, '.stub.php')) {
        $stubPaths[] = '/workspace/files/' . $relPath;
    } elseif (str_ends_with($relPath, '.php') || str_ends_with($relPath, '.tphp')) {
        $phpFiles[] = $relPath;
    }
}

$isEnabled = (bool) ($userConfig['enabled'] ?? true);
$eliminateProven = (bool) ($userConfig['eliminateStaticallyProvenChecks'] ?? $userConfig['eliminate_statically_proven_checks'] ?? true);
$onViolation = $userConfig['onViolation'] ?? 'throw';
$redactValues = (bool) ($userConfig['redactValues'] ?? false);
$ignoreDepth = isset($userConfig['ignoreTraceDepth']) ? max(1, (int) $userConfig['ignoreTraceDepth']) : 25;
$magicPropertyReads = (bool) ($userConfig['magicPropertyReads'] ?? false);
$userInlineVars = $userConfig['inlineVars'] ?? [];

Config::set([
    'enabled' => $isEnabled,
    'eliminate_statically_proven_checks' => $eliminateProven,
    'on_violation' => $onViolation,
    'report_file' => '/workspace/report.json',
    'fail_on_report' => false,
    'redact_values' => $redactValues,
    'ignore_trace_depth' => $ignoreDepth,
    'cache' => false,
    'include' => ['/workspace/files/**', '/workspace/transformed/**', '/workspace/playground.php', '/workspace/transformed.php'],
    'exclude' => ['/typephp/**', '/workspace/files/vendor/**', '/workspace/transformed/vendor/**'],
    'stubs' => $stubPaths,
    'vendor_boundary_only' => false,
    'magic_properties' => [
        'write' => true,
        'read' => $magicPropertyReads,
    ],
    'array_validation' => $userConfig['arrayValidation'] ?? $userConfig['array_validation'] ?? 'full',
    'strict_return_generic_invariance' => (bool) ($userConfig['strictReturnGenericInvariance'] ?? $userConfig['strict_return_generic_invariance'] ?? true),
    'respect_native_nullability' => (bool) ($userConfig['respectNativeNullability'] ?? true),
    'respect_ignore_tags' => (bool) ($userConfig['respectIgnoreTags'] ?? true),
    'inline_vars' => [
        'properties' => (bool) ($userInlineVars['properties'] ?? true),
        'generics'   => (bool) ($userInlineVars['generics'] ?? true),
        'callables'  => (bool) ($userInlineVars['callables'] ?? true),
        'scalars'    => (bool) ($userInlineVars['scalars'] ?? true),
        'arrays'     => (bool) ($userInlineVars['arrays'] ?? true),
        'objects'    => (bool) ($userInlineVars['objects'] ?? true),
    ],
]);

$classMap = [];
$functionHelperFiles = [];

if (class_exists(\\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::class)) {
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::reset();
    \\TypePHP\\Lang\\Internal\\Transpiler\\HierarchySymbolScanner::reset();
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::setProjectRoot('/workspace/files');
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::addClassMapPath('/workspace/files');
}

foreach ($phpFiles as $relPath) {
    $srcPath = '/workspace/files/' . $relPath;
    $rawSource = file_get_contents($srcPath);
    if ($rawSource === false) {
        continue;
    }
    $isTphpFile = str_ends_with(strtolower($relPath), '.tphp');
    $trimmedStart = ltrim(ltrim($rawSource, "\\xEF\\xBB\\xBF"));
    if ($trimmedStart !== '' && !str_starts_with($trimmedStart, '<?') && !str_starts_with($trimmedStart, '#!')) {
        $rawSource = "<?php\\n" . $rawSource;
        file_put_contents($srcPath, $rawSource);
    }
    $compiledSource = $rawSource;
    if ($isTphpFile) {
        if (!class_exists(\\TypePHP\\Lang\\Lang::class)) {
            file_put_contents('php://stderr', "Fatal error: TypePHP Lang transpiler is not bundled in this WASM build.\\n");
            exit(255);
        }
        try {
            $compiledSource = \\TypePHP\\Lang\\Lang::transpile($rawSource, $srcPath);
        } catch (\\Throwable $e) {
            file_put_contents('php://stderr', formatExceptionTrace($e));
            exit(255);
        }
    }

    $transformedPath = '/workspace/transformed/' . $relPath;
    $logicalTransformPath = $isTphpFile
        ? '/workspace/transformed/' . substr($relPath, 0, -5) . '.__tphp__.php'
        : $transformedPath;
    $dir = dirname($transformedPath);
    if (!is_dir($dir)) {
        mkdir($dir, 0777, true);
    }

    $isVendorFile = str_starts_with($relPath, 'vendor/');
    if (!$isEnabled || $isVendorFile || trim($compiledSource) === '') {
        file_put_contents($transformedPath, $compiledSource);
    } else {
        try {
            $transformed = StreamWrapper::transformSource($compiledSource, $logicalTransformPath);
            file_put_contents($transformedPath, $transformed);
        } catch (\\PhpParser\\Error $e) {
            $line = $e->getStartLine();
            $rawMsg = sanitizeText($e->getRawMessage());
            $displayFile = sanitizePath($srcPath);
            file_put_contents('php://stderr', "Parse error: syntax error, {$rawMsg} in {$displayFile} on line {$line}\\n");
            exit(255);
        } catch (\\Throwable $e) {
            file_put_contents('php://stderr', formatExceptionTrace($e));
            exit(255);
        }
    }

    if ($relPath !== $entryFile) {
        // Scan Phase 1 compiled PHP so class<T> / function<T>() tokenize cleanly
        $meta = scanPhpFileSymbols($compiledSource);
        foreach ($meta['classes'] as $fqcn) {
            $classMap[strtolower($fqcn)] = $transformedPath;
        }
        if ($meta['hasTopLevelFunction'] || $meta['hasTopLevelConst']) {
            $functionHelperFiles[] = $transformedPath;
        }
    }
}

spl_autoload_register(function (string $class) use ($classMap): void {
    $key = strtolower(ltrim($class, '\\\\'));
    if (isset($classMap[$key])) {
        require_once $classMap[$key];
    }
});

$entryTarget = '/workspace/transformed/' . $entryFile;
if (!file_exists($entryTarget)) {
    exit(0);
}

$entryContent = file_get_contents($entryTarget);
if ($entryContent === false || trim($entryContent) === '') {
    exit(0);
}

set_include_path('/workspace/transformed' . PATH_SEPARATOR . get_include_path());
if (is_dir('/workspace/transformed')) {
    chdir('/workspace/transformed');
}

try {
    ob_implicit_flush(true);
    ob_start(static function (string $chunk): string {
        if ($chunk === '') {
            return '';
        }
        $clean = sanitizeText($chunk);
        if (function_exists('post_message_to_js')) {
            $json = json_encode(['type' => 'stdout', 'data' => $clean], JSON_INVALID_UTF8_SUBSTITUTE);
            if ($json !== false) {
                @post_message_to_js($json);
            }
        }
        return $clean;
    }, 1);
    foreach ($functionHelperFiles as $helperFile) {
        require_once $helperFile;
    }
    require $entryTarget;
    while (ob_get_level() > 0) {
        ob_end_flush();
    }
} catch (\\Throwable $e) {
    while (ob_get_level() > 0) {
        ob_end_flush();
    }
    file_put_contents('php://stderr', formatExceptionTrace($e));
    exit(255);
}
`;

const TRANSFORMER_PHP = `<?php
declare(strict_types=1);

ini_set('html_errors', '0');
ini_set('display_errors', '0');

require_once '/typephp/vendor/autoload.php';

use TypePHP\\Internal\\Util\\Config;
use TypePHP\\Internal\\Io\\StreamWrapper;

$userConfig = [];
if (file_exists('/workspace/config.json')) {
    $raw = file_get_contents('/workspace/config.json');
    if ($raw !== false) {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            $userConfig = $decoded;
        }
    }
}

$manifest = ['activeFile' => 'playground.php', 'files' => []];
if (file_exists('/workspace/manifest.json')) {
    $rawManifest = file_get_contents('/workspace/manifest.json');
    if ($rawManifest !== false) {
        $decodedManifest = json_decode($rawManifest, true);
        if (is_array($decodedManifest)) {
            $manifest = $decodedManifest;
        }
    }
}

$activeFile = (string) ($manifest['activeFile'] ?? 'playground.php');
$allFiles = is_array($manifest['files'] ?? null) ? $manifest['files'] : [];
$stubPaths = [];
foreach ($allFiles as $relPath) {
    if (str_ends_with($relPath, '.stub') || str_ends_with($relPath, '.stub.php')) {
        $stubPaths[] = '/workspace/files/' . $relPath;
    }
}

$srcPath = '/workspace/files/' . $activeFile;
$source = file_exists($srcPath) ? file_get_contents($srcPath) : false;
if ($source === false || trim($source) === '') {
    echo json_encode(['isTphp' => false, 'compiledPhp' => '', 'transformedCode' => '']);
    exit(0);
}

$isEnabled = (bool) ($userConfig['enabled'] ?? true);
$isStub = str_ends_with($activeFile, '.stub') || str_ends_with($activeFile, '.stub.php');
$isVendor = str_starts_with($activeFile, 'vendor/');
$isTphp = str_ends_with(strtolower($activeFile), '.tphp');
$trimmedStart = ltrim(ltrim($source, "\\xEF\\xBB\\xBF"));
if ($trimmedStart !== '' && !str_starts_with($trimmedStart, '<?') && !str_starts_with($trimmedStart, '#!')) {
    $source = "<?php\\n" . $source;
}
$compiledPhp = $source;
if ($isTphp && !$isStub && class_exists(\\TypePHP\\Lang\\Lang::class)) {
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::reset();
    \\TypePHP\\Lang\\Internal\\Transpiler\\HierarchySymbolScanner::reset();
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::setProjectRoot('/workspace/files');
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::addClassMapPath('/workspace/files');
    try {
        $compiledPhp = \\TypePHP\\Lang\\Lang::transpileWithMap($source, $srcPath, tolerant: true)->code;
    } catch (\\Throwable $e) {
        $compiledPhp = $source;
    }
}
if (!$isEnabled || $isStub || $isVendor) {
    echo json_encode([
        'isTphp' => $isTphp,
        'compiledPhp' => $compiledPhp,
        'transformedCode' => $compiledPhp,
    ], JSON_INVALID_UTF8_SUBSTITUTE);
    exit(0);
}

$eliminateProven = (bool) ($userConfig['eliminateStaticallyProvenChecks'] ?? $userConfig['eliminate_statically_proven_checks'] ?? true);
$strictReturnGenericInvariance = (bool) ($userConfig['strictReturnGenericInvariance'] ?? $userConfig['strict_return_generic_invariance'] ?? true);
$magicPropertyReads = (bool) ($userConfig['magicPropertyReads'] ?? false);
$userInlineVars = $userConfig['inlineVars'] ?? [];

Config::set([
    'cache' => false,
    'eliminate_statically_proven_checks' => $eliminateProven,
    'strict_return_generic_invariance' => $strictReturnGenericInvariance,
    'array_validation' => $userConfig['arrayValidation'] ?? $userConfig['array_validation'] ?? 'full',
    'stubs' => $stubPaths,
    'magic_properties' => [
        'write' => true,
        'read' => $magicPropertyReads,
    ],
    'respect_ignore_tags' => (bool) ($userConfig['respectIgnoreTags'] ?? true),
    'inline_vars' => [
        'properties' => (bool) ($userInlineVars['properties'] ?? true),
        'generics'   => (bool) ($userInlineVars['generics'] ?? true),
        'callables'  => (bool) ($userInlineVars['callables'] ?? true),
        'scalars'    => (bool) ($userInlineVars['scalars'] ?? true),
        'arrays'     => (bool) ($userInlineVars['arrays'] ?? true),
        'objects'    => (bool) ($userInlineVars['objects'] ?? true),
    ],
]);

$logicalPath = $isTphp
    ? '/workspace/transformed/' . substr($activeFile, 0, -5) . '.__tphp__.php'
    : '/workspace/transformed/' . $activeFile;
try {
    $transformed = StreamWrapper::transformSource($compiledPhp, $logicalPath);
} catch (\\Throwable $e) {
    $transformed = $compiledPhp;
}
echo json_encode([
    'isTphp' => $isTphp,
    'compiledPhp' => $compiledPhp,
    'transformedCode' => $transformed,
], JSON_INVALID_UTF8_SUBSTITUTE);
`;

const FORMATTER_PHP = `<?php
declare(strict_types=1);
ini_set('html_errors', '0');
ini_set('display_errors', '0');
require_once '/typephp/vendor/autoload.php';
$payload = [];
if (file_exists('/workspace/format_payload.json')) {
    $raw = file_get_contents('/workspace/format_payload.json');
    $decoded = $raw !== false ? json_decode($raw, true) : null;
    if (is_array($decoded)) {
        $payload = $decoded;
    }
}
$code = (string) ($payload['code'] ?? '');
$activeFile = (string) ($payload['activeFile'] ?? 'playground.tphp');
if (
    $code !== '' &&
    str_ends_with(strtolower($activeFile), '.tphp') &&
    class_exists(\\TypePHP\\Lang\\Internal\\Formatter\\Formatter::class)
) {
    echo \\TypePHP\\Lang\\Internal\\Formatter\\Formatter::format($code, $activeFile);
    exit(0);
}
echo $code;
`;

const COMPLETER_PHP = `<?php
declare(strict_types=1);
ini_set('html_errors', '0');
ini_set('display_errors', '0');
require_once '/typephp/vendor/autoload.php';

function utf8ToUtf16LenC(string $str): int {
    $len = strlen($str);
    $utf16 = 0;
    for ($i = 0; $i < $len; $i++) {
        $b = ord($str[$i]);
        if ($b < 0x80) $utf16 += 1;
        elseif (($b & 0xE0) === 0xC0) { $utf16 += 1; $i += 1; }
        elseif (($b & 0xF0) === 0xE0) { $utf16 += 1; $i += 2; }
        elseif (($b & 0xF8) === 0xF0) { $utf16 += 2; $i += 3; }
    }
    return $utf16;
}

function lspPosToUtf16OffsetC(string $text, int $line, int $utf16Char): int {
    $lines = explode("\\n", $text);
    $target = max(0, min(count($lines) - 1, $line));
    $offset = 0;
    for ($i = 0; $i < $target; $i++) {
        $offset += utf8ToUtf16LenC($lines[$i]) + 1;
    }
    return $offset + max(0, min(utf8ToUtf16LenC($lines[$target] ?? ''), $utf16Char));
}

$raw = file_exists('/workspace/complete_payload.json') ? file_get_contents('/workspace/complete_payload.json') : false;
$payload = is_string($raw) ? json_decode($raw, true) : null;
if (!is_array($payload) || !class_exists(\\TypePHP\\Lang\\Internal\\Lsp\\CompletionEnricher::class)) {
    echo json_encode(['inTypePosition' => false, 'items' => []]);
    exit(0);
}

$activeFile = (string) ($payload['activeFile'] ?? 'playground.tphp');
$source = str_replace(["\\r\\n", "\\r"], "\\n", (string) ($payload['code'] ?? ''));
$line = max(0, (int) ($payload['line'] ?? 0));
$col = max(0, (int) ($payload['character'] ?? 0));
$filesMap = is_array($payload['files'] ?? null) ? $payload['files'] : [];
$openBuffers = [];
foreach ($filesMap as $fName => $fContent) {
    if (is_string($fContent)) {
        $openBuffers['/workspace/files/' . ltrim(str_replace('\\\\', '/', $fName), '/')] = str_replace(["\\r\\n", "\\r"], "\\n", $fContent);
    }
}
$absActive = '/workspace/files/' . ltrim(str_replace('\\\\', '/', $activeFile), '/');
$openBuffers[$absActive] = $source;

\\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::reset();
\\TypePHP\\Lang\\Internal\\Lsp\\CompletionEnricher::reset();
\\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::setProjectRoot('/workspace/files');
\\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::addClassMapPath('/workspace/files');

use TypePHP\\Lang\\Internal\\Lsp\\CompletionEnricher;

$prep = CompletionEnricher::prepareForCompletion($source, $line, $col);
$cursor = (int) $prep['cursorOffset'];
$prefix = CompletionEnricher::extractTypePrefix($source, $cursor);
$fromUtf16 = lspPosToUtf16OffsetC($source, $line, max(0, $col - strlen($prefix)));
$toUtf16 = lspPosToUtf16OffsetC($source, $line, $col);

$convertEdits = static function (array $item) use ($source): array {
    $out = [];
    foreach ($item['additionalTextEdits'] ?? [] as $edit) {
        if (!isset($edit['range']['start'], $edit['range']['end'])) continue;
        $out[] = [
            'from' => lspPosToUtf16OffsetC($source, (int) $edit['range']['start']['line'], (int) $edit['range']['start']['character']),
            'to' => lspPosToUtf16OffsetC($source, (int) $edit['range']['end']['line'], (int) $edit['range']['end']['character']),
            'insert' => (string) ($edit['newText'] ?? ''),
        ];
    }
    return [
        'label' => (string) ($item['label'] ?? ''),
        'kind' => (int) ($item['kind'] ?? 14),
        'detail' => (string) ($item['detail'] ?? ''),
        'insertText' => (string) ($item['insertText'] ?? $item['label'] ?? ''),
        'additionalEdits' => $out,
    ];
};

$importRes = CompletionEnricher::importTypeCompletions($source, $cursor, $absActive, null, $openBuffers);
if (!empty($importRes['matched'])) {
    echo json_encode([
        'from' => $fromUtf16,
        'to' => $toUtf16,
        'inTypePosition' => true,
        'items' => array_map($convertEdits, $importRes['items']),
    ], JSON_INVALID_UTF8_SUBSTITUTE);
    exit(0);
}

$items = [];
$seen = [];
$push = static function (array $raw) use (&$items, &$seen, $convertEdits): void {
    $label = (string) ($raw['label'] ?? '');
    if ($label === '' || isset($seen[$label])) return;
    $seen[$label] = true;
    $items[] = $convertEdits($raw);
};

if ($prep['inTypePosition'] || $prep['includeLocalSymbols']) {
    foreach (CompletionEnricher::localTypeSymbolCompletions($source, $cursor, $prefix) as $it) $push($it);
}
if ($prep['inTypePosition']) {
    foreach (CompletionEnricher::builtinTypeCompletionItems($prefix) as $it) $push($it);
}
if ($prep['inTypePosition'] || $prep['includeLocalSymbols']) {
    foreach (CompletionEnricher::unimportedAliasCompletions($source, $cursor, $prefix, $seen, $absActive, null, $openBuffers) as $it) $push($it);
}
if (!$prep['inTypePosition']) {
    foreach (CompletionEnricher::contextualKeywordCompletions($source, $cursor, $prefix) as $it) $push($it);
}

echo json_encode([
    'from' => $fromUtf16,
    'to' => $toUtf16,
    'inTypePosition' => (bool) $prep['inTypePosition'],
    'items' => $items,
], JSON_INVALID_UTF8_SUBSTITUTE);
`;

const LINTER_PHP = `<?php
declare(strict_types=1);

ini_set('html_errors', '0');
ini_set('display_errors', '0');

require_once '/typephp/vendor/autoload.php';

function utf8ToUtf16Len(string $str): int {
    $len = strlen($str);
    $utf16 = 0;
    for ($i = 0; $i < $len; $i++) {
        $b = ord($str[$i]);
        if ($b < 0x80) {
            $utf16 += 1;
        } elseif (($b & 0xE0) === 0xC0) {
            $utf16 += 1;
            $i += 1;
        } elseif (($b & 0xF0) === 0xE0) {
            $utf16 += 1;
            $i += 2;
        } elseif (($b & 0xF8) === 0xF0) {
            $utf16 += 2;
            $i += 3;
        }
    }
    return $utf16;
}

function lspPosToUtf16Offset(string $text, int $line, int $utf16Char): int {
    $lines = explode("\\n", $text);
    $lineCount = count($lines);
    if ($lineCount === 0) return 0;
    $target = max(0, min($lineCount - 1, $line));
    $offset = 0;
    for ($i = 0; $i < $target; $i++) {
        $offset += utf8ToUtf16Len($lines[$i]) + 1;
    }
    $lineLen = utf8ToUtf16Len($lines[$target] ?? '');
    return $offset + max(0, min($lineLen, $utf16Char));
}

function remapSourceEntriesForFile(
    string $fileName,
    $sourceMap,
    array &$classMeta,
    array &$workspaceFunctions,
    array &$workspaceConstants,
    array &$workspaceTypeAliases
): void {
    if ($sourceMap === null) return;
    $mapLine = static fn(int $line): int => $line > 0
        ? $sourceMap->toSourcePosition($line - 1, 0, utf16: false)['line'] + 1
        : $line;

    foreach ($classMeta as &$m) {
        if (($m['file'] ?? '') === $fileName) {
            $m['line'] = $mapLine((int) ($m['line'] ?? 1));
        }
        foreach (['methodDetails', 'staticMethodDetails', 'propertyDetails', 'staticPropertyDetails', 'constDetails', 'caseDetails'] as $bucket) {
            if (empty($m[$bucket])) continue;
            foreach ($m[$bucket] as &$item) {
                if (($item['file'] ?? '') === $fileName) {
                    $item['line'] = $mapLine((int) ($item['line'] ?? 1));
                }
            }
            unset($item);
        }
    }
    unset($m);

    foreach ($workspaceFunctions as &$fn) {
        if (($fn['file'] ?? '') === $fileName) {
            $fn['line'] = $mapLine((int) ($fn['line'] ?? 1));
        }
    }
    unset($fn);

    foreach ($workspaceConstants as &$c) {
        if (($c['file'] ?? '') === $fileName) {
            $c['line'] = $mapLine((int) ($c['line'] ?? 1));
        }
    }
    unset($c);

    foreach ($workspaceTypeAliases as &$a) {
        if (($a['file'] ?? '') === $fileName) {
            $a['line'] = $mapLine((int) ($a['line'] ?? 1));
            if (isset($a['scopeStartLine'])) {
                $a['scopeStartLine'] = $mapLine((int) $a['scopeStartLine']);
            }
            if (isset($a['scopeEndLine'])) {
                $a['scopeEndLine'] = $mapLine((int) $a['scopeEndLine']);
            }
        }
    }
    unset($a);
}

function lineBoundsByte(string $source, int $targetLine): array {
    $lines = explode("\\n", $source);
    $idx = max(0, min(count($lines) - 1, $targetLine - 1));
    $offset = 0;
    for ($i = 0; $i < $idx; $i++) {
        $offset += strlen($lines[$i]) + 1;
    }
    $lineText = $lines[$idx];
    $trimmed = ltrim($lineText);
    $lead = strlen($lineText) - strlen($trimmed);
    $start = $offset + $lead;
    $end = $offset + strlen(rtrim($lineText));
    if ($end <= $start) {
        $end = min(strlen($source), $offset + max(1, strlen($lineText)));
    }
    return [$start, $end];
}

function formatSyntaxErrorMessage(string $rawMsg, string $source, int $startByte, int $endByte): string {
    static $tokenLabels = [
        'T_VARIABLE' => 'variable',
        'T_STRING' => 'identifier',
        'T_LNUMBER' => 'number',
        'T_DNUMBER' => 'number',
        'T_CONSTANT_ENCAPSED_STRING' => 'string',
        'T_ENCAPSED_AND_WHITESPACE' => 'string',
        'T_NUM_STRING' => 'number',
        'T_NAME_QUALIFIED' => 'name',
        'T_NAME_FULLY_QUALIFIED' => 'name',
        'T_NAME_RELATIVE' => 'name',
        'T_OBJECT_OPERATOR' => '"->"',
        'T_NULLSAFE_OBJECT_OPERATOR' => '"?->"',
        'T_DOUBLE_COLON' => '"::"',
        'T_PAAMAYIM_NEKUDOTAYIM' => '"::"',
        'T_DOUBLE_ARROW' => '"=>"',
        'T_PIPE' => '"|>"',
        'T_COALESCE' => '"??"',
        'T_COALESCE_EQUAL' => '"??="',
        'T_ELLIPSIS' => '"..."',
        'T_IS_EQUAL' => '"=="',
        'T_IS_IDENTICAL' => '"==="',
        'T_IS_NOT_EQUAL' => '"!="',
        'T_IS_NOT_IDENTICAL' => '"!=="',
        'T_IS_SMALLER_OR_EQUAL' => '"<="',
        'T_IS_GREATER_OR_EQUAL' => '">="',
        'T_SPACESHIP' => '"<=>"',
        'T_BOOLEAN_AND' => '"&&"',
        'T_BOOLEAN_OR' => '"||"',
        'T_INC' => '"++"',
        'T_DEC' => '"--"',
        'T_PLUS_EQUAL' => '"+="',
        'T_MINUS_EQUAL' => '"-="',
        'T_MUL_EQUAL' => '"*="',
        'T_DIV_EQUAL' => '"/="',
        'T_CONCAT_EQUAL' => '".="',
        'T_MOD_EQUAL' => '"%="',
        'T_POW' => '"**"',
        'T_ATTRIBUTE' => '"#["',
        'T_OPEN_TAG' => '"<?php"',
        'T_OPEN_TAG_WITH_ECHO' => '"<?="',
        'T_CLOSE_TAG' => '"?>"',
        'T_INLINE_HTML' => 'inline HTML',
        'T_YIELD_FROM' => '"yield from"',
        'T_REQUIRE_ONCE' => '"require_once"',
        'T_INCLUDE_ONCE' => '"include_once"',
        'T_NS_SEPARATOR' => '"\\\\"',
        'EOF' => 'end of file',
    ];

    static $keywordTokens = [
        'T_ECHO', 'T_PRINT', 'T_RETURN', 'T_FUNCTION', 'T_FN', 'T_CLASS',
        'T_INTERFACE', 'T_TRAIT', 'T_ENUM', 'T_PUBLIC', 'T_PROTECTED', 'T_PRIVATE',
        'T_STATIC', 'T_FINAL', 'T_ABSTRACT', 'T_READONLY', 'T_CONST', 'T_VAR',
        'T_NAMESPACE', 'T_USE', 'T_AS', 'T_EXTENDS', 'T_IMPLEMENTS', 'T_NEW',
        'T_CLONE', 'T_INSTANCEOF', 'T_IF', 'T_ELSEIF', 'T_ELSE', 'T_ENDIF',
        'T_SWITCH', 'T_CASE', 'T_DEFAULT', 'T_BREAK', 'T_CONTINUE', 'T_MATCH',
        'T_FOR', 'T_FOREACH', 'T_WHILE', 'T_DO', 'T_TRY', 'T_CATCH', 'T_FINALLY',
        'T_THROW', 'T_YIELD', 'T_ARRAY', 'T_LIST', 'T_ISSET', 'T_EMPTY', 'T_UNSET',
        'T_DECLARE', 'T_REQUIRE', 'T_INCLUDE', 'T_GLOBAL', 'T_EXIT', 'T_EVAL',
    ];
    static $keywordMap = null;
    if ($keywordMap === null) {
        $keywordMap = [];
        foreach ($keywordTokens as $kt) {
            $keywordMap[$kt] = '"' . strtolower(substr($kt, 2)) . '"';
        }
    }

    $tokenSnippet = '';
    if ($startByte >= 0 && $endByte >= $startByte && $endByte < strlen($source)) {
        $slice = trim(substr($source, $startByte, $endByte - $startByte + 1));
        if ($slice !== '' && !str_contains($slice, "\\n") && strlen($slice) <= 24) {
            $tokenSnippet = $slice;
        }
    }

    $firstToken = true;
    $msg = preg_replace_callback('/\\b(T_[A-Z0-9_]+|EOF)\\b/', function ($m) use ($tokenLabels, $keywordMap, $tokenSnippet, &$firstToken) {
        $tok = $m[1];
        $isUnexpectedSubject = $firstToken;
        $firstToken = false;

        if ($isUnexpectedSubject && $tokenSnippet !== '') {
            if ($tok === 'T_VARIABLE') return 'variable "' . $tokenSnippet . '"';
            if ($tok === 'T_STRING') return 'identifier "' . $tokenSnippet . '"';
            if ($tok === 'T_LNUMBER' || $tok === 'T_DNUMBER') return 'number "' . $tokenSnippet . '"';
            if ($tok === 'T_CONSTANT_ENCAPSED_STRING') return 'string ' . $tokenSnippet;
        }

        if (isset($tokenLabels[$tok])) return $tokenLabels[$tok];
        if (isset($keywordMap[$tok])) return $keywordMap[$tok];
        if (str_starts_with($tok, 'T_')) {
            return strtolower(str_replace('_', ' ', substr($tok, 2)));
        }
        return $tok;
    }, $rawMsg);

    $msg = preg_replace('/^Syntax error,\\s*/', 'Syntax error: ', $msg);

    if (!str_contains(strtolower($msg), 'expecting') && $startByte > 0) {
        $before = substr($source, 0, $startByte);
        $trimmedBefore = rtrim($before);
        $between = substr($before, strlen($trimmedBefore));
        if (str_contains($between, "\\n")) {
            $lastNl = strrpos($trimmedBefore, "\\n");
            $prevLine = trim($lastNl === false ? $trimmedBefore : substr($trimmedBefore, $lastNl + 1));
            $prevCode = trim(preg_replace('/\\/\\/.*$/', '', $prevLine));
            $isBlockHeader = (bool) preg_match(
                '/^(?:(?:abstract|final|readonly)\\s+)*(?:class|interface|trait|enum|function|if|elseif|else|for|foreach|while|switch|try|catch|finally|match|namespace)\\b/i',
                $prevCode
            );
            $endsWithExpr = (bool) preg_match('/[)\\]\\\'\"A-Za-z0-9_]$/', $prevCode);
            $endsWithKeyword = (bool) preg_match('/\\b(?:return|throw|yield|new|echo|print|else|try|finally|do|case|default|extends|implements|and|or|xor)$/i', $prevCode);
            if ($prevCode !== '' && !$isBlockHeader && $endsWithExpr && !$endsWithKeyword) {
                $msg .= ' (missing ";" on previous line?)';
            }
        }
    }

    return $msg;
}

function createDocParser(): array {
    if (class_exists(\\PHPStan\\PhpDocParser\\ParserConfig::class)) {
        $cfg = new \\PHPStan\\PhpDocParser\\ParserConfig(['lines' => true, 'indexes' => true]);
        $lexer = new \\PHPStan\\PhpDocParser\\Lexer\\Lexer($cfg);
        $constParser = new \\PHPStan\\PhpDocParser\\Parser\\ConstExprParser($cfg);
        $typeParser = new \\PHPStan\\PhpDocParser\\Parser\\TypeParser($cfg, $constParser);
        $docParser = new \\PHPStan\\PhpDocParser\\Parser\\PhpDocParser($cfg, $typeParser, $constParser);
        return [$lexer, $docParser, $typeParser];
    }
    $attrs = ['lines' => true, 'indexes' => true];
    $lexer = new \\PHPStan\\PhpDocParser\\Lexer\\Lexer();
    $constParser = new \\PHPStan\\PhpDocParser\\Parser\\ConstExprParser(true, true, $attrs);
    $typeParser = new \\PHPStan\\PhpDocParser\\Parser\\TypeParser($constParser, true, $attrs);
    $docParser = new \\PHPStan\\PhpDocParser\\Parser\\PhpDocParser($typeParser, $constParser, true, true, $attrs);
    return [$lexer, $docParser, $typeParser];
}

function createPhpParser() {
    $factory = new \\PhpParser\\ParserFactory();
    if (method_exists($factory, 'createForHostVersion')) {
        return $factory->createForHostVersion();
    }
    if (method_exists($factory, 'createForNewestSupportedVersion')) {
        return $factory->createForNewestSupportedVersion();
    }
    return $factory->create(\\PhpParser\\ParserFactory::PREFER_PHP7);
}

function splitTopCommas(string $str): array {
    $parts = [];
    $angle = 0;
    $brace = 0;
    $paren = 0;
    $start = 0;
    $len = strlen($str);
    for ($i = 0; $i < $len; $i++) {
        $ch = $str[$i];
        if ($ch === '<') $angle++;
        elseif ($ch === '>') $angle = max(0, $angle - 1);
        elseif ($ch === '{') $brace++;
        elseif ($ch === '}') $brace = max(0, $brace - 1);
        elseif ($ch === '(') $paren++;
        elseif ($ch === ')') $paren = max(0, $paren - 1);
        elseif ($ch === ',' && $angle === 0 && $brace === 0 && $paren === 0) {
            $parts[] = trim(substr($str, $start, $i - $start));
            $start = $i + 1;
        }
    }
    $tail = trim(substr($str, $start));
    if ($tail !== '') {
        $parts[] = $tail;
    }
    return $parts;
}

function parseTypeAliasHeader(string $tagText): ?array {
    if (!preg_match('/^@(?:phpstan-|psalm-)?type\\s+([A-Za-z_][A-Za-z0-9_]*)(.*)$/s', trim($tagText), $m)) {
        return null;
    }
    $alias = $m[1];
    $rest = ltrim($m[2]);
    $templateParams = [];
    $templateDecls = [];
    $templateDefaults = [];

    if (str_starts_with($rest, '<')) {
        $depth = 0;
        $closeIdx = -1;
        $len = strlen($rest);
        for ($i = 0; $i < $len; $i++) {
            if ($rest[$i] === '<') $depth++;
            elseif ($rest[$i] === '>') {
                $depth--;
                if ($depth === 0) {
                    $closeIdx = $i;
                    break;
                }
            }
        }
        if ($closeIdx !== -1) {
            $inner = trim(substr($rest, 1, $closeIdx - 1));
            foreach (splitTopCommas($inner) as $part) {
                $part = trim($part);
                if (preg_match('/^([A-Za-z_][A-Za-z0-9_]*)(?:\\s+of\\s+(.+?))?(?:\\s*=\\s*(.+))?$/s', $part, $pm)) {
                    $pName = $pm[1];
                    $templateParams[] = $pName;
                    $templateDecls[] = $part;
                    if (isset($pm[3]) && trim($pm[3]) !== '') {
                        $templateDefaults[$pName] = trim($pm[3]);
                    }
                }
            }
            $rest = ltrim(substr($rest, $closeIdx + 1));
        }
    }

    if (str_starts_with($rest, '=')) {
        $rest = ltrim(substr($rest, 1));
    }

    return [
        'alias' => $alias,
        'templateParams' => $templateParams,
        'templateDecls' => $templateDecls,
        'templateDefaults' => $templateDefaults,
        'body' => trim($rest),
    ];
}

function parseTypeAliasImportLine(string $tagText): ?array {
    $clean = trim(preg_replace('/\\s+/', ' ', $tagText));
    if (!preg_match('/^@(?:phpstan-|psalm-)?import-type\\s+([A-Za-z_][A-Za-z0-9_]*)\\s+from\\s+(.+)$/', $clean, $m)) {
        return null;
    }
    $importedAlias = $m[1];
    $tail = trim($m[2]);

    if (preg_match('/^function\\s+(\\x5c?[A-Za-z_][A-Za-z0-9_\\x5c]*)(?:\\s*\\(\\s*\\))?(?:\\s+as\\s+([A-Za-z_][A-Za-z0-9_]*))?/', $tail, $fm)) {
        return [
            'importedAlias' => $importedAlias,
            'localName' => !empty($fm[2]) ? $fm[2] : $importedAlias,
            'fromKind' => 'function',
            'fromTarget' => $fm[1],
            'fromMethod' => null,
        ];
    }

    if (preg_match('/^(\\x5c?[A-Za-z_][A-Za-z0-9_\\x5c]*)::([A-Za-z_][A-Za-z0-9_]*)(?:\\s*\\(\\s*\\))?(?:\\s+as\\s+([A-Za-z_][A-Za-z0-9_]*))?/', $tail, $mm)) {
        return [
            'importedAlias' => $importedAlias,
            'localName' => !empty($mm[3]) ? $mm[3] : $importedAlias,
            'fromKind' => 'method',
            'fromTarget' => $mm[1],
            'fromMethod' => $mm[2],
        ];
    }

    if (preg_match('/^(\\x5c?[A-Za-z_][A-Za-z0-9_\\x5c]*)(?:\\s+as\\s+([A-Za-z_][A-Za-z0-9_]*))?/', $tail, $cm)) {
        return [
            'importedAlias' => $importedAlias,
            'localName' => !empty($cm[2]) ? $cm[2] : $importedAlias,
            'fromKind' => 'class',
            'fromTarget' => $cm[1],
            'fromMethod' => null,
        ];
    }

    return null;
}

function splitTopSep(string $str, string $sep): array {
    $parts = [];
    $angle = 0;
    $brace = 0;
    $paren = 0;
    $bracket = 0;
    $quote = null;
    $start = 0;
    $len = strlen($str);
    for ($i = 0; $i < $len; $i++) {
        $ch = $str[$i];
        if ($quote !== null) {
            if ($ch === '\\\\') $i++;
            elseif ($ch === $quote) $quote = null;
            continue;
        }
        if ($ch === "'" || $ch === '"') $quote = $ch;
        elseif ($ch === '<') $angle++;
        elseif ($ch === '>') $angle = max(0, $angle - 1);
        elseif ($ch === '{') $brace++;
        elseif ($ch === '}') $brace = max(0, $brace - 1);
        elseif ($ch === '(') $paren++;
        elseif ($ch === ')') $paren = max(0, $paren - 1);
        elseif ($ch === '[') $bracket++;
        elseif ($ch === ']') $bracket = max(0, $bracket - 1);
        elseif ($ch === $sep && $angle === 0 && $brace === 0 && $paren === 0 && $bracket === 0) {
            $parts[] = trim(substr($str, $start, $i - $start));
            $start = $i + 1;
        }
    }
    $tail = trim(substr($str, $start));
    if ($tail !== '') $parts[] = $tail;
    return $parts;
}

function resolveDocTypePreserveComposite(string $raw, array $nsCtx, array $templateNames = [], array $aliasNames = []): string {
    $clean = trim($raw);
    if ($clean === '') return '';

    $unionParts = splitTopSep($clean, '|');
    if (count($unionParts) > 1) {
        return implode('|', array_map(
            fn($p) => resolveDocTypePreserveComposite($p, $nsCtx, $templateNames, $aliasNames) ?: trim($p),
            $unionParts
        ));
    }

    $interParts = splitTopSep($clean, '&');
    if (count($interParts) > 1) {
        return implode('&', array_map(
            fn($p) => resolveDocTypePreserveComposite($p, $nsCtx, $templateNames, $aliasNames) ?: trim($p),
            $interParts
        ));
    }

    if (str_starts_with($clean, '(') && str_ends_with($clean, ')')) {
        return '(' . resolveDocTypePreserveComposite(substr($clean, 1, -1), $nsCtx, $templateNames, $aliasNames) . ')';
    }

    if (str_starts_with($clean, '?')) {
        return '?' . resolveDocTypePreserveComposite(substr($clean, 1), $nsCtx, $templateNames, $aliasNames);
    }

    if (
        (str_starts_with($clean, "'") && str_ends_with($clean, "'")) ||
        (str_starts_with($clean, '"') && str_ends_with($clean, '"')) ||
        preg_match('/^-?\\d+(?:\\.\\d+)?$/', $clean)
    ) {
        return $clean;
    }

    return resolveDocTypeString($clean, $nsCtx, $templateNames, $aliasNames) ?: $clean;
}

function extractRawTagSlice(array $docLines, int $relIdx, int $endRelIdx): string {
    $parts = [];
    for ($i = $relIdx; $i <= $endRelIdx; $i++) {
        $line = trim($docLines[$i] ?? '');
        if (str_starts_with($line, '/**')) $line = substr($line, 3);
        if (str_ends_with($line, '*/')) $line = substr($line, 0, -2);
        $line = trim($line);
        if (str_starts_with($line, '*')) $line = ltrim(substr($line, 1));
        if ($line !== '') $parts[] = $line;
    }
    return implode(' ', $parts);
}

function harvestDocAliasesAndTemplates(
    string $docText,
    int $docStartLine,
    $docLexer,
    $phpDocParser,
    array $nsCtx,
    array $scopeInfo
): array {
    $templates = [];
    $aliases = [];
    $serialized = [];
    if ($docText === '') {
        return ['templates' => $templates, 'aliases' => $aliases, 'serialized' => $serialized];
    }

    $docLines = explode("\\n", $docText);
    try {
        $docNode = $phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($docText)));
    } catch (\\Throwable $e) {
        return ['templates' => $templates, 'aliases' => $aliases, 'serialized' => $serialized];
    }

    $rawAliasTags = [];
    $rawImportTags = [];

    foreach ($docNode->getTags() as $t) {
        $relLine = (int) ($t->getAttribute('startLine') ?? 1);
        $endRelLine = (int) ($t->getAttribute('endLine') ?? $relLine);
        $relIdx = max(0, min(count($docLines) - 1, $relLine - 1));
        $endRelIdx = max($relIdx, min(count($docLines) - 1, $endRelLine - 1));
        $tagLine = $docStartLine + $relIdx;

        if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TemplateTagValueNode) {
            $templates[$t->value->name] = true;
        } elseif ($t->name === '@phpstan-type' || $t->name === '@psalm-type') {
            $rawSlice = extractRawTagSlice($docLines, $relIdx, $endRelIdx);
            if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TypeAliasTagValueNode) {
                $tParams = [];
                $tDecls = [];
                $tDefaults = [];
                if (property_exists($t->value, 'templateTypes') && is_array($t->value->templateTypes)) {
                    foreach ($t->value->templateTypes as $tp) {
                        $tParams[] = $tp->name;
                        $tDecls[] = (string) $tp;
                        if (property_exists($tp, 'default') && $tp->default !== null) {
                            $tDefaults[$tp->name] = (string) $tp->default;
                        }
                    }
                }
                $aliases[$t->value->alias] = true;
                $rawAliasTags[] = [
                    'name' => $t->value->alias,
                    'line' => $tagLine,
                    'rawType' => (string) $t->value->type,
                    'templateParams' => $tParams,
                    'templateDecls' => $tDecls,
                    'templateDefaults' => $tDefaults,
                ];
            } else {
                $parsedHeader = parseTypeAliasHeader($rawSlice);
                if ($parsedHeader !== null) {
                    $aliases[$parsedHeader['alias']] = true;
                    $rawAliasTags[] = [
                        'name' => $parsedHeader['alias'],
                        'line' => $tagLine,
                        'rawType' => $parsedHeader['body'],
                        'templateParams' => $parsedHeader['templateParams'],
                        'templateDecls' => $parsedHeader['templateDecls'],
                        'templateDefaults' => $parsedHeader['templateDefaults'],
                    ];
                }
            }
        } elseif ($t->name === '@phpstan-import-type' || $t->name === '@psalm-import-type') {
            $rawSlice = extractRawTagSlice($docLines, $relIdx, $endRelIdx);
            $parsedImp = parseTypeAliasImportLine($rawSlice);
            if ($parsedImp !== null) {
                $aliases[$parsedImp['localName']] = true;
                $rawImportTags[] = $parsedImp + ['line' => $tagLine];
            } elseif ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TypeAliasImportTagValueNode) {
                $localName = $t->value->importedAs ?? $t->value->importedAlias;
                $aliases[$localName] = true;
                $rawImportTags[] = [
                    'importedAlias' => $t->value->importedAlias,
                    'localName' => $localName,
                    'fromKind' => 'class',
                    'fromTarget' => (string) $t->value->importedFrom,
                    'fromMethod' => null,
                    'line' => $tagLine,
                ];
            }
        }
    }

    $allAliasNames = ($scopeInfo['inheritedAliases'] ?? []) + $aliases;
    $allTemplateNames = ($scopeInfo['inheritedTemplates'] ?? []) + $templates;
    $ownerFqcn = $scopeInfo['ownerFqcn'] ?? null;
    $ownerParent = $scopeInfo['ownerParent'] ?? null;

    foreach ($rawAliasTags as $ra) {
        $aliasTmplSet = $allTemplateNames + array_fill_keys($ra['templateParams'], true);
        $resolvedDef = resolveDocTypePreserveComposite($ra['rawType'], $nsCtx, $aliasTmplSet, $allAliasNames);
        $resolvedDefaults = [];
        foreach ($ra['templateDefaults'] as $dpk => $dpv) {
            $resolvedDefaults[$dpk] = resolveDocTypePreserveComposite($dpv, $nsCtx, $aliasTmplSet, $allAliasNames);
        }
        $headerName = !empty($ra['templateDecls'])
            ? $ra['name'] . '<' . implode(', ', $ra['templateDecls']) . '>'
            : $ra['name'];
        $serialized[] = [
            'name' => $ra['name'],
            'file' => $scopeInfo['file'] ?? '',
            'line' => $ra['line'],
            'signature' => 'type ' . $headerName . ' = ' . $ra['rawType'],
            'docType' => $resolvedDef ?: $ra['rawType'],
            'scopeKind' => $scopeInfo['scopeKind'] ?? 'class',
            'scopeStartLine' => $scopeInfo['scopeStartLine'] ?? $docStartLine,
            'scopeEndLine' => $scopeInfo['scopeEndLine'] ?? $docStartLine,
            'ownerFqcn' => $ownerFqcn,
            'ownerMethod' => $scopeInfo['ownerMethod'] ?? null,
            'ownerFunction' => $scopeInfo['ownerFunction'] ?? null,
            'templateParams' => $ra['templateParams'],
            'templateDecls' => $ra['templateDecls'],
            'templateDefaults' => $resolvedDefaults,
            'isImport' => false,
            'importedFrom' => null,
            'importedFromKind' => null,
            'importedFromMethod' => null,
            'importedAlias' => null,
        ];
    }

    foreach ($rawImportTags as $ri) {
        $fromKind = $ri['fromKind'];
        $rawTarget = $ri['fromTarget'];
        $targetLower = strtolower($rawTarget);
        $resolvedFrom = $rawTarget;

        if ($fromKind === 'function') {
            if (str_starts_with($rawTarget, '\\\\')) {
                $resolvedFrom = ltrim($rawTarget, '\\\\');
            } elseif (!str_contains($rawTarget, '\\\\')) {
                $fnImp = $nsCtx['fnImports'][$targetLower] ?? null;
                if ($fnImp !== null) {
                    $resolvedFrom = $fnImp;
                } elseif (($nsCtx['name'] ?? '') !== '') {
                    $resolvedFrom = $nsCtx['name'] . '\\\\' . $rawTarget;
                }
            } else {
                $segs = explode('\\\\', $rawTarget);
                $imp = $nsCtx['imports'][strtolower($segs[0])] ?? null;
                $resolvedFrom = $imp !== null
                    ? $imp . '\\\\' . implode('\\\\', array_slice($segs, 1))
                    : (($nsCtx['name'] ?? '') !== '' ? $nsCtx['name'] . '\\\\' . $rawTarget : $rawTarget);
            }
        } else {
            if (($targetLower === 'self' || $targetLower === 'static') && $ownerFqcn !== null) {
                $resolvedFrom = $ownerFqcn;
            } elseif ($targetLower === 'parent' && $ownerParent !== null) {
                $resolvedFrom = $ownerParent;
            } elseif (str_starts_with($rawTarget, '\\\\')) {
                $resolvedFrom = ltrim($rawTarget, '\\\\');
            } else {
                $segs = explode('\\\\', $rawTarget);
                $imp = $nsCtx['imports'][strtolower($segs[0])] ?? null;
                $resolvedFrom = $imp !== null
                    ? (count($segs) > 1 ? $imp . '\\\\' . implode('\\\\', array_slice($segs, 1)) : $imp)
                    : (($nsCtx['name'] ?? '') !== '' ? $nsCtx['name'] . '\\\\' . $rawTarget : $rawTarget);
            }
        }

        $targetDisp = $fromKind === 'function'
            ? 'function ' . $rawTarget
            : ($fromKind === 'method' ? $rawTarget . '::' . $ri['fromMethod'] : $rawTarget);
        $sig = 'import-type ' . $ri['importedAlias'] . ' from ' . $targetDisp
            . ($ri['localName'] !== $ri['importedAlias'] ? ' as ' . $ri['localName'] : '');

        $serialized[] = [
            'name' => $ri['localName'],
            'file' => $scopeInfo['file'] ?? '',
            'line' => $ri['line'],
            'signature' => $sig,
            'docType' => '',
            'scopeKind' => $scopeInfo['scopeKind'] ?? 'class',
            'scopeStartLine' => $scopeInfo['scopeStartLine'] ?? $docStartLine,
            'scopeEndLine' => $scopeInfo['scopeEndLine'] ?? $docStartLine,
            'ownerFqcn' => $ownerFqcn,
            'ownerMethod' => $scopeInfo['ownerMethod'] ?? null,
            'ownerFunction' => $scopeInfo['ownerFunction'] ?? null,
            'templateParams' => [],
            'templateDecls' => [],
            'templateDefaults' => [],
            'isImport' => true,
            'importedFrom' => $resolvedFrom,
            'importedFromKind' => $fromKind,
            'importedFromMethod' => $ri['fromMethod'],
            'importedAlias' => $ri['importedAlias'],
        ];
    }

    return ['templates' => $templates, 'aliases' => $aliases, 'serialized' => $serialized];
}

function resolveDocTypeString(string $raw, array $nsCtx, array $templateNames = [], array $aliasNames = []): string {
    $clean = trim($raw);
    if ($clean === '') return '';
    if (str_starts_with($clean, '?')) {
        $clean = ltrim(substr($clean, 1));
    }
    if (str_starts_with($clean, '(') && str_ends_with($clean, ')')) {
        $clean = trim(substr($clean, 1, -1));
    }
    if (preg_match('/^(array|non-empty-array|object|stdClass)\\{([\\s\\S]+)\\}$/', $clean, $sm)) {
        $fields = splitTopCommas($sm[2]);
        $resolvedFields = [];
        foreach ($fields as $f) {
            if (preg_match('/^([\\\'"]?[a-zA-Z0-9_-]+[\\\'"]?\\??\\s*:(?!:)\\s*)([\\s\\S]+)$/', $f, $fm)) {
                $valType = trim($fm[2]);
                $resolvedVal = resolveDocTypePreserveComposite($valType, $nsCtx, $templateNames, $aliasNames);
                $resolvedFields[] = $fm[1] . ($resolvedVal !== '' ? $resolvedVal : $valType);
            } else {
                $resolvedFields[] = $f;
            }
        }
        return $sm[1] . '{' . implode(', ', $resolvedFields) . '}';
    }
    if (str_contains($clean, '|')) {
        $nonNull = [];
        foreach (explode('|', $clean) as $part) {
            $p = trim($part);
            $pl = strtolower($p);
            if ($p !== '' && $pl !== 'null' && $pl !== 'false' && $pl !== 'true') {
                $nonNull[] = $p;
            }
        }
        if (count($nonNull) !== 1) {
            return '';
        }
        $clean = $nonNull[0];
    }
    $ltPos = strpos($clean, '<');
    $base = $ltPos !== false ? trim(substr($clean, 0, $ltPos)) : $clean;
    $suffix = $ltPos !== false ? substr($clean, $ltPos) : '';
    if (str_ends_with($base, '[]')) {
        $inner = resolveDocTypeString(substr($base, 0, -2), $nsCtx, $templateNames, $aliasNames);
        return $inner !== '' ? $inner . '[]' : '';
    }
    if (isset($templateNames[$base])) {
        return $base;
    }
    if (isset($aliasNames[$base])) {
        if ($suffix !== '' && str_ends_with($suffix, '>')) {
            $args = splitTopCommas(substr($suffix, 1, -1));
            $resolvedArgs = array_map(
                fn($a) => resolveDocTypePreserveComposite($a, $nsCtx, $templateNames, $aliasNames) ?: trim($a),
                $args
            );
            return $base . '<' . implode(', ', $resolvedArgs) . '>';
        }
        return $base;
    }
    $lowerBase = strtolower(ltrim($base, '\\\\'));
    $primitives = [
        'int' => true, 'string' => true, 'float' => true, 'bool' => true, 'array' => true,
        'list' => true, 'non-empty-list' => true, 'non-empty-array' => true, 'iterable' => true,
        'object' => true, 'mixed' => true, 'void' => true, 'never' => true, 'null' => true,
        'callable' => true, 'resource' => true, 'self' => true, 'static' => true, 'parent' => true,
        '$this' => true, 'true' => true, 'false' => true, 'numeric' => true, 'scalar' => true,
        'positive-int' => true, 'negative-int' => true, 'non-negative-int' => true, 'non-positive-int' => true,
        'non-zero-int' => true, 'unsigned-int' => true, 'int-mask' => true, 'int-mask-of' => true,
        'positive-float' => true, 'negative-float' => true, 'non-negative-float' => true, 'non-positive-float' => true,
        'non-zero-float' => true, 'finite-float' => true, 'non-empty-string' => true, 'numeric-string' => true,
        'lowercase-string' => true, 'uppercase-string' => true, 'truthy-string' => true, 'literal-string' => true,
        'array-key' => true, 'key-of' => true, 'value-of' => true, 'new' => true, 'class-string-map' => true,
        'class-string' => true, 'interface-string' => true, 'trait-string' => true, 'enum-string' => true,
    ];
    if (isset($primitives[$lowerBase])) {
        if ($suffix !== '' && str_ends_with($suffix, '>')) {
            $args = splitTopCommas(substr($suffix, 1, -1));
            $resolvedArgs = array_map(fn($a) => resolveDocTypePreserveComposite($a, $nsCtx, $templateNames, $aliasNames) ?: trim($a), $args);
            return $lowerBase . '<' . implode(', ', $resolvedArgs) . '>';
        }
        return $lowerBase;
    }
    if (str_starts_with($base, '\\\\')) {
        $resolvedBase = ltrim($base, '\\\\');
    } else {
        $segs = explode('\\\\', $base);
        $firstLower = strtolower($segs[0]);
        if (isset($nsCtx['imports'][$firstLower])) {
            $imp = $nsCtx['imports'][$firstLower];
            $resolvedBase = count($segs) > 1 ? $imp . '\\\\' . implode('\\\\', array_slice($segs, 1)) : $imp;
        } elseif (($nsCtx['name'] ?? '') !== '') {
            $resolvedBase = $nsCtx['name'] . '\\\\' . $base;
        } else {
            $resolvedBase = $base;
        }
    }
    if ($suffix !== '' && str_ends_with($suffix, '>')) {
        $args = splitTopCommas(substr($suffix, 1, -1));
        $resolvedArgs = array_map(fn($a) => resolveDocTypePreserveComposite($a, $nsCtx, $templateNames, $aliasNames) ?: trim($a), $args);
        return $resolvedBase . '<' . implode(', ', $resolvedArgs) . '>';
    }
    return $resolvedBase;
}

function parseGenericExpr(string $expr): array {
    $lt = strpos($expr, '<');
    if ($lt !== false && str_ends_with($expr, '>')) {
        return [trim(substr($expr, 0, $lt)), splitTopCommas(substr($expr, $lt + 1, -1))];
    }
    return [trim($expr), []];
}

function resolvePhpTypeAliasDef(array $alias, array $allAliases, array $classMeta, array $visited = []): ?array {
    $key = ($alias['file'] ?? '') . ':' . ($alias['line'] ?? 0) . ':' . ($alias['name'] ?? '');
    if (isset($visited[$key])) return null;
    $visited[$key] = true;

    if (empty($alias['isImport'])) {
        return $alias;
    }

    $targetName = $alias['importedAlias'] ?? $alias['name'] ?? '';
    $fromLower = strtolower(ltrim((string) ($alias['importedFrom'] ?? ''), '\\\\'));
    $fromKind = $alias['importedFromKind'] ?? 'class';
    $fromMethodLower = strtolower((string) ($alias['importedFromMethod'] ?? ''));
    if ($targetName === '' || $fromLower === '') return null;

    $findMatch = function (callable $pred) use ($allAliases, $classMeta, $visited): ?array {
        $hits = array_values(array_filter($allAliases, $pred));
        usort($hits, fn($a, $b) => (!empty($a['isImport']) ? 1 : 0) <=> (!empty($b['isImport']) ? 1 : 0));
        foreach ($hits as $h) {
            $res = resolvePhpTypeAliasDef($h, $allAliases, $classMeta, $visited);
            if ($res !== null) return $res;
        }
        return null;
    };

    if ($fromKind === 'function') {
        $shortFn = strtolower(basename(str_replace('\\\\', '/', $fromLower)));
        return $findMatch(function ($c) use ($targetName, $fromLower, $shortFn) {
            if (($c['name'] ?? '') !== $targetName || ($c['scopeKind'] ?? '') !== 'function') return false;
            $fn = strtolower((string) ($c['ownerFunction'] ?? ''));
            return $fn === $fromLower || $fn === $shortFn;
        });
    }

    $queue = [$fromLower];
    $seen = [];
    while (!empty($queue)) {
        $cur = array_shift($queue);
        if (isset($seen[$cur])) continue;
        $seen[$cur] = true;

        $hit = $findMatch(function ($c) use ($targetName, $cur, $fromKind, $fromMethodLower) {
            if (($c['name'] ?? '') !== $targetName) return false;
            if ($fromKind === 'method') {
                return ($c['scopeKind'] ?? '') === 'method'
                    && strtolower((string) ($c['ownerFqcn'] ?? '')) === $cur
                    && strtolower((string) ($c['ownerMethod'] ?? '')) === $fromMethodLower;
            }
            return ($c['scopeKind'] ?? '') === 'class'
                && strtolower((string) ($c['ownerFqcn'] ?? '')) === $cur;
        });
        if ($hit !== null) return $hit;

        if (isset($classMeta[$cur])) {
            foreach (array_merge($classMeta[$cur]['parents'] ?? [], $classMeta[$cur]['traits'] ?? []) as $p) {
                $queue[] = strtolower(ltrim((string) $p, '\\\\'));
            }
        }
    }
    return null;
}

function expandPhpTypeAliases(
    string $typeExpr,
    array $allAliases,
    array $classMeta,
    string $file,
    int $line,
    int $depth = 0,
    array $visited = []
): string {
    $clean = trim($typeExpr);
    if ($clean === '' || $depth > 8 || empty($allAliases)) return $clean;

    $unions = splitTopSep($clean, '|');
    if (count($unions) > 1) {
        return implode('|', array_map(
            fn($p) => expandPhpTypeAliases($p, $allAliases, $classMeta, $file, $line, $depth + 1, $visited),
            $unions
        ));
    }

    if (str_starts_with($clean, '(') && str_ends_with($clean, ')')) {
        return expandPhpTypeAliases(substr($clean, 1, -1), $allAliases, $classMeta, $file, $line, $depth + 1, $visited);
    }
    if (str_starts_with($clean, '?')) {
        return '?' . expandPhpTypeAliases(substr($clean, 1), $allAliases, $classMeta, $file, $line, $depth + 1, $visited);
    }

    $lookupAlias = function (string $shortName) use ($allAliases, $file, $line): ?array {
        $scoped = [];
        foreach ($allAliases as $a) {
            if (($a['name'] ?? '') !== $shortName) continue;
            if (($a['file'] ?? '') !== $file) continue;
            $s = (int) ($a['scopeStartLine'] ?? $a['line'] ?? 0);
            $e = (int) ($a['scopeEndLine'] ?? $s);
            if ($line >= $s && $line <= $e) $scoped[] = $a;
        }
        if (empty($scoped)) return null;
        usort($scoped, function ($a, $b) {
            $spanA = (int) ($a['scopeEndLine'] ?? 0) - (int) ($a['scopeStartLine'] ?? 0);
            $spanB = (int) ($b['scopeEndLine'] ?? 0) - (int) ($b['scopeStartLine'] ?? 0);
            if ($spanA !== $spanB) return $spanA <=> $spanB;
            return (!empty($a['isImport']) ? 1 : 0) <=> (!empty($b['isImport']) ? 1 : 0);
        });
        return $scoped[0];
    };

    [$rawBase, $args] = parseGenericExpr($clean);
    $shortBase = basename(str_replace('\\\\', '/', ltrim($rawBase, '\\\\')));
    $entry = $lookupAlias($shortBase);
    if ($entry !== null) {
        $resolved = resolvePhpTypeAliasDef($entry, $allAliases, $classMeta);
        if ($resolved !== null && ($resolved['docType'] ?? '') !== '') {
            $vKey = ($resolved['file'] ?? '') . ':' . ($resolved['line'] ?? 0) . ':' . ($resolved['name'] ?? '');
            if (isset($visited[$vKey])) return $clean;
            $visited[$vKey] = true;

            $body = (string) $resolved['docType'];
            $tParams = $resolved['templateParams'] ?? [];
            if (!empty($tParams)) {
                $expandedArgs = array_map(
                    fn($a) => expandPhpTypeAliases($a, $allAliases, $classMeta, $file, $line, $depth + 1, $visited),
                    $args
                );
                $tDefaults = $resolved['templateDefaults'] ?? [];
                $subs = [];
                foreach ($tParams as $i => $tp) {
                    if (isset($expandedArgs[$i])) {
                        $subs[$tp] = $expandedArgs[$i];
                    } elseif (isset($tDefaults[$tp])) {
                        $subs[$tp] = substituteTemplates((string) $tDefaults[$tp], $subs);
                    }
                }
                $body = substituteTemplates($body, $subs);
            }

            return expandPhpTypeAliases(
                $body,
                $allAliases,
                $classMeta,
                (string) ($resolved['file'] ?? $file),
                (int) ($resolved['line'] ?? $line),
                $depth + 1,
                $visited
            );
        }
    }

    return $clean;
}

function unwrapArrayElem(string $expr, ?string $keyExpr = null): ?string {
    $clean = trim($expr);
    if ($clean === '') return null;
    if (str_starts_with($clean, '?')) $clean = ltrim(substr($clean, 1));

    $unions = splitTopSep($clean, '|');
    if (count($unions) > 1) {
        foreach ($unions as $branch) {
            $hit = unwrapArrayElem($branch, $keyExpr);
            if ($hit !== null && $hit !== 'null') return $hit;
        }
        return null;
    }

    if (str_ends_with($clean, '[]')) {
        return trim(substr($clean, 0, -2));
    }

    if (preg_match('/^(?:array|non-empty-array)\\{([\\s\\S]+)\\}$/', $clean, $sm)) {
        $fields = splitTopCommas($sm[1]);
        $nextIdx = 0;
        $allVals = [];
        foreach ($fields as $field) {
            $f = trim($field);
            if ($f === '' || str_starts_with($f, '...')) continue;
            if (preg_match('/^[\\\'"]?([a-zA-Z0-9_-]+)[\\\'"]?\\??\\s*:(?!:)\\s*([\\s\\S]+)$/', $f, $fm)) {
                $fKey = $fm[1];
                $fVal = trim($fm[2]);
                if (ctype_digit($fKey)) $nextIdx = max($nextIdx, (int) $fKey + 1);
            } else {
                $fKey = (string) ($nextIdx++);
                $fVal = $f;
            }
            if ($keyExpr !== null && $fKey === $keyExpr) {
                return $fVal;
            }
            if (!in_array($fVal, $allVals, true)) $allVals[] = $fVal;
        }
        return ($keyExpr === null && count($allVals) === 1) ? $allVals[0] : null;
    }
    [$base, $args] = parseGenericExpr($clean);
    $lb = strtolower($base);
    if (in_array($lb, ['list', 'non-empty-list', 'array', 'non-empty-array', 'iterable', 'traversable', 'iterator', 'generator'], true)) {
        if (count($args) === 1) return $args[0];
        if (count($args) >= 2) return $args[1];
    }
    return null;
}

function substituteTemplates(string $expr, array $subs): string {
    if (empty($subs)) return $expr;
    return preg_replace_callback('/(?<![A-Za-z0-9_\\x5c])([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/', function ($m) use ($subs) {
        return $subs[$m[1]] ?? $m[0];
    }, $expr);
}

function parsePhpCallableType(string $expr): ?array {
    $clean = trim($expr);
    if (!preg_match('/^(?:\\\\\\\\)?(callable|Closure|closure|pure-callable|pure-Closure|pure-closure|static-closure|static-Closure)\\\\s*\\\\(/', $clean, $m)) {
        return null;
    }
    $open = strlen($m[0]) - 1;
    $depth = 0;
    $close = -1;
    for ($i = $open; $i < strlen($clean); $i++) {
        if ($clean[$i] === '(') $depth++;
        elseif ($clean[$i] === ')') {
            $depth--;
            if ($depth === 0) { $close = $i; break; }
        }
    }
    if ($close === -1) return null;
    $paramsRaw = trim(substr($clean, $open + 1, $close - $open - 1));
    $params = $paramsRaw !== '' ? splitTopCommas($paramsRaw) : [];
    $after = trim(substr($clean, $close + 1));
    $ret = null;
    if (str_starts_with($after, ':')) {
        $ret = trim(substr($after, 1));
        if (str_starts_with($ret, '(') && str_ends_with($ret, ')')) {
            $ret = trim(substr($ret, 1, -1));
        }
    }
    return ['params' => $params, 'return' => $ret];
}

function matchTemplatePattern(string $pattern, string $actualType, array $templateSet, array &$bindings): void {
    $cleanPat = trim($pattern);
    $cleanAct = trim($actualType);
    if ($cleanPat === '' || $cleanAct === '') return;

    if (isset($templateSet[$cleanPat])) {
        if (!isset($bindings[$cleanPat])) {
            $bindings[$cleanPat] = $cleanAct;
        }
        return;
    }

    if (str_ends_with($cleanPat, '[]')) {
        $elem = unwrapArrayElem($cleanAct);
        if ($elem !== null) {
            matchTemplatePattern(substr($cleanPat, 0, -2), $elem, $templateSet, $bindings);
        }
        return;
    }

    $pc = parsePhpCallableType($cleanPat);
    $ac = parsePhpCallableType($cleanAct);
    if ($pc !== null && $ac !== null) {
        foreach ($pc['params'] as $i => $pp) {
            if (isset($ac['params'][$i])) {
                matchTemplatePattern($pp, $ac['params'][$i], $templateSet, $bindings);
            }
        }
        if ($pc['return'] !== null && $ac['return'] !== null) {
            matchTemplatePattern($pc['return'], $ac['return'], $templateSet, $bindings);
        }
        return;
    }

    [$pBase, $pArgs] = parseGenericExpr($cleanPat);
    [$aBase, $aArgs] = parseGenericExpr($cleanAct);
    if (empty($pArgs)) return;

    $pl = strtolower($pBase);
    $al = strtolower($aBase);

    if (in_array($pl, ['array', 'non-empty-array'], true) && count($pArgs) === 2 && in_array($al, ['list', 'non-empty-list'], true) && count($aArgs) === 1) {
        matchTemplatePattern($pArgs[0], 'int', $templateSet, $bindings);
        matchTemplatePattern($pArgs[1], $aArgs[0], $templateSet, $bindings);
        return;
    }

    if (in_array($pl, ['list', 'non-empty-list', 'iterable', 'traversable', 'iterator'], true) && count($pArgs) === 1 && in_array($al, ['array', 'non-empty-array'], true) && count($aArgs) === 2) {
        matchTemplatePattern($pArgs[0], $aArgs[1], $templateSet, $bindings);
        return;
    }

    $pShort = strtolower(basename(str_replace('\\\\', '/', $pBase)));
    $aShort = strtolower(basename(str_replace('\\\\', '/', $aBase)));
    if ($pl === $al || $pShort === $aShort) {
        foreach ($pArgs as $i => $pArg) {
            if (isset($aArgs[$i])) {
                matchTemplatePattern($pArg, $aArgs[$i], $templateSet, $bindings);
            }
        }
    }
}

function buildSpecializedClassType(string $baseCls, array $templateParams, array $bindings): ?string {
    if (empty($templateParams) || empty($bindings)) return null;
    $lastBoundIdx = -1;
    foreach ($templateParams as $i => $tp) {
        if (isset($bindings[$tp])) {
            $lastBoundIdx = $i;
        }
    }
    if ($lastBoundIdx < 0) return null;
    $args = [];
    for ($i = 0; $i <= $lastBoundIdx; $i++) {
        $tp = $templateParams[$i];
        $args[] = $bindings[$tp] ?? 'mixed';
    }
    return $baseCls . '<' . implode(', ', $args) . '>';
}

function inferTemplateBindingsFromArgs(
    array $args,
    array $methodParams,
    array $templateParams,
    callable $argTypeResolver,
    array $existingSubs = []
): array {
    if (empty($args) || empty($methodParams) || empty($templateParams)) {
        return [];
    }
    $templateSet = array_fill_keys($templateParams, true);
    $byName = [];
    foreach ($methodParams as $mp) {
        if (isset($mp['name'])) {
            $byName[$mp['name']] = $mp['type'] ?? null;
        }
    }

    $bindings = [];
    foreach ($args as $pos => $arg) {
        if (!($arg instanceof \\PhpParser\\Node\\Arg) || $arg->unpack) {
            continue;
        }
        $paramType = $arg->name !== null
            ? ($byName[$arg->name->toString()] ?? null)
            : ($methodParams[$pos]['type'] ?? null);
        if ($paramType === null || $paramType === '') {
            continue;
        }
        $mergedSubs = $existingSubs + $bindings;
        $expectedType = substituteTemplates($paramType, $mergedSubs);
        $actualType = $argTypeResolver($arg->value, $expectedType);
        if ($actualType === null || $actualType === '') {
            continue;
        }
        matchTemplatePattern($paramType, $actualType, $templateSet, $bindings);
    }

    return $bindings;
}

function extractNativeTypeStr($typeNode): ?string {
    if ($typeNode === null) return null;
    if ($typeNode instanceof \\PhpParser\\Node\\Name) {
        $res = $typeNode->getAttribute('resolvedName');
        return $res instanceof \\PhpParser\\Node\\Name ? $res->toString() : $typeNode->toString();
    }
    if ($typeNode instanceof \\PhpParser\\Node\\Identifier) {
        return $typeNode->toString();
    }
    if ($typeNode instanceof \\PhpParser\\Node\\NullableType) {
        return extractNativeTypeStr($typeNode->type);
    }
    if ($typeNode instanceof \\PhpParser\\Node\\UnionType) {
        $classes = [];
        foreach ($typeNode->types as $sub) {
            $s = extractNativeTypeStr($sub);
            if ($s !== null && !in_array(strtolower($s), ['null', 'false', 'true'], true)) {
                $classes[] = $s;
            }
        }
        return count($classes) === 1 ? $classes[0] : null;
    }
    return null;
}

function extractMemberVisibility(object $node): string {
    if (method_exists($node, 'isPrivate') && $node->isPrivate()) return 'private';
    if (method_exists($node, 'isProtected') && $node->isProtected()) return 'protected';
    return 'public';
}

function extractPropertyVisibilities($nodeOrFlags, bool $isReadonlyClass = false): array {
    if (is_object($nodeOrFlags)) {
        $vis = extractMemberVisibility($nodeOrFlags);
        $isReadonly = $isReadonlyClass || (method_exists($nodeOrFlags, 'isReadonly') && $nodeOrFlags->isReadonly());
        $setVis = $vis;
        if (method_exists($nodeOrFlags, 'isPrivateSet') && $nodeOrFlags->isPrivateSet()) {
            $setVis = 'private';
        } elseif (method_exists($nodeOrFlags, 'isProtectedSet') && $nodeOrFlags->isProtectedSet()) {
            $setVis = 'protected';
        } elseif (method_exists($nodeOrFlags, 'isPublicSet') && $nodeOrFlags->isPublicSet()) {
            $setVis = 'public';
        } elseif ($isReadonly) {
            $setVis = $vis === 'public' ? 'protected' : $vis;
        }
        return ['visibility' => $vis, 'setVisibility' => $setVis, 'isReadonly' => $isReadonly];
    }
    $flags = (int) $nodeOrFlags;
    $privMask = defined('\\\\PhpParser\\\\Modifiers::PRIVATE') ? \\PhpParser\\Modifiers::PRIVATE : 4;
    $protMask = defined('\\\\PhpParser\\\\Modifiers::PROTECTED') ? \\PhpParser\\Modifiers::PROTECTED : 2;
    $roMask = defined('\\\\PhpParser\\\\Modifiers::READONLY') ? \\PhpParser\\Modifiers::READONLY : 64;
    $privSetMask = defined('\\\\PhpParser\\\\Modifiers::PRIVATE_SET') ? \\PhpParser\\Modifiers::PRIVATE_SET : 512;
    $protSetMask = defined('\\\\PhpParser\\\\Modifiers::PROTECTED_SET') ? \\PhpParser\\Modifiers::PROTECTED_SET : 256;
    $pubSetMask = defined('\\\\PhpParser\\\\Modifiers::PUBLIC_SET') ? \\PhpParser\\Modifiers::PUBLIC_SET : 128;

    $vis = ($flags & $privMask) ? 'private' : (($flags & $protMask) ? 'protected' : 'public');
    $isReadonly = $isReadonlyClass || (($flags & $roMask) !== 0);
    $setVis = $vis;
    if ($flags & $privSetMask) {
        $setVis = 'private';
    } elseif ($flags & $protSetMask) {
        $setVis = 'protected';
    } elseif ($flags & $pubSetMask) {
        $setVis = 'public';
    } elseif ($isReadonly) {
        $setVis = $vis === 'public' ? 'protected' : $vis;
    }
    return ['visibility' => $vis, 'setVisibility' => $setVis, 'isReadonly' => $isReadonly];
}

function isPhpSubclassOf(string $childFqcn, string $parentFqcn, array $classMeta): bool {
    $cLower = strtolower(ltrim($childFqcn, '\\\\'));
    $pLower = strtolower(ltrim($parentFqcn, '\\\\'));
    if ($cLower === '' || $pLower === '') return false;
    if ($cLower === $pLower) return true;
    $visited = [$cLower => true];
    $queue = [$cLower];
    while (!empty($queue)) {
        $cur = array_shift($queue);
        if (isset($classMeta[$cur])) {
            foreach (array_merge($classMeta[$cur]['parents'] ?? [], $classMeta[$cur]['traits'] ?? []) as $p) {
                $pl = strtolower(ltrim((string) $p, '\\\\'));
                if ($pl === $pLower) return true;
                if ($pl !== '' && !isset($visited[$pl])) {
                    $visited[$pl] = true;
                    $queue[] = $pl;
                }
            }
        } else {
            $autoload = str_starts_with($cur, 'typephp\\\\');
            if (class_exists($cur, $autoload) || interface_exists($cur, $autoload)) {
                try {
                    $rc = new \\ReflectionClass($cur);
                    $pr = $rc->getParentClass();
                    if ($pr) {
                        $pl = strtolower($pr->getName());
                        if ($pl === $pLower) return true;
                        if (!isset($visited[$pl])) {
                            $visited[$pl] = true;
                            $queue[] = $pl;
                        }
                    }
                    foreach ($rc->getInterfaceNames() as $iface) {
                        $il = strtolower($iface);
                        if ($il === $pLower) return true;
                        if (!isset($visited[$il])) {
                            $visited[$il] = true;
                            $queue[] = $il;
                        }
                    }
                } catch (\\Throwable $e) {
                }
            }
        }
    }
    return false;
}

function isPhpMemberAccessible(string $visibility, ?string $ownerFqcn, ?string $enclosingClass, array $classMeta): bool {
    if ($visibility === 'public') return true;
    if ($enclosingClass === null || $enclosingClass === '' || $ownerFqcn === null || $ownerFqcn === '') {
        return false;
    }
    $encLower = strtolower(ltrim($enclosingClass, '\\\\'));
    $ownLower = strtolower(ltrim($ownerFqcn, '\\\\'));
    if ($encLower === $ownLower) return true;
    if ($visibility === 'private') {
        $encTraits = $classMeta[$encLower]['traits'] ?? [];
        if (in_array($ownLower, $encTraits, true)) return true;
        $ownTraits = $classMeta[$ownLower]['traits'] ?? [];
        if (in_array($encLower, $ownTraits, true)) return true;
        return false;
    }
    return isPhpSubclassOf($encLower, $ownLower, $classMeta)
        || isPhpSubclassOf($ownLower, $encLower, $classMeta);
}

function markPropWriteTargets(\\PhpParser\\Node $node, array &$writePropIds): void {
    if (
        $node instanceof \\PhpParser\\Node\\Expr\\PropertyFetch ||
        $node instanceof \\PhpParser\\Node\\Expr\\NullsafePropertyFetch ||
        $node instanceof \\PhpParser\\Node\\Expr\\StaticPropertyFetch
    ) {
        $writePropIds[spl_object_id($node)] = true;
    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\ArrayDimFetch) {
        markPropWriteTargets($node->var, $writePropIds);
    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\List_ || $node instanceof \\PhpParser\\Node\\Expr\\Array_) {
        foreach ($node->items as $item) {
            if ($item instanceof \\PhpParser\\Node\\Expr\\ArrayItem) {
                markPropWriteTargets($item->value, $writePropIds);
            }
        }
    }
}

function buildAstCallableSig(string $owner, string $name, array $astParams): array {
    $params = [];
    $hasVariadic = false;
    foreach ($astParams as $p) {
        if (!($p instanceof \\PhpParser\\Node\\Param)) continue;
        $pName = ($p->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($p->var->name))
            ? $p->var->name
            : '';
        if ($p->variadic) $hasVariadic = true;
        $params[] = [
            'name' => $pName,
            'optional' => $p->default !== null || $p->variadic,
            'variadic' => $p->variadic,
        ];
    }
    return [
        'owner' => $owner,
        'name' => $name,
        'isBuiltin' => false,
        'hasVariadic' => $hasVariadic,
        'params' => $params,
    ];
}

function buildReflectionCallableSig(string $owner, string $name, \\ReflectionFunctionAbstract $rf): array {
    $requiredCount = $rf->getNumberOfRequiredParameters();
    $params = [];
    $hasVariadic = false;
    foreach ($rf->getParameters() as $idx => $rp) {
        $isVar = $rp->isVariadic();
        if ($isVar) $hasVariadic = true;
        $isOpt = $isVar || $idx >= $requiredCount || $rp->isOptional() || $rp->isDefaultValueAvailable();
        $params[] = [
            'name' => $rp->getName(),
            'optional' => $isOpt,
            'variadic' => $isVar,
        ];
    }
    return [
        'owner' => $owner,
        'name' => $name,
        'isBuiltin' => true,
        'hasVariadic' => $hasVariadic,
        'params' => $params,
    ];
}

function checkCallArguments(
    array $args,
    array $sig,
    \\PhpParser\\Node $targetNode,
    callable $emitNodeDiag
): void {
    foreach ($args as $arg) {
        if ($arg instanceof \\PhpParser\\Node\\Arg && $arg->unpack) {
            return;
        }
    }

    $params = $sig['params'] ?? [];
    $paramByName = [];
    $requiredParams = [];
    foreach ($params as $p) {
        if ($p['name'] !== '') {
            $paramByName[$p['name']] = $p;
        }
        if (!$p['optional'] && !$p['variadic']) {
            $requiredParams[] = $p;
        }
    }

    $label = ($sig['owner'] !== '' ? $sig['owner'] . '::' : '') . $sig['name'] . '()';
    $supplied = [];
    $posIdx = 0;
    $unknownNamedCount = 0;

    foreach ($args as $arg) {
        if (!($arg instanceof \\PhpParser\\Node\\Arg)) continue;

        if ($arg->name !== null) {
            $n = $arg->name->toString();
            if (isset($supplied[$n])) {
                $emitNodeDiag($arg->name, 'error', 'Named parameter $' . $n . ' overwrites previous argument in ' . $label);
                continue;
            }
            if (!isset($paramByName[$n])) {
                if (!$sig['isBuiltin'] && !$sig['hasVariadic']) {
                    $unknownNamedCount++;
                    $sug = suggestDefinedVar($n, $paramByName);
                    $msg = $sug !== null
                        ? 'Unknown named parameter $' . $n . ' in ' . $label . '. Did you mean $' . $sug . '?'
                        : 'Unknown named parameter $' . $n . ' in ' . $label;
                    $emitNodeDiag($arg->name, 'error', $msg);
                }
                continue;
            }
            $supplied[$n] = true;
        } else {
            if (isset($params[$posIdx]) && $params[$posIdx]['name'] !== '') {
                $supplied[$params[$posIdx]['name']] = true;
            }
            $posIdx++;
        }
    }

    $missing = [];
    foreach ($requiredParams as $rp) {
        if ($rp['name'] !== '' && !isset($supplied[$rp['name']])) {
            $missing[] = '$' . $rp['name'];
        }
    }

    if (empty($missing)) return;

    $reqCount = count($requiredParams);
    $passedCount = count($args);

    if ($unknownNamedCount > 0 && $passedCount >= $reqCount) {
        return;
    }

    $missingList = implode(', ', $missing);
    if ($passedCount < $reqCount) {
        $exact = !$sig['hasVariadic'] && $reqCount === count($params);
        $expectedPhrase = $exact ? "{$reqCount} expected" : "at least {$reqCount} expected";
        $emitNodeDiag(
            $targetNode,
            'error',
            "Too few arguments to {$label}: {$passedCount} passed, {$expectedPhrase} (missing {$missingList})"
        );
    } else {
        $emitNodeDiag(
            $targetNode,
            'error',
            "Too few arguments to {$label}: missing required parameter {$missingList}"
        );
    }
}

function formatAstTypeNode($typeNode): ?string {
    if ($typeNode === null) return null;
    if ($typeNode instanceof \\PhpParser\\Node\\Identifier) return $typeNode->toString();
    if ($typeNode instanceof \\PhpParser\\Node\\Name) {
        $res = $typeNode->getAttribute('resolvedName');
        return $res instanceof \\PhpParser\\Node\\Name ? $res->toString() : $typeNode->toString();
    }
    if ($typeNode instanceof \\PhpParser\\Node\\NullableType) {
        $inner = formatAstTypeNode($typeNode->type);
        return $inner !== null ? '?' . $inner : null;
    }
    if ($typeNode instanceof \\PhpParser\\Node\\UnionType) {
        return implode('|', array_filter(array_map('formatAstTypeNode', $typeNode->types)));
    }
    if ($typeNode instanceof \\PhpParser\\Node\\IntersectionType) {
        return implode('&', array_filter(array_map('formatAstTypeNode', $typeNode->types)));
    }
    return null;
}

function formatReflectionType(?\\ReflectionType $type): ?string {
    if ($type === null) return null;
    if ($type instanceof \\ReflectionNamedType) {
        $name = $type->getName();
        return ($type->allowsNull() && $name !== 'null' && $name !== 'mixed') ? '?' . $name : $name;
    }
    if ($type instanceof \\ReflectionUnionType) {
        return implode('|', array_filter(array_map('formatReflectionType', $type->getTypes())));
    }
    if ($type instanceof \\ReflectionIntersectionType) {
        return implode('&', array_filter(array_map('formatReflectionType', $type->getTypes())));
    }
    return null;
}

function serializeBuiltinClass(string $fqcn, array &$extraTargets): ?array {
    $clean = ltrim($fqcn, '\\\\');
    if ($clean === '') return null;
    $autoload = str_starts_with(strtolower($clean), 'typephp\\\\');
    if (
        !class_exists($clean, $autoload) &&
        !interface_exists($clean, $autoload) &&
        !trait_exists($clean, $autoload) &&
        !enum_exists($clean, $autoload)
    ) {
        return null;
    }

    try {
        $rc = new \\ReflectionClass($clean);
        $kind = $rc->isEnum() ? 'enum' : ($rc->isInterface() ? 'interface' : ($rc->isTrait() ? 'trait' : 'class'));
        $parents = [];
        $parent = $rc->getParentClass();
        if ($parent) $parents[] = $parent->getName();
        foreach ($rc->getInterfaceNames() as $iface) {
            $parents[] = $iface;
        }

        $methods = [];
        $staticMethods = [];
        foreach ($rc->getMethods(\\ReflectionMethod::IS_PUBLIC) as $rm) {
            $mName = $rm->getName();
            if (str_starts_with($mName, '__') && $mName !== '__construct') continue;

            $params = [];
            $sigParams = [];
            foreach ($rm->getParameters() as $rp) {
                $pt = formatReflectionType($rp->getType());
                $pName = $rp->getName();
                $params[] = ['name' => $pName, 'type' => $pt];
                $sigParams[] = ($pt !== null ? $pt . ' ' : '') . ($rp->isPassedByReference() ? '&' : '') . ($rp->isVariadic() ? '...' : '') . '$' . $pName;
            }

            $ret = formatReflectionType($rm->getReturnType());
            if ($ret !== null) {
                foreach (explode('|', ltrim($ret, '?')) as $branch) {
                    $b = ltrim(trim($branch), '\\\\');
                    if ($b !== '' && !in_array(strtolower($b), ['int', 'string', 'float', 'bool', 'array', 'object', 'mixed', 'void', 'never', 'null', 'true', 'false', 'callable', 'iterable', 'self', 'static', 'resource'], true)) {
                        $extraTargets[strtolower($b)] = $b;
                    }
                }
            }

            $sig = ($rm->isStatic() ? 'public static function ' : 'public function ')
                . $mName . '(' . implode(', ', $sigParams) . ')'
                . ($ret !== null ? ': ' . $ret : '');

            $entry = [
                'name' => $mName,
                'file' => '',
                'line' => 0,
                'isStatic' => $rm->isStatic(),
                'visibility' => 'public',
                'signature' => $sig,
                'zeroArgs' => $rm->getNumberOfParameters() === 0,
                'returnType' => $ret,
                'docType' => null,
                'params' => $params,
                'templateParams' => [],
            ];
            if ($rm->isStatic()) $staticMethods[] = $entry;
            else $methods[] = $entry;
        }

        $properties = [];
        $staticProperties = [];
        foreach ($rc->getProperties(\\ReflectionProperty::IS_PUBLIC) as $rp) {
            $pt = formatReflectionType($rp->getType());
            $isRo = method_exists($rp, 'isReadOnly') && $rp->isReadOnly();
            $setVis = (method_exists($rp, 'isPrivateSet') && $rp->isPrivateSet())
                ? 'private'
                : ((method_exists($rp, 'isProtectedSet') && $rp->isProtectedSet())
                    ? 'protected'
                    : ($isRo ? 'protected' : 'public'));
            $entry = [
                'name' => $rp->getName(),
                'file' => '',
                'line' => 0,
                'isStatic' => $rp->isStatic(),
                'visibility' => 'public',
                'setVisibility' => $setVis,
                'isReadonly' => $isRo,
                'signature' => ($rp->isStatic() ? 'public static ' : 'public ') . ($isRo ? 'readonly ' : '') . ($pt ? $pt . ' ' : '') . '$' . $rp->getName(),
                'rawType' => $pt,
                'docType' => null,
            ];
            if ($rp->isStatic()) $staticProperties[] = $entry;
            else $properties[] = $entry;
        }

        $constants = [];
        $cases = [];
        foreach ($rc->getReflectionConstants(\\ReflectionClassConstant::IS_PUBLIC) as $rcConst) {
            $isCase = $rc->isEnum() && $rcConst->isEnumCase();
            $entry = [
                'name' => $rcConst->getName(),
                'file' => '',
                'line' => 0,
                'kind' => $isCase ? 'case' : 'constant',
                'visibility' => 'public',
                'signature' => ($isCase ? 'case ' : 'public const ') . $rcConst->getName(),
            ];
            if ($isCase) $cases[] = $entry;
            else $constants[] = $entry;
        }

        return [
            'name' => $rc->getShortName(),
            'fqcn' => $rc->getName(),
            'namespace' => $rc->getNamespaceName(),
            'file' => '',
            'line' => 0,
            'kind' => $kind,
            'signature' => $kind . ' ' . $rc->getName(),
            'heritageSummary' => null,
            'templateParams' => [],
            'templateDecls' => [],
            'parents' => $parents,
            'traits' => [],
            'methods' => $methods,
            'staticMethods' => $staticMethods,
            'properties' => $properties,
            'staticProperties' => $staticProperties,
            'constants' => $constants,
            'cases' => $cases,
            'isBuiltin' => true,
        ];
    } catch (\\Throwable $e) {
        return null;
    }
}

function serializeBuiltinFunction(\\ReflectionFunction $rf): array {
    $params = [];
    $sigParams = [];
    foreach ($rf->getParameters() as $rp) {
        $pt = formatReflectionType($rp->getType());
        $pName = $rp->getName();
        $params[] = ['name' => $pName, 'type' => $pt];

        $defStr = '';
        if ($rp->isOptional() && !$rp->isVariadic()) {
            try {
                if ($rp->isDefaultValueAvailable()) {
                    $dv = $rp->getDefaultValue();
                    if ($dv === null) $defStr = ' = null';
                    elseif (is_bool($dv)) $defStr = $dv ? ' = true' : ' = false';
                    elseif (is_int($dv) || is_float($dv)) $defStr = ' = ' . $dv;
                    elseif (is_string($dv)) $defStr = " = '" . addslashes($dv) . "'";
                    elseif (is_array($dv) && empty($dv)) $defStr = ' = []';
                }
            } catch (\\Throwable $e) {
            }
        }

        $sigParams[] = ($pt !== null ? $pt . ' ' : '')
            . ($rp->isPassedByReference() ? '&' : '')
            . ($rp->isVariadic() ? '...' : '')
            . '$' . $pName
            . $defStr;
    }

    $ret = formatReflectionType($rf->getReturnType());
    $fqcn = $rf->getName();
    $sig = 'function ' . $fqcn . '(' . implode(', ', $sigParams) . ')' . ($ret !== null ? ': ' . $ret : '');

    return [
        'name' => $rf->getShortName(),
        'fqcn' => $fqcn,
        'namespace' => $rf->getNamespaceName(),
        'file' => '',
        'line' => 0,
        'signature' => $sig,
        'returnType' => $ret,
        'docType' => null,
        'params' => $params,
        'templateParams' => [],
        'zeroArgs' => $rf->getNumberOfParameters() === 0,
        'isBuiltin' => true,
    ];
}

function classLikeExists(string $fqcn, array $workspaceClasses): bool {
    $clean = ltrim($fqcn, '\\\\');
    if ($clean === '') return true;
    $lower = strtolower($clean);
    if (isset($workspaceClasses[$lower])) return true;
    $autoload = str_starts_with($lower, 'typephp\\\\');
    return class_exists($clean, $autoload)
        || interface_exists($clean, $autoload)
        || trait_exists($clean, $autoload)
        || enum_exists($clean, $autoload);
}

function findImportSuggestion(string $shortName, string $resolvedFqcn, array $byShort, bool $isFunction = false): ?string {
    $lowerShort = strtolower($shortName);
    $lowerResolved = strtolower(ltrim($resolvedFqcn, '\\\\'));

    if (isset($byShort[$lowerShort])) {
        foreach ($byShort[$lowerShort] as $candidate) {
            if (strtolower($candidate) !== $lowerResolved) {
                return $candidate;
            }
        }
    }

    if (!$isFunction && str_contains($lowerResolved, '\\\\')) {
        if (
            class_exists($shortName, false) ||
            interface_exists($shortName, false) ||
            trait_exists($shortName, false) ||
            enum_exists($shortName, false)
        ) {
            return $shortName;
        }
    }

    return null;
}

function collectTypeNameNodes($typeNode, array &$out): void {
    if ($typeNode === null) return;
    if ($typeNode instanceof \\PhpParser\\Node\\Name) {
        $out[] = $typeNode;
        return;
    }
    if ($typeNode instanceof \\PhpParser\\Node\\NullableType) {
        collectTypeNameNodes($typeNode->type, $out);
        return;
    }
    if ($typeNode instanceof \\PhpParser\\Node\\UnionType || $typeNode instanceof \\PhpParser\\Node\\IntersectionType) {
        foreach ($typeNode->types as $sub) {
            collectTypeNameNodes($sub, $out);
        }
    }
}

function collectDocTypeRefs($node, array &$out, array $scopedTemplates = []): void {
    if ($node === null) return;
    if (
        class_exists(\\PHPStan\\PhpDocParser\\Ast\\Type\\TemplateDeclarationTypeNode::class) &&
        $node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\TemplateDeclarationTypeNode
    ) {
        collectDocTypeRefs($node->bound, $out, $scopedTemplates);
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\IdentifierTypeNode) {
        if (!isset($scopedTemplates[$node->name])) {
            $out[] = $node->name;
        }
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\GenericTypeNode) {
        collectDocTypeRefs($node->type, $out, $scopedTemplates);
        $innerTemplates = $scopedTemplates;
        $hasTplDeclClass = class_exists(\\PHPStan\\PhpDocParser\\Ast\\Type\\TemplateDeclarationTypeNode::class);
        foreach ($node->genericTypes as $arg) {
            if ($hasTplDeclClass && $arg instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\TemplateDeclarationTypeNode) {
                collectDocTypeRefs($arg->bound, $out, $innerTemplates);
                $innerTemplates[$arg->name] = true;
            } else {
                collectDocTypeRefs($arg, $out, $innerTemplates);
            }
        }
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\NullableTypeNode || $node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\ArrayTypeNode) {
        collectDocTypeRefs($node->type, $out, $scopedTemplates);
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\UnionTypeNode || $node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\IntersectionTypeNode) {
        foreach ($node->types as $sub) {
            collectDocTypeRefs($sub, $out, $scopedTemplates);
        }
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\ArrayShapeNode || $node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\ObjectShapeNode) {
        foreach ($node->items as $item) {
            collectDocTypeRefs($item->valueType, $out, $scopedTemplates);
        }
        if (property_exists($node, 'unsealedType') && $node->unsealedType !== null) {
            $unsealedTemplates = $scopedTemplates;
            $kType = $node->unsealedType->keyType ?? null;
            if (
                class_exists(\\PHPStan\\PhpDocParser\\Ast\\Type\\TemplateDeclarationTypeNode::class) &&
                $kType instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\TemplateDeclarationTypeNode
            ) {
                collectDocTypeRefs($kType->bound, $out, $unsealedTemplates);
                $unsealedTemplates[$kType->name] = true;
            } else {
                collectDocTypeRefs($kType, $out, $unsealedTemplates);
            }
            collectDocTypeRefs($node->unsealedType->valueType ?? null, $out, $unsealedTemplates);
        }
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\CallableTypeNode) {
        collectDocTypeRefs($node->identifier, $out, $scopedTemplates);
        $callTemplates = $scopedTemplates;
        if (property_exists($node, 'templateTypes') && is_array($node->templateTypes)) {
            foreach ($node->templateTypes as $tp) {
                collectDocTypeRefs($tp->bound, $out, $callTemplates);
                if (property_exists($tp, 'default')) {
                    collectDocTypeRefs($tp->default, $out, $callTemplates);
                }
                $callTemplates[$tp->name] = true;
            }
        }
        foreach ($node->parameters as $param) {
            collectDocTypeRefs($param->type, $out, $callTemplates);
        }
        collectDocTypeRefs($node->returnType, $out, $callTemplates);
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\ConditionalTypeNode) {
        collectDocTypeRefs($node->subjectType, $out, $scopedTemplates);
        collectDocTypeRefs($node->targetType, $out, $scopedTemplates);
        collectDocTypeRefs($node->if, $out, $scopedTemplates);
        collectDocTypeRefs($node->else, $out, $scopedTemplates);
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\ConditionalTypeForParameterNode) {
        collectDocTypeRefs($node->targetType, $out, $scopedTemplates);
        collectDocTypeRefs($node->if, $out, $scopedTemplates);
        collectDocTypeRefs($node->else, $out, $scopedTemplates);
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\OffsetAccessTypeNode) {
        collectDocTypeRefs($node->type, $out, $scopedTemplates);
        collectDocTypeRefs($node->offset, $out, $scopedTemplates);
        return;
    }
    if ($node instanceof \\PHPStan\\PhpDocParser\\Ast\\Type\\ConstTypeNode) {
        if ($node->constExpr instanceof \\PHPStan\\PhpDocParser\\Ast\\ConstExpr\\ConstFetchNode) {
            $cn = $node->constExpr->className;
            if ($cn !== '' && !in_array(strtolower($cn), ['self', 'static', 'parent'], true)) {
                $out[] = $cn;
            }
        }
    }
}

function collectTemplateBindRefs(string $rawBody, $docLexer, $docTypeParser, array &$refs): void {
    $trimmed = ltrim($rawBody);
    if ($trimmed === '' || $trimmed[0] !== '<') {
        return;
    }

    $depth = 0;
    $closeIdx = -1;
    $quote = null;
    $len = strlen($trimmed);
    for ($i = 0; $i < $len; $i++) {
        $ch = $trimmed[$i];
        $prev = $i > 0 ? $trimmed[$i - 1] : '';
        if ($quote !== null) {
            if ($ch === '\\\\') $i++;
            elseif ($ch === $quote) $quote = null;
            continue;
        }
        if ($ch === "'" || $ch === '"') $quote = $ch;
        elseif ($ch === '<') $depth++;
        elseif ($ch === '>' && $prev !== '-' && $prev !== '=') {
            $depth--;
            if ($depth === 0) {
                $closeIdx = $i;
                break;
            }
        }
    }

    if ($closeIdx === -1) {
        return;
    }

    $inner = trim(substr($trimmed, 1, $closeIdx - 1));
    if ($inner === '') {
        return;
    }

    foreach (splitTopSep($inner, ',') as $slot) {
        $slot = trim($slot);
        if ($slot === '' || $slot === '*') {
            continue;
        }
        try {
            $tokens = new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($slot));
            $typeNode = $docTypeParser->parse($tokens);
            collectDocTypeRefs($typeNode, $refs);
        } catch (\\Throwable $e) {
            // Fail open: ignore non-standard or incomplete PHPDoc syntax
        }
    }
}

function collectAssignLhsVars($node, array &$writeIds, array &$varNames): void {
    if ($node === null) return;
    if ($node instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($node->name)) {
        $writeIds[spl_object_id($node)] = true;
        $varNames[] = $node->name;
        return;
    }
    if ($node instanceof \\PhpParser\\Node\\Expr\\ArrayDimFetch) {
        collectAssignLhsVars($node->var, $writeIds, $varNames);
        return;
    }
    if ($node instanceof \\PhpParser\\Node\\Expr\\Array_ || $node instanceof \\PhpParser\\Node\\Expr\\List_) {
        foreach ($node->items as $item) {
            if ($item !== null) {
                collectAssignLhsVars($item->value, $writeIds, $varNames);
            }
        }
    }
}

function collectProbeRootVars($node, array &$suppressIds): void {
    if ($node === null) return;
    if ($node instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($node->name)) {
        $suppressIds[spl_object_id($node)] = true;
        return;
    }
    if (
        $node instanceof \\PhpParser\\Node\\Expr\\ArrayDimFetch ||
        $node instanceof \\PhpParser\\Node\\Expr\\PropertyFetch ||
        $node instanceof \\PhpParser\\Node\\Expr\\NullsafePropertyFetch
    ) {
        collectProbeRootVars($node->var, $suppressIds);
    }
}

function suggestDefinedVar(string $name, array $definedVars): ?string {
    $best = null;
    $bestDist = 4;
    $lowerName = strtolower($name);
    foreach (array_keys($definedVars) as $cand) {
        if (strlen($cand) < 2) continue;
        $dist = levenshtein($lowerName, strtolower($cand));
        if ($dist < $bestDist && $dist <= max(2, (int) floor(strlen($cand) / 3))) {
            $bestDist = $dist;
            $best = $cand;
        }
    }
    return $best;
}

function indexAstIntoWorkspace(
    array $ast,
    bool $isStub,
    string $fileName,
    $docLexer,
    $phpDocParser,
    array &$workspaceClasses,
    array &$workspaceByShort,
    array &$classMeta,
    array &$workspaceFunctions,
    array &$workspaceFnByShort,
    array &$workspaceConstants,
    array &$workspaceTypeAliases
): void {
    $nameTraverser = new \\PhpParser\\NodeTraverser();
    $nameTraverser->addVisitor(new \\PhpParser\\NodeVisitor\\NameResolver(null, [
        'preserveOriginalNames' => true,
        'replaceNodes' => false,
    ]));
    $nameTraverser->traverse($ast);

    $processStmts = function (array $stmts, string $nsName) use (
        $isStub,
        $fileName,
        $docLexer,
        $phpDocParser,
        &$workspaceClasses,
        &$workspaceByShort,
        &$classMeta,
        &$workspaceFunctions,
        &$workspaceFnByShort,
        &$workspaceConstants,
        &$workspaceTypeAliases
    ): void {
        $imports = [];
        $fnImports = [];
        foreach ($stmts as $st) {
            if ($st instanceof \\PhpParser\\Node\\Stmt\\Use_) {
                foreach ($st->uses as $u) {
                    if ($st->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_NORMAL) {
                        $imports[strtolower($u->getAlias()->toString())] = $u->name->toString();
                    } elseif ($st->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_FUNCTION) {
                        $fnImports[strtolower($u->getAlias()->toString())] = $u->name->toString();
                    }
                }
            } elseif ($st instanceof \\PhpParser\\Node\\Stmt\\GroupUse) {
                $prefix = $st->prefix->toString();
                foreach ($st->uses as $u) {
                    $eff = $u->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_UNKNOWN ? $st->type : $u->type;
                    if ($eff === \\PhpParser\\Node\\Stmt\\Use_::TYPE_NORMAL) {
                        $imports[strtolower($u->getAlias()->toString())] = $prefix . '\\\\' . $u->name->toString();
                    } elseif ($eff === \\PhpParser\\Node\\Stmt\\Use_::TYPE_FUNCTION) {
                        $fnImports[strtolower($u->getAlias()->toString())] = $prefix . '\\\\' . $u->name->toString();
                    }
                }
            }
        }
        $nsCtx = ['name' => $nsName, 'imports' => $imports, 'fnImports' => $fnImports];

        foreach ($stmts as $st) {
            if ($st instanceof \\PhpParser\\Node\\Stmt\\Function_) {
                if ($isStub) continue;
                $fnName = $st->name->toString();
                $fqcn = $nsName !== '' ? $nsName . '\\\\' . $fnName : $fnName;
                $retType = extractNativeTypeStr($st->returnType);
                $docRetType = null;
                $fnTemplates = [];
                $paramDocTypes = [];
                $fnAliases = [];
                $docText = $st->getDocComment()?->getText() ?? '';
                if ($docText !== '') {
                    $fnDocStart = $st->getDocComment()->getStartLine();
                    $harvestedFn = harvestDocAliasesAndTemplates(
                        $docText,
                        $fnDocStart,
                        $docLexer,
                        $phpDocParser,
                        $nsCtx,
                        [
                            'file' => $fileName,
                            'scopeKind' => 'function',
                            'scopeStartLine' => $fnDocStart,
                            'scopeEndLine' => $st->getEndLine(),
                            'ownerFunction' => $fqcn,
                        ]
                    );
                    $fnAliases = $harvestedFn['aliases'];
                    foreach ($harvestedFn['serialized'] as $sa) $workspaceTypeAliases[] = $sa;
                    try {
                        $dNode = $phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($docText)));
                        foreach ($dNode->getTags() as $t) {
                            if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TemplateTagValueNode) {
                                $fnTemplates[$t->value->name] = true;
                            }
                        }
                        foreach ($dNode->getTags() as $t) {
                            if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ReturnTagValueNode) {
                                $rt = resolveDocTypeString((string) $t->value->type, $nsCtx, $fnTemplates, $fnAliases);
                                if ($rt !== '') {
                                    $retType = $rt;
                                    $docRetType = $rt;
                                }
                            } elseif ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ParamTagValueNode) {
                                $pn = ltrim($t->value->parameterName, '$');
                                $pt = resolveDocTypeString((string) $t->value->type, $nsCtx, $fnTemplates, $fnAliases);
                                if ($pn !== '' && $pt !== '') {
                                    $prio = str_starts_with($t->name, '@phpstan-') ? 3 : (str_starts_with($t->name, '@psalm-') ? 2 : 1);
                                    if (!isset($paramDocTypes[$pn]) || $prio >= $paramDocTypes[$pn]['prio']) {
                                        $paramDocTypes[$pn] = ['type' => $pt, 'prio' => $prio];
                                    }
                                }
                            }
                        }
                    } catch (\\Throwable $e) {
                    }
                }
                $byRefParams = [];
                $fnParams = [];
                $sigParams = [];
                foreach ($st->params as $pi => $pp) {
                    if ($pp->byRef) $byRefParams[$pi] = true;
                    if ($pp->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($pp->var->name)) {
                        $pName = $pp->var->name;
                        $natType = formatAstTypeNode($pp->type);
                        $pType = $paramDocTypes[$pName]['type'] ?? $natType;
                        $fnParams[] = ['name' => $pName, 'type' => $pType];
                        $sigParams[] = ($natType !== null ? $natType . ' ' : '') . ($pp->byRef ? '&' : '') . ($pp->variadic ? '...' : '') . '$' . $pName;
                    }
                }
                $natRet = formatAstTypeNode($st->returnType);
                $fnSig = 'function ' . ($st->byRef ? '&' : '') . $fnName . '(' . implode(', ', $sigParams) . ')' . ($natRet !== null ? ': ' . $natRet : '');
                $workspaceFunctions[strtolower($fqcn)] = [
                    'name' => $fnName,
                    'fqcn' => $fqcn,
                    'namespace' => $nsName,
                    'file' => $fileName,
                    'line' => $st->getStartLine(),
                    'signature' => $fnSig,
                    'returnType' => $retType,
                    'docType' => $docRetType,
                    'params' => $fnParams,
                    'templateParams' => array_keys($fnTemplates),
                    'zeroArgs' => count($st->params) === 0,
                    'byRefParams' => $byRefParams,
                    'sig' => buildAstCallableSig('', $fqcn, $st->params),
                ];
                $sl = strtolower($fnName);
                if (!isset($workspaceFnByShort[$sl])) $workspaceFnByShort[$sl] = [];
                if (!in_array($fqcn, $workspaceFnByShort[$sl], true)) {
                    $workspaceFnByShort[$sl][] = $fqcn;
                }
                continue;
            }

            if ($st instanceof \\PhpParser\\Node\\Stmt\\Const_) {
                if ($isStub) continue;
                foreach ($st->consts as $constNode) {
                    $cName = $constNode->name->toString();
                    $cFqcn = $nsName !== '' ? $nsName . '\\\\' . $cName : $cName;
                    $workspaceConstants[strtolower($cFqcn)] = [
                        'name' => $cName,
                        'fqcn' => $cFqcn,
                        'namespace' => $nsName,
                        'file' => $fileName,
                        'line' => $st->getStartLine(),
                        'signature' => 'const ' . $cName,
                    ];
                }
                continue;
            }

            if (
                $st instanceof \\PhpParser\\Node\\Stmt\\Expression &&
                $st->expr instanceof \\PhpParser\\Node\\Expr\\FuncCall &&
                $st->expr->name instanceof \\PhpParser\\Node\\Name &&
                strtolower(ltrim($st->expr->name->toString(), '\\\\')) === 'define' &&
                !$st->expr->isFirstClassCallable() &&
                isset($st->expr->args[0]) &&
                $st->expr->args[0] instanceof \\PhpParser\\Node\\Arg &&
                $st->expr->args[0]->value instanceof \\PhpParser\\Node\\Scalar\\String_
            ) {
                if (!$isStub) {
                    $cFqcn = ltrim($st->expr->args[0]->value->value, '\\\\');
                    if ($cFqcn !== '') {
                        $cParts = explode('\\\\', $cFqcn);
                        $workspaceConstants[strtolower($cFqcn)] = [
                            'name' => end($cParts),
                            'fqcn' => $cFqcn,
                            'namespace' => str_contains($cFqcn, '\\\\') ? substr($cFqcn, 0, strrpos($cFqcn, '\\\\')) : '',
                            'file' => $fileName,
                            'line' => $st->getStartLine(),
                            'signature' => 'const ' . $cFqcn,
                        ];
                    }
                }
                continue;
            }

            if (
                !($st instanceof \\PhpParser\\Node\\Stmt\\Class_) &&
                !($st instanceof \\PhpParser\\Node\\Stmt\\Interface_) &&
                !($st instanceof \\PhpParser\\Node\\Stmt\\Trait_) &&
                !($st instanceof \\PhpParser\\Node\\Stmt\\Enum_)
            ) {
                continue;
            }

            if ($st->name === null) continue;
            $shortName = $st->name->toString();
            $fqcn = $nsName !== '' ? $nsName . '\\\\' . $shortName : $shortName;
            $lowerFqcn = strtolower($fqcn);
            $kind = $st instanceof \\PhpParser\\Node\\Stmt\\Interface_
                ? 'interface'
                : ($st instanceof \\PhpParser\\Node\\Stmt\\Trait_
                    ? 'trait'
                    : ($st instanceof \\PhpParser\\Node\\Stmt\\Enum_ ? 'enum' : 'class'));

            $heritageParts = [];
            if ($st instanceof \\PhpParser\\Node\\Stmt\\Class_) {
                if ($st->extends instanceof \\PhpParser\\Node\\Name) {
                    $heritageParts[] = 'extends ' . $st->extends->toString();
                }
                if (!empty($st->implements)) {
                    $heritageParts[] = 'implements ' . implode(', ', array_map(fn($i) => $i->toString(), $st->implements));
                }
            } elseif ($st instanceof \\PhpParser\\Node\\Stmt\\Interface_) {
                if (!empty($st->extends)) {
                    $heritageParts[] = 'extends ' . implode(', ', array_map(fn($e) => $e->toString(), $st->extends));
                }
            } elseif ($st instanceof \\PhpParser\\Node\\Stmt\\Enum_) {
                if (!empty($st->implements)) {
                    $heritageParts[] = 'implements ' . implode(', ', array_map(fn($i) => $i->toString(), $st->implements));
                }
            }
            $heritageSummary = !empty($heritageParts) ? implode(' ', $heritageParts) : null;
            $clsPrefix = $kind;
            if ($st instanceof \\PhpParser\\Node\\Stmt\\Class_) {
                $mods = [];
                if ($st->isAbstract()) $mods[] = 'abstract';
                if ($st->isFinal()) $mods[] = 'final';
                if (method_exists($st, 'isReadonly') && $st->isReadonly()) $mods[] = 'readonly';
                $mods[] = 'class';
                $clsPrefix = implode(' ', $mods);
            }
            $clsSignature = $clsPrefix . ' ' . $shortName . ($heritageSummary !== null ? ' ' . $heritageSummary : '');

            if (!$isStub) {
                $workspaceClasses[$lowerFqcn] = $fqcn;
                $sl = strtolower($shortName);
                if (!isset($workspaceByShort[$sl])) $workspaceByShort[$sl] = [];
                if (!in_array($fqcn, $workspaceByShort[$sl], true)) {
                    $workspaceByShort[$sl][] = $fqcn;
                }
            }

            if (!isset($classMeta[$lowerFqcn])) {
                $classMeta[$lowerFqcn] = [
                    'name' => $shortName,
                    'fqcn' => $fqcn,
                    'namespace' => $nsName,
                    'file' => $isStub ? '' : $fileName,
                    'line' => $st->getStartLine(),
                    'kind' => $kind,
                    'signature' => $clsSignature,
                    'heritageSummary' => $heritageSummary,
                    'isInterface' => $st instanceof \\PhpParser\\Node\\Stmt\\Interface_,
                    'isTrait' => $st instanceof \\PhpParser\\Node\\Stmt\\Trait_,
                    'isEnum' => $st instanceof \\PhpParser\\Node\\Stmt\\Enum_,
                    'isBackedEnum' => $st instanceof \\PhpParser\\Node\\Stmt\\Enum_ && $st->scalarType !== null,
                    'isReadonlyClass' => $st instanceof \\PhpParser\\Node\\Stmt\\Class_ && method_exists($st, 'isReadonly') && $st->isReadonly(),
                    'isAbstractClass' => $st instanceof \\PhpParser\\Node\\Stmt\\Class_ && $st->isAbstract(),
                    'isFinalClass' => $st instanceof \\PhpParser\\Node\\Stmt\\Class_ && $st->isFinal(),
                    'extendsClass' => null,
                    'interfaces' => [],
                    'abstractMethods' => [],
                    'concreteMethods' => [],
                    'traitAliases' => [],
                    'traitExcluded' => [],
                    'allowDynamicProps' => false,
                    'hasCall' => false,
                    'hasCallStatic' => false,
                    'hasGet' => false,
                    'hasSet' => false,
                    'templateParams' => [],
                    'templateDecls' => [],
                    'parents' => [],
                    'traits' => [],
                    'methods' => [],
                    'staticMethods' => [],
                    'methodParams' => [],
                    'methodTemplates' => [],
                    'methodByRef' => [],
                    'properties' => [],
                    'staticProperties' => [],
                    'methodVis' => [],
                    'staticMethodVis' => [],
                    'methodSig' => [],
                    'staticMethodSig' => [],
                    'propVis' => [],
                    'staticPropVis' => [],
                    'constVis' => [],
                    'methodDetails' => [],
                    'staticMethodDetails' => [],
                    'propertyDetails' => [],
                    'staticPropertyDetails' => [],
                    'constDetails' => [],
                    'caseDetails' => [],
                ];
            } elseif (!$isStub && ($classMeta[$lowerFqcn]['file'] ?? '') === '') {
                $classMeta[$lowerFqcn]['name'] = $shortName;
                $classMeta[$lowerFqcn]['namespace'] = $nsName;
                $classMeta[$lowerFqcn]['file'] = $fileName;
                $classMeta[$lowerFqcn]['line'] = $st->getStartLine();
                $classMeta[$lowerFqcn]['kind'] = $kind;
                $classMeta[$lowerFqcn]['signature'] = $clsSignature;
                $classMeta[$lowerFqcn]['heritageSummary'] = $heritageSummary;
                $classMeta[$lowerFqcn]['isReadonlyClass'] = $st instanceof \\PhpParser\\Node\\Stmt\\Class_ && method_exists($st, 'isReadonly') && $st->isReadonly();
            }

            $meta = &$classMeta[$lowerFqcn];

            foreach ($st->attrGroups as $ag) {
                foreach ($ag->attrs as $attr) {
                    $an = $attr->name->getAttribute('resolvedName');
                    $attrFqcn = strtolower($an instanceof \\PhpParser\\Node\\Name ? $an->toString() : $attr->name->toString());
                    if ($attrFqcn === 'allowdynamicproperties') {
                        $meta['allowDynamicProps'] = true;
                    }
                }
            }

            $parentFqcnForAlias = null;
            if ($st instanceof \\PhpParser\\Node\\Stmt\\Class_) {
                if ($st->extends instanceof \\PhpParser\\Node\\Name) {
                    $r = $st->extends->getAttribute('resolvedName');
                    $extOrig = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $st->extends->toString();
                    $extFq = strtolower($extOrig);
                    $meta['parents'][] = $extFq;
                    if (!$isStub) $meta['extendsClass'] = $extFq;
                    $parentFqcnForAlias = $extOrig;
                }
                foreach ($st->implements as $impl) {
                    $r = $impl->getAttribute('resolvedName');
                    $implFq = strtolower($r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $impl->toString());
                    $meta['parents'][] = $implFq;
                    if (!$isStub) $meta['interfaces'][] = $implFq;
                }
            } elseif ($st instanceof \\PhpParser\\Node\\Stmt\\Interface_) {
                foreach ($st->extends as $ext) {
                    $r = $ext->getAttribute('resolvedName');
                    $extFq = strtolower($r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $ext->toString());
                    $meta['parents'][] = $extFq;
                    if (!$isStub) $meta['interfaces'][] = $extFq;
                }
            } elseif ($st instanceof \\PhpParser\\Node\\Stmt\\Enum_) {
                foreach ($st->implements as $impl) {
                    $r = $impl->getAttribute('resolvedName');
                    $implFq = strtolower($r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $impl->toString());
                    $meta['parents'][] = $implFq;
                    if (!$isStub) $meta['interfaces'][] = $implFq;
                }
            }

            $classAliases = [];
            $classDoc = $st->getDocComment()?->getText() ?? '';
            if ($classDoc !== '') {
                $clsDocStart = $st->getDocComment()->getStartLine();
                $harvestedCls = harvestDocAliasesAndTemplates(
                    $classDoc,
                    $clsDocStart,
                    $docLexer,
                    $phpDocParser,
                    $nsCtx,
                    [
                        'file' => $fileName,
                        'scopeKind' => 'class',
                        'scopeStartLine' => $clsDocStart,
                        'scopeEndLine' => $st->getEndLine(),
                        'ownerFqcn' => $fqcn,
                        'ownerParent' => $parentFqcnForAlias,
                    ]
                );
                $classAliases = $harvestedCls['aliases'];
                foreach ($harvestedCls['serialized'] as $sa) $workspaceTypeAliases[] = $sa;

                try {
                    $cDocNode = $phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($classDoc)));
                    foreach ($cDocNode->getTags() as $t) {
                        if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TemplateTagValueNode) {
                            if (!in_array($t->value->name, $meta['templateParams'], true)) {
                                $meta['templateParams'][] = $t->value->name;
                                $decl = $t->value->name . ($t->value->bound !== null ? ' of ' . (string) $t->value->bound : '');
                                $meta['templateDecls'][] = $decl;
                            }
                        }
                    }
                    $classTemplates = array_fill_keys($meta['templateParams'], true);
                    foreach ($cDocNode->getTags() as $t) {
                        if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\PropertyTagValueNode) {
                            $pName = ltrim($t->value->propertyName, '$');
                            $pType = resolveDocTypeString((string) $t->value->type, $nsCtx, $classTemplates, $classAliases);
                            $meta['properties'][$pName] = $pType ?: null;
                            $rawPType = (string) $t->value->type;
                            $isReadOnlyTag = $t->name === '@property-read' || $t->name === '@phpstan-property-read' || $t->name === '@psalm-property-read';
                            $docSetVis = $isReadOnlyTag ? 'private' : 'public';
                            $meta['propVis'][$pName] = [
                                'visibility' => 'public',
                                'setVisibility' => $docSetVis,
                                'isReadonly' => $isReadOnlyTag,
                                'owner' => $fqcn,
                            ];
                            $meta['propertyDetails'][$pName] = [
                                'name' => $pName,
                                'file' => $fileName,
                                'line' => $st->getStartLine(),
                                'isStatic' => false,
                                'visibility' => 'public',
                                'setVisibility' => $docSetVis,
                                'isReadonly' => $isReadOnlyTag,
                                'signature' => $t->name . ' ' . $rawPType . ' $' . $pName,
                                'rawType' => $pType ?: $rawPType,
                                'docType' => $pType ?: $rawPType,
                            ];
                        } elseif ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\MethodTagValueNode) {
                            $mName = $t->value->methodName;
                            $mLower = strtolower($mName);
                            $mRet = $t->value->returnType ? resolveDocTypeString((string) $t->value->returnType, $nsCtx, $classTemplates, $classAliases) : null;
                            if ($t->value->isStatic) {
                                $meta['staticMethods'][$mLower] = $mRet;
                                $meta['staticMethodVis'][$mLower] = ['visibility' => 'public', 'owner' => $fqcn];
                            } else {
                                $meta['methods'][$mLower] = $mRet;
                                $meta['methodVis'][$mLower] = ['visibility' => 'public', 'owner' => $fqcn];
                            }
                            $mParams = [];
                            $sigParams = [];
                            foreach ($t->value->parameters as $mp) {
                                $mpName = ltrim($mp->parameterName, '$');
                                $mpType = $mp->type ? resolveDocTypeString((string) $mp->type, $nsCtx, $classTemplates, $classAliases) : null;
                                $mParams[] = ['name' => $mpName, 'type' => $mpType];
                                $sigParams[] = ($mp->type ? (string) $mp->type . ' ' : '') . '$' . $mpName;
                            }
                            $mEntry = [
                                'name' => $mName,
                                'file' => $fileName,
                                'line' => $st->getStartLine(),
                                'isStatic' => $t->value->isStatic,
                                'visibility' => 'public',
                                'signature' => '@method ' . ($t->value->isStatic ? 'static ' : '') . ($t->value->returnType ? (string) $t->value->returnType . ' ' : '') . $mName . '(' . implode(', ', $sigParams) . ')',
                                'zeroArgs' => count($mParams) === 0,
                                'returnType' => $mRet,
                                'docType' => $mRet,
                                'params' => $mParams,
                                'templateParams' => [],
                            ];
                            if ($t->value->isStatic) {
                                $meta['staticMethodDetails'][$mName] = $mEntry;
                            } else {
                                $meta['methodDetails'][$mName] = $mEntry;
                            }
                        }
                    }
                } catch (\\Throwable $e) {
                }
            }

            $classTemplates = array_fill_keys($meta['templateParams'], true);

            foreach ($st->stmts as $member) {
                if ($member instanceof \\PhpParser\\Node\\Stmt\\TraitUse) {
                    foreach ($member->traits as $tr) {
                        $r = $tr->getAttribute('resolvedName');
                        $meta['traits'][] = strtolower($r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $tr->toString());
                    }
                    foreach ($member->adaptations as $adapt) {
                        if ($adapt instanceof \\PhpParser\\Node\\Stmt\\TraitUseAdaptation\\Alias && $adapt->newName !== null) {
                            $meta['methods'][strtolower($adapt->newName->toString())] = null;
                            if (!$isStub) {
                                $tRef = null;
                                if ($adapt->trait instanceof \\PhpParser\\Node\\Name) {
                                    $tr = $adapt->trait->getAttribute('resolvedName');
                                    $tRef = strtolower($tr instanceof \\PhpParser\\Node\\Name ? $tr->toString() : $adapt->trait->toString());
                                }
                                $meta['traitAliases'][] = [
                                    'trait' => $tRef,
                                    'method' => strtolower($adapt->method->toString()),
                                    'newName' => strtolower($adapt->newName->toString()),
                                ];
                            }
                        } elseif (!$isStub && $adapt instanceof \\PhpParser\\Node\\Stmt\\TraitUseAdaptation\\Precedence) {
                            $mLower = strtolower($adapt->method->toString());
                            foreach ($adapt->insteadof as $exTr) {
                                $er = $exTr->getAttribute('resolvedName');
                                $exKey = strtolower($er instanceof \\PhpParser\\Node\\Name ? $er->toString() : $exTr->toString());
                                $meta['traitExcluded'][$exKey][$mLower] = true;
                            }
                        }
                    }
                } elseif ($member instanceof \\PhpParser\\Node\\Stmt\\ClassConst) {
                    $cType = formatAstTypeNode($member->type);
                    $cVis = extractMemberVisibility($member);
                    foreach ($member->consts as $constItem) {
                        $cName = $constItem->name->toString();
                        $meta['constVis'][$cName] = ['visibility' => $cVis, 'owner' => $fqcn];
                        $meta['constDetails'][$cName] = [
                            'name' => $cName,
                            'file' => $fileName,
                            'line' => $member->getStartLine(),
                            'kind' => 'constant',
                            'visibility' => $cVis,
                            'signature' => $cVis . ' const ' . ($cType !== null ? $cType . ' ' : '') . $cName,
                        ];
                    }
                } elseif (class_exists(\\PhpParser\\Node\\Stmt\\EnumCase::class) && $member instanceof \\PhpParser\\Node\\Stmt\\EnumCase) {
                    $ecName = $member->name->toString();
                    $meta['constVis'][$ecName] = ['visibility' => 'public', 'owner' => $fqcn];
                    $meta['caseDetails'][$ecName] = [
                        'name' => $ecName,
                        'file' => $fileName,
                        'line' => $member->getStartLine(),
                        'kind' => 'case',
                        'visibility' => 'public',
                        'signature' => 'case ' . $ecName,
                    ];
                } elseif ($member instanceof \\PhpParser\\Node\\Stmt\\Property) {
                    $propType = extractNativeTypeStr($member->type);
                    $natPropStr = formatAstTypeNode($member->type);
                    $docPropStr = null;
                    $pDoc = $member->getDocComment()?->getText() ?? '';
                    if ($pDoc !== '') {
                        try {
                            $pDocNode = $phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($pDoc)));
                            foreach ($pDocNode->getTags() as $t) {
                                if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\VarTagValueNode) {
                                    $dt = resolveDocTypeString((string) $t->value->type, $nsCtx, $classTemplates, $classAliases);
                                    if ($dt !== '') {
                                        $propType = $dt;
                                        $docPropStr = $dt;
                                    }
                                    break;
                                }
                            }
                        } catch (\\Throwable $e) {
                        }
                    }
                    $pVisInfo = extractPropertyVisibilities($member, (bool) ($meta['isReadonlyClass'] ?? false));
                    $vis = $pVisInfo['visibility'];
                    $setVis = $pVisInfo['setVisibility'];
                    $isRo = $pVisInfo['isReadonly'];
                    $mods = [$vis];
                    if ($setVis !== $vis && !$isRo) $mods[] = $setVis . '(set)';
                    if ($member->isStatic()) $mods[] = 'static';
                    if ($isRo) $mods[] = 'readonly';
                    if ($natPropStr !== null) $mods[] = $natPropStr;
                    foreach ($member->props as $propItem) {
                        $pName = $propItem->name->toString();
                        $pEntry = [
                            'name' => $pName,
                            'file' => $fileName,
                            'line' => $member->getStartLine(),
                            'isStatic' => $member->isStatic(),
                            'visibility' => $vis,
                            'setVisibility' => $setVis,
                            'isReadonly' => $isRo,
                            'signature' => implode(' ', $mods) . ' $' . $pName,
                            'rawType' => $propType,
                            'docType' => $docPropStr,
                        ];
                        $visMeta = [
                            'visibility' => $vis,
                            'setVisibility' => $setVis,
                            'isReadonly' => $isRo,
                            'owner' => $fqcn,
                        ];
                        if ($member->isStatic()) {
                            $meta['staticProperties'][$pName] = $propType;
                            $meta['staticPropertyDetails'][$pName] = $pEntry;
                            $meta['staticPropVis'][$pName] = $visMeta;
                        } else {
                            $meta['properties'][$pName] = $propType;
                            $meta['propertyDetails'][$pName] = $pEntry;
                            $meta['propVis'][$pName] = $visMeta;
                        }
                    }
                } elseif ($member instanceof \\PhpParser\\Node\\Stmt\\ClassMethod) {
                    $mName = $member->name->toString();
                    $mLower = strtolower($mName);
                    if ($mLower === '__call') $meta['hasCall'] = true;
                    elseif ($mLower === '__callstatic') $meta['hasCallStatic'] = true;
                    elseif ($mLower === '__get') $meta['hasGet'] = true;
                    elseif ($mLower === '__set') $meta['hasSet'] = true;

                    if (!$isStub) {
                        $isAbstractMethod = ($st instanceof \\PhpParser\\Node\\Stmt\\Interface_)
                            || $member->isAbstract()
                            || $member->stmts === null;

                        if ($isAbstractMethod) {
                            $meta['abstractMethods'][$mLower] = $shortName . '::' . $mName;
                        } else {
                            $meta['concreteMethods'][$mLower] = true;
                        }
                    }

                    $retType = extractNativeTypeStr($member->returnType);
                    $docRetType = null;
                    $paramDocTypes = [];
                    $methodTemplates = [];
                    $methodAliases = $classAliases;
                    $mDoc = $member->getDocComment()?->getText() ?? '';
                    if ($mDoc !== '') {
                        $mDocStart = $member->getDocComment()->getStartLine();
                        $harvestedM = harvestDocAliasesAndTemplates(
                            $mDoc,
                            $mDocStart,
                            $docLexer,
                            $phpDocParser,
                            $nsCtx,
                            [
                                'file' => $fileName,
                                'scopeKind' => 'method',
                                'scopeStartLine' => $mDocStart,
                                'scopeEndLine' => $member->getEndLine(),
                                'ownerFqcn' => $fqcn,
                                'ownerParent' => $parentFqcnForAlias,
                                'ownerMethod' => $mName,
                                'inheritedAliases' => $classAliases,
                                'inheritedTemplates' => $classTemplates,
                            ]
                        );
                        $methodAliases = $classAliases + $harvestedM['aliases'];
                        foreach ($harvestedM['serialized'] as $sa) $workspaceTypeAliases[] = $sa;
                        try {
                            $mDocNode = $phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($mDoc)));
                            foreach ($mDocNode->getTags() as $t) {
                                if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TemplateTagValueNode) {
                                    $methodTemplates[$t->value->name] = true;
                                }
                            }
                            $combinedTemplates = $classTemplates + $methodTemplates;
                            foreach ($mDocNode->getTags() as $t) {
                                if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ReturnTagValueNode) {
                                    $rt = resolveDocTypeString((string) $t->value->type, $nsCtx, $combinedTemplates, $methodAliases);
                                    if ($rt !== '') {
                                        $retType = $rt;
                                        $docRetType = $rt;
                                    }
                                } elseif ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ParamTagValueNode) {
                                    $pn = ltrim($t->value->parameterName, '$');
                                    $pt = resolveDocTypeString((string) $t->value->type, $nsCtx, $combinedTemplates, $methodAliases);
                                    if ($pn !== '' && $pt !== '') {
                                        $prio = str_starts_with($t->name, '@phpstan-') ? 3 : (str_starts_with($t->name, '@psalm-') ? 2 : 1);
                                        if (!isset($paramDocTypes[$pn]) || $prio >= $paramDocTypes[$pn]['prio']) {
                                            $paramDocTypes[$pn] = ['type' => $pt, 'prio' => $prio];
                                        }
                                    }
                                }
                            }
                        } catch (\\Throwable $e) {
                        }
                    }

                    if ($member->isStatic()) {
                        $meta['staticMethods'][$mLower] = $retType;
                    } else {
                        $meta['methods'][$mLower] = $retType;
                    }

                    $methodParamList = [];
                    $sigParams = [];
                    foreach ($member->params as $pi => $mp) {
                        if ($mp->byRef) {
                            $meta['methodByRef'][$mLower][$pi] = true;
                        }
                        if ($mp->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($mp->var->name)) {
                            $pName = $mp->var->name;
                            $natParamStr = formatAstTypeNode($mp->type);
                            $docPropType = $paramDocTypes[$pName]['type'] ?? null;
                            if ($mp->flags !== 0) {
                                $pDoc = $mp->getDocComment()?->getText() ?? '';
                                if ($pDoc !== '') {
                                    try {
                                        $pDocNode = $phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($pDoc)));
                                        foreach ($pDocNode->getTags() as $ptag) {
                                            if ($ptag->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\VarTagValueNode) {
                                                $vt = resolveDocTypeString((string) $ptag->value->type, $nsCtx, $classTemplates, $methodAliases);
                                                if ($vt !== '') {
                                                    $docPropType = $vt;
                                                    break;
                                                }
                                            }
                                        }
                                    } catch (\\Throwable $e) {
                                    }
                                }
                            }
                            $pType = $docPropType ?? extractNativeTypeStr($mp->type);
                            $methodParamList[$pi] = ['name' => $pName, 'type' => $pType];
                            $sigParams[] = ($natParamStr !== null ? $natParamStr . ' ' : '') . ($mp->byRef ? '&' : '') . ($mp->variadic ? '...' : '') . '$' . $pName;
                            if ($mLower === '__construct' && $mp->flags !== 0) {
                                $pVisInfo = extractPropertyVisibilities($mp->flags, (bool) ($meta['isReadonlyClass'] ?? false));
                                $meta['properties'][$pName] = $pType;
                                $meta['propVis'][$pName] = [
                                    'visibility' => $pVisInfo['visibility'],
                                    'setVisibility' => $pVisInfo['setVisibility'],
                                    'isReadonly' => $pVisInfo['isReadonly'],
                                    'owner' => $fqcn,
                                ];
                                $meta['propertyDetails'][$pName] = [
                                    'name' => $pName,
                                    'file' => $fileName,
                                    'line' => $mp->getStartLine(),
                                    'isStatic' => false,
                                    'visibility' => $pVisInfo['visibility'],
                                    'setVisibility' => $pVisInfo['setVisibility'],
                                    'isReadonly' => $pVisInfo['isReadonly'],
                                    'signature' => trim(($natParamStr !== null ? $natParamStr . ' ' : '') . '$' . $pName),
                                    'rawType' => $pType,
                                    'docType' => $docPropType,
                                ];
                            }
                        }
                    }
                    $meta['methodParams'][$mLower] = $methodParamList;
                    $mTmplKeys = !empty($methodTemplates) ? array_keys($methodTemplates) : [];
                    if (!empty($mTmplKeys)) {
                        $meta['methodTemplates'][$mLower] = $mTmplKeys;
                    }

                    $vis = extractMemberVisibility($member);
                    $mMods = [$vis];
                    if ($member->isStatic()) $mMods[] = 'static';
                    if ($member->isAbstract()) $mMods[] = 'abstract';
                    if ($member->isFinal()) $mMods[] = 'final';
                    $natRetStr = formatAstTypeNode($member->returnType);
                    $mSig = implode(' ', $mMods) . ' function ' . ($member->byRef ? '&' : '') . $mName . '(' . implode(', ', $sigParams) . ')' . ($natRetStr !== null ? ': ' . $natRetStr : '');

                    $mDetailEntry = [
                        'name' => $mName,
                        'file' => $fileName,
                        'line' => $member->getStartLine(),
                        'isStatic' => $member->isStatic(),
                        'visibility' => $vis,
                        'signature' => $mSig,
                        'zeroArgs' => count($member->params) === 0,
                        'returnType' => $retType,
                        'docType' => $docRetType,
                        'params' => array_values($methodParamList),
                        'templateParams' => $mTmplKeys,
                    ];
                    $mCallSig = buildAstCallableSig($fqcn, $mName, $member->params);
                    if ($member->isStatic()) {
                        $meta['staticMethodDetails'][$mName] = $mDetailEntry;
                        $meta['staticMethodVis'][$mLower] = ['visibility' => $vis, 'owner' => $fqcn];
                        if (!$isStub || !isset($meta['staticMethodSig'][$mLower])) {
                            $meta['staticMethodSig'][$mLower] = $mCallSig;
                        }
                    } else {
                        $meta['methodDetails'][$mName] = $mDetailEntry;
                        $meta['methodVis'][$mLower] = ['visibility' => $vis, 'owner' => $fqcn];
                        if (!$isStub || !isset($meta['methodSig'][$mLower])) {
                            $meta['methodSig'][$mLower] = $mCallSig;
                        }
                    }
                }
            }
            unset($meta);
        }
    };

    $hasNs = false;
    foreach ($ast as $top) {
        if ($top instanceof \\PhpParser\\Node\\Stmt\\Namespace_) {
            $hasNs = true;
            $processStmts($top->stmts, $top->name ? $top->name->toString() : '');
        }
    }
    if (!$hasNs) {
        $processStmts($ast, '');
    }
}

function collectClassCapabilities(string $fqcn, array $classMeta): array {
    $lower = strtolower(ltrim($fqcn, '\\\\'));
    $result = [
        'known' => false,
        'hasUnknownParent' => false,
        'skipInstanceMethods' => false,
        'skipStaticMethods' => false,
        'skipProperties' => false,
        'hasGet' => false,
        'hasSet' => false,
        'methods' => [],
        'staticMethods' => [],
        'methodParams' => [],
        'methodTemplates' => [],
        'properties' => [],
        'staticProperties' => [],
        'templateParams' => [],
        'methodVis' => [],
        'staticMethodVis' => [],
        'methodSig' => [],
        'staticMethodSig' => [],
        'propVis' => [],
        'staticPropVis' => [],
        'constVis' => [],
    ];

    if ($lower === '' || $lower === 'stdclass' || $lower === 'traversable' || $lower === 'object' || $lower === 'mixed') {
        $result['skipInstanceMethods'] = true;
        $result['skipStaticMethods'] = true;
        $result['skipProperties'] = true;
        return $result;
    }

    $visited = [];
    $queue = [$lower];

    while (!empty($queue)) {
        $cur = array_shift($queue);
        if (isset($visited[$cur])) continue;
        $visited[$cur] = true;

        if ($cur === 'stdclass' || $cur === 'traversable') {
            $result['skipInstanceMethods'] = true;
            $result['skipProperties'] = true;
            continue;
        }

        if (isset($classMeta[$cur])) {
            $result['known'] = true;
            $m = $classMeta[$cur];
            if (empty($result['templateParams']) && !empty($m['templateParams'])) {
                $result['templateParams'] = $m['templateParams'];
            }
            if ($m['hasCall']) $result['skipInstanceMethods'] = true;
            if ($m['hasCallStatic']) $result['skipStaticMethods'] = true;
            if ($m['hasGet']) $result['hasGet'] = true;
            if ($m['hasSet']) $result['hasSet'] = true;
            if ($m['hasGet'] || $m['hasSet'] || $m['allowDynamicProps']) $result['skipProperties'] = true;
            if ($m['isEnum']) {
                $result['properties']['name'] = 'string';
                if (!array_key_exists('name', $result['propVis'])) {
                    $result['propVis']['name'] = ['visibility' => 'public', 'setVisibility' => 'private', 'isReadonly' => true, 'owner' => $m['fqcn']];
                }
                if ($m['isBackedEnum']) {
                    $result['properties']['value'] = 'string';
                    if (!array_key_exists('value', $result['propVis'])) {
                        $result['propVis']['value'] = ['visibility' => 'public', 'setVisibility' => 'private', 'isReadonly' => true, 'owner' => $m['fqcn']];
                    }
                }
            }
            foreach ($m['methods'] as $k => $v) {
                if (!array_key_exists($k, $result['methods'])) $result['methods'][$k] = $v;
            }
            foreach ($m['staticMethods'] as $k => $v) {
                if (!array_key_exists($k, $result['staticMethods'])) $result['staticMethods'][$k] = $v;
            }
            foreach ($m['methodParams'] as $k => $v) {
                if (!array_key_exists($k, $result['methodParams'])) $result['methodParams'][$k] = $v;
            }
            foreach ($m['methodTemplates'] as $k => $v) {
                if (!array_key_exists($k, $result['methodTemplates'])) $result['methodTemplates'][$k] = $v;
            }
            foreach ($m['properties'] as $k => $v) {
                if (!array_key_exists($k, $result['properties'])) $result['properties'][$k] = $v;
            }
            foreach ($m['staticProperties'] as $k => $v) {
                if (!array_key_exists($k, $result['staticProperties'])) $result['staticProperties'][$k] = $v;
            }
            foreach ($m['methodVis'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['methodVis'])) $result['methodVis'][$k] = $v;
            }
            foreach ($m['staticMethodVis'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['staticMethodVis'])) $result['staticMethodVis'][$k] = $v;
            }
            foreach ($m['methodSig'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['methodSig'])) $result['methodSig'][$k] = $v;
            }
            foreach ($m['staticMethodSig'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['staticMethodSig'])) $result['staticMethodSig'][$k] = $v;
            }
            foreach ($m['propVis'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['propVis'])) $result['propVis'][$k] = $v;
            }
            foreach ($m['staticPropVis'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['staticPropVis'])) $result['staticPropVis'][$k] = $v;
            }
            foreach ($m['constVis'] ?? [] as $k => $v) {
                if (!array_key_exists($k, $result['constVis'])) $result['constVis'][$k] = $v;
            }
            foreach (array_merge($m['parents'], $m['traits']) as $parent) {
                if (!isset($visited[$parent])) $queue[] = $parent;
            }
        } else {
            $autoload = str_starts_with($cur, 'typephp\\\\');
            if (class_exists($cur, $autoload) || interface_exists($cur, $autoload) || trait_exists($cur, $autoload) || enum_exists($cur, $autoload)) {
                $result['known'] = true;
                try {
                    $rc = new \\ReflectionClass($cur);
                    if ($rc->hasMethod('__call')) $result['skipInstanceMethods'] = true;
                    if ($rc->hasMethod('__callStatic')) $result['skipStaticMethods'] = true;
                    if ($rc->hasMethod('__get')) $result['hasGet'] = true;
                    if ($rc->hasMethod('__set')) $result['hasSet'] = true;
                    if ($rc->hasMethod('__get') || $rc->hasMethod('__set') || !empty($rc->getAttributes(\\AllowDynamicProperties::class))) {
                        $result['skipProperties'] = true;
                    }
                    foreach ($rc->getMethods() as $rm) {
                        $ml = strtolower($rm->getName());
                        $rt = null;
                        $rType = $rm->getReturnType();
                        if ($rType instanceof \\ReflectionNamedType && !$rType->isBuiltin()) {
                            $rt = $rType->getName();
                        } elseif ($rType instanceof \\ReflectionUnionType) {
                            $clsTypes = [];
                            foreach ($rType->getTypes() as $ut) {
                                if ($ut instanceof \\ReflectionNamedType && !$ut->isBuiltin()) {
                                    $clsTypes[] = $ut->getName();
                                }
                            }
                            if (count($clsTypes) === 1) $rt = $clsTypes[0];
                        }
                        $rVis = $rm->isPrivate() ? 'private' : ($rm->isProtected() ? 'protected' : 'public');
                        $rOwner = $rm->getDeclaringClass()->getName();
                        $rSig = buildReflectionCallableSig($rc->getName(), $rm->getName(), $rm);
                        if ($rm->isStatic()) {
                            if (!array_key_exists($ml, $result['staticMethods'])) $result['staticMethods'][$ml] = $rt;
                            if (!array_key_exists($ml, $result['staticMethodVis'])) $result['staticMethodVis'][$ml] = ['visibility' => $rVis, 'owner' => $rOwner];
                            if (!array_key_exists($ml, $result['staticMethodSig'])) $result['staticMethodSig'][$ml] = $rSig;
                        } else {
                            if (!array_key_exists($ml, $result['methods'])) $result['methods'][$ml] = $rt;
                            if (!array_key_exists($ml, $result['methodVis'])) $result['methodVis'][$ml] = ['visibility' => $rVis, 'owner' => $rOwner];
                            if (!array_key_exists($ml, $result['methodSig'])) $result['methodSig'][$ml] = $rSig;
                        }
                    }
                    foreach ($rc->getProperties() as $rp) {
                        $pn = $rp->getName();
                        $pt = null;
                        $pType = $rp->getType();
                        if ($pType instanceof \\ReflectionNamedType && !$pType->isBuiltin()) {
                            $pt = $pType->getName();
                        }
                        $pVis = $rp->isPrivate() ? 'private' : ($rp->isProtected() ? 'protected' : 'public');
                        $isRo = method_exists($rp, 'isReadOnly') && $rp->isReadOnly();
                        $pSetVis = (method_exists($rp, 'isPrivateSet') && $rp->isPrivateSet())
                            ? 'private'
                            : ((method_exists($rp, 'isProtectedSet') && $rp->isProtectedSet())
                                ? 'protected'
                                : ($isRo ? ($pVis === 'public' ? 'protected' : $pVis) : $pVis));
                        $pOwner = $rp->getDeclaringClass()->getName();
                        $pVisEntry = ['visibility' => $pVis, 'setVisibility' => $pSetVis, 'isReadonly' => $isRo, 'owner' => $pOwner];
                        if ($rp->isStatic()) {
                            if (!array_key_exists($pn, $result['staticProperties'])) $result['staticProperties'][$pn] = $pt;
                            if (!array_key_exists($pn, $result['staticPropVis'])) $result['staticPropVis'][$pn] = $pVisEntry;
                        } else {
                            if (!array_key_exists($pn, $result['properties'])) $result['properties'][$pn] = $pt;
                            if (!array_key_exists($pn, $result['propVis'])) $result['propVis'][$pn] = $pVisEntry;
                        }
                    }
                    foreach ($rc->getReflectionConstants() as $rcConst) {
                        $cn = $rcConst->getName();
                        $cVis = $rcConst->isPrivate() ? 'private' : ($rcConst->isProtected() ? 'protected' : 'public');
                        $cOwner = $rcConst->getDeclaringClass()->getName();
                        if (!array_key_exists($cn, $result['constVis'])) {
                            $result['constVis'][$cn] = ['visibility' => $cVis, 'owner' => $cOwner];
                        }
                    }
                } catch (\\Throwable $e) {
                }
            } else {
                $result['hasUnknownParent'] = true;
            }
        }
    }

    return $result;
}

function collectTraitMethodsRecursive(
    string $traitLower,
    array $excludedByTrait,
    array $classMeta,
    array &$visitedTraits,
    array &$concreteOut,
    array &$abstractOut,
    bool &$hasUnknown
): void {
    if (isset($visitedTraits[$traitLower])) return;
    $visitedTraits[$traitLower] = true;

    if (isset($classMeta[$traitLower])) {
        $tm = $classMeta[$traitLower];
        $nestedExcluded = $tm['traitExcluded'] ?? [];
        foreach ($tm['traits'] ?? [] as $subTrait) {
            collectTraitMethodsRecursive($subTrait, $nestedExcluded, $classMeta, $visitedTraits, $concreteOut, $abstractOut, $hasUnknown);
        }
        $localConcrete = [];
        foreach ($tm['concreteMethods'] ?? [] as $mLower => $_) {
            $localConcrete[$mLower] = true;
            if (!isset($excludedByTrait[$traitLower][$mLower])) {
                $concreteOut[$mLower] = true;
            }
        }
        foreach ($tm['traitAliases'] ?? [] as $al) {
            $srcTrait = $al['trait'];
            $srcMethod = $al['method'];
            $newName = $al['newName'];
            if (
                ($srcTrait === null && isset($localConcrete[$srcMethod])) ||
                ($srcTrait !== null && isset($classMeta[$srcTrait]['concreteMethods'][$srcMethod]))
            ) {
                $concreteOut[$newName] = true;
            }
        }
        foreach ($tm['abstractMethods'] ?? [] as $mLower => $label) {
            if (!isset($excludedByTrait[$traitLower][$mLower]) && !isset($abstractOut[$mLower])) {
                $abstractOut[$mLower] = $label;
            }
        }
        return;
    }

    $autoload = str_starts_with($traitLower, 'typephp\\\\');
    if (trait_exists($traitLower, $autoload)) {
        try {
            $rt = new \\ReflectionClass($traitLower);
            foreach ($rt->getTraitNames() as $sub) {
                collectTraitMethodsRecursive(strtolower($sub), [], $classMeta, $visitedTraits, $concreteOut, $abstractOut, $hasUnknown);
            }
            foreach ($rt->getMethods() as $rm) {
                $ml = strtolower($rm->getName());
                if ($rm->isAbstract()) {
                    if (!isset($abstractOut[$ml])) {
                        $abstractOut[$ml] = $rt->getShortName() . '::' . $rm->getName();
                    }
                } else {
                    $concreteOut[$ml] = true;
                }
            }
        } catch (\\Throwable $e) {
            $hasUnknown = true;
        }
        return;
    }

    $hasUnknown = true;
}

function findMissingAbstractMethods(string $fqcn, array $classMeta): array {
    $lower = strtolower(ltrim($fqcn, '\\\\'));
    $m = $classMeta[$lower] ?? null;
    if ($m === null) return [];

    // Interfaces, traits, and abstract classes are allowed to defer abstract methods
    if (!empty($m['isInterface']) || !empty($m['isTrait']) || !empty($m['isAbstractClass'])) {
        return [];
    }

    $concrete = [];
    $required = [];
    $ifaceQueue = [];
    $visitedClasses = [];
    $visitedTraits = [];
    $hasUnknownBase = false;

    $cur = $lower;
    while ($cur !== null && $cur !== '' && !isset($visitedClasses[$cur])) {
        $visitedClasses[$cur] = true;

        if (isset($classMeta[$cur])) {
            $cm = $classMeta[$cur];
            foreach ($cm['concreteMethods'] ?? [] as $ml => $_) {
                $concrete[$ml] = true;
            }
            $excluded = $cm['traitExcluded'] ?? [];
            foreach ($cm['traits'] ?? [] as $tr) {
                collectTraitMethodsRecursive($tr, $excluded, $classMeta, $visitedTraits, $concrete, $required, $hasUnknownBase);
            }
            foreach ($cm['traitAliases'] ?? [] as $al) {
                $srcTrait = $al['trait'];
                $srcMethod = $al['method'];
                $newName = $al['newName'];
                if ($srcTrait !== null && isset($classMeta[$srcTrait]['concreteMethods'][$srcMethod])) {
                    $concrete[$newName] = true;
                } elseif ($srcTrait === null) {
                    foreach ($cm['traits'] ?? [] as $tr) {
                        if (isset($classMeta[$tr]['concreteMethods'][$srcMethod])) {
                            $concrete[$newName] = true;
                            break;
                        }
                    }
                }
            }
            foreach ($cm['abstractMethods'] ?? [] as $ml => $label) {
                if (!isset($required[$ml])) {
                    $required[$ml] = $label;
                }
            }
            foreach ($cm['interfaces'] ?? [] as $iface) {
                $ifaceQueue[] = $iface;
            }
            $cur = $cm['extendsClass'] ?? null;
        } else {
            $autoload = str_starts_with($cur, 'typephp\\\\');
            if (class_exists($cur, $autoload)) {
                try {
                    $rc = new \\ReflectionClass($cur);
                    foreach ($rc->getMethods() as $rm) {
                        $ml = strtolower($rm->getName());
                        if ($rm->isAbstract()) {
                            if (!isset($required[$ml])) {
                                $required[$ml] = $rm->getDeclaringClass()->getShortName() . '::' . $rm->getName();
                            }
                        } else {
                            $concrete[$ml] = true;
                        }
                    }
                    foreach ($rc->getInterfaceNames() as $iface) {
                        $ifaceQueue[] = strtolower($iface);
                    }
                    $parent = $rc->getParentClass();
                    $cur = $parent ? strtolower($parent->getName()) : null;
                } catch (\\Throwable $e) {
                    $hasUnknownBase = true;
                    break;
                }
            } else {
                $hasUnknownBase = true;
                break;
            }
        }
    }

    if ($hasUnknownBase) {
        return [];
    }

    $visitedIfaces = [];
    while (!empty($ifaceQueue)) {
        $iface = array_shift($ifaceQueue);
        if (isset($visitedIfaces[$iface]) || $iface === 'unitenum' || $iface === 'backedenum') {
            continue;
        }
        $visitedIfaces[$iface] = true;

        if (isset($classMeta[$iface])) {
            $im = $classMeta[$iface];
            foreach ($im['abstractMethods'] ?? [] as $ml => $label) {
                if (!isset($required[$ml])) {
                    $required[$ml] = $label;
                }
            }
            foreach ($im['interfaces'] ?? [] as $parentIface) {
                $ifaceQueue[] = $parentIface;
            }
        } else {
            $autoload = str_starts_with($iface, 'typephp\\\\');
            if (interface_exists($iface, $autoload)) {
                try {
                    $ri = new \\ReflectionClass($iface);
                    foreach ($ri->getMethods() as $rm) {
                        $ml = strtolower($rm->getName());
                        if (!isset($required[$ml])) {
                            $required[$ml] = $ri->getShortName() . '::' . $rm->getName();
                        }
                    }
                    foreach ($ri->getInterfaceNames() as $parentIface) {
                        $ifaceQueue[] = strtolower($parentIface);
                    }
                } catch (\\Throwable $e) {
                }
            }
        }
    }

    $missing = [];
    foreach ($required as $ml => $label) {
        if (!isset($concrete[$ml])) {
            $missing[] = $label;
        }
    }

    return $missing;
}

$payload = ['activeFile' => 'index.php', 'code' => '', 'files' => []];
if (file_exists('/workspace/lint_payload.json')) {
    $rawPayload = file_get_contents('/workspace/lint_payload.json');
    if ($rawPayload !== false) {
        $decoded = json_decode($rawPayload, true);
        if (is_array($decoded)) {
            $payload = $decoded;
        }
    }
}

$activeFile = (string) ($payload['activeFile'] ?? 'index.php');
$source = (string) ($payload['code'] ?? '');
$allFiles = is_array($payload['files'] ?? null) ? $payload['files'] : [];

if (trim($source) === '') {
    echo '[]';
    exit(0);
}

$source = str_replace(["\\r\\n", "\\r"], "\\n", $source);
$originalSource = $source;
$originalTotalUtf16 = utf8ToUtf16Len($originalSource);
$totalUtf16 = $originalTotalUtf16;
$isStubFile = str_ends_with($activeFile, '.stub') || str_ends_with($activeFile, '.stub.php');
$diagnostics = []; // <-- MUST come BEFORE $activeIsTphp appends errors!

$activeIsTphp = str_ends_with(strtolower($activeFile), '.tphp');
$activeSourceMap = null;
$hasTphpSyntaxError = false;
$prefixedOpenBuffers = [];
foreach ($allFiles as $fName => $fContent) {
    if (is_string($fContent)) {
        $prefixedOpenBuffers['/workspace/files/' . ltrim(str_replace('\\\\', '/', $fName), '/')] = str_replace(["\\r\\n", "\\r"], "\\n", $fContent);
    }
}
$absActiveFile = '/workspace/files/' . ltrim(str_replace('\\\\', '/', $activeFile), '/');
$prefixedOpenBuffers[$absActiveFile] = $originalSource;

if (class_exists(\\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::class)) {
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::reset();
    \\TypePHP\\Lang\\Internal\\Transpiler\\HierarchySymbolScanner::reset();
    \\TypePHP\\Lang\\Internal\\Lsp\\GenericArityChecker::reset();
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::setProjectRoot('/workspace/files');
    \\TypePHP\\Lang\\Internal\\Autoload\\TphpAutoloader::addClassMapPath('/workspace/files');
}

if ($activeIsTphp && class_exists(\\TypePHP\\Lang\\Lang::class)) {
    $tphpResult = \\TypePHP\\Lang\\Lang::transpileWithMap($originalSource, $absActiveFile, tolerant: true, lspMode: true);
    $activeSourceMap = $tphpResult->sourceMap;
    $source = $tphpResult->code;
    $totalUtf16 = utf8ToUtf16Len($source);
    if ($tphpResult->hasErrors()) {
        $hasTphpSyntaxError = true;
        foreach ($tphpResult->diagnostics as $tphpErr) {
            $errLine = $tphpErr->sourceLine > 0 ? $tphpErr->sourceLine : max(1, $tphpErr->getLine());
            [$sb, $eb] = lineBoundsByte($originalSource, $errLine);
            $from = utf8ToUtf16Len(substr($originalSource, 0, $sb));
            $to = utf8ToUtf16Len(substr($originalSource, 0, $eb));
            if ($to <= $from) $to = min($originalTotalUtf16, $from + 1);
            $diagnostics[] = [
                'from' => $from,
                'to' => $to,
                'severity' => 'error',
                'source' => 'tphp',
                'message' => $tphpErr->getMessage(),
            ];
        }
    }
}

$mapByteRangeToOriginal = function (int $startByte, int $endByteExclusive) use ($originalSource, $originalTotalUtf16, $activeSourceMap): array {
    if ($activeSourceMap !== null) {
        $origStart = $activeSourceMap->toSourceOffset(max(0, $startByte), isRangeEnd: false);
        $origEnd = $activeSourceMap->toSourceOffset(max($startByte, $endByteExclusive), isRangeEnd: $endByteExclusive > $startByte);
        if ($origEnd < $origStart) $origEnd = $origStart;
    } else {
        $origStart = max(0, $startByte);
        $origEnd = max($origStart, $endByteExclusive);
    }
    $from = utf8ToUtf16Len(substr($originalSource, 0, min(strlen($originalSource), $origStart)));
    $to = utf8ToUtf16Len(substr($originalSource, 0, min(strlen($originalSource), $origEnd)));
    if ($to <= $from) {
        $to = min($originalTotalUtf16, $from + 1);
        if ($to <= $from && $from > 0) $from = $from - 1;
    }
    return [$from, $to];
};

$mapGenLineToOrig = static fn(int $line): int => ($activeSourceMap !== null && $line > 0)
    ? $activeSourceMap->toSourcePosition($line - 1, 0, utf16: false)['line'] + 1
    : max(1, $line);

$totalUtf16 = utf8ToUtf16Len($source);

[$docLexer, $phpDocParser, $docTypeParser] = createDocParser();
$parser = createPhpParser();

$workspaceClasses = [];
$workspaceByShort = [
    'typephp' => ['TypePHP\\\\TypePHP'],
];
$classMeta = [];
$workspaceFunctions = [];
$workspaceFnByShort = [];
$workspaceConstants = [];
$workspaceTypeAliases = [];
$referencedBuiltins = [];
$referencedBuiltinFunctions = [];
$referencedBuiltinConstants = [];
$activeFileScopes = [];

$ast = null;
$hasSyntaxError = false;

try {
    $errorHandler = new \\PhpParser\\ErrorHandler\\Collecting();
    $ast = $parser->parse($source, $errorHandler);

    if (!$hasTphpSyntaxError) {
        foreach ($errorHandler->getErrors() as $err) {
            $hasSyntaxError = true;
            $attrs = $err->getAttributes();
            $startByte = isset($attrs['startFilePos']) && is_int($attrs['startFilePos']) ? $attrs['startFilePos'] : -1;
            $endByte = isset($attrs['endFilePos']) && is_int($attrs['endFilePos']) ? $attrs['endFilePos'] : -1;
            if ($startByte >= 0) {
                $endInclusive = $endByte >= $startByte ? $endByte + 1 : $startByte + 1;
                [$from, $to] = $mapByteRangeToOriginal($startByte, $endInclusive);
            } else {
                [$sb, $eb] = lineBoundsByte($originalSource, $mapGenLineToOrig(max(1, $err->getStartLine())));
                $from = utf8ToUtf16Len(substr($originalSource, 0, $sb));
                $to = utf8ToUtf16Len(substr($originalSource, 0, $eb));
            }
            $diagnostics[] = [
                'from' => $from,
                'to' => $to,
                'severity' => 'error',
                'source' => $activeIsTphp ? 'tphp-php-syntax' : 'PHP 8.5',
                'message' => formatSyntaxErrorMessage($err->getRawMessage(), $source, $startByte, $endByte),
            ];
        }
    }
} catch (\\Throwable $e) {
}

$stubFilesToIndex = [];
foreach ($allFiles as $fileName => $fileContent) {
    if ($fileName === $activeFile || !is_string($fileContent) || trim($fileContent) === '') {
        continue;
    }
    if (str_ends_with($fileName, '.stub') || str_ends_with($fileName, '.stub.php')) {
        $stubFilesToIndex[$fileName] = $fileContent;
        continue;
    }
    $sibRaw = str_replace(["\\r\\n", "\\r"], "\\n", $fileContent);
    $sibSourceMap = null;
    if (str_ends_with(strtolower($fileName), '.tphp') && class_exists(\\TypePHP\\Lang\\Lang::class)) {
        try {
            $sibRes = \\TypePHP\\Lang\\Lang::transpileWithMap($sibRaw, '/workspace/files/' . $fileName, tolerant: true, lspMode: true);
            $sibRaw = $sibRes->code;
            $sibSourceMap = $sibRes->sourceMap;
        } catch (\\Throwable $e) {
            continue;
        }
    }
    try {
        $eh = new \\PhpParser\\ErrorHandler\\Collecting();
        $sibAst = $parser->parse($sibRaw, $eh);
        if ($sibAst !== null) {
            indexAstIntoWorkspace($sibAst, false, $fileName, $docLexer, $phpDocParser, $workspaceClasses, $workspaceByShort, $classMeta, $workspaceFunctions, $workspaceFnByShort, $workspaceConstants, $workspaceTypeAliases);
            if ($sibSourceMap !== null) {
                remapSourceEntriesForFile($fileName, $sibSourceMap, $classMeta, $workspaceFunctions, $workspaceConstants, $workspaceTypeAliases);
            }
        }
    } catch (\\Throwable $e) {
    }
}

if ($ast !== null) {
    try {
        indexAstIntoWorkspace($ast, $isStubFile, $activeFile, $docLexer, $phpDocParser, $workspaceClasses, $workspaceByShort, $classMeta, $workspaceFunctions, $workspaceFnByShort, $workspaceConstants, $workspaceTypeAliases);
    } catch (\\Throwable $e) {
    }
    if ($activeSourceMap !== null) {
        remapSourceEntriesForFile($activeFile, $activeSourceMap, $classMeta, $workspaceFunctions, $workspaceConstants, $workspaceTypeAliases);
    }
}

foreach ($stubFilesToIndex as $fileName => $fileContent) {
    try {
        $eh = new \\PhpParser\\ErrorHandler\\Collecting();
        $stubAst = $parser->parse(str_replace(["\\r\\n", "\\r"], "\\n", $fileContent), $eh);
        if ($stubAst !== null) {
            indexAstIntoWorkspace($stubAst, true, $fileName, $docLexer, $phpDocParser, $workspaceClasses, $workspaceByShort, $classMeta, $workspaceFunctions, $workspaceFnByShort, $workspaceConstants, $workspaceTypeAliases);
        }
    } catch (\\Throwable $e) {
    }
}

$nsContexts = [];
$scopedDocMeta = [];

if ($ast !== null) {
    try {
        $buildNsInfo = function (array $stmts, string $nsName, int $startLine, int $endLine) use (&$nsContexts): void {
            $imports = [];
            $fnImports = [];
            $constImports = [];
            $rawImports = [];
            $rawFnImports = [];
            $rawConstImports = [];
            foreach ($stmts as $st) {
                if ($st instanceof \\PhpParser\\Node\\Stmt\\Use_) {
                    foreach ($st->uses as $u) {
                        $origAlias = $u->getAlias()->toString();
                        $alias = strtolower($origAlias);
                        if ($st->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_NORMAL) {
                            $imports[$alias] = $u->name->toString();
                            $rawImports[$origAlias] = $u->name->toString();
                        } elseif ($st->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_FUNCTION) {
                            $fnImports[$alias] = $u->name->toString();
                            $rawFnImports[$origAlias] = $u->name->toString();
                        } elseif ($st->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_CONSTANT) {
                            $constImports[$alias] = $u->name->toString();
                            $rawConstImports[$origAlias] = $u->name->toString();
                        }
                    }
                } elseif ($st instanceof \\PhpParser\\Node\\Stmt\\GroupUse) {
                    $prefix = $st->prefix->toString();
                    foreach ($st->uses as $u) {
                        $eff = $u->type === \\PhpParser\\Node\\Stmt\\Use_::TYPE_UNKNOWN ? $st->type : $u->type;
                        $origAlias = $u->getAlias()->toString();
                        $alias = strtolower($origAlias);
                        $targetFqcn = $prefix . '\\\\' . $u->name->toString();
                        if ($eff === \\PhpParser\\Node\\Stmt\\Use_::TYPE_NORMAL) {
                            $imports[$alias] = $targetFqcn;
                            $rawImports[$origAlias] = $targetFqcn;
                        } elseif ($eff === \\PhpParser\\Node\\Stmt\\Use_::TYPE_FUNCTION) {
                            $fnImports[$alias] = $targetFqcn;
                            $rawFnImports[$origAlias] = $targetFqcn;
                        } elseif ($eff === \\PhpParser\\Node\\Stmt\\Use_::TYPE_CONSTANT) {
                            $constImports[$alias] = $targetFqcn;
                            $rawConstImports[$origAlias] = $targetFqcn;
                        }
                    }
                }
            }
            $nsContexts[] = [
                'name' => $nsName,
                'startLine' => $startLine,
                'endLine' => $endLine,
                'imports' => $imports,
                'fnImports' => $fnImports,
                'constImports' => $constImports,
                'rawImports' => $rawImports,
                'rawFnImports' => $rawFnImports,
                'rawConstImports' => $rawConstImports,
            ];
        };

        $hasExplicitNs = false;
        foreach ($ast as $top) {
            if ($top instanceof \\PhpParser\\Node\\Stmt\\Namespace_) {
                $hasExplicitNs = true;
                $nsName = $top->name ? $top->name->toString() : '';
                $buildNsInfo($top->stmts, $nsName, $top->getStartLine(), $top->getEndLine());
            }
        }
        if (!$hasExplicitNs) {
            $buildNsInfo($ast, '', 1, substr_count($source, "\\n") + 1);
        }

        $scopeCollector = new class($scopedDocMeta) extends \\PhpParser\\NodeVisitorAbstract {
            public array $scopes;
            public array $nsStack = [''];
            public array $classStack = [];
            public array $parentStack = [];

            public function __construct(array &$scopes) {
                $this->scopes = &$scopes;
            }

            private function recordScope(\\PhpParser\\Node $node, string $doc, int $docStartLine, string $kind): void {
                if ($doc === '') return;
                $this->scopes[] = [
                    'startLine' => $node->getStartLine(),
                    'endLine' => $node->getEndLine(),
                    'docStartLine' => $docStartLine,
                    'doc' => $doc,
                    'kind' => $kind,
                    'ownerFqcn' => empty($this->classStack) ? null : end($this->classStack),
                    'ownerParent' => empty($this->parentStack) ? null : end($this->parentStack),
                ];
            }

            public function enterNode(\\PhpParser\\Node $node) {
                if ($node instanceof \\PhpParser\\Node\\Stmt\\Namespace_) {
                    $this->nsStack[] = $node->name ? $node->name->toString() : '';
                }

                if (
                    $node instanceof \\PhpParser\\Node\\Stmt\\Class_ ||
                    $node instanceof \\PhpParser\\Node\\Stmt\\Interface_ ||
                    $node instanceof \\PhpParser\\Node\\Stmt\\Trait_ ||
                    $node instanceof \\PhpParser\\Node\\Stmt\\Enum_
                ) {
                    $ns = end($this->nsStack);
                    $fqcn = $node->name !== null
                        ? ($ns !== '' ? $ns . '\\\\' . $node->name->toString() : $node->name->toString())
                        : null;
                    $parentFqcn = null;
                    if ($node instanceof \\PhpParser\\Node\\Stmt\\Class_ && $node->extends instanceof \\PhpParser\\Node\\Name) {
                        $r = $node->extends->getAttribute('resolvedName');
                        $parentFqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $node->extends->toString();
                    }
                    $this->classStack[] = $fqcn;
                    $this->parentStack[] = $parentFqcn;
                    $dc = $node->getDocComment();
                    if ($dc !== null) {
                        $this->recordScope($node, $dc->getText(), $dc->getStartLine(), 'class');
                    }
                } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Function_) {
                    $dc = $node->getDocComment();
                    if ($dc !== null) {
                        $this->recordScope($node, $dc->getText(), $dc->getStartLine(), 'function');
                    }
                } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\ClassMethod) {
                    $dc = $node->getDocComment();
                    if ($dc !== null) {
                        $this->recordScope($node, $dc->getText(), $dc->getStartLine(), 'method');
                    }
                } elseif ($node instanceof \\PhpParser\\Node\\Expr\\Closure || $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction) {
                    $dc = $node->getDocComment();
                    if ($dc !== null) {
                        $this->recordScope($node, $dc->getText(), $dc->getStartLine(), 'closure');
                    }
                } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Expression) {
                    $dc = $node->getDocComment();
                    if ($dc !== null && $node->expr instanceof \\PhpParser\\Node\\Expr\\Assign) {
                        $rhs = $node->expr->expr;
                        if ($rhs instanceof \\PhpParser\\Node\\Expr\\Closure || $rhs instanceof \\PhpParser\\Node\\Expr\\ArrowFunction) {
                            $this->recordScope($rhs, $dc->getText(), $dc->getStartLine(), 'closure');
                        } elseif ($rhs instanceof \\PhpParser\\Node\\Expr\\New_ && $rhs->class instanceof \\PhpParser\\Node\\Stmt\\Class_) {
                            $this->recordScope($rhs->class, $dc->getText(), $dc->getStartLine(), 'class');
                        }
                    }
                } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Return_) {
                    $dc = $node->getDocComment();
                    if ($dc !== null && ($node->expr instanceof \\PhpParser\\Node\\Expr\\Closure || $node->expr instanceof \\PhpParser\\Node\\Expr\\ArrowFunction)) {
                        $this->recordScope($node->expr, $dc->getText(), $dc->getStartLine(), 'closure');
                    }
                }
                return null;
            }

            public function leaveNode(\\PhpParser\\Node $node) {
                if ($node instanceof \\PhpParser\\Node\\Stmt\\Namespace_) array_pop($this->nsStack);
                if ($node instanceof \\PhpParser\\Node\\Stmt\\Class_ || $node instanceof \\PhpParser\\Node\\Stmt\\Interface_ || $node instanceof \\PhpParser\\Node\\Stmt\\Trait_ || $node instanceof \\PhpParser\\Node\\Stmt\\Enum_) {
                    array_pop($this->classStack);
                    array_pop($this->parentStack);
                }
                return null;
            }
        };
        $scopeTraverser = new \\PhpParser\\NodeTraverser();
        $scopeTraverser->addVisitor($scopeCollector);
        $scopeTraverser->traverse($ast);

        $findNsCtx = function (int $line) use ($nsContexts): array {
            foreach ($nsContexts as $ctx) {
                if ($line >= $ctx['startLine'] && $line <= $ctx['endLine']) {
                    return $ctx;
                }
            }
            return ['name' => '', 'imports' => [], 'fnImports' => [], 'constImports' => []];
        };

        if (!$isStubFile) {
            $emitNodeDiag = function (
                \\PhpParser\\Node $node,
                string $severity,
                string $message,
                ?array $quickFix = null
            ) use ($mapByteRangeToOriginal, $mapGenLineToOrig, $hasTphpSyntaxError, &$diagnostics): void {
                if ($hasTphpSyntaxError) return;
                $attrs = $node->getAttributes();
                $startByte = isset($attrs['startFilePos']) ? (int) $attrs['startFilePos'] : -1;
                $endByte = isset($attrs['endFilePos']) ? (int) $attrs['endFilePos'] : -1;
                if ($startByte < 0) return;
                $endExcl = $endByte >= $startByte ? $endByte + 1 : $startByte + 1;
                [$from, $to] = $mapByteRangeToOriginal($startByte, $endExcl);
                $entry = [
                    'from' => $from,
                    'to' => $to,
                    'severity' => $severity,
                    'source' => 'PHP 8.5',
                    'message' => $message,
                ];
                if ($quickFix !== null) {
                    if (isset($quickFix['line'])) {
                        $quickFix['line'] = $mapGenLineToOrig((int) $quickFix['line']);
                    }
                    $entry['quickFix'] = $quickFix;
                }
                $diagnostics[] = $entry;
            };

            $resolveExpr = null;
            $resolveExpr = function ($expr, array $varTypes, ?string $enclosingClassFqcn, array $nsCtx, ?string $expectedType = null) use (
                &$resolveExpr,
                &$classMeta,
                &$workspaceFunctions,
                &$workspaceTypeAliases,
                $activeFile
            ): ?string {
                if ($expr instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($expr->name)) {
                    if ($expr->name === 'this') return $enclosingClassFqcn;
                    return $varTypes[$expr->name] ?? null;
                }
                if (
                    $expr instanceof \\PhpParser\\Node\\Scalar\\String_ ||
                    $expr instanceof \\PhpParser\\Node\\Scalar\\Encapsed ||
                    $expr instanceof \\PhpParser\\Node\\Scalar\\InterpolatedString
                ) {
                    return 'string';
                }
                if ($expr instanceof \\PhpParser\\Node\\Scalar\\Int_ || $expr instanceof \\PhpParser\\Node\\Scalar\\LNumber) return 'int';
                if ($expr instanceof \\PhpParser\\Node\\Scalar\\Float_ || $expr instanceof \\PhpParser\\Node\\Scalar\\DNumber) return 'float';
                if ($expr instanceof \\PhpParser\\Node\\Expr\\ConstFetch) {
                    $cn = strtolower($expr->name->toString());
                    if ($cn === 'true' || $cn === 'false') return 'bool';
                    if ($cn === 'null') return 'null';
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\Array_) {
                    $elemTypes = [];
                    $hasStringKey = false;
                    foreach ($expr->items as $item) {
                        if ($item === null) continue;
                        if ($item->key !== null) {
                            $kt = $resolveExpr($item->key, $varTypes, $enclosingClassFqcn, $nsCtx);
                            if ($kt === 'string') $hasStringKey = true;
                        }
                        $vt = $resolveExpr($item->value, $varTypes, $enclosingClassFqcn, $nsCtx);
                        if ($vt !== null && !in_array($vt, $elemTypes, true)) {
                            $elemTypes[] = $vt;
                        }
                    }
                    if (count($elemTypes) === 1) {
                        return $hasStringKey ? "array<string, {$elemTypes[0]}>" : "list<{$elemTypes[0]}>";
                    }
                    return 'array';
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\New_ && $expr->class instanceof \\PhpParser\\Node\\Name) {
                    $raw = strtolower($expr->class->toString());
                    if ($raw === 'self' || $raw === 'static') {
                        $clsFqcn = $enclosingClassFqcn;
                    } else {
                        $r = $expr->class->getAttribute('resolvedName');
                        $clsFqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $expr->class->toString();
                    }
                    if ($clsFqcn === null) return null;
                    $cap = collectClassCapabilities($clsFqcn, $classMeta);
                    if (!empty($cap['templateParams']) && !$expr->isFirstClassCallable() && !empty($expr->args) && isset($cap['methodParams']['__construct'])) {
                        $bindings = inferTemplateBindingsFromArgs(
                            $expr->args,
                            $cap['methodParams']['__construct'],
                            $cap['templateParams'],
                            fn($e) => $resolveExpr($e, $varTypes, $enclosingClassFqcn, $nsCtx)
                        );
                        $specialized = buildSpecializedClassType($clsFqcn, $cap['templateParams'], $bindings);
                        if ($specialized !== null) return $specialized;
                    }
                    return $clsFqcn;
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\ArrayDimFetch) {
                    $base = $resolveExpr($expr->var, $varTypes, $enclosingClassFqcn, $nsCtx);
                    if ($base === null) return null;
                    $dimKey = null;
                    if ($expr->dim instanceof \\PhpParser\\Node\\Scalar\\String_) {
                        $dimKey = $expr->dim->value;
                    } elseif ($expr->dim instanceof \\PhpParser\\Node\\Scalar\\Int_ || $expr->dim instanceof \\PhpParser\\Node\\Scalar\\LNumber) {
                        $dimKey = (string) $expr->dim->value;
                    }
                    $expandedBase = expandPhpTypeAliases($base, $workspaceTypeAliases, $classMeta, $activeFile, $expr->getStartLine());
                    $elem = unwrapArrayElem($expandedBase, $dimKey);
                    return $elem !== null ? expandPhpTypeAliases($elem, $workspaceTypeAliases, $classMeta, $activeFile, $expr->getStartLine()) : null;
                }
                if (
                    ($expr instanceof \\PhpParser\\Node\\Expr\\PropertyFetch || $expr instanceof \\PhpParser\\Node\\Expr\\NullsafePropertyFetch) &&
                    $expr->name instanceof \\PhpParser\\Node\\Identifier
                ) {
                    $ownerType = $resolveExpr($expr->var, $varTypes, $enclosingClassFqcn, $nsCtx);
                    if ($ownerType === null) return null;
                    $ownerType = expandPhpTypeAliases($ownerType, $workspaceTypeAliases, $classMeta, $activeFile, $expr->getStartLine());
                    [$baseCls, $args] = parseGenericExpr($ownerType);
                    $cap = collectClassCapabilities($baseCls, $classMeta);
                    $pName = $expr->name->toString();
                    $propType = $cap['properties'][$pName] ?? null;
                    if ($propType === null) return null;
                    $subs = [];
                    foreach ($cap['templateParams'] as $i => $tp) {
                        if (isset($args[$i])) $subs[$tp] = $args[$i];
                    }
                    return substituteTemplates($propType, $subs);
                }
                if (
                    ($expr instanceof \\PhpParser\\Node\\Expr\\MethodCall || $expr instanceof \\PhpParser\\Node\\Expr\\NullsafeMethodCall) &&
                    $expr->name instanceof \\PhpParser\\Node\\Identifier
                ) {
                    $ownerType = $resolveExpr($expr->var, $varTypes, $enclosingClassFqcn, $nsCtx);
                    if ($ownerType === null) return null;
                    $ownerType = expandPhpTypeAliases($ownerType, $workspaceTypeAliases, $classMeta, $activeFile, $expr->getStartLine());
                    [$baseCls, $args] = parseGenericExpr($ownerType);
                    $cap = collectClassCapabilities($baseCls, $classMeta);
                    $ml = strtolower($expr->name->toString());
                    $retType = $cap['methods'][$ml] ?? null;
                    if ($retType === null) return null;
                    if (in_array(strtolower($retType), ['self', 'static', '$this'], true)) {
                        return $ownerType;
                    }
                    $subs = [];
                    foreach ($cap['templateParams'] as $i => $tp) {
                        if (isset($args[$i])) $subs[$tp] = $args[$i];
                    }
                    if (!empty($cap['methodTemplates'][$ml]) && !$expr->isFirstClassCallable() && isset($cap['methodParams'][$ml])) {
                        $mBindings = inferTemplateBindingsFromArgs(
                            $expr->args,
                            $cap['methodParams'][$ml],
                            $cap['methodTemplates'][$ml],
                            fn($e, $exp = null) => $resolveExpr($e, $varTypes, $enclosingClassFqcn, $nsCtx, $exp),
                            $subs
                        );
                        $subs = $subs + $mBindings;
                    }
                    $resolvedRet = substituteTemplates($retType, $subs);
                    if (preg_match('/^(self|static)\\\\b/i', $resolvedRet)) {
                        $resolvedRet = preg_replace('/^(self|static)\\\\b/i', $baseCls, $resolvedRet);
                    }
                    return $resolvedRet;
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\StaticCall && $expr->class instanceof \\PhpParser\\Node\\Name && $expr->name instanceof \\PhpParser\\Node\\Identifier) {
                    $raw = strtolower($expr->class->toString());
                    $clsFqcn = ($raw === 'self' || $raw === 'static')
                        ? $enclosingClassFqcn
                        : (($expr->class->getAttribute('resolvedName') instanceof \\PhpParser\\Node\\Name)
                            ? $expr->class->getAttribute('resolvedName')->toString()
                            : $expr->class->toString());
                    if ($clsFqcn === null) return null;
                    $cap = collectClassCapabilities($clsFqcn, $classMeta);
                    $ml = strtolower($expr->name->toString());
                    $retType = $cap['staticMethods'][$ml] ?? null;
                    if ($retType === null) return null;
                    if (in_array(strtolower($retType), ['self', 'static'], true)) {
                        return $clsFqcn;
                    }
                    $subs = [];
                    if (!empty($cap['methodTemplates'][$ml]) && !$expr->isFirstClassCallable() && isset($cap['methodParams'][$ml])) {
                        $subs = inferTemplateBindingsFromArgs(
                            $expr->args,
                            $cap['methodParams'][$ml],
                            $cap['methodTemplates'][$ml],
                            fn($e) => $resolveExpr($e, $varTypes, $enclosingClassFqcn, $nsCtx)
                        );
                    }
                    $resolvedRet = substituteTemplates($retType, $subs);
                    if (preg_match('/^(self|static)\\\\b/i', $resolvedRet)) {
                        $resolvedRet = preg_replace('/^(self|static)\\\\b/i', $clsFqcn, $resolvedRet);
                    }
                    return $resolvedRet;
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\ClassConstFetch && $expr->class instanceof \\PhpParser\\Node\\Name && $expr->name instanceof \\PhpParser\\Node\\Identifier) {
                    $raw = strtolower($expr->class->toString());
                    $clsFqcn = ($raw === 'self' || $raw === 'static')
                        ? $enclosingClassFqcn
                        : (($expr->class->getAttribute('resolvedName') instanceof \\PhpParser\\Node\\Name)
                            ? $expr->class->getAttribute('resolvedName')->toString()
                            : $expr->class->toString());
                    if ($clsFqcn === null) return null;
                    if (strtolower($expr->name->toString()) === 'class') {
                        return 'class-string<' . $clsFqcn . '>';
                    }
                    $cMeta = $classMeta[strtolower($clsFqcn)] ?? null;
                    if ($cMeta !== null && ($cMeta['isEnum'] ?? false)) {
                        return $clsFqcn;
                    }
                    return null;
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\StaticPropertyFetch && $expr->class instanceof \\PhpParser\\Node\\Name && $expr->name instanceof \\PhpParser\\Node\\VarLikeIdentifier) {
                    $raw = strtolower($expr->class->toString());
                    $clsFqcn = ($raw === 'self' || $raw === 'static')
                        ? $enclosingClassFqcn
                        : (($expr->class->getAttribute('resolvedName') instanceof \\PhpParser\\Node\\Name)
                            ? $expr->class->getAttribute('resolvedName')->toString()
                            : $expr->class->toString());
                    if ($clsFqcn === null) return null;
                    $cap = collectClassCapabilities($clsFqcn, $classMeta);
                    return $cap['staticProperties'][$expr->name->toString()] ?? null;
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\BinaryOp\\Coalesce) {
                    $lt = $resolveExpr($expr->left, $varTypes, $enclosingClassFqcn, $nsCtx);
                    if ($lt !== null && $lt !== 'null' && $lt !== 'mixed') return $lt;
                    return $resolveExpr($expr->right, $varTypes, $enclosingClassFqcn, $nsCtx);
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\Ternary) {
                    $bt = $expr->if !== null
                        ? $resolveExpr($expr->if, $varTypes, $enclosingClassFqcn, $nsCtx)
                        : $resolveExpr($expr->cond, $varTypes, $enclosingClassFqcn, $nsCtx);
                    if ($bt !== null && $bt !== 'null' && $bt !== 'bool') return $bt;
                    return $resolveExpr($expr->else, $varTypes, $enclosingClassFqcn, $nsCtx);
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\FuncCall && $expr->name instanceof \\PhpParser\\Node\\Name) {
                    $raw = $expr->name->toString();
                    $res = $expr->name->getAttribute('resolvedName');
                    $fq = $res instanceof \\PhpParser\\Node\\Name ? $res->toString() : $raw;
                    $fnInfo = $workspaceFunctions[strtolower($fq)] ?? $workspaceFunctions[strtolower($raw)] ?? null;
                    if ($fnInfo !== null && ($fnInfo['returnType'] ?? null) !== null) {
                        $rt = $fnInfo['returnType'];
                        if (!empty($fnInfo['templateParams']) && !$expr->isFirstClassCallable() && !empty($fnInfo['params'])) {
                            $fSubs = inferTemplateBindingsFromArgs(
                                $expr->args,
                                $fnInfo['params'],
                                $fnInfo['templateParams'],
                                fn($e) => $resolveExpr($e, $varTypes, $enclosingClassFqcn, $nsCtx)
                            );
                            $rt = substituteTemplates($rt, $fSubs);
                        }
                        return $rt;
                    }
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\Closure || $expr instanceof \\PhpParser\\Node\\Expr\\ArrowFunction) {
                    $expectedCallable = $expectedType !== null ? parsePhpCallableType($expectedType) : null;
                    $childVars = $varTypes;
                    $pTypes = [];
                    foreach ($expr->params as $pi => $p) {
                        $pt = extractNativeTypeStr($p->type) ?? ($expectedCallable['params'][$pi] ?? 'mixed');
                        $pTypes[] = $pt;
                        if ($p->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($p->var->name)) {
                            $childVars[$p->var->name] = $pt;
                        }
                    }
                    $rt = extractNativeTypeStr($expr->returnType);
                    if ($rt === null && $expr instanceof \\PhpParser\\Node\\Expr\\ArrowFunction) {
                        $rt = $resolveExpr($expr->expr, $childVars, $enclosingClassFqcn, $nsCtx);
                    }
                    return 'Closure(' . implode(', ', $pTypes) . '): ' . ($rt ?? 'mixed');
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\FuncCall && !($expr->name instanceof \\PhpParser\\Node\\Name)) {
                    $calleeType = $resolveExpr($expr->name, $varTypes, $enclosingClassFqcn, $nsCtx);
                    if ($calleeType !== null) {
                        $cSig = parsePhpCallableType($calleeType);
                        if ($cSig !== null && $cSig['return'] !== null) {
                            return $cSig['return'];
                        }
                        [$baseCls, $args] = parseGenericExpr($calleeType);
                        $cap = collectClassCapabilities($baseCls, $classMeta);
                        if (isset($cap['methods']['__invoke']) && $cap['methods']['__invoke'] !== null) {
                            $subs = [];
                            foreach ($cap['templateParams'] as $i => $tp) {
                                if (isset($args[$i])) $subs[$tp] = $args[$i];
                            }
                            return substituteTemplates($cap['methods']['__invoke'], $subs);
                        }
                    }
                }
                if ($expr instanceof \\PhpParser\\Node\\Expr\\Clone_) {
                    return $resolveExpr($expr->expr, $varTypes, $enclosingClassFqcn, $nsCtx);
                }
                return null;
            };

            $checkVisitor = new class(
                $workspaceClasses,
                $workspaceByShort,
                $classMeta,
                $workspaceFunctions,
                $workspaceFnByShort,
                $workspaceConstants,
                $findNsCtx,
                $emitNodeDiag,
                $resolveExpr,
                $docLexer,
                $phpDocParser,
                $workspaceTypeAliases,
                $activeFile
            ) extends \\PhpParser\\NodeVisitorAbstract {
                public array $workspaceClasses;
                public array $workspaceByShort;
                public array $classMeta;
                public array $workspaceFunctions;
                public array $workspaceFnByShort;
                public array $workspaceConstants;
                public $findNsCtx;
                public $emitNodeDiag;
                public $resolveExpr;
                public $docLexer;
                public $phpDocParser;
                public array $workspaceTypeAliases;
                public string $activeFile;
                public array $varScopeStack = [[]];
                public array $definedScopeStack = [[]];
                public array $scopeDisabledStack = [false];
                public array $objectContextStack = [false];
                public array $writeVarIds = [];
                public array $suppressUndefIds = [];
                public array $pendingAssignNames = [];
                public array $classStack = [];
                public array $classTemplatesStack = [[]];
                public array $aliasScopeStack = [[]];
                public array $nsStack = [''];
                public array $referencedBuiltins = [];
                public array $referencedBuiltinFunctions = [];
                public array $referencedBuiltinConstants = [];
                public array $activeFileScopes = [];
                public array $writePropIds = [];

                public function __construct(
                    array &$wc,
                    array &$wbs,
                    array &$cm,
                    array &$wf,
                    array &$wfbs,
                    array &$wconst,
                    callable $findNsCtx,
                    callable $emitNodeDiag,
                    callable $resolveExpr,
                    $docLexer,
                    $phpDocParser,
                    array &$wta,
                    string $activeFile
                ) {
                    $this->workspaceClasses = &$wc;
                    $this->workspaceByShort = &$wbs;
                    $this->classMeta = &$cm;
                    $this->workspaceFunctions = &$wf;
                    $this->workspaceFnByShort = &$wfbs;
                    $this->workspaceConstants = &$wconst;
                    $this->findNsCtx = $findNsCtx;
                    $this->emitNodeDiag = $emitNodeDiag;
                    $this->resolveExpr = $resolveExpr;
                    $this->docLexer = $docLexer;
                    $this->phpDocParser = $phpDocParser;
                    $this->workspaceTypeAliases = &$wta;
                    $this->activeFile = $activeFile;
                }

                private function currentClass(): ?string {
                    return empty($this->classStack) ? null : end($this->classStack);
                }

                private function defineVar(string $name): void {
                    $idx = count($this->definedScopeStack) - 1;
                    $this->definedScopeStack[$idx][$name] = true;
                }

                private function isSuperglobal(string $name): bool {
                    static $globals = [
                        'this' => true, 'GLOBALS' => true, '_SERVER' => true, '_GET' => true,
                        '_POST' => true, '_FILES' => true, '_COOKIE' => true, '_SESSION' => true,
                        '_REQUEST' => true, '_ENV' => true, 'argc' => true, 'argv' => true,
                        'http_response_header' => true,
                    ];
                    return isset($globals[$name]);
                }

                private function markByRefArgs(array $args, array $byRefMap): void {
                    foreach ($args as $idx => $arg) {
                        if ($arg instanceof \\PhpParser\\Node\\Arg && isset($byRefMap[$idx])) {
                            $names = [];
                            collectAssignLhsVars($arg->value, $this->writeVarIds, $names);
                            markPropWriteTargets($arg->value, $this->writePropIds);
                            foreach ($names as $n) {
                                $this->defineVar($n);
                            }
                        }
                    }
                }

                private function checkClassRef(\\PhpParser\\Node\\Name $nameNode): void {
                    $rawName = $nameNode->toString();
                    if (in_array(strtolower($rawName), ['self', 'static', 'parent'], true)) {
                        return;
                    }
                    $resolved = $nameNode->getAttribute('resolvedName');
                    $fqcn = $resolved instanceof \\PhpParser\\Node\\Name ? $resolved->toString() : $rawName;
                    if (classLikeExists($fqcn, $this->workspaceClasses)) {
                        $cleanFqcn = ltrim($fqcn, '\\\\');
                        if (!isset($this->workspaceClasses[strtolower($cleanFqcn)])) {
                            $this->referencedBuiltins[strtolower($cleanFqcn)] = $cleanFqcn;
                        }
                        return;
                    }
                    $parts = explode('\\\\', $rawName);
                    $shortName = end($parts);
                    $isFq = $nameNode instanceof \\PhpParser\\Node\\Name\\FullyQualified;
                    $suggestion = findImportSuggestion($shortName, $fqcn, $this->workspaceByShort, false);
                    $msg = $suggestion !== null
                        ? "Undefined class \\"{$fqcn}\\". Did you mean \\"{$suggestion}\\"?"
                        : "Undefined class \\"{$fqcn}\\"";
                    $fix = ($suggestion !== null && !$isFq)
                        ? ['kind' => 'import', 'fqcn' => $suggestion, 'shortName' => $shortName, 'line' => max(1, $nameNode->getStartLine())]
                        : null;
                    ($this->emitNodeDiag)($nameNode, 'error', $msg, $fix);
                }

                private function checkTypeNodes($typeNode): void {
                    $names = [];
                    collectTypeNameNodes($typeNode, $names);
                    foreach ($names as $n) {
                        $this->checkClassRef($n);
                    }
                }

                private function harvestVarDoc(string $docText, array $nsCtx, ?string $fallbackVar = null, array $templateNames = [], array $aliasNames = []): void {
                    if ($docText === '') return;
                    $docHarvested = harvestDocAliasesAndTemplates($docText, 1, $this->docLexer, $this->phpDocParser, $nsCtx, []);
                    $aliasNames = $aliasNames + $docHarvested['aliases'];
                    $templateNames = $templateNames + $docHarvested['templates'];
                    try {
                        $dn = $this->phpDocParser->parse(new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($this->docLexer->tokenize($docText)));
                        $idx = count($this->varScopeStack) - 1;
                        $paramPrios = [];
                        foreach ($dn->getTags() as $t) {
                            if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TemplateTagValueNode) {
                                $templateNames[$t->value->name] = true;
                            }
                        }
                        foreach ($dn->getTags() as $t) {
                            if ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\VarTagValueNode) {
                                $rt = resolveDocTypeString((string) $t->value->type, $nsCtx, $templateNames, $aliasNames);
                                if ($rt === '') continue;
                                $vn = ltrim($t->value->variableName, '$');
                                if ($vn !== '') {
                                    $this->varScopeStack[$idx][$vn] = $rt;
                                } elseif ($fallbackVar !== null) {
                                    $this->varScopeStack[$idx][$fallbackVar] = $rt;
                                }
                            } elseif ($t->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ParamTagValueNode) {
                                $rt = resolveDocTypeString((string) $t->value->type, $nsCtx, $templateNames, $aliasNames);
                                $vn = ltrim($t->value->parameterName, '$');
                                if ($rt !== '' && $vn !== '') {
                                    $prio = str_starts_with($t->name, '@phpstan-') ? 3 : (str_starts_with($t->name, '@psalm-') ? 2 : 1);
                                    if (!isset($paramPrios[$vn]) || $prio >= $paramPrios[$vn]) {
                                        $paramPrios[$vn] = $prio;
                                        $this->varScopeStack[$idx][$vn] = $rt;
                                    }
                                }
                            }
                        }
                    } catch (\\Throwable $e) {
                    }
                }

                public function enterNode(\\PhpParser\\Node $node) {
                    $nsCtx = ($this->findNsCtx)($node->getStartLine());

                    if ($node instanceof \\PhpParser\\Node\\Stmt\\Namespace_) {
                        $this->nsStack[] = $node->name ? $node->name->toString() : '';
                    }

                    if (
                        $node instanceof \\PhpParser\\Node\\Stmt\\Class_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\Interface_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\Trait_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\Enum_
                    ) {
                        $ns = end($this->nsStack);
                        $cFqcn = $node->name !== null
                            ? ($ns !== '' ? $ns . '\\\\' . $node->name->toString() : $node->name->toString())
                            : null;
                        $this->classStack[] = $cFqcn;
                        $cMeta = $cFqcn !== null ? ($this->classMeta[strtolower($cFqcn)] ?? null) : null;
                        $this->classTemplatesStack[] = $cMeta !== null ? array_fill_keys($cMeta['templateParams'], true) : [];
                        $clsHarvest = harvestDocAliasesAndTemplates($node->getDocComment()?->getText() ?? '', $node->getStartLine(), $this->docLexer, $this->phpDocParser, $nsCtx, []);
                        $outerAliases = end($this->aliasScopeStack) ?: [];
                        $this->aliasScopeStack[] = $outerAliases + $clsHarvest['aliases'];

                        if ($node instanceof \\PhpParser\\Node\\Stmt\\Class_) {
                            if ($node->extends instanceof \\PhpParser\\Node\\Name) {
                                $this->checkClassRef($node->extends);
                                $rawExt = strtolower($node->extends->toString());
                                if (!in_array($rawExt, ['self', 'static', 'parent'], true)) {
                                    $er = $node->extends->getAttribute('resolvedName');
                                    $extFqcn = $er instanceof \\PhpParser\\Node\\Name ? $er->toString() : $node->extends->toString();
                                    $extLower = strtolower(ltrim($extFqcn, '\\\\'));
                                    $extMeta = $this->classMeta[$extLower] ?? null;
                                    $labelName = $node->name !== null ? $node->name->toString() : 'anonymous';
                                    if ($extMeta !== null) {
                                        if (!empty($extMeta['isFinalClass'])) {
                                            ($this->emitNodeDiag)($node->extends, 'error', "Class {$labelName} cannot extend final class {$extMeta['fqcn']}");
                                        } elseif (!empty($extMeta['isInterface']) || !empty($extMeta['isTrait']) || !empty($extMeta['isEnum'])) {
                                            ($this->emitNodeDiag)($node->extends, 'error', "Class {$labelName} cannot extend {$extMeta['kind']} {$extMeta['fqcn']}");
                                        }
                                    } elseif (class_exists($extFqcn, str_starts_with($extLower, 'typephp\\\\'))) {
                                        try {
                                            $rc = new \\ReflectionClass($extFqcn);
                                            if ($rc->isFinal()) {
                                                ($this->emitNodeDiag)($node->extends, 'error', "Class {$labelName} cannot extend final class {$rc->getName()}");
                                            }
                                        } catch (\\Throwable $e) {
                                        }
                                    }
                                }
                            }
                            foreach ($node->implements as $impl) $this->checkClassRef($impl);
                        } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Interface_) {
                            foreach ($node->extends as $ext) $this->checkClassRef($ext);
                        } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Enum_) {
                            foreach ($node->implements as $impl) $this->checkClassRef($impl);
                        }

                        if ($cFqcn !== null && $node->name !== null && ($node instanceof \\PhpParser\\Node\\Stmt\\Class_ || $node instanceof \\PhpParser\\Node\\Stmt\\Enum_)) {
                            $missingMethods = findMissingAbstractMethods($cFqcn, $this->classMeta);
                            if (!empty($missingMethods)) {
                                $count = count($missingMethods);
                                $list = implode(', ', $missingMethods);
                                $short = $node->name->toString();
                                if ($node instanceof \\PhpParser\\Node\\Stmt\\Enum_) {
                                    $msg = $count === 1
                                        ? "Enum {$short} contains 1 abstract method and must implement the remaining method ({$list})"
                                        : "Enum {$short} contains {$count} abstract methods and must implement the remaining methods ({$list})";
                                } else {
                                    $msg = $count === 1
                                        ? "Class {$short} contains 1 abstract method and must therefore be declared abstract or implement the remaining method ({$list})"
                                        : "Class {$short} contains {$count} abstract methods and must therefore be declared abstract or implement the remaining methods ({$list})";
                                }
                                ($this->emitNodeDiag)($node->name, 'error', $msg);
                            }
                        }
                    }

                    if (
                        $node instanceof \\PhpParser\\Node\\Stmt\\Function_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\ClassMethod ||
                        $node instanceof \\PhpParser\\Node\\Expr\\Closure ||
                        $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction
                    ) {
                        if ($node instanceof \\PhpParser\\Node\\Stmt\\Function_) {
                            $this->objectContextStack[] = false;
                        } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\ClassMethod) {
                            $this->objectContextStack[] = !$node->isStatic();
                        } else {
                            $this->objectContextStack[] = $node->static
                                ? false
                                : ($this->currentClass() === null ? true : (bool) end($this->objectContextStack));
                        }
                        $parentVars = $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction
                            ? $this->varScopeStack[count($this->varScopeStack) - 1]
                            : [];
                        $parentDefined = $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction
                            ? $this->definedScopeStack[count($this->definedScopeStack) - 1]
                            : [];
                        $outerDefined = $this->definedScopeStack[count($this->definedScopeStack) - 1];
                        $outerDisabled = $this->scopeDisabledStack[count($this->scopeDisabledStack) - 1];
                        if ($node instanceof \\PhpParser\\Node\\Expr\\Closure) {
                            $outer = $this->varScopeStack[count($this->varScopeStack) - 1];
                            foreach ($node->uses as $u) {
                                if ($u->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($u->var->name)) {
                                    $this->writeVarIds[spl_object_id($u->var)] = true;
                                    if (isset($outer[$u->var->name])) {
                                        $parentVars[$u->var->name] = $outer[$u->var->name];
                                    }
                                    if (!$u->byRef && !$outerDisabled && !$this->isSuperglobal($u->var->name) && !isset($outerDefined[$u->var->name])) {
                                        $sug = suggestDefinedVar($u->var->name, $outerDefined);
                                        $msg = $sug !== null
                                            ? 'Undefined variable "$' . $u->var->name . '". Did you mean "$' . $sug . '"?'
                                            : 'Undefined variable "$' . $u->var->name . '"';
                                        ($this->emitNodeDiag)($u->var, 'error', $msg);
                                    }
                                    $parentDefined[$u->var->name] = true;
                                }
                            }
                        }
                        $this->varScopeStack[] = $parentVars;
                        $this->definedScopeStack[] = $parentDefined;
                        $this->scopeDisabledStack[] = $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction ? $outerDisabled : false;
                        $idx = count($this->varScopeStack) - 1;
                        $activeTemplates = end($this->classTemplatesStack) ?: [];
                        $fnHarvest = harvestDocAliasesAndTemplates($node->getDocComment()?->getText() ?? '', $node->getStartLine(), $this->docLexer, $this->phpDocParser, $nsCtx, []);
                        $outerAliases = end($this->aliasScopeStack) ?: [];
                        $activeAliases = $outerAliases + $fnHarvest['aliases'];
                        $this->aliasScopeStack[] = $activeAliases;
                        foreach ($node->params as $p) {
                            if ($p->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($p->var->name)) {
                                $this->writeVarIds[spl_object_id($p->var)] = true;
                                $this->defineVar($p->var->name);
                                $nt = extractNativeTypeStr($p->type);
                                if ($nt !== null) $this->varScopeStack[$idx][$p->var->name] = $nt;
                                $pDoc = $p->getDocComment()?->getText() ?? '';
                                if ($pDoc !== '') {
                                    $this->harvestVarDoc($pDoc, $nsCtx, $p->var->name, $activeTemplates, $activeAliases);
                                }
                            }
                        }
                        $this->harvestVarDoc($node->getDocComment()?->getText() ?? '', $nsCtx, null, $activeTemplates, $activeAliases);
                        $this->checkTypeNodes($node->returnType);
                    }

                    if (class_exists(\\PhpParser\\Node\\PropertyHook::class) && $node instanceof \\PhpParser\\Node\\PropertyHook) {
                        $hookDefined = [];
                        if (strtolower($node->name->toString()) === 'set' && empty($node->params)) {
                            $hookDefined['value'] = true;
                        }
                        foreach ($node->params as $hp) {
                            if ($hp->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($hp->var->name)) {
                                $this->writeVarIds[spl_object_id($hp->var)] = true;
                                $hookDefined[$hp->var->name] = true;
                            }
                        }
                        $this->varScopeStack[] = [];
                        $this->definedScopeStack[] = $hookDefined;
                        $this->scopeDisabledStack[] = false;
                        $this->objectContextStack[] = true;
                    }

                    if ($node instanceof \\PhpParser\\Node\\Expr\\AssignOp) {
                        markPropWriteTargets($node->var, $this->writePropIds);
                    } elseif (
                        $node instanceof \\PhpParser\\Node\\Expr\\PreInc ||
                        $node instanceof \\PhpParser\\Node\\Expr\\PostInc ||
                        $node instanceof \\PhpParser\\Node\\Expr\\PreDec ||
                        $node instanceof \\PhpParser\\Node\\Expr\\PostDec
                    ) {
                        markPropWriteTargets($node->var, $this->writePropIds);
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Unset_) {
                        foreach ($node->vars as $uVar) {
                            markPropWriteTargets($uVar, $this->writePropIds);
                        }
                    }

                    if ($node instanceof \\PhpParser\\Node\\Expr\\Assign || $node instanceof \\PhpParser\\Node\\Expr\\AssignRef) {
                        $names = [];
                        collectAssignLhsVars($node->var, $this->writeVarIds, $names);
                        markPropWriteTargets($node->var, $this->writePropIds);
                        $this->pendingAssignNames[spl_object_id($node)] = $names;
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Foreach_) {
                        $names = [];
                        if ($node->keyVar !== null) collectAssignLhsVars($node->keyVar, $this->writeVarIds, $names);
                        collectAssignLhsVars($node->valueVar, $this->writeVarIds, $names);
                        foreach ($names as $n) $this->defineVar($n);

                        $idx = count($this->varScopeStack) - 1;
                        $iterType = ($this->resolveExpr)($node->expr, $this->varScopeStack[$idx], $this->currentClass(), $nsCtx);
                        if ($iterType !== null) {
                            $elemType = unwrapArrayElem($iterType);
                            if ($elemType !== null && $node->valueVar instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($node->valueVar->name)) {
                                $this->varScopeStack[$idx][$node->valueVar->name] = $elemType;
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Global_) {
                        foreach ($node->vars as $gv) {
                            if ($gv instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($gv->name)) {
                                $this->writeVarIds[spl_object_id($gv)] = true;
                                $this->defineVar($gv->name);
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Static_) {
                        foreach ($node->vars as $sv) {
                            if ($sv->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($sv->var->name)) {
                                $this->writeVarIds[spl_object_id($sv->var)] = true;
                                $this->defineVar($sv->var->name);
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\Isset_) {
                        foreach ($node->vars as $iv) collectProbeRootVars($iv, $this->suppressUndefIds);
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\Empty_) {
                        collectProbeRootVars($node->expr, $this->suppressUndefIds);
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Unset_) {
                        foreach ($node->vars as $uv) collectProbeRootVars($uv, $this->suppressUndefIds);
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\BinaryOp\\Coalesce) {
                        collectProbeRootVars($node->left, $this->suppressUndefIds);
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\Include_) {
                        $this->scopeDisabledStack[count($this->scopeDisabledStack) - 1] = true;
                    }

                    if ($node instanceof \\PhpParser\\Node\\Stmt\\Expression) {
                        $targetVar = null;
                        if (
                            $node->expr instanceof \\PhpParser\\Node\\Expr\\Assign &&
                            $node->expr->var instanceof \\PhpParser\\Node\\Expr\\Variable &&
                            is_string($node->expr->var->name)
                        ) {
                            $targetVar = $node->expr->var->name;
                        }
                        $activeTemplates = end($this->classTemplatesStack) ?: [];
                        $activeAliases = end($this->aliasScopeStack) ?: [];
                        $this->harvestVarDoc($node->getDocComment()?->getText() ?? '', $nsCtx, $targetVar, $activeTemplates, $activeAliases);
                    }

                    if ($node instanceof \\PhpParser\\Node\\Expr\\Assign && $node->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($node->var->name)) {
                        $idx = count($this->varScopeStack) - 1;
                        $vName = $node->var->name;
                        $inferred = ($this->resolveExpr)($node->expr, $this->varScopeStack[$idx], $this->currentClass(), $nsCtx);
                        if ($inferred !== null) {
                            $existing = $this->varScopeStack[$idx][$vName] ?? null;
                            if ($existing === null || !str_contains($existing, '<')) {
                                $this->varScopeStack[$idx][$vName] = $inferred;
                            }
                        }
                    }

                    if ($node instanceof \\PhpParser\\Node\\Expr\\New_ && $node->class instanceof \\PhpParser\\Node\\Name) {
                        $this->checkClassRef($node->class);
                        if (!$node->isFirstClassCallable()) {
                            $rawCls = strtolower($node->class->toString());
                            $clsFqcn = null;
                            if ($rawCls === 'self') {
                                $clsFqcn = $this->currentClass();
                            } elseif ($rawCls === 'static') {
                                $cur = $this->currentClass();
                                $curMeta = $cur !== null ? ($this->classMeta[strtolower($cur)] ?? null) : null;
                                if ($curMeta !== null && ($curMeta['isFinalClass'] ?? false)) {
                                    $clsFqcn = $cur;
                                }
                            } elseif ($rawCls !== 'parent') {
                                $r = $node->class->getAttribute('resolvedName');
                                $clsFqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $node->class->toString();
                            }

                            if ($clsFqcn !== null && classLikeExists($clsFqcn, $this->workspaceClasses)) {
                                $cap = collectClassCapabilities($clsFqcn, $this->classMeta);
                                if (isset($cap['methodSig']['__construct'])) {
                                    $target = count($node->args) === 0 ? $node : $node->class;
                                    checkCallArguments($node->args, $cap['methodSig']['__construct'], $target, $this->emitNodeDiag);
                                }
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\ClassConstFetch && $node->class instanceof \\PhpParser\\Node\\Name) {
                        $this->checkClassRef($node->class);
                        if ($node->name instanceof \\PhpParser\\Node\\Identifier && $node->name->toLowerString() !== 'class') {
                            $rawCls = strtolower($node->class->toString());
                            if ($rawCls === 'self' || $rawCls === 'static') {
                                $clsFqcn = $this->currentClass();
                            } elseif ($rawCls === 'parent') {
                                $cur = $this->currentClass();
                                $curMeta = $cur ? ($this->classMeta[strtolower($cur)] ?? null) : null;
                                $clsFqcn = $curMeta['parents'][0] ?? null;
                            } else {
                                $r = $node->class->getAttribute('resolvedName');
                                $clsFqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $node->class->toString();
                            }
                            if ($clsFqcn !== null && classLikeExists($clsFqcn, $this->workspaceClasses)) {
                                $cap = collectClassCapabilities($clsFqcn, $this->classMeta);
                                $cName = $node->name->toString();
                                $visEntry = $cap['constVis'][$cName] ?? null;
                                if ($visEntry === null) {
                                    $curCls = $this->currentClass();
                                    $curMeta = $curCls !== null ? ($this->classMeta[strtolower($curCls)] ?? null) : null;
                                    $clsMetaEntry = $this->classMeta[strtolower(ltrim($clsFqcn, '\\\\'))] ?? null;
                                    $skipForStatic = $rawCls === 'static' && !empty($clsMetaEntry) && empty($clsMetaEntry['isFinalClass']);
                                    $skipForTrait = ($rawCls === 'self' || $rawCls === 'static') && !empty($curMeta['isTrait']);
                                    if ($cap['known'] && empty($cap['hasUnknownParent']) && !$skipForStatic && !$skipForTrait) {
                                        ($this->emitNodeDiag)($node->name, 'error', "Undefined constant {$clsFqcn}::{$cName}");
                                    }
                                } elseif (!isPhpMemberAccessible($visEntry['visibility'], $visEntry['owner'], $this->currentClass(), $this->classMeta)) {
                                    ($this->emitNodeDiag)($node->name, 'error', "Cannot access {$visEntry['visibility']} constant {$clsFqcn}::{$cName}");
                                }
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\Instanceof_ && $node->class instanceof \\PhpParser\\Node\\Name) {
                        $this->checkClassRef($node->class);
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\TraitUse) {
                        foreach ($node->traits as $tr) $this->checkClassRef($tr);
                    } elseif ($node instanceof \\PhpParser\\Node\\Stmt\\Catch_) {
                        foreach ($node->types as $t) $this->checkClassRef($t);
                        if ($node->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($node->var->name)) {
                            $this->writeVarIds[spl_object_id($node->var)] = true;
                            $this->defineVar($node->var->name);
                        }
                        if ($node->var instanceof \\PhpParser\\Node\\Expr\\Variable && is_string($node->var->name) && count($node->types) === 1) {
                            $r = $node->types[0]->getAttribute('resolvedName');
                            $idx = count($this->varScopeStack) - 1;
                            $this->varScopeStack[$idx][$node->var->name] = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $node->types[0]->toString();
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Attribute && $node->name instanceof \\PhpParser\\Node\\Name) {
                        $this->checkClassRef($node->name);
                    } elseif ($node instanceof \\PhpParser\\Node\\Param || $node instanceof \\PhpParser\\Node\\Stmt\\Property || $node instanceof \\PhpParser\\Node\\Stmt\\ClassConst) {
                        $this->checkTypeNodes($node->type);
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\FuncCall && $node->name instanceof \\PhpParser\\Node\\Name) {
                        $raw = $node->name->toString();
                        if (strtolower(ltrim($raw, '\\\\')) === 'extract') {
                            $this->scopeDisabledStack[count($this->scopeDisabledStack) - 1] = true;
                        }
                        if (
                            strtolower(ltrim($raw, '\\\\')) === 'define' &&
                            !$node->isFirstClassCallable() &&
                            isset($node->args[0]) &&
                            $node->args[0] instanceof \\PhpParser\\Node\\Arg &&
                            $node->args[0]->value instanceof \\PhpParser\\Node\\Scalar\\String_
                        ) {
                            $defName = ltrim($node->args[0]->value->value, '\\\\');
                            if ($defName !== '') {
                                $this->workspaceConstants[strtolower($defName)] = [
                                    'name' => $defName,
                                    'fqcn' => $defName,
                                    'namespace' => '',
                                    'file' => '',
                                    'line' => $node->getStartLine(),
                                    'signature' => 'const ' . $defName,
                                ];
                            }
                        }
                        $isFq = $node->name instanceof \\PhpParser\\Node\\Name\\FullyQualified;
                        $isUnqualified = !$isFq && !str_contains($raw, '\\\\');
                        $nsName = $nsCtx['name'] ?? '';
                        $fnImports = $nsCtx['fnImports'] ?? [];

                        if ($isFq) {
                            $fqcn = ltrim($raw, '\\\\');
                            $exists = isset($this->workspaceFunctions[strtolower($fqcn)]) || function_exists($fqcn);
                        } elseif ($isUnqualified) {
                            $rawLower = strtolower($raw);
                            if (isset($fnImports[$rawLower])) {
                                $fqcn = $fnImports[$rawLower];
                                $exists = isset($this->workspaceFunctions[strtolower($fqcn)]) || function_exists($fqcn);
                            } else {
                                $namespaced = $nsName !== '' ? $nsName . '\\\\' . $raw : $raw;
                                $fqcn = $namespaced;
                                $exists = isset($this->workspaceFunctions[strtolower($namespaced)])
                                    || isset($this->workspaceFunctions[$rawLower])
                                    || function_exists($namespaced)
                                    || function_exists($raw);
                            }
                        } else {
                            $r = $node->name->getAttribute('resolvedName');
                            $fqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : ($nsName !== '' ? $nsName . '\\\\' . $raw : $raw);
                            $exists = isset($this->workspaceFunctions[strtolower($fqcn)]) || function_exists($fqcn);
                        }

                        if (!$exists) {
                            $parts = explode('\\\\', $raw);
                            $shortName = end($parts);
                            $suggestion = findImportSuggestion($shortName, $fqcn, $this->workspaceFnByShort, true);
                            $msg = $suggestion !== null
                                ? "Undefined function \\"{$fqcn}()\\". Did you mean \\"{$suggestion}()\\"?"
                                : "Undefined function \\"{$fqcn}()\\"";
                            $fix = ($suggestion !== null && !$isFq)
                                ? ['kind' => 'import-function', 'fqcn' => $suggestion, 'shortName' => $shortName, 'line' => max(1, $node->name->getStartLine())]
                                : null;
                            ($this->emitNodeDiag)($node->name, 'error', $msg, $fix);
                        } else {
                            $fnMeta = $this->workspaceFunctions[strtolower($fqcn)] ?? $this->workspaceFunctions[strtolower($raw)] ?? null;
                            if ($fnMeta === null && (function_exists($fqcn) || function_exists($raw))) {
                                $resolvedFnName = function_exists($fqcn) ? $fqcn : $raw;
                                $this->referencedBuiltinFunctions[strtolower($resolvedFnName)] = $resolvedFnName;
                            }
                            if (!$node->isFirstClassCallable()) {
                                if ($fnMeta !== null && !empty($fnMeta['byRefParams'])) {
                                    $this->markByRefArgs($node->args, $fnMeta['byRefParams']);
                                } elseif (function_exists($fqcn) || function_exists($raw)) {
                                    try {
                                        $rf = new \\ReflectionFunction(function_exists($fqcn) ? $fqcn : $raw);
                                        $refMap = [];
                                        foreach ($rf->getParameters() as $pi => $rp) {
                                            if ($rp->isPassedByReference()) $refMap[$pi] = true;
                                        }
                                        if (!empty($refMap)) $this->markByRefArgs($node->args, $refMap);
                                    } catch (\\Throwable $e) {
                                    }
                                }
                                if ($fnMeta !== null && isset($fnMeta['sig'])) {
                                    checkCallArguments($node->args, $fnMeta['sig'], $node->name, $this->emitNodeDiag);
                                } elseif (function_exists($fqcn) || function_exists($raw)) {
                                    try {
                                        $resolvedFnName = function_exists($fqcn) ? $fqcn : $raw;
                                        $rf = new \\ReflectionFunction($resolvedFnName);
                                        checkCallArguments($node->args, buildReflectionCallableSig('', $resolvedFnName, $rf), $node->name, $this->emitNodeDiag);
                                    } catch (\\Throwable $e) {
                                    }
                                }
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\StaticCall && $node->class instanceof \\PhpParser\\Node\\Name) {
                        $this->checkClassRef($node->class);
                        if ($node->name instanceof \\PhpParser\\Node\\Identifier) {
                            $rawCls = strtolower($node->class->toString());
                            $isParent = $rawCls === 'parent';
                            if ($rawCls === 'self' || $rawCls === 'static') {
                                $clsFqcn = $this->currentClass();
                            } elseif ($isParent) {
                                $cur = $this->currentClass();
                                $curMeta = $cur ? ($this->classMeta[strtolower($cur)] ?? null) : null;
                                $clsFqcn = $curMeta['parents'][0] ?? null;
                            } else {
                                $r = $node->class->getAttribute('resolvedName');
                                $clsFqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $node->class->toString();
                            }

                            if ($clsFqcn !== null && classLikeExists($clsFqcn, $this->workspaceClasses)) {
                                $cap = collectClassCapabilities($clsFqcn, $this->classMeta);
                                $mName = $node->name->toString();
                                $mLower = strtolower($mName);
                                if ($cap['known'] && !$cap['skipStaticMethods']) {
                                    $found = array_key_exists($mLower, $cap['staticMethods'])
                                        || (($isParent || $rawCls === 'self' || $rawCls === 'static') && array_key_exists($mLower, $cap['methods']));
                                    if (!$found) {
                                        ($this->emitNodeDiag)($node->name, 'error', "Undefined static method {$clsFqcn}::{$mName}()");
                                    } else {
                                        $visEntry = $cap['staticMethodVis'][$mLower]
                                            ?? (($isParent || $rawCls === 'self' || $rawCls === 'static') ? ($cap['methodVis'][$mLower] ?? null) : null);
                                        if ($visEntry !== null && !isPhpMemberAccessible($visEntry['visibility'], $visEntry['owner'], $this->currentClass(), $this->classMeta)) {
                                            ($this->emitNodeDiag)($node->name, 'error', "Call to {$visEntry['visibility']} method {$clsFqcn}::{$mName}()");
                                        } elseif (!$node->isFirstClassCallable()) {
                                            $sSig = $cap['staticMethodSig'][$mLower]
                                                ?? (($isParent || $rawCls === 'self' || $rawCls === 'static') ? ($cap['methodSig'][$mLower] ?? null) : null);
                                            if ($sSig !== null) {
                                                checkCallArguments($node->args, $sSig, $node->name, $this->emitNodeDiag);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\StaticPropertyFetch && $node->class instanceof \\PhpParser\\Node\\Name) {
                        $this->checkClassRef($node->class);
                        if ($node->name instanceof \\PhpParser\\Node\\VarLikeIdentifier) {
                            $rawCls = strtolower($node->class->toString());
                            if ($rawCls === 'self' || $rawCls === 'static') {
                                $clsFqcn = $this->currentClass();
                            } elseif ($rawCls === 'parent') {
                                $cur = $this->currentClass();
                                $curMeta = $cur ? ($this->classMeta[strtolower($cur)] ?? null) : null;
                                $clsFqcn = $curMeta['parents'][0] ?? null;
                            } else {
                                $r = $node->class->getAttribute('resolvedName');
                                $clsFqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $node->class->toString();
                            }
                            if ($clsFqcn !== null && classLikeExists($clsFqcn, $this->workspaceClasses)) {
                                $cap = collectClassCapabilities($clsFqcn, $this->classMeta);
                                $pName = $node->name->toString();
                                $isWrite = isset($this->writePropIds[spl_object_id($node)]);
                                $existsInClass = array_key_exists($pName, $cap['staticProperties']);
                                if ($cap['known'] && !$cap['skipProperties'] && !$existsInClass) {
                                    ($this->emitNodeDiag)($node->name, 'error', 'Undefined static property ' . $clsFqcn . '::$' . $pName);
                                } elseif ($existsInClass) {
                                    $visEntry = $cap['staticPropVis'][$pName] ?? null;
                                    if ($visEntry !== null) {
                                        if (!isPhpMemberAccessible($visEntry['visibility'], $visEntry['owner'], $this->currentClass(), $this->classMeta)) {
                                            ($this->emitNodeDiag)($node->name, 'error', 'Cannot access ' . $visEntry['visibility'] . ' property ' . $clsFqcn . '::$' . $pName);
                                        } elseif ($isWrite) {
                                            $setVis = $visEntry['setVisibility'] ?? $visEntry['visibility'];
                                            if (!isPhpMemberAccessible($setVis, $visEntry['owner'], $this->currentClass(), $this->classMeta)) {
                                                $msg = !empty($visEntry['isReadonly'])
                                                    ? 'Cannot modify readonly property ' . $clsFqcn . '::$' . $pName
                                                    : 'Cannot modify ' . $setVis . '(set) property ' . $clsFqcn . '::$' . $pName;
                                                ($this->emitNodeDiag)($node->name, 'error', $msg);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } elseif ($node instanceof \\PhpParser\\Node\\Expr\\ConstFetch) {
                        $raw = $node->name->toString();
                        $rawLower = strtolower($raw);
                        if (
                            $rawLower !== 'true' &&
                            $rawLower !== 'false' &&
                            $rawLower !== 'null' &&
                            !in_array($rawLower, ['stdin', 'stdout', 'stderr'], true)
                        ) {
                            $isFq = $node->name instanceof \\PhpParser\\Node\\Name\\FullyQualified;
                            $isUnqualified = !$isFq && !str_contains($raw, '\\\\');
                            $nsName = $nsCtx['name'] ?? '';
                            $constImports = $nsCtx['constImports'] ?? [];
                            $namespaced = $nsName !== '' ? $nsName . '\\\\' . $raw : $raw;

                            if ($isFq) {
                                $fqcn = ltrim($raw, '\\\\');
                                $exists = isset($this->workspaceConstants[strtolower($fqcn)]) || defined($fqcn);
                            } elseif ($isUnqualified) {
                                if (isset($constImports[$rawLower])) {
                                    $fqcn = $constImports[$rawLower];
                                    $exists = isset($this->workspaceConstants[strtolower($fqcn)]) || defined($fqcn);
                                } else {
                                    $fqcn = $namespaced;
                                    $exists = isset($this->workspaceConstants[strtolower($namespaced)])
                                        || isset($this->workspaceConstants[$rawLower])
                                        || defined($namespaced)
                                        || defined($raw);
                                }
                            } else {
                                $r = $node->name->getAttribute('resolvedName');
                                $fqcn = $r instanceof \\PhpParser\\Node\\Name ? $r->toString() : $namespaced;
                                $exists = isset($this->workspaceConstants[strtolower($fqcn)]) || defined($fqcn);
                            }

                            if (!$exists) {
                                ($this->emitNodeDiag)($node, 'error', "Undefined constant \\"{$fqcn}\\"");
                            } else {
                                $resolvedC = $fqcn;
                                if ($isUnqualified && !isset($constImports[$rawLower]) && $nsName !== '' && !isset($this->workspaceConstants[strtolower($namespaced)]) && !defined($namespaced)) {
                                    $resolvedC = $raw;
                                }
                                if (!isset($this->workspaceConstants[strtolower($resolvedC)]) && defined($resolvedC)) {
                                    $this->referencedBuiltinConstants[strtolower($resolvedC)] = $resolvedC;
                                }
                            }
                        }
                    } elseif (
                        ($node instanceof \\PhpParser\\Node\\Expr\\MethodCall || $node instanceof \\PhpParser\\Node\\Expr\\NullsafeMethodCall) &&
                        $node->name instanceof \\PhpParser\\Node\\Identifier
                    ) {
                        $idx = count($this->varScopeStack) - 1;
                        $recvType = ($this->resolveExpr)($node->var, $this->varScopeStack[$idx], $this->currentClass(), $nsCtx);
                        if ($recvType !== null) {
                            $recvType = expandPhpTypeAliases($recvType, $this->workspaceTypeAliases, $this->classMeta, $this->activeFile, $node->getStartLine());
                            [$baseCls] = parseGenericExpr($recvType);
                            if (classLikeExists($baseCls, $this->workspaceClasses)) {
                                $cap = collectClassCapabilities($baseCls, $this->classMeta);
                                $mName = $node->name->toString();
                                $mLower = strtolower($mName);
                                $existsInClass = array_key_exists($mLower, $cap['methods']) || array_key_exists($mLower, $cap['staticMethods']);
                                if ($cap['known'] && !$cap['skipInstanceMethods'] && !$existsInClass) {
                                    ($this->emitNodeDiag)($node->name, 'error', "Undefined method {$baseCls}::{$mName}()");
                                } elseif ($existsInClass && !$cap['skipInstanceMethods']) {
                                    $visEntry = $cap['methodVis'][$mLower] ?? $cap['staticMethodVis'][$mLower] ?? null;
                                    if ($visEntry !== null && !isPhpMemberAccessible($visEntry['visibility'], $visEntry['owner'], $this->currentClass(), $this->classMeta)) {
                                        ($this->emitNodeDiag)($node->name, 'error', "Call to {$visEntry['visibility']} method {$baseCls}::{$mName}()");
                                    } elseif (!$node->isFirstClassCallable()) {
                                        $mSig = $cap['methodSig'][$mLower] ?? $cap['staticMethodSig'][$mLower] ?? null;
                                        if ($mSig !== null) {
                                            checkCallArguments($node->args, $mSig, $node->name, $this->emitNodeDiag);
                                        }
                                    }
                                }
                            }
                        }
                    } elseif (
                        ($node instanceof \\PhpParser\\Node\\Expr\\PropertyFetch || $node instanceof \\PhpParser\\Node\\Expr\\NullsafePropertyFetch) &&
                        $node->name instanceof \\PhpParser\\Node\\Identifier
                    ) {
                        $idx = count($this->varScopeStack) - 1;
                        $recvType = ($this->resolveExpr)($node->var, $this->varScopeStack[$idx], $this->currentClass(), $nsCtx);
                        if ($recvType !== null) {
                            $recvType = expandPhpTypeAliases($recvType, $this->workspaceTypeAliases, $this->classMeta, $this->activeFile, $node->getStartLine());
                            [$baseCls] = parseGenericExpr($recvType);
                            if (classLikeExists($baseCls, $this->workspaceClasses)) {
                                $cap = collectClassCapabilities($baseCls, $this->classMeta);
                                $pName = $node->name->toString();
                                $isWrite = isset($this->writePropIds[spl_object_id($node)]);
                                $existsInClass = array_key_exists($pName, $cap['properties']);
                                if ($cap['known'] && !$cap['skipProperties'] && !$existsInClass) {
                                    ($this->emitNodeDiag)($node->name, 'error', 'Undefined property ' . $baseCls . '::$' . $pName);
                                } elseif ($existsInClass) {
                                    $visEntry = $cap['propVis'][$pName] ?? null;
                                    if ($visEntry !== null) {
                                        $canRead = isPhpMemberAccessible($visEntry['visibility'], $visEntry['owner'], $this->currentClass(), $this->classMeta);
                                        if (!$canRead && !$cap['hasGet'] && !($isWrite && $cap['hasSet'])) {
                                            ($this->emitNodeDiag)($node->name, 'error', 'Cannot access ' . $visEntry['visibility'] . ' property ' . $baseCls . '::$' . $pName);
                                        } elseif ($isWrite && !$cap['hasSet']) {
                                            $setVis = $visEntry['setVisibility'] ?? $visEntry['visibility'];
                                            if (!isPhpMemberAccessible($setVis, $visEntry['owner'], $this->currentClass(), $this->classMeta)) {
                                                $msg = !empty($visEntry['isReadonly'])
                                                    ? 'Cannot modify readonly property ' . $baseCls . '::$' . $pName
                                                    : 'Cannot modify ' . $setVis . '(set) property ' . $baseCls . '::$' . $pName;
                                                ($this->emitNodeDiag)($node->name, 'error', $msg);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if ($node instanceof \\PhpParser\\Node\\Expr\\Variable) {
                        if (!is_string($node->name)) {
                            $this->scopeDisabledStack[count($this->scopeDisabledStack) - 1] = true;
                        } else {
                            if ($node->name === 'this' && !end($this->objectContextStack)) {
                                ($this->emitNodeDiag)($node, 'error', 'Using $this when not in object context');
                            }
                            $oid = spl_object_id($node);
                            $topIdx = count($this->definedScopeStack) - 1;
                            if (
                                !$this->scopeDisabledStack[$topIdx] &&
                                !isset($this->writeVarIds[$oid]) &&
                                !isset($this->suppressUndefIds[$oid]) &&
                                !$this->isSuperglobal($node->name) &&
                                !isset($this->definedScopeStack[$topIdx][$node->name])
                            ) {
                                $sug = suggestDefinedVar($node->name, $this->definedScopeStack[$topIdx]);
                                $msg = $sug !== null
                                    ? 'Undefined variable "$' . $node->name . '". Did you mean "$' . $sug . '"?'
                                    : 'Undefined variable "$' . $node->name . '"';
                                ($this->emitNodeDiag)($node, 'error', $msg);
                            }
                        }
                    }

                    return null;
                }

                public function leaveNode(\\PhpParser\\Node $node) {
                    if (
                        ($node instanceof \\PhpParser\\Node\\Expr\\MethodCall || $node instanceof \\PhpParser\\Node\\Expr\\NullsafeMethodCall) &&
                        $node->var instanceof \\PhpParser\\Node\\Expr\\Variable &&
                        is_string($node->var->name) &&
                        $node->name instanceof \\PhpParser\\Node\\Identifier &&
                        !$node->isFirstClassCallable() &&
                        !empty($node->args)
                    ) {
                        $idx = count($this->varScopeStack) - 1;
                        $vName = $node->var->name;
                        $recvType = $vName === 'this'
                            ? $this->currentClass()
                            : ($this->varScopeStack[$idx][$vName] ?? null);
                        if ($recvType !== null && !str_contains($recvType, '<')) {
                            [$baseCls] = parseGenericExpr($recvType);
                            $cap = collectClassCapabilities($baseCls, $this->classMeta);
                            $mLower = strtolower($node->name->toString());
                            if (!empty($cap['templateParams']) && isset($cap['methodParams'][$mLower])) {
                                $nsCtx = ($this->findNsCtx)($node->getStartLine());
                                $bindings = inferTemplateBindingsFromArgs(
                                    $node->args,
                                    $cap['methodParams'][$mLower],
                                    $cap['templateParams'],
                                    fn($e) => ($this->resolveExpr)($e, $this->varScopeStack[$idx], $this->currentClass(), $nsCtx)
                                );
                                $specialized = buildSpecializedClassType($baseCls, $cap['templateParams'], $bindings);
                                if ($specialized !== null && $vName !== 'this') {
                                    $this->varScopeStack[$idx][$vName] = $specialized;
                                }
                            }
                        }
                    }
                    if ($node instanceof \\PhpParser\\Node\\Expr\\Assign || $node instanceof \\PhpParser\\Node\\Expr\\AssignRef) {
                        $oid = spl_object_id($node);
                        if (isset($this->pendingAssignNames[$oid])) {
                            foreach ($this->pendingAssignNames[$oid] as $n) {
                                $this->defineVar($n);
                            }
                            unset($this->pendingAssignNames[$oid]);
                        }
                    }
                    if ($node instanceof \\PhpParser\\Node\\Stmt\\Namespace_) {
                        array_pop($this->nsStack);
                    }
                    if (
                        $node instanceof \\PhpParser\\Node\\Stmt\\Class_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\Interface_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\Trait_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\Enum_
                    ) {
                        array_pop($this->classStack);
                        array_pop($this->classTemplatesStack);
                        array_pop($this->aliasScopeStack);
                    }
                    if (
                        $node instanceof \\PhpParser\\Node\\Stmt\\Function_ ||
                        $node instanceof \\PhpParser\\Node\\Stmt\\ClassMethod ||
                        $node instanceof \\PhpParser\\Node\\Expr\\Closure ||
                        $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction ||
                        (class_exists(\\PhpParser\\Node\\PropertyHook::class) && $node instanceof \\PhpParser\\Node\\PropertyHook)
                    ) {
                        if (
                            $node instanceof \\PhpParser\\Node\\Stmt\\Function_ ||
                            $node instanceof \\PhpParser\\Node\\Stmt\\ClassMethod ||
                            $node instanceof \\PhpParser\\Node\\Expr\\Closure ||
                            $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction
                        ) {
                            $topVars = end($this->varScopeStack);
                            if (!empty($topVars)) {
                                $prefixed = [];
                                foreach ($topVars as $vk => $vt) {
                                    $prefixed['$' . $vk] = $vt;
                                }
                                $this->activeFileScopes[] = [
                                    'startLine' => $node->getStartLine(),
                                    'endLine' => $node->getEndLine(),
                                    'varTypes' => $prefixed,
                                ];
                            }
                        }
                        if (
                            $node instanceof \\PhpParser\\Node\\Stmt\\Function_ ||
                            $node instanceof \\PhpParser\\Node\\Stmt\\ClassMethod ||
                            $node instanceof \\PhpParser\\Node\\Expr\\Closure ||
                            $node instanceof \\PhpParser\\Node\\Expr\\ArrowFunction
                        ) {
                            array_pop($this->aliasScopeStack);
                        }
                        array_pop($this->varScopeStack);
                        array_pop($this->definedScopeStack);
                        array_pop($this->scopeDisabledStack);
                        array_pop($this->objectContextStack);
                    }
                    return null;
                }
            };

            $walkTraverser = new \\PhpParser\\NodeTraverser();
            $walkTraverser->addVisitor($checkVisitor);
            $walkTraverser->traverse($ast);

            $activeFileScopes = $checkVisitor->activeFileScopes;
            $topGlobalVars = $checkVisitor->varScopeStack[0] ?? [];
            if (!empty($topGlobalVars)) {
                $prefixedGlobal = [];
                foreach ($topGlobalVars as $vk => $vt) {
                    $prefixedGlobal['$' . $vk] = $vt;
                }
                $activeFileScopes[] = [
                    'startLine' => 1,
                    'endLine' => substr_count($source, "\\n") + 1,
                    'varTypes' => $prefixedGlobal,
                ];
            }
            $referencedBuiltins = $checkVisitor->referencedBuiltins;
            $referencedBuiltinFunctions = $checkVisitor->referencedBuiltinFunctions;
            $referencedBuiltinConstants = $checkVisitor->referencedBuiltinConstants;
            foreach ($nsContexts as $ctx) {
                foreach ($ctx['imports'] ?? [] as $impFqcn) {
                    $cleanImp = ltrim($impFqcn, '\\\\');
                    $impLower = strtolower($cleanImp);
                    if (!isset($workspaceClasses[$impLower]) && classLikeExists($cleanImp, $workspaceClasses)) {
                        $referencedBuiltins[$impLower] = $cleanImp;
                    }
                }
                foreach ($ctx['fnImports'] ?? [] as $impFn) {
                    $cleanFn = ltrim($impFn, '\\\\');
                    if (!isset($workspaceFunctions[strtolower($cleanFn)]) && function_exists($cleanFn)) {
                        $referencedBuiltinFunctions[strtolower($cleanFn)] = $cleanFn;
                    }
                }
                foreach ($ctx['rawConstImports'] ?? [] as $impConst) {
                    $cleanC = ltrim($impConst, '\\\\');
                    if (!isset($workspaceConstants[strtolower($cleanC)]) && defined($cleanC)) {
                        $referencedBuiltinConstants[strtolower($cleanC)] = $cleanC;
                    }
                }
            }
        }
    } catch (\\Throwable $e) {
    }
}

$checkedTags = [
    '@param' => true, '@phpstan-param' => true, '@psalm-param' => true,
    '@return' => true, '@phpstan-return' => true, '@psalm-return' => true,
    '@var' => true, '@phpstan-var' => true, '@psalm-var' => true,
    '@template' => true, '@phpstan-template' => true, '@psalm-template' => true,
    '@template-covariant' => true, '@phpstan-template-covariant' => true, '@psalm-template-covariant' => true,
    '@template-contravariant' => true, '@phpstan-template-contravariant' => true, '@psalm-template-contravariant' => true,
    '@template-bind' => true, '@phpstan-template-bind' => true, '@psalm-template-bind' => true,
    '@extends' => true, '@template-extends' => true, '@phpstan-extends' => true, '@psalm-extends' => true,
    '@implements' => true, '@template-implements' => true, '@phpstan-implements' => true, '@psalm-implements' => true,
    '@use' => true, '@template-use' => true, '@phpstan-use' => true, '@psalm-use' => true,
    '@self-out' => true, '@phpstan-self-out' => true, '@psalm-self-out' => true,
    '@this-out' => true, '@phpstan-this-out' => true, '@psalm-this-out' => true,
    '@param-out' => true, '@phpstan-param-out' => true, '@psalm-param-out' => true,
    '@phpstan-type' => true, '@psalm-type' => true,
    '@phpstan-import-type' => true, '@psalm-import-type' => true,
    '@property' => true, '@phpstan-property' => true, '@psalm-property' => true,
    '@property-read' => true, '@phpstan-property-read' => true, '@psalm-property-read' => true,
    '@property-write' => true, '@phpstan-property-write' => true, '@psalm-property-write' => true,
    '@method' => true, '@phpstan-method' => true, '@psalm-method' => true,
    '@throws' => true,
];

$builtinDocTypes = [
    'int' => true, 'integer' => true, 'string' => true, 'float' => true, 'double' => true,
    'bool' => true, 'boolean' => true, 'array' => true, 'object' => true, 'mixed' => true,
    'void' => true, 'never' => true, 'null' => true, 'true' => true, 'false' => true,
    'callable' => true, 'pure-callable' => true, 'closure' => true, 'pure-closure' => true,
    'static-closure' => true, 'iterable' => true, 'resource' => true, 'open-resource' => true,
    'closed-resource' => true, 'numeric' => true, 'number' => true, 'scalar' => true,
    'array-key' => true, 'truthy' => true, 'falsy' => true, 'falsey' => true,
    'self' => true, 'static' => true, 'parent' => true, '$this' => true, 'this' => true,
    'positive-int' => true, 'negative-int' => true, 'non-negative-int' => true,
    'non-positive-int' => true, 'non-zero-int' => true, 'unsigned-int' => true,
    'int-mask' => true, 'int-mask-of' => true, 'min' => true, 'max' => true,
    'positive-float' => true, 'negative-float' => true, 'non-negative-float' => true,
    'non-positive-float' => true, 'non-zero-float' => true, 'finite-float' => true,
    'non-empty-string' => true, 'numeric-string' => true, 'lowercase-string' => true,
    'uppercase-string' => true, 'non-empty-lowercase-string' => true,
    'non-empty-uppercase-string' => true, 'truthy-string' => true, 'literal-string' => true,
    'callable-string' => true, 'class-string' => true, 'class-string-map' => true, 'interface-string' => true,
    'trait-string' => true, 'enum-string' => true,
    'list' => true, 'non-empty-list' => true, 'non-empty-array' => true,
    'key-of' => true, 'value-of' => true, 'new' => true, 'stdclass' => true,
    'covariant' => true, 'contravariant' => true,
    'non-falsy-string' => true,
    'never-return' => true,
    'never-returns' => true,
    'no-return' => true,
    'static-pure-closure' => true,
    'non-empty-array-list' => true,
];

try {
    $findNsForLine = function (int $line) use ($nsContexts): array {
        foreach ($nsContexts as $ctx) {
            if ($line >= $ctx['startLine'] && $line <= $ctx['endLine']) {
                return $ctx;
            }
        }
        return ['name' => '', 'imports' => [], 'fnImports' => []];
    };

    $scopedSymbols = [];
    foreach ($scopedDocMeta as $meta) {
        $nsCtxForMeta = $findNsForLine($meta['startLine']);
        $harvested = harvestDocAliasesAndTemplates(
            $meta['doc'],
            $meta['docStartLine'],
            $docLexer,
            $phpDocParser,
            $nsCtxForMeta,
            [
                'file' => $activeFile,
                'scopeKind' => $meta['kind'],
                'scopeStartLine' => $meta['docStartLine'],
                'scopeEndLine' => $meta['endLine'],
                'ownerFqcn' => $meta['ownerFqcn'],
                'ownerParent' => $meta['ownerParent'],
            ]
        );
        if ($meta['kind'] === 'closure' && !empty($harvested['serialized'])) {
            foreach ($harvested['serialized'] as $sa) {
                $workspaceTypeAliases[] = $sa;
            }
        }
        $scopedSymbols[] = [
            'startLine' => $meta['startLine'],
            'endLine' => $meta['endLine'],
            'kind' => $meta['kind'],
            'ownerFqcn' => $meta['ownerFqcn'],
            'ownerParent' => $meta['ownerParent'],
            'templates' => $harvested['templates'],
            'aliases' => $harvested['aliases'],
        ];
    }

    $tokens = \\PhpToken::tokenize($source);
    foreach ($tokens as $tok) {
        if ($isStubFile || $hasTphpSyntaxError) {
            continue;
        }
        if ($tok->id !== T_DOC_COMMENT) {
            continue;
        }
        $docText = $tok->text;
        $docTokens = new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($docText));
        $docNode = $phpDocParser->parse($docTokens);
        $docLines = explode("\\n", $docText);
        $docStartLine = $tok->line;

        $nsCtx = $findNsForLine($docStartLine);
        $localTemplates = [];
        $localAliases = [];
        $enclosingClassFqcn = null;
        $enclosingParentFqcn = null;

        $enclosingScopes = [];
        foreach ($scopedSymbols as $ss) {
            if ($docStartLine >= $ss['startLine'] && $docStartLine <= $ss['endLine']) {
                $enclosingScopes[] = $ss;
            }
        }
        usort($enclosingScopes, fn($a, $b) => ($b['endLine'] - $b['startLine']) <=> ($a['endLine'] - $a['startLine']));
        foreach ($enclosingScopes as $ss) {
            $localTemplates = $localTemplates + $ss['templates'];
            $localAliases = $localAliases + $ss['aliases'];
            if ($ss['ownerFqcn'] !== null) {
                $enclosingClassFqcn = $ss['ownerFqcn'];
                $enclosingParentFqcn = $ss['ownerParent'];
            }
        }

        $selfHarvested = harvestDocAliasesAndTemplates(
            $docText,
            $docStartLine,
            $docLexer,
            $phpDocParser,
            $nsCtx,
            ['file' => $activeFile, 'ownerFqcn' => $enclosingClassFqcn, 'ownerParent' => $enclosingParentFqcn]
        );
        $localTemplates = $localTemplates + $selfHarvested['templates'];
        $localAliases = $localAliases + $selfHarvested['aliases'];

        foreach ($docNode->getTags() as $tag) {
            if (!isset($checkedTags[$tag->name])) {
                continue;
            }

            $relLine = (int) ($tag->getAttribute('startLine') ?? 1);
            $relIdx = max(0, min(count($docLines) - 1, $relLine - 1));
            $endRelLine = (int) ($tag->getAttribute('endLine') ?? $relLine);
            $endRelIdx = max($relIdx, min(count($docLines) - 1, $endRelLine - 1));
            $fileLine = $docStartLine + $relIdx;

            $lineByteOffset = $tok->pos;
            for ($i = 0; $i < $relIdx; $i++) {
                $lineByteOffset += strlen($docLines[$i]) + 1;
            }

            if ($isStubFile) {
                continue;
            }

            if ($tag->name === '@phpstan-import-type' || $tag->name === '@psalm-import-type') {
                $rawSlice = extractRawTagSlice($docLines, $relIdx, $endRelIdx);
                $imp = parseTypeAliasImportLine($rawSlice);
                if ($imp !== null) {
                    $rawTarget = $imp['fromTarget'];
                    $fromPosInLine = strpos($docLines[$relIdx], 'from');
                    $searchStart = $fromPosInLine !== false ? $fromPosInLine + 4 : 0;

                    if ($imp['fromKind'] === 'function') {
                        $isFq = str_starts_with($rawTarget, '\\\\');
                        $cleanTarget = ltrim($rawTarget, '\\\\');
                        $targetLower = strtolower($cleanTarget);
                        $fnImports = $nsCtx['fnImports'] ?? [];
                        $nsName = $nsCtx['name'] ?? '';

                        if ($isFq) {
                            $resolvedFn = $cleanTarget;
                            $exists = isset($workspaceFunctions[$targetLower]) || function_exists($cleanTarget);
                        } elseif (!str_contains($cleanTarget, '\\\\')) {
                            if (isset($fnImports[$targetLower])) {
                                $resolvedFn = $fnImports[$targetLower];
                                $exists = isset($workspaceFunctions[strtolower($resolvedFn)]) || function_exists($resolvedFn);
                            } else {
                                $namespaced = $nsName !== '' ? $nsName . '\\\\' . $cleanTarget : $cleanTarget;
                                $resolvedFn = $namespaced;
                                $exists = isset($workspaceFunctions[strtolower($namespaced)])
                                    || isset($workspaceFunctions[$targetLower])
                                    || function_exists($namespaced)
                                    || function_exists($cleanTarget);
                            }
                        } else {
                            $segs = explode('\\\\', $cleanTarget);
                            $base = $nsCtx['imports'][strtolower($segs[0])] ?? null;
                            $resolvedFn = $base !== null
                                ? $base . '\\\\' . implode('\\\\', array_slice($segs, 1))
                                : ($nsName !== '' ? $nsName . '\\\\' . $cleanTarget : $cleanTarget);
                            $exists = isset($workspaceFunctions[strtolower($resolvedFn)]) || function_exists($resolvedFn);
                        }

                        if (!$exists) {
                            $pattern = '/(?<![A-Za-z0-9_\\x5c])' . preg_quote($rawTarget, '/') . '(?![A-Za-z0-9_])/';
                            if (preg_match($pattern, $docLines[$relIdx], $m, PREG_OFFSET_CAPTURE, $searchStart)) {
                                $bStart = $lineByteOffset + $m[0][1];
                                $bEnd = $bStart + strlen($m[0][0]);
                                $parts = explode('\\\\', $cleanTarget);
                                $shortFn = end($parts);
                                $suggestion = findImportSuggestion($shortFn, $resolvedFn, $workspaceFnByShort, true);
                                [$from, $to] = $mapByteRangeToOriginal($bStart, $bEnd);
                                $entry = [
                                    'from' => $from,
                                    'to' => $to,
                                    'severity' => 'warning',
                                    'source' => 'PHPDoc',
                                    'message' => $suggestion !== null
                                        ? "Undefined function \\"{$resolvedFn}()\\". Did you mean \\"{$suggestion}()\\"?"
                                        : "Undefined function \\"{$resolvedFn}()\\"",
                                ];
                                if ($suggestion !== null && !$isFq) {
                                    $entry['quickFix'] = [
                                        'kind' => 'import-function',
                                        'fqcn' => $suggestion,
                                        'shortName' => $shortFn,
                                        'line' => $mapGenLineToOrig($fileLine),
                                    ];
                                }
                                $diagnostics[] = $entry;
                            }
                        }
                        continue;
                    }

                    $targetLower = strtolower($rawTarget);
                    $isSelfStaticParent = in_array($targetLower, ['self', 'static', 'parent'], true);
                    if ($targetLower === 'self' || $targetLower === 'static') {
                        $resolvedCls = $enclosingClassFqcn ?? '';
                    } elseif ($targetLower === 'parent') {
                        $resolvedCls = $enclosingParentFqcn ?? '';
                    } elseif (str_starts_with($rawTarget, '\\\\')) {
                        $resolvedCls = ltrim($rawTarget, '\\\\');
                    } else {
                        $segs = explode('\\\\', $rawTarget);
                        $base = $nsCtx['imports'][strtolower($segs[0])] ?? null;
                        $resolvedCls = $base !== null
                            ? (count($segs) > 1 ? $base . '\\\\' . implode('\\\\', array_slice($segs, 1)) : $base)
                            : (($nsCtx['name'] ?? '') !== '' ? $nsCtx['name'] . '\\\\' . $rawTarget : $rawTarget);
                    }

                    if ($resolvedCls !== '' && !classLikeExists($resolvedCls, $workspaceClasses)) {
                        $pattern = '/(?<![A-Za-z0-9_\\x5c])' . preg_quote($rawTarget, '/') . '(?![A-Za-z0-9_])/';
                        if (preg_match($pattern, $docLines[$relIdx], $m, PREG_OFFSET_CAPTURE, $searchStart)) {
                            $bStart = $lineByteOffset + $m[0][1];
                            $bEnd = $bStart + strlen($m[0][0]);
                            $cleanRaw = ltrim($rawTarget, '\\\\');
                            $parts = explode('\\\\', $cleanRaw);
                            $shortName = end($parts);
                            $suggestion = findImportSuggestion($shortName, $resolvedCls, $workspaceByShort, false);
                            [$from, $to] = $mapByteRangeToOriginal($bStart, $bEnd);
                            $entry = [
                                'from' => $from,
                                'to' => $to,
                                'severity' => 'warning',
                                'source' => 'PHPDoc',
                                'message' => $suggestion !== null
                                    ? "Undefined type \\"{$resolvedCls}\\". Did you mean \\"{$suggestion}\\"?"
                                    : "Undefined type \\"{$resolvedCls}\\"",
                            ];
                            if ($suggestion !== null && !str_starts_with($rawTarget, '\\\\') && !$isSelfStaticParent) {
                                $entry['quickFix'] = [
                                    'kind' => 'import',
                                    'fqcn' => $suggestion,
                                    'shortName' => $shortName,
                                    'line' => $mapGenLineToOrig($fileLine),
                                ];
                            }
                            $diagnostics[] = $entry;
                        }
                    } elseif ($imp['fromKind'] === 'method' && $resolvedCls !== '' && $imp['fromMethod'] !== null) {
                        $cap = collectClassCapabilities($resolvedCls, $classMeta);
                        $mLower = strtolower($imp['fromMethod']);
                        if (
                            $cap['known'] &&
                            empty($cap['hasUnknownParent']) &&
                            !array_key_exists($mLower, $cap['methods']) &&
                            !array_key_exists($mLower, $cap['staticMethods'])
                        ) {
                            $ccPos = strpos($docLines[$relIdx], '::', $searchStart);
                            $mSearchStart = $ccPos !== false ? $ccPos + 2 : $searchStart;
                            $mPattern = '/(?<![A-Za-z0-9_])' . preg_quote($imp['fromMethod'], '/') . '(?![A-Za-z0-9_])/';
                            if (preg_match($mPattern, $docLines[$relIdx], $mm, PREG_OFFSET_CAPTURE, $mSearchStart)) {
                                $bStart = $lineByteOffset + $mm[0][1];
                                $bEnd = $bStart + strlen($mm[0][0]);
                                [$from, $to] = $mapByteRangeToOriginal($bStart, $bEnd);
                                $diagnostics[] = [
                                    'from' => $from,
                                    'to' => $to,
                                    'severity' => 'warning',
                                    'source' => 'PHPDoc',
                                    'message' => "Undefined method {$resolvedCls}::{$imp['fromMethod']}()",
                                ];
                            }
                        }
                    }
                    continue;
                }
            }

            if ($tag->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\InvalidTagValueNode) {
                continue;
            }

            $tagTemplates = $localTemplates;
            $typeBodySearchOffset = 0;
            $refs = [];
            $v = $tag->value;
            if (
                $tag->name === '@template-bind' ||
                $tag->name === '@phpstan-template-bind' ||
                $tag->name === '@psalm-template-bind'
            ) {
                $rawBindBody = $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\GenericTagValueNode
                    ? $v->value
                    : trim(substr(extractRawTagSlice($docLines, $relIdx, $endRelIdx), strlen($tag->name)));
                collectTemplateBindRefs($rawBindBody, $docLexer, $docTypeParser, $refs);
            } elseif (
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ParamTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ParamOutTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ReturnTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\VarTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\PropertyTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ExtendsTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ImplementsTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\UsesTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\SelfOutTagValueNode ||
                $v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\ThrowsTagValueNode
            ) {
                collectDocTypeRefs($v->type, $refs);
            } elseif ($v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TypeAliasTagValueNode) {
                $aliasTemplates = [];
                if (property_exists($v, 'templateTypes') && is_array($v->templateTypes)) {
                    foreach ($v->templateTypes as $tp) {
                        $tpRefs = [];
                        collectDocTypeRefs($tp->bound, $tpRefs);
                        if (property_exists($tp, 'default')) {
                            collectDocTypeRefs($tp->default, $tpRefs);
                        }
                        foreach (array_unique($tpRefs) as $tpIdent) {
                            $cleanTp = ltrim($tpIdent, '\\\\');
                            if (
                                $cleanTp === '' ||
                                isset($builtinDocTypes[strtolower($cleanTp)]) ||
                                isset($tagTemplates[$cleanTp]) ||
                                isset($aliasTemplates[$cleanTp]) ||
                                isset($localAliases[$cleanTp])
                            ) {
                                continue;
                            }
                            $refs[] = $tpIdent;
                        }
                        $aliasTemplates[$tp->name] = true;
                    }
                }
                $tagTemplates = $tagTemplates + $aliasTemplates;
                collectDocTypeRefs($v->type, $refs);

                $rawFirstLine = $docLines[$relIdx];
                $tagPos = strpos($rawFirstLine, $tag->name);
                if ($tagPos !== false) {
                    $afterTag = substr($rawFirstLine, $tagPos + strlen($tag->name));
                    if (preg_match('/^\\s+' . preg_quote($v->alias, '/') . '/', $afterTag, $am)) {
                        $cursor = $tagPos + strlen($tag->name) + strlen($am[0]);
                        if (isset($rawFirstLine[$cursor]) && $rawFirstLine[$cursor] === '<') {
                            $d = 0;
                            $lineLen = strlen($rawFirstLine);
                            for ($ci = $cursor; $ci < $lineLen; $ci++) {
                                if ($rawFirstLine[$ci] === '<') $d++;
                                elseif ($rawFirstLine[$ci] === '>') {
                                    $d--;
                                    if ($d === 0) {
                                        $cursor = $ci + 1;
                                        break;
                                    }
                                }
                            }
                        }
                        $typeBodySearchOffset = $cursor;
                    }
                }
            } elseif ($v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\TemplateTagValueNode) {
                collectDocTypeRefs($v->bound, $refs);
                if (property_exists($v, 'default')) {
                    collectDocTypeRefs($v->default, $refs);
                }
            } elseif ($v instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\MethodTagValueNode) {
                collectDocTypeRefs($v->returnType, $refs);
                foreach ($v->parameters as $mp) {
                    collectDocTypeRefs($mp->type, $refs);
                }
            }

            foreach (array_unique($refs) as $identName) {
                $cleanRaw = ltrim($identName, '\\\\');
                $lowerIdent = strtolower($cleanRaw);
                if (
                    $cleanRaw === '' ||
                    isset($builtinDocTypes[$lowerIdent]) ||
                    isset($tagTemplates[$cleanRaw]) ||
                    isset($localAliases[$cleanRaw])
                ) {
                    continue;
                }

                $isFq = str_starts_with($identName, '\\\\');
                if ($isFq) {
                    $resolvedFqcn = $cleanRaw;
                } else {
                    $segs = explode('\\\\', $cleanRaw);
                    $firstLower = strtolower($segs[0]);
                    if (isset($nsCtx['imports'][$firstLower])) {
                        $base = $nsCtx['imports'][$firstLower];
                        $resolvedFqcn = count($segs) > 1
                            ? $base . '\\\\' . implode('\\\\', array_slice($segs, 1))
                            : $base;
                    } elseif ($nsCtx['name'] !== '') {
                        $resolvedFqcn = $nsCtx['name'] . '\\\\' . $cleanRaw;
                    } else {
                        $resolvedFqcn = $cleanRaw;
                    }
                }

                if (classLikeExists($resolvedFqcn, $workspaceClasses)) {
                    $cleanBuiltin = ltrim($resolvedFqcn, '\\\\');
                    $lowerBuiltin = strtolower($cleanBuiltin);
                    if (!isset($workspaceClasses[$lowerBuiltin])) {
                        $referencedBuiltins[$lowerBuiltin] = $cleanBuiltin;
                    }
                    continue;
                }

                $pattern = '/(?<![A-Za-z0-9_\\x5c])' . preg_quote($identName, '/') . '(?![A-Za-z0-9_])/';
                $foundByteStart = -1;
                $foundByteEnd = -1;
                $foundLine = $fileLine;

                $scanByte = $lineByteOffset;
                for ($li = $relIdx; $li <= $endRelIdx; $li++) {
                    $lineStr = $docLines[$li];
                    $searchStart = $li === $relIdx
                        ? ($typeBodySearchOffset > 0
                            ? $typeBodySearchOffset
                            : (strpos($lineStr, $tag->name) !== false ? strpos($lineStr, $tag->name) + strlen($tag->name) : 0))
                        : 0;
                    if (preg_match($pattern, $lineStr, $m, PREG_OFFSET_CAPTURE, $searchStart)) {
                        $foundByteStart = $scanByte + $m[0][1];
                        $foundByteEnd = $foundByteStart + strlen($m[0][0]);
                        $foundLine = $docStartLine + $li;
                        break;
                    }
                    $scanByte += strlen($lineStr) + 1;
                }

                if ($foundByteStart < 0 && $typeBodySearchOffset > 0) {
                    $lineStr = $docLines[$relIdx];
                    $fallbackStart = strpos($lineStr, $tag->name) !== false ? strpos($lineStr, $tag->name) + strlen($tag->name) : 0;
                    if (preg_match($pattern, $lineStr, $m, PREG_OFFSET_CAPTURE, $fallbackStart)) {
                        $foundByteStart = $lineByteOffset + $m[0][1];
                        $foundByteEnd = $foundByteStart + strlen($m[0][0]);
                        $foundLine = $docStartLine + $relIdx;
                    }
                }

                if ($foundByteStart < 0) {
                    continue;
                }

                [$from, $to] = $mapByteRangeToOriginal($foundByteStart, $foundByteEnd);

                $parts = explode('\\\\', $cleanRaw);
                $shortName = end($parts);
                $suggestion = findImportSuggestion($shortName, $resolvedFqcn, $workspaceByShort, false);

                $entry = [
                    'from' => $from,
                    'to' => $to,
                    'severity' => 'warning',
                    'source' => 'PHPDoc',
                    'message' => $suggestion !== null
                        ? "Undefined type \\"{$resolvedFqcn}\\". Did you mean \\"{$suggestion}\\"?"
                        : "Undefined type \\"{$resolvedFqcn}\\"",
                ];

                if ($suggestion !== null && !$isFq) {
                    $entry['quickFix'] = [
                        'kind' => 'import',
                        'fqcn' => $suggestion,
                        'shortName' => $shortName,
                        'line' => $mapGenLineToOrig($foundLine),
                    ];
                }

                $diagnostics[] = $entry;
            }
        }
    }
} catch (\\Throwable $e) {
}

$serializedClasses = [];
foreach ($classMeta as $m) {
    if (($m['file'] ?? '') === '') continue;
    $serializedClasses[] = [
        'name' => $m['name'] ?? basename(str_replace('\\\\', '/', $m['fqcn'])),
        'fqcn' => $m['fqcn'],
        'namespace' => $m['namespace'] ?? '',
        'file' => $m['file'],
        'line' => $m['line'] ?? 1,
        'kind' => $m['kind'] ?? 'class',
        'isReadonly' => !empty($m['isReadonlyClass']),
        'signature' => $m['signature'] ?? ('class ' . $m['fqcn']),
        'heritageSummary' => $m['heritageSummary'] ?? null,
        'templateParams' => $m['templateParams'] ?? [],
        'templateDecls' => $m['templateDecls'] ?? [],
        'parents' => array_values(array_unique($m['parents'] ?? [])),
        'traits' => array_values(array_unique($m['traits'] ?? [])),
        'methods' => array_values($m['methodDetails'] ?? []),
        'staticMethods' => array_values($m['staticMethodDetails'] ?? []),
        'properties' => array_values($m['propertyDetails'] ?? []),
        'staticProperties' => array_values($m['staticPropertyDetails'] ?? []),
        'constants' => array_values($m['constDetails'] ?? []),
        'cases' => array_values($m['caseDetails'] ?? []),
        'isBuiltin' => false,
    ];
}

$serializedBuiltins = [];
$seenBuiltins = [];
$extraTargets = [];
$referencedBuiltins = [
    'typephp\\typephp' => 'TypePHP\\\\TypePHP',
    'typephp\\exception\\typeerror' => 'TypePHP\\\\Exception\\\\TypeError',
    'typephp\\extension\\extensioninterface' => 'TypePHP\\\\Extension\\\\ExtensionInterface',
] + ($referencedBuiltins ?? []);
$builtinQueue = array_values($referencedBuiltins ?? []);
foreach ($builtinQueue as $bFqcn) {
    $bl = strtolower(ltrim($bFqcn, '\\\\'));
    if (isset($seenBuiltins[$bl]) || isset($workspaceClasses[$bl]) || count($serializedBuiltins) >= 25) continue;
    $seenBuiltins[$bl] = true;
    $entry = serializeBuiltinClass($bFqcn, $extraTargets);
    if ($entry !== null) $serializedBuiltins[] = $entry;
}
foreach ($extraTargets as $bl => $bFqcn) {
    if (isset($seenBuiltins[$bl]) || isset($workspaceClasses[$bl]) || count($serializedBuiltins) >= 35) continue;
    $seenBuiltins[$bl] = true;
    $dummy = [];
    $entry = serializeBuiltinClass($bFqcn, $dummy);
    if ($entry !== null) $serializedBuiltins[] = $entry;
}

$serializedActiveImports = [];
foreach ($nsContexts as $ctx) {
    $serializedActiveImports[] = [
        'startLine' => $ctx['startLine'],
        'endLine' => $ctx['endLine'],
        'imports' => $ctx['rawImports'] ?? [],
        'functionImports' => $ctx['rawFnImports'] ?? [],
        'constImports' => $ctx['rawConstImports'] ?? [],
    ];
}

$allSerializedFunctions = array_values($workspaceFunctions);
foreach ($referencedBuiltinFunctions ?? [] as $bfName) {
    if (function_exists($bfName)) {
        try {
            $allSerializedFunctions[] = serializeBuiltinFunction(new \\ReflectionFunction($bfName));
        } catch (\\Throwable $e) {
        }
    }
}

$allSerializedConstants = array_values($workspaceConstants ?? []);
foreach ($referencedBuiltinConstants ?? [] as $bcName) {
    $cleanC = ltrim($bcName, '\\\\');
    $bcLower = strtolower($cleanC);
    if (!isset($workspaceConstants[$bcLower]) && defined($cleanC)) {
        $allSerializedConstants[] = [
            'name' => basename(str_replace('\\\\', '/', $cleanC)),
            'fqcn' => $cleanC,
            'namespace' => str_contains($cleanC, '\\\\') ? substr($cleanC, 0, strrpos($cleanC, '\\\\')) : '',
            'file' => '',
            'line' => 0,
            'signature' => 'const ' . $cleanC,
            'isBuiltin' => true,
        ];
    }
}

if ($activeIsTphp && !$hasTphpSyntaxError && class_exists(\\TypePHP\\Lang\\Internal\\Lsp\\GenericArityChecker::class)) {
    try {
        foreach (\\TypePHP\\Lang\\Internal\\Lsp\\GenericArityChecker::check($originalSource, $absActiveFile, null, $prefixedOpenBuffers) as $warn) {
            $r = $warn['range'];
            $diagnostics[] = [
                'from' => lspPosToUtf16Offset($originalSource, (int) $r['start']['line'], (int) $r['start']['character']),
                'to' => lspPosToUtf16Offset($originalSource, (int) $r['end']['line'], (int) $r['end']['character']),
                'severity' => 'warning',
                'source' => 'tphp',
                'message' => (string) $warn['message'],
            ];
        }
    } catch (\\Throwable $e) {
    }
    try {
        foreach (\\TypePHP\\Lang\\Internal\\Lsp\\UnusedTemplateChecker::check($originalSource) as $warn) {
            $r = $warn['range'];
            $diagnostics[] = [
                'from' => lspPosToUtf16Offset($originalSource, (int) $r['start']['line'], (int) $r['start']['character']),
                'to' => lspPosToUtf16Offset($originalSource, (int) $r['end']['line'], (int) $r['end']['character']),
                'severity' => 'warning',
                'source' => 'tphp',
                'message' => (string) $warn['message'],
            ];
        }
    } catch (\\Throwable $e) {
    }
}

if ($activeSourceMap !== null) {
    foreach ($activeFileScopes as &$sc) {
        $sc['startLine'] = $mapGenLineToOrig((int) $sc['startLine']);
        $sc['endLine'] = $mapGenLineToOrig((int) $sc['endLine']);
    }
    unset($sc);
    foreach ($serializedActiveImports as &$imp) {
        $imp['startLine'] = $mapGenLineToOrig((int) $imp['startLine']);
        $imp['endLine'] = $mapGenLineToOrig((int) $imp['endLine']);
    }
    unset($imp);
}

echo json_encode([
    'diagnostics' => $diagnostics,
    'symbols' => [
        'activeFile' => $activeFile,
        'classes' => $serializedClasses,
        'builtins' => $serializedBuiltins,
        'functions' => $allSerializedFunctions,
        'constants' => $allSerializedConstants,
        'typeAliases' => $workspaceTypeAliases ?? [],
        'activeFileImports' => $serializedActiveImports,
        'activeFileScopes' => $activeFileScopes ?? [],
    ],
]);
`;

function sanitizeOutput(text: string): string {
  if (!text) return '';

  let cleaned = text
    .replace(/\s+in \/(?:typephp|typephp-lang)\/[^\r\n]+ on line \d+/g, '')
    .replace(/\.__tphp__\.php/g, '.tphp')
    .replace(/\/workspace\/transformed\//g, '')
    .replace(/\/workspace\/files\//g, '')
    .replace(/\/workspace\/transformed\.php/g, 'playground.php')
    .replace(/\/workspace\/playground\.php/g, 'playground.php')
    .replace(/\/workspace\/transformed\.tphp/g, 'playground.tphp')
    .replace(/\/workspace\/playground\.tphp/g, 'playground.tphp')
    .replace(/transformed\.php/g, 'playground.php')
    .replace(/transformed\.tphp/g, 'playground.tphp');

  if (cleaned.includes('/workspace/runner.php')) {
    const lines = cleaned.split('\n');
    const out: string[] = [];
    let inTrace = false;
    let traceIdx = 0;

    for (const line of lines) {
      if (line.trim() === 'Stack trace:') {
        inTrace = true;
        traceIdx = 0;
        out.push(line);
        continue;
      }

      if (inTrace) {
        if (/^#\d+\s+\/workspace\/runner\.php\(\d+\):/.test(line)) {
          continue;
        }
        const traceMatch = /^#(\d+)\s+(.*)$/.exec(line);
        if (traceMatch) {
          out.push(`#${traceIdx} ${traceMatch[2]}`);
          traceIdx++;
          continue;
        }
        if (line.trim() !== '' && !line.startsWith('  thrown in ')) {
          inTrace = false;
        }
      }

      out.push(line.replace(/\/workspace\/runner\.php(?:\(\d+\))?/g, 'playground'));
    }

    cleaned = out.join('\n');
  }

  return cleaned;
}

function makeDirectory(targetPhp: PHP, dirPath: string) {
  const parts = dirPath.split('/').filter(Boolean);
  let current = '';

  for (const part of parts) {
    current += '/' + part;
    try {
      targetPhp.mkdir(current);
    } catch {}
  }
}

function removeDirectoryRecursive(targetPhp: PHP, dirPath: string) {
  try {
    if (!targetPhp.fileExists(dirPath)) return;
    const entries = targetPhp.listFiles(dirPath);
    for (const entry of entries) {
      const fullPath = `${dirPath}/${entry}`;
      if (targetPhp.isDir(fullPath)) {
        removeDirectoryRecursive(targetPhp, fullPath);
      } else {
        targetPhp.unlink(fullPath);
      }
    }
    targetPhp.rmdir(dirPath);
  } catch {}
}

function normalizeRelPath(name: string): string {
  return name
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.\//g, '')
    .replace(/\/+/g, '/');
}

function syncWorkspaceSourceFiles(targetPhp: PHP, filesMap: Record<string, string>) {
  removeDirectoryRecursive(targetPhp, '/workspace/files');
  makeDirectory(targetPhp, '/workspace/files');
  for (const [rawName, content] of Object.entries(filesMap)) {
    const cleanName = normalizeRelPath(rawName);
    if (!cleanName) continue;
    const fullPath = `/workspace/files/${cleanName}`;
    const lastSlash = fullPath.lastIndexOf('/');
    if (lastSlash > 0) {
      makeDirectory(targetPhp, fullPath.slice(0, lastSlash));
    }
    targetPhp.writeFile(fullPath, content ?? '');
  }
}

function mountWorkspaceFiles(
  targetPhp: PHP,
  code: string,
  files?: Record<string, string>,
  activeFile?: string,
  explicitEntryFile?: string
) {
  removeDirectoryRecursive(targetPhp, '/workspace/files');
  removeDirectoryRecursive(targetPhp, '/workspace/transformed');
  makeDirectory(targetPhp, '/workspace/files');
  makeDirectory(targetPhp, '/workspace/transformed');

  const isMultiPayload = files && typeof files === 'object' && Object.keys(files).length > 0;
  const singleDefaultName = activeFile && activeFile.toLowerCase().endsWith('.tphp')
    ? normalizeRelPath(activeFile)
    : 'playground.php';
  const sourceMap: Record<string, string> = isMultiPayload
    ? files
    : { [singleDefaultName]: code };

  const normalizedNames: string[] = [];
  for (const [rawName, content] of Object.entries(sourceMap)) {
    const cleanName = normalizeRelPath(rawName);
    if (!cleanName) continue;
    normalizedNames.push(cleanName);
    const fullPath = `/workspace/files/${cleanName}`;
    const lastSlash = fullPath.lastIndexOf('/');
    if (lastSlash > 0) {
      makeDirectory(targetPhp, fullPath.slice(0, lastSlash));
    }
    targetPhp.writeFile(fullPath, content ?? '');
  }

  const firstRunnable =
    normalizedNames.find(
      (n) => !n.endsWith('.stub') && !n.endsWith('.stub.php') && !n.startsWith('vendor/')
    ) ||
    normalizedNames[0] ||
    'index.php';

  const cleanExplicit = explicitEntryFile ? normalizeRelPath(explicitEntryFile) : '';
  const entryFile = isMultiPayload
    ? (cleanExplicit && normalizedNames.includes(cleanExplicit) ? cleanExplicit : firstRunnable)
    : singleDefaultName;

  const resolvedActive = activeFile ? normalizeRelPath(activeFile) : entryFile;
  const manifestActive = normalizedNames.includes(resolvedActive) ? resolvedActive : entryFile;

  targetPhp.writeFile(
    '/workspace/manifest.json',
    JSON.stringify({
      entryFile,
      activeFile: manifestActive,
      files: normalizedNames,
    })
  );
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

async function fetchBundle(
  baseUrl: string,
  onProgress: (ratio: number) => void
): Promise<{ dirs: string[]; files: Record<string, string> }> {
  const cleanBaseUrl = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const gzUrl = `${cleanBaseUrl}wasm/typephp-runtime.json.gz`;
  const fallbackUrl = `${cleanBaseUrl}wasm/typephp-runtime.json`;

  try {
    const res = await fetch(gzUrl);
    if (res.ok && res.body && typeof DecompressionStream !== 'undefined') {
      const contentLen = Number(res.headers.get('content-length')) || 450000;
      let loaded = 0;

      const monitor = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          loaded += chunk.byteLength;
          onProgress(Math.min(1, loaded / contentLen));
          controller.enqueue(chunk);
        },
      });

      const stream = res.body
        .pipeThrough(monitor)
        .pipeThrough(new DecompressionStream('gzip'));
      const text = await new Response(stream).text();
      onProgress(1);
      return JSON.parse(text);
    }
  } catch {}

  const res = await fetch(fallbackUrl);
  if (!res.ok) {
    throw new Error(`Failed to load runtime bundle (${fallbackUrl})`);
  }

  if (res.body) {
    const contentLen = Number(res.headers.get('content-length')) || 4000000;
    let loaded = 0;
    const monitor = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        onProgress(Math.min(1, loaded / contentLen));
        controller.enqueue(chunk);
      },
    });
    const text = await new Response(res.body.pipeThrough(monitor)).text();
    onProgress(1);
    const data = JSON.parse(text);
    return data.dirs && data.files ? data : { dirs: [], files: data };
  }

  const data = await res.json();
  onProgress(1);
  if (data.dirs && data.files) {
    return data;
  }

  return { dirs: [], files: data };
}

async function initRuntime(baseUrl: string) {
  let lastPercent = 0;
  let lastEmitTime = 0;

  let wasmRatio = 0;
  let bundleRatio = 0;
  let wasmCompiled = false;
  let mountRatio = 0;

  const emitProgress = (message: string, force = false) => {
    const raw =
      3 +
      wasmRatio * 67 +
      bundleRatio * 15 +
      (wasmCompiled ? 5 : 0) +
      mountRatio * 10;
    const percent = Math.max(lastPercent, Math.min(100, Math.round(raw)));
    const now = performance.now();

    if (!force && percent === lastPercent && now - lastEmitTime < 80) {
      return;
    }

    lastPercent = percent;
    lastEmitTime = now;
    self.postMessage({ type: 'STATUS', message, progress: percent });
  };

  try {
    emitProgress('Loading PHP 8.5 WebAssembly loader...', true);

    const bundlePromise = fetchBundle(baseUrl, (ratio) => {
      bundleRatio = ratio;
      if (wasmRatio === 0) {
        emitProgress('Downloading TypePHP runtime bundle...');
      }
    });

    const loaderModule: any = await getPHPLoaderModule('asyncify');
    const knownWasmBytes =
      typeof loaderModule?.dependenciesTotalSize === 'number' && loaderModule.dependenciesTotalSize > 0
        ? loaderModule.dependenciesTotalSize
        : 0;

    const nativeFetch = self.fetch.bind(self);
    self.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const response = await nativeFetch(input, init);
      const url = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;

      if (!url.includes('.wasm') || !response.ok || !response.body) {
        return response;
      }

      const encoding = response.headers.get('content-encoding');
      const headerLen = Number(response.headers.get('content-length')) || 0;
      const totalBytes = encoding
        ? (knownWasmBytes || headerLen)
        : (headerLen || knownWasmBytes);

      let loadedBytes = 0;
      const monitor = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          loadedBytes += chunk.byteLength;
          if (totalBytes > 0) {
            wasmRatio = Math.min(1, loadedBytes / totalBytes);
            emitProgress(
              `Downloading PHP 8.5 WebAssembly (${formatMb(loadedBytes)} / ${formatMb(totalBytes)} MB)...`
            );
          } else {
            wasmRatio = Math.min(0.95, loadedBytes / 10000000);
            emitProgress(`Downloading PHP 8.5 WebAssembly (${formatMb(loadedBytes)} MB)...`);
          }
          controller.enqueue(chunk);
        },
      });

      const headers = new Headers(response.headers);
      headers.delete('content-encoding');
      headers.delete('content-length');
      if (!headers.get('content-type')) {
        headers.set('content-type', 'application/wasm');
      }

      return new Response(response.body.pipeThrough(monitor), {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    };

    let runtimeId: number;
    try {
      emitProgress('Downloading PHP 8.5 WebAssembly...', true);
      runtimeId = await loadPHPRuntime(loaderModule);
    } finally {
      self.fetch = nativeFetch;
    }

    wasmRatio = 1;
    wasmCompiled = true;
    emitProgress('Compiling WebAssembly & preparing TypePHP...', true);

    php = new PHP(runtimeId);
    php.onMessage((raw: string) => {
      if (activeRunStreamId === 0) return;
      try {
        const msg = JSON.parse(raw);
        if (!msg || typeof msg !== 'object' || typeof msg.data !== 'string' || !msg.data) {
          return;
        }
        if (msg.type === 'stdout') {
          pendingStdout += msg.data;
        } else if (msg.type === 'stderr') {
          pendingStderr += msg.data;
        } else {
          return;
        }

        const runId = activeRunStreamId;
        if (performance.now() - lastStreamFlushAt >= 25) {
          flushWorkerStream(runId);
        } else if (!streamFlushTimer) {
          streamFlushTimer = setTimeout(() => flushWorkerStream(runId), 25);
        }
      } catch {}
    });
    const bundle = await bundlePromise;
    bundleRatio = 1;

    emitProgress('Mounting virtual filesystem...', true);

    for (const dir of bundle.dirs) {
      try {
        php.mkdir(dir);
      } catch {}
    }

    const entries = Object.entries(bundle.files);
    const totalFiles = entries.length || 1;
    for (let i = 0; i < entries.length; i++) {
      const [filePath, content] = entries[i];
      php.writeFile(filePath, content);
      if ((i + 1) % 25 === 0 || i === entries.length - 1) {
        mountRatio = (i + 1) / totalFiles;
        emitProgress(`Mounting virtual filesystem (${i + 1} / ${totalFiles} files)...`);
      }
    }

    makeDirectory(php, '/workspace');
    php.writeFile('/workspace/runner.php', RUNNER_PHP);
    php.writeFile('/workspace/transformer.php', TRANSFORMER_PHP);
    php.writeFile('/workspace/linter.php', LINTER_PHP);
    php.writeFile('/workspace/formatter.php', FORMATTER_PHP);
    php.writeFile('/workspace/completer.php', COMPLETER_PHP);

    mountRatio = 1;
    emitProgress('Ready (PHP 8.5 WebAssembly)', true);

    isReady = true;
    self.postMessage({ type: 'READY', version: 'PHP 8.5 (WebAssembly)', progress: 100 });
  } catch (error: any) {
    console.error('[Playground Worker Error]', error);
    self.postMessage({
      type: 'INIT_ERROR',
      error: error?.message || String(error),
    });
  }
}

async function runCode(
  code: string,
  config?: any,
  files?: Record<string, string>,
  activeFile?: string,
  runId?: number,
  entryFile?: string
) {
  if (!php || !isReady) return;

  const resolvedRunId = typeof runId === 'number' && runId > 0 ? runId : ++currentRunStreamId;
  resetStreamBuffers();
  lastStreamFlushAt = 0;
  activeRunStreamId = resolvedRunId;

  try {
    try {
      if (php.fileExists('/workspace/report.json')) {
        php.unlink('/workspace/report.json');
      }
    } catch {}

    if (config) {
      php.writeFile('/workspace/config.json', JSON.stringify(config));
    }
    mountWorkspaceFiles(php, code, files, activeFile, entryFile);

    const startTime = performance.now();
    const runResult = await php.runStream({
      scriptPath: '/workspace/runner.php',
    });

    const [stdout, stderr, exitCode] = await Promise.all([
      runResult.stdoutText,
      runResult.stderrText,
      runResult.exitCode,
    ]);

    const duration = (performance.now() - startTime).toFixed(1);
    resetStreamBuffers();
    activeRunStreamId = 0;

    let parsedReport = null;
    try {
      if (php.fileExists('/workspace/report.json')) {
        const rawReport = php.readFileAsText('/workspace/report.json');
        if (rawReport) {
          parsedReport = JSON.parse(sanitizeOutput(rawReport));
        }
      }
    } catch {}

    self.postMessage({
      type: 'RUN_RESULT',
      runId: resolvedRunId,
      stdout: sanitizeOutput(stdout),
      stderr: sanitizeOutput(stderr),
      exitCode,
      duration,
      report: parsedReport,
    });
  } catch (error: any) {
    resetStreamBuffers();
    activeRunStreamId = 0;
    self.postMessage({
      type: 'RUN_RESULT',
      runId: resolvedRunId,
      stdout: '',
      stderr: `Worker Execution Error: ${error?.message || String(error)}`,
      exitCode: 255,
      duration: '0.0',
      report: null,
    });
  }
}

async function transformCode(
  code: string,
  config?: any,
  files?: Record<string, string>,
  activeFile?: string
) {
  if (!php || !isReady) return;
  const isTphp = Boolean(activeFile && activeFile.toLowerCase().endsWith('.tphp'));
  const fallback = activeFile && files?.[activeFile] !== undefined ? files[activeFile] : code;
  try {
    if (config) {
      php.writeFile('/workspace/config.json', JSON.stringify(config));
    }
    mountWorkspaceFiles(php, code, files, activeFile);
    const runResult = await php.runStream({
      scriptPath: '/workspace/transformer.php',
    });
    const rawOut = await runResult.stdoutText;
    try {
      const parsed = JSON.parse(rawOut);
      self.postMessage({
        type: 'TRANSFORM_RESULT',
        isTphp: Boolean(parsed.isTphp),
        compiledPhp: typeof parsed.compiledPhp === 'string' ? parsed.compiledPhp : fallback,
        transformedCode: typeof parsed.transformedCode === 'string' ? parsed.transformedCode : fallback,
      });
    } catch {
      self.postMessage({
        type: 'TRANSFORM_RESULT',
        isTphp,
        compiledPhp: fallback,
        transformedCode: rawOut || fallback,
      });
    }
  } catch {
    self.postMessage({
      type: 'TRANSFORM_RESULT',
      isTphp,
      compiledPhp: fallback,
      transformedCode: fallback,
    });
  }
}

async function formatCode(code: string, activeFile: string) {
  if (!php || !isReady) return;
  try {
    php.writeFile('/workspace/format_payload.json', JSON.stringify({ code, activeFile }));
    const runResult = await php.runStream({ scriptPath: '/workspace/formatter.php' });
    const formattedCode = await runResult.stdoutText;
    self.postMessage({
      type: 'FORMAT_RESULT',
      file: activeFile,
      formattedCode: formattedCode || code,
    });
  } catch {
    self.postMessage({
      type: 'FORMAT_RESULT',
      file: activeFile,
      formattedCode: code,
    });
  }
}

async function completeCode(
  code: string,
  activeFile: string,
  files: Record<string, string> | undefined,
  line: number,
  character: number,
  requestId: number
) {
  if (!php || !isReady) return;
  try {
    const resolvedActive = activeFile || 'playground.tphp';
    const filesMap = files && typeof files === 'object' ? files : { [resolvedActive]: code || '' };
    syncWorkspaceSourceFiles(php, filesMap);
    php.writeFile(
      '/workspace/complete_payload.json',
      JSON.stringify({ code, activeFile: resolvedActive, files: filesMap, line, character })
    );
    const runResult = await php.runStream({ scriptPath: '/workspace/completer.php' });
    const raw = await runResult.stdoutText;
    const parsed = JSON.parse(raw || '{}');
    self.postMessage({
      type: 'COMPLETE_RESULT',
      requestId,
      from: typeof parsed.from === 'number' ? parsed.from : 0,
      to: typeof parsed.to === 'number' ? parsed.to : 0,
      inTypePosition: Boolean(parsed.inTypePosition),
      items: Array.isArray(parsed.items) ? parsed.items : [],
    });
  } catch {
    self.postMessage({ type: 'COMPLETE_RESULT', requestId, from: 0, to: 0, inTypePosition: false, items: [] });
  }
}

async function clearReport() {
  if (!php || !isReady) return;

  try {
    if (php.fileExists('/workspace/report.json')) {
      php.unlink('/workspace/report.json');
    }
  } catch {}

  self.postMessage({
    type: 'REPORT_CLEARED',
  });
}

async function lintCode(
  code: string,
  activeFile: string,
  revision: number,
  files?: Record<string, string>
) {
  if (!php || !isReady) return;

  try {
    const resolvedActive = activeFile || 'index.php';
    const filesMap: Record<string, string> =
      files && typeof files === 'object'
        ? files
        : { [resolvedActive]: code || '' };

    php.writeFile(
      '/workspace/lint_payload.json',
      JSON.stringify({
        activeFile: resolvedActive,
        code: code || '',
        files: filesMap,
      })
    );
    syncWorkspaceSourceFiles(php, filesMap);
    const runResult = await php.runStream({
      scriptPath: '/workspace/linter.php',
    });

    const [rawJson, lintStderr] = await Promise.all([
      runResult.stdoutText,
      runResult.stderrText,
    ]);
    let diagnostics: any[] = [];
    let symbols: any = null;
    try {
      const parsed = JSON.parse(rawJson || '{}');
      if (Array.isArray(parsed)) {
        diagnostics = parsed;
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.diagnostics)) diagnostics = parsed.diagnostics;
        if (parsed.symbols && typeof parsed.symbols === 'object') {
          const fileHashes: Record<string, string> = {};
          for (const [fName, fContent] of Object.entries(filesMap)) {
            fileHashes[fName] = hashContent(fContent || '');
          }
          parsed.symbols.fileHashes = fileHashes;
          symbols = parsed.symbols;
        }
      }
    } catch (err) {
      console.error('[tphp LINT_PHP invalid JSON]', { activeFile, lintStderr, rawJson, err });
    }
    if (lintStderr && lintStderr.trim()) {
      console.warn('[tphp LINT_PHP stderr]', lintStderr);
    }

    self.postMessage({
      type: 'LINT_RESULT',
      file: activeFile,
      revision,
      diagnostics,
      symbols,
    });
  } catch {
    self.postMessage({
      type: 'LINT_RESULT',
      file: activeFile,
      revision,
      diagnostics: [],
      symbols: null,
    });
  }
}

self.onmessage = async (event: MessageEvent) => {
  const { action, code, files, activeFile, entryFile, revision, requestId, line, character, runId, baseUrl, config } = event.data;

  switch (action) {
    case 'INIT':
      await initRuntime(baseUrl || '/docs/');
      break;
    case 'RUN':
      await runCode(code || '', config, files, activeFile, runId, entryFile);
      break;
    case 'TRANSFORM':
      await transformCode(code || '', config, files, activeFile);
      break;
    case 'FORMAT':
      await formatCode(code || '', activeFile || 'playground.tphp');
      break;
    case 'COMPLETE':
      await completeCode(code || '', activeFile || 'playground.tphp', files, line ?? 0, character ?? 0, requestId ?? 0);
      break;
    case 'LINT':
      await lintCode(code || '', activeFile || 'index.php', revision ?? 0, files);
      break;
    case 'CLEAR_REPORT':
      await clearReport();
      break;
  }
};
