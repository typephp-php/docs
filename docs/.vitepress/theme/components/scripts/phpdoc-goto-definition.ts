import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  keymap,
  type Tooltip,
} from '@codemirror/view';
import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { forEachDiagnostic } from '@codemirror/lint';

export interface DefinitionTarget {
  file: string;
  line: number;
  kind: 'class' | 'interface' | 'trait' | 'enum' | 'method' | 'property' | 'constant' | 'case' | 'function' | 'type' | 'variable';
  name: string;
  fqcn?: string;
  ownerFqcn?: string;
  signature: string;
  rawType?: string;
  docType?: string;
  inferredType?: string;
  inferredSignature?: string;
  templateParams?: string[];
  heritageSummary?: string;
  params?: Array<{ name: string; type: string | null }>;
  canNavigate?: boolean;
}

export interface GotoContextProvider {
  files?: Record<string, string>;
  activeFile?: string;
}

interface IndexedClass {
  name: string;
  fqcn: string;
  kind: 'class' | 'interface' | 'trait' | 'enum';
  file: string;
  line: number;
  signature: string;
  heritageSummary?: string;
  templateParams: string[];
  templateDecls: string[];
  parents: string[];
  traits: string[];
  members: Map<string, DefinitionTarget>;
  staticMembers: Map<string, DefinitionTarget>;
}

interface GotoInferenceEvent {
  scopeId: number;
  line: number;
  varName: string;
  kind: 'assign' | 'ctor' | 'method';
  typeExpr?: string;
  classRef?: string;
  methodName?: string;
  argsText?: string;
}

interface GotoVarScope {
  id: number;
  kind: 'global' | 'function' | 'closure' | 'arrow';
  startLine: number;
  endLine: number;
  enterDepth: number;
  parentId: number | null;
  varTypes: Map<string, string>;
  varDeclLines: Map<string, number>;
}

interface FileIndex {
  imports: Map<string, string>;
  classes: Map<string, IndexedClass>;
  classesByFqcn: Map<string, IndexedClass>;
  functions: Map<string, DefinitionTarget>;
  functionsByFqcn: Map<string, DefinitionTarget>;
  constants: Map<string, DefinitionTarget>;
  constantsByFqcn: Map<string, DefinitionTarget>;
  typeAliases: Map<string, DefinitionTarget>;
  scopes: GotoVarScope[];
  events: GotoInferenceEvent[];
  classRanges: Array<{ fqcn: string; name: string; startLine: number; endLine: number }>;
}

interface ResolvedHit {
  from: number;
  to: number;
  target: DefinitionTarget;
}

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

const SKIP_TYPE_BASES = new Set([
  'int', 'integer', 'string', 'float', 'double', 'bool', 'boolean', 'array',
  'list', 'non-empty-list', 'non-empty-array', 'iterable', 'traversable',
  'iterator', 'generator', 'object', 'mixed', 'void', 'never', 'null',
  'true', 'false', 'callable', 'closure', 'self', 'static', 'parent',
  '$this', 'positive-int', 'negative-int', 'non-negative-int', 'non-positive-int',
  'non-zero-int', 'unsigned-int', 'non-empty-string', 'numeric-string', 'array-key',
  'class-string', 'interface-string', 'trait-string', 'enum-string', 'key-of', 'value-of',
  'numeric', 'number', 'scalar', 'truthy', 'falsy', 'falsey', 'resource',
  'open-resource', 'closed-resource', 'literal-string', 'lowercase-string',
  'uppercase-string', 'non-empty-lowercase-string', 'non-empty-uppercase-string',
  'truthy-string', 'callable-string', 'covariant', 'contravariant',
]);

const fileIndexCache = new Map<string, { content: string; index: FileIndex }>();

const setHoverLinkEffect = StateEffect.define<{ from: number; to: number } | null>();
export const flashLineEffect = StateEffect.define<number | null>();

const hoverLinkDecoration = Decoration.mark({ class: 'cm-goto-link' });
const flashLineDecoration = Decoration.line({ class: 'cm-goto-flash-line' });

const hoverLinkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    if (tr.docChanged) return Decoration.none;
    for (const effect of tr.effects) {
      if (effect.is(setHoverLinkEffect)) {
        if (!effect.value) return Decoration.none;
        const { from, to } = effect.value;
        if (from >= 0 && to > from && to <= tr.state.doc.length) {
          return Decoration.set([hoverLinkDecoration.range(from, to)]);
        }
        return Decoration.none;
      }
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const flashLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    if (tr.docChanged) return Decoration.none;
    for (const effect of tr.effects) {
      if (effect.is(flashLineEffect)) {
        if (effect.value === null) return Decoration.none;
        if (effect.value >= 1 && effect.value <= tr.state.doc.lines) {
          const line = tr.state.doc.line(effect.value);
          return Decoration.set([flashLineDecoration.range(line.from)]);
        }
        return Decoration.none;
      }
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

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
    return {
      base: clean.slice(0, ltIdx).trim(),
      args: splitTopLevelCommas(clean.slice(ltIdx + 1, -1).trim()),
    };
  }
  return { base: clean, args: [] };
}

