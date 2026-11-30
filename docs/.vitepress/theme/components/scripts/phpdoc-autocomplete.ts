import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';
import { Text } from '@codemirror/state';

type CursorZone = 'docblock' | 'blockComment' | 'lineComment' | 'string' | 'code';

export interface ProjectContextProvider {
  files?: Record<string, string>;
  activeFile?: string;
}

interface ClassInfo {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  kind: 'class' | 'interface' | 'trait' | 'enum';
  parents: string[];
  traits: string[];
  startLine: number;
  endLine: number;
  enterBraceDepth: number;
  methods: Set<string>;
  staticMethods: Set<string>;
  properties: Set<string>;
  staticProperties: Set<string>;
  constants: Set<string>;
  cases: Set<string>;
}

interface VariableScope {
  kind: 'global' | 'function' | 'closure' | 'arrow';
  startLine: number;
  endLine: number;
  enterBraceDepth: number;
  parent: VariableScope | null;
  variables: Set<string>;
  varCounts: Map<string, number>;
  varTypes: Map<string, string>;
}

interface SymbolEntry {
  name: string;
  fqcn: string;
  sourceFile: string;
}

interface FileSymbols {
  namespace: string;
  classes: Map<string, ClassInfo>;
  functions: Map<string, SymbolEntry>;
  constants: Map<string, SymbolEntry>;
  scopes: VariableScope[];
  globalScope: VariableScope;
  templates: Set<string>;
  typeAliases: Set<string>;
}

const docSymbolCache = new WeakMap<Text, FileSymbols>();
const siblingSymbolCache = new Map<string, { content: string; symbols: FileSymbols }>();

function insertBracketed(prefix: string, suffix: string, nextCharGuard: string) {
  return (view: EditorView, _completion: Completion, from: number, to: number) => {
    const nextChar = view.state.doc.sliceString(to, to + 1);
    if (nextChar === nextCharGuard) {
      const plain = prefix.endsWith(nextCharGuard) ? prefix.slice(0, -1) : prefix;
      view.dispatch({
        changes: { from, to, insert: plain },
        selection: { anchor: from + plain.length },
      });
      return;
    }

    const insert = prefix + suffix;
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + prefix.length },
    });
  };
}

function fnCompletion(name: string, detail: string, zeroArgs = false, boost = 0): Completion {
  return {
    label: name,
    type: 'function',
    detail,
    boost,
    apply: zeroArgs
      ? insertBracketed(`${name}()`, '', '(')
      : insertBracketed(`${name}(`, ')', '('),
  };
}

function methodCompletion(name: string, detail: string, zeroArgs = false, boost = 1): Completion {
  return {
    label: name,
    type: 'method',
    detail,
    boost,
    apply: zeroArgs
      ? insertBracketed(`${name}()`, '', '(')
      : insertBracketed(`${name}(`, ')', '('),
  };
}

const PHPDOC_TAG_COMPLETIONS: Completion[] = [
  { label: '@param', apply: '@param ', type: 'keyword', detail: 'Parameter contract', boost: 3 },
  { label: '@return', apply: '@return ', type: 'keyword', detail: 'Return contract', boost: 3 },
  { label: '@var', apply: '@var ', type: 'keyword', detail: 'Variable / property type', boost: 3 },
  { label: '@template', apply: '@template ', type: 'keyword', detail: 'Generic parameter', boost: 3 },
  { label: '@template-covariant', apply: '@template-covariant ', type: 'keyword', detail: 'Covariant generic', boost: 2 },
  { label: '@template-contravariant', apply: '@template-contravariant ', type: 'keyword', detail: 'Contravariant generic', boost: 2 },
  { label: '@extends', apply: '@extends ', type: 'keyword', detail: 'Extend generic class', boost: 2 },
  { label: '@template-extends', apply: '@template-extends ', type: 'keyword', detail: 'Extend generic class', boost: 2 },
  { label: '@phpstan-extends', apply: '@phpstan-extends ', type: 'keyword', detail: 'PHPStan generic extends', boost: 1 },
  { label: '@psalm-extends', apply: '@psalm-extends ', type: 'keyword', detail: 'Psalm generic extends', boost: 1 },
  { label: '@implements', apply: '@implements ', type: 'keyword', detail: 'Implement generic interface', boost: 2 },
  { label: '@template-implements', apply: '@template-implements ', type: 'keyword', detail: 'Implement generic interface', boost: 2 },
  { label: '@phpstan-implements', apply: '@phpstan-implements ', type: 'keyword', detail: 'PHPStan generic implements', boost: 1 },
  { label: '@psalm-implements', apply: '@psalm-implements ', type: 'keyword', detail: 'Psalm generic implements', boost: 1 },
  { label: '@use', apply: '@use ', type: 'keyword', detail: 'Use generic trait', boost: 2 },
  { label: '@template-use', apply: '@template-use ', type: 'keyword', detail: 'Use generic trait', boost: 2 },
  { label: '@phpstan-use', apply: '@phpstan-use ', type: 'keyword', detail: 'PHPStan generic trait use', boost: 1 },
  { label: '@psalm-use', apply: '@psalm-use ', type: 'keyword', detail: 'Psalm generic trait use', boost: 1 },
  { label: '@self-out', apply: '@self-out ', type: 'keyword', detail: 'In-place typestate mutation', boost: 2 },
  { label: '@this-out', apply: '@this-out ', type: 'keyword', detail: 'Fluent typestate mutation', boost: 2 },
  { label: '@param-out', apply: '@param-out ', type: 'keyword', detail: 'By-ref exit contract', boost: 2 },
  { label: '@phpstan-self-out', apply: '@phpstan-self-out ', type: 'keyword', detail: 'PHPStan typestate', boost: 0 },
  { label: '@phpstan-this-out', apply: '@phpstan-this-out ', type: 'keyword', detail: 'PHPStan fluent typestate', boost: 0 },
  { label: '@psalm-self-out', apply: '@psalm-self-out ', type: 'keyword', detail: 'Psalm typestate', boost: 0 },
  { label: '@psalm-this-out', apply: '@psalm-this-out ', type: 'keyword', detail: 'Psalm fluent typestate', boost: 0 },
  { label: '@phpstan-param-out', apply: '@phpstan-param-out ', type: 'keyword', detail: 'PHPStan by-ref exit', boost: 0 },
  { label: '@psalm-param-out', apply: '@psalm-param-out ', type: 'keyword', detail: 'Psalm by-ref exit', boost: 0 },
  { label: '@phpstan-type', apply: '@phpstan-type ', type: 'keyword', detail: 'Local type alias', boost: 2 },
  { label: '@phpstan-import-type', apply: '@phpstan-import-type ', type: 'keyword', detail: 'Import type alias', boost: 2 },
  { label: '@psalm-type', apply: '@psalm-type ', type: 'keyword', detail: 'Psalm type alias', boost: 1 },
  { label: '@psalm-import-type', apply: '@psalm-import-type ', type: 'keyword', detail: 'Psalm import alias', boost: 1 },
  { label: '@property', apply: '@property ', type: 'keyword', detail: 'Magic property', boost: 1 },
  { label: '@property-read', apply: '@property-read ', type: 'keyword', detail: 'Magic __get property', boost: 1 },
  { label: '@property-write', apply: '@property-write ', type: 'keyword', detail: 'Magic __set property', boost: 1 },
  { label: '@method', apply: '@method ', type: 'keyword', detail: 'Magic __call method', boost: 1 },
  { label: '@typephp-ignore', apply: '@typephp-ignore', type: 'keyword', detail: 'Skip check on target', boost: 1 },
  { label: '@typephp-ignore-file', apply: '@typephp-ignore-file', type: 'keyword', detail: 'Skip checks in file', boost: 1 },
  { label: '@typephp-disable', apply: '@typephp-disable', type: 'keyword', detail: 'Alias for @typephp-ignore', boost: 0 },
  { label: '@typephp-disable-file', apply: '@typephp-disable-file', type: 'keyword', detail: 'Alias for @typephp-ignore-file', boost: 0 },
  { label: '@phpstan-param', apply: '@phpstan-param ', type: 'keyword', detail: 'Priority 1 param', boost: 0 },
  { label: '@phpstan-return', apply: '@phpstan-return ', type: 'keyword', detail: 'Priority 1 return', boost: 0 },
  { label: '@phpstan-var', apply: '@phpstan-var ', type: 'keyword', detail: 'Priority 1 var', boost: 0 },
  { label: '@phpstan-template', apply: '@phpstan-template ', type: 'keyword', detail: 'Priority 1 template', boost: 0 },
  { label: '@phpstan-template-covariant', apply: '@phpstan-template-covariant ', type: 'keyword', detail: 'Priority 1 covariant', boost: 0 },
  { label: '@phpstan-template-contravariant', apply: '@phpstan-template-contravariant ', type: 'keyword', detail: 'Priority 1 contravariant', boost: 0 },
  { label: '@psalm-param', apply: '@psalm-param ', type: 'keyword', detail: 'Priority 2 param', boost: 0 },
  { label: '@psalm-return', apply: '@psalm-return ', type: 'keyword', detail: 'Priority 2 return', boost: 0 },
  { label: '@psalm-var', apply: '@psalm-var ', type: 'keyword', detail: 'Priority 2 var', boost: 0 },
  { label: '@psalm-template', apply: '@psalm-template ', type: 'keyword', detail: 'Priority 2 template', boost: 0 },
  { label: '@psalm-template-covariant', apply: '@psalm-template-covariant ', type: 'keyword', detail: 'Priority 2 covariant', boost: 0 },
  { label: '@psalm-template-contravariant', apply: '@psalm-template-contravariant ', type: 'keyword', detail: 'Priority 2 contravariant', boost: 0 },
  { label: '@throws', apply: '@throws ', type: 'keyword', detail: 'Thrown exception', boost: 0 },
];

