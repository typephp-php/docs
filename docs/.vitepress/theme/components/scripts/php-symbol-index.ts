import { Text, type ChangeSpec } from '@codemirror/state';
import {
  SKIP_TYPE_BASES,
  buildSpecializedType,
  extractInlineVarType,
  extractParamDocTag,
  formatMagicMethodDetail,
  formatMagicPropDetail,
  hashContent,
  matchTemplatePattern,
  parseGenericTypeExpr,
  parseMagicMethodLine,
  parseMagicPropertyLine,
  parseParamListStrings,
  splitCallArgs,
  splitTopLevelCommas,
  stripLineNonCode,
  stripNullable,
  substituteTemplates,
  unwrapArrayElementType,
} from './php-type-algebra';

export interface MemberParam {
  name: string;
  type: string | null;
}

export interface IndexedMethod {
  name: string;
  file: string;
  line: number;
  ownerFqcn: string;
  isStatic: boolean;
  signature: string;
  detail: string;
  zeroArgs: boolean;
  returnType?: string;
  docType?: string;
  params?: MemberParam[];
  templateParams?: string[];
}

export interface IndexedProperty {
  name: string;
  file: string;
  line: number;
  ownerFqcn: string;
  isStatic: boolean;
  signature: string;
  detail: string;
  rawType?: string;
  docType?: string;
}

export interface IndexedClassConst {
  name: string;
  file: string;
  line: number;
  ownerFqcn: string;
  kind: 'constant' | 'case';
  signature: string;
}

export interface IndexedClass {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  line: number;
  startLine: number;
  endLine: number;
  enterBraceDepth: number;
  kind: 'class' | 'interface' | 'trait' | 'enum';
  signature: string;
  heritageSummary?: string;
  templateParams: string[];
  templateDecls: string[];
  parents: string[];
  traits: string[];
  methods: Map<string, IndexedMethod>;
  staticMethods: Map<string, IndexedMethod>;
  properties: Map<string, IndexedProperty>;
  staticProperties: Map<string, IndexedProperty>;
  constants: Map<string, IndexedClassConst>;
  cases: Map<string, IndexedClassConst>;
  isBuiltin?: boolean;
}

export interface IndexedFunction {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  line: number;
  signature: string;
  returnType?: string;
  docType?: string;
  params?: MemberParam[];
  zeroArgs: boolean;
}

export interface IndexedConstant {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  line: number;
  signature: string;
}

export interface IndexedTypeAlias {
  name: string;
  sourceFile: string;
  line: number;
  signature: string;
  docType: string;
  ownerFqcn?: string;
}

