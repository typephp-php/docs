import { PHP, loadPHPRuntime } from '@php-wasm/universal';
import { getPHPLoaderModule } from '@php-wasm/web-8-5';

let php: PHP | null = null;
let isReady = false;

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
    return basename($normalized);
}

function sanitizeText(string $text): string {
    return str_replace(
        [
            '/workspace/transformed/',
            '/workspace/files/',
            '/workspace/transformed.php',
            '/workspace/playground.php',
            'transformed.php',
        ],
        [
            '',
            '',
            'playground.php',
            'playground.php',
            'playground.php',
        ],
        $text
    );
}

set_error_handler(function (int $errno, string $errstr) {
    if (str_contains($errstr, '[TypePHP Violation]')) {
        $cleanStr = sanitizeText($errstr);
        file_put_contents('php://stderr', "PHP Warning:  {$cleanStr}\\n");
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
    } elseif (str_ends_with($relPath, '.php')) {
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

foreach ($phpFiles as $relPath) {
    $srcPath = '/workspace/files/' . $relPath;
    $rawSource = file_get_contents($srcPath);
    if ($rawSource === false) {
        continue;
    }
    if (trim($rawSource) !== '' && !str_starts_with(trim($rawSource), '<?php')) {
        $rawSource = "<?php\\n" . $rawSource;
        file_put_contents($srcPath, $rawSource);
    }

    $transformedPath = '/workspace/transformed/' . $relPath;
    $dir = dirname($transformedPath);
    if (!is_dir($dir)) {
        mkdir($dir, 0777, true);
    }

    $isVendorFile = str_starts_with($relPath, 'vendor/');
    if (!$isEnabled || $isVendorFile || trim($rawSource) === '') {
        file_put_contents($transformedPath, $rawSource);
    } else {
        try {
            $transformed = StreamWrapper::transformSource($rawSource, $transformedPath);
            file_put_contents($transformedPath, $transformed);
        } catch (\\PhpParser\\Error $e) {
            $line = $e->getStartLine();
            $rawMsg = $e->getRawMessage();
            file_put_contents('php://stderr', "Parse error: syntax error, {$rawMsg} in {$relPath} on line {$line}\\n");
            exit(255);
        } catch (\\Throwable $e) {
            file_put_contents('php://stderr', formatExceptionTrace($e));
            exit(255);
        }
    }

    if ($relPath !== $entryFile) {
        $meta = scanPhpFileSymbols($rawSource);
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
    ob_start('sanitizeText');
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
    exit(0);
}

$isEnabled = (bool) ($userConfig['enabled'] ?? true);
$isStub = str_ends_with($activeFile, '.stub') || str_ends_with($activeFile, '.stub.php');
$isVendor = str_starts_with($activeFile, 'vendor/');

if (!str_starts_with(trim($source), '<?php')) {
    $source = "<?php\\n" . $source;
}

if (!$isEnabled || $isStub || $isVendor) {
    echo $source;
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

try {
    echo StreamWrapper::transformSource($source, '/workspace/transformed/' . $activeFile);
} catch (\\Throwable $e) {
    echo $source;
}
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

$source = file_exists('/workspace/lint_target.php')
    ? file_get_contents('/workspace/lint_target.php')
    : false;

if ($source === false || trim($source) === '') {
    echo '[]';
    exit(0);
}

$source = str_replace(["\\r\\n", "\\r"], "\\n", $source);
$totalUtf16 = utf8ToUtf16Len($source);
$diagnostics = [];

try {
    $factory = new \\PhpParser\\ParserFactory();
    if (method_exists($factory, 'createForHostVersion')) {
        $parser = $factory->createForHostVersion();
    } elseif (method_exists($factory, 'createForNewestSupportedVersion')) {
        $parser = $factory->createForNewestSupportedVersion();
    } else {
        $parser = $factory->create(\\PhpParser\\ParserFactory::PREFER_PHP7);
    }

    $errorHandler = new \\PhpParser\\ErrorHandler\\Collecting();
    $parser->parse($source, $errorHandler);

    foreach ($errorHandler->getErrors() as $err) {
        $attrs = $err->getAttributes();
        $startByte = isset($attrs['startFilePos']) && is_int($attrs['startFilePos'])
            ? $attrs['startFilePos']
            : -1;
        $endByte = isset($attrs['endFilePos']) && is_int($attrs['endFilePos'])
            ? $attrs['endFilePos']
            : -1;

        if ($startByte >= 0) {
            $from = utf8ToUtf16Len(substr($source, 0, $startByte));
            $endInclusive = $endByte >= $startByte ? $endByte + 1 : $startByte + 1;
            $to = utf8ToUtf16Len(substr($source, 0, min(strlen($source), $endInclusive)));
        } else {
            [$sb, $eb] = lineBoundsByte($source, max(1, $err->getStartLine()));
            $from = utf8ToUtf16Len(substr($source, 0, $sb));
            $to = utf8ToUtf16Len(substr($source, 0, $eb));
        }

        if ($to <= $from) {
            $to = min($totalUtf16, $from + 1);
            if ($to <= $from && $from > 0) {
                $from = $from - 1;
            }
        }

        $diagnostics[] = [
            'from' => $from,
            'to' => $to,
            'severity' => 'error',
            'source' => 'PHP 8.5',
            'message' => $err->getRawMessage(),
        ];
    }
} catch (\\Throwable $e) {
}

$checkedTags = [
    '@param' => true, '@phpstan-param' => true, '@psalm-param' => true,
    '@return' => true, '@phpstan-return' => true, '@psalm-return' => true,
    '@var' => true, '@phpstan-var' => true, '@psalm-var' => true,
    '@template' => true, '@phpstan-template' => true, '@psalm-template' => true,
    '@template-covariant' => true, '@phpstan-template-covariant' => true, '@psalm-template-covariant' => true,
    '@template-contravariant' => true, '@phpstan-template-contravariant' => true, '@psalm-template-contravariant' => true,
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
];

try {
    if (class_exists(\\PHPStan\\PhpDocParser\\ParserConfig::class)) {
        $parserConfig = new \\PHPStan\\PhpDocParser\\ParserConfig(['lines' => true, 'indexes' => true]);
        $docLexer = new \\PHPStan\\PhpDocParser\\Lexer\\Lexer($parserConfig);
        $constExprParser = new \\PHPStan\\PhpDocParser\\Parser\\ConstExprParser($parserConfig);
        $typeParser = new \\PHPStan\\PhpDocParser\\Parser\\TypeParser($parserConfig, $constExprParser);
        $phpDocParser = new \\PHPStan\\PhpDocParser\\Parser\\PhpDocParser($parserConfig, $typeParser, $constExprParser);
    } else {
        $usedAttrs = ['lines' => true, 'indexes' => true];
        $docLexer = new \\PHPStan\\PhpDocParser\\Lexer\\Lexer();
        $constExprParser = new \\PHPStan\\PhpDocParser\\Parser\\ConstExprParser(true, true, $usedAttrs);
        $typeParser = new \\PHPStan\\PhpDocParser\\Parser\\TypeParser($constExprParser, true, $usedAttrs);
        $phpDocParser = new \\PHPStan\\PhpDocParser\\Parser\\PhpDocParser($typeParser, $constExprParser, true, true, $usedAttrs);
    }

    $tokens = \\PhpToken::tokenize($source);
    foreach ($tokens as $tok) {
        if ($tok->id !== T_DOC_COMMENT) {
            continue;
        }
        $docText = $tok->text;
        $docTokens = new \\PHPStan\\PhpDocParser\\Parser\\TokenIterator($docLexer->tokenize($docText));
        $docNode = $phpDocParser->parse($docTokens);
        $docLines = explode("\\n", $docText);

        foreach ($docNode->getTags() as $tag) {
            if (!isset($checkedTags[$tag->name])) {
                continue;
            }
            if (!($tag->value instanceof \\PHPStan\\PhpDocParser\\Ast\\PhpDoc\\InvalidTagValueNode)) {
                continue;
            }

            $relLine = (int) ($tag->getAttribute('startLine') ?? 1);
            $relIdx = max(0, min(count($docLines) - 1, $relLine - 1));

            $lineByteOffset = $tok->pos;
            for ($i = 0; $i < $relIdx; $i++) {
                $lineByteOffset += strlen($docLines[$i]) + 1;
            }

            $rawDocLine = $docLines[$relIdx];
            $tagPos = strpos($rawDocLine, $tag->name);
            $startByte = $tagPos !== false ? $lineByteOffset + $tagPos : $lineByteOffset;
            $cleanEnd = rtrim(preg_replace('/\\*\\/\\s*$/', '', $rawDocLine));
            $endByte = $lineByteOffset + strlen($cleanEnd);
            if ($endByte <= $startByte) {
                $endByte = $startByte + strlen($tag->name);
            }

            $from = utf8ToUtf16Len(substr($source, 0, $startByte));
            $to = utf8ToUtf16Len(substr($source, 0, min(strlen($source), $endByte)));
            if ($to <= $from) {
                $to = min($totalUtf16, $from + 1);
            }

            $diagnostics[] = [
                'from' => $from,
                'to' => $to,
                'severity' => 'warning',
                'source' => 'PHPDoc',
                'message' => "Invalid {$tag->name} syntax: " . $tag->value->exception->getMessage(),
            ];
        }
    }
} catch (\\Throwable $e) {
}

echo json_encode($diagnostics);
`;

function sanitizeOutput(text: string): string {
  if (!text) return '';
  return text
    .replace(/\s+in \/typephp\/[^\r\n]+ on line \d+/g, '')
    .replace(/\/workspace\/transformed\//g, '')
    .replace(/\/workspace\/files\//g, '')
    .replace(/\/workspace\/transformed\.php/g, 'playground.php')
    .replace(/\/workspace\/playground\.php/g, 'playground.php')
    .replace(/transformed\.php/g, 'playground.php');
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

function mountWorkspaceFiles(
  targetPhp: PHP,
  code: string,
  files?: Record<string, string>,
  activeFile?: string
) {
  removeDirectoryRecursive(targetPhp, '/workspace/files');
  removeDirectoryRecursive(targetPhp, '/workspace/transformed');
  makeDirectory(targetPhp, '/workspace/files');
  makeDirectory(targetPhp, '/workspace/transformed');

  const isMultiPayload = files && typeof files === 'object' && Object.keys(files).length > 0;
  const sourceMap: Record<string, string> = isMultiPayload
    ? files
    : { 'playground.php': code };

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

  const entryFile = isMultiPayload
    ? (normalizedNames.includes('index.php') ? 'index.php' : normalizedNames[0] || 'index.php')
    : 'playground.php';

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
  activeFile?: string
) {
  if (!php || !isReady) return;

  try {
    try {
      if (php.fileExists('/workspace/report.json')) {
        php.unlink('/workspace/report.json');
      }
    } catch {}

    if (config) {
      php.writeFile('/workspace/config.json', JSON.stringify(config));
    }
    mountWorkspaceFiles(php, code, files, activeFile);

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
      stdout: sanitizeOutput(stdout),
      stderr: sanitizeOutput(stderr),
      exitCode,
      duration,
      report: parsedReport,
    });
  } catch (error: any) {
    self.postMessage({
      type: 'RUN_RESULT',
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

  try {
    if (config) {
      php.writeFile('/workspace/config.json', JSON.stringify(config));
    }
    mountWorkspaceFiles(php, code, files, activeFile);

    const runResult = await php.runStream({
      scriptPath: '/workspace/transformer.php',
    });

    const transformedCode = await runResult.stdoutText;

    self.postMessage({
      type: 'TRANSFORM_RESULT',
      transformedCode,
    });
  } catch {
    self.postMessage({
      type: 'TRANSFORM_RESULT',
      transformedCode: activeFile && files?.[activeFile] !== undefined ? files[activeFile] : code,
    });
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

async function lintCode(code: string, activeFile: string, revision: number) {
  if (!php || !isReady) return;

  try {
    php.writeFile('/workspace/lint_target.php', code || '');
    const runResult = await php.runStream({
      scriptPath: '/workspace/linter.php',
    });

    const rawJson = await runResult.stdoutText;
    let diagnostics = [];
    try {
      const parsed = JSON.parse(rawJson || '[]');
      if (Array.isArray(parsed)) {
        diagnostics = parsed;
      }
    } catch {}

    self.postMessage({
      type: 'LINT_RESULT',
      file: activeFile,
      revision,
      diagnostics,
    });
  } catch {
    self.postMessage({
      type: 'LINT_RESULT',
      file: activeFile,
      revision,
      diagnostics: [],
    });
  }
}

self.onmessage = async (event: MessageEvent) => {
  const { action, code, files, activeFile, revision, baseUrl, config } = event.data;

  switch (action) {
    case 'INIT':
      await initRuntime(baseUrl || '/docs/');
      break;
    case 'RUN':
      await runCode(code || '', config, files, activeFile);
      break;
    case 'TRANSFORM':
      await transformCode(code || '', config, files, activeFile);
      break;
    case 'LINT':
      await lintCode(code || '', activeFile || 'index.php', revision ?? 0);
      break;
    case 'CLEAR_REPORT':
      await clearReport();
      break;
  }
};