const PHPDOC_TYPE_COMPLETIONS: Completion[] = [
  { label: 'positive-int', type: 'type', detail: 'int > 0', boost: 2 },
  { label: 'negative-int', type: 'type', detail: 'int < 0', boost: 2 },
  { label: 'non-negative-int', type: 'type', detail: 'int >= 0', boost: 2 },
  { label: 'non-positive-int', type: 'type', detail: 'int <= 0', boost: 1 },
  { label: 'non-zero-int', type: 'type', detail: 'int != 0', boost: 1 },
  { label: 'unsigned-int', type: 'type', detail: 'int >= 0', boost: 1 },
  { label: 'int<min, max>', type: 'type', detail: 'Bounded int range', boost: 2, apply: insertBracketed('int<', '>', '<') },
  { label: 'int-mask<...>', type: 'type', detail: 'Bitmask values', boost: 1, apply: insertBracketed('int-mask<', '>', '<') },
  { label: 'int-mask-of<T>', type: 'type', detail: 'Bitmask from constants/enum', boost: 1, apply: insertBracketed('int-mask-of<', '>', '<') },
  { label: 'non-empty-string', type: 'type', detail: 'strlen > 0', boost: 2 },
  { label: 'numeric-string', type: 'type', detail: 'is_numeric()', boost: 2 },
  { label: 'lowercase-string', type: 'type', detail: 'All lowercase', boost: 1 },
  { label: 'uppercase-string', type: 'type', detail: 'All uppercase', boost: 1 },
  { label: 'non-empty-lowercase-string', type: 'type', detail: 'Non-empty lowercase', boost: 1 },
  { label: 'non-empty-uppercase-string', type: 'type', detail: 'Non-empty uppercase', boost: 1 },
  { label: 'truthy-string', type: 'type', detail: 'Non-empty & != "0"', boost: 1 },
  { label: 'literal-string', type: 'type', detail: 'Literal string', boost: 1 },
  { label: 'class-string', type: 'type', detail: 'Existing class name', boost: 2 },
  { label: 'class-string<T>', type: 'type', detail: 'Subclass of T', boost: 2, apply: insertBracketed('class-string<', '>', '<') },
  { label: 'interface-string', type: 'type', detail: 'Existing interface', boost: 1 },
  { label: 'trait-string', type: 'type', detail: 'Existing trait', boost: 1 },
  { label: 'enum-string', type: 'type', detail: 'Existing enum', boost: 1 },
  { label: 'positive-float', type: 'type', detail: 'float > 0.0', boost: 1 },
  { label: 'negative-float', type: 'type', detail: 'float < 0.0', boost: 1 },
  { label: 'non-negative-float', type: 'type', detail: 'float >= 0.0', boost: 1 },
  { label: 'non-positive-float', type: 'type', detail: 'float <= 0.0', boost: 1 },
  { label: 'non-zero-float', type: 'type', detail: 'float != 0.0', boost: 1 },
  { label: 'list<T>', type: 'type', detail: '0-indexed sequential list', boost: 2, apply: insertBracketed('list<', '>', '<') },
  { label: 'non-empty-list<T>', type: 'type', detail: 'Non-empty list', boost: 2, apply: insertBracketed('non-empty-list<', '>', '<') },
  { label: 'array<K, V>', type: 'type', detail: 'Typed key-value map', boost: 2, apply: insertBracketed('array<', '>', '<') },
  { label: 'non-empty-array<K, V>', type: 'type', detail: 'Non-empty typed map', boost: 2, apply: insertBracketed('non-empty-array<', '>', '<') },
  { label: 'array{...}', type: 'type', detail: 'Sealed array shape', boost: 2, apply: insertBracketed('array{', '}', '{') },
  { label: 'object{...}', type: 'type', detail: 'Object shape', boost: 1, apply: insertBracketed('object{', '}', '{') },
  { label: 'stdClass{...}', type: 'type', detail: 'Strict stdClass shape', boost: 1, apply: insertBracketed('stdClass{', '}', '{') },
  { label: 'key-of<T>', type: 'type', detail: 'Keys of const/enum/shape', boost: 2, apply: insertBracketed('key-of<', '>', '<') },
  { label: 'value-of<T>', type: 'type', detail: 'Values of const/enum/shape', boost: 2, apply: insertBracketed('value-of<', '>', '<') },
  { label: 'callable(...): R', type: 'type', detail: 'Typed callable contract', boost: 2, apply: insertBracketed('callable(', '): ', '(') },
  { label: 'Closure(...): R', type: 'type', detail: 'Strict Closure contract', boost: 2, apply: insertBracketed('Closure(', '): ', '(') },
  { label: 'static-closure(...): R', type: 'type', detail: 'Static Closure contract', boost: 1, apply: insertBracketed('static-closure(', '): ', '(') },
  { label: 'Generator<K, V>', type: 'type', detail: 'Typed generator stream', boost: 2, apply: insertBracketed('Generator<', '>', '<') },
  { label: 'Traversable<K, V>', type: 'type', detail: 'Lazy traversable stream', boost: 1, apply: insertBracketed('Traversable<', '>', '<') },
  { label: 'iterable<K, V>', type: 'type', detail: 'Array or Traversable', boost: 1, apply: insertBracketed('iterable<', '>', '<') },
  { label: 'array-key', type: 'type', detail: 'int|string', boost: 1 },
  { label: 'int', type: 'type', detail: 'primitive', boost: 1 },
  { label: 'string', type: 'type', detail: 'primitive', boost: 1 },
  { label: 'float', type: 'type', detail: 'primitive', boost: 1 },
  { label: 'bool', type: 'type', detail: 'primitive', boost: 1 },
  { label: 'array', type: 'type', detail: 'primitive', boost: 1 },
  { label: 'object', type: 'type', detail: 'primitive', boost: 1 },
  { label: 'mixed', type: 'type', detail: 'any value', boost: 1 },
  { label: 'void', type: 'type', detail: 'no return', boost: 1 },
  { label: 'never', type: 'type', detail: 'always throws/exits', boost: 1 },
  { label: 'null', type: 'type', detail: 'null', boost: 1 },
  { label: 'true', type: 'type', detail: 'literal true', boost: 0 },
  { label: 'false', type: 'type', detail: 'literal false', boost: 0 },
  { label: 'numeric', type: 'type', detail: 'int|float|numeric-string', boost: 0 },
  { label: 'truthy', type: 'type', detail: 'evaluates to true', boost: 0 },
  { label: 'falsy', type: 'type', detail: 'evaluates to false', boost: 0 },
  { label: 'open-resource', type: 'type', detail: 'open stream resource', boost: 0 },
  { label: 'closed-resource', type: 'type', detail: 'closed stream resource', boost: 0 },
  { label: 'self', type: 'keyword', detail: 'current class', boost: 1 },
  { label: 'static', type: 'keyword', detail: 'late static class', boost: 1 },
  { label: '$this', type: 'keyword', detail: 'strict $this identity', boost: 1 },
  { label: 'covariant', type: 'keyword', detail: 'use-site covariance', boost: 1 },
  { label: 'contravariant', type: 'keyword', detail: 'use-site contravariance', boost: 1 },
];