export interface NamespaceBlock {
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

export interface InferenceEvent {
  line: number;
  varName: string;
  kind: 'assign' | 'ctor' | 'method' | 'staticCall' | 'expr' | 'foreachElem';
  typeExpr?: string;
  classRef?: string;
  methodName?: string;
  argsText?: string;
  sourceExpr?: string;
}

export interface VariableScope {
  kind: 'global' | 'function' | 'closure' | 'arrow';
  startLine: number;
  endLine: number;
  enterBraceDepth: number;
  parent: VariableScope | null;
  variables: Set<string>;
  varCounts: Map<string, number>;
  varTypes: Map<string, string>;
  varDeclLines: Map<string, number>;
  events: InferenceEvent[];
}

export interface FileSymbolIndex {
  phpOpenLine: number;
  declareLine: number | null;
  namespaceBlocks: NamespaceBlock[];
  classes: Map<string, IndexedClass>;
  classesByFqcn: Map<string, IndexedClass>;
  functions: Map<string, IndexedFunction>;
  functionsByShort: Map<string, IndexedFunction>;
  constants: Map<string, IndexedConstant>;
  constantsByShort: Map<string, IndexedConstant>;
  typeAliases: Map<string, IndexedTypeAlias>;
  scopes: VariableScope[];
  globalScope: VariableScope;
  templates: Set<string>;
}

export interface WasmSerializedMethod {
  name: string;
  file: string;
  line: number;
  isStatic: boolean;
  signature: string;
  zeroArgs: boolean;
  returnType?: string | null;
  docType?: string | null;
  params?: MemberParam[];
  templateParams?: string[];
}

export interface WasmSerializedProperty {
  name: string;
  file: string;
  line: number;
  isStatic: boolean;
  signature: string;
  rawType?: string | null;
  docType?: string | null;
}

export interface WasmSerializedConst {
  name: string;
  file: string;
  line: number;
  kind: 'constant' | 'case';
  signature: string;
}

export interface WasmSerializedClass {
  name: string;
  fqcn: string;
  namespace: string;
  file: string;
  line: number;
  kind: 'class' | 'interface' | 'trait' | 'enum';
  signature: string;
  heritageSummary?: string | null;
  templateParams: string[];
  templateDecls: string[];
  parents: string[];
  traits: string[];
  methods: WasmSerializedMethod[];
  staticMethods: WasmSerializedMethod[];
  properties: WasmSerializedProperty[];
  staticProperties: WasmSerializedProperty[];
  constants: WasmSerializedConst[];
  cases: WasmSerializedConst[];
  isBuiltin?: boolean;
}

export interface WasmSerializedFunction {
  name: string;
  fqcn: string;
  namespace: string;
  file: string;
  line: number;
  signature: string;
  returnType?: string | null;
  docType?: string | null;
  params?: MemberParam[];
  zeroArgs: boolean;
}

export interface WasmSerializedConstant {
  name: string;
  fqcn: string;
  namespace: string;
  file: string;
  line: number;
  signature: string;
}

export interface WasmSerializedTypeAlias {
  name: string;
  file: string;
  line: number;
  signature: string;
  docType: string;
  ownerFqcn?: string | null;
}

export interface WasmActiveFileScope {
  startLine: number;
  endLine: number;
  varTypes: Record<string, string>;
}

export interface WasmActiveFileImportBlock {
  startLine: number;
  endLine: number;
  imports: Record<string, string>;
  functionImports: Record<string, string>;
  constImports: Record<string, string>;
}

export interface WasmProjectSymbols {
  activeFile: string;
  fileHashes?: Record<string, string>;
  classes: WasmSerializedClass[];
  builtins: WasmSerializedClass[];
  functions: WasmSerializedFunction[];
  constants: WasmSerializedConstant[];
  typeAliases: WasmSerializedTypeAlias[];
  activeFileImports?: WasmActiveFileImportBlock[];
  activeFileScopes?: WasmActiveFileScope[];
}

export interface ProjectContextProvider {
  files?: Record<string, string>;
  activeFile?: string;
  wasmSymbols?: WasmProjectSymbols | null;
}

export interface ProjectIndex {
  activeFile: string;
  local: FileSymbolIndex;
  allClassesByFqcn: Map<string, IndexedClass>;
  allClassesByShort: Map<string, IndexedClass>;
  allFunctions: Map<string, IndexedFunction>;
  allFunctionsByShort: Map<string, IndexedFunction>;
  allConstants: Map<string, IndexedConstant>;
  allConstantsByShort: Map<string, IndexedConstant>;
  allTypeAliases: Map<string, IndexedTypeAlias>;
  activeWasmScopes: WasmActiveFileScope[] | null;
}

const docSymbolCache = new WeakMap<Text, { file: string; index: FileSymbolIndex; hash: string }>();
const siblingSymbolCache = new Map<string, { content: string; hash: string; index: FileSymbolIndex }>();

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
    varDeclLines: new Map(),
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

function resolveTypeInBlock(
  rawType: string,
  block: NamespaceBlock,
  templateNames: Set<string>
): string {
  const clean = stripNullable(rawType);
  if (!clean) return rawType;
  if (templateNames.has(clean)) return clean;

  if (clean.endsWith('[]')) {
    return `${resolveTypeInBlock(clean.slice(0, -2), block, templateNames)}[]`;
  }

  const parsed = parseGenericTypeExpr(clean);
  const lb = parsed.base.toLowerCase();
  const isSimpleIdent = /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(parsed.base);
  const resolvedBase =
    !isSimpleIdent || SKIP_TYPE_BASES.has(lb)
      ? parsed.base
      : resolveNameInBlock(parsed.base, block);

  if (parsed.args.length === 0) {
    return resolvedBase;
  }

  const resolvedArgs = parsed.args.map((a) => resolveTypeInBlock(a, block, templateNames));
  return `${resolvedBase}<${resolvedArgs.join(', ')}>`;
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

function formatMethodCompletionDetail(
  ownerName: string,
  isStatic: boolean,
  params?: MemberParam[],
  returnType?: string
): string {
  if (returnType) {
    const shortRet = returnType.split('\\').pop() || returnType;
    const pText = (params || [])
      .map((p) => {
        const pt = p.type ? p.type.split('\\').pop() || p.type : '';
        return pt ? `${pt} $${p.name}` : `$${p.name}`;
      })
      .join(', ');
    const compactParams = pText.length > 22 ? `${pText.slice(0, 19)}...` : pText;
    const compactRet = shortRet.length > 18 ? `${shortRet.slice(0, 15)}...` : shortRet;
    return `(${compactParams}): ${compactRet}`;
  }
  return isStatic ? `${ownerName}::` : `${ownerName}->`;
}

function cloneIndexedClass(cls: IndexedClass): IndexedClass {
  return {
    ...cls,
    templateParams: [...cls.templateParams],
    templateDecls: [...cls.templateDecls],
    parents: [...cls.parents],
    traits: [...cls.traits],
    methods: new Map(cls.methods),
    staticMethods: new Map(cls.staticMethods),
    properties: new Map(cls.properties),
    staticProperties: new Map(cls.staticProperties),
    constants: new Map(cls.constants),
    cases: new Map(cls.cases),
  };
}

function hydrateWasmClass(raw: WasmSerializedClass): IndexedClass {
  const methods = new Map<string, IndexedMethod>();
  for (const m of raw.methods || []) {
    methods.set(m.name, {
      name: m.name,
      file: m.file,
      line: m.line,
      ownerFqcn: raw.fqcn,
      isStatic: false,
      signature: m.signature,
      detail: formatMethodCompletionDetail(raw.name, false, m.params, m.returnType || undefined),
      zeroArgs: m.zeroArgs,
      returnType: m.returnType || undefined,
      docType: m.docType || undefined,
      params: m.params,
      templateParams: m.templateParams && m.templateParams.length > 0 ? m.templateParams : undefined,
    });
  }

  const staticMethods = new Map<string, IndexedMethod>();
  for (const sm of raw.staticMethods || []) {
    staticMethods.set(sm.name, {
      name: sm.name,
      file: sm.file,
      line: sm.line,
      ownerFqcn: raw.fqcn,
      isStatic: true,
      signature: sm.signature,
      detail: formatMethodCompletionDetail(raw.name, true, sm.params, sm.returnType || undefined),
      zeroArgs: sm.zeroArgs,
      returnType: sm.returnType || undefined,
      docType: sm.docType || undefined,
      params: sm.params,
      templateParams:
        sm.templateParams && sm.templateParams.length > 0 ? sm.templateParams : undefined,
    });
  }

  const properties = new Map<string, IndexedProperty>();
  for (const p of raw.properties || []) {
    const rt = p.rawType || undefined;
    const shortType = rt ? rt.split('\\').pop() || rt : '';
    properties.set(p.name, {
      name: p.name,
      file: p.file,
      line: p.line,
      ownerFqcn: raw.fqcn,
      isStatic: false,
      signature: p.signature,
      detail: shortType ? `${shortType} · ${raw.name}` : raw.name,
      rawType: rt,
      docType: p.docType || undefined,
    });
  }

  const staticProperties = new Map<string, IndexedProperty>();
  for (const sp of raw.staticProperties || []) {
    const rt = sp.rawType || undefined;
    const shortType = rt ? rt.split('\\').pop() || rt : '';
    staticProperties.set(sp.name, {
      name: sp.name,
      file: sp.file,
      line: sp.line,
      ownerFqcn: raw.fqcn,
      isStatic: true,
      signature: sp.signature,
      detail: shortType ? `${shortType} · ${raw.name}` : raw.name,
      rawType: rt,
      docType: sp.docType || undefined,
    });
  }

  const constants = new Map<string, IndexedClassConst>();
  for (const c of raw.constants || []) {
    constants.set(c.name, {
      name: c.name,
      file: c.file,
      line: c.line,
      ownerFqcn: raw.fqcn,
      kind: 'constant',
      signature: c.signature,
    });
  }

  const cases = new Map<string, IndexedClassConst>();
  for (const ec of raw.cases || []) {
    cases.set(ec.name, {
      name: ec.name,
      file: ec.file,
      line: ec.line,
      ownerFqcn: raw.fqcn,
      kind: 'case',
      signature: ec.signature,
    });
  }

  return {
    name: raw.name,
    fqcn: raw.fqcn,
    namespace: raw.namespace,
    sourceFile: raw.file,
    line: raw.line,
    startLine: raw.line,
    endLine: raw.line,
    enterBraceDepth: 0,
    kind: raw.kind,
    signature: raw.signature,
    heritageSummary: raw.heritageSummary || undefined,
    templateParams: raw.templateParams || [],
    templateDecls: raw.templateDecls || [],
    parents: raw.parents || [],
    traits: raw.traits || [],
    methods,
    staticMethods,
    properties,
    staticProperties,
    constants,
    cases,
    isBuiltin: raw.isBuiltin,
  };
}

function mergeStubIntoClass(target: IndexedClass, stub: IndexedClass): void {
  if (stub.templateParams.length > 0) {
    target.templateParams = [...stub.templateParams];
    target.templateDecls = [...stub.templateDecls];
  }
  for (const [k, v] of stub.methods) {
    target.methods.set(k, { ...v, ownerFqcn: target.fqcn });
  }
  for (const [k, v] of stub.staticMethods) {
    target.staticMethods.set(k, { ...v, ownerFqcn: target.fqcn });
  }
  for (const [k, v] of stub.properties) {
    target.properties.set(k, { ...v, ownerFqcn: target.fqcn });
  }
  for (const [k, v] of stub.staticProperties) {
    target.staticProperties.set(k, { ...v, ownerFqcn: target.fqcn });
  }
  for (const [k, v] of stub.constants) {
    target.constants.set(k, { ...v, ownerFqcn: target.fqcn });
  }
  for (const [k, v] of stub.cases) {
    target.cases.set(k, { ...v, ownerFqcn: target.fqcn });
  }
  for (const p of stub.parents) {
    if (!target.parents.includes(p)) target.parents.push(p);
  }
}

function enrichActiveClassFromWasm(target: IndexedClass, wasmCls: IndexedClass): void {
  if (wasmCls.templateParams.length > target.templateParams.length) {
    target.templateParams = [...wasmCls.templateParams];
    target.templateDecls = [...wasmCls.templateDecls];
  }
  for (const p of wasmCls.parents) {
    if (!target.parents.includes(p)) target.parents.push(p);
  }
  for (const tr of wasmCls.traits) {
    if (!target.traits.includes(tr)) target.traits.push(tr);
  }

  for (const [name, wm] of wasmCls.methods) {
    const existing = target.methods.get(name);
    if (existing) {
      if (!existing.returnType && wm.returnType) existing.returnType = wm.returnType;
      if (!existing.docType && wm.docType) existing.docType = wm.docType;
      if ((!existing.params || existing.params.length === 0) && wm.params && wm.params.length > 0) {
        existing.params = wm.params;
        existing.zeroArgs = wm.zeroArgs;
      }
      if (!existing.templateParams && wm.templateParams) {
        existing.templateParams = wm.templateParams;
      }
    }
  }

  for (const [name, wm] of wasmCls.staticMethods) {
    const existing = target.staticMethods.get(name);
    if (existing) {
      if (!existing.returnType && wm.returnType) existing.returnType = wm.returnType;
      if (!existing.docType && wm.docType) existing.docType = wm.docType;
      if ((!existing.params || existing.params.length === 0) && wm.params && wm.params.length > 0) {
        existing.params = wm.params;
        existing.zeroArgs = wm.zeroArgs;
      }
      if (!existing.templateParams && wm.templateParams) {
        existing.templateParams = wm.templateParams;
      }
    }
  }

  for (const [name, wp] of wasmCls.properties) {
    const existing = target.properties.get(name);
    if (existing) {
      if (!existing.rawType && wp.rawType) existing.rawType = wp.rawType;
      if (!existing.docType && wp.docType) existing.docType = wp.docType;
    }
  }

  for (const [name, wp] of wasmCls.staticProperties) {
    const existing = target.staticProperties.get(name);
    if (existing) {
      if (!existing.rawType && wp.rawType) existing.rawType = wp.rawType;
      if (!existing.docType && wp.docType) existing.docType = wp.docType;
    }
  }
}

export function scanLinesForSymbols(lines: string[], sourceFile: string): FileSymbolIndex {
  const globalScope = createScope('global', 1, lines.length, -1, null);
  const implicitNs = createNamespaceBlock('', false, 1, 1, lines.length, -1);

  const symbols: FileSymbolIndex = {
    phpOpenLine: 1,
    declareLine: null,
    namespaceBlocks: [implicitNs],
    classes: new Map(),
    classesByFqcn: new Map(),
    functions: new Map(),
    functionsByShort: new Map(),
    constants: new Map(),
    constantsByShort: new Map(),
    typeAliases: new Map(),
    scopes: [globalScope],
    globalScope,
    templates: new Set(),
  };

  let activeNs: NamespaceBlock = implicitNs;
  let pendingBracketNs: NamespaceBlock | null = null;
  let braceDepth = 0;
  const blockState = { inBlock: false };
  const scopeStack: VariableScope[] = [globalScope];
  let pendingFnScope: VariableScope | null = null;
  let pendingClass: IndexedClass | null = null;
  let activeClass: IndexedClass | null = null;
  let pendingDocblockLines: Array<{ line: number; text: string }> = [];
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
      pendingDocblockLines.push({ line: lineNum, text });

      const tmplMatch =
        /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(
          text
        );
      if (tmplMatch) symbols.templates.add(tmplMatch[1]);

      const aliasMatch =
        /@(?:phpstan-|psalm-)?type\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(.+))?/.exec(trimmed);
      if (aliasMatch) {
        const aliasName = aliasMatch[1];
        const cleanDef = (aliasMatch[2] || '').replace(/\*\/\s*$/, '').trim();
        symbols.typeAliases.set(aliasName, {
          name: aliasName,
          sourceFile,
          line: lineNum,
          signature: cleanDef ? `type ${aliasName} = ${cleanDef}` : `type ${aliasName}`,
          docType: cleanDef,
        });
      }

      const importAliasMatch =
        /@(?:phpstan-|psalm-)?import-type\s+([A-Za-z_][A-Za-z0-9_]*)(?:.*?\bas\s+([A-Za-z_][A-Za-z0-9_]*))?/.exec(
          text
        );
      if (importAliasMatch) {
        const localName = importAliasMatch[2] || importAliasMatch[1];
        if (!symbols.typeAliases.has(localName)) {
          symbols.typeAliases.set(localName, {
            name: localName,
            sourceFile,
            line: lineNum,
            signature: `import-type ${localName}`,
            docType: '',
          });
        }
      }

      const parsedVarDoc = extractInlineVarType(text);
      if (parsedVarDoc && parsedVarDoc.varName) {
        const current = scopeStack[scopeStack.length - 1];
        const resolved = resolveTypeInBlock(parsedVarDoc.typeExpr, activeNs, new Set());
        current.varTypes.set(parsedVarDoc.varName, resolved);
        if (!current.varDeclLines.has(parsedVarDoc.varName)) {
          current.varDeclLines.set(parsedVarDoc.varName, lineNum);
        }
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
      const nsDeclMatch =
        /^\s*namespace(?:\s+([A-Za-z_][A-Za-z0-9_\\]*))?\s*([;{])?\s*$/.exec(codeText);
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
          const block = createNamespaceBlock(
            nsName,
            true,
            lineNum,
            lineNum,
            lines.length,
            braceDepth
          );
          symbols.namespaceBlocks.push(block);
          pendingBracketNs = block;
          activeNs = block;
        }
      }

      const groupUseMatch =
        /^([ \t]*)use\s+(?:(function|const)\s+)?\\?([A-Za-z_][A-Za-z0-9_\\]*)\\\{([^}]+)\}\s*;/.exec(
          codeText
        );
      if (groupUseMatch) {
        const useIndent = groupUseMatch[1];
        const baseKind = groupUseMatch[2] || 'class';
        const prefix = groupUseMatch[3];
        activeNs.lastUseLine = lineNum;
        activeNs.lastUseIndent = useIndent;

        for (const rawItem of groupUseMatch[4].split(',')) {
          const item = rawItem.trim();
          if (!item) continue;
          const im =
            /^(?:(function|const)\s+)?([A-Za-z_][A-Za-z0-9_\\]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?$/.exec(
              item
            );
          if (!im) continue;
          const kind = im[1] || baseKind;
          const fqcn = `${prefix}\\${im[2]}`;
          const alias = im[3] || fqcn.split('\\').pop() || fqcn;
          if (kind === 'function') activeNs.functionImports.set(alias, fqcn);
          else if (kind === 'const') activeNs.constImports.set(alias, fqcn);
          else activeNs.imports.set(alias, fqcn);
        }
      } else {
        const useStmtMatch =
          /^([ \t]*)use\s+(?:(function|const)\s+)?\\?([A-Za-z_][A-Za-z0-9_\\]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?\s*;/.exec(
            codeText
          );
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
    }

    const currentNamespace = activeNs.name;

    if (pendingClass && !codeText.trimStart().startsWith('{')) {
      extractHeritageTargets(codeText, activeNs, pendingClass.parents);
    }

    const classDeclMatch =
      /^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_][a-zA-Z0-9_]*)(.*)/.exec(
        codeText
      );
    if (classDeclMatch) {
      const kind = classDeclMatch[1] as IndexedClass['kind'];
      const name = classDeclMatch[2];
      const tail = classDeclMatch[3] || '';
      const parents: string[] = [];
      extractHeritageTargets(tail, activeNs, parents);

      const templateParams: string[] = [];
      const templateDecls: string[] = [];
      for (const entry of pendingDocblockLines) {
        const classTmpl =
          /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)(.*)/.exec(
            entry.text
          );
        if (classTmpl) {
          templateParams.push(classTmpl[1]);
          const extra = classTmpl[2].replace(/\*\/\s*$/, '').trim();
          templateDecls.push(extra ? `${classTmpl[1]} ${extra}` : classTmpl[1]);
        }
      }
      const clsTmplSet = new Set(templateParams);

