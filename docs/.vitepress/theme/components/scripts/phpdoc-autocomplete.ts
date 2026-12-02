import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';
import { Text, type ChangeSpec } from '@codemirror/state';

type CursorZone = 'docblock' | 'blockComment' | 'lineComment' | 'string' | 'code';

export interface ProjectContextProvider {
  files?: Record<string, string>;
  activeFile?: string;
}

interface SymbolEntry {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  returnType?: string;
}

interface PropertyMemberInfo {
  name: string;
  detail: string;
  rawType?: string;
}

interface MethodMemberInfo {
  name: string;
  detail: string;
  zeroArgs: boolean;
  returnType?: string;
  params?: Array<{ name: string; type: string | null }>;
  templateParams?: string[];
}

interface NamespaceBlock {
  name: string;
  bracketed: boolean;
  startLine: number;
  openLine: number;
  endLine: number;
  enterBraceDepth: number;
  indent: string;
  lastUseLine: number | null;
  lastUseIndent: string;
  imports: Map<string, string>;
  functionImports: Map<string, string>;
  constImports: Map<string, string>;
}

interface ClassInfo {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  kind: 'class' | 'interface' | 'trait' | 'enum';
  templateParams: string[];
  parents: string[];
  traits: string[];
  startLine: number;
  endLine: number;
  enterBraceDepth: number;
  methods: Map<string, MethodMemberInfo>;
  staticMethods: Map<string, MethodMemberInfo>;
  properties: Map<string, PropertyMemberInfo>;
  staticProperties: Map<string, PropertyMemberInfo>;
  constants: Set<string>;
  cases: Set<string>;
}

interface InferenceEvent {
  line: number;
  varName: string;
  kind: 'assign' | 'ctor' | 'method' | 'staticCall';
  typeExpr?: string;
  classRef?: string;
  methodName?: string;
  argsText?: string;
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
  events: InferenceEvent[];
}

interface FileSymbols {
  phpOpenLine: number;
  declareLine: number | null;
  namespaceBlocks: NamespaceBlock[];
  classes: Map<string, ClassInfo>;
  classesByFqcn: Map<string, ClassInfo>;
  functions: Map<string, SymbolEntry>;
  constants: Map<string, SymbolEntry>;
  scopes: VariableScope[];
  globalScope: VariableScope;
  templates: Set<string>;
  typeAliases: Set<string>;
}

interface ParsedMagicProperty {
  name: string;
  type: string;
  access: 'property' | 'read' | 'write';
}

interface ParsedMagicMethod {
  name: string;
  isStatic: boolean;
  returnType: string;
  params: string;
  zeroArgs: boolean;
}

const docSymbolCache = new WeakMap<Text, FileSymbols>();
const siblingSymbolCache = new Map<string, { content: string; symbols: FileSymbols }>();

const CALLABLE_TYPE_NAMES = new Set([
  'callable',
  'Closure',
  'closure',
  'pure-callable',
  'pure-Closure',
  'pure-closure',
  'static-closure',
  'static-Closure',
]);

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let start = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '<') angle++;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === ',' && angle === 0 && brace === 0 && paren === 0 && bracket === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function stripNullable(typeExpr: string): string {
  let clean = typeExpr.trim();
  if (clean.startsWith('?')) clean = clean.slice(1).trim();
  if (clean.startsWith('(') && clean.endsWith(')')) clean = clean.slice(1, -1).trim();
  if (clean.includes('|')) {
    const branches = clean
      .split('|')
      .map((b) => b.trim())
      .filter((b) => b !== '' && b.toLowerCase() !== 'null');
    if (branches.length > 0) clean = branches[0];
  }
  return clean;
}

function parseGenericTypeExpr(typeExpr: string): { base: string; args: string[] } {
  const clean = stripNullable(typeExpr);
  const ltIdx = clean.indexOf('<');
  if (ltIdx !== -1 && clean.endsWith('>')) {
    const base = clean.slice(0, ltIdx).trim();
    const inner = clean.slice(ltIdx + 1, -1).trim();
    return { base, args: splitTopLevelCommas(inner) };
  }
  return { base: clean, args: [] };
}

function substituteTemplateExpr(typeExpr: string, subs: Map<string, string>): string {
  if (subs.size === 0) return typeExpr;
  return typeExpr.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (m) => subs.get(m) ?? m);
}

function matchTemplatePattern(
  pattern: string,
  actualType: string,
  templateSet: Set<string>,
  bindings: Map<string, string>
): void {
  const cleanPat = stripNullable(pattern);
  const cleanAct = stripNullable(actualType);
  if (!cleanPat || !cleanAct) return;

  if (templateSet.has(cleanPat)) {
    if (!bindings.has(cleanPat)) {
      bindings.set(cleanPat, cleanAct);
    }
    return;
  }

  if (cleanPat.endsWith('[]')) {
    const elem = unwrapArrayElementType(cleanAct);
    if (elem) {
      matchTemplatePattern(cleanPat.slice(0, -2), elem, templateSet, bindings);
    }
    return;
  }

  const p = parseGenericTypeExpr(cleanPat);
  const a = parseGenericTypeExpr(cleanAct);
  if (p.args.length === 0) return;

  const pl = p.base.toLowerCase();
  const al = a.base.toLowerCase();

  if ((pl === 'array' || pl === 'non-empty-array') && p.args.length === 2 && (al === 'list' || al === 'non-empty-list') && a.args.length === 1) {
    matchTemplatePattern(p.args[0], 'int', templateSet, bindings);
    matchTemplatePattern(p.args[1], a.args[0], templateSet, bindings);
    return;
  }

  if ((pl === 'list' || pl === 'non-empty-list' || pl === 'iterable' || pl === 'traversable' || pl === 'iterator') && p.args.length === 1 && (al === 'array' || al === 'non-empty-array') && a.args.length === 2) {
    matchTemplatePattern(p.args[0], a.args[1], templateSet, bindings);
    return;
  }

  const pShort = (p.base.split('\\').pop() || p.base).toLowerCase();
  const aShort = (a.base.split('\\').pop() || a.base).toLowerCase();
  if (pl === al || pShort === aShort) {
    for (let i = 0; i < p.args.length && i < a.args.length; i++) {
      matchTemplatePattern(p.args[i], a.args[i], templateSet, bindings);
    }
  }
}

function buildSpecializedType(
  baseCls: string,
  templateParams: string[],
  bindings: Map<string, string>
): string | null {
  if (templateParams.length === 0 || bindings.size === 0) return null;
  let lastBoundIdx = -1;
  for (let i = 0; i < templateParams.length; i++) {
    if (bindings.has(templateParams[i])) {
      lastBoundIdx = i;
    }
  }
  if (lastBoundIdx < 0) return null;
  const args: string[] = [];
  for (let i = 0; i <= lastBoundIdx; i++) {
    args.push(bindings.get(templateParams[i]) || 'mixed');
  }
  return `${baseCls}<${args.join(', ')}>`;
}