const TYPEPHP_FACADE_COMPLETIONS: Completion[] = [
  methodCompletion('getGenericType', '($instance, ?$name): ?string', false, 3),
  methodCompletion('getGenericTypes', '($instance): array', false, 3),
  methodCompletion('getGenericVariance', '($instance, ?$name): string', false, 2),
  methodCompletion('getGenericVariances', '($instance): array', false, 2),
  methodCompletion('getViolations', '(): list<Violation>', true, 2),
  methodCompletion('setConfig', '(array $config): void', false, 1),
  { label: 'class', type: 'constant', detail: 'class-string' },
];

const PDO_STATIC_COMPLETIONS: Completion[] = [
  { label: 'ATTR_ERRMODE', type: 'constant', detail: 'PDO attribute' },
  { label: 'ERRMODE_EXCEPTION', type: 'constant', detail: 'Throw on DB error' },
  { label: 'FETCH_ASSOC', type: 'constant', detail: 'Associative array row' },
  { label: 'FETCH_OBJ', type: 'constant', detail: 'stdClass row' },
  { label: 'FETCH_COLUMN', type: 'constant', detail: 'Single column' },
  { label: 'class', type: 'constant', detail: 'class-string' },
];

const PDO_INSTANCE_COMPLETIONS: Completion[] = [
  methodCompletion('exec', '(string $statement): int|false', false, 2),
  methodCompletion('query', '(string $query): PDOStatement|false', false, 2),
  methodCompletion('prepare', '(string $query): PDOStatement|false', false, 2),
  methodCompletion('setAttribute', '(int $attr, mixed $value): bool', false, 2),
  methodCompletion('beginTransaction', '(): bool', true, 1),
  methodCompletion('commit', '(): bool', true, 1),
  methodCompletion('rollBack', '(): bool', true, 1),
];

const GENERATOR_INSTANCE_COMPLETIONS: Completion[] = [
  methodCompletion('current', '(): mixed', true, 2),
  methodCompletion('key', '(): mixed', true, 2),
  methodCompletion('next', '(): void', true, 2),
  methodCompletion('valid', '(): bool', true, 2),
  methodCompletion('send', '(mixed $value): mixed', false, 2),
  methodCompletion('getReturn', '(): mixed', true, 2),
];