      const fqcn = currentNamespace ? `${currentNamespace}\\${name}` : name;
      const cleanSig = trimmed.replace(/\s*\{.*$/, '').trim();
      const heritageMatch = /\b(?:extends|implements)\b[\s\S]*/.exec(cleanSig);

      pendingClass = {
        name,
        fqcn,
        namespace: currentNamespace,
        sourceFile,
        line: lineNum,
        startLine: lineNum,
        endLine: lines.length,
        enterBraceDepth: braceDepth,
        kind,
        signature: cleanSig,
        heritageSummary: heritageMatch ? heritageMatch[0].trim() : undefined,
        templateParams,
        templateDecls,
        parents,
        traits: [],
        methods: new Map(),
        staticMethods: new Map(),
        properties: new Map(),
        staticProperties: new Map(),
        constants: new Map(),
        cases: new Map(),
      };
      symbols.classes.set(name, pendingClass);
      symbols.classesByFqcn.set(fqcn.toLowerCase(), pendingClass);

      for (const entry of pendingDocblockLines) {
        const magicProp = parseMagicPropertyLine(entry.text);
        if (magicProp) {
          const resolvedPropType = resolveTypeInBlock(magicProp.type, activeNs, clsTmplSet);
          const accessTag =
            magicProp.access === 'property' ? 'property' : `property-${magicProp.access}`;
          pendingClass.properties.set(magicProp.name, {
            name: magicProp.name,
            file: sourceFile,
            line: entry.line,
            ownerFqcn: fqcn,
            isStatic: false,
            signature: `@${accessTag} ${magicProp.type} $${magicProp.name}`,
            detail: formatMagicPropDetail(magicProp, name),
            rawType: resolvedPropType,
            docType: resolvedPropType,
          });
        }

        const magicMethod = parseMagicMethodLine(entry.text);
        if (magicMethod) {
          const resolvedRet = resolveTypeInBlock(magicMethod.returnType, activeNs, clsTmplSet);
          const parsedMagicParams = parseParamListStrings(magicMethod.params).map((p) => ({
            name: p.name,
            type: p.type ? resolveTypeInBlock(p.type, activeNs, clsTmplSet) : null,
          }));
          const info: IndexedMethod = {
            name: magicMethod.name,
            file: sourceFile,
            line: entry.line,
            ownerFqcn: fqcn,
            isStatic: magicMethod.isStatic,
            signature: `@method ${magicMethod.isStatic ? 'static ' : ''}${magicMethod.returnType} ${magicMethod.name}(${magicMethod.params})`,
            detail: formatMagicMethodDetail(magicMethod),
            zeroArgs: magicMethod.zeroArgs,
            returnType: resolvedRet,
            docType: resolvedRet,
            params: parsedMagicParams,
          };
          if (magicMethod.isStatic) pendingClass.staticMethods.set(magicMethod.name, info);
          else pendingClass.methods.set(magicMethod.name, info);
        }
      }
      pendingDocblockLines = [];
    }

