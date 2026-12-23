import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';
import { Text, type ChangeSpec } from '@codemirror/state';
import {
  extractShapeFields,
  extractStringLiterals,
  parseTypeAliasDecl,
  parseTypeAliasImport,
  parseGenericTypeExpr,
} from './php-type-algebra';
import {
  buildImportChangeForLine,
  buildProjectIndex,
  collectClassHierarchyMembers,
  computeAutoImportChange,
  computeEffectiveVarTypes,
  expandTypeAliases,
  extractArrowChainBeforePos,
  findDocblockTargetScope,
  findEnclosingArrayLiteralContext,
  findEnclosingCallContext,
  getVisibleTypeAliases,
  resolveTypeAliasDefinition,
  resolveClassInfo,
  resolveExpressionType,
  type FileSymbolIndex,
  type IndexedClass,
  type NamespaceBlock,
  type ProjectContextProvider,
  type ProjectIndex,
} from './php-symbol-index';

export { buildImportChangeForLine, type ProjectContextProvider };

type CursorZone = 'docblock' | 'blockComment' | 'lineComment' | 'string' | 'code';

function insertBracketed(prefix: string, suffix: string, nextCharGuard: string) {
  return (view: EditorView, _completion: Completion, from: number, to: number) => {
    const nextChar = view.state.doc.sliceString(to, to + 1);
    if (nextChar === nextCharGuard) {
      const guardIdx = prefix.indexOf(nextCharGuard);
      const plain = guardIdx !== -1 ? prefix.slice(0, guardIdx) : prefix;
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

function makeAutoImportApply(
  localSymbols: FileSymbolIndex,
  activeBlock: NamespaceBlock,
  importKind: 'class' | 'function' | 'const',
  shortName: string,
  fqcn: string,
  targetNamespace: string,
  withParens: boolean
) {
  return (view: EditorView, _completion: Completion, from: number, to: number) => {
    const doc = view.state.doc;
    const { change, useFqcnInline } = computeAutoImportChange(
      doc,
      localSymbols,
      activeBlock,
      importKind,
      shortName,
      fqcn,
      targetNamespace,
      from
    );

    const insertedName = useFqcnInline ? `\\${fqcn}` : shortName;
    const nextChar = doc.sliceString(to, to + 1);
    const appendParens = withParens && nextChar !== '(';
    const wordInsert = appendParens ? `${insertedName}()` : insertedName;
    const cursorOffset = appendParens ? insertedName.length + 1 : wordInsert.length;

    const changes: ChangeSpec[] = [];
    let shift = 0;

    if (change) {
      changes.push(change);
      shift =
        typeof (change as { insert?: string }).insert === 'string'
          ? (change as { insert: string }).insert.length
          : 0;
    }

    changes.push({ from, to, insert: wordInsert });

    view.dispatch({
      changes,
      selection: { anchor: from + shift + cursorOffset },
    });
  };
}

const PHPDOC_TAG_COMPLETIONS: Completion[] = [
  { label: '@param', apply: '@param ', type: 'keyword', detail: 'Parameter contract', boost: 3 },
  { label: '@return', apply: '@return ', type: 'keyword', detail: 'Return contract', boost: 3 },
  { label: '@var', apply: '@var ', type: 'keyword', detail: 'Variable / property type', boost: 3 },
  { label: '@template', apply: '@template ', type: 'keyword', detail: 'Generic parameter', boost: 3 },
  { label: '@template-covariant', apply: '@template-covariant ', type: 'keyword', detail: 'Covariant generic', boost: 2 },
  { label: '@template-contravariant', apply: '@template-contravariant ', type: 'keyword', detail: 'Contravariant generic', boost: 2 },
  { label: '@template-bind', apply: insertBracketed('@template-bind <', '>', '<'), type: 'keyword', detail: 'Explicit call-site generic bind', boost: 2 },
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
  { label: '@property', apply: '@property ', type: 'keyword', detail: 'Magic property', boost: 2 },
  { label: '@property-read', apply: '@property-read ', type: 'keyword', detail: 'Magic __get property', boost: 2 },
  { label: '@property-write', apply: '@property-write ', type: 'keyword', detail: 'Magic __set property', boost: 2 },
  { label: '@method', apply: '@method ', type: 'keyword', detail: 'Magic __call method', boost: 2 },
  { label: '@phpstan-property', apply: '@phpstan-property ', type: 'keyword', detail: 'PHPStan magic property', boost: 0 },
  { label: '@phpstan-property-read', apply: '@phpstan-property-read ', type: 'keyword', detail: 'PHPStan magic __get', boost: 0 },
  { label: '@phpstan-property-write', apply: '@phpstan-property-write ', type: 'keyword', detail: 'PHPStan magic __set', boost: 0 },
  { label: '@phpstan-method', apply: '@phpstan-method ', type: 'keyword', detail: 'PHPStan magic method', boost: 0 },
  { label: '@psalm-property', apply: '@psalm-property ', type: 'keyword', detail: 'Psalm magic property', boost: 0 },
  { label: '@psalm-property-read', apply: '@psalm-property-read ', type: 'keyword', detail: 'Psalm magic __get', boost: 0 },
  { label: '@psalm-property-write', apply: '@psalm-property-write ', type: 'keyword', detail: 'Psalm magic __set', boost: 0 },
  { label: '@psalm-method', apply: '@psalm-method ', type: 'keyword', detail: 'Psalm magic method', boost: 0 },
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
  { label: '@phpstan-template-bind', apply: insertBracketed('@phpstan-template-bind <', '>', '<'), type: 'keyword', detail: 'Priority 1 call-site bind', boost: 0 },
  { label: '@psalm-param', apply: '@psalm-param ', type: 'keyword', detail: 'Priority 2 param', boost: 0 },
  { label: '@psalm-return', apply: '@psalm-return ', type: 'keyword', detail: 'Priority 2 return', boost: 0 },
  { label: '@psalm-var', apply: '@psalm-var ', type: 'keyword', detail: 'Priority 2 var', boost: 0 },
  { label: '@psalm-template', apply: '@psalm-template ', type: 'keyword', detail: 'Priority 2 template', boost: 0 },
  { label: '@psalm-template-covariant', apply: '@psalm-template-covariant ', type: 'keyword', detail: 'Priority 2 covariant', boost: 0 },
  { label: '@psalm-template-contravariant', apply: '@psalm-template-contravariant ', type: 'keyword', detail: 'Priority 2 contravariant', boost: 0 },
  { label: '@psalm-template-bind', apply: insertBracketed('@psalm-template-bind <', '>', '<'), type: 'keyword', detail: 'Priority 2 call-site bind', boost: 0 },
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
  { label: 'class-string-map<T, V>', type: 'type', detail: 'Dependent class-string map', boost: 2, apply: insertBracketed('class-string-map<', '>', '<') },
  { label: 'new<T>', type: 'type', detail: 'Instance of class-string T', boost: 2, apply: insertBracketed('new<', '>', '<') },
  { label: 'interface-string', type: 'type', detail: 'Existing interface', boost: 1 },
  { label: 'trait-string', type: 'type', detail: 'Existing trait', boost: 1 },
  { label: 'enum-string', type: 'type', detail: 'Existing enum', boost: 1 },
  { label: 'positive-float', type: 'type', detail: 'float > 0.0', boost: 1 },
  { label: 'negative-float', type: 'type', detail: 'float < 0.0', boost: 1 },
  { label: 'non-negative-float', type: 'type', detail: 'float >= 0.0', boost: 1 },
  { label: 'non-positive-float', type: 'type', detail: 'float <= 0.0', boost: 1 },
  { label: 'non-zero-float', type: 'type', detail: 'float != 0.0', boost: 1 },
  { label: 'finite-float', type: 'type', detail: 'Finite float (not INF/NAN)', boost: 1 },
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

const FALLBACK_TYPEPHP_STATIC: Completion[] = [
  methodCompletion('getGenericType', '($instance, ?$name): ?string', false, 3),
  methodCompletion('getGenericTypes', '($instance): array', false, 3),
  methodCompletion('getGenericVariance', '($instance, ?$name): string', false, 2),
  methodCompletion('getGenericVariances', '($instance): array', false, 2),
  methodCompletion('getViolations', '(): list<Violation>', true, 2),
  methodCompletion('setConfig', '(array $config): void', false, 1),
  { label: 'class', type: 'constant', detail: 'class-string' },
];

const FALLBACK_PDO_STATIC: Completion[] = [
  { label: 'ATTR_ERRMODE', type: 'constant', detail: 'PDO attribute' },
  { label: 'ERRMODE_EXCEPTION', type: 'constant', detail: 'Throw on DB error' },
  { label: 'FETCH_ASSOC', type: 'constant', detail: 'Associative array row' },
  { label: 'FETCH_OBJ', type: 'constant', detail: 'stdClass row' },
  { label: 'FETCH_COLUMN', type: 'constant', detail: 'Single column' },
  { label: 'class', type: 'constant', detail: 'class-string' },
];

const FALLBACK_PDO_INSTANCE: Completion[] = [
  methodCompletion('exec', '(string $statement): int|false', false, 2),
  methodCompletion('query', '(string $query): PDOStatement|false', false, 2),
  methodCompletion('prepare', '(string $query): PDOStatement|false', false, 2),
  methodCompletion('setAttribute', '(int $attr, mixed $value): bool', false, 2),
  methodCompletion('beginTransaction', '(): bool', true, 1),
  methodCompletion('commit', '(): bool', true, 1),
  methodCompletion('rollBack', '(): bool', true, 1),
];

const FALLBACK_GENERATOR_INSTANCE: Completion[] = [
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
  { label: 'JsonSerializable', type: 'interface', detail: 'JSON', boost: 1 },
  { label: 'Serializable', type: 'interface', detail: 'Core', boost: 0 },
  { label: 'UnitEnum', type: 'interface', detail: 'Core', boost: 0 },
  { label: 'BackedEnum', type: 'interface', detail: 'Core', boost: 0 },
  { label: 'SeekableIterator', type: 'interface', detail: 'SPL', boost: 0 },
  { label: 'OuterIterator', type: 'interface', detail: 'SPL', boost: 0 },
  { label: 'RecursiveIterator', type: 'interface', detail: 'SPL', boost: 0 },
  { label: 'stdClass', type: 'class', detail: 'Core', boost: 1 },
  { label: 'WeakMap', type: 'class', detail: 'Core', boost: 1 },
  { label: 'WeakReference', type: 'class', detail: 'Core', boost: 0 },
  { label: 'PDO', type: 'class', detail: 'SQLite / DB', boost: 1 },
  { label: 'PDOStatement', type: 'class', detail: 'SQLite / DB', boost: 0 },
  { label: 'PDOException', type: 'class', detail: 'SQLite / DB', boost: 0 },
  { label: 'DateTimeImmutable', type: 'class', detail: 'Date', boost: 0 },
  { label: 'DateTime', type: 'class', detail: 'Date', boost: 0 },
  { label: 'DateTimeInterface', type: 'interface', detail: 'Date', boost: 0 },
  { label: 'DateTimeZone', type: 'class', detail: 'Date', boost: 0 },
  { label: 'DateInterval', type: 'class', detail: 'Date', boost: 0 },
  { label: 'SplQueue', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'SplStack', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'SplFixedArray', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'SplObjectStorage', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'RecursiveArrayIterator', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'RecursiveIteratorIterator', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'ReflectionClass', type: 'class', detail: 'Reflection', boost: 0 },
  { label: 'ReflectionMethod', type: 'class', detail: 'Reflection', boost: 0 },
  { label: 'ReflectionFunction', type: 'class', detail: 'Reflection', boost: 0 },
  { label: 'ReflectionProperty', type: 'class', detail: 'Reflection', boost: 0 },
  { label: 'ReflectionEnum', type: 'class', detail: 'Reflection', boost: 0 },
  { label: 'Throwable', type: 'interface', detail: 'Core', boost: 0 },
  { label: 'Error', type: 'class', detail: 'Core', boost: 0 },
  { label: 'Exception', type: 'class', detail: 'Core', boost: 0 },
  { label: 'AssertionError', type: 'class', detail: 'Core', boost: 0 },
  { label: 'ValueError', type: 'class', detail: 'Core', boost: 0 },
  { label: 'LogicException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'DomainException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'OutOfBoundsException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'UnexpectedValueException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'RuntimeException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'InvalidArgumentException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'BadMethodCallException', type: 'class', detail: 'SPL', boost: 0 },
  { label: 'SensitiveParameter', type: 'class', detail: 'PHP 8.2 attribute', boost: 0 },
  { label: 'AllowDynamicProperties', type: 'class', detail: 'PHP 8.2 attribute', boost: 0 },
  { label: 'Override', type: 'class', detail: 'PHP 8.3 attribute', boost: 0 },
  { label: 'Deprecated', type: 'class', detail: 'PHP 8.4 attribute', boost: 0 },
  { label: 'NoDiscard', type: 'class', detail: 'PHP 8.5 attribute', boost: 0 },
  { label: 'ReturnTypeWillChange', type: 'class', detail: 'PHP 8.1 attribute', boost: 0 },
  { label: 'Attribute', type: 'class', detail: 'Core attribute', boost: 0 },
];

const BUILTIN_FUNCTIONS: Completion[] = [
  // Arrays & Iterators
  fnCompletion('count', '(Countable|array $val): int'),
  fnCompletion('array_map', '(?callable $cb, array $arr): array'),
  fnCompletion('array_filter', '(array $arr, ?callable $cb, int $mode = 0): array'),
  fnCompletion('array_values', '(array $arr): list'),
  fnCompletion('array_keys', '(array $arr): list'),
  fnCompletion('array_key_exists', '(int|string $key, array $arr): bool'),
  fnCompletion('array_key_first', '(array $arr): int|string|null'),
  fnCompletion('array_key_last', '(array $arr): int|string|null'),
  fnCompletion('array_first', '(array $arr): mixed'),
  fnCompletion('array_last', '(array $arr): mixed'),
  fnCompletion('array_find', '(array $arr, callable $cb): mixed'),
  fnCompletion('array_find_key', '(array $arr, callable $cb): int|string|null'),
  fnCompletion('array_any', '(array $arr, callable $cb): bool'),
  fnCompletion('array_all', '(array $arr, callable $cb): bool'),
  fnCompletion('array_merge', '(array ...$arrays): array'),
  fnCompletion('array_walk', '(array &$arr, callable $cb): true'),
  fnCompletion('array_reduce', '(array $arr, callable $cb, mixed $init)'),
  fnCompletion('array_search', '(mixed $needle, array $haystack, bool $strict): int|string|false'),
  fnCompletion('array_sum', '(array $arr): int|float'),
  fnCompletion('array_unique', '(array $arr, int $flags = SORT_STRING): array'),
  fnCompletion('array_slice', '(array $arr, int $offset, ?int $len = null): array'),
  fnCompletion('array_chunk', '(array $arr, int $length, bool $preserve_keys = false): array'),
  fnCompletion('array_combine', '(array $keys, array $values): array'),
  fnCompletion('array_column', '(array $arr, int|string|null $col, int|string|null $idx = null): array'),
  fnCompletion('array_flip', '(array $arr): array'),
  fnCompletion('array_reverse', '(array $arr, bool $preserve_keys = false): array'),
  fnCompletion('array_diff', '(array $arr, array ...$arrays): array'),
  fnCompletion('array_intersect', '(array $arr, array ...$arrays): array'),
  fnCompletion('array_fill', '(int $start_index, int $count, mixed $val): array'),
  fnCompletion('array_push', '(array &$arr, mixed ...$values): int'),
  fnCompletion('array_pop', '(array &$arr): mixed'),
  fnCompletion('array_shift', '(array &$arr): mixed'),
  fnCompletion('array_unshift', '(array &$arr, mixed ...$values): int'),
  fnCompletion('array_is_list', '(array $arr): bool'),
  fnCompletion('in_array', '(mixed $needle, array $haystack, bool $strict): bool'),
  fnCompletion('range', '(int|float|string $start, int|float|string $end): list'),
  fnCompletion('sort', '(array &$arr, int $flags = SORT_REGULAR): true'),
  fnCompletion('rsort', '(array &$arr, int $flags = SORT_REGULAR): true'),
  fnCompletion('asort', '(array &$arr, int $flags = SORT_REGULAR): true'),
  fnCompletion('ksort', '(array &$arr, int $flags = SORT_REGULAR): true'),
  fnCompletion('usort', '(array &$arr, callable $cb): true'),
  fnCompletion('uasort', '(array &$arr, callable $cb): true'),
  fnCompletion('uksort', '(array &$arr, callable $cb): true'),
  fnCompletion('reset', '(array|object &$arr): mixed'),
  fnCompletion('end', '(array|object &$arr): mixed'),
  fnCompletion('current', '(array|object $arr): mixed'),
  fnCompletion('key', '(array|object $arr): int|string|null'),
  fnCompletion('iterator_to_array', '(Traversable|array $it, bool $preserve_keys = true): array'),
  fnCompletion('iterator_count', '(Traversable|array $it): int'),

  // Strings & Regex
  fnCompletion('implode', '(string $sep, array $arr): string'),
  fnCompletion('explode', '(string $sep, string $str): list<string>'),
  fnCompletion('strlen', '(string $str): int'),
  fnCompletion('str_contains', '(string $haystack, string $needle): bool'),
  fnCompletion('str_starts_with', '(string $haystack, string $needle): bool'),
  fnCompletion('str_ends_with', '(string $haystack, string $needle): bool'),
  fnCompletion('str_replace', '(string|array $search, string|array $replace, string|array $subject)'),
  fnCompletion('str_ireplace', '(string|array $search, string|array $replace, string|array $subject)'),
  fnCompletion('str_repeat', '(string $str, int $times): string'),
  fnCompletion('str_pad', '(string $str, int $length, string $pad = " "): string'),
  fnCompletion('str_split', '(string $str, int $length = 1): list<string>'),
  fnCompletion('strpos', '(string $haystack, string $needle, int $offset = 0): int|false'),
  fnCompletion('strrpos', '(string $haystack, string $needle, int $offset = 0): int|false'),
  fnCompletion('strtolower', '(string $str): string'),
  fnCompletion('strtoupper', '(string $str): string'),
  fnCompletion('ucfirst', '(string $str): string'),
  fnCompletion('lcfirst', '(string $str): string'),
  fnCompletion('trim', '(string $str, string $chars = " \\n\\r\\t\\v\\0"): string'),
  fnCompletion('ltrim', '(string $str, string $chars = " \\n\\r\\t\\v\\0"): string'),
  fnCompletion('rtrim', '(string $str, string $chars = " \\n\\r\\t\\v\\0"): string'),
  fnCompletion('substr', '(string $str, int $offset, ?int $len = null): string'),
  fnCompletion('sprintf', '(string $format, mixed ...$values): string'),
  fnCompletion('printf', '(string $format, mixed ...$values): int'),
  fnCompletion('number_format', '(float $num, int $decimals = 0): string'),
  fnCompletion('preg_match', '(string $pattern, string $subject, array &$matches = null): int|false'),
  fnCompletion('preg_match_all', '(string $pattern, string $subject, array &$matches = null): int|false'),
  fnCompletion('preg_replace', '(string|array $pattern, string|array $replace, string|array $subject)'),
  fnCompletion('preg_split', '(string $pattern, string $subject, int $limit = -1, int $flags = 0)'),

  // JSON, Encoding, Crypto & Random
  fnCompletion('json_encode', '(mixed $value, int $flags = 0): string|false'),
  fnCompletion('json_decode', '(string $json, ?bool $assoc = null, int $depth = 512, int $flags = 0): mixed'),
  fnCompletion('json_validate', '(string $json, int $depth = 512, int $flags = 0): bool'),
  fnCompletion('base64_encode', '(string $str): string'),
  fnCompletion('base64_decode', '(string $str, bool $strict = false): string|false'),
  fnCompletion('bin2hex', '(string $str): string'),
  fnCompletion('hex2bin', '(string $str): string|false'),
  fnCompletion('hash', '(string $algo, string $data, bool $binary = false): string'),
  fnCompletion('random_int', '(int $min, int $max): int'),
  fnCompletion('random_bytes', '(int $length): string'),
  fnCompletion('uniqid', '(string $prefix = "", bool $more_entropy = false): string'),
  fnCompletion('serialize', '(mixed $value): string'),
  fnCompletion('unserialize', '(string $data, array $options = []): mixed'),
  fnCompletion('http_build_query', '(array|object $data): string'),
  fnCompletion('parse_url', '(string $url, int $component = -1)'),

  // Debug, Type, Reflection & Runtime Inspection
  fnCompletion('print_r', '(mixed $value, bool $return = false)'),
  fnCompletion('var_dump', '(mixed ...$values): void'),
  fnCompletion('var_export', '(mixed $value, bool $return = false)'),
  fnCompletion('get_class', '(object $obj): class-string'),
  fnCompletion('get_debug_type', '(mixed $value): string'),
  fnCompletion('get_object_vars', '(object $obj): array'),
  fnCompletion('get_parent_class', '(object|string $obj = null): string|false'),
  fnCompletion('is_array', '(mixed $val): bool'),
  fnCompletion('is_int', '(mixed $val): bool'),
  fnCompletion('is_string', '(mixed $val): bool'),
  fnCompletion('is_float', '(mixed $val): bool'),
  fnCompletion('is_bool', '(mixed $val): bool'),
  fnCompletion('is_object', '(mixed $val): bool'),
  fnCompletion('is_null', '(mixed $val): bool'),
  fnCompletion('is_callable', '(mixed $val): bool'),
  fnCompletion('is_iterable', '(mixed $val): bool'),
  fnCompletion('is_countable', '(mixed $val): bool'),
  fnCompletion('is_scalar', '(mixed $val): bool'),
  fnCompletion('is_numeric', '(mixed $val): bool'),
  fnCompletion('is_resource', '(mixed $val): bool'),
  fnCompletion('is_a', '(mixed $objOrClass, string $class, bool $allowString = false): bool'),
  fnCompletion('is_subclass_of', '(mixed $objOrClass, string $class, bool $allowString = true): bool'),
  fnCompletion('class_exists', '(string $class, bool $autoload = true): bool'),
  fnCompletion('interface_exists', '(string $interface, bool $autoload = true): bool'),
  fnCompletion('trait_exists', '(string $trait, bool $autoload = true): bool'),
  fnCompletion('enum_exists', '(string $enum, bool $autoload = true): bool'),
  fnCompletion('function_exists', '(string $fn): bool'),
  fnCompletion('method_exists', '(object|string $obj, string $method): bool'),
  fnCompletion('property_exists', '(object|string $obj, string $prop): bool'),
  fnCompletion('class_implements', '(object|string $obj): array|false'),
  fnCompletion('class_parents', '(object|string $obj): array|false'),
  fnCompletion('class_uses', '(object|string $obj): array|false'),
  fnCompletion('spl_object_id', '(object $obj): int'),
  fnCompletion('spl_object_hash', '(object $obj): string'),
  fnCompletion('call_user_func', '(callable $cb, mixed ...$args): mixed'),
  fnCompletion('call_user_func_array', '(callable $cb, array $args): mixed'),
  fnCompletion('trigger_error', '(string $msg, int $level = E_USER_NOTICE): true'),
  fnCompletion('set_error_handler', '(?callable $cb, int $levels = E_ALL): ?callable'),
  fnCompletion('get_error_handler', '(): ?callable', true),
  fnCompletion('defined', '(string $name): bool'),
  fnCompletion('define', '(string $name, mixed $value): bool'),
  fnCompletion('constant', '(string $name): mixed'),

  // Time, Memory, Math & I/O
  fnCompletion('microtime', '(bool $asFloat = false): string|float'),
  fnCompletion('hrtime', '(bool $asNumber = false): array|int|float'),
  fnCompletion('time', '(): int', true),
  fnCompletion('date', '(string $format, ?int $timestamp = null): string'),
  fnCompletion('strtotime', '(string $datetime, ?int $base = null): int|false'),
  fnCompletion('sleep', '(int $seconds): int'),
  fnCompletion('usleep', '(int $microseconds): void'),
  fnCompletion('memory_get_usage', '(bool $realUsage = false): int'),
  fnCompletion('memory_get_peak_usage', '(bool $realUsage = false): int'),
  fnCompletion('gc_collect_cycles', '(): int', true),
  fnCompletion('rand', '(int $min, int $max): int'),
  fnCompletion('abs', '(int|float $num): int|float'),
  fnCompletion('min', '(mixed ...$values)'),
  fnCompletion('max', '(mixed ...$values)'),
  fnCompletion('round', '(int|float $num, int $precision = 0): float'),
  fnCompletion('floor', '(int|float $num): float'),
  fnCompletion('ceil', '(int|float $num): float'),
  fnCompletion('intdiv', '(int $num1, int $num2): int'),
  fnCompletion('fdiv', '(float $num1, float $num2): float'),
  fnCompletion('sqrt', '(float $num): float'),
  fnCompletion('fopen', '(string $filename, string $mode)'),
  fnCompletion('fclose', '(resource $stream): bool'),
];

const BUILTIN_GLOBAL_CONSTANTS: Completion[] = [
  { label: 'PHP_EOL', type: 'constant', detail: 'Newline sequence', boost: 0 },
  { label: 'PHP_INT_MAX', type: 'constant', detail: 'Max int', boost: 0 },
  { label: 'PHP_INT_MIN', type: 'constant', detail: 'Min int', boost: 0 },
  { label: 'PHP_FLOAT_MAX', type: 'constant', detail: 'Max float', boost: 0 },
  { label: 'PHP_VERSION', type: 'constant', detail: '8.5.x', boost: 0 },
  { label: 'JSON_THROW_ON_ERROR', type: 'constant', detail: 'json_encode/decode flag', boost: 0 },
  { label: 'JSON_PRETTY_PRINT', type: 'constant', detail: 'json_encode flag', boost: 0 },
  { label: 'ARRAY_FILTER_USE_BOTH', type: 'constant', detail: 'array_filter mode', boost: 0 },
  { label: 'ARRAY_FILTER_USE_KEY', type: 'constant', detail: 'array_filter mode', boost: 0 },
  { label: 'SORT_ASC', type: 'constant', detail: 'Sort ascending', boost: 0 },
  { label: 'SORT_DESC', type: 'constant', detail: 'Sort descending', boost: 0 },
  { label: 'PREG_SPLIT_NO_EMPTY', type: 'constant', detail: 'preg_split flag', boost: 0 },
  { label: 'E_USER_WARNING', type: 'constant', detail: 'Error level', boost: 0 },
  { label: 'E_ALL', type: 'constant', detail: 'Error level', boost: 0 },
];

const PHP_MAGIC_METHODS: Completion[] = [
  { label: '__construct', type: 'method', detail: 'Constructor', boost: 4, apply: insertBracketed('__construct(', ')', '(') },
  { label: '__destruct', type: 'method', detail: '(): void', boost: 1, apply: insertBracketed('__destruct(): void', '', '(') },
  { label: '__call', type: 'method', detail: '(string $name, array $arguments): mixed', boost: 3, apply: insertBracketed('__call(string $name, array $arguments): mixed', '', '(') },
  { label: '__callStatic', type: 'method', detail: '(string $name, array $arguments): mixed', boost: 2, apply: insertBracketed('__callStatic(string $name, array $arguments): mixed', '', '(') },
  { label: '__get', type: 'method', detail: '(string $name): mixed', boost: 3, apply: insertBracketed('__get(string $name): mixed', '', '(') },
  { label: '__set', type: 'method', detail: '(string $name, mixed $value): void', boost: 3, apply: insertBracketed('__set(string $name, mixed $value): void', '', '(') },
  { label: '__isset', type: 'method', detail: '(string $name): bool', boost: 2, apply: insertBracketed('__isset(string $name): bool', '', '(') },
  { label: '__unset', type: 'method', detail: '(string $name): void', boost: 2, apply: insertBracketed('__unset(string $name): void', '', '(') },
  { label: '__toString', type: 'method', detail: '(): string', boost: 2, apply: insertBracketed('__toString(): string', '', '(') },
  { label: '__invoke', type: 'method', detail: '(...): mixed', boost: 2, apply: insertBracketed('__invoke(', ')', '(') },
  { label: '__clone', type: 'method', detail: '(): void', boost: 3, apply: insertBracketed('__clone(): void', '', '(') },
  { label: '__debugInfo', type: 'method', detail: '(): array', boost: 1, apply: insertBracketed('__debugInfo(): array', '', '(') },
  { label: '__serialize', type: 'method', detail: '(): array', boost: 1, apply: insertBracketed('__serialize(): array', '', '(') },
  { label: '__unserialize', type: 'method', detail: '(array $data): void', boost: 1, apply: insertBracketed('__unserialize(array $data): void', '', '(') },
  { label: '__sleep', type: 'method', detail: '(): array', boost: 0, apply: insertBracketed('__sleep(): array', '', '(') },
  { label: '__wakeup', type: 'method', detail: '(): void', boost: 0, apply: insertBracketed('__wakeup(): void', '', '(') },
  { label: '__set_state', type: 'method', detail: '(array $properties): object', boost: 0, apply: insertBracketed('__set_state(array $properties): object', '', '(') },
];

const PHP_MAGIC_CONSTANTS: Completion[] = [
  { label: '__CLASS__', type: 'constant', detail: 'Current class FQCN', boost: 0 },
  { label: '__METHOD__', type: 'constant', detail: 'Current method name', boost: 0 },
  { label: '__FUNCTION__', type: 'constant', detail: 'Current function name', boost: 0 },
  { label: '__NAMESPACE__', type: 'constant', detail: 'Current namespace', boost: 0 },
  { label: '__TRAIT__', type: 'constant', detail: 'Current trait name', boost: 0 },
  { label: '__FILE__', type: 'constant', detail: 'Current file path', boost: 0 },
  { label: '__DIR__', type: 'constant', detail: 'Current directory', boost: 0 },
  { label: '__LINE__', type: 'constant', detail: 'Current line number', boost: 0 },
];

const PHP_KEYWORDS: Completion[] = [
  { label: 'declare(strict_types=1);', type: 'keyword', detail: 'Strict types', boost: -1 },
  { label: 'new', apply: 'new ', type: 'keyword', boost: 1 },
  { label: 'return', apply: 'return ', type: 'keyword', boost: 0 },
  { label: 'function', apply: 'function ', type: 'keyword', boost: 0 },
  { label: 'class', apply: 'class ', type: 'keyword', boost: 0 },
  { label: 'public', apply: 'public ', type: 'keyword', boost: 0 },
  { label: 'protected', apply: 'protected ', type: 'keyword', boost: 0 },
  { label: 'private', apply: 'private ', type: 'keyword', boost: 0 },
  { label: 'static', apply: 'static ', type: 'keyword', boost: 0 },
  { label: 'readonly', apply: 'readonly ', type: 'keyword', boost: 0 },
  { label: 'const', apply: 'const ', type: 'keyword', boost: 0 },
  { label: 'interface', apply: 'interface ', type: 'keyword', boost: -1 },
  { label: 'trait', apply: 'trait ', type: 'keyword', boost: -1 },
  { label: 'enum', apply: 'enum ', type: 'keyword', boost: -1 },
  { label: 'abstract', apply: 'abstract ', type: 'keyword', boost: -1 },
  { label: 'final', apply: 'final ', type: 'keyword', boost: -1 },
  { label: 'extends', apply: 'extends ', type: 'keyword', boost: -1 },
  { label: 'implements', apply: 'implements ', type: 'keyword', boost: -1 },
  { label: 'namespace', apply: 'namespace ', type: 'keyword', boost: -1 },
  { label: 'use', apply: 'use ', type: 'keyword', boost: -1 },
  { label: 'throw', apply: 'throw new ', type: 'keyword', boost: -1 },
  { label: 'try', apply: 'try {\n    ', type: 'keyword', boost: -1 },
  { label: 'catch', apply: 'catch (', type: 'keyword', boost: -1 },
  { label: 'finally', apply: 'finally {\n    ', type: 'keyword', boost: -1 },
  { label: 'if', apply: 'if (', type: 'keyword', boost: -1 },
  { label: 'elseif', apply: 'elseif (', type: 'keyword', boost: -1 },
  { label: 'else', apply: 'else ', type: 'keyword', boost: -1 },
  { label: 'switch', apply: 'switch (', type: 'keyword', boost: -1 },
  { label: 'case', apply: 'case ', type: 'keyword', boost: -1 },
  { label: 'default', apply: 'default', type: 'keyword', boost: -1 },
  { label: 'break', apply: 'break;', type: 'keyword', boost: -1 },
  { label: 'continue', apply: 'continue;', type: 'keyword', boost: -1 },
  { label: 'for', apply: 'for (', type: 'keyword', boost: -1 },
  { label: 'foreach', apply: 'foreach (', type: 'keyword', boost: -1 },
  { label: 'while', apply: 'while (', type: 'keyword', boost: -1 },
  { label: 'do', apply: 'do {\n    ', type: 'keyword', boost: -1 },
  { label: 'match', apply: 'match (', type: 'keyword', boost: -1 },
  { label: 'fn', apply: 'fn (', type: 'keyword', boost: -1 },
  { label: 'echo', apply: 'echo ', type: 'keyword', boost: -1 },
  { label: 'print', apply: 'print ', type: 'keyword', boost: -1 },
  { label: 'isset', type: 'keyword', boost: -1, apply: insertBracketed('isset(', ')', '(') },
  { label: 'empty', type: 'keyword', boost: -1, apply: insertBracketed('empty(', ')', '(') },
  { label: 'unset', type: 'keyword', boost: -1, apply: insertBracketed('unset(', ')', '(') },
  { label: 'yield', apply: 'yield ', type: 'keyword', boost: -1 },
  { label: 'yield from', apply: 'yield from ', type: 'keyword', boost: -1 },
  { label: 'clone', apply: 'clone ', type: 'keyword', boost: -1 },
  { label: 'instanceof', apply: 'instanceof ', type: 'keyword', boost: -1 },
  { label: 'self', type: 'keyword', boost: -1 },
  { label: 'parent', type: 'keyword', boost: -1 },
  { label: 'as', apply: 'as ', type: 'keyword', boost: -1 },
  { label: 'require', apply: 'require ', type: 'keyword', boost: -1 },
  { label: 'require_once', apply: 'require_once ', type: 'keyword', boost: -1 },
  { label: 'include', apply: 'include ', type: 'keyword', boost: -1 },
  { label: 'include_once', apply: 'include_once ', type: 'keyword', boost: -1 },
  { label: 'int', type: 'type', detail: 'native type', boost: -1 },
  { label: 'string', type: 'type', detail: 'native type', boost: -1 },
  { label: 'float', type: 'type', detail: 'native type', boost: -1 },
  { label: 'bool', type: 'type', detail: 'native type', boost: -1 },
  { label: 'array', type: 'type', detail: 'native type', boost: -1 },
  { label: 'object', type: 'type', detail: 'native type', boost: -1 },
  { label: 'mixed', type: 'type', detail: 'native type', boost: -1 },
  { label: 'void', type: 'type', detail: 'native type', boost: -1 },
  { label: 'never', type: 'type', detail: 'native type', boost: -1 },
  { label: 'callable', type: 'type', detail: 'native type', boost: -1 },
  { label: 'iterable', type: 'type', detail: 'native type', boost: -1 },
  { label: 'true', type: 'keyword', boost: -1 },
  { label: 'false', type: 'keyword', boost: -1 },
  { label: 'null', type: 'keyword', boost: -1 },
];

export function getCursorZone(doc: Text, pos: number): CursorZone {
  const start = Math.max(0, pos - 24000);
  const text = doc.sliceString(start, pos);
  let state: CursorZone = 'code';
  let inDoubleString = false;
  let interpBraceDepth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inDoubleString && interpBraceDepth === 0) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '{' && next === '$') {
        interpBraceDepth = 1;
        state = 'code';
        continue;
      }
      if (ch === '"') {
        inDoubleString = false;
        state = 'code';
      }
      continue;
    }

    if (state === 'code') {
      if (inDoubleString && interpBraceDepth > 0) {
        if (ch === '{') {
          interpBraceDepth++;
          continue;
        }
        if (ch === '}') {
          interpBraceDepth--;
          if (interpBraceDepth === 0) {
            state = 'string';
          }
          continue;
        }
      }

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
        inDoubleString = true;
        state = 'string';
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
      if (ch === '\n') state = 'code';
    } else if (state === 'docblock' || state === 'blockComment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i++;
      }
    }
  }

  return state;
}