const BUILTIN_CLASSES: Completion[] = [
  { label: 'TypePHP', type: 'class', detail: 'TypePHP\\TypePHP', boost: 2 },
  { label: 'TypeError', type: 'class', detail: 'Exception', boost: 1 },
  { label: 'Closure', type: 'class', detail: 'Core', boost: 1 },
  { label: 'Generator', type: 'class', detail: 'Core', boost: 1 },
  { label: 'Traversable', type: 'interface', detail: 'Core', boost: 1 },
  { label: 'Iterator', type: 'interface', detail: 'Core', boost: 1 },
  { label: 'IteratorAggregate', type: 'interface', detail: 'Core', boost: 1 },
  { label: 'ArrayIterator', type: 'class', detail: 'SPL', boost: 1 },
  { label: 'ArrayObject', type: 'class', detail: 'SPL', boost: 1 },
  { label: 'Countable', type: 'interface', detail: 'Core', boost: 1 },
  { label: 'ArrayAccess', type: 'interface', detail: 'Core', boost: 1 },
  { label: 'Stringable', type: 'interface', detail: 'Core', boost: 1 },
  { label: 'stdClass', type: 'class', detail: 'Core', boost: 1 },
  { label: 'WeakMap', type: 'class', detail: 'Core', boost: 1 },
  { label: 'PDO', type: 'class', detail: 'SQLite / DB', boost: 1 },
  { label: 'DateTimeImmutable', type: 'class', detail: 'Date', boost: 0 },
  { label: 'DateTimeInterface', type: 'interface', detail: 'Date', boost: 0 },
  { label: 'Throwable', type: 'interface', detail: 'Core', boost: 0 },
  { label: 'Exception', type: 'class', detail: 'Core', boost: 0 },
  { label: 'RuntimeException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'InvalidArgumentException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'BadMethodCallException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'SensitiveParameter', type: 'class', detail: 'PHP 8.2 attribute', boost: 0 },
];

const BUILTIN_FUNCTIONS: Completion[] = [
  fnCompletion('count', '(Countable|array $val): int'),
  fnCompletion('array_map', '(?callable $cb, array $arr): array'),
  fnCompletion('array_filter', '(array $arr, ?callable $cb): array'),
  fnCompletion('array_values', '(array $arr): list'),
  fnCompletion('array_keys', '(array $arr): list'),
  fnCompletion('array_merge', '(array ...$arrays): array'),
  fnCompletion('array_walk', '(array &$arr, callable $cb): true'),
  fnCompletion('array_reduce', '(array $arr, callable $cb, mixed $init)'),
  fnCompletion('array_search', '(mixed $needle, array $haystack, bool $strict)'),
  fnCompletion('array_sum', '(array $arr): int|float'),
  fnCompletion('array_is_list', '(array $arr): bool'),
  fnCompletion('in_array', '(mixed $needle, array $haystack, bool $strict): bool'),
  fnCompletion('range', '(int|float|string $start, int|float|string $end): list'),
  fnCompletion('implode', '(string $sep, array $arr): string'),
  fnCompletion('explode', '(string $sep, string $str): list<string>'),
  fnCompletion('strlen', '(string $str): int'),
  fnCompletion('str_contains', '(string $haystack, string $needle): bool'),
  fnCompletion('str_starts_with', '(string $haystack, string $needle): bool'),
  fnCompletion('str_ends_with', '(string $haystack, string $needle): bool'),
  fnCompletion('str_replace', '(string|array $search, string|array $replace, string $subject)'),
  fnCompletion('strtolower', '(string $str): string'),
  fnCompletion('strtoupper', '(string $str): string'),
  fnCompletion('trim', '(string $str): string'),
  fnCompletion('substr', '(string $str, int $offset, ?int $len): string'),
  fnCompletion('sprintf', '(string $format, mixed ...$values): string'),
  fnCompletion('json_encode', '(mixed $value, int $flags = 0): string|false'),
  fnCompletion('json_decode', '(string $json, ?bool $assoc = null): mixed'),
  fnCompletion('print_r', '(mixed $value, bool $return = false)'),
  fnCompletion('var_dump', '(mixed ...$values): void'),
  fnCompletion('var_export', '(mixed $value, bool $return = false)'),
  fnCompletion('get_class', '(object $obj): class-string'),
  fnCompletion('get_debug_type', '(mixed $value): string'),
  fnCompletion('is_array', '(mixed $val): bool'),
  fnCompletion('is_int', '(mixed $val): bool'),
  fnCompletion('is_string', '(mixed $val): bool'),
  fnCompletion('is_float', '(mixed $val): bool'),
  fnCompletion('is_bool', '(mixed $val): bool'),
  fnCompletion('is_object', '(mixed $val): bool'),
  fnCompletion('is_null', '(mixed $val): bool'),
  fnCompletion('is_callable', '(mixed $val): bool'),
  fnCompletion('is_numeric', '(mixed $val): bool'),
  fnCompletion('is_resource', '(mixed $val): bool'),
  fnCompletion('is_a', '(mixed $objOrClass, string $class, bool $allowString): bool'),
  fnCompletion('class_exists', '(string $class): bool'),
  fnCompletion('interface_exists', '(string $interface): bool'),
  fnCompletion('trait_exists', '(string $trait): bool'),
  fnCompletion('enum_exists', '(string $enum): bool'),
  fnCompletion('spl_object_id', '(object $obj): int'),
  fnCompletion('microtime', '(bool $asFloat = false): string|float'),
  fnCompletion('rand', '(int $min, int $max): int'),
  fnCompletion('abs', '(int|float $num): int|float'),
  fnCompletion('min', '(mixed ...$values)'),
  fnCompletion('max', '(mixed ...$values)'),
  fnCompletion('round', '(int|float $num, int $precision = 0): float'),
  fnCompletion('fopen', '(string $filename, string $mode)'),
  fnCompletion('fclose', '(resource $stream): bool'),
];

const PHP_KEYWORDS: Completion[] = [
  { label: 'declare(strict_types=1);', type: 'keyword', detail: 'Strict types', boost: -1 },
  { label: 'function', apply: 'function ', type: 'keyword', boost: -1 },
  { label: 'class', apply: 'class ', type: 'keyword', boost: -1 },
  { label: 'interface', apply: 'interface ', type: 'keyword', boost: -1 },
  { label: 'trait', apply: 'trait ', type: 'keyword', boost: -1 },
  { label: 'enum', apply: 'enum ', type: 'keyword', boost: -1 },
  { label: 'abstract', apply: 'abstract ', type: 'keyword', boost: -1 },
  { label: 'final', apply: 'final ', type: 'keyword', boost: -1 },
  { label: 'readonly', apply: 'readonly ', type: 'keyword', boost: -1 },
  { label: 'public', apply: 'public ', type: 'keyword', boost: -1 },
  { label: 'protected', apply: 'protected ', type: 'keyword', boost: -1 },
  { label: 'private', apply: 'private ', type: 'keyword', boost: -1 },
  { label: 'static', apply: 'static ', type: 'keyword', boost: -1 },
  { label: 'extends', apply: 'extends ', type: 'keyword', boost: -1 },
  { label: 'implements', apply: 'implements ', type: 'keyword', boost: -1 },
  { label: 'namespace', apply: 'namespace ', type: 'keyword', boost: -1 },
  { label: 'use', apply: 'use ', type: 'keyword', boost: -1 },
  { label: 'return', apply: 'return ', type: 'keyword', boost: -1 },
  { label: 'throw', apply: 'throw new ', type: 'keyword', boost: -1 },
  { label: 'foreach', apply: 'foreach (', type: 'keyword', boost: -1 },
  { label: 'match', apply: 'match (', type: 'keyword', boost: -1 },
  { label: 'yield', apply: 'yield ', type: 'keyword', boost: -1 },
  { label: 'yield from', apply: 'yield from ', type: 'keyword', boost: -1 },
  { label: 'clone', apply: 'clone ', type: 'keyword', boost: -1 },
  { label: 'instanceof', apply: 'instanceof ', type: 'keyword', boost: -1 },
  { label: 'true', type: 'keyword', boost: -1 },
  { label: 'false', type: 'keyword', boost: -1 },
  { label: 'null', type: 'keyword', boost: -1 },
];

function getCursorZone(doc: Text, pos: number): CursorZone {
  const start = Math.max(0, pos - 24000);
  const text = doc.sliceString(start, pos);
  let state: CursorZone = 'code';

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (state === 'code') {
      if (ch === "'") {
        state = 'string';
        i++;
        while (i < text.length) {
          if (text[i] === '\\') {
            i += 2;
            continue;
          }
          if (text[i] === "'") {
            state = 'code';
            break;
          }
          i++;
        }
        continue;
      }

      if (ch === '"') {
        state = 'string';
        i++;
        while (i < text.length) {
          if (text[i] === '\\') {
            i += 2;
            continue;
          }
          if (text[i] === '"') {
            state = 'code';
            break;
          }
          i++;
        }
        continue;
      }

      if (ch === '/' && next === '/') {
        state = 'lineComment';
        i++;
        continue;
      }

      if (ch === '#' && next !== '[') {
        state = 'lineComment';
        continue;
      }

      if (ch === '/' && next === '*') {
        if (text[i + 2] === '*' && text[i + 3] !== '/') {
          state = 'docblock';
          i += 2;
        } else {
          state = 'blockComment';
          i++;
        }
        continue;
      }
    } else if (state === 'lineComment') {
      if (ch === '\n') {
        state = 'code';
      }
    } else if (state === 'docblock' || state === 'blockComment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i++;
      }
    }
  }

  return state;
}

function createScope(
  kind: VariableScope['kind'],
  startLine: number,
  endLine: number,
  enterBraceDepth: number,
  parent: VariableScope | null
): VariableScope {
  return {
    kind,
    startLine,
    endLine,
    enterBraceDepth,
    parent,
    variables: new Set(),
    varCounts: new Map(),
    varTypes: new Map(),
  };
}

function recordVar(scope: VariableScope, varName: string): void {
  if (varName === '$this') return;
  scope.variables.add(varName);
  scope.varCounts.set(varName, (scope.varCounts.get(varName) || 0) + 1);
}

function stripLineNonCode(line: string, blockState: { inBlock: boolean }): string {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (blockState.inBlock) {
      if (ch === '*' && next === '/') {
        blockState.inBlock = false;
        i++;
      }
      continue;
    }

    if (ch === '/' && next === '/') break;
    if (ch === '#' && next !== '[') break;

    if (ch === '/' && next === '*') {
      blockState.inBlock = true;
      i++;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      while (i < line.length) {
        if (line[i] === '\\') {
          i += 2;
          continue;
        }
        if (line[i] === quote) break;
        i++;
      }
      out += ' ';
      continue;
    }

    out += ch;
  }
  return out;
}