function substituteTemplates(typeExpr: string, subs: Map<string, string>): string {
  if (subs.size === 0) return typeExpr;
  return typeExpr.replace(/(?<![A-Za-z0-9_\\])([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g, (m) => subs.get(m) ?? m);
}

function unwrapArrayElemType(typeExpr: string, keyExpr?: string): string | null {
  const clean = stripNullable(typeExpr);
  if (!clean) return null;

  if (clean.endsWith('[]')) {
    return clean.slice(0, -2).trim();
  }

  const shapeMatch = /^(?:array|non-empty-array)\{([\s\S]+)\}$/.exec(clean);
  if (shapeMatch && keyExpr) {
    const litKey = /^['"]([^'"]+)['"]$/.exec(keyExpr.trim())?.[1] || keyExpr.trim();
    for (const field of splitTopLevelCommas(shapeMatch[1])) {
      const fm = /^([a-zA-Z0-9_-]+)\??\s*:\s*([\s\S]+)$/.exec(field);
      if (fm && fm[1] === litKey) return fm[2].trim();
    }
  }

  const { base, args } = parseGenericTypeExpr(clean);
  const lb = base.toLowerCase();
  if (
    lb === 'list' ||
    lb === 'non-empty-list' ||
    lb === 'array' ||
    lb === 'non-empty-array' ||
    lb === 'iterable' ||
    lb === 'traversable' ||
    lb === 'iterator' ||
    lb === 'generator'
  ) {
    if (args.length === 1) return args[0];
    if (args.length >= 2) return args[1];
  }

  return null;
}

function extractVarDocType(line: string): { typeExpr: string; varName: string | null } | null {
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
    if (vm && typeExpr) return { typeExpr, varName: `$${vm[1]}` };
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

function parseMagicProperty(line: string): { name: string; type: string; access: string } | null {
  const tagMatch = /@(?:phpstan-|psalm-)?property(?:-(read|write))?\s+(.+)/.exec(line);
  if (!tagMatch) return null;

  const access = tagMatch[1] ? `property-${tagMatch[1]}` : 'property';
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

function parseMagicMethod(line: string): { name: string; isStatic: boolean; returnType: string; params: string } | null {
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
  let found: { name: string; nameStart: number; openParen: number } | null = null;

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
          found = {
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

  if (!found) return null;

  let closeParen = -1;
  let pDepth = 0;
  for (let i = found.openParen; i < body.length; i++) {
    if (body[i] === '(') pDepth++;
    else if (body[i] === ')') {
      pDepth--;
      if (pDepth === 0) {
        closeParen = i;
        break;
      }
    }
  }

  return {
    name: found.name,
    isStatic,
    returnType: body.slice(0, found.nameStart).trim() || 'mixed',
    params: closeParen !== -1 ? body.slice(found.openParen + 1, closeParen).trim() : '',
  };
}

function parseParamListStrings(rawParamStr: string): Array<{ name: string; type: string | null }> {
  const result: Array<{ name: string; type: string | null }> = [];
  if (!rawParamStr.trim()) return result;

  for (const seg of splitTopLevelCommas(rawParamStr)) {
    const varMatch = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(seg);
    if (varMatch) {
      const typePart = seg.slice(0, varMatch.index).replace(/&\s*$/, '').replace(/\.\.\.\s*$/, '').trim();
      result.push({
        name: varMatch[1],
        type: typePart || null,
      });
    }
  }
  return result;
}

function resolveLocalTarget(rawName: string, currentNamespace: string, imports: Map<string, string>): string {
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('\\')) return trimmed.replace(/^\\+/, '');
  const parts = trimmed.split('\\');
  const imported = imports.get(parts[0]);
  if (imported) {
    return parts.length > 1 ? `${imported}\\${parts.slice(1).join('\\')}` : imported;
  }
  return currentNamespace ? `${currentNamespace}\\${trimmed}` : trimmed;
}

function resolveTypeInFile(
  rawType: string,
  currentNamespace: string,
  imports: Map<string, string>,
  templateNames: Set<string>
): string {
  const clean = stripNullable(rawType);
  if (!clean) return rawType;
  if (templateNames.has(clean)) return clean;
  if (clean.endsWith('[]')) {
    return `${resolveTypeInFile(clean.slice(0, -2), currentNamespace, imports, templateNames)}[]`;
  }
  const parsed = parseGenericTypeExpr(clean);
  const lb = parsed.base.toLowerCase();
  const isSimpleIdent = /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(parsed.base);
  const resolvedBase = !isSimpleIdent || SKIP_TYPE_BASES.has(lb)
    ? parsed.base
    : resolveLocalTarget(parsed.base, currentNamespace, imports);

  if (parsed.args.length === 0) return resolvedBase;
  const resolvedArgs = parsed.args.map((a) =>
    resolveTypeInFile(a, currentNamespace, imports, templateNames)
  );
  return `${resolvedBase}<${resolvedArgs.join(', ')}>`;
}

function extractHeritage(tail: string, currentNamespace: string, imports: Map<string, string>, out: string[]): void {
  const extMatch = /\bextends\s+([A-Za-z0-9_\\,\s]+)/.exec(tail);
  if (extMatch) {
    const beforeImpl = extMatch[1].split(/\bimplements\b/)[0] || '';
    for (const raw of beforeImpl.split(',')) {
      const token = raw.trim().split(/\s+/)[0];
      if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
        out.push(resolveLocalTarget(token, currentNamespace, imports));
      }
    }
  }

  const implMatch = /\bimplements\s+([A-Za-z0-9_\\,\s]+)/.exec(tail);
  if (implMatch) {
    for (const raw of implMatch[1].split(',')) {
      const token = raw.trim().split(/\s+/)[0];
      if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
        out.push(resolveLocalTarget(token, currentNamespace, imports));
      }
    }
  }
}

function stripNonCode(line: string, blockState: { inBlock: boolean }): string {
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

function splitGotoArgs(argsText: string): string[] {
  const result: string[] = [];
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < argsText.length; i++) {
    const ch = argsText[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '(') paren++;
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

function matchGotoTemplate(
  pattern: string,
  actualType: string,
  templateSet: Set<string>,
  bindings: Map<string, string>
): void {
  const cleanPat = stripNullable(pattern);
  const cleanAct = stripNullable(actualType);
  if (!cleanPat || !cleanAct) return;
  if (templateSet.has(cleanPat)) {
    if (!bindings.has(cleanPat)) bindings.set(cleanPat, cleanAct);
    return;
  }
  if (cleanPat.endsWith('[]')) {
    const elem = unwrapArrayElemType(cleanAct);
    if (elem) matchGotoTemplate(cleanPat.slice(0, -2), elem, templateSet, bindings);
    return;
  }
  const p = parseGenericTypeExpr(cleanPat);
  const a = parseGenericTypeExpr(cleanAct);
  if (p.args.length === 0) return;
  const pl = p.base.toLowerCase();
  const al = a.base.toLowerCase();
  if ((pl === 'array' || pl === 'non-empty-array') && p.args.length === 2 && (al === 'list' || al === 'non-empty-list') && a.args.length === 1) {
    matchGotoTemplate(p.args[0], 'int', templateSet, bindings);
    matchGotoTemplate(p.args[1], a.args[0], templateSet, bindings);
    return;
  }
  if ((pl === 'list' || pl === 'non-empty-list' || pl === 'iterable' || pl === 'traversable' || pl === 'iterator') && p.args.length === 1 && (al === 'array' || al === 'non-empty-array') && a.args.length === 2) {
    matchGotoTemplate(p.args[0], a.args[1], templateSet, bindings);
    return;
  }
  const pShort = (p.base.split('\\').pop() || p.base).toLowerCase();
  const aShort = (a.base.split('\\').pop() || a.base).toLowerCase();
  if (pl === al || pShort === aShort) {
    for (let i = 0; i < p.args.length && i < a.args.length; i++) {
      matchGotoTemplate(p.args[i], a.args[i], templateSet, bindings);
    }
  }
}

function cloneIndexedClass(cls: IndexedClass): IndexedClass {
  return {
    ...cls,
    templateParams: [...cls.templateParams],
    templateDecls: [...cls.templateDecls],
    parents: [...cls.parents],
    traits: [...cls.traits],
    members: new Map(cls.members),
    staticMembers: new Map(cls.staticMembers),
  };
}

function cloneFileIndex(idx: FileIndex): FileIndex {
  const classes = new Map<string, IndexedClass>();
  const classesByFqcn = new Map<string, IndexedClass>();
  for (const [k, cls] of idx.classesByFqcn) {
    const copy = cloneIndexedClass(cls);
    classesByFqcn.set(k, copy);
    classes.set(copy.name, copy);
  }
  return {
    imports: new Map(idx.imports),
    classes,
    classesByFqcn,
    functions: new Map(idx.functions),
    functionsByFqcn: new Map(idx.functionsByFqcn),
    constants: new Map(idx.constants),
    constantsByFqcn: new Map(idx.constantsByFqcn),
    typeAliases: new Map(idx.typeAliases),
    scopes: idx.scopes.map((s) => ({
      ...s,
      varTypes: new Map(s.varTypes),
      varDeclLines: new Map(s.varDeclLines),
    })),
    events: [...idx.events],
    classRanges: [...idx.classRanges],
  };
}

function createVarScope(
  id: number,
  kind: GotoVarScope['kind'],
  startLine: number,
  endLine: number,
  enterDepth: number,
  parentId: number | null
): GotoVarScope {
  return {
    id,
    kind,
    startLine,
    endLine,
    enterDepth,
    parentId,
    varTypes: new Map(),
    varDeclLines: new Map(),
  };
}

function buildFileIndex(file: string, content: string): FileIndex {
  const cached = fileIndexCache.get(file);
  if (cached && cached.content === content) {
    return cached.index;
  }

  const lines = content.split('\n');
  const globalScope = createVarScope(0, 'global', 1, lines.length, -1, null);
  let nextScopeId = 1;

  const index: FileIndex = {
    imports: new Map(),
    classes: new Map(),
    classesByFqcn: new Map(),
    functions: new Map(),
    functionsByFqcn: new Map(),
    constants: new Map(),
    constantsByFqcn: new Map(),
    typeAliases: new Map(),
    scopes: [globalScope],
    events: [],
    classRanges: [],
  };

  let currentNamespace = '';
  let nsImports = new Map<string, string>();
  let braceDepth = 0;
  let pendingBracketNs: { name: string; enterDepth: number } | null = null;
  let activeBracketNs: { name: string; enterDepth: number } | null = null;
  const blockState = { inBlock: false };
  let inDocblock = false;
  let pendingDocblockLines: Array<{ line: number; text: string }> = [];
  let pendingClass: { cls: IndexedClass; enterDepth: number } | null = null;
  let activeClass: { cls: IndexedClass; enterDepth: number } | null = null;
  const scopeStack: GotoVarScope[] = [globalScope];
  let pendingFnScope: GotoVarScope | null = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('/**')) {
      inDocblock = true;
      pendingDocblockLines = [];
    }

    if (inDocblock) {
      pendingDocblockLines.push({ line: lineNum, text: rawLine });

      const aliasMatch = /@(?:phpstan-|psalm-)?type\s+([A-Za-z_][A-Za-z0-9_]*)\s+(.+)/.exec(trimmed);
      if (aliasMatch) {
        const aliasName = aliasMatch[1];
        const cleanDef = aliasMatch[2].replace(/\*\/\s*$/, '').trim();
        index.typeAliases.set(aliasName, {
          file,
          line: lineNum,
          kind: 'type',
          name: aliasName,
          signature: `type ${aliasName} = ${cleanDef}`,
          docType: cleanDef,
        });
      }

      const parsedVar = extractVarDocType(rawLine);
      if (parsedVar && parsedVar.varName) {
        const curScope = scopeStack[scopeStack.length - 1];
        const resolved = resolveTypeInFile(parsedVar.typeExpr, currentNamespace, nsImports, new Set());
        curScope.varTypes.set(parsedVar.varName, resolved);
        if (!curScope.varDeclLines.has(parsedVar.varName)) {
          curScope.varDeclLines.set(parsedVar.varName, lineNum);
        }
      }

      if (trimmed.includes('*/')) {
        inDocblock = false;
      }
      stripNonCode(rawLine, blockState);
      continue;
    }

    const codeText = stripNonCode(rawLine, blockState);
    const curScope = scopeStack[scopeStack.length - 1];

    if (!activeClass && scopeStack.length === 1) {
      const nsMatch = /^\s*namespace(?:\s+([A-Za-z_][A-Za-z0-9_\\]*))?\s*([;{])?\s*$/.exec(codeText);
      if (nsMatch && !/^\s*namespace\\/.test(codeText)) {
        const nsName = (nsMatch[1] || '').replace(/^\\+/, '');
        currentNamespace = nsName;
        nsImports = new Map();
        if (nsMatch[2] !== ';') {
          pendingBracketNs = { name: nsName, enterDepth: braceDepth };
        } else {
          pendingBracketNs = null;
          activeBracketNs = null;
        }
      }

      const useMatch = /^\s*use\s+(?:(?:function|const)\s+)?\\?([A-Za-z_][A-Za-z0-9_\\]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?\s*;/.exec(codeText);
      if (useMatch) {
        const fqcn = useMatch[1];
        const shortName = useMatch[2] || fqcn.split('\\').pop() || fqcn;
        index.imports.set(shortName, fqcn);
        nsImports.set(shortName, fqcn);
      }
    }

    if (pendingClass && !codeText.trimStart().startsWith('{')) {
      extractHeritage(codeText, currentNamespace, nsImports, pendingClass.cls.parents);
    }

    const classMatch = /^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_][a-zA-Z0-9_]*)(.*)/.exec(codeText);
    if (classMatch) {
      const kind = classMatch[1] as IndexedClass['kind'];
      const name = classMatch[2];
      const tail = classMatch[3] || '';
      const fqcn = currentNamespace ? `${currentNamespace}\\${name}` : name;
      const parents: string[] = [];
      extractHeritage(tail, currentNamespace, nsImports, parents);

      const templateParams: string[] = [];
      const templateDecls: string[] = [];
      for (const entry of pendingDocblockLines) {
        const tm = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)(.*)/.exec(entry.text);
        if (tm) {
          templateParams.push(tm[1]);
          const extra = tm[2].replace(/\*\/\s*$/, '').trim();
          templateDecls.push(extra ? `${tm[1]} ${extra}` : tm[1]);
        }
      }
      const clsTmplSet = new Set(templateParams);

      const cleanSig = trimmed.replace(/\s*\{.*$/, '').trim();
      const heritageMatch = /\b(?:extends|implements)\b[\s\S]*/.exec(cleanSig);

      const cls: IndexedClass = {
        name,
        fqcn,
        kind,
        file,
        line: lineNum,
        signature: cleanSig,
        heritageSummary: heritageMatch ? heritageMatch[0].trim() : undefined,
        templateParams,
        templateDecls,
        parents,
        traits: [],
        members: new Map(),
        staticMembers: new Map(),
      };

      for (const entry of pendingDocblockLines) {
        const magicProp = parseMagicProperty(entry.text);
        if (magicProp) {
          const resolvedPropType = resolveTypeInFile(magicProp.type, currentNamespace, nsImports, clsTmplSet);
          cls.members.set(magicProp.name, {
            file,
            line: entry.line,
            kind: 'property',
            name: magicProp.name,
            ownerFqcn: fqcn,
            signature: `@${magicProp.access} ${magicProp.type} $${magicProp.name}`,
            docType: resolvedPropType,
            rawType: resolvedPropType,
          });
        }

        const magicMethod = parseMagicMethod(entry.text);
        if (magicMethod) {
          const resolvedRet = resolveTypeInFile(magicMethod.returnType, currentNamespace, nsImports, clsTmplSet);
          const parsedMagicParams = parseParamListStrings(magicMethod.params).map((p) => ({
            name: p.name,
            type: p.type ? resolveTypeInFile(p.type, currentNamespace, nsImports, clsTmplSet) : null,
          }));
          const target: DefinitionTarget = {
            file,
            line: entry.line,
            kind: 'method',
            name: magicMethod.name,
            ownerFqcn: fqcn,
            signature: `@method ${magicMethod.isStatic ? 'static ' : ''}${magicMethod.returnType} ${magicMethod.name}(${magicMethod.params})`,
            docType: resolvedRet,
            rawType: resolvedRet,
            params: parsedMagicParams,
          };
          if (magicMethod.isStatic) cls.staticMembers.set(magicMethod.name, target);
          else cls.members.set(magicMethod.name, target);
        }
      }

      index.classes.set(name, cls);
      index.classesByFqcn.set(fqcn.toLowerCase(), cls);
      pendingClass = { cls, enterDepth: braceDepth };
      pendingDocblockLines = [];
    }

    let memberDocLines: Array<{ line: number; text: string }> = [];
    if (!classMatch && trimmed !== '' && !trimmed.startsWith('#[') && pendingDocblockLines.length > 0) {
      memberDocLines = pendingDocblockLines;
      const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
      if (assignMatch) {
        for (const entry of pendingDocblockLines) {
          const unnamedVar = extractVarDocType(entry.text);
          if (unnamedVar) {
            const resolved = resolveTypeInFile(unnamedVar.typeExpr, currentNamespace, nsImports, new Set());
            curScope.varTypes.set(assignMatch[1], resolved);
            if (!curScope.varDeclLines.has(assignMatch[1])) {
              curScope.varDeclLines.set(assignMatch[1], lineNum);
            }
            index.events.push({
              scopeId: curScope.id,
              line: lineNum,
              varName: assignMatch[1],
              kind: 'assign',
              typeExpr: resolved,
            });
            break;
          }
        }
      }
      pendingDocblockLines = [];
    }

    const hostClass = activeClass?.cls || pendingClass?.cls || null;
    if (hostClass) {
      const inClassDirectBody = activeClass !== null && braceDepth === activeClass.enterDepth + 1;
      const clsTmplSet = new Set(hostClass.templateParams);

      if (inClassDirectBody) {
        const traitUseMatch = /^\s*use\s+([A-Za-z0-9_\\,\s]+)[;{]/.exec(codeText);
        if (traitUseMatch) {
          for (const raw of traitUseMatch[1].split(',')) {
            const token = raw.trim();
            if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
              hostClass.traits.push(resolveLocalTarget(token, currentNamespace, nsImports));
            }
          }
        }

        const constMatch = /\bconst\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
        if (constMatch) {
          hostClass.staticMembers.set(constMatch[1], {
            file,
            line: lineNum,
            kind: 'constant',
            name: constMatch[1],
            ownerFqcn: hostClass.fqcn,
            signature: trimmed.replace(/\s*;$/, ''),
          });
        }

        if (hostClass.kind === 'enum') {
          const caseMatch = /^\s*case\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(codeText);
          if (caseMatch) {
            hostClass.staticMembers.set(caseMatch[1], {
              file,
              line: lineNum,
              kind: 'case',
              name: caseMatch[1],
              ownerFqcn: hostClass.fqcn,
              signature: `case ${caseMatch[1]}`,
            });
          }
        }
      }

      const methodMatch = /^\s*(?:(?:public|protected|private|static|final|abstract)\s+)*function\s+&?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)/.exec(codeText);
      if (methodMatch) {
        const mName = methodMatch[1];
        const rawParamList = methodMatch[2] || '';
        const isStatic = /\bstatic\b/.test(codeText.slice(0, codeText.indexOf('function')));
        const sig = trimmed.replace(/\s*\{.*$/, '').replace(/\s*;$/, '').trim();
        const methodTmpls = new Set<string>(clsTmplSet);
        for (const entry of memberDocLines) {
          const tm = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(entry.text);
          if (tm) methodTmpls.add(tm[1]);
        }

        const docParams = new Map<string, { type: string; prio: number }>();
        let docRetType: string | undefined;
        let nativeRetType: string | undefined;

        for (const entry of memberDocLines) {
          const rm = /@(?:phpstan-|psalm-)?return\s+(.+)/.exec(entry.text);
          if (rm) {
            docRetType = resolveTypeInFile(rm[1].replace(/\*\/\s*$/, '').trim(), currentNamespace, nsImports, methodTmpls);
            continue;
          }
          const pmDoc = /@((?:phpstan-|psalm-)?)param\s+(.+)/.exec(entry.text);
          if (pmDoc) {
            const prio = pmDoc[1] === 'phpstan-' ? 3 : (pmDoc[1] === 'psalm-' ? 2 : 1);
            const pm = /^(.+?)\s+(?:&\s*)?\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(pmDoc[2].replace(/\*\/\s*$/, '').trim());
            if (pm) {
              const resolvedP = resolveTypeInFile(pm[1].trim(), currentNamespace, nsImports, methodTmpls);
              const cur = docParams.get(pm[2]);
              if (!cur || prio >= cur.prio) docParams.set(pm[2], { type: resolvedP, prio });
            }
          }
        }

        const nativeRet = /\)\s*:\s*([?\\A-Za-z0-9_|&]+)/.exec(codeText);
        if (nativeRet) {
          nativeRetType = resolveTypeInFile(nativeRet[1], currentNamespace, nsImports, methodTmpls);
        }

        const effectiveRet = docRetType ?? nativeRetType;
        const parsedParams: Array<{ name: string; type: string | null }> = [];
        for (const seg of splitTopLevelCommas(rawParamList)) {
          const sm = /(?:([?\\A-Za-z0-9_|&]+)\s+)?(?:&\s*)?\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(seg);
          if (sm) {
            const docP = docParams.get(sm[2])?.type;
            const natP = sm[1] ? resolveTypeInFile(sm[1], currentNamespace, nsImports, methodTmpls) : null;
            parsedParams.push({ name: sm[2], type: docP ?? natP });
          }
        }

        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'method',
          name: mName,
          ownerFqcn: hostClass.fqcn,
          signature: sig,
          docType: docRetType,
          rawType: effectiveRet,
          params: parsedParams,
        };
        if (isStatic) hostClass.staticMembers.set(mName, target);
        else hostClass.members.set(mName, target);
      }

      let docPropType: string | undefined;
      for (const entry of memberDocLines) {
        const parsed = extractVarDocType(entry.text);
        if (parsed) {
          docPropType = resolveTypeInFile(parsed.typeExpr, currentNamespace, nsImports, clsTmplSet);
          break;
        }
      }

      const propRegex = /\b(?:public|protected|private)\s+(?:(?:static|readonly|private\(set\)|protected\(set\))\s+)*(?:([?\\a-zA-Z0-9_|&]+)\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        const isStatic = /\bstatic\b/.test(pm[0]);
        const natPropType = pm[1] ? resolveTypeInFile(pm[1], currentNamespace, nsImports, clsTmplSet) : undefined;
        const effectiveDoc = inClassDirectBody ? docPropType : undefined;
        const rawType = effectiveDoc ?? natPropType;
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'property',
          name: pm[2],
          ownerFqcn: hostClass.fqcn,
          signature: pm[0].trim(),
          docType: effectiveDoc,
          rawType,
        };
        if (isStatic) hostClass.staticMembers.set(`$${pm[2]}`, target);
        else hostClass.members.set(pm[2], target);
      }
    } else {
      const fnMatch = /^\s*function\s+&?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/.exec(codeText);
      if (fnMatch) {
        const fnName = fnMatch[1];
        const fqcn = currentNamespace ? `${currentNamespace}\\${fnName}` : fnName;
        const sig = trimmed.replace(/\s*\{.*$/, '').trim();
        let docRet: string | undefined;
        for (const entry of memberDocLines) {
          const rm = /@(?:phpstan-|psalm-)?return\s+(.+)/.exec(entry.text);
          if (rm) {
            docRet = resolveTypeInFile(rm[1].replace(/\*\/\s*$/, '').trim(), currentNamespace, nsImports, new Set());
            break;
          }
        }
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'function',
          name: fnName,
          fqcn,
          signature: sig,
          docType: docRet,
        };
        index.functions.set(fnName, target);
        index.functionsByFqcn.set(fqcn.toLowerCase(), target);
      }

      const topConstMatch = /^\s*const\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
      if (topConstMatch) {
        const cName = topConstMatch[1];
        const fqcn = currentNamespace ? `${currentNamespace}\\${cName}` : cName;
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'constant',
          name: cName,
          fqcn,
          signature: trimmed.replace(/\s*;$/, ''),
        };
        index.constants.set(cName, target);
        index.constantsByFqcn.set(fqcn.toLowerCase(), target);
      }
    }

    const fnDeclMatch = /\bfunction\s*(?:&?\s*([a-zA-Z_][a-zA-Z0-9_]*))?\s*\(([^)]*)/.exec(codeText);
    if (fnDeclMatch) {
      const isClosure = !fnDeclMatch[1];
      const newScope = createVarScope(
        nextScopeId++,
        isClosure ? 'closure' : 'function',
        lineNum,
        lines.length,
        braceDepth,
        curScope.id
      );
      index.scopes.push(newScope);
      pendingFnScope = newScope;

      const fnTmplSet = new Set<string>(hostClass ? hostClass.templateParams : []);
      for (const entry of memberDocLines) {
        const tm = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(entry.text);
        if (tm) fnTmplSet.add(tm[1]);
      }

      const docParamPrios = new Map<string, number>();
      for (const entry of memberDocLines) {
        const pParsed = extractParamDocTag(entry.text);
        if (pParsed) {
          const curPrio = docParamPrios.get(pParsed.paramName) ?? 0;
          if (pParsed.prio >= curPrio) {
            docParamPrios.set(pParsed.paramName, pParsed.prio);
            const vKey = `$${pParsed.paramName}`;
            newScope.varTypes.set(vKey, resolveTypeInFile(pParsed.typeExpr, currentNamespace, nsImports, fnTmplSet));
            newScope.varDeclLines.set(vKey, lineNum);
          }
        }
      }

      const paramList = fnDeclMatch[2] || '';
      for (const seg of splitTopLevelCommas(paramList)) {
        const vm = /(?:([?\\A-Za-z0-9_|&]+)\s+)?(?:&\s*)?(\$[a-zA-Z_][a-zA-Z0-9_]*)/.exec(seg);
        if (vm) {
          newScope.varDeclLines.set(vm[2], lineNum);
          if (vm[1] && !newScope.varTypes.has(vm[2])) {
            newScope.varTypes.set(vm[2], resolveTypeInFile(vm[1], currentNamespace, nsImports, fnTmplSet));
          }
        }
      }
    }

    const targetScope = pendingFnScope || curScope;
    const newMatch = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)(?:\s*\(([\s\S]*)\))?/.exec(codeText);
    if (newMatch) {
      if (!targetScope.varDeclLines.has(newMatch[1])) {
        targetScope.varDeclLines.set(newMatch[1], lineNum);
      }
      const existing = targetScope.varTypes.get(newMatch[1]);
      if (!existing || !existing.includes('<')) {
        const resolvedCls = resolveLocalTarget(newMatch[2], currentNamespace, nsImports);
        targetScope.varTypes.set(newMatch[1], resolvedCls);
        index.events.push({
          scopeId: targetScope.id,
          line: lineNum,
          varName: newMatch[1],
          kind: 'ctor',
          classRef: resolvedCls,
          argsText: newMatch[3] || '',
        });
      }
    }

    const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
    if (assignMatch && !targetScope.varDeclLines.has(assignMatch[1])) {
      targetScope.varDeclLines.set(assignMatch[1], lineNum);
    }

    const methodCallLine = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\??->\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(codeText);
    if (methodCallLine) {
      index.events.push({
        scopeId: targetScope.id,
        line: lineNum,
        varName: methodCallLine[1],
        kind: 'method',
        methodName: methodCallLine[2],
        argsText: methodCallLine[3] || '',
      });
    }

    for (let i = 0; i < codeText.length; i++) {
      const ch = codeText[i];
      if (ch === ';' && pendingFnScope) {
        pendingFnScope.endLine = lineNum;
        pendingFnScope = null;
      } else if (ch === '{') {
        if (pendingBracketNs) {
          pendingBracketNs.enterDepth = braceDepth;
          activeBracketNs = pendingBracketNs;
          pendingBracketNs = null;
        } else if (pendingClass) {
          pendingClass.enterDepth = braceDepth;
          activeClass = pendingClass;
          pendingClass = null;
        }
        if (pendingFnScope) {
          pendingFnScope.enterDepth = braceDepth;
          scopeStack.push(pendingFnScope);
          pendingFnScope = null;
        }
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        while (scopeStack.length > 1 && braceDepth <= scopeStack[scopeStack.length - 1].enterDepth) {
          const closed = scopeStack.pop()!;
          closed.endLine = lineNum;
        }
        if (activeClass && braceDepth <= activeClass.enterDepth) {
          index.classRanges.push({
            fqcn: activeClass.cls.fqcn,
            name: activeClass.cls.name,
            startLine: activeClass.cls.line,
            endLine: lineNum,
          });
          activeClass = null;
        }
        if (activeBracketNs && braceDepth <= activeBracketNs.enterDepth) {
          activeBracketNs = null;
          currentNamespace = '';
          nsImports = new Map();
        }
      }
    }
  }

  if (activeClass) {
    index.classRanges.push({
      fqcn: activeClass.cls.fqcn,
      name: activeClass.cls.name,
      startLine: activeClass.cls.line,
      endLine: lines.length,
    });
  }

  fileIndexCache.set(file, { content, index });
  return index;
}