function splitCallArgs(argsText: string): string[] {
  const result: string[] = [];
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < argsText.length; i++) {
    const ch = argsText[i];
    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === ',' && paren === 0 && bracket === 0 && brace === 0) {
      result.push(argsText.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = argsText.slice(start).trim();
  if (tail) result.push(tail);
  return result;
}

function resolveSimpleArgExpr(
  rawArg: string,
  enclosingClass: ClassInfo | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  allClassesByFqcn: Map<string, ClassInfo>,
  allClassesByShort: Map<string, ClassInfo>
): string | null {
  const expr = rawArg.trim();
  if (!expr) return null;

  if ((expr.startsWith("'") && expr.endsWith("'")) || (expr.startsWith('"') && expr.endsWith('"'))) {
    return 'string';
  }
  if (/^-?\d+$/.test(expr)) return 'int';
  if (/^-?\d+\.\d+$/.test(expr)) return 'float';
  if (expr === 'true' || expr === 'false') return 'bool';

  const newMatch = /^new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)(?:\s*\(([\s\S]*)\))?$/.exec(expr);
  if (newMatch) {
    const cls = resolveClassInfo(newMatch[1], activeBlock, allClassesByFqcn, allClassesByShort);
    if (!cls) return newMatch[1];
    if (cls.templateParams.length > 0 && newMatch[2]) {
      const ctor = cls.methods.get('__construct');
      if (ctor?.params) {
        const bindings = inferTemplatesFromArgList(
          newMatch[2],
          ctor.params,
          cls.templateParams,
          enclosingClass,
          activeBlock,
          varTypes,
          allClassesByFqcn,
          allClassesByShort
        );
        const spec = buildSpecializedType(cls.fqcn, cls.templateParams, bindings);
        if (spec) return spec;
      }
    }
    return cls.fqcn;
  }

  if (expr.startsWith('[') && expr.endsWith(']')) {
    const items = splitCallArgs(expr.slice(1, -1));
    const types: string[] = [];
    let isMap = false;
    for (const it of items) {
      const kv = /^['"][^'"]+['"]\s*=>\s*([\s\S]+)$/.exec(it);
      if (kv) isMap = true;
      const valType = resolveSimpleArgExpr(kv ? kv[1] : it, enclosingClass, activeBlock, varTypes, allClassesByFqcn, allClassesByShort);
      if (valType && !types.includes(valType)) types.push(valType);
    }
    if (types.length === 1) {
      return isMap ? `array<string, ${types[0]}>` : `list<${types[0]}>`;
    }
    return 'array';
  }

  if (expr.startsWith('$')) {
    return resolveExpressionType(expr, enclosingClass, activeBlock, varTypes, allClassesByFqcn, allClassesByShort);
  }

  return null;
}

function inferTemplatesFromArgList(
  argsText: string,
  methodParams: Array<{ name: string; type: string | null }>,
  templateParams: string[],
  enclosingClass: ClassInfo | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  allClassesByFqcn: Map<string, ClassInfo>,
  allClassesByShort: Map<string, ClassInfo>
): Map<string, string> {
  const bindings = new Map<string, string>();
  if (!argsText.trim() || methodParams.length === 0 || templateParams.length === 0) {
    return bindings;
  }

  const templateSet = new Set(templateParams);
  const byName = new Map<string, string | null>();
  for (const mp of methodParams) {
    byName.set(mp.name, mp.type);
  }

  const rawArgs = splitCallArgs(argsText);
  for (let pos = 0; pos < rawArgs.length; pos++) {
    let raw = rawArgs[pos];
    let paramType: string | null = null;
    const namedMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([\s\S]+)$/.exec(raw);
    if (namedMatch) {
      paramType = byName.get(namedMatch[1]) ?? null;
      raw = namedMatch[2];
    } else if (pos < methodParams.length) {
      paramType = methodParams[pos].type;
    }

    if (!paramType) continue;
    const actualType = resolveSimpleArgExpr(raw, enclosingClass, activeBlock, varTypes, allClassesByFqcn, allClassesByShort);
    if (!actualType) continue;

    matchTemplatePattern(paramType, actualType, templateSet, bindings);
  }

  return bindings;
}

function resolveTypeInBlock(rawType: string, block: NamespaceBlock, templateNames: Set<string>): string {
  const clean = stripNullable(rawType);
  if (!clean) return rawType;
  if (templateNames.has(clean)) return clean;

  if (clean.endsWith('[]')) {
    return `${resolveTypeInBlock(clean.slice(0, -2), block, templateNames)}[]`;
  }

  const parsed = parseGenericTypeExpr(clean);
  const lowerBase = parsed.base.toLowerCase();
  const skipBases = new Set([
    'int', 'string', 'float', 'bool', 'array', 'list', 'non-empty-list', 'non-empty-array',
    'iterable', 'traversable', 'iterator', 'generator', 'object', 'mixed', 'void', 'never',
    'null', 'callable', 'closure', 'self', 'static', 'parent', '$this', 'positive-int',
    'non-empty-string', 'array-key',
  ]);

  const resolvedBase = skipBases.has(lowerBase)
    ? parsed.base
    : resolveNameInBlock(parsed.base, block);

  if (parsed.args.length === 0) {
    return resolvedBase;
  }

  const resolvedArgs = parsed.args.map((a) => resolveTypeInBlock(a, block, templateNames));
  return `${resolvedBase}<${resolvedArgs.join(', ')}>`;
}

function unwrapArrayElementType(typeExpr: string, keyExpr?: string): string | null {
  const clean = stripNullable(typeExpr);
  if (!clean) return null;

  if (clean.endsWith('[]')) {
    return clean.slice(0, -2).trim();
  }

  const shapeMatch = /^(?:array|non-empty-array)\{([\s\S]+)\}$/.exec(clean);
  if (shapeMatch && keyExpr) {
    const litKey = /^['"]([^'"]+)['"]$/.exec(keyExpr.trim())?.[1] || keyExpr.trim();
    const fields = splitTopLevelCommas(shapeMatch[1]);
    for (const field of fields) {
      const fm = /^([a-zA-Z0-9_-]+)\??\s*:\s*([\s\S]+)$/.exec(field);
      if (fm && fm[1] === litKey) {
        return fm[2].trim();
      }
    }
  }

  const { base, args } = parseGenericTypeExpr(clean);
  const lowerBase = base.toLowerCase();
  if (
    lowerBase === 'list' ||
    lowerBase === 'non-empty-list' ||
    lowerBase === 'array' ||
    lowerBase === 'non-empty-array' ||
    lowerBase === 'iterable' ||
    lowerBase === 'traversable' ||
    lowerBase === 'iterator' ||
    lowerBase === 'generator'
  ) {
    if (args.length === 1) return args[0];
    if (args.length >= 2) return args[1];
  }

  return null;
}

function extractInlineVarType(line: string): { typeExpr: string; varName: string | null } | null {
  const tagMatch = /@(?:phpstan-|psalm-)?var\s+(.+)/.exec(line);
  if (!tagMatch) return null;
  const body = tagMatch[1].replace(/\*\/\s*$/, '').trim();

  let angle = 0;
  let brace = 0;
  let paren = 0;
  let varIndex = -1;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '<') angle++;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '$' && angle === 0 && brace === 0 && paren === 0) {
      varIndex = i;
      break;
    }
  }

  if (varIndex !== -1) {
    const vm = /^\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(body.slice(varIndex));
    const typeExpr = body.slice(0, varIndex).trim();
    if (vm && typeExpr) {
      return { typeExpr, varName: `$${vm[1]}` };
    }
    return null;
  }

  return body ? { typeExpr: body, varName: null } : null;
}

function extractParamDocTag(line: string): { prio: number; typeExpr: string; paramName: string } | null {
  const tagMatch = /@((?:phpstan-|psalm-)?)param\s+(.+)/.exec(line);
  if (!tagMatch) return null;

  const prio = tagMatch[1] === 'phpstan-' ? 3 : (tagMatch[1] === 'psalm-' ? 2 : 1);
  const body = tagMatch[2].replace(/\*\/\s*$/, '').trim();

  let angle = 0;
  let brace = 0;
  let paren = 0;
  let varIndex = -1;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '<') angle++;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '$' && angle === 0 && brace === 0 && paren === 0) {
      varIndex = i;
      break;
    }
  }

  if (varIndex === -1) return null;
  const vm = /^\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(body.slice(varIndex));
  if (!vm) return null;

  const typeExpr = body
    .slice(0, varIndex)
    .replace(/\.\.\.\s*$/, '')
    .replace(/&\s*$/, '')
    .trim();

  if (!typeExpr) return null;
  return { prio, typeExpr, paramName: vm[1] };
}