function scanLinesForSymbols(lines: string[], sourceFile: string): FileSymbols {
  const globalScope = createScope('global', 1, lines.length, -1, null);
  const symbols: FileSymbols = {
    namespace: '',
    classes: new Map(),
    functions: new Map(),
    constants: new Map(),
    scopes: [globalScope],
    globalScope,
    templates: new Set(),
    typeAliases: new Set(),
  };

  let currentNamespace = '';
  let braceDepth = 0;
  const blockState = { inBlock: false };
  const scopeStack: VariableScope[] = [globalScope];
  let pendingFnScope: VariableScope | null = null;
  let pendingClass: ClassInfo | null = null;
  let activeClass: ClassInfo | null = null;
  let pendingDocblockLines: string[] = [];
  let inDocblock = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const text = lines[idx];
    const trimmed = text.trim();

    if (trimmed.startsWith('/**')) {
      inDocblock = true;
      pendingDocblockLines = [];
    }

    if (inDocblock) {
      pendingDocblockLines.push(text);

      const tmplMatch = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(text);
      if (tmplMatch) symbols.templates.add(tmplMatch[1]);

      const aliasMatch = /@(?:phpstan-|psalm-)?type\s+([A-Za-z_][a-zA-Z0-9_]*)/.exec(text);
      if (aliasMatch) symbols.typeAliases.add(aliasMatch[1]);

      const importAliasMatch = /@(?:phpstan-|psalm-)?import-type\s+([A-Za-z_][a-zA-Z0-9_]*)(?:.*?\bas\s+([A-Za-z_][a-zA-Z0-9_]*))?/.exec(text);
      if (importAliasMatch) symbols.typeAliases.add(importAliasMatch[2] || importAliasMatch[1]);

      const varDocMatch = /@var\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)(?:<[^>]*>)?\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)/.exec(text);
      if (varDocMatch) {
        const current = scopeStack[scopeStack.length - 1];
        current.varTypes.set(varDocMatch[2], varDocMatch[1]);
      }

      if (trimmed.includes('*/')) {
        inDocblock = false;
      }
      stripLineNonCode(text, blockState);
      continue;
    }

    const codeText = stripLineNonCode(text, blockState);
    const currentScope = scopeStack[scopeStack.length - 1];

    const nsMatch = /^\s*namespace\s+([A-Za-z_][A-Za-z0-9_\\]*)\s*[;{]/.exec(codeText);
    if (nsMatch) {
      currentNamespace = nsMatch[1].replace(/^\\+/, '');
      symbols.namespace = currentNamespace;
    }

    const classDeclMatch = /^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_][a-zA-Z0-9_]*)(.*)/.exec(codeText);
    if (classDeclMatch) {
      const kind = classDeclMatch[1] as ClassInfo['kind'];
      const name = classDeclMatch[2];
      const tail = classDeclMatch[3] || '';
      const parents: string[] = [];

      const extMatch = /\bextends\s+([A-Za-z0-9_\\,\s]+)/.exec(tail);
      if (extMatch) {
        for (const raw of extMatch[1].split(',')) {
          const clean = raw.trim().split(/\s+/)[0]?.split('\\').pop();
          if (clean && clean !== 'implements') parents.push(clean);
        }
      }

      const implMatch = /\bimplements\s+([A-Za-z0-9_\\,\s]+)/.exec(tail);
      if (implMatch) {
        for (const raw of implMatch[1].split(',')) {
          const clean = raw.trim().split(/\s+/)[0]?.split('\\').pop();
          if (clean) parents.push(clean);
        }
      }

      const fqcn = currentNamespace ? `${currentNamespace}\\${name}` : name;
      pendingClass = {
        name,
        fqcn,
        namespace: currentNamespace,
        sourceFile,
        kind,
        parents,
        traits: [],
        startLine: lineNum,
        endLine: lines.length,
        enterBraceDepth: braceDepth,
        methods: new Set(),
        staticMethods: new Set(),
        properties: new Set(),
        staticProperties: new Set(),
        constants: new Set(),
        cases: new Set(),
      };
      symbols.classes.set(name, pendingClass);

      for (const docLine of pendingDocblockLines) {
        const magicProp = /@property(?:-read|-write)?\s+.*?\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(docLine);
        if (magicProp) pendingClass.properties.add(magicProp[1]);

        const magicMethod = /@method\s+(static\s+)?(?:[^\s(]+\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/.exec(docLine);
        if (magicMethod) {
          if (magicMethod[1]) pendingClass.staticMethods.add(magicMethod[2]);
          else pendingClass.methods.add(magicMethod[2]);
        }
      }
      pendingDocblockLines = [];
    } else if (trimmed !== '' && pendingDocblockLines.length > 0) {
      const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
      if (assignMatch) {
        for (const docLine of pendingDocblockLines) {
          const unnamedVar = /@var\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)/.exec(docLine);
          if (unnamedVar) {
            currentScope.varTypes.set(assignMatch[1], unnamedVar[1]);
            break;
          }
        }
      }
      pendingDocblockLines = [];
    }

    const fnDeclMatch = /\bfunction\s*(?:&?\s*([a-zA-Z_][a-zA-Z0-9_]*))?\s*\(/.exec(codeText);
    if (fnDeclMatch) {
      const fnName = fnDeclMatch[1] || '';
      const isClosure = fnName === '';

      if (activeClass && fnName) {
        if (!fnName.startsWith('__')) {
          const beforeFn = codeText.slice(0, fnDeclMatch.index);
          if (/\bstatic\b/.test(beforeFn)) activeClass.staticMethods.add(fnName);
          else activeClass.methods.add(fnName);
        }
      } else if (!activeClass && fnName) {
        const fnFqcn = currentNamespace ? `${currentNamespace}\\${fnName}` : fnName;
        symbols.functions.set(fnName, { name: fnName, fqcn: fnFqcn, sourceFile });
      }

      pendingFnScope = createScope(
        isClosure ? 'closure' : 'function',
        lineNum,
        lines.length,
        braceDepth,
        currentScope
      );
      symbols.scopes.push(pendingFnScope);

      const useMatch = /\buse\s*\(([^)]*)\)/.exec(codeText);
      if (useMatch) {
        const useVarRegex = /\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
        let um: RegExpExecArray | null;
        while ((um = useVarRegex.exec(useMatch[1])) !== null) {
          const v = '$' + um[1];
          const outerType = currentScope.varTypes.get(v);
          if (outerType) pendingFnScope.varTypes.set(v, outerType);
        }
      }
    }

    const inClassDirectBody =
      activeClass !== null &&
      scopeStack.length === 1 &&
      pendingFnScope === null;

    if (inClassDirectBody && activeClass) {
      const traitUseMatch = /^\s*use\s+([A-Za-z0-9_\\,\s]+)[;{]/.exec(codeText);
      if (traitUseMatch) {
        for (const raw of traitUseMatch[1].split(',')) {
          const clean = raw.trim().split('\\').pop();
          if (clean) activeClass.traits.push(clean);
        }
      }
    }

    const classForMembers = activeClass || pendingClass;
    let isClassPropertyLine = false;

    if (classForMembers) {
      const propRegex = /\b(?:public|protected|private)\s+(?:(?:static|readonly|private\(set\)|protected\(set\))\s+)*(?:[?\\a-zA-Z0-9_|&]+\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        if (inClassDirectBody) isClassPropertyLine = true;
        if (/\bstatic\b/.test(pm[0])) {
          classForMembers.staticProperties.add(pm[1]);
        } else {
          classForMembers.properties.add(pm[1]);
        }
      }

      if (inClassDirectBody) {
        const constMatch = /\bconst\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
        if (constMatch) classForMembers.constants.add(constMatch[1]);

        if (classForMembers.kind === 'enum') {
          const caseMatch = /^\s*case\s+([A-Za-z_][a-zA-Z0-9_]*)/.exec(codeText);
          if (caseMatch) classForMembers.cases.add(caseMatch[1]);
        }
      }
    } else if (scopeStack.length === 1) {
      const topConstMatch = /^\s*const\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
      if (topConstMatch) {
        const cName = topConstMatch[1];
        const cFqcn = currentNamespace ? `${currentNamespace}\\${cName}` : cName;
        symbols.constants.set(cName, { name: cName, fqcn: cFqcn, sourceFile });
      }
    }

    const targetVarScope = pendingFnScope || currentScope;

    const arrowParamNames = new Set<string>();
    const arrowMatch = /\bfn\s*\(([^)]*)\)/.exec(codeText);
    if (arrowMatch) {
      const arrowScope = createScope('arrow', lineNum, lineNum, braceDepth, targetVarScope);
      symbols.scopes.push(arrowScope);

      const apRegex = /\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let apm: RegExpExecArray | null;
      while ((apm = apRegex.exec(arrowMatch[1])) !== null) {
        const v = '$' + apm[1];
        arrowParamNames.add(v);
        recordVar(arrowScope, v);
      }

      const typedArrowRegex = /\??\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)/g;
      let tam: RegExpExecArray | null;
      while ((tam = typedArrowRegex.exec(arrowMatch[1])) !== null) {
        arrowScope.varTypes.set(tam[2], tam[1]);
      }
    }

    if (!isClassPropertyLine && !inClassDirectBody) {
      const newMatch = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)/.exec(codeText);
      if (newMatch) {
        targetVarScope.varTypes.set(newMatch[1], newMatch[2]);
      }

      const typedParamRegex = /\??\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)/g;
      let tpm: RegExpExecArray | null;
      while ((tpm = typedParamRegex.exec(codeText)) !== null) {
        if (!arrowParamNames.has(tpm[2]) && !targetVarScope.varTypes.has(tpm[2])) {
          targetVarScope.varTypes.set(tpm[2], tpm[1]);
        }
      }

      const varRegex = /\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let vm: RegExpExecArray | null;
      while ((vm = varRegex.exec(codeText)) !== null) {
        const v = '$' + vm[1];
        if (!arrowParamNames.has(v)) {
          recordVar(targetVarScope, v);
        }
      }
    }

    for (let i = 0; i < codeText.length; i++) {
      const ch = codeText[i];

      if (ch === ';' && pendingFnScope) {
        pendingFnScope.endLine = lineNum;
        pendingFnScope = null;
      } else if (ch === '{') {
        if (pendingClass) {
          pendingClass.enterBraceDepth = braceDepth;
          activeClass = pendingClass;
          pendingClass = null;
        }
        if (pendingFnScope) {
          pendingFnScope.enterBraceDepth = braceDepth;
          scopeStack.push(pendingFnScope);
          pendingFnScope = null;
        }
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);

        while (
          scopeStack.length > 1 &&
          braceDepth <= scopeStack[scopeStack.length - 1].enterBraceDepth
        ) {
          const closed = scopeStack.pop()!;
          closed.endLine = lineNum;
        }

        if (activeClass && braceDepth <= activeClass.enterBraceDepth) {
          activeClass.endLine = lineNum;
          activeClass = null;
        }
      }
    }
  }

  return symbols;
}