function collectProjectIndexes(
  view: EditorView,
  getProjectContext?: () => GotoContextProvider
): { activeFile: string; activeIndex: FileIndex; allIndexes: FileIndex[] } {
  const ctx = getProjectContext ? getProjectContext() : undefined;
  const activeFile = ctx?.activeFile || 'index.php';
  const liveText = view.state.doc.toString();
  const activeIndex = cloneFileIndex(buildFileIndex(activeFile, liveText));
  const allIndexes: FileIndex[] = [activeIndex];
  const stubIndexes: FileIndex[] = [];

  if (ctx?.files) {
    for (const [fileName, content] of Object.entries(ctx.files)) {
      if (fileName === activeFile || !content) continue;
      if (fileName.endsWith('.stub') || fileName.endsWith('.stub.php')) {
        stubIndexes.push(buildFileIndex(fileName, content));
      } else {
        allIndexes.push(cloneFileIndex(buildFileIndex(fileName, content)));
      }
    }
  }

  for (const stubIdx of stubIndexes) {
    for (const [aliasName, aliasTarget] of stubIdx.typeAliases) {
      if (!activeIndex.typeAliases.has(aliasName)) {
        activeIndex.typeAliases.set(aliasName, aliasTarget);
      }
    }

    for (const [fqcnKey, stubCls] of stubIdx.classesByFqcn) {
      for (const idx of allIndexes) {
        const realCls = idx.classesByFqcn.get(fqcnKey);
        if (realCls) {
          if (stubCls.templateParams.length > 0 && realCls.templateParams.length === 0) {
            realCls.templateParams = [...stubCls.templateParams];
            realCls.templateDecls = [...stubCls.templateDecls];
          }
          for (const [mName, mTarget] of stubCls.members) {
            realCls.members.set(mName, mTarget);
          }
          for (const [smName, smTarget] of stubCls.staticMembers) {
            realCls.staticMembers.set(smName, smTarget);
          }
          for (const p of stubCls.parents) {
            if (!realCls.parents.includes(p)) realCls.parents.push(p);
          }
        }
      }
    }
  }

  return { activeFile, activeIndex, allIndexes };
}