function isInsideTemplateBind(doc: Text, pos: number): boolean {
  const curLine = doc.lineAt(pos).number;
  const startLine = Math.max(1, curLine - 20);
  const startPos = doc.line(startLine).from;
  const slice = doc.sliceString(startPos, pos);

  const lastDocStart = slice.lastIndexOf('/**');
  if (lastDocStart === -1) return false;
  const docSlice = slice.slice(lastDocStart);
  if (docSlice.includes('*/')) return false;

  const tagRegex = /@(?:phpstan-|psalm-)?template-bind\b/g;
  let lastTagEnd = -1;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(docSlice)) !== null) {
    lastTagEnd = m.index + m[0].length;
  }
  if (lastTagEnd === -1) return false;

  const afterTag = docSlice.slice(lastTagEnd);
  let depth = 0;
  let sawOpen = false;
  let quote: string | null = null;

  for (let i = 0; i < afterTag.length; i++) {
    const ch = afterTag[i];
    const prev = i > 0 ? afterTag[i - 1] : '';
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '<') {
      depth++;
      sawOpen = true;
    } else if (ch === '>' && prev !== '-' && prev !== '=') {
      if (depth > 0) depth--;
    }
  }

  return sawOpen && depth > 0;
}

function dedupeCompletions(items: Completion[], byNameOnly = false): Completion[] {
  const seen = new Set<string>();
  const result: Completion[] = [];
  for (const item of items) {
    const key = byNameOnly
      ? `${item.type || ''}:${item.label}`
      : `${item.type || ''}:${item.label}:${item.detail || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

type TypeContextKind =
  | 'new'
  | 'extends-class'
  | 'extends-interface'
  | 'implements'
  | 'trait-use'
  | 'instanceof'
  | 'catch'
  | 'return-type';

const BUILTIN_THROWABLES = new Set([
  'Throwable',
  'Error',
  'Exception',
  'TypeError',
  'AssertionError',
  'ValueError',
  'LogicException',
  'DomainException',
  'OutOfBoundsException',
  'UnexpectedValueException',
  'RuntimeException',
  'InvalidArgumentException',
  'BadMethodCallException',
  'PDOException',
]);

const NATIVE_RETURN_TYPES: Completion[] = [
  'int', 'string', 'float', 'bool', 'array', 'object', 'mixed',
  'void', 'never', 'callable', 'iterable', 'null', 'true', 'false',
  'self', 'static', 'parent',
].map((t) => ({ label: t, type: 'type', detail: 'native type', boost: 1 }));

function detectTypeContext(
  lineBeforeCursor: string,
  enclosingClass: IndexedClass | null,
  inClassDirectBody: boolean
): { kind: TypeContextKind; typed: string } | null {
  let m: RegExpExecArray | null;

  if ((m = /\bnew\s+\\?([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor))) {
    return { kind: 'new', typed: m[1] };
  }
  if ((m = /\bextends\s+(?:[\\a-zA-Z0-9_,\s]+,\s*)?\\?([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor))) {
    const isIface = /\binterface\b/.test(lineBeforeCursor);
    return { kind: isIface ? 'extends-interface' : 'extends-class', typed: m[1] };
  }
  if ((m = /\bimplements\s+(?:[\\a-zA-Z0-9_,\s]+,\s*)?\\?([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor))) {
    return { kind: 'implements', typed: m[1] };
  }
  if (
    enclosingClass &&
    inClassDirectBody &&
    (m = /^\s*use\s+(?:[\\a-zA-Z0-9_,\s]+,\s*)?\\?([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor))
  ) {
    return { kind: 'trait-use', typed: m[1] };
  }
  if ((m = /\binstanceof\s+\\?([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor))) {
    return { kind: 'instanceof', typed: m[1] };
  }
  if ((m = /\bcatch\s*\(\s*(?:[\\a-zA-Z0-9_]+\s*\|\s*)*\\?([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor))) {
    return { kind: 'catch', typed: m[1] };
  }
  if (
    (m = /\)\s*:\s*(?:\?|(?:[\\a-zA-Z0-9_]+\s*[|&]\s*)*)\\?([a-zA-Z0-9_]*)$/.exec(
      lineBeforeCursor
    ))
  ) {
    return { kind: 'return-type', typed: m[1] };
  }

  return null;
}

function buildTypeContextCompletions(
  kind: TypeContextKind,
  project: ProjectIndex,
  localSymbols: FileSymbolIndex,
  activeBlock: NamespaceBlock,
  activeFile: string,
  enclosingClass: IndexedClass | null
): Completion[] {
  const options: Completion[] = [];

  for (const cls of project.allClassesByFqcn.values()) {
    if (cls.isBuiltin) continue;
    if (enclosingClass && cls.fqcn === enclosingClass.fqcn && (kind === 'extends-class' || kind === 'extends-interface')) {
      continue;
    }

    if (kind === 'new' && cls.kind !== 'class') continue;
    if (kind === 'extends-class' && cls.kind !== 'class') continue;
    if ((kind === 'extends-interface' || kind === 'implements') && cls.kind !== 'interface') continue;
    if (kind === 'trait-use' && cls.kind !== 'trait') continue;
    if (kind === 'instanceof' && cls.kind === 'trait') continue;
    if (kind === 'return-type' && cls.kind === 'trait') continue;
    if (kind === 'catch' && cls.kind === 'trait') continue;

    const isThrowableLike =
      /Exception|Error|Throwable/i.test(cls.name) ||
      cls.parents.some((p) => /Exception|Error|Throwable/i.test(p));
    const boost = kind === 'catch' ? (isThrowableLike ? 4 : 1) : 3;

    const detail = cls.namespace || (cls.sourceFile === activeFile ? cls.kind : cls.sourceFile);
    options.push({
      label: cls.name,
      type: cls.kind === 'interface' ? 'interface' : 'class',
      detail,
      boost,
      apply: makeAutoImportApply(
        localSymbols,
        activeBlock,
        'class',
        cls.name,
        cls.fqcn,
        cls.namespace,
        false
      ),
    });
  }

  if (kind === 'catch') {
    options.push({
      label: 'TypeError',
      type: 'class',
      detail: 'TypePHP\\Exception\\TypeError',
      boost: 4,
      apply: makeAutoImportApply(
        localSymbols,
        activeBlock,
        'class',
        'TypeError',
        'TypePHP\\Exception\\TypeError',
        'TypePHP\\Exception',
        false
      ),
    });
    for (const bc of BUILTIN_CLASSES) {
      if (BUILTIN_THROWABLES.has(bc.label)) {
        options.push({ ...bc, boost: 3 });
      }
    }
  } else if (kind === 'implements' || kind === 'extends-interface') {
    for (const bc of BUILTIN_CLASSES) {
      if (bc.type === 'interface') options.push(bc);
    }
  } else if (kind === 'new' || kind === 'extends-class') {
    for (const bc of BUILTIN_CLASSES) {
      if (bc.type === 'class' && bc.label !== 'TypePHP') options.push(bc);
    }
  } else if (kind === 'instanceof') {
    options.push(...BUILTIN_CLASSES);
  } else if (kind === 'return-type') {
    options.push(...NATIVE_RETURN_TYPES, ...BUILTIN_CLASSES);
  }

  return dedupeCompletions(options);
}

function makeQuotedValueApply(value: string, quote: string, trailing = '') {
  return (view: EditorView, _completion: Completion, from: number, to: number) => {
    const nextChar = view.state.doc.sliceString(to, to + 1);
    const hasClosingQuote = nextChar === quote;
    const replaceTo = hasClosingQuote ? to + 1 : to;
    const finalInsert = `${value}${quote}${trailing}`;

    view.dispatch({
      changes: { from, to: replaceTo, insert: finalInsert },
      selection: { anchor: from + finalInsert.length },
    });
  };
}

function isInsideUnclosedTphpAngle(lineBeforeCursor: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < lineBeforeCursor.length; i++) {
    const ch = lineBeforeCursor[i];
    const prev = i > 0 ? lineBeforeCursor[i - 1] : '';
    const next = lineBeforeCursor[i + 1] ?? '';
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === '<' && next !== '=' && next !== '<' && next !== '>' && next !== '?') {
      if (i === 0 || /[A-Za-z0-9_\]\)\s=(,:\[]/.test(prev)) {
        depth++;
      }
    } else if (ch === '>' && depth > 0 && prev !== '-' && prev !== '=') {
      depth--;
    }
  }
  return depth > 0;
}

function buildAllTphpTypeOptions(
  project: ProjectIndex,
  localSymbols: FileSymbolIndex,
  activeBlock: NamespaceBlock,
  activeFile: string,
  enclosingClass: IndexedClass | null,
  currentLine: number
): Completion[] {
  const options: Completion[] = [];

  // 1. All project classes/interfaces/traits/enums WITH automatic `use ...;` insertion!
  for (const cls of project.allClassesByFqcn.values()) {
    if (cls.isBuiltin) continue;
    options.push({
      label: cls.name,
      type: cls.kind === 'interface' ? 'interface' : 'class',
      detail: cls.namespace || (cls.sourceFile === activeFile ? cls.kind : cls.sourceFile),
      boost: 4,
      apply: makeAutoImportApply(
        localSymbols,
        activeBlock,
        'class',
        cls.name,
        cls.fqcn,
        cls.namespace,
        false
      ),
    });
  }

  // 2. Active class/file templates & visible type aliases
  if (enclosingClass) {
    for (const t of enclosingClass.templateParams) {
      options.push({ label: t, type: 'type', detail: 'template', boost: 5 });
    }
  }
  for (const t of localSymbols.templates) {
    options.push({ label: t, type: 'type', detail: 'template', boost: 4 });
  }
  for (const [name, alias] of getVisibleTypeAliases(project, activeFile, currentLine)) {
    options.push({ label: name, type: 'type', detail: alias.signature, boost: 5 });
  }

  // 3. Built-in PHP classes (TypePHP auto-imported!) + TypePHP refinements + native types
  options.push(
    {
      label: 'TypePHP',
      type: 'class',
      detail: 'TypePHP\\TypePHP',
      boost: 3,
      apply: makeAutoImportApply(
        localSymbols,
        activeBlock,
        'class',
        'TypePHP',
        'TypePHP\\TypePHP',
        'TypePHP',
        false
      ),
    },
    ...BUILTIN_CLASSES.filter((c) => c.label !== 'TypePHP'),
    ...PHPDOC_TYPE_COMPLETIONS,
    ...NATIVE_RETURN_TYPES
  );

  return dedupeCompletions(options);
}

export function createPhpdocAutocomplete(getProjectContext?: () => ProjectContextProvider) {
  async function phpdocCompletionSource(context: CompletionContext): Promise<CompletionResult | null> {
    const { state, pos, explicit } = context;
    const zone = getCursorZone(state.doc, pos);

    if (zone === 'lineComment' || zone === 'blockComment') {
      if (!explicit) return null;
    }

    const projectCtx = getProjectContext ? getProjectContext() : undefined;
    const project = buildProjectIndex(state.doc, projectCtx);
    const { activeFile, local: localSymbols } = project;

    const lineObj = state.doc.lineAt(pos);
    const currentLine = lineObj.number;
    const lineBeforeCursor = lineObj.text.slice(0, pos - lineObj.from);

    const {
      activeBlock,
      enclosingClass,
      activeScope,
      variables,
      varCounts,
      varTypes: effectiveVarTypes,
    } = computeEffectiveVarTypes(project, currentLine, false, state.doc);
    const scopeCtx = { file: activeFile, line: currentLine, activeBlock };

    if (zone === 'string') {
      const subKeyMatch = /\[(['"])([a-zA-Z0-9_-]*)$/.exec(lineBeforeCursor);
      if (subKeyMatch) {
        const quote = subKeyMatch[1];
        const typed = subKeyMatch[2];
        const from = pos - typed.length;
        const bracketStartPos = pos - subKeyMatch[0].length;
        const chainExpr = extractArrowChainBeforePos(state.doc, bracketStartPos);
        if (chainExpr) {
          const exprType = resolveExpressionType(
            chainExpr,
            enclosingClass,
            activeBlock,
            effectiveVarTypes,
            project,
            0,
            undefined,
            scopeCtx
          );
          if (exprType) {
            const expanded = expandTypeAliases(exprType, project, 0, scopeCtx);
            const fields = extractShapeFields(expanded, 'array').filter((f) => !f.isNumericKey);
            if (fields.length > 0) {
              const options: Completion[] = fields.map((f) => ({
                label: f.key,
                type: 'property',
                detail: f.optional ? `${f.type} (optional)` : f.type,
                boost: f.optional ? 2 : 3,
                apply: (view, _comp, fFrom, fTo) => {
                  const after = view.state.doc.sliceString(fTo, fTo + 2);
                  const closingQ = after[0] === quote;
                  const closingB = closingQ && after[1] === ']';
                  const insert = closingQ ? f.key : `${f.key}${quote}`;
                  const anchor = fFrom + insert.length + (closingB ? 2 : closingQ ? 1 : 0);
                  view.dispatch({
                    changes: { from: fFrom, to: fTo, insert },
                    selection: { anchor },
                  });
                },
              }));
              return { from, options, validFor: /^[a-zA-Z0-9_-]*$/ };
            }
          }
        }
      }

      const strPrefix = /(['"])([a-zA-Z0-9_-]*)$/.exec(lineBeforeCursor);
      if (strPrefix) {
        const quote = strPrefix[1];
        const typed = strPrefix[2];
        const from = pos - typed.length;
        const quoteStartPos = pos - strPrefix[0].length;

        const arrLitCtx = findEnclosingArrayLiteralContext(
          state.doc,
          quoteStartPos,
          project,
          enclosingClass,
          activeBlock,
          effectiveVarTypes
        );
        if (arrLitCtx) {
          const fields = extractShapeFields(arrLitCtx.expectedType, 'array');
          if (!arrLitCtx.isValuePosition && fields.length > 0) {
            const options: Completion[] = fields
              .filter((f) => !f.isNumericKey && !arrLitCtx.usedKeys.has(f.key))
              .map((f) => ({
                label: f.key,
                type: 'property',
                detail: f.optional ? `${f.type} (optional)` : f.type,
                boost: f.optional ? 2 : 4,
                apply: makeQuotedValueApply(f.key, quote, ' => '),
              }));
            if (options.length > 0) {
              return { from, options, validFor: /^[a-zA-Z0-9_-]*$/ };
            }
          } else if (arrLitCtx.isValuePosition && arrLitCtx.valueKeyName) {
            const targetField = fields.find((f) => f.key === arrLitCtx.valueKeyName);
            const literals = targetField ? extractStringLiterals(targetField.type) : [];
            if (literals.length > 0) {
              return {
                from,
                options: literals.map((lit) => ({
                  label: lit,
                  type: 'constant',
                  detail: 'literal',
                  boost: 4,
                  apply: makeQuotedValueApply(lit, quote),
                })),
                validFor: /^[a-zA-Z0-9_-]*$/,
              };
            }
          }
        }

        const callCtx = findEnclosingCallContext(
          state.doc,
          quoteStartPos,
          project,
          enclosingClass,
          activeBlock,
          effectiveVarTypes
        );
        if (callCtx?.activeParamType) {
          const literals = extractStringLiterals(callCtx.activeParamType);
          if (literals.length > 0) {
            return {
              from,
              options: literals.map((lit) => ({
                label: lit,
                type: 'constant',
                detail: callCtx.activeParamName ? `$${callCtx.activeParamName}` : 'literal',
                boost: 4,
                apply: makeQuotedValueApply(lit, quote),
              })),
              validFor: /^[a-zA-Z0-9_-]*$/,
            };
          }
        }
      }

      if (!explicit) return null;
    }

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
        const options: Completion[] = [
          { label: '$this', type: 'keyword', detail: 'identity', boost: 1 },
        ];
        const targetFn = findDocblockTargetScope(state.doc, localSymbols, currentLine);
        if (targetFn) {
          for (const v of targetFn.variables) {
            options.push({ label: v, type: 'variable', detail: 'param', boost: 3 });
          }
        }
        for (const v of variables) {
          options.push({ label: v, type: 'variable', detail: 'local', boost: 2 });
        }
        return {
          from: docVarMatch.from,
          options: dedupeCompletions(options, true),
          validFor: /^\$[a-zA-Z0-9_]*$/,
        };
      }

      const importTypeLine = /^\s*\*?\s*@(?:phpstan-|psalm-)?import-type\s+([\s\S]*)$/.exec(
        lineBeforeCursor
      );
      if (importTypeLine) {
        const afterTag = importTypeLine[1];

        const fromFnMatch = /\bfrom\s+function\s+([a-zA-Z0-9_\\]*)$/.exec(afterTag);
        if (fromFnMatch) {
          const fnWithAliases = new Set(
            project.allTypeAliasesList
              .filter((a) => a.scopeKind === 'function' && a.ownerFunction)
              .map((a) => a.ownerFunction!.toLowerCase())
          );
          const options: Completion[] = [];
          for (const fn of project.allFunctions.values()) {
            if (fn.isBuiltin) continue;
            const hasAlias = fnWithAliases.has(fn.fqcn.toLowerCase());
            options.push({
              label: fn.name,
              type: 'function',
              detail: hasAlias
                ? `${fn.namespace || fn.sourceFile} (has type alias)`
                : fn.namespace || fn.sourceFile,
              boost: hasAlias ? 5 : 2,
              apply: makeAutoImportApply(
                localSymbols,
                activeBlock,
                'function',
                fn.name,
                fn.fqcn,
                fn.namespace,
                false
              ),
            });
          }
          return {
            from: pos - fromFnMatch[1].length,
            options: dedupeCompletions(options),
            validFor: /^[a-zA-Z0-9_\\]*$/,
          };
        }

        const fromMethodMatch =
          /\bfrom\s+([a-zA-Z_\\][a-zA-Z0-9_\\]*)::([a-zA-Z0-9_]*)$/.exec(afterTag);
        if (fromMethodMatch) {
          const rawCls = fromMethodMatch[1];
          const typedMethod = fromMethodMatch[2];
          const lowerCls = rawCls.toLowerCase();
          const cls =
            lowerCls === 'self' || lowerCls === 'static'
              ? enclosingClass
              : lowerCls === 'parent' && enclosingClass?.parents[0]
                ? resolveClassInfo(enclosingClass.parents[0], activeBlock, project)
                : resolveClassInfo(rawCls, activeBlock, project);

          if (cls) {
            const methodsWithAliases = new Set(
              project.allTypeAliasesList
                .filter(
                  (a) =>
                    a.scopeKind === 'method' &&
                    (a.ownerFqcn || '').toLowerCase() === cls.fqcn.toLowerCase() &&
                    a.ownerMethod
                )
                .map((a) => a.ownerMethod!.toLowerCase())
            );
            const members = collectClassHierarchyMembers(cls, activeBlock, project, { enclosingClass });
            const options: Completion[] = [];
            for (const m of [...members.methods, ...members.staticMethods]) {
              const hasAlias = methodsWithAliases.has(m.name.toLowerCase());
              options.push({
                label: m.name,
                type: 'method',
                detail: hasAlias ? `${cls.name} (has type alias)` : m.detail,
                boost: hasAlias ? 5 : 2,
              });
            }
            return {
              from: pos - typedMethod.length,
              options: dedupeCompletions(options, true),
              validFor: /^[a-zA-Z0-9_]*$/,
            };
          }
        }

        const fromTargetMatch = /\bfrom\s+([a-zA-Z0-9_\\]*)$/.exec(afterTag);
        if (fromTargetMatch) {
          const classesWithAliases = new Set(
            project.allTypeAliasesList
              .filter((a) => (a.scopeKind === 'class' || a.scopeKind === 'method') && a.ownerFqcn)
              .map((a) => a.ownerFqcn!.toLowerCase())
          );
          const options: Completion[] = [
            { label: 'function', apply: 'function ', type: 'keyword', detail: 'Import from function', boost: 4 },
          ];
          if (enclosingClass) {
            options.push({ label: 'self::', type: 'keyword', detail: enclosingClass.name, boost: 4 });
            if (enclosingClass.parents.length > 0) {
              options.push({ label: 'parent::', type: 'keyword', detail: enclosingClass.parents[0], boost: 3 });
            }
          }
          for (const cls of project.allClassesByFqcn.values()) {
            if (cls.isBuiltin) continue;
            const hasAlias = classesWithAliases.has(cls.fqcn.toLowerCase());
            options.push({
              label: cls.name,
              type: cls.kind === 'interface' ? 'interface' : 'class',
              detail: hasAlias
                ? `${cls.namespace || cls.sourceFile} (has type alias)`
                : cls.namespace || cls.sourceFile,
              boost: hasAlias ? 5 : 2,
              apply: makeAutoImportApply(
                localSymbols,
                activeBlock,
                'class',
                cls.name,
                cls.fqcn,
                cls.namespace,
                false
              ),
            });
          }
          return {
            from: pos - fromTargetMatch[1].length,
            options: dedupeCompletions(options),
            validFor: /^[a-zA-Z0-9_\\]*$/,
          };
        }

        const asMatch = /\bfrom\s+(?:function\s+)?[\\a-zA-Z0-9_:()]+\s+([a-zA-Z]*)$/.exec(afterTag);
        if (asMatch) {
          return {
            from: pos - asMatch[1].length,
            options: [{ label: 'as', apply: 'as ', type: 'keyword', detail: 'Rename imported alias', boost: 4 }],
            validFor: /^[a-zA-Z]*$/,
          };
        }

        const aliasNameMatch = /^([a-zA-Z0-9_]*)$/.exec(afterTag);
        if (aliasNameMatch) {
          const options: Completion[] = [];
          for (const a of project.allTypeAliasesList) {
            if (a.scopeKind === 'closure') continue;
            const sourceLabel =
              a.scopeKind === 'function' && a.ownerFunction
                ? `from function ${a.ownerFunction.split('\\').pop()}`
                : a.scopeKind === 'method' && a.ownerFqcn && a.ownerMethod
                  ? `from ${a.ownerFqcn.split('\\').pop()}::${a.ownerMethod}`
                  : a.ownerFqcn
                    ? `from ${a.ownerFqcn.split('\\').pop()}`
                    : a.sourceFile;
            options.push({
              label: a.name,
              apply: `${a.name} ${sourceLabel}`,
              type: 'type',
              detail: sourceLabel,
              boost: 4,
            });
          }
          if (options.length > 0) {
            return {
              from: pos - aliasNameMatch[1].length,
              options: dedupeCompletions(options),
              validFor: /^[a-zA-Z0-9_]*$/,
            };
          }
        }
      }

      const docStaticMatch = context.matchBefore(/([a-zA-Z_\\][a-zA-Z0-9_\\]*)::([a-zA-Z0-9_*]*)/);
      if (docStaticMatch) {
        const sepIdx = docStaticMatch.text.lastIndexOf('::');
        const rawTarget = docStaticMatch.text.slice(0, sepIdx);
        const targetName = rawTarget.split('\\').pop() || rawTarget;
        const from = docStaticMatch.from + sepIdx + 2;

        const cls =
          targetName === 'self' || targetName === 'static'
            ? enclosingClass
            : resolveClassInfo(rawTarget, activeBlock, project);

        if (cls) {
          const members = collectClassHierarchyMembers(cls, activeBlock, project, { enclosingClass });
          const options: Completion[] = [
            { label: '*', type: 'constant', detail: `All ${cls.name} constants/cases`, boost: 4 },
          ];
          const prefixCounts = new Map<string, number>();

          for (const c of members.constants) {
            options.push({
              label: c.name,
              type: 'constant',
              detail: c.ownerFqcn.split('\\').pop() || c.ownerFqcn,
              boost: 3,
            });
            const under = c.name.indexOf('_');
            if (under > 0) {
              const pref = c.name.slice(0, under + 1);
              prefixCounts.set(pref, (prefixCounts.get(pref) || 0) + 1);
            }
          }
          for (const [pref, count] of prefixCounts) {
            if (count >= 2) {
              options.push({
                label: `${pref}*`,
                type: 'constant',
                detail: `Wildcard (${count} constants)`,
                boost: 3,
              });
            }
          }
          for (const ec of members.cases) {
            options.push({
              label: ec.name,
              type: 'enum',
              detail: `${ec.ownerFqcn.split('\\').pop() || ec.ownerFqcn} case`,
              boost: 3,
            });
          }
          options.push({ label: 'class', type: 'constant', detail: 'class-string', boost: 1 });
          return { from, options: dedupeCompletions(options, true), validFor: /^[a-zA-Z0-9_*]*$/ };
        }
      }

      const inTemplateBind = isInsideTemplateBind(state.doc, pos);
      const isLeadingDocStar = /^\s*\*$/.test(lineBeforeCursor);
      const typeMatch = context.matchBefore(
        inTemplateBind && !isLeadingDocStar
          ? /(?:\*|[a-zA-Z_][a-zA-Z0-9_-]*)/
          : /[a-zA-Z_][a-zA-Z0-9_-]*/
      );
      const allowBindEmptyTrigger =
        inTemplateBind &&
        !typeMatch &&
        (explicit || /[<,|&(]\s*$/.test(lineBeforeCursor));

      if (
        (typeMatch && (explicit || typeMatch.text.length >= (inTemplateBind ? 1 : 2))) ||
        allowBindEmptyTrigger
      ) {
        const options: Completion[] = [];

        if (inTemplateBind) {
          options.push({
            label: '*',
            type: 'keyword',
            detail: 'Infer this template slot',
            boost: 5,
          });
        }

        const curTypeAliasDecl = /@(?:phpstan-|psalm-)?type\s+([\s\S]+)$/.exec(lineBeforeCursor);
        if (curTypeAliasDecl) {
          const parsedCur = parseTypeAliasDecl(curTypeAliasDecl[1]);
          if (parsedCur?.templateParams.length) {
            for (const tp of parsedCur.templateParams) {
              options.push({ label: tp, type: 'type', detail: 'alias template', boost: 5 });
            }
          }
        }

        for (const t of localSymbols.templates) {
          options.push({ label: t, type: 'type', detail: 'template', boost: 4 });
        }

        const visibleAliases = getVisibleTypeAliases(project, activeFile, currentLine);
        // Also surface aliases declared earlier in the current docblock while actively typing
        for (let ln = currentLine - 1; ln >= Math.max(1, currentLine - 30); ln--) {
          const txt = state.doc.line(ln).text.trim();
          if (txt.includes('*/')) break;
          const typeTag = /@(?:phpstan-|psalm-)?type\s+([\s\S]+)$/.exec(txt);
          if (typeTag) {
            const decl = parseTypeAliasDecl(typeTag[1]);
            if (decl && !visibleAliases.has(decl.name)) {
              visibleAliases.set(decl.name, {
                name: decl.name,
                sourceFile: activeFile,
                line: ln,
                signature: `type ${decl.name}`,
                docType: decl.typeExpr,
                templateParams: decl.templateParams,
                templateDecls: decl.templateDecls,
                templateDefaults: decl.templateDefaults,
              });
            }
          } else {
            const impTag = /@(?:phpstan-|psalm-)?import-type\s+([\s\S]+)$/.exec(txt);
            const imp = impTag ? parseTypeAliasImport(impTag[1]) : null;
            if (imp && !visibleAliases.has(imp.localName)) {
              visibleAliases.set(imp.localName, {
                name: imp.localName,
                sourceFile: activeFile,
                line: ln,
                signature: `import-type ${imp.importedAlias}`,
                docType: '',
                isImport: true,
                importedFrom: imp.fromTarget,
                importedFromKind: imp.fromKind,
                importedFromMethod: imp.fromMethod,
                importedAlias: imp.importedAlias,
              });
            }
          }
          if (txt.startsWith('/**')) break;
        }
        for (const alias of visibleAliases.values()) {
          const resolved = resolveTypeAliasDefinition(alias, project) || alias;
          const tParams = resolved.templateParams || [];
          const tDecls = resolved.templateDecls || [];
          const preview = resolved.docType
            ? resolved.docType.length > 34
              ? `${resolved.docType.slice(0, 31)}...`
              : resolved.docType
            : 'type alias';

          if (tParams.length > 0) {
            options.push({
              label: `${alias.name}<${tDecls.join(', ')}>`,
              type: 'type',
              detail: preview,
              boost: 5,
              apply: insertBracketed(`${alias.name}<`, '>', '<'),
            });
          } else {
            options.push({ label: alias.name, type: 'type', detail: preview, boost: 5 });
          }
        }
        for (const cls of project.allClassesByFqcn.values()) {
          if (cls.isBuiltin) continue;
          const detail =
            cls.namespace || (cls.sourceFile === activeFile ? cls.kind : cls.sourceFile);
          options.push({
            label: cls.name,
            type: cls.kind === 'interface' ? 'interface' : 'class',
            detail,
            boost: 3,
            apply: makeAutoImportApply(
              localSymbols,
              activeBlock,
              'class',
              cls.name,
              cls.fqcn,
              cls.namespace,
              false
            ),
          });
        }

        options.push(...PHPDOC_TYPE_COMPLETIONS, ...BUILTIN_CLASSES);

        return {
          from: typeMatch ? typeMatch.from : pos,
          options: dedupeCompletions(options),
          validFor: inTemplateBind ? /^(?:\*|[a-zA-Z0-9_-]*)$/ : /^[a-zA-Z0-9_-]*$/,
          update(current, from, to, ctx) {
            if (getCursorZone(ctx.state.doc, ctx.pos) !== 'docblock') {
              return null;
            }
            if (inTemplateBind && !isInsideTemplateBind(ctx.state.doc, ctx.pos)) {
              return null;
            }
            const text = ctx.state.sliceDoc(from, to);
            const sepMatch = /^[^|&,<>(\s]*[|&,<(]\s*(\*|[a-zA-Z0-9_-]*)$/.exec(text);
            if (!sepMatch) return null;
            const nextToken = sepMatch[1];
            return {
              ...current,
              from: ctx.pos - nextToken.length,
              to: ctx.pos,
            };
          },
        };
      }

      return null;
    }

    const useFnMatch = context.matchBefore(/\buse\s+function\s+([a-zA-Z0-9_\\]*)/);
    if (useFnMatch && enclosingClass === null) {
      const prefixMatch = /^\buse\s+function\s+/.exec(useFnMatch.text);
      const from = useFnMatch.from + (prefixMatch ? prefixMatch[0].length : 0);
      const options: Completion[] = [];
      for (const fn of project.allFunctions.values()) {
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
      for (const c of project.allConstants.values()) {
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
      const from =
        useImportMatch.from +
        spaceIdx +
        useImportMatch.text.slice(spaceIdx).match(/^\s+/)![0].length;
      const options: Completion[] = [
        { label: 'TypePHP\\TypePHP', apply: 'TypePHP\\TypePHP;', type: 'class', detail: 'Core API', boost: 3 },
        { label: 'TypePHP\\Exception\\TypeError', apply: 'TypePHP\\Exception\\TypeError;', type: 'class', detail: 'Exception', boost: 2 },
      ];
      for (const cls of project.allClassesByFqcn.values()) {
        if (cls.fqcn && !cls.isBuiltin) {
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

      if (targetName === 'parent' && enclosingClass) {
        const parentRef = enclosingClass.parents[0];
        const parentCls = parentRef ? resolveClassInfo(parentRef, activeBlock, project) : null;
        const options: Completion[] = [
          methodCompletion('__construct', 'parent constructor', false, 4),
        ];
        if (parentCls) {
          const members = collectClassHierarchyMembers(parentCls, activeBlock, project, { enclosingClass });
          for (const m of members.methods) options.push(methodCompletion(m.name, m.detail, m.zeroArgs, 3));
          for (const sm of members.staticMethods) options.push(methodCompletion(sm.name, sm.detail, sm.zeroArgs, 3));
          for (const c of members.constants) options.push({ label: c.name, type: 'constant', detail: c.ownerFqcn.split('\\').pop() || c.ownerFqcn, boost: 2 });
        }
        return { from, options: dedupeCompletions(options, true), validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      const cls =
        targetName === 'self' || targetName === 'static'
          ? enclosingClass
          : resolveClassInfo(rawTarget, activeBlock, project);

      if (cls) {
        const isExplicitStaticWrite = /(?:unset\s*\(|=&\s*)$/.test(
          lineBeforeCursor.slice(0, lineBeforeCursor.length - staticMatch.text.length).trimEnd()
        );
        const members = collectClassHierarchyMembers(cls, activeBlock, project, {
          enclosingClass,
          accessMode: isExplicitStaticWrite ? 'write' : 'read',
        });
        const options: Completion[] = [{ label: 'class', type: 'constant', detail: 'class-string' }];
        for (const c of members.constants) {
          options.push({
            label: c.name,
            type: 'constant',
            detail: c.ownerFqcn.split('\\').pop() || c.ownerFqcn,
            boost: 3,
          });
        }
        for (const c of members.cases) {
          options.push({
            label: c.name,
            type: 'enum',
            detail: `${c.ownerFqcn.split('\\').pop() || c.ownerFqcn} case`,
            boost: 3,
          });
        }
        for (const m of members.staticMethods) {
          options.push(methodCompletion(m.name, m.detail, m.zeroArgs, 3));
        }
        for (const p of members.staticProperties) {
          options.push({ label: `$${p.name}`, type: 'property', detail: p.detail, boost: 2 });
        }
        return { from, options: dedupeCompletions(options, true), validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      if (targetName === 'TypePHP') {
        return { from, options: FALLBACK_TYPEPHP_STATIC, validFor: /^[a-zA-Z0-9_$]*$/ };
      }
      if (targetName === 'PDO') {
        return { from, options: FALLBACK_PDO_STATIC, validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      return {
        from,
        options: [{ label: 'class', type: 'constant', detail: 'class-string' }],
        validFor: /^[a-zA-Z0-9_$]*$/,
      };
    }

    const anyArrowBefore = /(\??->)([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor);
    if (anyArrowBefore) {
      const from = pos - anyArrowBefore[2].length;
      const arrowStartPos = pos - anyArrowBefore[0].length;
      const chainExpr = extractArrowChainBeforePos(state.doc, arrowStartPos);

      const resolvedExpr = chainExpr
        ? resolveExpressionType(
            chainExpr,
            enclosingClass,
            activeBlock,
            effectiveVarTypes,
            project,
            0,
            undefined,
            scopeCtx
          )
        : null;

      const expandedExpr = resolvedExpr ? expandTypeAliases(resolvedExpr, project, 0, scopeCtx) : null;
      const targetBase = expandedExpr ? parseGenericTypeExpr(expandedExpr).base : null;
      const targetClass = targetBase ? resolveClassInfo(targetBase, activeBlock, project) : null;

      if (!targetClass && expandedExpr) {
        const objFields = extractShapeFields(expandedExpr, 'object');
        if (objFields.length > 0) {
          return {
            from,
            options: objFields.map((f) => ({
              label: f.key,
              type: 'property',
              detail: f.optional ? `${f.type} (optional)` : f.type,
              boost: 3,
            })),
            validFor: /^[a-zA-Z0-9_]*$/,
          };
        }
      }

      if (targetClass) {
        const beforeChain = lineBeforeCursor.slice(0, Math.max(0, arrowStartPos - lineObj.from));
        const isExplicitWrite = /(?:unset\s*\(\s*|=&\s*)$/.test(beforeChain);
        const members = collectClassHierarchyMembers(targetClass, activeBlock, project, {
          enclosingClass,
          accessMode: isExplicitWrite ? 'write' : 'read',
        });
        const options: Completion[] = [];
        for (const p of members.properties) {
          options.push({ label: p.name, type: 'property', detail: p.detail, boost: 3 });
        }
        for (const m of members.methods) {
          options.push(methodCompletion(m.name, m.detail, m.zeroArgs, 3));
        }
        if (targetClass.kind === 'enum') {
          options.push({ label: 'name', type: 'property', detail: 'string', boost: 2 });
          options.push({ label: 'value', type: 'property', detail: 'int|string', boost: 2 });
        }
        if (options.length === 0) return null;
        return {
          from,
          options: dedupeCompletions(options, true),
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }

      if (targetBase === 'PDO') {
        return { from, options: FALLBACK_PDO_INSTANCE, validFor: /^[a-zA-Z0-9_]*$/ };
      }
      if (targetBase === 'Generator') {
        return { from, options: FALLBACK_GENERATOR_INSTANCE, validFor: /^[a-zA-Z0-9_]*$/ };
      }

      return null;
    }

    const varMatch = context.matchBefore(/\$[a-zA-Z0-9_]*/);
    if (varMatch) {
      const options: Completion[] = [];
      if (enclosingClass && activeScope.kind !== 'global') {
        options.push({ label: '$this', type: 'keyword', detail: enclosingClass.name, boost: 3 });
      }
      for (const v of variables) {
        if (v === varMatch.text && (varCounts.get(v) || 0) <= 1) {
          continue;
        }
        const inferred = effectiveVarTypes.get(v);
        options.push({ label: v, type: 'variable', detail: inferred || 'local', boost: 2 });
      }
      if (options.length === 0) return null;
      return {
        from: varMatch.from,
        options,
        validFor: /^\$[a-zA-Z0-9_]*$/,
      };
    }

    const isActiveTphp = activeFile.toLowerCase().endsWith('.tphp');
    const isMemberOrVar = /(?:->|\?->|::|\$)[a-zA-Z0-9_]*$/.test(lineBeforeCursor);
    const isUseImportLine = /^\s*use\s+(?:function\s+|const\s+)?/.test(lineBeforeCursor);
    const isImportTypeLine = /\bimport\s+type\b/.test(lineBeforeCursor);
    let tphpExtraOptions: Completion[] = [];
    let tphpInTypePos =
      isActiveTphp &&
      !isMemberOrVar &&
      !isUseImportLine &&
      (isInsideUnclosedTphpAngle(lineBeforeCursor) ||
        /\bmutates\s+[<a-zA-Z0-9_-]*$/.test(lineBeforeCursor) ||
        /\bof\s+[a-zA-Z0-9_\\-]*$/.test(lineBeforeCursor) ||
        /\bout\s+[a-zA-Z0-9_\\-]*$/.test(lineBeforeCursor) ||
        /\btype\s+[A-Za-z_][A-Za-z0-9_]*(?:<[^>]*>)?\s*=\s*[a-zA-Z0-9_\\-]*$/.test(lineBeforeCursor) ||
        /\)\s*:\s*\??[a-zA-Z0-9_\\|&-]*$/.test(lineBeforeCursor));

    if (zone === 'code' && isActiveTphp && !isMemberOrVar && !isUseImportLine && projectCtx?.completeTphp) {
      try {
        const filesMap = projectCtx.files ?? { [activeFile]: state.doc.toString() };
        const tphpRes = await projectCtx.completeTphp(
          state.doc.toString(),
          activeFile,
          filesMap,
          currentLine - 1,
          pos - lineObj.from
        );
        if (tphpRes.inTypePosition) tphpInTypePos = true;
        const mapped: Completion[] = tphpRes.items.map((item) => ({
          label: item.label,
          type: item.kind === 25 ? 'type' : 'keyword',
          detail: item.detail,
          boost: item.additionalEdits.length > 0 ? 4 : 5,
          apply: (view, _comp, from, to) => {
            const changes: ChangeSpec[] = [];
            let shift = 0;
            for (const edit of item.additionalEdits) {
              changes.push(edit);
              if (edit.from <= from) shift += edit.insert.length - (edit.to - edit.from);
            }
            changes.push({ from, to, insert: item.insertText });
            view.dispatch({
              changes,
              selection: { anchor: from + shift + item.insertText.length },
            });
          },
        }));

        // ONLY early-return for `import type` lines (where CompletionEnricher handles `from Source;`)
        if (isImportTypeLine && mapped.length > 0) {
          return { from: tphpRes.from, options: mapped, validFor: /^[a-zA-Z0-9_-]*$/ };
        }
        tphpExtraOptions = mapped;
      } catch {}
    }

    if (zone === 'code' && isActiveTphp && tphpInTypePos) {
      const typeWord = context.matchBefore(/[a-zA-Z_][a-zA-Z0-9_-]*/);
      const from = typeWord ? typeWord.from : pos;
      const merged = dedupeCompletions([
        ...tphpExtraOptions,
        ...buildAllTphpTypeOptions(project, localSymbols, activeBlock, activeFile, enclosingClass, currentLine),
      ]);
      if (merged.length > 0) {
        return { from, options: merged, validFor: /^[a-zA-Z0-9_-]*$/ };
      }
    }

    const inClassDirectBody =
      enclosingClass !== null && activeScope.kind === 'global';
    const typeCtx = detectTypeContext(lineBeforeCursor, enclosingClass, inClassDirectBody);
    if (typeCtx && (explicit || typeCtx.typed.length >= 1)) {
      const options = buildTypeContextCompletions(
        typeCtx.kind,
        project,
        localSymbols,
        activeBlock,
        activeFile,
        enclosingClass
      );
      if (options.length > 0) {
        return {
          from: pos - typeCtx.typed.length,
          options,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }
    }

    const callCtx = findEnclosingCallContext(
      state.doc,
      pos,
      project,
      enclosingClass,
      activeBlock,
      effectiveVarTypes
    );
    const namedArgCompletions: Completion[] = [];
    if (callCtx && /^\s*([a-zA-Z_][a-zA-Z0-9_]*)?$/.test(callCtx.currentArgFragment)) {
      for (let i = 0; i < callCtx.params.length; i++) {
        const p = callCtx.params[i];
        if (i < callCtx.positionalCount || callCtx.usedNamedArgs.has(p.name)) continue;
        namedArgCompletions.push({
          label: `${p.name}:`,
          apply: `${p.name}: `,
          type: 'property',
          detail: p.type || 'mixed',
          boost: 5,
        });
      }
    }

    if (explicit && namedArgCompletions.length > 0 && !/[a-zA-Z0-9_]$/.test(lineBeforeCursor)) {
      return {
        from: pos,
        options: namedArgCompletions,
        validFor: /^[a-zA-Z0-9_:]*$/,
      };
    }

    const wordMatch = context.matchBefore(/[a-zA-Z_][a-zA-Z0-9_]*/);
    if (wordMatch) {
      const beforeWord = lineObj.text.slice(0, wordMatch.from - lineObj.from);
      const afterFunctionKeyword = /\bfunction\s+&?$/.test(beforeWord);

      if (afterFunctionKeyword && enclosingClass && (explicit || wordMatch.text.startsWith('_'))) {
        return {
          from: wordMatch.from,
          options: PHP_MAGIC_METHODS,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }

      if (!explicit && wordMatch.text.length < 2 && namedArgCompletions.length === 0) {
        return null;
      }

      const options: Completion[] = [];

      if (namedArgCompletions.length > 0) {
        options.push(...namedArgCompletions);
      }

      if (enclosingClass && wordMatch.text.startsWith('_')) {
        options.push(...PHP_MAGIC_METHODS);
      }

      for (const cls of project.allClassesByFqcn.values()) {
        if (cls.isBuiltin) continue;
        const detail =
          cls.namespace || (cls.sourceFile === activeFile ? cls.kind : cls.sourceFile);
        options.push({
          label: cls.name,
          type: cls.kind === 'interface' ? 'interface' : 'class',
          detail,
          boost: 3,
          apply: makeAutoImportApply(
            localSymbols,
            activeBlock,
            'class',
            cls.name,
            cls.fqcn,
            cls.namespace,
            false
          ),
        });
      }

      for (const fn of project.allFunctions.values()) {
        if (fn.isBuiltin) continue;
        const detail =
          fn.namespace || (fn.sourceFile === activeFile ? 'in file' : fn.sourceFile);
        options.push({
          label: fn.name,
          type: 'function',
          detail,
          boost: 3,
          apply: makeAutoImportApply(
            localSymbols,
            activeBlock,
            'function',
            fn.name,
            fn.fqcn,
            fn.namespace,
            true
          ),
        });
      }

      for (const c of project.allConstants.values()) {
        if (c.isBuiltin) continue;
        const detail =
          c.namespace || (c.sourceFile === activeFile ? 'const' : c.sourceFile);
        options.push({
          label: c.name,
          type: 'constant',
          detail,
          boost: 3,
          apply: makeAutoImportApply(
            localSymbols,
            activeBlock,
            'const',
            c.name,
            c.fqcn,
            c.namespace,
            false
          ),
        });
      }

      options.push(
        {
          label: 'TypePHP',
          type: 'class',
          detail: 'TypePHP\\TypePHP',
          boost: 2,
          apply: makeAutoImportApply(
            localSymbols,
            activeBlock,
            'class',
            'TypePHP',
            'TypePHP\\TypePHP',
            'TypePHP',
            false
          ),
        },
        ...BUILTIN_CLASSES.filter((c) => c.label !== 'TypePHP'),
        ...BUILTIN_FUNCTIONS,
        ...BUILTIN_GLOBAL_CONSTANTS,
        ...PHP_MAGIC_CONSTANTS,
        ...PHP_KEYWORDS
      );

      options.push(...tphpExtraOptions);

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
    activateOnTypingDelay: 25,
    maxRenderedOptions: 25,
    icons: true,
  });
}

export const phpdocAutocomplete = createPhpdocAutocomplete();