function getDocSymbols(doc: Text, activeFile: string): FileSymbols {
  const cached = docSymbolCache.get(doc);
  if (cached) return cached;

  const lines: string[] = [];
  for (let i = 1; i <= doc.lines; i++) {
    lines.push(doc.line(i).text);
  }
  const symbols = scanLinesForSymbols(lines, activeFile);
  docSymbolCache.set(doc, symbols);
  return symbols;
}

function getSiblingSymbols(fileName: string, content: string): FileSymbols {
  const cached = siblingSymbolCache.get(fileName);
  if (cached && cached.content === content) {
    return cached.symbols;
  }
  const symbols = scanLinesForSymbols(content.split('\n'), fileName);
  siblingSymbolCache.set(fileName, { content, symbols });
  return symbols;
}

function mergeProjectSymbols(
  local: FileSymbols,
  ctx?: ProjectContextProvider
): {
  allClasses: Map<string, ClassInfo>;
  allFunctions: Map<string, SymbolEntry>;
  allConstants: Map<string, SymbolEntry>;
  allTypeAliases: Set<string>;
} {
  const allClasses = new Map<string, ClassInfo>(local.classes);
  const allFunctions = new Map<string, SymbolEntry>(local.functions);
  const allConstants = new Map<string, SymbolEntry>(local.constants);
  const allTypeAliases = new Set<string>(local.typeAliases);

  const files = ctx?.files;
  const activeFile = ctx?.activeFile;
  if (!files) {
    return { allClasses, allFunctions, allConstants, allTypeAliases };
  }

  for (const [fileName, content] of Object.entries(files)) {
    if (fileName === activeFile || !content) continue;
    if (fileName.endsWith('.stub') || fileName.endsWith('.stub.php')) continue;

    const sib = getSiblingSymbols(fileName, content);
    for (const [name, cls] of sib.classes) {
      if (!allClasses.has(name)) {
        allClasses.set(name, cls);
      }
    }
    for (const [fn, entry] of sib.functions) {
      if (!allFunctions.has(fn)) {
        allFunctions.set(fn, entry);
      }
    }
    for (const [cName, entry] of sib.constants) {
      if (!allConstants.has(cName)) {
        allConstants.set(cName, entry);
      }
    }
    for (const alias of sib.typeAliases) {
      allTypeAliases.add(alias);
    }
  }

  return { allClasses, allFunctions, allConstants, allTypeAliases };
}

function collectClassHierarchyMembers(
  startClass: ClassInfo,
  allClasses: Map<string, ClassInfo>
): {
  methods: Array<{ name: string; owner: string }>;
  properties: Array<{ name: string; owner: string }>;
  staticMethods: Array<{ name: string; owner: string }>;
  staticProperties: Array<{ name: string; owner: string }>;
  constants: Array<{ name: string; owner: string }>;
  cases: Array<{ name: string; owner: string }>;
} {
  const methods: Array<{ name: string; owner: string }> = [];
  const properties: Array<{ name: string; owner: string }> = [];
  const staticMethods: Array<{ name: string; owner: string }> = [];
  const staticProperties: Array<{ name: string; owner: string }> = [];
  const constants: Array<{ name: string; owner: string }> = [];
  const cases: Array<{ name: string; owner: string }> = [];

  const visited = new Set<string>();
  const queue: ClassInfo[] = [startClass];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    if (visited.has(cls.name)) continue;
    visited.add(cls.name);

    for (const m of cls.methods) methods.push({ name: m, owner: cls.name });
    for (const p of cls.properties) properties.push({ name: p, owner: cls.name });
    for (const sm of cls.staticMethods) staticMethods.push({ name: sm, owner: cls.name });
    for (const sp of cls.staticProperties) staticProperties.push({ name: sp, owner: cls.name });
    for (const c of cls.constants) constants.push({ name: c, owner: cls.name });
    for (const ec of cls.cases) cases.push({ name: ec, owner: cls.name });

    for (const parentName of [...cls.parents, ...cls.traits]) {
      const parentCls = allClasses.get(parentName);
      if (parentCls && !visited.has(parentCls.name)) {
        queue.push(parentCls);
      }
    }
  }

  return { methods, properties, staticMethods, staticProperties, constants, cases };
}