function findClassByName(
  shortOrFqcn: string,
  activeIndex: FileIndex,
  allIndexes: FileIndex[]
): IndexedClass | null {
  const cleaned = shortOrFqcn.replace(/^\\+/, '');
  const lower = cleaned.toLowerCase();

  for (const idx of allIndexes) {
    const byFqcn = idx.classesByFqcn.get(lower);
    if (byFqcn) return byFqcn;
  }

  const importedFqcn = activeIndex.imports.get(cleaned);
  if (importedFqcn) {
    const impLower = importedFqcn.toLowerCase();
    for (const idx of allIndexes) {
      const byImp = idx.classesByFqcn.get(impLower);
      if (byImp) return byImp;
    }
  }

  const short = cleaned.split('\\').pop() || cleaned;
  for (const idx of allIndexes) {
    const byShort = idx.classes.get(short);
    if (byShort) return byShort;
  }

  return null;
}

function findMemberInHierarchy(
  startCls: IndexedClass,
  memberName: string,
  isStatic: boolean,
  activeIndex: FileIndex,
  allIndexes: FileIndex[]
): DefinitionTarget | null {
  const visited = new Set<string>();
  const queue: IndexedClass[] = [startCls];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    if (visited.has(cls.fqcn)) continue;
    visited.add(cls.fqcn);

    const map = isStatic ? cls.staticMembers : cls.members;
    const hit = map.get(memberName);
    if (hit) return hit;

    for (const parentRef of [...cls.parents, ...cls.traits]) {
      const parentCls = findClassByName(parentRef, activeIndex, allIndexes);
      if (parentCls && !visited.has(parentCls.fqcn)) {
        queue.push(parentCls);
      }
    }
  }

  return null;
}