function parseMagicPropertyLine(line: string): ParsedMagicProperty | null {
  const tagMatch = /@(?:phpstan-|psalm-)?property(?:-(read|write))?\s+(.+)/.exec(line);
  if (!tagMatch) return null;

  const access = (tagMatch[1] as 'read' | 'write' | undefined) || 'property';
  const body = tagMatch[2].replace(/\*\/\s*$/, '').trim();

  let angleDepth = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  let varIndex = -1;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '<') angleDepth++;
    else if (ch === '>') angleDepth = Math.max(0, angleDepth - 1);
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '$' && angleDepth === 0 && braceDepth === 0 && parenDepth === 0) {
      varIndex = i;
      break;
    }
  }

  if (varIndex === -1) return null;
  const varMatch = /^\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(body.slice(varIndex));
  if (!varMatch) return null;

  return {
    name: varMatch[1],
    type: body.slice(0, varIndex).trim() || 'mixed',
    access,
  };
}

function parseMagicMethodLine(line: string): ParsedMagicMethod | null {
  const tagMatch = /@(?:phpstan-|psalm-)?method\s+(.+)/.exec(line);
  if (!tagMatch) return null;

  let body = tagMatch[1].replace(/\*\/\s*$/, '').trim();
  let isStatic = false;
  if (/^static\s+/.test(body)) {
    isStatic = true;
    body = body.replace(/^static\s+/, '');
  }

  let angleDepth = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  let methodMatch: { name: string; nameStart: number; openParen: number } | null = null;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '<') angleDepth++;
    else if (ch === '>') angleDepth = Math.max(0, angleDepth - 1);
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '(') {
      if (angleDepth === 0 && braceDepth === 0 && parenDepth === 0) {
        const before = body.slice(0, i).trimEnd();
        const identMatch = /([a-zA-Z_][a-zA-Z0-9_]*)$/.exec(before);
        if (identMatch && !CALLABLE_TYPE_NAMES.has(identMatch[1])) {
          methodMatch = {
            name: identMatch[1],
            nameStart: before.length - identMatch[1].length,
            openParen: i,
          };
          break;
        }
      }
      parenDepth++;
    } else if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
    }
  }

  if (!methodMatch) return null;

  let closeParen = -1;
  let pDepth = 0;
  for (let i = methodMatch.openParen; i < body.length; i++) {
    if (body[i] === '(') pDepth++;
    else if (body[i] === ')') {
      pDepth--;
      if (pDepth === 0) {
        closeParen = i;
        break;
      }
    }
  }

  const returnType = body.slice(0, methodMatch.nameStart).trim() || 'mixed';
  const params = closeParen !== -1
    ? body.slice(methodMatch.openParen + 1, closeParen).trim()
    : '';

  return {
    name: methodMatch.name,
    isStatic,
    returnType,
    params,
    zeroArgs: params.length === 0,
  };
}

function formatMagicPropDetail(prop: ParsedMagicProperty, owner: string): string {
  const shortType = prop.type.length > 28 ? `${prop.type.slice(0, 25)}...` : prop.type;
  if (prop.access === 'read') return `read-only · ${shortType}`;
  if (prop.access === 'write') return `write-only · ${shortType}`;
  return `${shortType} · ${owner}`;
}

function formatMagicMethodDetail(method: ParsedMagicMethod): string {
  const shortParams = method.params.length > 26 ? `${method.params.slice(0, 23)}...` : method.params;
  const shortRet = method.returnType.length > 20 ? `${method.returnType.slice(0, 17)}...` : method.returnType;
  return `(${shortParams}): ${shortRet}`;
}

function resolveNameInBlock(rawName: string, block: NamespaceBlock): string {
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('\\')) return trimmed.replace(/^\\+/, '');

  const parts = trimmed.split('\\');
  const imported = block.imports.get(parts[0]);
  if (imported) {
    return parts.length > 1 ? `${imported}\\${parts.slice(1).join('\\')}` : imported;
  }

  return block.name ? `${block.name}\\${trimmed}` : trimmed;
}

function extractHeritageTargets(tail: string, block: NamespaceBlock, out: string[]): void {
  const extMatch = /\bextends\s+([A-Za-z0-9_\\,\s]+)/.exec(tail);
  if (extMatch) {
    const beforeImpl = extMatch[1].split(/\bimplements\b/)[0] || '';
    for (const raw of beforeImpl.split(',')) {
      const token = raw.trim().split(/\s+/)[0];
      if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
        out.push(resolveNameInBlock(token, block));
      }
    }
  }

  const implMatch = /\bimplements\s+([A-Za-z0-9_\\,\s]+)/.exec(tail);
  if (implMatch) {
    for (const raw of implMatch[1].split(',')) {
      const token = raw.trim().split(/\s+/)[0];
      if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
        out.push(resolveNameInBlock(token, block));
      }
    }
  }
}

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

function computeAutoImportChange(
  doc: Text,
  localSymbols: FileSymbols,
  activeBlock: NamespaceBlock,
  importKind: 'class' | 'function' | 'const',
  shortName: string,
  fqcn: string,
  targetNamespace: string,
  cursorFrom: number
): { change: ChangeSpec | null; useFqcnInline: boolean } {
  if (!targetNamespace) {
    return { change: null, useFqcnInline: false };
  }

  if (targetNamespace.toLowerCase() === activeBlock.name.toLowerCase()) {
    return { change: null, useFqcnInline: false };
  }

  const charBefore = cursorFrom > 0 ? doc.sliceString(cursorFrom - 1, cursorFrom) : '';
  if (charBefore === '\\') {
    return { change: null, useFqcnInline: false };
  }

  const importMap =
    importKind === 'function'
      ? activeBlock.functionImports
      : importKind === 'const'
        ? activeBlock.constImports
        : activeBlock.imports;

  const existing = importMap.get(shortName);
  if (existing) {
    if (existing.toLowerCase() === fqcn.toLowerCase()) {
      return { change: null, useFqcnInline: false };
    }
    return { change: null, useFqcnInline: true };
  }

  const usePrefix =
    importKind === 'function'
      ? 'use function '
      : importKind === 'const'
        ? 'use const '
        : 'use ';
  const useStatement = `${usePrefix}${fqcn};`;

  let anchorLineNum: number;
  let indent: string;
  let leadingNewlines: string;
  let trailingNewline: string;

  if (activeBlock.lastUseLine !== null) {
    anchorLineNum = activeBlock.lastUseLine;
    indent = activeBlock.lastUseIndent;
    leadingNewlines = '\n';
    trailingNewline = '';
  } else if (activeBlock.bracketed) {
    anchorLineNum = activeBlock.openLine;
    indent = activeBlock.indent || '    ';
    leadingNewlines = '\n';
    const nextLineBlank =
      anchorLineNum < doc.lines && doc.line(anchorLineNum + 1).text.trim() === '';
    trailingNewline = nextLineBlank ? '' : '\n';
  } else if (activeBlock.name !== '') {
    anchorLineNum = activeBlock.openLine;
    indent = '';
    leadingNewlines = '\n\n';
    const nextLineBlank =
      anchorLineNum < doc.lines && doc.line(anchorLineNum + 1).text.trim() === '';
    trailingNewline = nextLineBlank ? '' : '\n';
  } else {
    anchorLineNum = localSymbols.declareLine ?? localSymbols.phpOpenLine;
    indent = '';
    leadingNewlines = '\n\n';
    const nextLineBlank =
      anchorLineNum < doc.lines && doc.line(anchorLineNum + 1).text.trim() === '';
    trailingNewline = nextLineBlank ? '' : '\n';
  }

  if (anchorLineNum < 1 || anchorLineNum > doc.lines) {
    return { change: null, useFqcnInline: false };
  }

  const insertPos = doc.line(anchorLineNum).to;
  if (insertPos > cursorFrom) {
    return { change: null, useFqcnInline: false };
  }

  return {
    change: {
      from: insertPos,
      to: insertPos,
      insert: `${leadingNewlines}${indent}${useStatement}${trailingNewline}`,
    },
    useFqcnInline: false,
  };
}