function findEnclosingClass(symbols: FileSymbols, lineNumber: number): ClassInfo | null {
  for (const cls of symbols.classes.values()) {
    if (lineNumber >= cls.startLine && lineNumber <= cls.endLine) {
      return cls;
    }
  }
  return null;
}

function findActiveScope(symbols: FileSymbols, lineNumber: number): VariableScope {
  let best = symbols.globalScope;
  let bestSpan = Infinity;

  for (const scope of symbols.scopes) {
    if (lineNumber >= scope.startLine && lineNumber <= scope.endLine) {
      const span = scope.endLine - scope.startLine;
      if (span <= bestSpan) {
        best = scope;
        bestSpan = span;
      }
    }
  }

  return best;
}

function collectScopeVariables(scope: VariableScope): {
  variables: Set<string>;
  varCounts: Map<string, number>;
  varTypes: Map<string, string>;
} {
  const variables = new Set<string>();
  const varCounts = new Map<string, number>();
  const varTypes = new Map<string, string>();

  const chain: VariableScope[] = [scope];
  let cur = scope;
  while (cur.kind === 'arrow' && cur.parent) {
    chain.push(cur.parent);
    cur = cur.parent;
  }

  for (let i = chain.length - 1; i >= 0; i--) {
    const s = chain[i];
    for (const v of s.variables) {
      variables.add(v);
      varCounts.set(v, (varCounts.get(v) || 0) + (s.varCounts.get(v) || 0));
    }
    for (const [k, t] of s.varTypes) {
      varTypes.set(k, t);
    }
  }

  return { variables, varCounts, varTypes };
}

function findDocblockTargetScope(doc: Text, symbols: FileSymbols, lineNumber: number): VariableScope | null {
  let endLine = lineNumber;
  const maxScan = Math.min(doc.lines, lineNumber + 30);
  for (let i = lineNumber; i <= maxScan; i++) {
    if (doc.line(i).text.includes('*/')) {
      endLine = i;
      break;
    }
  }

  for (const scope of symbols.scopes) {
    if (
      scope.kind !== 'global' &&
      scope.startLine >= endLine &&
      scope.startLine <= endLine + 3
    ) {
      return scope;
    }
  }
  return null;
}