function findActiveVarScope(activeIndex: FileIndex, lineNumber: number): GotoVarScope {
  let best = activeIndex.scopes[0];
  let bestSpan = Infinity;
  for (const s of activeIndex.scopes) {
    if (lineNumber >= s.startLine && lineNumber <= s.endLine) {
      const span = s.endLine - s.startLine;
      if (span <= bestSpan) {
        best = s;
        bestSpan = span;
      }
    }
  }
  return best;
}

function resolveGotoSimpleArg(
  rawArg: string,
  lineNumber: number,
  activeIndex: FileIndex,
  allIndexes: FileIndex[],
  effectiveVars: Map<string, string>
): string | null {
  const expr = rawArg.trim();
  if (!expr) return null;
  if ((expr.startsWith("'") && expr.endsWith("'")) || (expr.startsWith('"') && expr.endsWith('"'))) return 'string';
  if (/^-?\d+$/.test(expr)) return 'int';
  if (/^-?\d+\.\d+$/.test(expr)) return 'float';
  if (expr === 'true' || expr === 'false') return 'bool';

  const newMatch = /^new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)(?:\s*\(([\s\S]*)\))?$/.exec(expr);
  if (newMatch) {
    const cls = findClassByName(newMatch[1], activeIndex, allIndexes);
    if (!cls) return newMatch[1];
    if (cls.templateParams.length > 0 && newMatch[2]) {
      const ctor = findMemberInHierarchy(cls, '__construct', false, activeIndex, allIndexes);
      if (ctor?.params) {
        const bindings = inferGotoTemplates(newMatch[2], ctor.params, cls.templateParams, lineNumber, activeIndex, allIndexes, effectiveVars);
        let lastIdx = -1;
        for (let i = 0; i < cls.templateParams.length; i++) {
          if (bindings.has(cls.templateParams[i])) lastIdx = i;
        }
        if (lastIdx >= 0) {
          const args: string[] = [];
          for (let i = 0; i <= lastIdx; i++) args.push(bindings.get(cls.templateParams[i]) || 'mixed');
          return `${cls.fqcn}<${args.join(', ')}>`;
        }
      }
    }
    return cls.fqcn;
  }

  if (expr.startsWith('[') && expr.endsWith(']')) {
    const items = splitGotoArgs(expr.slice(1, -1));
    const types: string[] = [];
    let isMap = false;
    for (const it of items) {
      const kv = /^['"][^'"]+['"]\s*=>\s*([\s\S]+)$/.exec(it);
      if (kv) isMap = true;
      const vt = resolveGotoSimpleArg(kv ? kv[1] : it, lineNumber, activeIndex, allIndexes, effectiveVars);
      if (vt && !types.includes(vt)) types.push(vt);
    }
    if (types.length === 1) return isMap ? `array<string, ${types[0]}>` : `list<${types[0]}>`;
    return 'array';
  }

  if (expr.startsWith('$')) {
    const typeVal = effectiveVars.get(expr);
    if (typeVal) return typeVal;
  }

  return null;
}