function makeAutoImportApply(
  localSymbols: FileSymbols,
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
      shift = typeof (change as { insert?: string }).insert === 'string'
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

function getCursorZone(doc: Text, pos: number): CursorZone {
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
    events: [],
  };
}

function createNamespaceBlock(
  name: string,
  bracketed: boolean,
  startLine: number,
  openLine: number,
  endLine: number,
  enterBraceDepth: number
): NamespaceBlock {
  return {
    name,
    bracketed,
    startLine,
    openLine,
    endLine,
    enterBraceDepth,
    indent: bracketed ? '    ' : '',
    lastUseLine: null,
    lastUseIndent: bracketed ? '    ' : '',
    imports: new Map(),
    functionImports: new Map(),
    constImports: new Map(),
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

function cloneClassInfo(cls: ClassInfo): ClassInfo {
  return {
    ...cls,
    templateParams: [...cls.templateParams],
    parents: [...cls.parents],
    traits: [...cls.traits],
    methods: new Map(cls.methods),
    staticMethods: new Map(cls.staticMethods),
    properties: new Map(cls.properties),
    staticProperties: new Map(cls.staticProperties),
    constants: new Set(cls.constants),
    cases: new Set(cls.cases),
  };
}

function scanLinesForSymbols(lines: string[], sourceFile: string): FileSymbols {
  const globalScope = createScope('global', 1, lines.length, -1, null);
  const implicitNs = createNamespaceBlock('', false, 1, 1, lines.length, -1);

  const symbols: FileSymbols = {
    phpOpenLine: 1,
    declareLine: null,
    namespaceBlocks: [implicitNs],
    classes: new Map(),
    classesByFqcn: new Map(),
    functions: new Map(),
    constants: new Map(),
    scopes: [globalScope],
    globalScope,
    templates: new Set(),
    typeAliases: new Set(),
  };

  let activeNs: NamespaceBlock = implicitNs;
  let pendingBracketNs: NamespaceBlock | null = null;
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

    if (trimmed.startsWith('<?php')) {
      symbols.phpOpenLine = lineNum;
    }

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

      const parsedVarDoc = extractInlineVarType(text);
      if (parsedVarDoc && parsedVarDoc.varName) {
        const current = scopeStack[scopeStack.length - 1];
        current.varTypes.set(parsedVarDoc.varName, parsedVarDoc.typeExpr);
      }

      if (trimmed.includes('*/')) {
        inDocblock = false;
      }
      stripLineNonCode(text, blockState);
      continue;
    }

    const codeText = stripLineNonCode(text, blockState);
    const currentScope = scopeStack[scopeStack.length - 1];

    if (symbols.declareLine === null && /^\s*declare\s*\(/.test(codeText)) {
      symbols.declareLine = lineNum;
    }

    if (!activeClass && scopeStack.length === 1) {
      const nsDeclMatch = /^\s*namespace(?:\s+([A-Za-z_][A-Za-z0-9_\\]*))?\s*([;{])?\s*$/.exec(codeText);
      if (nsDeclMatch && !/^\s*namespace\\/.test(codeText)) {
        const nsName = (nsDeclMatch[1] || '').replace(/^\\+/, '');
        const delimiter = nsDeclMatch[2] || '';

        if (!activeNs.bracketed && activeNs !== implicitNs) {
          activeNs.endLine = lineNum - 1;
        } else if (activeNs === implicitNs && symbols.namespaceBlocks.length === 1) {
          implicitNs.endLine = lineNum - 1;
        }

        if (delimiter === ';') {
          const block = createNamespaceBlock(nsName, false, lineNum, lineNum, lines.length, -1);
          symbols.namespaceBlocks.push(block);
          activeNs = block;
          pendingBracketNs = null;
        } else {
          const block = createNamespaceBlock(nsName, true, lineNum, lineNum, lines.length, braceDepth);
          symbols.namespaceBlocks.push(block);
          pendingBracketNs = block;
          activeNs = block;
        }
      }

      const useStmtMatch = /^([ \t]*)use\s+(?:(function|const)\s+)?\\?([A-Za-z_][A-Za-z0-9_\\]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?\s*;/.exec(codeText);
      if (useStmtMatch) {
        const useIndent = useStmtMatch[1];
        const useKind = useStmtMatch[2] || 'class';
        const fqcn = useStmtMatch[3];
        const alias = useStmtMatch[4] || fqcn.split('\\').pop() || fqcn;

        activeNs.lastUseLine = lineNum;
        activeNs.lastUseIndent = useIndent;
        if (useKind === 'function') {
          activeNs.functionImports.set(alias, fqcn);
        } else if (useKind === 'const') {
          activeNs.constImports.set(alias, fqcn);
        } else {
          activeNs.imports.set(alias, fqcn);
        }
      }
    }

    const currentNamespace = activeNs.name;

    if (pendingClass && !codeText.trimStart().startsWith('{')) {
      extractHeritageTargets(codeText, activeNs, pendingClass.parents);
    }

    const classDeclMatch = /^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_][a-zA-Z0-9_]*)(.*)/.exec(codeText);
    if (classDeclMatch) {
      const kind = classDeclMatch[1] as ClassInfo['kind'];
      const name = classDeclMatch[2];
      const tail = classDeclMatch[3] || '';
      const parents: string[] = [];
      extractHeritageTargets(tail, activeNs, parents);

      const templateParams: string[] = [];
      for (const docLine of pendingDocblockLines) {
        const classTmpl = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(docLine);
        if (classTmpl) templateParams.push(classTmpl[1]);
      }

      const fqcn = currentNamespace ? `${currentNamespace}\\${name}` : name;
      pendingClass = {
        name,
        fqcn,
        namespace: currentNamespace,
        sourceFile,
        kind,
        templateParams,
        parents,
        traits: [],
        startLine: lineNum,
        endLine: lines.length,
        enterBraceDepth: braceDepth,
        methods: new Map(),
        staticMethods: new Map(),
        properties: new Map(),
        staticProperties: new Map(),
        constants: new Set(),
        cases: new Set(),
      };
      symbols.classes.set(name, pendingClass);
      symbols.classesByFqcn.set(fqcn.toLowerCase(), pendingClass);

      for (const docLine of pendingDocblockLines) {
        const magicProp = parseMagicPropertyLine(docLine);
        if (magicProp) {
          pendingClass.properties.set(magicProp.name, {
            name: magicProp.name,
            detail: formatMagicPropDetail(magicProp, name),
            rawType: magicProp.type,
          });
        }

        const magicMethod = parseMagicMethodLine(docLine);
        if (magicMethod) {
          const info: MethodMemberInfo = {
            name: magicMethod.name,
            detail: formatMagicMethodDetail(magicMethod),
            zeroArgs: magicMethod.zeroArgs,
            returnType: magicMethod.returnType,
          };
          if (magicMethod.isStatic) pendingClass.staticMethods.set(magicMethod.name, info);
          else pendingClass.methods.set(magicMethod.name, info);
        }
      }
      pendingDocblockLines = [];
    }

    let memberDocLines: string[] = [];
    if (!classDeclMatch && trimmed !== '' && !trimmed.startsWith('#[') && pendingDocblockLines.length > 0) {
      memberDocLines = pendingDocblockLines;
      const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
      if (assignMatch) {
        for (const docLine of pendingDocblockLines) {
          const unnamedVar = extractInlineVarType(docLine);
          if (unnamedVar) {
            currentScope.varTypes.set(assignMatch[1], unnamedVar.typeExpr);
            break;
          }
        }
      }
      pendingDocblockLines = [];
    }

    const fnDeclMatch = /\bfunction\s*(?:&?\s*([a-zA-Z_][a-zA-Z0-9_]*))?\s*\(([^)]*)/.exec(codeText);
    if (fnDeclMatch) {
      const fnName = fnDeclMatch[1] || '';
      const rawParamList = fnDeclMatch[2] || '';
      const isClosure = fnName === '';
      const zeroArgs = codeText.includes(')') && rawParamList.trim() === '';

      const fnTmpls = new Set<string>(activeClass ? activeClass.templateParams : []);
      const methodTmpls: string[] = [];
      const docParams = new Map<string, { type: string; prio: number }>();
      let returnType: string | undefined;

      for (const docLine of memberDocLines) {
        const tm = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(docLine);
        if (tm) {
          fnTmpls.add(tm[1]);
          methodTmpls.push(tm[1]);
        }
      }

      for (const docLine of memberDocLines) {
        const retDoc = /@(?:phpstan-|psalm-)?return\s+(.+)/.exec(docLine);
        if (retDoc) {
          returnType = resolveTypeInBlock(retDoc[1].replace(/\*\/\s*$/, '').trim(), activeNs, fnTmpls);
          continue;
        }
        const pParsed = extractParamDocTag(docLine);
        if (pParsed) {
          const resolvedP = resolveTypeInBlock(pParsed.typeExpr, activeNs, fnTmpls);
          const cur = docParams.get(pParsed.paramName);
          if (!cur || pParsed.prio >= cur.prio) {
            docParams.set(pParsed.paramName, { type: resolvedP, prio: pParsed.prio });
          }
        }
      }

      if (!returnType) {
        const nativeRet = /\)\s*:\s*([?\\A-Za-z0-9_|&]+)/.exec(codeText);
        if (nativeRet) returnType = resolveTypeInBlock(nativeRet[1], activeNs, fnTmpls);
      }

      const parsedParams: Array<{ name: string; type: string | null }> = [];
      for (const rawSeg of splitTopLevelCommas(rawParamList)) {
        const sm = /(?:([?\\A-Za-z0-9_|&]+)\s+)?(?:&\s*)?(?:\.\.\.\s*)?\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(rawSeg);
        if (sm) {
          const pName = sm[2];
          const pType = docParams.get(pName)?.type ?? (sm[1] ? resolveTypeInBlock(sm[1], activeNs, fnTmpls) : null);
          parsedParams.push({ name: pName, type: pType });
        }
      }

      if (activeClass && fnName) {
        if (!fnName.startsWith('__') || fnName === '__construct') {
          const beforeFn = codeText.slice(0, fnDeclMatch.index);
          const isStatic = /\bstatic\b/.test(beforeFn);
          const info: MethodMemberInfo = {
            name: fnName,
            detail: isStatic ? `${activeClass.name}::` : `${activeClass.name}->`,
            zeroArgs,
            returnType,
            params: parsedParams,
            templateParams: methodTmpls.length > 0 ? methodTmpls : undefined,
          };
          if (isStatic) activeClass.staticMethods.set(fnName, info);
          else activeClass.methods.set(fnName, info);
        }
      } else if (!activeClass && fnName) {
        const fnFqcn = currentNamespace ? `${currentNamespace}\\${fnName}` : fnName;
        symbols.functions.set(fnFqcn.toLowerCase(), {
          name: fnName,
          fqcn: fnFqcn,
          namespace: currentNamespace,
          sourceFile,
          returnType,
        });
      }

      pendingFnScope = createScope(
        isClosure ? 'closure' : 'function',
        lineNum,
        lines.length,
        braceDepth,
        currentScope
      );
      symbols.scopes.push(pendingFnScope);

      for (const [pName, entry] of docParams) {
        pendingFnScope.varTypes.set(`$${pName}`, entry.type);
      }
      for (const pp of parsedParams) {
        if (pp.type && !pendingFnScope.varTypes.has(`$${pp.name}`)) {
          pendingFnScope.varTypes.set(`$${pp.name}`, pp.type);
        }
      }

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
          const token = raw.trim();
          if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
            activeClass.traits.push(resolveNameInBlock(token, activeNs));
          }
        }
      }
    }

    const classForMembers = activeClass || pendingClass;
    let isClassPropertyLine = false;

    if (classForMembers) {
      let docPropType: string | undefined;
      for (const docLine of memberDocLines) {
        const parsed = extractInlineVarType(docLine);
        if (parsed) {
          const clsTmplSet = new Set(classForMembers.templateParams);
          docPropType = resolveTypeInBlock(parsed.typeExpr, activeNs, clsTmplSet);
          break;
        }
      }

      const propRegex = /\b(?:public|protected|private)\s+(?:(?:static|readonly|private\(set\)|protected\(set\))\s+)*(?:([?\\a-zA-Z0-9_|&]+)\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        if (inClassDirectBody) isClassPropertyLine = true;
        const rawType = (inClassDirectBody && docPropType) ? docPropType : pm[1];
        const propType = rawType ? `${rawType} · ${classForMembers.name}` : classForMembers.name;
        const propInfo: PropertyMemberInfo = { name: pm[2], detail: propType, rawType };
        if (/\bstatic\b/.test(pm[0])) {
          classForMembers.staticProperties.set(pm[2], propInfo);
        } else {
          classForMembers.properties.set(pm[2], propInfo);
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
        symbols.constants.set(cFqcn.toLowerCase(), {
          name: cName,
          fqcn: cFqcn,
          namespace: currentNamespace,
          sourceFile,
        });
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
      const explicitAssign = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*/.exec(codeText);
      const explicitType = explicitAssign ? targetVarScope.varTypes.get(explicitAssign[1]) : undefined;

      const newMatch = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)(?:\s*\(([\s\S]*)\))?/.exec(codeText);
      if (newMatch) {
        const existingType = targetVarScope.varTypes.get(newMatch[1]);
        if (!existingType || !existingType.includes('<')) {
          const shortName = newMatch[2].split('\\').pop() || newMatch[2];
          targetVarScope.varTypes.set(newMatch[1], shortName);
          targetVarScope.events.push({
            line: lineNum,
            varName: newMatch[1],
            kind: 'ctor',
            classRef: resolveNameInBlock(newMatch[2], activeNs),
            argsText: newMatch[3] || '',
          });
        } else if (explicitType) {
          targetVarScope.events.push({
            line: lineNum,
            varName: newMatch[1],
            kind: 'assign',
            typeExpr: resolveTypeInBlock(explicitType, activeNs, new Set()),
          });
        }
      }

      const arrLiteralNew = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*\[\s*(?:[^,\]]+=>\s*)?new\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)/.exec(codeText);
      if (arrLiteralNew && !targetVarScope.varTypes.has(arrLiteralNew[1])) {
        targetVarScope.varTypes.set(arrLiteralNew[1], `list<${arrLiteralNew[2]}>`);
        targetVarScope.events.push({
          line: lineNum,
          varName: arrLiteralNew[1],
          kind: 'assign',
          typeExpr: `list<${resolveNameInBlock(arrLiteralNew[2], activeNs)}>`,
        });
      }

      const arrPushNew = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\[[^\]]*\]\s*=\s*new\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)/.exec(codeText);
      if (arrPushNew && !targetVarScope.varTypes.has(arrPushNew[1])) {
        targetVarScope.varTypes.set(arrPushNew[1], `list<${arrPushNew[2]}>`);
      }

      const staticAssignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\\A-Za-z_][\\A-Za-z0-9_]*)::([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(codeText);
      if (staticAssignMatch && !staticAssignMatch[1].startsWith('$this')) {
        targetVarScope.events.push({
          line: lineNum,
          varName: staticAssignMatch[1],
          kind: 'staticCall',
          classRef: resolveNameInBlock(staticAssignMatch[2], activeNs),
          methodName: staticAssignMatch[3],
          argsText: staticAssignMatch[4] || '',
        });
      }

      const fnAssignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\\A-Za-z_][\\A-Za-z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(codeText);
      if (fnAssignMatch && !staticAssignMatch) {
        const fnShort = fnAssignMatch[2].split('\\').pop() || fnAssignMatch[2];
        const fnEntry = symbols.functions.get(resolveNameInBlock(fnAssignMatch[2], activeNs).toLowerCase());
        if (fnEntry?.returnType) {
          targetVarScope.events.push({
            line: lineNum,
            varName: fnAssignMatch[1],
            kind: 'assign',
            typeExpr: fnEntry.returnType,
          });
        } else if (fnShort) {
          targetVarScope.events.push({
            line: lineNum,
            varName: fnAssignMatch[1],
            kind: 'assign',
            typeExpr: `__fn:${resolveNameInBlock(fnAssignMatch[2], activeNs)}`,
          });
        }
      }

      const methodCallLine = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\??->\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(codeText);
      if (methodCallLine) {
        targetVarScope.events.push({
          line: lineNum,
          varName: methodCallLine[1],
          kind: 'method',
          methodName: methodCallLine[2],
          argsText: methodCallLine[3] || '',
        });
      }

      const typedParamRegex = /\??([\\A-Za-z_][\\A-Za-z0-9_]*)\s+(?:&\s*)?(\$[a-zA-Z_][a-zA-Z0-9_]*)/g;
      let tpm: RegExpExecArray | null;
      while ((tpm = typedParamRegex.exec(codeText)) !== null) {
        if (!arrowParamNames.has(tpm[2]) && !targetVarScope.varTypes.has(tpm[2])) {
          targetVarScope.varTypes.set(tpm[2], resolveNameInBlock(tpm[1], activeNs));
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
        if (pendingBracketNs) {
          pendingBracketNs.openLine = lineNum;
          pendingBracketNs.enterBraceDepth = braceDepth;
          const lineIndent = /^([ \t]*)/.exec(text)?.[1] || '';
          pendingBracketNs.indent = `${lineIndent}    `;
          pendingBracketNs = null;
        } else if (pendingClass) {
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

        if (activeNs.bracketed && braceDepth <= activeNs.enterBraceDepth) {
          activeNs.endLine = lineNum;
          activeNs = implicitNs;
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
  allClassesByFqcn: Map<string, ClassInfo>;
  allClassesByShort: Map<string, ClassInfo>;
  allFunctions: Map<string, SymbolEntry>;
  allConstants: Map<string, SymbolEntry>;
  allTypeAliases: Set<string>;
} {
  const allClassesByFqcn = new Map<string, ClassInfo>();
  const allClassesByShort = new Map<string, ClassInfo>();
  for (const [k, cls] of local.classesByFqcn) {
    const copy = cloneClassInfo(cls);
    allClassesByFqcn.set(k, copy);
    allClassesByShort.set(copy.name, copy);
  }

  const allFunctions = new Map<string, SymbolEntry>(local.functions);
  const allConstants = new Map<string, SymbolEntry>(local.constants);
  const allTypeAliases = new Set<string>(local.typeAliases);

  const files = ctx?.files;
  const activeFile = ctx?.activeFile;
  if (!files) {
    return { allClassesByFqcn, allClassesByShort, allFunctions, allConstants, allTypeAliases };
  }

  const stubEntries: Array<{ fileName: string; content: string }> = [];

  for (const [fileName, content] of Object.entries(files)) {
    if (fileName === activeFile || !content) continue;
    if (fileName.endsWith('.stub') || fileName.endsWith('.stub.php')) {
      stubEntries.push({ fileName, content });
      continue;
    }

    const sib = getSiblingSymbols(fileName, content);
    for (const [fqcnKey, cls] of sib.classesByFqcn) {
      if (!allClassesByFqcn.has(fqcnKey)) {
        const copy = cloneClassInfo(cls);
        allClassesByFqcn.set(fqcnKey, copy);
        if (!allClassesByShort.has(copy.name)) {
          allClassesByShort.set(copy.name, copy);
        }
      }
    }
    for (const [fnKey, entry] of sib.functions) {
      if (!allFunctions.has(fnKey)) {
        allFunctions.set(fnKey, entry);
      }
    }
    for (const [cKey, entry] of sib.constants) {
      if (!allConstants.has(cKey)) {
        allConstants.set(cKey, entry);
      }
    }
    for (const alias of sib.typeAliases) {
      allTypeAliases.add(alias);
    }
  }

  for (const { fileName, content } of stubEntries) {
    const stubSym = getSiblingSymbols(fileName, content);
    for (const alias of stubSym.typeAliases) {
      allTypeAliases.add(alias);
    }
    for (const [fqcnKey, stubCls] of stubSym.classesByFqcn) {
      const target = allClassesByFqcn.get(fqcnKey);
      if (target) {
        for (const [k, v] of stubCls.methods) target.methods.set(k, v);
        for (const [k, v] of stubCls.staticMethods) target.staticMethods.set(k, v);
        for (const [k, v] of stubCls.properties) target.properties.set(k, v);
        for (const [k, v] of stubCls.staticProperties) target.staticProperties.set(k, v);
        for (const c of stubCls.constants) target.constants.add(c);
        for (const p of stubCls.parents) {
          if (!target.parents.includes(p)) target.parents.push(p);
        }
      }
    }
  }

  return { allClassesByFqcn, allClassesByShort, allFunctions, allConstants, allTypeAliases };
}

function findActiveNamespaceBlock(symbols: FileSymbols, lineNumber: number): NamespaceBlock {
  for (let i = symbols.namespaceBlocks.length - 1; i >= 0; i--) {
    const block = symbols.namespaceBlocks[i];
    if (lineNumber >= block.startLine && lineNumber <= block.endLine) {
      return block;
    }
  }
  return symbols.namespaceBlocks[0];
}

function resolveClassInfo(
  name: string,
  activeBlock: NamespaceBlock,
  allClassesByFqcn: Map<string, ClassInfo>,
  allClassesByShort: Map<string, ClassInfo>
): ClassInfo | null {
  const cleaned = name.replace(/^\\+/, '');
  const byFqcn = allClassesByFqcn.get(cleaned.toLowerCase());
  if (byFqcn) return byFqcn;

  const imported = activeBlock.imports.get(cleaned);
  if (imported) {
    const byImp = allClassesByFqcn.get(imported.toLowerCase());
    if (byImp) return byImp;
  }

  if (activeBlock.name) {
    const sameNs = allClassesByFqcn.get(`${activeBlock.name}\\${cleaned}`.toLowerCase());
    if (sameNs) return sameNs;
  }

  const short = cleaned.split('\\').pop() || cleaned;
  return allClassesByShort.get(short) || null;
}

function collectClassHierarchyMembers(
  startClass: ClassInfo,
  activeBlock: NamespaceBlock,
  allClassesByFqcn: Map<string, ClassInfo>,
  allClassesByShort: Map<string, ClassInfo>
): {
  methods: MethodMemberInfo[];
  properties: PropertyMemberInfo[];
  staticMethods: MethodMemberInfo[];
  staticProperties: PropertyMemberInfo[];
  constants: Array<{ name: string; owner: string }>;
  cases: Array<{ name: string; owner: string }>;
} {
  const methods: MethodMemberInfo[] = [];
  const properties: PropertyMemberInfo[] = [];
  const staticMethods: MethodMemberInfo[] = [];
  const staticProperties: PropertyMemberInfo[] = [];
  const constants: Array<{ name: string; owner: string }> = [];
  const cases: Array<{ name: string; owner: string }> = [];

  const visited = new Set<string>();
  const queue: ClassInfo[] = [startClass];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    if (visited.has(cls.fqcn)) continue;
    visited.add(cls.fqcn);

    for (const m of cls.methods.values()) {
      if (m.name !== '__construct') methods.push(m);
    }
    for (const p of cls.properties.values()) properties.push(p);
    for (const sm of cls.staticMethods.values()) staticMethods.push(sm);
    for (const sp of cls.staticProperties.values()) staticProperties.push(sp);
    for (const c of cls.constants) constants.push({ name: c, owner: cls.name });
    for (const ec of cls.cases) cases.push({ name: ec, owner: cls.name });

    for (const parentRef of [...cls.parents, ...cls.traits]) {
      const parentCls = resolveClassInfo(parentRef, activeBlock, allClassesByFqcn, allClassesByShort);
      if (parentCls && !visited.has(parentCls.fqcn)) {
        queue.push(parentCls);
      }
    }
  }

  return { methods, properties, staticMethods, staticProperties, constants, cases };
}

function resolveExpressionType(
  chainExpr: string,
  enclosingClass: ClassInfo | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  allClassesByFqcn: Map<string, ClassInfo>,
  allClassesByShort: Map<string, ClassInfo>
): string | null {
  const rootMatch = /^(\$[a-zA-Z_][a-zA-Z0-9_]*)/.exec(chainExpr);
  if (!rootMatch) return null;

  const rootVar = rootMatch[1];
  let currentType: string | null =
    rootVar === '$this'
      ? enclosingClass?.fqcn || null
      : varTypes.get(rootVar) || null;

  if (!currentType) return null;

  let rest = chainExpr.slice(rootVar.length);

  while (rest.length > 0 && currentType) {
    const bracketStep = /^\[([^\]]*)\]/.exec(rest);
    if (bracketStep) {
      currentType = unwrapArrayElementType(currentType, bracketStep[1]);
      rest = rest.slice(bracketStep[0].length);
      continue;
    }

    const memberStep = /^\??->([a-zA-Z_][a-zA-Z0-9_]*)(\([^()]*\))?/.exec(rest);
    if (memberStep) {
      const memberName = memberStep[1];
      const isCall = Boolean(memberStep[2]);
      const { base, args } = parseGenericTypeExpr(currentType);
      const cls = resolveClassInfo(base, activeBlock, allClassesByFqcn, allClassesByShort);
      if (!cls) return null;

      const subs = new Map<string, string>();
      for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
        subs.set(cls.templateParams[i], args[i]);
      }

      const members = collectClassHierarchyMembers(cls, activeBlock, allClassesByFqcn, allClassesByShort);
      let nextType: string | null = null;

      if (isCall) {
        const hit = members.methods.find((m) => m.name === memberName);
        nextType = hit?.returnType || null;
      } else {
        const hit = members.properties.find((p) => p.name === memberName);
        nextType = hit?.rawType || null;
      }

      if (!nextType) return null;
      if (nextType === 'self' || nextType === 'static' || nextType === '$this') {
        nextType = currentType;
      } else {
        nextType = substituteTemplateExpr(nextType, subs);
      }

      currentType = nextType;
      rest = rest.slice(memberStep[0].length);
      continue;
    }

    break;
  }

  return currentType;
}

function findEnclosingClass(symbols: FileSymbols, lineNumber: number): ClassInfo | null {
  for (const cls of symbols.classesByFqcn.values()) {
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

function collectScopeInferenceEvents(scope: VariableScope): InferenceEvent[] {
  const events: InferenceEvent[] = [];
  const chain: VariableScope[] = [scope];
  let cur = scope;
  while (cur.kind === 'arrow' && cur.parent) {
    chain.push(cur.parent);
    cur = cur.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    events.push(...chain[i].events);
  }
  return events.sort((a, b) => a.line - b.line);
}

function applyFirstUseInference(
  varTypes: Map<string, string>,
  events: InferenceEvent[],
  currentLine: number,
  enclosingClass: ClassInfo | null,
  activeBlock: NamespaceBlock,
  allClassesByFqcn: Map<string, ClassInfo>,
  allClassesByShort: Map<string, ClassInfo>,
  allFunctions?: Map<string, SymbolEntry>
): Map<string, string> {
  const effective = new Map<string, string>(varTypes);

  for (const ev of events) {
    if (ev.line >= currentLine) continue;

    if (ev.kind === 'assign' && ev.typeExpr) {
      if (ev.typeExpr.startsWith('__fn:') && allFunctions) {
        const fnRef = ev.typeExpr.slice(5);
        const hit =
          allFunctions.get(fnRef.toLowerCase()) ||
          allFunctions.get((fnRef.split('\\').pop() || fnRef).toLowerCase());
        if (hit?.returnType) effective.set(ev.varName, hit.returnType);
      } else {
        effective.set(ev.varName, ev.typeExpr);
      }
      continue;
    }

    if (ev.kind === 'ctor' && ev.classRef) {
      const cls = resolveClassInfo(ev.classRef, activeBlock, allClassesByFqcn, allClassesByShort);
      if (!cls) continue;
      if (cls.templateParams.length > 0 && ev.argsText) {
        const ctor = cls.methods.get('__construct');
        if (ctor?.params) {
          const bindings = inferTemplatesFromArgList(
            ev.argsText,
            ctor.params,
            cls.templateParams,
            enclosingClass,
            activeBlock,
            effective,
            allClassesByFqcn,
            allClassesByShort
          );
          const spec = buildSpecializedType(cls.fqcn, cls.templateParams, bindings);
          if (spec) {
            effective.set(ev.varName, spec);
            continue;
          }
        }
      }
      effective.set(ev.varName, cls.fqcn);
      continue;
    }

    if (ev.kind === 'staticCall' && ev.classRef && ev.methodName) {
      const cls = resolveClassInfo(ev.classRef, activeBlock, allClassesByFqcn, allClassesByShort);
      if (!cls) continue;
      const members = collectClassHierarchyMembers(cls, activeBlock, allClassesByFqcn, allClassesByShort);
      const sm = members.staticMethods.find((m) => m.name === ev.methodName);
      if (!sm?.returnType) continue;
      let retType = sm.returnType;
      if (sm.templateParams && sm.params && ev.argsText) {
        const bindings = inferTemplatesFromArgList(
          ev.argsText,
          sm.params,
          sm.templateParams,
          enclosingClass,
          activeBlock,
          effective,
          allClassesByFqcn,
          allClassesByShort
        );
        retType = substituteTemplateExpr(retType, bindings);
      }
      retType = retType.replace(/^(?:self|static|\$this)\b/i, cls.fqcn);
      effective.set(ev.varName, retType);
      continue;
    }

    if (ev.kind === 'method' && ev.methodName && ev.argsText) {
      const curType = effective.get(ev.varName);
      if (!curType || curType.includes('<')) continue;
      const cls = resolveClassInfo(curType, activeBlock, allClassesByFqcn, allClassesByShort);
      if (!cls || cls.templateParams.length === 0) continue;

      const members = collectClassHierarchyMembers(cls, activeBlock, allClassesByFqcn, allClassesByShort);
      const m = members.methods.find((mm) => mm.name === ev.methodName);
      if (!m?.params) continue;

      const bindings = inferTemplatesFromArgList(
        ev.argsText,
        m.params,
        cls.templateParams,
        enclosingClass,
        activeBlock,
        effective,
        allClassesByFqcn,
        allClassesByShort
      );
      const spec = buildSpecializedType(cls.fqcn, cls.templateParams, bindings);
      if (spec) {
        effective.set(ev.varName, spec);
      }
    }
  }

  return effective;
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

export function buildImportChangeForLine(
  doc: Text,
  lineNumber: number,
  fqcn: string,
  importKind: 'class' | 'function' = 'class'
): ChangeSpec | null {
  const cleanFqcn = fqcn.replace(/^\\+/, '');
  const shortName = cleanFqcn.split('\\').pop() || cleanFqcn;
  const localSymbols = getDocSymbols(doc, 'index.php');
  const clampedLine = Math.max(1, Math.min(doc.lines, lineNumber));
  const activeBlock = findActiveNamespaceBlock(localSymbols, clampedLine);

  const targetMap = importKind === 'function' ? activeBlock.functionImports : activeBlock.imports;
  const existing = targetMap.get(shortName);
  if (existing && existing.toLowerCase() === cleanFqcn.toLowerCase()) {
    return null;
  }

  const useStatement = importKind === 'function'
    ? `use function ${cleanFqcn};`
    : `use ${cleanFqcn};`;
  let anchorLineNum: number;
  let indent: string;
  let leadingNewlines: string;
  let trailingNewline: string;

  if (activeBlock.lastUseLine !== null) {
    anchorLineNum = activeBlock.lastUseLine;
    indent = activeBlock.lastUseIndent;
    leadingNewlines = '\n';
    trailingNewline = '';
  } else if (activeBlock.bracketed) {
    anchorLineNum = activeBlock.openLine;
    indent = activeBlock.indent || '    ';
    leadingNewlines = '\n';
    const nextLineBlank =
      anchorLineNum < doc.lines && doc.line(anchorLineNum + 1).text.trim() === '';
    trailingNewline = nextLineBlank ? '' : '\n';
  } else if (activeBlock.name !== '') {
    anchorLineNum = activeBlock.openLine;
    indent = '';
    leadingNewlines = '\n\n';
    const nextLineBlank =
      anchorLineNum < doc.lines && doc.line(anchorLineNum + 1).text.trim() === '';
    trailingNewline = nextLineBlank ? '' : '\n';
  } else {
    anchorLineNum = localSymbols.declareLine ?? localSymbols.phpOpenLine;
    indent = '';
    leadingNewlines = '\n\n';
    const nextLineBlank =
      anchorLineNum < doc.lines && doc.line(anchorLineNum + 1).text.trim() === '';
    trailingNewline = nextLineBlank ? '' : '\n';
  }

  if (anchorLineNum < 1 || anchorLineNum > doc.lines) return null;
  const insertPos = doc.line(anchorLineNum).to;

  return {
    from: insertPos,
    to: insertPos,
    insert: `${leadingNewlines}${indent}${useStatement}${trailingNewline}`,
  };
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
    const {
      allClassesByFqcn,
      allClassesByShort,
      allFunctions,
      allConstants,
      allTypeAliases,
    } = mergeProjectSymbols(localSymbols, projectCtx);

    const lineObj = state.doc.lineAt(pos);
    const currentLine = lineObj.number;
    const lineBeforeCursor = lineObj.text.slice(0, pos - lineObj.from);
    const rawEnclosing = findEnclosingClass(localSymbols, currentLine);
    const enclosingClass = rawEnclosing
      ? allClassesByFqcn.get(rawEnclosing.fqcn.toLowerCase()) || rawEnclosing
      : null;
    const activeBlock = findActiveNamespaceBlock(localSymbols, currentLine);
    const activeScope = findActiveScope(localSymbols, currentLine);
    const visible = collectScopeVariables(activeScope);
    const scopeEvents = collectScopeInferenceEvents(activeScope);
    const effectiveVarTypes = applyFirstUseInference(
      visible.varTypes,
      scopeEvents,
      currentLine,
      enclosingClass,
      activeBlock,
      allClassesByFqcn,
      allClassesByShort,
      allFunctions
    );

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
          options: dedupeCompletions(options, true),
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
        for (const cls of allClassesByFqcn.values()) {
          const detail = cls.namespace || (cls.sourceFile === activeFileName ? cls.kind : cls.sourceFile);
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
      for (const cls of allClassesByFqcn.values()) {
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

      if (targetName === 'parent' && enclosingClass) {
        const parentRef = enclosingClass.parents[0];
        const parentCls = parentRef
          ? resolveClassInfo(parentRef, activeBlock, allClassesByFqcn, allClassesByShort)
          : null;
        const options: Completion[] = [
          methodCompletion('__construct', 'parent constructor', false, 4),
        ];
        if (parentCls) {
          const members = collectClassHierarchyMembers(parentCls, activeBlock, allClassesByFqcn, allClassesByShort);
          for (const m of members.methods) options.push(methodCompletion(m.name, m.detail, m.zeroArgs, 3));
          for (const sm of members.staticMethods) options.push(methodCompletion(sm.name, sm.detail, sm.zeroArgs, 3));
          for (const c of members.constants) options.push({ label: c.name, type: 'constant', detail: c.owner, boost: 2 });
        }
        return { from, options: dedupeCompletions(options, true), validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      const cls =
        targetName === 'self' || targetName === 'static'
          ? enclosingClass
          : resolveClassInfo(rawTarget, activeBlock, allClassesByFqcn, allClassesByShort);

      if (cls) {
        const members = collectClassHierarchyMembers(cls, activeBlock, allClassesByFqcn, allClassesByShort);
        const options: Completion[] = [{ label: 'class', type: 'constant', detail: 'class-string' }];
        for (const c of members.constants) options.push({ label: c.name, type: 'constant', detail: c.owner, boost: 3 });
        for (const c of members.cases) options.push({ label: c.name, type: 'enum', detail: `${c.owner} case`, boost: 3 });
        for (const m of members.staticMethods) options.push(methodCompletion(m.name, m.detail, m.zeroArgs, 3));
        for (const p of members.staticProperties) options.push({ label: `$${p.name}`, type: 'property', detail: p.detail, boost: 2 });
        return { from, options: dedupeCompletions(options, true), validFor: /^[a-zA-Z0-9_$]*$/ };
      }

      return {
        from,
        options: [{ label: 'class', type: 'constant', detail: 'class-string' }],
        validFor: /^[a-zA-Z0-9_$]*$/,
      };
    }

    const anyArrowBefore = /\??->([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor);
    if (anyArrowBefore) {
      const from = pos - anyArrowBefore[1].length;
      const chainMatch = /((?:\$[a-zA-Z_][a-zA-Z0-9_]*)(?:(?:\??->[a-zA-Z_][a-zA-Z0-9_]*(?:\([^()]*\))?)|(?:\[[^\]]*\]))*)\??->([a-zA-Z0-9_]*)$/.exec(lineBeforeCursor);
      const chainExpr = chainMatch ? chainMatch[1] : null;

      const resolvedExpr = chainExpr
        ? resolveExpressionType(
            chainExpr,
            enclosingClass,
            activeBlock,
            effectiveVarTypes,
            allClassesByFqcn,
            allClassesByShort
          )
        : null;

      const targetBase = resolvedExpr ? parseGenericTypeExpr(resolvedExpr).base : null;

      if (targetBase === 'PDO') {
        return { from, options: PDO_INSTANCE_COMPLETIONS, validFor: /^[a-zA-Z0-9_]*$/ };
      }
      if (targetBase === 'Generator') {
        return { from, options: GENERATOR_INSTANCE_COMPLETIONS, validFor: /^[a-zA-Z0-9_]*$/ };
      }

      const targetClass = targetBase
        ? resolveClassInfo(targetBase, activeBlock, allClassesByFqcn, allClassesByShort)
        : null;
      const options: Completion[] = [];

      if (targetClass) {
        const members = collectClassHierarchyMembers(targetClass, activeBlock, allClassesByFqcn, allClassesByShort);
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
      }

      if (options.length === 0) return null;
      return {
        from,
        options: dedupeCompletions(options, true),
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

      if (!explicit && wordMatch.text.length < 2) {
        return null;
      }

      const options: Completion[] = [];

      if (enclosingClass && wordMatch.text.startsWith('_')) {
        options.push(...PHP_MAGIC_METHODS);
      }

      for (const cls of allClassesByFqcn.values()) {
        const detail = cls.namespace || (cls.sourceFile === activeFileName ? cls.kind : cls.sourceFile);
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

      for (const fn of allFunctions.values()) {
        const detail = fn.namespace || (fn.sourceFile === activeFileName ? 'in file' : fn.sourceFile);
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

      for (const c of allConstants.values()) {
        const detail = c.namespace || (c.sourceFile === activeFileName ? 'const' : c.sourceFile);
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
        ...PHP_MAGIC_CONSTANTS,
        ...PHP_KEYWORDS
      );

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