function dedupeCompletions(items: Completion[]): Completion[] {
  const seen = new Set<string>();
  const result: Completion[] = [];
  for (const item of items) {
    const key = `${item.type || ''}:${item.label}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

export function createPhpdocAutocomplete(getProjectContext?: () => ProjectContextProvider) {
  function phpdocCompletionSource(context: CompletionContext): CompletionResult | null {
    const { state, pos, explicit } = context;
    const zone = getCursorZone(state.doc, pos);

    if (zone === 'string' || zone === 'lineComment' || zone === 'blockComment') {
      if (!explicit) return null;
    }

    const projectCtx = getProjectContext ? getProjectContext() : undefined;
    const activeFileName = projectCtx?.activeFile || 'index.php';
    const localSymbols = getDocSymbols(state.doc, activeFileName);
    const { allClasses, allFunctions, allConstants, allTypeAliases } = mergeProjectSymbols(localSymbols, projectCtx);
    const currentLine = state.doc.lineAt(pos).number;
    const enclosingClass = findEnclosingClass(localSymbols, currentLine);
    const activeScope = findActiveScope(localSymbols, currentLine);
    const visible = collectScopeVariables(activeScope);

    if (zone === 'docblock') {
      const tagMatch = context.matchBefore(/@[a-zA-Z0-9_-]*/);
      if (tagMatch) {
        return {
          from: tagMatch.from,
          options: PHPDOC_TAG_COMPLETIONS,
          validFor: /^@[a-zA-Z0-9_-]*$/,
        };
      }

      const docVarMatch = context.matchBefore(/\$[a-zA-Z0-9_]*/);
      if (docVarMatch) {
        const options: Completion[] = [{ label: '$this', type: 'keyword', detail: 'identity', boost: 1 }];
        const targetFn = findDocblockTargetScope(state.doc, localSymbols, currentLine);
        if (targetFn) {
          for (const v of targetFn.variables) {
            options.push({ label: v, type: 'variable', detail: 'param', boost: 3 });
          }
        }
        for (const v of visible.variables) {
          options.push({ label: v, type: 'variable', detail: 'local', boost: 2 });
        }
        return {
          from: docVarMatch.from,
          options: dedupeCompletions(options),
          validFor: /^\$[a-zA-Z0-9_]*$/,
        };
      }

      const typeMatch = context.matchBefore(/[a-zA-Z_][a-zA-Z0-9_-]*/);
      if (typeMatch && (explicit || typeMatch.text.length >= 2)) {
        const options: Completion[] = [];

        for (const t of localSymbols.templates) {
          options.push({ label: t, type: 'type', detail: 'template', boost: 4 });
        }
        for (const alias of allTypeAliases) {
          options.push({ label: alias, type: 'type', detail: 'type alias', boost: 4 });
        }
        for (const cls of allClasses.values()) {
          const detail = cls.sourceFile === activeFileName ? cls.kind : cls.sourceFile;
          options.push({
            label: cls.name,
            type: cls.kind === 'interface' ? 'interface' : 'class',
            detail,
            boost: 3,
          });
        }

        options.push(...PHPDOC_TYPE_COMPLETIONS, ...BUILTIN_CLASSES);

        return {
          from: typeMatch.from,
          options: dedupeCompletions(options),
          validFor: /^[a-zA-Z0-9_-]*$/,
        };
      }

      return null;
    }

    const useFnMatch = context.matchBefore(/\buse\s+function\s+([a-zA-Z0-9_\\]*)/);
    if (useFnMatch && enclosingClass === null) {
      const prefixMatch = /^\buse\s+function\s+/.exec(useFnMatch.text);
      const from = useFnMatch.from + (prefixMatch ? prefixMatch[0].length : 0);
      const options: Completion[] = [];
      for (const fn of allFunctions.values()) {
        options.push({
          label: fn.fqcn,
          apply: `${fn.fqcn};`,
          type: 'function',
          detail: fn.sourceFile,
          boost: 4,
        });
      }
      if (options.length === 0) return null;
      return {
        from,
        options: dedupeCompletions(options),
        validFor: /^[a-zA-Z0-9_\\]*$/,
      };
    }

    const useConstMatch = context.matchBefore(/\buse\s+const\s+([a-zA-Z0-9_\\]*)/);
    if (useConstMatch && enclosingClass === null) {
      const prefixMatch = /^\buse\s+const\s+/.exec(useConstMatch.text);
      const from = useConstMatch.from + (prefixMatch ? prefixMatch[0].length : 0);
      const options: Completion[] = [];
      for (const c of allConstants.values()) {
        options.push({
          label: c.fqcn,
          apply: `${c.fqcn};`,
          type: 'constant',
          detail: c.sourceFile,
          boost: 4,
        });
      }
      if (options.length === 0) return null;
      return {
        from,
        options: dedupeCompletions(options),
        validFor: /^[a-zA-Z0-9_\\]*$/,
      };
    }

    const useImportMatch = context.matchBefore(/\buse\s+([a-zA-Z0-9_\\]*)/);
    if (useImportMatch && enclosingClass === null) {
      const spaceIdx = useImportMatch.text.search(/\s+/);
      const from = useImportMatch.from + spaceIdx + useImportMatch.text.slice(spaceIdx).match(/^\s+/)![0].length;
      const options: Completion[] = [
        { label: 'TypePHP\\TypePHP', apply: 'TypePHP\\TypePHP;', type: 'class', detail: 'Core API', boost: 3 },
        { label: 'TypePHP\\Exception\\TypeError', apply: 'TypePHP\\Exception\\TypeError;', type: 'class', detail: 'Exception', boost: 2 },
      ];
      for (const cls of allClasses.values()) {
        if (cls.fqcn) {
          options.push({
            label: cls.fqcn,
            apply: `${cls.fqcn};`,
            type: cls.kind === 'interface' ? 'interface' : 'class',
            detail: cls.sourceFile,
            boost: 4,
          });
        }
      }
      return {
        from,
        options: dedupeCompletions(options),
        validFor: /^[a-zA-Z0-9_\\]*$/,
      };
    }

    const staticMatch = context.matchBefore(/([a-zA-Z_\\][a-zA-Z0-9_\\]*)::([a-zA-Z0-9_$]*)/);
    if (staticMatch) {
      const sepIdx = staticMatch.text.lastIndexOf('::');
      const rawTarget = staticMatch.text.slice(0, sepIdx);
      const targetName = rawTarget.split('\\').pop() || rawTarget;
      const from = staticMatch.from + sepIdx + 2;

      if (targetName === 'TypePHP') {
        return { from, options: TYPEPHP_FACADE_COMPLETIONS, validFor: /^[a-zA-Z0-9_$]*$/ };
      }
      if (targetName === 'PDO') {
        return { from, options: PDO_STATIC_COMPLETIONS, validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      const cls =
        targetName === 'self' || targetName === 'static'
          ? enclosingClass
          : allClasses.get(targetName) || null;

      if (cls) {
        const members = collectClassHierarchyMembers(cls, allClasses);
        const options: Completion[] = [{ label: 'class', type: 'constant', detail: 'class-string' }];
        for (const c of members.constants) options.push({ label: c.name, type: 'constant', detail: c.owner, boost: 3 });
        for (const c of members.cases) options.push({ label: c.name, type: 'enum', detail: `${c.owner} case`, boost: 3 });
        for (const m of members.staticMethods) options.push(methodCompletion(m.name, `${m.owner}::`, false, 3));
        for (const p of members.staticProperties) options.push({ label: `$${p.name}`, type: 'property', detail: p.owner, boost: 2 });
        return { from, options: dedupeCompletions(options), validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      return {
        from,
        options: [{ label: 'class', type: 'constant', detail: 'class-string' }],
        validFor: /^[a-zA-Z0-9_$]*$/,
      };
    }

    const objMatch = context.matchBefore(/(\$[a-zA-Z_][a-zA-Z0-9_]*)\??->([a-zA-Z0-9_]*)/);
    if (objMatch) {
      const arrowIdx = objMatch.text.lastIndexOf('->');
      const varName = objMatch.text.slice(0, arrowIdx).replace(/\?$/, '');
      const from = objMatch.from + arrowIdx + 2;

      const targetClassName = varName === '$this'
        ? enclosingClass?.name || null
        : visible.varTypes.get(varName) || null;

      if (targetClassName === 'PDO') {
        return { from, options: PDO_INSTANCE_COMPLETIONS, validFor: /^[a-zA-Z0-9_]*$/ };
      }
      if (targetClassName === 'Generator') {
        return { from, options: GENERATOR_INSTANCE_COMPLETIONS, validFor: /^[a-zA-Z0-9_]*$/ };
      }

      const targetClass = targetClassName ? allClasses.get(targetClassName) || null : null;
      const options: Completion[] = [];

      if (targetClass) {
        const members = collectClassHierarchyMembers(targetClass, allClasses);
        for (const p of members.properties) {
          options.push({ label: p.name, type: 'property', detail: p.owner, boost: 3 });
        }
        for (const m of members.methods) {
          options.push(methodCompletion(m.name, `${m.owner}->`, false, 3));
        }
        if (targetClass.kind === 'enum') {
          options.push({ label: 'name', type: 'property', detail: 'string', boost: 2 });
          options.push({ label: 'value', type: 'property', detail: 'int|string', boost: 2 });
        }
      } else {
        for (const cls of allClasses.values()) {
          for (const p of cls.properties) {
            options.push({ label: p, type: 'property', detail: cls.name, boost: 1 });
          }
          for (const m of cls.methods) {
            options.push(methodCompletion(m, `${cls.name}->`, false, 1));
          }
        }
      }

      if (options.length === 0) return null;
      return {
        from,
        options: dedupeCompletions(options),
        validFor: /^[a-zA-Z0-9_]*$/,
      };
    }

    const varMatch = context.matchBefore(/\$[a-zA-Z0-9_]*/);
    if (varMatch) {
      const options: Completion[] = [];
      if (enclosingClass && activeScope.kind !== 'global') {
        options.push({ label: '$this', type: 'keyword', detail: enclosingClass.name, boost: 3 });
      }
      for (const v of visible.variables) {
        if (v === varMatch.text && (visible.varCounts.get(v) || 0) <= 1) {
          continue;
        }
        const inferred = visible.varTypes.get(v);
        options.push({ label: v, type: 'variable', detail: inferred || 'local', boost: 2 });
      }
      if (options.length === 0) return null;
      return {
        from: varMatch.from,
        options,
        validFor: /^\$[a-zA-Z0-9_]*$/,
      };
    }

    const wordMatch = context.matchBefore(/[a-zA-Z_][a-zA-Z0-9_]*/);
    if (wordMatch && (explicit || wordMatch.text.length >= 2)) {
      const options: Completion[] = [];

      for (const cls of allClasses.values()) {
        const detail = cls.sourceFile === activeFileName ? cls.kind : cls.sourceFile;
        options.push({
          label: cls.name,
          type: cls.kind === 'interface' ? 'interface' : 'class',
          detail,
          boost: 3,
        });
      }

      for (const fn of allFunctions.values()) {
        const detail = fn.sourceFile === activeFileName ? 'in file' : fn.sourceFile;
        options.push(fnCompletion(fn.name, detail, false, 3));
      }

      for (const c of allConstants.values()) {
        const detail = c.sourceFile === activeFileName ? 'const' : c.sourceFile;
        options.push({
          label: c.name,
          type: 'constant',
          detail,
          boost: 3,
        });
      }

      options.push(...BUILTIN_CLASSES, ...BUILTIN_FUNCTIONS, ...PHP_KEYWORDS);

      return {
        from: wordMatch.from,
        options: dedupeCompletions(options),
        validFor: /^[a-zA-Z0-9_]*$/,
      };
    }

    return null;
  }

  return autocompletion({
    override: [phpdocCompletionSource],
    activateOnTyping: true,
    maxRenderedOptions: 25,
    icons: true,
  });
}

export const phpdocAutocomplete = createPhpdocAutocomplete();