function inferGotoTemplates(
  argsText: string,
  methodParams: Array<{ name: string; type: string | null }>,
  templateParams: string[],
  lineNumber: number,
  activeIndex: FileIndex,
  allIndexes: FileIndex[],
  effectiveVars: Map<string, string>
): Map<string, string> {
  const bindings = new Map<string, string>();
  if (!argsText.trim() || methodParams.length === 0 || templateParams.length === 0) return bindings;
  const templateSet = new Set(templateParams);
  const byName = new Map<string, string | null>();
  for (const mp of methodParams) byName.set(mp.name, mp.type);

  const rawArgs = splitGotoArgs(argsText);
  for (let pos = 0; pos < rawArgs.length; pos++) {
    let raw = rawArgs[pos];
    let paramType: string | null = null;
    const nm = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([\s\S]+)$/.exec(raw);
    if (nm) {
      paramType = byName.get(nm[1]) ?? null;
      raw = nm[2];
    } else if (pos < methodParams.length) {
      paramType = methodParams[pos].type;
    }
    if (!paramType) continue;
    const actualType = resolveGotoSimpleArg(raw, lineNumber, activeIndex, allIndexes, effectiveVars);
    if (actualType) matchGotoTemplate(paramType, actualType, templateSet, bindings);
  }
  return bindings;
}

function computeGotoEffectiveVarTypes(
  lineNumber: number,
  activeIndex: FileIndex,
  allIndexes: FileIndex[],
  includeSelfLineAssign = false
): { scope: GotoVarScope; varTypes: Map<string, string> } {
  const scope = findActiveVarScope(activeIndex, lineNumber);
  const effective = new Map<string, string>();
  const allowedScopes = new Set<number>([scope.id]);

  let cur: GotoVarScope | undefined = scope;
  const chain: GotoVarScope[] = [scope];
  while (cur && cur.kind === 'arrow' && cur.parentId !== null) {
    const parent = activeIndex.scopes.find((s) => s.id === cur!.parentId);
    if (!parent) break;
    chain.push(parent);
    allowedScopes.add(parent.id);
    cur = parent;
  }

  for (let i = chain.length - 1; i >= 0; i--) {
    for (const [k, v] of chain[i].varTypes) {
      effective.set(k, v);
    }
  }

  for (const ev of activeIndex.events) {
    if (!allowedScopes.has(ev.scopeId)) continue;
    const isBefore = ev.line < lineNumber;
    const isSameAssign = includeSelfLineAssign && ev.line === lineNumber && (ev.kind === 'ctor' || ev.kind === 'assign');
    if (!isBefore && !isSameAssign) continue;

    if (ev.kind === 'assign' && ev.typeExpr) {
      effective.set(ev.varName, ev.typeExpr);
      continue;
    }

    if (ev.kind === 'ctor' && ev.classRef) {
      const existing = effective.get(ev.varName);
      if (existing && existing.includes('<')) continue;
      const cls = findClassByName(ev.classRef, activeIndex, allIndexes);
      if (!cls) continue;
      if (cls.templateParams.length > 0 && ev.argsText) {
        const ctor = findMemberInHierarchy(cls, '__construct', false, activeIndex, allIndexes);
        if (ctor?.params) {
          const bindings = inferGotoTemplates(ev.argsText, ctor.params, cls.templateParams, ev.line, activeIndex, allIndexes, effective);
          let lastIdx = -1;
          for (let i = 0; i < cls.templateParams.length; i++) {
            if (bindings.has(cls.templateParams[i])) lastIdx = i;
          }
          if (lastIdx >= 0) {
            const args: string[] = [];
            for (let i = 0; i <= lastIdx; i++) args.push(bindings.get(cls.templateParams[i]) || 'mixed');
            effective.set(ev.varName, `${cls.fqcn}<${args.join(', ')}>`);
            continue;
          }
        }
      }
      effective.set(ev.varName, cls.fqcn);
      continue;
    }

    if (ev.kind === 'method' && ev.methodName && ev.argsText) {
      const curType = effective.get(ev.varName);
      if (!curType || curType.includes('<')) continue;
      const cls = findClassByName(curType, activeIndex, allIndexes);
      if (!cls || cls.templateParams.length === 0) continue;
      const method = findMemberInHierarchy(cls, ev.methodName, false, activeIndex, allIndexes);
      if (!method?.params) continue;
      const bindings = inferGotoTemplates(ev.argsText, method.params, cls.templateParams, ev.line, activeIndex, allIndexes, effective);
      let lastIdx = -1;
      for (let i = 0; i < cls.templateParams.length; i++) {
        if (bindings.has(cls.templateParams[i])) lastIdx = i;
      }
      if (lastIdx >= 0) {
        const args: string[] = [];
        for (let i = 0; i <= lastIdx; i++) args.push(bindings.get(cls.templateParams[i]) || 'mixed');
        effective.set(ev.varName, `${cls.fqcn}<${args.join(', ')}>`);
      }
    }
  }

  return { scope, varTypes: effective };
}

function resolveGotoChainType(
  chainExpr: string,
  lineNumber: number,
  activeIndex: FileIndex,
  allIndexes: FileIndex[]
): string | null {
  const rootMatch = /^(\$[A-Za-z_][A-Za-z0-9_]*)/.exec(chainExpr);
  if (!rootMatch) return null;

  const rootVar = rootMatch[1];
  let currentType: string | null = null;
  const { varTypes } = computeGotoEffectiveVarTypes(lineNumber, activeIndex, allIndexes, true);

  if (rootVar === '$this') {
    const enc = activeIndex.classRanges.find((r) => lineNumber >= r.startLine && lineNumber <= r.endLine);
    currentType = enc ? enc.fqcn : null;
  } else {
    currentType = varTypes.get(rootVar) || null;
  }

  if (!currentType) return null;

  let rest = chainExpr.slice(rootVar.length);

  while (rest.length > 0 && currentType) {
    const bracketStep = /^\[([^\]]*)\]/.exec(rest);
    if (bracketStep) {
      currentType = unwrapArrayElemType(currentType, bracketStep[1]);
      rest = rest.slice(bracketStep[0].length);
      continue;
    }

    const memberStep = /^\??->([A-Za-z_][A-Za-z0-9_]*)(\([^()]*\))?/.exec(rest);
    if (memberStep) {
      const memberName = memberStep[1];
      const { base, args } = parseGenericTypeExpr(currentType);
      const cls = findClassByName(base, activeIndex, allIndexes);
      if (!cls) return null;

      const subs = new Map<string, string>();
      for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
        subs.set(cls.templateParams[i], args[i]);
      }

      const member = findMemberInHierarchy(cls, memberName, false, activeIndex, allIndexes);
      if (!member?.rawType) return null;

      if (member.rawType === 'self' || member.rawType === 'static' || member.rawType === '$this') {
        currentType = currentType;
      } else {
        currentType = substituteTemplates(member.rawType, subs);
      }
      rest = rest.slice(memberStep[0].length);
      continue;
    }

    break;
  }

  return currentType;
}

function buildTemplateSubMap(cls: IndexedClass, resolvedType: string): Map<string, string> {
  const { args } = parseGenericTypeExpr(resolvedType);
  const subs = new Map<string, string>();
  for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
    subs.set(cls.templateParams[i], args[i]);
  }
  return subs;
}