    let memberDocLines: Array<{ line: number; text: string }> = [];
    if (
      !classDeclMatch &&
      trimmed !== '' &&
      !trimmed.startsWith('#[') &&
      pendingDocblockLines.length > 0
    ) {
      memberDocLines = pendingDocblockLines;
      const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
      if (assignMatch) {
        for (const entry of pendingDocblockLines) {
          const unnamedVar = extractInlineVarType(entry.text);
          if (unnamedVar) {
            const resolved = resolveTypeInBlock(unnamedVar.typeExpr, activeNs, new Set());
            currentScope.varTypes.set(assignMatch[1], resolved);
            if (!currentScope.varDeclLines.has(assignMatch[1])) {
              currentScope.varDeclLines.set(assignMatch[1], lineNum);
            }
            currentScope.events.push({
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

    const fnDocParams = new Map<string, { type: string; prio: number }>();
    const fnDeclMatch = /\bfunction\s*(?:&?\s*([a-zA-Z_][a-zA-Z0-9_]*))?\s*\(([^)]*)/.exec(
      codeText
    );
    if (fnDeclMatch) {
      const fnName = fnDeclMatch[1] || '';
      const rawParamList = fnDeclMatch[2] || '';
      const isClosure = fnName === '';
      const zeroArgs = codeText.includes(')') && rawParamList.trim() === '';

      const fnTmpls = new Set<string>(activeClass ? activeClass.templateParams : []);
      const methodTmpls: string[] = [];
      let docRetType: string | undefined;
      let nativeRetType: string | undefined;

      for (const entry of memberDocLines) {
        const tm =
          /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(
            entry.text
          );
        if (tm) {
          fnTmpls.add(tm[1]);
          methodTmpls.push(tm[1]);
        }
      }

      for (const entry of memberDocLines) {
        const retDoc = /@(?:phpstan-|psalm-)?return\s+(.+)/.exec(entry.text);
        if (retDoc) {
          docRetType = resolveTypeInBlock(
            retDoc[1].replace(/\*\/\s*$/, '').trim(),
            activeNs,
            fnTmpls
          );
          continue;
        }
        const pParsed = extractParamDocTag(entry.text);
        if (pParsed) {
          const resolvedP = resolveTypeInBlock(pParsed.typeExpr, activeNs, fnTmpls);
          const cur = fnDocParams.get(pParsed.paramName);
          if (!cur || pParsed.prio >= cur.prio) {
            fnDocParams.set(pParsed.paramName, { type: resolvedP, prio: pParsed.prio });
          }
        }
      }

      const nativeRet = /\)\s*:\s*([?\\A-Za-z0-9_|&]+)/.exec(codeText);
      if (nativeRet) {
        nativeRetType = resolveTypeInBlock(nativeRet[1], activeNs, fnTmpls);
      }

      const effectiveRet = docRetType ?? nativeRetType;
      const parsedParams: MemberParam[] = [];
      for (const rawSeg of splitTopLevelCommas(rawParamList)) {
        const sm =
          /(?:([?\\A-Za-z0-9_|&]+)\s+)?(?:&\s*)?(?:\.\.\.\s*)?\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(
            rawSeg
          );
        if (sm) {
          const pName = sm[2];
          const pType =
            fnDocParams.get(pName)?.type ??
            (sm[1] ? resolveTypeInBlock(sm[1], activeNs, fnTmpls) : null);
          parsedParams.push({ name: pName, type: pType });
        }
      }

      const cleanSig = trimmed.replace(/\s*\{.*$/, '').replace(/\s*;$/, '').trim();

      if (activeClass && fnName) {
        if (!fnName.startsWith('__') || fnName === '__construct') {
          const beforeFn = codeText.slice(0, fnDeclMatch.index);
          const isStatic = /\bstatic\b/.test(beforeFn);
          const info: IndexedMethod = {
            name: fnName,
            file: sourceFile,
            line: lineNum,
            ownerFqcn: activeClass.fqcn,
            isStatic,
            signature: cleanSig,
            detail: formatMethodCompletionDetail(
              activeClass.name,
              isStatic,
              parsedParams,
              effectiveRet
            ),
            zeroArgs,
            returnType: effectiveRet,
            docType: docRetType,
            params: parsedParams,
            templateParams: methodTmpls.length > 0 ? methodTmpls : undefined,
          };
          if (isStatic) activeClass.staticMethods.set(fnName, info);
          else activeClass.methods.set(fnName, info);
        }
      } else if (!activeClass && fnName) {
        const fnFqcn = currentNamespace ? `${currentNamespace}\\${fnName}` : fnName;
        const fnEntry: IndexedFunction = {
          name: fnName,
          fqcn: fnFqcn,
          namespace: currentNamespace,
          sourceFile,
          line: lineNum,
          signature: cleanSig,
          returnType: effectiveRet,
          docType: docRetType,
          params: parsedParams,
          zeroArgs,
        };
        symbols.functions.set(fnFqcn.toLowerCase(), fnEntry);
        symbols.functionsByShort.set(fnName, fnEntry);
      }

      pendingFnScope = createScope(
        isClosure ? 'closure' : 'function',
        lineNum,
        lines.length,
        braceDepth,
        currentScope
      );
      symbols.scopes.push(pendingFnScope);

      for (const [pName, entry] of fnDocParams) {
        pendingFnScope.varTypes.set(`$${pName}`, entry.type);
        pendingFnScope.varDeclLines.set(`$${pName}`, lineNum);
      }
      for (const pp of parsedParams) {
        const vKey = `$${pp.name}`;
        pendingFnScope.varDeclLines.set(vKey, lineNum);
        if (pp.type && !pendingFnScope.varTypes.has(vKey)) {
          pendingFnScope.varTypes.set(vKey, pp.type);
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
          const outerLine = currentScope.varDeclLines.get(v);
          if (outerLine !== undefined) pendingFnScope.varDeclLines.set(v, outerLine);
        }
      }
    }

    const inClassDirectBody =
      activeClass !== null && scopeStack.length === 1 && pendingFnScope === null;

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
      const clsTmplSet = new Set(classForMembers.templateParams);
      let docPropType: string | undefined;
      if (!fnDeclMatch) {
        for (const entry of memberDocLines) {
          const parsed = extractInlineVarType(entry.text);
          if (parsed) {
            docPropType = resolveTypeInBlock(parsed.typeExpr, activeNs, clsTmplSet);
            break;
          }
        }
      }

      const propRegex =
        /\b(?:public|protected|private)\s+(?:(?:static|readonly|private\(set\)|protected\(set\))\s+)*(?:([?\\a-zA-Z0-9_|&]+)\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        if (inClassDirectBody) isClassPropertyLine = true;
        const propName = pm[2];
        const isStatic = /\bstatic\b/.test(pm[0]);
        const natPropType = pm[1] ? resolveTypeInBlock(pm[1], activeNs, clsTmplSet) : undefined;
        const promotedDocParam = fnDeclMatch ? fnDocParams.get(propName)?.type : undefined;
        const effectiveDoc = docPropType ?? promotedDocParam;
        const rawType = effectiveDoc ?? natPropType;
        const shortType = rawType ? rawType.split('\\').pop() || rawType : '';
        const propInfo: IndexedProperty = {
          name: propName,
          file: sourceFile,
          line: lineNum,
          ownerFqcn: classForMembers.fqcn,
          isStatic,
          signature: pm[0].trim(),
          detail: shortType ? `${shortType} · ${classForMembers.name}` : classForMembers.name,
          rawType,
          docType: effectiveDoc,
        };
        if (isStatic) {
          classForMembers.staticProperties.set(propName, propInfo);
        } else {
          classForMembers.properties.set(propName, propInfo);
        }
        if (pendingFnScope && rawType && !pendingFnScope.varTypes.has(`$${propName}`)) {
          pendingFnScope.varTypes.set(`$${propName}`, rawType);
          pendingFnScope.varDeclLines.set(`$${propName}`, lineNum);
        }
      }

      if (inClassDirectBody) {
        const constMatch = /\bconst\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
        if (constMatch) {
          classForMembers.constants.set(constMatch[1], {
            name: constMatch[1],
            file: sourceFile,
            line: lineNum,
            ownerFqcn: classForMembers.fqcn,
            kind: 'constant',
            signature: trimmed.replace(/\s*;$/, ''),
          });
        }

        if (classForMembers.kind === 'enum') {
          const caseMatch = /^\s*case\s+([A-Za-z_][a-zA-Z0-9_]*)/.exec(codeText);
          if (caseMatch) {
            classForMembers.cases.set(caseMatch[1], {
              name: caseMatch[1],
              file: sourceFile,
              line: lineNum,
              ownerFqcn: classForMembers.fqcn,
              kind: 'case',
              signature: `case ${caseMatch[1]}`,
            });
          }
        }
      }
    } else if (scopeStack.length === 1) {
      const topConstMatch = /^\s*const\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
      if (topConstMatch) {
        const cName = topConstMatch[1];
        const cFqcn = currentNamespace ? `${currentNamespace}\\${cName}` : cName;
        const cEntry: IndexedConstant = {
          name: cName,
          fqcn: cFqcn,
          namespace: currentNamespace,
          sourceFile,
          line: lineNum,
          signature: trimmed.replace(/\s*;$/, ''),
        };
        symbols.constants.set(cFqcn.toLowerCase(), cEntry);
        symbols.constantsByShort.set(cName, cEntry);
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
        arrowScope.varDeclLines.set(v, lineNum);
      }

      const typedArrowRegex =
        /\??([\\A-Za-z_][\\A-Za-z0-9_]*)\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)/g;
      let tam: RegExpExecArray | null;
      while ((tam = typedArrowRegex.exec(arrowMatch[1])) !== null) {
        arrowScope.varTypes.set(tam[2], resolveNameInBlock(tam[1], activeNs));
      }
    }

    if (!isClassPropertyLine && !inClassDirectBody) {
      const explicitAssign = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*/.exec(codeText);
      if (explicitAssign && !targetVarScope.varDeclLines.has(explicitAssign[1])) {
        targetVarScope.varDeclLines.set(explicitAssign[1], lineNum);
      }
      const explicitType = explicitAssign ? targetVarScope.varTypes.get(explicitAssign[1]) : undefined;

      const newMatch =
        /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)(?:\s*\(([\s\S]*)\))?/.exec(
          codeText
        );
      if (newMatch) {
        if (!targetVarScope.varDeclLines.has(newMatch[1])) {
          targetVarScope.varDeclLines.set(newMatch[1], lineNum);
        }
        const existingType = targetVarScope.varTypes.get(newMatch[1]);
        if (!existingType || !existingType.includes('<')) {
          const resolvedCls = resolveNameInBlock(newMatch[2], activeNs);
          targetVarScope.varTypes.set(newMatch[1], resolvedCls);
          targetVarScope.events.push({
            line: lineNum,
            varName: newMatch[1],
            kind: 'ctor',
            classRef: resolvedCls,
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

      const arrLiteralNew =
        /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*\[\s*(?:[^,\]]+=>\s*)?new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)/.exec(
          codeText
        );
      if (arrLiteralNew && !targetVarScope.varTypes.has(arrLiteralNew[1])) {
        const elemFqcn = resolveNameInBlock(arrLiteralNew[2], activeNs);
        targetVarScope.varTypes.set(arrLiteralNew[1], `list<${elemFqcn}>`);
        targetVarScope.events.push({
          line: lineNum,
          varName: arrLiteralNew[1],
          kind: 'assign',
          typeExpr: `list<${elemFqcn}>`,
        });
      }

      const arrPushNew =
        /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\[[^\]]*\]\s*=\s*new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)/.exec(
          codeText
        );
      if (arrPushNew && !targetVarScope.varTypes.has(arrPushNew[1])) {
        const elemFqcn = resolveNameInBlock(arrPushNew[2], activeNs);
        targetVarScope.varTypes.set(arrPushNew[1], `list<${elemFqcn}>`);
      }

      const staticAssignMatch =
        /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\\A-Za-z_][\\A-Za-z0-9_]*)::([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(
          codeText
        );
      if (staticAssignMatch && staticAssignMatch[1] !== '$this') {
        targetVarScope.events.push({
          line: lineNum,
          varName: staticAssignMatch[1],
          kind: 'staticCall',
          classRef: resolveNameInBlock(staticAssignMatch[2], activeNs),
          methodName: staticAssignMatch[3],
          argsText: staticAssignMatch[4] || '',
        });
      }

      const fnAssignMatch =
        /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\\A-Za-z_][\\A-Za-z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(
          codeText
        );
      if (fnAssignMatch && !staticAssignMatch && !newMatch) {
        const fnResolved = resolveNameInBlock(fnAssignMatch[2], activeNs);
        const fnEntry = symbols.functions.get(fnResolved.toLowerCase());
        targetVarScope.events.push({
          line: lineNum,
          varName: fnAssignMatch[1],
          kind: 'assign',
          typeExpr: fnEntry?.returnType ?? `__fn:${fnResolved}`,
        });
      }

      const exprAssignMatch =
        /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(\$[a-zA-Z_][a-zA-Z0-9_]*(?:(?:\??->[a-zA-Z_][a-zA-Z0-9_]*(?:\([^()]*\))?)|(?:\[[^\]]*\]))*)\s*;/.exec(
          codeText
        );
      if (exprAssignMatch && !newMatch && !staticAssignMatch && !fnAssignMatch) {
        targetVarScope.events.push({
          line: lineNum,
          varName: exprAssignMatch[1],
          kind: 'expr',
          sourceExpr: exprAssignMatch[2],
        });
      }

      const foreachMatch =
        /\bforeach\s*\(\s*(\$[a-zA-Z_][a-zA-Z0-9_]*(?:(?:\??->[a-zA-Z_][a-zA-Z0-9_]*(?:\([^()]*\))?)|(?:\[[^\]]*\]))*)\s+as\s+(?:(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=>\s*)?&?(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\)/.exec(
          codeText
        );
      if (foreachMatch) {
        const valVar = foreachMatch[3];
        if (!targetVarScope.varDeclLines.has(valVar)) {
          targetVarScope.varDeclLines.set(valVar, lineNum);
        }
        targetVarScope.events.push({
          line: lineNum,
          varName: valVar,
          kind: 'foreachElem',
          sourceExpr: foreachMatch[1],
        });
      }

      const methodCallLine =
        /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\??->\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)\s*;/.exec(
          codeText
        );
      if (methodCallLine) {
        targetVarScope.events.push({
          line: lineNum,
          varName: methodCallLine[1],
          kind: 'method',
          methodName: methodCallLine[2],
          argsText: methodCallLine[3] || '',
        });
      }

      const typedParamRegex =
        /\??([\\A-Za-z_][\\A-Za-z0-9_]*)\s+(?:&\s*)?(\$[a-zA-Z_][a-zA-Z0-9_]*)/g;
      let tpm: RegExpExecArray | null;
      while ((tpm = typedParamRegex.exec(codeText)) !== null) {
        if (!arrowParamNames.has(tpm[2])) {
          if (!targetVarScope.varDeclLines.has(tpm[2])) {
            targetVarScope.varDeclLines.set(tpm[2], lineNum);
          }
          if (!targetVarScope.varTypes.has(tpm[2])) {
            targetVarScope.varTypes.set(tpm[2], resolveNameInBlock(tpm[1], activeNs));
          }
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

export function getDocSymbols(doc: Text, activeFile: string): { index: FileSymbolIndex; hash: string } {
  const cached = docSymbolCache.get(doc);
  if (cached && cached.file === activeFile) {
    return { index: cached.index, hash: cached.hash };
  }

  const lines: string[] = [];
  for (let i = 1; i <= doc.lines; i++) {
    lines.push(doc.line(i).text);
  }
  const index = scanLinesForSymbols(lines, activeFile);
  const hash = hashContent(doc.toString());
  docSymbolCache.set(doc, { file: activeFile, index, hash });
  return { index, hash };
}

function getSiblingSymbols(fileName: string, content: string): { index: FileSymbolIndex; hash: string } {
  const cached = siblingSymbolCache.get(fileName);
  if (cached && cached.content === content) {
    return { index: cached.index, hash: cached.hash };
  }
  const index = scanLinesForSymbols(content.split('\n'), fileName);
  const hash = hashContent(content);
  siblingSymbolCache.set(fileName, { content, hash, index });
  return { index, hash };
}

export function buildProjectIndex(doc: Text, ctx?: ProjectContextProvider): ProjectIndex {
  const activeFile = ctx?.activeFile || 'index.php';
  const { index: local, hash: activeHash } = getDocSymbols(doc, activeFile);
  const wasm = ctx?.wasmSymbols || null;
  const wasmMatchesActive =
    Boolean(wasm) &&
    wasm!.activeFile === activeFile &&
    (!wasm!.fileHashes?.[activeFile] || wasm!.fileHashes[activeFile] === activeHash);

  if (wasm && wasm.activeFile === activeFile && wasm.activeFileImports) {
    for (const block of local.namespaceBlocks) {
      const matchBlock = wasm.activeFileImports.find(
        (wb) => block.startLine <= wb.endLine && block.endLine >= wb.startLine
      );
      if (matchBlock) {
        for (const [alias, fqcn] of Object.entries(matchBlock.imports)) {
          if (!block.imports.has(alias)) block.imports.set(alias, fqcn);
        }
        for (const [alias, fqcn] of Object.entries(matchBlock.functionImports)) {
          if (!block.functionImports.has(alias)) block.functionImports.set(alias, fqcn);
        }
        for (const [alias, fqcn] of Object.entries(matchBlock.constImports)) {
          if (!block.constImports.has(alias)) block.constImports.set(alias, fqcn);
        }
      }
    }
  }

  const allClassesByFqcn = new Map<string, IndexedClass>();
  const allClassesByShort = new Map<string, IndexedClass>();

  for (const [fqcnKey, cls] of local.classesByFqcn) {
    const copy = cloneIndexedClass(cls);
    allClassesByFqcn.set(fqcnKey, copy);
    allClassesByShort.set(copy.name, copy);
  }

  const allFunctions = new Map<string, IndexedFunction>(local.functions);
  const allFunctionsByShort = new Map<string, IndexedFunction>(local.functionsByShort);
  const allConstants = new Map<string, IndexedConstant>(local.constants);
  const allConstantsByShort = new Map<string, IndexedConstant>(local.constantsByShort);
  const allTypeAliases = new Map<string, IndexedTypeAlias>(local.typeAliases);

  const wasmClassesByFile = new Map<string, IndexedClass[]>();
  const wasmFunctionsByFile = new Map<string, IndexedFunction[]>();
  const wasmConstantsByFile = new Map<string, IndexedConstant[]>();
  const wasmAliasesByFile = new Map<string, IndexedTypeAlias[]>();

  if (wasm) {
    for (const raw of wasm.classes || []) {
      const hydrated = hydrateWasmClass(raw);
      if (raw.file === activeFile) {
        const localCls = allClassesByFqcn.get(raw.fqcn.toLowerCase());
        if (localCls) {
          enrichActiveClassFromWasm(localCls, hydrated);
        }
      } else {
        const list = wasmClassesByFile.get(raw.file) || [];
        list.push(hydrated);
        wasmClassesByFile.set(raw.file, list);
      }
    }

    for (const rawFn of wasm.functions || []) {
      const entry: IndexedFunction = {
        name: rawFn.name,
        fqcn: rawFn.fqcn,
        namespace: rawFn.namespace,
        sourceFile: rawFn.file,
        line: rawFn.line,
        signature: rawFn.signature,
        returnType: rawFn.returnType || undefined,
        docType: rawFn.docType || undefined,
        params: rawFn.params,
        zeroArgs: rawFn.zeroArgs,
      };
      if (rawFn.file === activeFile) {
        const localFn = allFunctions.get(rawFn.fqcn.toLowerCase());
        if (localFn && !localFn.returnType && entry.returnType) {
          localFn.returnType = entry.returnType;
          localFn.docType = localFn.docType || entry.docType;
        }
      } else {
        const list = wasmFunctionsByFile.get(rawFn.file) || [];
        list.push(entry);
        wasmFunctionsByFile.set(rawFn.file, list);
      }
    }

    for (const rawC of wasm.constants || []) {
      if (rawC.file !== activeFile) {
        const list = wasmConstantsByFile.get(rawC.file) || [];
        list.push({
          name: rawC.name,
          fqcn: rawC.fqcn,
          namespace: rawC.namespace,
          sourceFile: rawC.file,
          line: rawC.line,
          signature: rawC.signature,
        });
        wasmConstantsByFile.set(rawC.file, list);
      }
    }

    for (const rawA of wasm.typeAliases || []) {
      const entry: IndexedTypeAlias = {
        name: rawA.name,
        sourceFile: rawA.file,
        line: rawA.line,
        signature: rawA.signature,
        docType: rawA.docType,
        ownerFqcn: rawA.ownerFqcn || undefined,
      };
      if (rawA.file === activeFile) {
        const existing = allTypeAliases.get(rawA.name);
        if (!existing || !existing.docType) {
          allTypeAliases.set(rawA.name, entry);
        }
      } else {
        const list = wasmAliasesByFile.get(rawA.file) || [];
        list.push(entry);
        wasmAliasesByFile.set(rawA.file, list);
      }
    }
  }

  const files = ctx?.files;
  const stubEntries: Array<{ fileName: string; content: string }> = [];

  if (files) {
    for (const [fileName, content] of Object.entries(files)) {
      if (fileName === activeFile || !content) continue;
      if (fileName.endsWith('.stub') || fileName.endsWith('.stub.php')) {
        stubEntries.push({ fileName, content });
        continue;
      }

      const wasmHash = wasm?.fileHashes?.[fileName];
      const useWasmForSibling = Boolean(wasmHash && wasmHash === hashContent(content));

      if (useWasmForSibling) {
        for (const cls of wasmClassesByFile.get(fileName) || []) {
          const fqcnKey = cls.fqcn.toLowerCase();
          if (!allClassesByFqcn.has(fqcnKey)) {
            const copy = cloneIndexedClass(cls);
            allClassesByFqcn.set(fqcnKey, copy);
            if (!allClassesByShort.has(copy.name)) allClassesByShort.set(copy.name, copy);
          }
        }
        for (const fn of wasmFunctionsByFile.get(fileName) || []) {
          const key = fn.fqcn.toLowerCase();
          if (!allFunctions.has(key)) allFunctions.set(key, fn);
          if (!allFunctionsByShort.has(fn.name)) allFunctionsByShort.set(fn.name, fn);
        }
        for (const c of wasmConstantsByFile.get(fileName) || []) {
          const key = c.fqcn.toLowerCase();
          if (!allConstants.has(key)) allConstants.set(key, c);
          if (!allConstantsByShort.has(c.name)) allConstantsByShort.set(c.name, c);
        }
        for (const alias of wasmAliasesByFile.get(fileName) || []) {
          if (!allTypeAliases.has(alias.name)) allTypeAliases.set(alias.name, alias);
        }
      } else {
        const { index: sib } = getSiblingSymbols(fileName, content);
        for (const [fqcnKey, cls] of sib.classesByFqcn) {
          if (!allClassesByFqcn.has(fqcnKey)) {
            const copy = cloneIndexedClass(cls);
            allClassesByFqcn.set(fqcnKey, copy);
            if (!allClassesByShort.has(copy.name)) allClassesByShort.set(copy.name, copy);
          }
        }
        for (const [fnKey, entry] of sib.functions) {
          if (!allFunctions.has(fnKey)) allFunctions.set(fnKey, entry);
          if (!allFunctionsByShort.has(entry.name)) allFunctionsByShort.set(entry.name, entry);
        }
        for (const [cKey, entry] of sib.constants) {
          if (!allConstants.has(cKey)) allConstants.set(cKey, entry);
          if (!allConstantsByShort.has(entry.name)) allConstantsByShort.set(entry.name, entry);
        }
        for (const [aliasName, alias] of sib.typeAliases) {
          if (!allTypeAliases.has(aliasName)) allTypeAliases.set(aliasName, alias);
        }
      }
    }

    for (const { fileName, content } of stubEntries) {
      const { index: stubSym } = getSiblingSymbols(fileName, content);
      for (const [aliasName, alias] of stubSym.typeAliases) {
        if (!allTypeAliases.has(aliasName)) allTypeAliases.set(aliasName, alias);
      }
      for (const [fqcnKey, stubCls] of stubSym.classesByFqcn) {
        const target = allClassesByFqcn.get(fqcnKey);
        if (target) {
          mergeStubIntoClass(target, stubCls);
        }
      }
    }
  }

  if (wasm?.builtins) {
    for (const rawBuiltin of wasm.builtins) {
      const fqcnKey = rawBuiltin.fqcn.toLowerCase();
      if (!allClassesByFqcn.has(fqcnKey)) {
        const hydrated = hydrateWasmClass({ ...rawBuiltin, isBuiltin: true });
        allClassesByFqcn.set(fqcnKey, hydrated);
        if (!allClassesByShort.has(hydrated.name)) {
          allClassesByShort.set(hydrated.name, hydrated);
        }
      }
    }
  }

  return {
    activeFile,
    local,
    allClassesByFqcn,
    allClassesByShort,
    allFunctions,
    allFunctionsByShort,
    allConstants,
    allConstantsByShort,
    allTypeAliases,
    activeWasmScopes: wasmMatchesActive && wasm?.activeFileScopes ? wasm.activeFileScopes : null,
  };
}

export function findActiveNamespaceBlock(
  symbols: FileSymbolIndex,
  lineNumber: number
): NamespaceBlock {
  for (let i = symbols.namespaceBlocks.length - 1; i >= 0; i--) {
    const block = symbols.namespaceBlocks[i];
    if (lineNumber >= block.startLine && lineNumber <= block.endLine) {
      return block;
    }
  }
  return symbols.namespaceBlocks[0];
}

export function findEnclosingClass(project: ProjectIndex, lineNumber: number): IndexedClass | null {
  for (const cls of project.local.classesByFqcn.values()) {
    if (lineNumber >= cls.startLine && lineNumber <= cls.endLine) {
      return project.allClassesByFqcn.get(cls.fqcn.toLowerCase()) || cls;
    }
  }
  return null;
}

export function findActiveScope(symbols: FileSymbolIndex, lineNumber: number): VariableScope {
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

export function findDocblockTargetScope(
  doc: Text,
  symbols: FileSymbolIndex,
  lineNumber: number
): VariableScope | null {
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

export function collectScopeVariables(scope: VariableScope): {
  variables: Set<string>;
  varCounts: Map<string, number>;
  varTypes: Map<string, string>;
  varDeclLines: Map<string, number>;
} {
  const variables = new Set<string>();
  const varCounts = new Map<string, number>();
  const varTypes = new Map<string, string>();
  const varDeclLines = new Map<string, number>();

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
    for (const [k, ln] of s.varDeclLines) {
      varDeclLines.set(k, ln);
    }
  }

  return { variables, varCounts, varTypes, varDeclLines };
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

export function resolveClassInfo(
  name: string,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): IndexedClass | null {
  const cleaned = name.replace(/^\\+/, '');
  if (!cleaned) return null;

  const byFqcn = project.allClassesByFqcn.get(cleaned.toLowerCase());
  if (byFqcn) return byFqcn;

  const parts = cleaned.split('\\');
  const imported = activeBlock.imports.get(parts[0]);
  if (imported) {
    const target = parts.length > 1 ? `${imported}\\${parts.slice(1).join('\\')}` : imported;
    const byImp = project.allClassesByFqcn.get(target.toLowerCase());
    if (byImp) return byImp;
  }

  if (activeBlock.name) {
    const sameNs = project.allClassesByFqcn.get(`${activeBlock.name}\\${cleaned}`.toLowerCase());
    if (sameNs) return sameNs;
  }

  const short = cleaned.split('\\').pop() || cleaned;
  return project.allClassesByShort.get(short) || null;
}

export function collectClassHierarchyMembers(
  startClass: IndexedClass,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): {
  methods: IndexedMethod[];
  properties: IndexedProperty[];
  staticMethods: IndexedMethod[];
  staticProperties: IndexedProperty[];
  constants: IndexedClassConst[];
  cases: IndexedClassConst[];
} {
  const methods: IndexedMethod[] = [];
  const properties: IndexedProperty[] = [];
  const staticMethods: IndexedMethod[] = [];
  const staticProperties: IndexedProperty[] = [];
  const constants: IndexedClassConst[] = [];
  const cases: IndexedClassConst[] = [];

  const visited = new Set<string>();
  const queue: IndexedClass[] = [startClass];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    if (visited.has(cls.fqcn.toLowerCase())) continue;
    visited.add(cls.fqcn.toLowerCase());

    for (const m of cls.methods.values()) {
      if (m.name !== '__construct') methods.push(m);
    }
    for (const p of cls.properties.values()) properties.push(p);
    for (const sm of cls.staticMethods.values()) staticMethods.push(sm);
    for (const sp of cls.staticProperties.values()) staticProperties.push(sp);
    for (const c of cls.constants.values()) constants.push(c);
    for (const ec of cls.cases.values()) cases.push(ec);

    for (const parentRef of [...cls.parents, ...cls.traits]) {
      const parentCls = resolveClassInfo(parentRef, activeBlock, project);
      if (parentCls && !visited.has(parentCls.fqcn.toLowerCase())) {
        queue.push(parentCls);
      }
    }
  }

  return { methods, properties, staticMethods, staticProperties, constants, cases };
}

export function findMethodInHierarchy(
  startClass: IndexedClass,
  methodName: string,
  isStatic: boolean,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): IndexedMethod | null {
  const visited = new Set<string>();
  const queue: IndexedClass[] = [startClass];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    const key = cls.fqcn.toLowerCase();
    if (visited.has(key)) continue;
    visited.add(key);

    const map = isStatic ? cls.staticMethods : cls.methods;
    const hit = map.get(methodName);
    if (hit) return hit;

    for (const parentRef of [...cls.parents, ...cls.traits]) {
      const parentCls = resolveClassInfo(parentRef, activeBlock, project);
      if (parentCls && !visited.has(parentCls.fqcn.toLowerCase())) {
        queue.push(parentCls);
      }
    }
  }

  return null;
}

export function findPropertyInHierarchy(
  startClass: IndexedClass,
  propName: string,
  isStatic: boolean,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): IndexedProperty | null {
  const visited = new Set<string>();
  const queue: IndexedClass[] = [startClass];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    const key = cls.fqcn.toLowerCase();
    if (visited.has(key)) continue;
    visited.add(key);

    const map = isStatic ? cls.staticProperties : cls.properties;
    const hit = map.get(propName);
    if (hit) return hit;

    for (const parentRef of [...cls.parents, ...cls.traits]) {
      const parentCls = resolveClassInfo(parentRef, activeBlock, project);
      if (parentCls && !visited.has(parentCls.fqcn.toLowerCase())) {
        queue.push(parentCls);
      }
    }
  }

  return null;
}

export function findConstOrCaseInHierarchy(
  startClass: IndexedClass,
  name: string,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): IndexedClassConst | null {
  const visited = new Set<string>();
  const queue: IndexedClass[] = [startClass];

  while (queue.length > 0) {
    const cls = queue.shift()!;
    const key = cls.fqcn.toLowerCase();
    if (visited.has(key)) continue;
    visited.add(key);

    const hit = cls.constants.get(name) || cls.cases.get(name);
    if (hit) return hit;

    for (const parentRef of [...cls.parents, ...cls.traits]) {
      const parentCls = resolveClassInfo(parentRef, activeBlock, project);
      if (parentCls && !visited.has(parentCls.fqcn.toLowerCase())) {
        queue.push(parentCls);
      }
    }
  }

  return null;
}

function resolveSimpleArgExpr(
  rawArg: string,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  project: ProjectIndex
): string | null {
  const expr = rawArg.trim();
  if (!expr) return null;

  if (
    (expr.startsWith("'") && expr.endsWith("'")) ||
    (expr.startsWith('"') && expr.endsWith('"'))
  ) {
    return 'string';
  }
  if (/^-?\d+$/.test(expr)) return 'int';
  if (/^-?\d+\.\d+$/.test(expr)) return 'float';
  if (expr === 'true' || expr === 'false') return 'bool';

  const newMatch = /^new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)(?:\s*\(([\s\S]*)\))?$/.exec(expr);
  if (newMatch) {
    const cls = resolveClassInfo(newMatch[1], activeBlock, project);
    if (!cls) return newMatch[1];
    if (cls.templateParams.length > 0 && newMatch[2]) {
      const ctor = findMethodInHierarchy(cls, '__construct', false, activeBlock, project);
      if (ctor?.params) {
        const bindings = inferTemplatesFromArgList(
          newMatch[2],
          ctor.params,
          cls.templateParams,
          enclosingClass,
          activeBlock,
          varTypes,
          project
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
      const valType = resolveSimpleArgExpr(
        kv ? kv[1] : it,
        enclosingClass,
        activeBlock,
        varTypes,
        project
      );
      if (valType && !types.includes(valType)) types.push(valType);
    }
    if (types.length === 1) {
      return isMap ? `array<string, ${types[0]}>` : `list<${types[0]}>`;
    }
    return 'array';
  }

  if (expr.startsWith('$')) {
    return resolveExpressionType(expr, enclosingClass, activeBlock, varTypes, project);
  }

  return null;
}

export function inferTemplatesFromArgList(
  argsText: string,
  methodParams: MemberParam[],
  templateParams: string[],
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  project: ProjectIndex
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
    const actualType = resolveSimpleArgExpr(
      raw,
      enclosingClass,
      activeBlock,
      varTypes,
      project
    );
    if (!actualType) continue;

    matchTemplatePattern(paramType, actualType, templateSet, bindings);
  }

  return bindings;
}

export function resolveExpressionType(
  chainExpr: string,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  project: ProjectIndex
): string | null {
  const rootMatch = /^(\$[a-zA-Z_][a-zA-Z0-9_]*)/.exec(chainExpr);
  if (!rootMatch) return null;

  const rootVar = rootMatch[1];
  let currentType: string | null =
    rootVar === '$this' ? enclosingClass?.fqcn || null : varTypes.get(rootVar) || null;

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
      const argsPart = memberStep[2];
      const isCall = Boolean(argsPart);
      const { base, args } = parseGenericTypeExpr(currentType);
      const cls = resolveClassInfo(base, activeBlock, project);
      if (!cls) return null;

      const subs = new Map<string, string>();
      for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
        subs.set(cls.templateParams[i], args[i]);
      }

      let nextType: string | null = null;

      if (isCall) {
        const hit = findMethodInHierarchy(cls, memberName, false, activeBlock, project);
        if (hit) {
          if (hit.templateParams && hit.params && argsPart && argsPart.length > 2) {
            const mBindings = inferTemplatesFromArgList(
              argsPart.slice(1, -1),
              hit.params,
              hit.templateParams,
              enclosingClass,
              activeBlock,
              varTypes,
              project
            );
            for (const [k, v] of mBindings) subs.set(k, v);
          }
          nextType = hit.returnType || null;
        }
      } else {
        const hit = findPropertyInHierarchy(cls, memberName, false, activeBlock, project);
        nextType = hit?.rawType || null;
      }

      if (!nextType) return null;
      const lowerNext = nextType.toLowerCase();
      if (lowerNext === 'self' || lowerNext === 'static' || lowerNext === '$this') {
        nextType = currentType;
      } else {
        nextType = substituteTemplates(nextType, subs);
        nextType = nextType.replace(/^(?:self|static|\$this)\b/i, cls.fqcn);
      }

      currentType = nextType;
      rest = rest.slice(memberStep[0].length);
      continue;
    }

    break;
  }

  return currentType;
}

export function computeEffectiveVarTypes(
  project: ProjectIndex,
  lineNumber: number,
  includeSelfLineAssign = false
): {
  activeBlock: NamespaceBlock;
  enclosingClass: IndexedClass | null;
  activeScope: VariableScope;
  variables: Set<string>;
  varCounts: Map<string, number>;
  varDeclLines: Map<string, number>;
  varTypes: Map<string, string>;
} {
  const activeBlock = findActiveNamespaceBlock(project.local, lineNumber);
  const enclosingClass = findEnclosingClass(project, lineNumber);
  const activeScope = findActiveScope(project.local, lineNumber);
  const { variables, varCounts, varTypes, varDeclLines } = collectScopeVariables(activeScope);
  const events = collectScopeInferenceEvents(activeScope);

  const effective = new Map<string, string>(varTypes);

  if (project.activeWasmScopes) {
    let bestWasm: WasmActiveFileScope | null = null;
    let bestSpan = Infinity;
    for (const ws of project.activeWasmScopes) {
      if (lineNumber >= ws.startLine && lineNumber <= ws.endLine) {
        const span = ws.endLine - ws.startLine;
        if (span <= bestSpan) {
          bestWasm = ws;
          bestSpan = span;
        }
      }
    }
    if (bestWasm) {
      for (const [varName, typeStr] of Object.entries(bestWasm.varTypes)) {
        const existing = effective.get(varName);
        if (!existing || (!existing.includes('<') && typeStr.includes('<'))) {
          effective.set(varName, typeStr);
        }
      }
    }
  }

  for (const ev of events) {
    const isBefore = ev.line < lineNumber;
    const isSameAssign =
      includeSelfLineAssign &&
      ev.line === lineNumber &&
      (ev.kind === 'ctor' ||
        ev.kind === 'assign' ||
        ev.kind === 'staticCall' ||
        ev.kind === 'expr' ||
        ev.kind === 'foreachElem');
    if (!isBefore && !isSameAssign) continue;

    if (ev.kind === 'assign' && ev.typeExpr) {
      if (ev.typeExpr.startsWith('__fn:')) {
        const fnRef = ev.typeExpr.slice(5);
        const hit =
          project.allFunctions.get(fnRef.toLowerCase()) ||
          project.allFunctionsByShort.get(fnRef.split('\\').pop() || fnRef);
        if (hit?.returnType) effective.set(ev.varName, hit.returnType);
      } else {
        effective.set(ev.varName, ev.typeExpr);
      }
      continue;
    }

    if (ev.kind === 'expr' && ev.sourceExpr) {
      const existing = effective.get(ev.varName);
      if (existing && existing.includes('<')) continue;
      const inferred = resolveExpressionType(
        ev.sourceExpr,
        enclosingClass,
        activeBlock,
        effective,
        project
      );
      if (inferred) effective.set(ev.varName, inferred);
      continue;
    }

    if (ev.kind === 'foreachElem' && ev.sourceExpr) {
      const sourceType = resolveExpressionType(
        ev.sourceExpr,
        enclosingClass,
        activeBlock,
        effective,
        project
      );
      if (sourceType) {
        const elemType = unwrapArrayElementType(sourceType);
        if (elemType) effective.set(ev.varName, elemType);
      }
      continue;
    }

    if (ev.kind === 'ctor' && ev.classRef) {
      const existing = effective.get(ev.varName);
      if (existing && existing.includes('<')) continue;
      const cls = resolveClassInfo(ev.classRef, activeBlock, project);
      if (!cls) continue;
      if (cls.templateParams.length > 0 && ev.argsText) {
        const ctor = findMethodInHierarchy(cls, '__construct', false, activeBlock, project);
        if (ctor?.params) {
          const bindings = inferTemplatesFromArgList(
            ev.argsText,
            ctor.params,
            cls.templateParams,
            enclosingClass,
            activeBlock,
            effective,
            project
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
      const cls = resolveClassInfo(ev.classRef, activeBlock, project);
      if (!cls) continue;
      const sm = findMethodInHierarchy(cls, ev.methodName, true, activeBlock, project);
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
          project
        );
        retType = substituteTemplates(retType, bindings);
      }
      retType = retType.replace(/^(?:self|static|\$this)\b/i, cls.fqcn);
      effective.set(ev.varName, retType);
      continue;
    }

    if (ev.kind === 'method' && ev.methodName && ev.argsText) {
      const curType = effective.get(ev.varName);
      if (!curType || curType.includes('<')) continue;
      const cls = resolveClassInfo(curType, activeBlock, project);
      if (!cls || cls.templateParams.length === 0) continue;

      const m = findMethodInHierarchy(cls, ev.methodName, false, activeBlock, project);
      if (!m?.params) continue;

      const bindings = inferTemplatesFromArgList(
        ev.argsText,
        m.params,
        cls.templateParams,
        enclosingClass,
        activeBlock,
        effective,
        project
      );
      const spec = buildSpecializedType(cls.fqcn, cls.templateParams, bindings);
      if (spec) {
        effective.set(ev.varName, spec);
      }
    }
  }

  return {
    activeBlock,
    enclosingClass,
    activeScope,
    variables,
    varCounts,
    varDeclLines,
    varTypes: effective,
  };
}

export function computeAutoImportChange(
  doc: Text,
  localSymbols: FileSymbolIndex,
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

export function buildImportChangeForLine(
  doc: Text,
  lineNumber: number,
  fqcn: string,
  importKind: 'class' | 'function' = 'class'
): ChangeSpec | null {
  const cleanFqcn = fqcn.replace(/^\\+/, '');
  const shortName = cleanFqcn.split('\\').pop() || cleanFqcn;
  const { index: localSymbols } = getDocSymbols(doc, 'index.php');
  const clampedLine = Math.max(1, Math.min(doc.lines, lineNumber));
  const activeBlock = findActiveNamespaceBlock(localSymbols, clampedLine);

  const targetMap = importKind === 'function' ? activeBlock.functionImports : activeBlock.imports;
  const existing = targetMap.get(shortName);
  if (existing && existing.toLowerCase() === cleanFqcn.toLowerCase()) {
    return null;
  }

  const useStatement =
    importKind === 'function' ? `use function ${cleanFqcn};` : `use ${cleanFqcn};`;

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