function enrichMemberTarget(
  member: DefinitionTarget,
  cls: IndexedClass,
  subs: Map<string, string>
): DefinitionTarget {
  const enriched: DefinitionTarget = {
    ...member,
    ownerFqcn: member.ownerFqcn || cls.fqcn,
  };

  if (member.kind === 'property') {
    const baseType = member.docType || member.rawType;
    if (baseType && subs.size > 0) {
      const resolved = substituteTemplates(baseType, subs);
      if (resolved !== baseType) {
        enriched.inferredType = resolved;
      }
    }
  } else if (member.kind === 'method') {
    if (subs.size > 0) {
      const paramsText = (member.params || [])
        .map((p) => {
          const t = p.type ? substituteTemplates(p.type, subs) : 'mixed';
          return `${t} $${p.name}`;
        })
        .join(', ');
      const retText = member.rawType ? substituteTemplates(member.rawType, subs) : 'mixed';
      const baseParams = (member.params || [])
        .map((p) => `${p.type || 'mixed'} $${p.name}`)
        .join(', ');
      const baseRet = member.rawType || 'mixed';
      if (paramsText !== baseParams || retText !== baseRet) {
        enriched.inferredSignature = `(${paramsText}): ${retText}`;
      }
    } else if (member.docType) {
      enriched.docType = member.docType;
    }
  }

  return enriched;
}

function buildClassDefinitionTarget(cls: IndexedClass): DefinitionTarget {
  const headerName = cls.templateDecls.length > 0
    ? `${cls.fqcn}<${cls.templateDecls.join(', ')}>`
    : cls.fqcn;

  return {
    file: cls.file,
    line: cls.line,
    kind: cls.kind,
    name: cls.name,
    fqcn: cls.fqcn,
    signature: headerName,
    docType: cls.heritageSummary,
    templateParams: cls.templateParams,
  };
}

function resolveSymbolAtPos(
  view: EditorView,
  pos: number,
  getProjectContext?: () => GotoContextProvider,
  forNavigation = false
): ResolvedHit | null {
  if (pos < 0 || pos > view.state.doc.length) return null;

  const line = view.state.doc.lineAt(pos);
  const col = pos - line.from;
  const text = line.text;

  const isIdentChar = (c: string) => /[A-Za-z0-9_]/.test(c);
  if (col > text.length) return null;

  let start = col;
  if (start > 0 && !isIdentChar(text[start] || '') && isIdentChar(text[start - 1])) {
    start--;
  }
  if (!isIdentChar(text[start] || '')) return null;

  while (start > 0 && isIdentChar(text[start - 1])) start--;
  let end = col;
  while (end < text.length && isIdentChar(text[end])) end++;

  const word = text.slice(start, end);
  if (!word) return null;

  const { activeFile, activeIndex, allIndexes } = collectProjectIndexes(view, getProjectContext);
  const from = line.from + start;
  const to = line.from + end;

  const finalizeHit = (target: DefinitionTarget | null, allowSameLineHover = false): ResolvedHit | null => {
    if (!target) return null;
    const isSameLocation = target.file === activeFile && target.line === line.number;
    const canNav = !isSameLocation;
    if (forNavigation && !canNav) return null;
    if (!allowSameLineHover && isSameLocation) return null;
    return {
      from,
      to,
      target: {
        ...target,
        canNavigate: canNav,
      },
    };
  };

  const beforeWord = text.slice(0, start);

  if (beforeWord.endsWith('$')) {
    const varName = `$${word}`;
    if (varName === '$this') {
      const enc = activeIndex.classRanges.find((r) => line.number >= r.startLine && line.number <= r.endLine);
      if (enc) {
        const cls = activeIndex.classesByFqcn.get(enc.fqcn.toLowerCase());
        if (cls) {
          return finalizeHit({
            file: cls.file,
            line: cls.line,
            kind: 'variable',
            name: '$this',
            signature: '$this',
            inferredType: cls.templateParams.length > 0
              ? `${cls.fqcn}<${cls.templateParams.join(', ')}>`
              : cls.fqcn,
          }, true);
        }
      }
      return null;
    }

    const { scope, varTypes } = computeGotoEffectiveVarTypes(line.number, activeIndex, allIndexes, true);
    const declLine = scope.varDeclLines.get(varName);
    const resolvedType = varTypes.get(varName);
    if (!resolvedType && declLine === undefined) return null;

    let displayType = resolvedType || 'mixed';
    if (resolvedType && !resolvedType.includes('<')) {
      const cls = findClassByName(resolvedType, activeIndex, allIndexes);
      if (cls && cls.templateParams.length > 0) {
        displayType = `${cls.fqcn} (unbound generic)`;
      } else if (cls) {
        displayType = cls.fqcn;
      }
    }

    const hit = finalizeHit({
      file: activeFile,
      line: declLine ?? line.number,
      kind: 'variable',
      name: varName,
      signature: varName,
      inferredType: displayType,
    }, true);

    if (hit) {
      hit.from = from - 1;
    }
    return hit;
  }

  const useLineMatch = /^\s*use\s+(function\s+|const\s+)?\\?([A-Za-z0-9_\\]+)/.exec(text);
  if (useLineMatch) {
    const fqcn = useLineMatch[2];
    const fqcnStart = text.indexOf(fqcn);
    const fqcnEnd = fqcnStart + fqcn.length;
    if (col >= fqcnStart && col <= fqcnEnd) {
      const lower = fqcn.toLowerCase();
      if (useLineMatch[1]?.startsWith('function')) {
        for (const idx of allIndexes) {
          const hit = idx.functionsByFqcn.get(lower);
          if (hit) {
            return { from: line.from + fqcnStart, to: line.from + fqcnEnd, target: { ...hit, canNavigate: true } };
          }
        }
      } else if (useLineMatch[1]?.startsWith('const')) {
        for (const idx of allIndexes) {
          const hit = idx.constantsByFqcn.get(lower);
          if (hit) {
            return { from: line.from + fqcnStart, to: line.from + fqcnEnd, target: { ...hit, canNavigate: true } };
          }
        }
      } else {
        const cls = findClassByName(fqcn, activeIndex, allIndexes);
        if (cls) {
          return finalizeHit(buildClassDefinitionTarget(cls));
        }
      }
    }
  }

  const staticBefore = /([A-Za-z_\\][A-Za-z0-9_\\]*)::\s*\$?$/.exec(beforeWord);
  if (staticBefore) {
    if (word === 'class') return null;
    const targetName = staticBefore[1];
    let cls: IndexedClass | null = null;
    if (targetName === 'self' || targetName === 'static') {
      const enc = activeIndex.classRanges.find((r) => line.number >= r.startLine && line.number <= r.endLine);
      if (enc) cls = activeIndex.classesByFqcn.get(enc.fqcn.toLowerCase()) || null;
    } else if (targetName === 'parent') {
      const enc = activeIndex.classRanges.find((r) => line.number >= r.startLine && line.number <= r.endLine);
      const curCls = enc ? activeIndex.classesByFqcn.get(enc.fqcn.toLowerCase()) || null : null;
      if (curCls?.parents[0]) cls = findClassByName(curCls.parents[0], activeIndex, allIndexes);
    } else {
      cls = findClassByName(targetName, activeIndex, allIndexes);
    }

    if (!cls) return null;
    const lookupKey = beforeWord.endsWith('$') ? `$${word}` : word;
    const member =
      findMemberInHierarchy(cls, lookupKey, true, activeIndex, allIndexes) ||
      (targetName === 'parent'
        ? findMemberInHierarchy(cls, word, false, activeIndex, allIndexes)
        : null);
    if (!member) return null;
    return finalizeHit(enrichMemberTarget(member, cls, new Map()));
  }

  const arrowBefore = /(\$[A-Za-z_][A-Za-z0-9_]*(?:(?:\??->[A-Za-z_][A-Za-z0-9_]*(?:\([^()]*\))?)|(?:\[[^\]]*\]))*)\??->\s*$/.exec(beforeWord);
  if (arrowBefore) {
    const resolvedType = resolveGotoChainType(arrowBefore[1], line.number, activeIndex, allIndexes);
    if (!resolvedType) return null;
    const { base } = parseGenericTypeExpr(resolvedType);
    const cls = findClassByName(base, activeIndex, allIndexes);
    if (!cls) return null;
    const member = findMemberInHierarchy(cls, word, false, activeIndex, allIndexes);
    if (!member) return null;
    const subs = buildTemplateSubMap(cls, resolvedType);
    return finalizeHit(enrichMemberTarget(member, cls, subs));
  }

  if (/\??->\s*$/.test(beforeWord)) {
    return null;
  }

  for (const idx of allIndexes) {
    const alias = idx.typeAliases.get(word);
    if (alias) return finalizeHit(alias);
  }

  const cls = findClassByName(word, activeIndex, allIndexes);
  if (cls) {
    return finalizeHit(buildClassDefinitionTarget(cls));
  }

  const importedFn = activeIndex.imports.get(word);
  if (importedFn) {
    for (const idx of allIndexes) {
      const hit = idx.functionsByFqcn.get(importedFn.toLowerCase());
      if (hit) return finalizeHit(hit);
    }
  }

  for (const idx of allIndexes) {
    const fn = idx.functions.get(word);
    if (fn) return finalizeHit(fn);
  }

  for (const idx of allIndexes) {
    const c = idx.constants.get(word);
    if (c) return finalizeHit(c);
  }

  return null;
}

export function createPhpdocGotoDefinition(
  getProjectContext: () => GotoContextProvider,
  onNavigate: (target: DefinitionTarget) => void
): Extension {
  const modLabel = isMacPlatform() ? '⌘+Click' : 'Ctrl+Click';

  const tooltipExt = hoverTooltip(
    (view, pos): Tooltip | null => {
      let hasDiagnosticAtPos = false;
      forEachDiagnostic(view.state, (_d, from, to) => {
        if (pos >= from && pos <= to) {
          hasDiagnosticAtPos = true;
        }
      });
      if (hasDiagnosticAtPos) return null;

      const hit = resolveSymbolAtPos(view, pos, getProjectContext, false);
      if (!hit) return null;

      const target = hit.target;

      return {
        pos: hit.from,
        end: hit.to,
        above: true,
        create() {
          const dom = document.createElement('div');
          dom.className = 'cm-goto-tooltip';

          const top = document.createElement('div');
          top.className = 'cm-goto-tooltip-top';

          const badge = document.createElement('span');
          badge.className = `cm-goto-kind kind-${target.kind}`;
          badge.textContent = target.kind === 'variable' ? 'var' : target.kind;

          const titleEl = document.createElement('code');
          titleEl.className = 'cm-goto-sig';

          if (target.kind === 'property' && target.ownerFqcn) {
            titleEl.textContent = `${target.ownerFqcn}::$${target.name}`;
          } else if (target.kind === 'method' && target.ownerFqcn) {
            titleEl.textContent = `${target.ownerFqcn}::${target.name}()`;
          } else if (target.kind === 'constant' && target.ownerFqcn) {
            titleEl.textContent = `${target.ownerFqcn}::${target.name}`;
          } else if (target.kind === 'case' && target.ownerFqcn) {
            titleEl.textContent = `${target.ownerFqcn}::${target.name}`;
          } else if (target.kind === 'function' && target.fqcn) {
            titleEl.textContent = `${target.fqcn}()`;
          } else {
            titleEl.textContent = target.signature;
          }

          top.appendChild(badge);
          top.appendChild(titleEl);
          dom.appendChild(top);

          const hasDecl =
            (target.kind === 'property' && target.signature) ||
            (target.kind === 'method' && target.signature) ||
            (target.kind === 'function' && target.signature) ||
            Boolean(target.docType);

          if (hasDecl) {
            const declRow = document.createElement('div');
            declRow.className = 'cm-goto-decl';

            const parts: string[] = [];
            if (target.kind === 'property' || target.kind === 'method' || target.kind === 'function') {
              parts.push(target.signature);
            }
            if (target.docType) {
              if (target.kind === 'property') {
                if (!target.signature.startsWith('@')) {
                  parts.push(`@var ${target.docType}`);
                }
              } else if (target.kind === 'method' || target.kind === 'function') {
                parts.push(`@return ${target.docType}`);
              } else {
                parts.push(target.docType);
              }
            }

            const declCode = document.createElement('code');
            declCode.textContent = parts.join(' · ');
            declRow.appendChild(declCode);
            dom.appendChild(declRow);
          }

          if (target.inferredType || target.inferredSignature) {
            const infRow = document.createElement('div');
            infRow.className = 'cm-goto-inferred';

            const infBadge = document.createElement('span');
            infBadge.className = 'cm-goto-inferred-badge';
            infBadge.textContent = target.kind === 'variable' ? 'Type' : 'Inferred';

            const infCode = document.createElement('code');
            infCode.className = 'cm-goto-inferred-code';
            infCode.textContent = target.inferredType || target.inferredSignature || '';

            infRow.appendChild(infBadge);
            infRow.appendChild(infCode);
            dom.appendChild(infRow);
          }

          const bottom = document.createElement('div');
          bottom.className = 'cm-goto-tooltip-bottom';

          if (target.canNavigate !== false) {
            const locBtn = document.createElement('button');
            locBtn.type = 'button';
            locBtn.className = 'cm-goto-loc';
            locBtn.textContent = `${target.file}:${target.line} ↗`;
            locBtn.addEventListener('pointerdown', (e) => {
              e.preventDefault();
              e.stopPropagation();
              onNavigate(target);
            });

            const hint = document.createElement('span');
            hint.className = 'cm-goto-hint';
            hint.textContent = `${modLabel} to open`;

            bottom.appendChild(locBtn);
            bottom.appendChild(hint);
          } else {
            const selfLoc = document.createElement('span');
            selfLoc.className = 'cm-goto-hint';
            selfLoc.textContent = `Declared at ${target.file}:${target.line}`;
            bottom.appendChild(selfLoc);
          }

          dom.appendChild(bottom);

          return { dom };
        },
      };
    },
    { hoverTime: 300 }
  );

  const eventHandlers = EditorView.domEventHandlers({
    mousemove(event, view) {
      if (!(event.ctrlKey || event.metaKey)) {
        if (view.state.field(hoverLinkField, false)?.size) {
          view.dispatch({ effects: setHoverLinkEffect.of(null) });
        }
        return false;
      }

      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null) {
        view.dispatch({ effects: setHoverLinkEffect.of(null) });
        return false;
      }

      const hit = resolveSymbolAtPos(view, pos, getProjectContext, true);
      if (hit) {
        view.dispatch({ effects: setHoverLinkEffect.of({ from: hit.from, to: hit.to }) });
      } else if (view.state.field(hoverLinkField, false)?.size) {
        view.dispatch({ effects: setHoverLinkEffect.of(null) });
      }
      return false;
    },

    mousedown(event, view) {
      if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) {
        return false;
      }

      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null) return false;

      const hit = resolveSymbolAtPos(view, pos, getProjectContext, true);
      if (!hit) return false;

      event.preventDefault();
      view.dispatch({ effects: setHoverLinkEffect.of(null) });
      onNavigate(hit.target);
      return true;
    },

    mouseleave(_event, view) {
      if (view.state.field(hoverLinkField, false)?.size) {
        view.dispatch({ effects: setHoverLinkEffect.of(null) });
      }
      return false;
    },

    keyup(event, view) {
      if (event.key === 'Control' || event.key === 'Meta') {
        if (view.state.field(hoverLinkField, false)?.size) {
          view.dispatch({ effects: setHoverLinkEffect.of(null) });
        }
      }
      return false;
    },
  });

  const f12Keymap = Prec.high(
    keymap.of([
      {
        key: 'F12',
        run(view) {
          const hit = resolveSymbolAtPos(view, view.state.selection.main.head, getProjectContext, true);
          if (!hit) return false;
          onNavigate(hit.target);
          return true;
        },
      },
    ])
  );

  return [hoverLinkField, flashLineField, tooltipExt, eventHandlers, f12Keymap];
}
