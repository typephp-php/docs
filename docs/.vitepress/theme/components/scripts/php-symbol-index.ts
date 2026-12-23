import { Text, type ChangeSpec } from '@codemirror/state';
import {
  SKIP_TYPE_BASES,
  buildSpecializedType,
  extractInlineVarType,
  extractLeadingTypeExpr,
  extractParamDocTag,
  extractShapeFields,
  formatMagicMethodDetail,
  formatMagicPropDetail,
  hashContent,
  matchTemplatePattern,
  mergeShapeTypes,
  parseCallableTypeExpr,
  parseDocblockTags,
  parseGenericTypeExpr,
  parseMagicMethodLine,
  parseMagicPropertyLine,
  parseParamListStrings,
  parseTypeAliasDecl,
  parseTypeAliasImport,
  readBalancedGroup,
  splitCallArgs,
  splitTopLevelChar,
  splitTopLevelCommas,
  splitTopLevelOp,
  stripLeadingAttributes,
  stripLineNonCode,
  stripNullable,
  substituteTemplates,
  unwrapArrayElementType,
  unwrapArrayKeyType,
  type ParsedDocblockTag,
} from './php-type-algebra';

export type Visibility = 'public' | 'protected' | 'private';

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
  visibility?: Visibility;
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
  visibility?: Visibility;
  setVisibility?: Visibility;
  isReadonly?: boolean;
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
  visibility?: Visibility;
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
  isReadonly?: boolean;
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
  aliases?: IndexedTypeAlias[];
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
  templateParams?: string[];
  zeroArgs: boolean;
  isBuiltin?: boolean;
}

export interface IndexedConstant {
  name: string;
  fqcn: string;
  namespace: string;
  sourceFile: string;
  line: number;
  signature: string;
  isBuiltin?: boolean;
}

export interface IndexedTypeAlias {
  name: string;
  sourceFile: string;
  line: number;
  signature: string;
  docType: string;
  scopeKind?: 'class' | 'function' | 'method' | 'closure' | 'file';
  scopeStartLine?: number;
  scopeEndLine?: number;
  ownerFqcn?: string;
  ownerMethod?: string;
  ownerFunction?: string;
  templateParams?: string[];
  templateDecls?: string[];
  templateDefaults?: Record<string, string>;
  isImport?: boolean;
  importedFrom?: string;
  importedFromKind?: 'class' | 'function' | 'method';
  importedFromMethod?: string;
  importedAlias?: string;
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
  kind: 'assign' | 'method' | 'expr' | 'foreachElem' | 'destructure' | 'arrayPush' | 'closureBody';
  typeExpr?: string;
  methodName?: string;
  argsText?: string;
  sourceExpr?: string;
  keyVarName?: string;
  pushKeyIsString?: boolean;
  destructureTargets?: Array<{ varName: string; keyExpr: string }>;
  closureParams?: MemberParam[];
  closureReturnExpr?: string;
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
  paramNames?: string[];
  closureStartCol?: number;
  aliases?: IndexedTypeAlias[];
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
  typeAliasesList: IndexedTypeAlias[];
  scopes: VariableScope[];
  globalScope: VariableScope;
  templates: Set<string>;
}

export interface WasmSerializedMethod {
  name: string;
  file: string;
  line: number;
  isStatic: boolean;
  visibility?: Visibility;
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
  visibility?: Visibility;
  setVisibility?: Visibility;
  isReadonly?: boolean;
  signature: string;
  rawType?: string | null;
  docType?: string | null;
}

export interface WasmSerializedConst {
  name: string;
  file: string;
  line: number;
  kind: 'constant' | 'case';
  visibility?: Visibility;
  signature: string;
}

export interface WasmSerializedClass {
  name: string;
  fqcn: string;
  namespace: string;
  file: string;
  line: number;
  kind: 'class' | 'interface' | 'trait' | 'enum';
  isReadonly?: boolean;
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
  templateParams?: string[];
  zeroArgs: boolean;
  isBuiltin?: boolean;
}

export interface WasmSerializedConstant {
  name: string;
  fqcn: string;
  namespace: string;
  file: string;
  line: number;
  signature: string;
  isBuiltin?: boolean;
}

export interface WasmSerializedTypeAlias {
  name: string;
  file: string;
  line: number;
  signature: string;
  docType: string;
  scopeKind?: 'class' | 'function' | 'method' | 'closure' | 'file';
  scopeStartLine?: number;
  scopeEndLine?: number;
  ownerFqcn?: string | null;
  ownerMethod?: string | null;
  ownerFunction?: string | null;
  templateParams?: string[];
  templateDecls?: string[];
  templateDefaults?: Record<string, string>;
  isImport?: boolean;
  importedFrom?: string | null;
  importedFromKind?: 'class' | 'function' | 'method' | null;
  importedFromMethod?: string | null;
  importedAlias?: string | null;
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

export interface TphpCompletionPayload {
  from: number;
  to: number;
  inTypePosition: boolean;
  items: Array<{
    label: string;
    kind: number;
    detail: string;
    insertText: string;
    additionalEdits: Array<{ from: number; to: number; insert: string }>;
  }>;
}

export interface ProjectContextProvider {
  files?: Record<string, string>;
  activeFile?: string;
  wasmSymbols?: WasmProjectSymbols | null;
  completeTphp?: (
    code: string,
    activeFile: string,
    files: Record<string, string>,
    line0: number,
    utf16Col: number
  ) => Promise<TphpCompletionPayload>;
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
  allTypeAliasesList: IndexedTypeAlias[];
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
  templateNames: Set<string>,
  aliasNames?: Set<string>
): string {
  const trimmed = rawType.trim();
  if (!trimmed) return rawType;

  const unionParts = splitTopLevelChar(trimmed, '|');
  if (unionParts.length > 1) {
    return unionParts.map((p) => resolveTypeInBlock(p, block, templateNames, aliasNames)).join('|');
  }

  const interParts = splitTopLevelChar(trimmed, '&');
  if (interParts.length > 1) {
    return interParts.map((p) => resolveTypeInBlock(p, block, templateNames, aliasNames)).join('&');
  }

  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    return `(${resolveTypeInBlock(trimmed.slice(1, -1), block, templateNames, aliasNames)})`;
  }

  if (trimmed.startsWith('?')) {
    return `?${resolveTypeInBlock(trimmed.slice(1), block, templateNames, aliasNames)}`;
  }

  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    /^-?\d+(?:\.\d+)?$/.test(trimmed)
  ) {
    return trimmed;
  }

  const shapeMatch = /^(array|non-empty-array|object|stdClass)\{([\s\S]+)\}$/.exec(trimmed);
  if (shapeMatch) {
    const fields = splitTopLevelCommas(shapeMatch[2]).map((f) => {
      const fm = /^(['"]?[a-zA-Z0-9_-]+['"]?\??\s*:(?!:)\s*)([\s\S]+)$/.exec(f.trim());
      if (!fm) return f.trim();
      return `${fm[1]}${resolveTypeInBlock(fm[2], block, templateNames, aliasNames)}`;
    });
    return `${shapeMatch[1]}{${fields.join(', ')}}`;
  }

  if (trimmed.endsWith('[]')) {
    return `${resolveTypeInBlock(trimmed.slice(0, -2), block, templateNames, aliasNames)}[]`;
  }

  if (templateNames.has(trimmed) || aliasNames?.has(trimmed)) {
    return trimmed;
  }

  const parsed = parseGenericTypeExpr(trimmed);
  const lb = parsed.base.toLowerCase();
  const isSimpleIdent = /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(parsed.base);
  const keepAsIs =
    !isSimpleIdent ||
    SKIP_TYPE_BASES.has(lb) ||
    templateNames.has(parsed.base) ||
    Boolean(aliasNames?.has(parsed.base));

  const resolvedBase = keepAsIs ? parsed.base : resolveNameInBlock(parsed.base, block);

  if (parsed.args.length === 0) {
    return resolvedBase;
  }

  const resolvedArgs = parsed.args.map((a) =>
    resolveTypeInBlock(a, block, templateNames, aliasNames)
  );
  return `${resolvedBase}<${resolvedArgs.join(', ')}>`;
}

function extractDocblockAliases(
  tags: ParsedDocblockTag[],
  sourceFile: string,
  activeNs: NamespaceBlock,
  scopeMeta: {
    scopeKind: IndexedTypeAlias['scopeKind'];
    scopeStartLine: number;
    scopeEndLine: number;
    ownerFqcn?: string;
    ownerParent?: string;
    ownerMethod?: string;
    ownerFunction?: string;
  },
  inheritedTemplates: Set<string>,
  inheritedAliases: Set<string>
): IndexedTypeAlias[] {
  const results: IndexedTypeAlias[] = [];
  const localNames = new Set<string>(inheritedAliases);
  const parsedDecls: Array<{ line: number; decl: NonNullable<ReturnType<typeof parseTypeAliasDecl>> }> = [];
  const parsedImports: Array<{ line: number; imp: NonNullable<ReturnType<typeof parseTypeAliasImport>> }> = [];

  for (const pt of tags) {
    if (/@(?:phpstan-|psalm-)?type$/.test(pt.tag)) {
      const decl = parseTypeAliasDecl(pt.body);
      if (decl) {
        localNames.add(decl.name);
        parsedDecls.push({ line: pt.line, decl });
      }
    } else if (/@(?:phpstan-|psalm-)?import-type$/.test(pt.tag)) {
      const imp = parseTypeAliasImport(pt.body);
      if (imp) {
        localNames.add(imp.localName);
        parsedImports.push({ line: pt.line, imp });
      }
    }
  }

  for (const { line, decl } of parsedDecls) {
    const tmplSet = new Set<string>([...inheritedTemplates, ...decl.templateParams]);
    const resolvedDoc = decl.typeExpr
      ? resolveTypeInBlock(decl.typeExpr, activeNs, tmplSet, localNames)
      : '';
    const resolvedDefaults: Record<string, string> = {};
    for (const [k, v] of Object.entries(decl.templateDefaults)) {
      resolvedDefaults[k] = resolveTypeInBlock(v, activeNs, tmplSet, localNames);
    }
    const header =
      decl.templateDecls.length > 0
        ? `${decl.name}<${decl.templateDecls.join(', ')}>`
        : decl.name;

    results.push({
      name: decl.name,
      sourceFile,
      line,
      signature: decl.typeExpr ? `type ${header} = ${decl.typeExpr}` : `type ${header}`,
      docType: resolvedDoc,
      scopeKind: scopeMeta.scopeKind,
      scopeStartLine: scopeMeta.scopeStartLine,
      scopeEndLine: scopeMeta.scopeEndLine,
      ownerFqcn: scopeMeta.ownerFqcn,
      ownerMethod: scopeMeta.ownerMethod,
      ownerFunction: scopeMeta.ownerFunction,
      templateParams: decl.templateParams,
      templateDecls: decl.templateDecls,
      templateDefaults: resolvedDefaults,
      isImport: false,
    });
  }

  for (const { line, imp } of parsedImports) {
    let resolvedFrom = imp.fromTarget;
    const lowerTarget = imp.fromTarget.toLowerCase();

    if (imp.fromKind === 'function') {
      if (imp.fromTarget.startsWith('\\')) {
        resolvedFrom = imp.fromTarget.replace(/^\\+/, '');
      } else if (!imp.fromTarget.includes('\\')) {
        const fnImp = activeNs.functionImports.get(imp.fromTarget);
        resolvedFrom =
          fnImp || (activeNs.name ? `${activeNs.name}\\${imp.fromTarget}` : imp.fromTarget);
      } else {
        resolvedFrom = resolveNameInBlock(imp.fromTarget, activeNs);
      }
    } else if ((lowerTarget === 'self' || lowerTarget === 'static') && scopeMeta.ownerFqcn) {
      resolvedFrom = scopeMeta.ownerFqcn;
    } else if (lowerTarget === 'parent' && scopeMeta.ownerParent) {
      resolvedFrom = scopeMeta.ownerParent;
    } else {
      resolvedFrom = resolveNameInBlock(imp.fromTarget, activeNs);
    }

    const fromDisp =
      imp.fromKind === 'function'
        ? `function ${imp.fromTarget}`
        : imp.fromKind === 'method'
          ? `${imp.fromTarget}::${imp.fromMethod}`
          : imp.fromTarget;

    results.push({
      name: imp.localName,
      sourceFile,
      line,
      signature: `import-type ${imp.importedAlias} from ${fromDisp}${
        imp.localName !== imp.importedAlias ? ` as ${imp.localName}` : ''
      }`,
      docType: '',
      scopeKind: scopeMeta.scopeKind,
      scopeStartLine: scopeMeta.scopeStartLine,
      scopeEndLine: scopeMeta.scopeEndLine,
      ownerFqcn: scopeMeta.ownerFqcn,
      ownerMethod: scopeMeta.ownerMethod,
      ownerFunction: scopeMeta.ownerFunction,
      isImport: true,
      importedFrom: resolvedFrom,
      importedFromKind: imp.fromKind,
      importedFromMethod: imp.fromMethod,
      importedAlias: imp.importedAlias,
    });
  }

  return results;
}

function extractHeritageTargets(tail: string, block: NamespaceBlock, out: string[]): void {
  const cleanTail = stripGenericAngles(tail);
  const extMatch = /\bextends\s+([A-Za-z0-9_\\,\s]+)/.exec(cleanTail);
  if (extMatch) {
    const beforeImpl = extMatch[1].split(/\bimplements\b/)[0] || '';
    for (const raw of beforeImpl.split(',')) {
      const token = raw.trim().split(/\s+/)[0];
      if (token && /^[\\A-Za-z_][\\A-Za-z0-9_]*$/.test(token)) {
        out.push(resolveNameInBlock(token, block));
      }
    }
  }

  const implMatch = /\bimplements\s+([A-Za-z0-9_\\,\s]+)/.exec(cleanTail);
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
    aliases: cls.aliases ? [...cls.aliases] : undefined,
  };
}

function parseMemberVisibility(modifiersText: string): Visibility {
  const cleaned = modifiersText.replace(/\b(?:public|protected|private)\s*\(\s*set\s*\)/g, ' ');
  if (/\bprivate\b/.test(cleaned)) return 'private';
  if (/\bprotected\b/.test(cleaned)) return 'protected';
  return 'public';
}

function parsePropertyVisibilities(
  modifiersText: string,
  isReadonlyClass: boolean
): { visibility: Visibility; setVisibility: Visibility; isReadonly: boolean } {
  let explicitSet: Visibility | null = null;
  if (/\bprivate\s*\(\s*set\s*\)/.test(modifiersText)) explicitSet = 'private';
  else if (/\bprotected\s*\(\s*set\s*\)/.test(modifiersText)) explicitSet = 'protected';
  else if (/\bpublic\s*\(\s*set\s*\)/.test(modifiersText)) explicitSet = 'public';

  const visibility = parseMemberVisibility(modifiersText);
  const cleaned = modifiersText.replace(/\b(?:public|protected|private)\s*\(\s*set\s*\)/g, ' ');
  const isReadonly = isReadonlyClass || /\breadonly\b/.test(cleaned);
  const setVisibility: Visibility =
    explicitSet ?? (isReadonly && visibility === 'public' ? 'protected' : visibility);

  return { visibility, setVisibility, isReadonly };
}

function formatPropertyDetail(
  rawType: string | undefined,
  ownerName: string,
  visibility: Visibility,
  setVisibility: Visibility,
  isReadonly?: boolean
): string {
  const shortType = rawType ? rawType.split('\\').pop() || rawType : '';
  const asymTag =
    setVisibility !== visibility
      ? `${setVisibility}(set)`
      : isReadonly
        ? 'readonly'
        : visibility !== 'public'
          ? visibility
          : '';

  if (shortType && asymTag) return `${shortType} · ${asymTag}`;
  if (shortType) return `${shortType} · ${ownerName}`;
  return asymTag ? `${asymTag} · ${ownerName}` : ownerName;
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
      visibility: m.visibility || 'public',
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
      visibility: sm.visibility || 'public',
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
    const vis = p.visibility || 'public';
    const setVis = p.setVisibility || vis;
    properties.set(p.name, {
      name: p.name,
      file: p.file,
      line: p.line,
      ownerFqcn: raw.fqcn,
      isStatic: false,
      visibility: vis,
      setVisibility: setVis,
      isReadonly: p.isReadonly,
      signature: p.signature,
      detail: formatPropertyDetail(rt, raw.name, vis, setVis, p.isReadonly),
      rawType: rt,
      docType: p.docType || undefined,
    });
  }

  const staticProperties = new Map<string, IndexedProperty>();
  for (const sp of raw.staticProperties || []) {
    const rt = sp.rawType || undefined;
    const vis = sp.visibility || 'public';
    const setVis = sp.setVisibility || vis;
    staticProperties.set(sp.name, {
      name: sp.name,
      file: sp.file,
      line: sp.line,
      ownerFqcn: raw.fqcn,
      isStatic: true,
      visibility: vis,
      setVisibility: setVis,
      isReadonly: sp.isReadonly,
      signature: sp.signature,
      detail: formatPropertyDetail(rt, raw.name, vis, setVis, sp.isReadonly),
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
      visibility: c.visibility || 'public',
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
      visibility: 'public',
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
    isReadonly: raw.isReadonly,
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
    } else {
      target.methods.set(name, { ...wm, ownerFqcn: target.fqcn });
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
    } else {
      target.staticMethods.set(name, { ...wm, ownerFqcn: target.fqcn });
    }
  }

  for (const [name, wp] of wasmCls.properties) {
    const existing = target.properties.get(name);
    if (existing) {
      if (!existing.rawType && wp.rawType) existing.rawType = wp.rawType;
      if (!existing.docType && wp.docType) existing.docType = wp.docType;
    } else {
      target.properties.set(name, { ...wp, ownerFqcn: target.fqcn });
    }
  }

  for (const [name, wp] of wasmCls.staticProperties) {
    const existing = target.staticProperties.get(name);
    if (existing) {
      if (!existing.rawType && wp.rawType) existing.rawType = wp.rawType;
      if (!existing.docType && wp.docType) existing.docType = wp.docType;
    } else {
      target.staticProperties.set(name, { ...wp, ownerFqcn: target.fqcn });
    }
  }

  for (const [name, wc] of wasmCls.constants) {
    if (!target.constants.has(name)) {
      target.constants.set(name, { ...wc, ownerFqcn: target.fqcn });
    }
  }
  for (const [name, wec] of wasmCls.cases) {
    if (!target.cases.has(name)) {
      target.cases.set(name, { ...wec, ownerFqcn: target.fqcn });
    }
  }
}

interface PendingGroupUse {
  baseKind: string;
  prefix: string;
  indent: string;
  buffer: string;
}

interface PendingFnSignature {
  fnName: string;
  isClosure: boolean;
  isStatic: boolean;
  visibility: Visibility;
  hostClass: IndexedClass | null;
  startLine: number;
  parenDepth: number;
  fnDocParams: Map<string, { type: string; prio: number }>;
  fnTmpls: Set<string>;
  fnAliases: Set<string>;
  methodTmpls: string[];
  docRetType?: string;
  nativeRetType?: string;
  params: MemberParam[];
  scope: VariableScope;
  paramsDone: boolean;
  registeredMethod: IndexedMethod | null;
  registeredFn: IndexedFunction | null;
  signatureHeader: string;
  outerScope: VariableScope;
  assignedVarName?: string;
  closureEvent?: InferenceEvent;
}

interface PendingStatement {
  startLine: number;
  text: string;
  isForeach: boolean;
  parenDepth: number;
  bracketDepth: number;
}

function registerGroupUseItems(
  activeNs: NamespaceBlock,
  baseKind: string,
  prefix: string,
  body: string
): void {
  for (const rawItem of body.split(',')) {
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
}

function parseParameterFragment(
  rawFrag: string,
  lineNum: number,
  sourceFile: string,
  activeNs: NamespaceBlock,
  pendingSig: PendingFnSignature,
  inlineVarType?: string
): void {
  const cleaned = stripLeadingAttributes(rawFrag).trim();
  if (!cleaned) return;

  const varMatch = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(cleaned);
  if (!varMatch) return;

  const paramName = varMatch[1];
  const beforeVar = cleaned.slice(0, varMatch.index).trim();
  const hasVisibility =
    /\b(?:public|protected|private)(?:\s*\(\s*set\s*\))?\b/.test(beforeVar) ||
    /\breadonly\b/.test(beforeVar);

  const typePart = beforeVar
    .replace(/\b(?:public|protected|private|readonly|static)\b/g, ' ')
    .replace(/\b(?:private|protected)\s*\(\s*set\s*\)/g, ' ')
    .replace(/^\s*out\s+/i, '')
    .replace(/&\s*$/, '')
    .replace(/\.\.\.\s*$/, '')
    .trim();

  const nativeType = typePart
    ? resolveTypeInBlock(typePart, activeNs, pendingSig.fnTmpls, pendingSig.fnAliases)
    : undefined;
  const docParamType = pendingSig.fnDocParams.get(paramName)?.type;
  const effectiveDoc = inlineVarType ?? docParamType;
  const effectiveType = effectiveDoc ?? nativeType ?? null;

  pendingSig.params.push({ name: paramName, type: effectiveType });

  const vKey = `$${paramName}`;
  recordVar(pendingSig.scope, vKey);
  pendingSig.scope.varDeclLines.set(vKey, lineNum);
  if (!pendingSig.scope.paramNames) pendingSig.scope.paramNames = [];
  pendingSig.scope.paramNames.push(vKey);
  if (effectiveType && !pendingSig.scope.varTypes.has(vKey)) {
    pendingSig.scope.varTypes.set(vKey, effectiveType);
  }

  if (hasVisibility && pendingSig.hostClass && pendingSig.fnName === '__construct') {
    const { visibility, setVisibility, isReadonly } = parsePropertyVisibilities(
      beforeVar,
      Boolean(pendingSig.hostClass.isReadonly)
    );
    const sigPart = cleaned.replace(/\s*=[\s\S]*$/, '').trim();
    pendingSig.hostClass.properties.set(paramName, {
      name: paramName,
      file: sourceFile,
      line: lineNum,
      ownerFqcn: pendingSig.hostClass.fqcn,
      isStatic: false,
      visibility,
      setVisibility,
      isReadonly,
      signature: sigPart,
      detail: formatPropertyDetail(
        effectiveType ?? undefined,
        pendingSig.hostClass.name,
        visibility,
        setVisibility,
        isReadonly
      ),
      rawType: effectiveType ?? undefined,
      docType: effectiveDoc,
    });
  }
}

function finalizePendingSignature(
  pendingSig: PendingFnSignature,
  symbols: FileSymbolIndex,
  activeNs: NamespaceBlock,
  sourceFile: string
): void {
  if (pendingSig.registeredMethod || pendingSig.registeredFn) return;
  const effectiveRet = pendingSig.docRetType ?? pendingSig.nativeRetType;
  const zeroArgs = pendingSig.params.length === 0;
  const paramsSig = pendingSig.params
    .map((p) => (p.type ? `${p.type.split('\\').pop() || p.type} $${p.name}` : `$${p.name}`))
    .join(', ');
  const fullSig = `${pendingSig.signatureHeader}(${paramsSig})${pendingSig.nativeRetType ? `: ${pendingSig.nativeRetType}` : ''}`;

  if (pendingSig.hostClass && pendingSig.fnName) {
    if (!pendingSig.fnName.startsWith('__') || pendingSig.fnName === '__construct') {
      const info: IndexedMethod = {
        name: pendingSig.fnName,
        file: sourceFile,
        line: pendingSig.startLine,
        ownerFqcn: pendingSig.hostClass.fqcn,
        isStatic: pendingSig.isStatic,
        visibility: pendingSig.visibility,
        signature: fullSig,
        detail: formatMethodCompletionDetail(
          pendingSig.hostClass.name,
          pendingSig.isStatic,
          pendingSig.params,
          effectiveRet
        ),
        zeroArgs,
        returnType: effectiveRet,
        docType: pendingSig.docRetType,
        params: pendingSig.params,
        templateParams:
          pendingSig.methodTmpls.length > 0 ? pendingSig.methodTmpls : undefined,
      };
      if (pendingSig.isStatic) pendingSig.hostClass.staticMethods.set(pendingSig.fnName, info);
      else pendingSig.hostClass.methods.set(pendingSig.fnName, info);
      pendingSig.registeredMethod = info;
    }
  } else if (!pendingSig.hostClass && pendingSig.fnName) {
    const fnFqcn = activeNs.name ? `${activeNs.name}\\${pendingSig.fnName}` : pendingSig.fnName;
    const fnEntry: IndexedFunction = {
      name: pendingSig.fnName,
      fqcn: fnFqcn,
      namespace: activeNs.name,
      sourceFile,
      line: pendingSig.startLine,
      signature: fullSig,
      returnType: effectiveRet,
      docType: pendingSig.docRetType,
      params: pendingSig.params,
      templateParams:
        pendingSig.methodTmpls.length > 0 ? pendingSig.methodTmpls : undefined,
      zeroArgs,
    };
    symbols.functions.set(fnFqcn.toLowerCase(), fnEntry);
    symbols.functionsByShort.set(pendingSig.fnName, fnEntry);
    pendingSig.registeredFn = fnEntry;
  }

  if (pendingSig.isClosure && pendingSig.assignedVarName) {
    const paramTypesStr = pendingSig.params
      .map((p) => (p.type ? `${p.type} $${p.name}` : `mixed $${p.name}`))
      .join(', ');
    const retStr = pendingSig.docRetType ?? pendingSig.nativeRetType;
    if (retStr) {
      const closureType = `Closure(${paramTypesStr}): ${retStr}`;
      pendingSig.outerScope.varTypes.set(pendingSig.assignedVarName, closureType);
      const ev: InferenceEvent = {
        line: pendingSig.startLine,
        varName: pendingSig.assignedVarName,
        kind: 'assign',
        typeExpr: closureType,
      };
      pendingSig.outerScope.events.push(ev);
      pendingSig.closureEvent = ev;
    } else {
      const ev: InferenceEvent = {
        line: pendingSig.startLine,
        varName: pendingSig.assignedVarName,
        kind: 'closureBody',
        closureParams: pendingSig.params,
      };
      pendingSig.outerScope.events.push(ev);
      pendingSig.closureEvent = ev;
    }
  }
}

function applyPostParenModifiers(
  afterCloseParen: string,
  pendingSig: PendingFnSignature,
  currentScope: VariableScope,
  activeNs: NamespaceBlock
): void {
  const useMatch = /\buse\s*\(([^)]*)\)/.exec(afterCloseParen);
  if (useMatch) {
    const useVarRegex = /\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
    let um: RegExpExecArray | null;
    while ((um = useVarRegex.exec(useMatch[1])) !== null) {
      const v = '$' + um[1];
      recordVar(pendingSig.scope, v);
      const outerType = currentScope.varTypes.get(v);
      if (outerType) pendingSig.scope.varTypes.set(v, outerType);
      const outerLine = currentScope.varDeclLines.get(v);
      if (outerLine !== undefined) pendingSig.scope.varDeclLines.set(v, outerLine);
    }
  }

  if (!pendingSig.nativeRetType) {
    const nativeRet = /:\s*([?\\A-Za-z0-9_|&()]+)/.exec(afterCloseParen);
    if (nativeRet) {
      pendingSig.nativeRetType = resolveTypeInBlock(
        nativeRet[1],
        activeNs,
        pendingSig.fnTmpls,
        pendingSig.fnAliases
      );
      const effectiveRet = pendingSig.docRetType ?? pendingSig.nativeRetType;
      if (pendingSig.registeredMethod) {
        if (!pendingSig.registeredMethod.returnType) {
          pendingSig.registeredMethod.returnType = effectiveRet;
          pendingSig.registeredMethod.detail = formatMethodCompletionDetail(
            pendingSig.hostClass?.name || '',
            pendingSig.isStatic,
            pendingSig.params,
            effectiveRet
          );
        }
        if (!pendingSig.registeredMethod.signature.includes('):')) {
          pendingSig.registeredMethod.signature += `: ${pendingSig.nativeRetType}`;
        }
      } else if (pendingSig.registeredFn) {
        if (!pendingSig.registeredFn.returnType) {
          pendingSig.registeredFn.returnType = effectiveRet;
        }
        if (!pendingSig.registeredFn.signature.includes('):')) {
          pendingSig.registeredFn.signature += `: ${pendingSig.nativeRetType}`;
        }
      }
      if (pendingSig.isClosure && pendingSig.assignedVarName && pendingSig.nativeRetType) {
        const paramTypesStr = pendingSig.params
          .map((p) => (p.type ? `${p.type} $${p.name}` : `mixed $${p.name}`))
          .join(', ');
        const retStr = pendingSig.docRetType ?? pendingSig.nativeRetType;
        const closureType = `Closure(${paramTypesStr}): ${retStr}`;
        pendingSig.outerScope.varTypes.set(pendingSig.assignedVarName, closureType);
        if (pendingSig.closureEvent) {
          pendingSig.closureEvent.kind = 'assign';
          pendingSig.closureEvent.typeExpr = closureType;
        }
      }
    }
  }
}

function parseDestructureTargets(
  lhsInner: string
): Array<{ varName: string; keyExpr: string }> {
  const targets: Array<{ varName: string; keyExpr: string }> = [];
  const parts = splitTopLevelCommas(lhsInner);
  let pos = 0;

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) {
      pos++;
      continue;
    }
    const keyed = /^(['"]?[a-zA-Z0-9_-]+['"]?)\s*=>\s*&?(\$[a-zA-Z_][a-zA-Z0-9_]*)$/.exec(trimmed);
    if (keyed) {
      targets.push({ varName: keyed[2], keyExpr: keyed[1] });
      continue;
    }
    const positional = /^&?(\$[a-zA-Z_][a-zA-Z0-9_]*)$/.exec(trimmed);
    if (positional) {
      targets.push({ varName: positional[1], keyExpr: String(pos) });
    }
    pos++;
  }
  return targets;
}

function analyzeStatementForInference(
  rawStmt: string,
  lineNum: number,
  targetVarScope: VariableScope,
  activeNs: NamespaceBlock,
  _symbols: FileSymbolIndex
): void {
  const stmt = rawStmt
    .replace(/\s+/g, ' ')
    .replace(/\s*(\??->)\s*/g, '$1')
    .trim();
  if (!stmt) return;

  const foreachMatch =
    /^foreach\s*\(\s*([\s\S]+?)\s+as\s+(?:(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=>\s*)?&?(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\)/.exec(
      stmt
    );
  if (foreachMatch) {
    const keyVar = foreachMatch[2];
    const valVar = foreachMatch[3];
    if (keyVar && !targetVarScope.varDeclLines.has(keyVar)) {
      targetVarScope.varDeclLines.set(keyVar, lineNum);
    }
    if (!targetVarScope.varDeclLines.has(valVar)) {
      targetVarScope.varDeclLines.set(valVar, lineNum);
    }
    targetVarScope.events.push({
      line: lineNum,
      varName: valVar,
      keyVarName: keyVar,
      kind: 'foreachElem',
      sourceExpr: foreachMatch[1].trim(),
    });
    return;
  }

  const bracketDestr = /^\[([\s\S]+?)\]\s*=\s*([\s\S]+?)\s*;?$/.exec(stmt);
  const listDestr = !bracketDestr
    ? /^list\s*\(([\s\S]+?)\)\s*=\s*([\s\S]+?)\s*;?$/.exec(stmt)
    : null;
  const destrMatch = bracketDestr || listDestr;
  if (destrMatch) {
    const targets = parseDestructureTargets(destrMatch[1]);
    if (targets.length > 0) {
      for (const t of targets) {
        if (!targetVarScope.varDeclLines.has(t.varName)) {
          targetVarScope.varDeclLines.set(t.varName, lineNum);
        }
      }
      targetVarScope.events.push({
        line: lineNum,
        varName: targets[0].varName,
        kind: 'destructure',
        destructureTargets: targets,
        sourceExpr: destrMatch[2].trim(),
      });
    }
    return;
  }

  const arrPushMatch =
    /^(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*\[([^\]]*)\]\s*=\s*([\s\S]+?)\s*;?$/.exec(stmt);
  if (arrPushMatch) {
    const keyPart = arrPushMatch[2].trim();
    targetVarScope.events.push({
      line: lineNum,
      varName: arrPushMatch[1],
      kind: 'arrayPush',
      pushKeyIsString: keyPart.startsWith("'") || keyPart.startsWith('"'),
      sourceExpr: arrPushMatch[3].trim(),
    });
    return;
  }

  const typedLocalMatch =
    /^((?:\?\s*)?[\\A-Za-z_][\\A-Za-z0-9_-]*(?:<[^>]+>|\{[^}]+\})?(?:\[\])*)\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)(?:\s*=\s*([\s\S]+?))?\s*;?$/.exec(stmt);
  if (
    typedLocalMatch &&
    typedLocalMatch[2] !== '$this' &&
    !NON_CALL_KEYWORDS.has(typedLocalMatch[1].toLowerCase()) &&
    !/^(?:type|import|const|public|protected|private|static|readonly|final|abstract)$/i.test(typedLocalMatch[1])
  ) {
    const resolvedLocal = resolveTypeInBlock(typedLocalMatch[1], activeNs, new Set());
    const varName = typedLocalMatch[2];
    recordVar(targetVarScope, varName);
    targetVarScope.varTypes.set(varName, resolvedLocal);
    if (!targetVarScope.varDeclLines.has(varName)) {
      targetVarScope.varDeclLines.set(varName, lineNum);
    }
    targetVarScope.events.push({ line: lineNum, varName, kind: 'assign', typeExpr: resolvedLocal });
    if (typedLocalMatch[3]) {
      targetVarScope.events.push({ line: lineNum, varName, kind: 'expr', sourceExpr: typedLocalMatch[3].trim() });
    }
    return;
  }

  const assignMatch = /^(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*([\s\S]+?)\s*;?$/.exec(stmt);
  if (assignMatch && assignMatch[1] !== '$this') {
    const varName = assignMatch[1];
    const rhs = assignMatch[2].trim();
    if (!targetVarScope.varDeclLines.has(varName)) {
      targetVarScope.varDeclLines.set(varName, lineNum);
    }

    const explicitType = targetVarScope.varTypes.get(varName);
    if (explicitType && explicitType.includes('<')) {
      targetVarScope.events.push({
        line: lineNum,
        varName,
        kind: 'assign',
        typeExpr: resolveTypeInBlock(explicitType, activeNs, new Set()),
      });
    }

    targetVarScope.events.push({
      line: lineNum,
      varName,
      kind: 'expr',
      sourceExpr: rhs,
    });
    return;
  }

  const methodCallLine =
    /^(\$[a-zA-Z_][a-zA-Z0-9_]*)\??->([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([\s\S]*)\)\s*;?$/.exec(stmt);
  if (methodCallLine) {
    targetVarScope.events.push({
      line: lineNum,
      varName: methodCallLine[1],
      kind: 'method',
      methodName: methodCallLine[2],
      argsText: (methodCallLine[3] || '').trim(),
    });
  }
}

function updateParenBracketDepth(
  text: string,
  state: { parenDepth: number; bracketDepth: number }
): void {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') state.parenDepth++;
    else if (ch === ')') state.parenDepth = Math.max(0, state.parenDepth - 1);
    else if (ch === '[') state.bracketDepth++;
    else if (ch === ']') state.bracketDepth = Math.max(0, state.bracketDepth - 1);
  }
}

function stripGenericAngles(input: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const prev = i > 0 ? input[i - 1] : '';
    if (ch === '<' && input[i + 1] !== '=' && input[i + 1] !== '<') {
      depth++;
      continue;
    }
    if (ch === '>' && depth > 0 && prev !== '-' && prev !== '=') {
      depth--;
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

function parseTphpTemplateHeader(rawInner: string): { params: string[]; decls: string[] } {
  const params: string[] = [];
  const decls: string[] = [];
  for (const part of splitTopLevelCommas(rawInner)) {
    const clean = part.trim().replace(/^(?:covariant|contravariant)\s+/i, '');
    const m = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(clean);
    if (!m) continue;
    params.push(m[1]);
    decls.push(part.trim());
  }
  return { params, decls };
}

function extractTphpPropertyDecl(codeText: string): {
  modifiers: string;
  typeExpr?: string;
  name: string;
  signature: string;
} | null {
  const modMatch =
    /^\s*((?:(?:public|protected|private)(?:\s*\(\s*set\s*\))?|var|readonly|static|final|abstract)\s+)/.exec(
      codeText
    );
  if (!modMatch) return null;
  let pos = 0;
  let modifiers = '';
  while (pos < codeText.length) {
    const sub = codeText.slice(pos);
    const nextMod =
      /^((?:(?:public|protected|private)(?:\s*\(\s*set\s*\))?|var|readonly|static|final|abstract)\s+)/.exec(
        sub
      );
    if (!nextMod) break;
    modifiers += nextMod[1];
    pos += nextMod[1].length;
  }
  const rest = codeText.slice(pos);
  if (/^(?:function|fn|const|class|interface|trait|enum)\b/.test(rest)) return null;

  const varMatch = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(rest);
  if (!varMatch) return null;
  const typeExpr = rest.slice(0, varMatch.index).trim() || undefined;
  return {
    modifiers: modifiers.trim(),
    typeExpr,
    name: varMatch[1],
    signature: `${modifiers.trim()}${typeExpr ? ` ${typeExpr}` : ''} $${varMatch[1]}`,
  };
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
    typeAliasesList: [],
    scopes: [globalScope],
    globalScope,
    templates: new Set(),
  };

  let activeNs: NamespaceBlock = implicitNs;
  let pendingBracketNs: NamespaceBlock | null = null;
  let pendingGroupUse: PendingGroupUse | null = null;
  let pendingSig: PendingFnSignature | null = null;
  let pendingStmt: PendingStatement | null = null;
  let braceDepth = 0;
  const blockState = { inBlock: false };
  const scopeStack: VariableScope[] = [globalScope];
  let pendingClass: IndexedClass | null = null;
  let activeClass: IndexedClass | null = null;
  let pendingDocblockLines: Array<{ line: number; text: string }> = [];
  let inDocblock = false;

  const registerAliases = (aliases: IndexedTypeAlias[]) => {
    for (const a of aliases) {
      symbols.typeAliasesList.push(a);
      const existing = symbols.typeAliases.get(a.name);
      if (!existing || (existing.isImport && !a.isImport)) {
        symbols.typeAliases.set(a.name, a);
      }
    }
  };

  const collectActiveAliasNames = (
    cls: IndexedClass | null,
    extra?: IndexedTypeAlias[]
  ): Set<string> => {
    const names = new Set<string>();
    if (cls?.aliases) for (const a of cls.aliases) names.add(a.name);
    for (const s of scopeStack) {
      if (s.aliases) for (const a of s.aliases) names.add(a.name);
    }
    if (extra) for (const a of extra) names.add(a.name);
    return names;
  };

  const processDocblockMeta = (parsedTags: ParsedDocblockTag[]) => {
    const current = scopeStack[scopeStack.length - 1];
    for (const pt of parsedTags) {
      if (/@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?$/.test(pt.tag)) {
        const tm = /^([A-Z][a-zA-Z0-9_]*)/.exec(pt.body);
        if (tm) symbols.templates.add(tm[1]);
      } else if (/@(?:phpstan-|psalm-)?var$/.test(pt.tag) && !pendingSig) {
        const parsedVarDoc = extractInlineVarType(pt.fullText);
        if (parsedVarDoc && parsedVarDoc.varName) {
          const activeAliasNames = collectActiveAliasNames(activeClass);
          const resolved = resolveTypeInBlock(
            parsedVarDoc.typeExpr,
            activeNs,
            new Set(),
            activeAliasNames
          );
          current.varTypes.set(parsedVarDoc.varName, resolved);
          if (!current.varDeclLines.has(parsedVarDoc.varName)) {
            current.varDeclLines.set(parsedVarDoc.varName, pt.line);
          }
        }
      }
    }
  };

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
      if (trimmed.includes('*/')) {
        inDocblock = false;
        processDocblockMeta(parseDocblockTags(pendingDocblockLines));
      }
      stripLineNonCode(text, blockState);
      continue;
    }

    const codeText = stripLineNonCode(text, blockState);
    const currentScope = scopeStack[scopeStack.length - 1];

    if (symbols.declareLine === null && /^\s*declare\s*\(/.test(codeText)) {
      symbols.declareLine = lineNum;
    }

    // 1. Multi-line / single-line GroupUse handling (never mutates braceDepth)
    if (pendingGroupUse) {
      activeNs.lastUseLine = lineNum;
      const closeIdx = codeText.indexOf('}');
      if (closeIdx !== -1) {
        pendingGroupUse.buffer += ' ' + codeText.slice(0, closeIdx);
        registerGroupUseItems(
          activeNs,
          pendingGroupUse.baseKind,
          pendingGroupUse.prefix,
          pendingGroupUse.buffer
        );
        pendingGroupUse = null;
      } else {
        pendingGroupUse.buffer += ' ' + codeText;
      }
      continue;
    }

    if (!activeClass && scopeStack.length === 1 && !pendingSig) {
      const groupUseStart =
        /^([ \t]*)use\s+(?:(function|const)\s+)?\\?([A-Za-z_][A-Za-z0-9_\\]*)\\\{([\s\S]*)$/.exec(
          codeText
        );
      if (groupUseStart) {
        const useIndent = groupUseStart[1];
        const baseKind = groupUseStart[2] || 'class';
        const prefix = groupUseStart[3];
        const rest = groupUseStart[4];
        activeNs.lastUseLine = lineNum;
        activeNs.lastUseIndent = useIndent;

        const closeIdx = rest.indexOf('}');
        if (closeIdx !== -1) {
          registerGroupUseItems(activeNs, baseKind, prefix, rest.slice(0, closeIdx));
        } else {
          pendingGroupUse = { baseKind, prefix, indent: useIndent, buffer: rest };
        }
        continue;
      }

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
        if (useKind === 'function') activeNs.functionImports.set(alias, fqcn);
        else if (useKind === 'const') activeNs.constImports.set(alias, fqcn);
        else activeNs.imports.set(alias, fqcn);
      }
    }

    // 2. Continue multi-line function/method signature & promoted properties
    if (pendingSig) {
      if (!pendingSig.paramsDone) {
        let paramInlineVarType: string | undefined;
        if (trimmed !== '' && !trimmed.startsWith('#[') && pendingDocblockLines.length > 0) {
          const paramTags = parseDocblockTags(pendingDocblockLines);
          for (const pt of paramTags) {
            if (/@(?:phpstan-|psalm-)?var$/.test(pt.tag)) {
              const parsed = extractInlineVarType(pt.fullText);
              if (parsed) {
                paramInlineVarType = resolveTypeInBlock(
                  parsed.typeExpr,
                  activeNs,
                  pendingSig.fnTmpls,
                  pendingSig.fnAliases
                );
                break;
              }
            }
          }
          pendingDocblockLines = [];
        }

        let closeParenPos = -1;
        for (let i = 0; i < codeText.length; i++) {
          if (codeText[i] === '(') pendingSig.parenDepth++;
          else if (codeText[i] === ')') {
            pendingSig.parenDepth--;
            if (pendingSig.parenDepth === 0) {
              closeParenPos = i;
              break;
            }
          }
        }

        const paramSegment =
          closeParenPos !== -1 ? codeText.slice(0, closeParenPos) : codeText;
        const frags = splitTopLevelCommas(paramSegment);
        for (let fi = 0; fi < frags.length; fi++) {
          parseParameterFragment(
            frags[fi],
            lineNum,
            sourceFile,
            activeNs,
            pendingSig,
            fi === 0 ? paramInlineVarType : undefined
          );
        }

        if (closeParenPos !== -1) {
          pendingSig.paramsDone = true;
          const afterClose = codeText.slice(closeParenPos + 1);
          applyPostParenModifiers(afterClose, pendingSig, currentScope, activeNs);
          finalizePendingSignature(pendingSig, symbols, activeNs, sourceFile);
        }
      } else {
        applyPostParenModifiers(codeText, pendingSig, currentScope, activeNs);
      }

      // Advance braces / semicolon if header ended on this line
      if (pendingSig.paramsDone) {
        const scanStart =
          codeText.includes(')') && !codeText.trimStart().startsWith('{')
            ? codeText.lastIndexOf(')') + 1
            : 0;
        for (let i = scanStart; i < codeText.length; i++) {
          const ch = codeText[i];
          if (ch === ';' && pendingSig) {
            pendingSig.scope.endLine = lineNum;
            if (pendingSig.scope.aliases) {
              for (const a of pendingSig.scope.aliases) a.scopeEndLine = lineNum;
            }
            pendingSig = null;
            break;
          } else if (ch === '{') {
            if (pendingSig) {
              pendingSig.scope.enterBraceDepth = braceDepth;
              scopeStack.push(pendingSig.scope);
              pendingSig = null;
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
              if (closed.aliases) {
                for (const a of closed.aliases) a.scopeEndLine = lineNum;
              }
            }
          }
        }
      }
      continue;
    }

    const currentNamespace = activeNs.name;

    if (pendingClass && !codeText.trimStart().startsWith('{')) {
      extractHeritageTargets(codeText, activeNs, pendingClass.parents);
    }

    // 3. Class / Interface / Trait / Enum declaration
    const classDeclMatch =
      /^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_][a-zA-Z0-9_]*)(.*)/.exec(
        codeText
      );
    if (classDeclMatch) {
      const kind = classDeclMatch[1] as IndexedClass['kind'];
      const name = classDeclMatch[2];
      const tail = classDeclMatch[3] || '';
      const beforeKind = codeText.slice(0, classDeclMatch.index + classDeclMatch[0].indexOf(kind));
      const isReadonlyClass = /\breadonly\b/.test(beforeKind);
      const parents: string[] = [];
      extractHeritageTargets(tail, activeNs, parents);

      const classDocTags = parseDocblockTags(pendingDocblockLines);
      const classDocStartLine = pendingDocblockLines[0]?.line ?? lineNum;
      const templateParams: string[] = [];
      const templateDecls: string[] = [];
      const trimmedTail = tail.trimStart();
      if (trimmedTail.startsWith('<')) {
        const closeAngle = readBalancedGroup(trimmedTail, 0, '<', '>');
        if (closeAngle !== -1) {
          const parsedTpl = parseTphpTemplateHeader(trimmedTail.slice(1, closeAngle));
          templateParams.push(...parsedTpl.params);
          templateDecls.push(...parsedTpl.decls);
        }
      }
      for (const pt of classDocTags) {
        if (/@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?$/.test(pt.tag)) {
          const tm = /^([A-Z][a-zA-Z0-9_]*)(.*)$/.exec(pt.body);
          if (tm && !templateParams.includes(tm[1])) {
            templateParams.push(tm[1]);
            const extra = tm[2].trim();
            templateDecls.push(extra ? `${tm[1]} ${extra}` : tm[1]);
          }
        }
      }
      const clsTmplSet = new Set(templateParams);

      const fqcn = currentNamespace ? `${currentNamespace}\\${name}` : name;
      const cleanSig = trimmed.replace(/\s*\{.*$/, '').trim();
      const heritageMatch = /\b(?:extends|implements)\b[\s\S]*/.exec(cleanSig);

      const classAliases = extractDocblockAliases(
        classDocTags,
        sourceFile,
        activeNs,
        {
          scopeKind: 'class',
          scopeStartLine: classDocStartLine,
          scopeEndLine: lines.length,
          ownerFqcn: fqcn,
          ownerParent: parents[0],
        },
        clsTmplSet,
        new Set()
      );
      registerAliases(classAliases);
      const clsAliasSet = new Set(classAliases.map((a) => a.name));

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
        isReadonly: isReadonlyClass,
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
        aliases: classAliases,
      };
      symbols.classes.set(name, pendingClass);
      symbols.classesByFqcn.set(fqcn.toLowerCase(), pendingClass);

      for (const pt of classDocTags) {
        const magicProp = parseMagicPropertyLine(pt.fullText);
        if (magicProp) {
          const resolvedPropType = resolveTypeInBlock(
            magicProp.type,
            activeNs,
            clsTmplSet,
            clsAliasSet
          );
          const accessTag =
            magicProp.access === 'property' ? 'property' : `property-${magicProp.access}`;
          pendingClass.properties.set(magicProp.name, {
            name: magicProp.name,
            file: sourceFile,
            line: pt.line,
            ownerFqcn: fqcn,
            isStatic: false,
            signature: `@${accessTag} ${magicProp.type} $${magicProp.name}`,
            detail: formatMagicPropDetail(magicProp, name),
            rawType: resolvedPropType,
            docType: resolvedPropType,
          });
        }

        const magicMethod = parseMagicMethodLine(pt.fullText);
        if (magicMethod) {
          const resolvedRet = resolveTypeInBlock(
            magicMethod.returnType,
            activeNs,
            clsTmplSet,
            clsAliasSet
          );
          const parsedMagicParams = parseParamListStrings(magicMethod.params).map((p) => ({
            name: p.name,
            type: p.type ? resolveTypeInBlock(p.type, activeNs, clsTmplSet, clsAliasSet) : null,
          }));
          const info: IndexedMethod = {
            name: magicMethod.name,
            file: sourceFile,
            line: pt.line,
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

    // 4. Consume pending docblock for member or variable assignment
    let memberDocTags: ParsedDocblockTag[] = [];
    let memberDocStartLine = lineNum;
    if (
      !classDeclMatch &&
      trimmed !== '' &&
      !trimmed.startsWith('#[') &&
      pendingDocblockLines.length > 0
    ) {
      memberDocTags = parseDocblockTags(pendingDocblockLines);
      memberDocStartLine = pendingDocblockLines[0]?.line ?? lineNum;
      const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
      if (assignMatch) {
        for (const pt of memberDocTags) {
          if (/@(?:phpstan-|psalm-)?var$/.test(pt.tag)) {
            const unnamedVar = extractInlineVarType(pt.fullText);
            if (unnamedVar) {
              const resolved = resolveTypeInBlock(
                unnamedVar.typeExpr,
                activeNs,
                new Set(),
                collectActiveAliasNames(activeClass)
              );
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
      }
      pendingDocblockLines = [];
    }

    // 5. Function / Method / Closure declaration (single-line OR multi-line)
    const fnHeadMatch = /\bfunction\s*(?:&?\s*([a-zA-Z_][a-zA-Z0-9_]*))?\s*([<(])/.exec(codeText);
    let fnOpenMatch: { index: number; length: number; name: string; genericInner: string } | null = null;
    if (fnHeadMatch) {
      const delimOffset = fnHeadMatch.index + fnHeadMatch[0].length - 1;
      if (fnHeadMatch[2] === '(') {
        fnOpenMatch = { index: fnHeadMatch.index, length: fnHeadMatch[0].length, name: fnHeadMatch[1] || '', genericInner: '' };
      } else {
        const closeAngle = readBalancedGroup(codeText, delimOffset, '<', '>');
        if (closeAngle !== -1) {
          const after = codeText.slice(closeAngle + 1);
          const parenAfter = /^\s*\(/.exec(after);
          if (parenAfter) {
            fnOpenMatch = {
              index: fnHeadMatch.index,
              length: closeAngle + 1 + parenAfter[0].length - fnHeadMatch.index,
              name: fnHeadMatch[1] || '',
              genericInner: codeText.slice(delimOffset + 1, closeAngle),
            };
          }
        }
      }
    }

    if (sourceFile.toLowerCase().endsWith('.tphp') && !fnOpenMatch) {
      const tphpTypeDecl = /^\s*type\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*<[^>]*>)?\s*=\s*([\s\S]+?)\s*;?\s*$/.exec(codeText);
      if (tphpTypeDecl) {
        const parsed = parseTypeAliasDecl(codeText.replace(/^\s*type\s+/, '').replace(/;\s*$/, ''));
        if (parsed) {
          const entry: IndexedTypeAlias = {
            name: parsed.name,
            sourceFile,
            line: lineNum,
            signature: trimmed.replace(/;\s*$/, ''),
            docType: resolveTypeInBlock(parsed.typeExpr, activeNs, new Set(parsed.templateParams)),
            scopeKind: activeClass ? 'class' : (scopeStack.length > 1 ? 'function' : 'file'),
            scopeStartLine: activeClass ? activeClass.startLine : (scopeStack.length > 1 ? currentScope.startLine : 1),
            scopeEndLine: activeClass ? activeClass.endLine : (scopeStack.length > 1 ? currentScope.endLine : lines.length),
            ownerFqcn: activeClass?.fqcn,
            templateParams: parsed.templateParams,
            templateDecls: parsed.templateDecls,
            templateDefaults: parsed.templateDefaults,
            isImport: false,
          };
          registerAliases([entry]);
          if (activeClass) {
            activeClass.aliases = activeClass.aliases ? [...activeClass.aliases, entry] : [entry];
          }
          continue;
        }
      }
      const tphpImport = /^\s*import\s+type\s+(?:\{([^}]+)\}|([A-Za-z_][A-Za-z0-9_]*(?:\s+as\s+[A-Za-z_][A-Za-z0-9_]*)?))\s+from\s+([^;]+);/.exec(codeText);
      if (tphpImport) {
        const listPart = tphpImport[1] ?? tphpImport[2];
        const fromPart = tphpImport[3].trim();
        for (const item of splitTopLevelCommas(listPart)) {
          const parsed = parseTypeAliasImport(`${item.trim()} from ${fromPart}`);
          if (!parsed) continue;
          const entry: IndexedTypeAlias = {
            name: parsed.localName,
            sourceFile,
            line: lineNum,
            signature: `import type ${parsed.importedAlias} from ${fromPart}`,
            docType: '',
            scopeKind: activeClass ? 'class' : (scopeStack.length > 1 ? 'function' : 'file'),
            scopeStartLine: activeClass ? activeClass.startLine : 1,
            scopeEndLine: activeClass ? activeClass.endLine : lines.length,
            ownerFqcn: activeClass?.fqcn,
            isImport: true,
            importedFrom: parsed.fromKind === 'function'
              ? (activeNs.functionImports.get(parsed.fromTarget) || resolveNameInBlock(parsed.fromTarget, activeNs))
              : resolveNameInBlock(parsed.fromTarget, activeNs),
            importedFromKind: parsed.fromKind,
            importedFromMethod: parsed.fromMethod,
            importedAlias: parsed.importedAlias,
          };
          registerAliases([entry]);
        }
        continue;
      }
    }

    if (fnOpenMatch) {
      pendingStmt = null;
      const fnName = fnOpenMatch.name || '';
      const isClosure = fnName === '';
      const beforeFn = codeText.slice(0, fnOpenMatch.index);
      const isStatic = /\bstatic\b/.test(beforeFn);
      const hostClassForFn =
        activeClass ??
        (pendingClass && beforeFn.includes('{') ? pendingClass : null);
      const fnTmpls = new Set<string>(hostClassForFn ? hostClassForFn.templateParams : []);
      const methodTmpls: string[] = [];
      if (fnOpenMatch.genericInner) {
        for (const tp of parseTphpTemplateHeader(fnOpenMatch.genericInner).params) {
          fnTmpls.add(tp);
          methodTmpls.push(tp);
        }
      }
      const fnDocParams = new Map<string, { type: string; prio: number }>();
      let docRetType: string | undefined;

      for (const pt of memberDocTags) {
        if (/@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?$/.test(pt.tag)) {
          const tm = /^([A-Z][a-zA-Z0-9_]*)/.exec(pt.body);
          if (tm) {
            fnTmpls.add(tm[1]);
            methodTmpls.push(tm[1]);
          }
        }
      }

      const inheritedAliasNames = collectActiveAliasNames(hostClassForFn);
      const fnFqcnForAlias =
        !hostClassForFn && fnName
          ? activeNs.name
            ? `${activeNs.name}\\${fnName}`
            : fnName
          : undefined;
      const fnAliasesList = extractDocblockAliases(
        memberDocTags,
        sourceFile,
        activeNs,
        {
          scopeKind: hostClassForFn && fnName ? 'method' : isClosure ? 'closure' : 'function',
          scopeStartLine: memberDocStartLine,
          scopeEndLine: lines.length,
          ownerFqcn: hostClassForFn?.fqcn,
          ownerParent: hostClassForFn?.parents[0],
          ownerMethod: hostClassForFn && fnName ? fnName : undefined,
          ownerFunction: fnFqcnForAlias,
        },
        fnTmpls,
        inheritedAliasNames
      );
      registerAliases(fnAliasesList);
      const fnAliasSet = collectActiveAliasNames(hostClassForFn, fnAliasesList);

      for (const pt of memberDocTags) {
        if (/@(?:phpstan-|psalm-)?return$/.test(pt.tag)) {
          const { typeExpr } = extractLeadingTypeExpr(pt.body);
          if (typeExpr) docRetType = resolveTypeInBlock(typeExpr, activeNs, fnTmpls, fnAliasSet);
        } else if (/@(?:phpstan-|psalm-)?param$/.test(pt.tag)) {
          const pParsed = extractParamDocTag(pt.fullText);
          if (pParsed) {
            const resolvedP = resolveTypeInBlock(
              pParsed.typeExpr,
              activeNs,
              fnTmpls,
              fnAliasSet
            );
            const cur = fnDocParams.get(pParsed.paramName);
            if (!cur || pParsed.prio >= cur.prio) {
              fnDocParams.set(pParsed.paramName, { type: resolvedP, prio: pParsed.prio });
            }
          }
        }
      }

      const fnScope = createScope(
        isClosure ? 'closure' : 'function',
        lineNum,
        lines.length,
        braceDepth,
        currentScope
      );
      const rawClosureMatch = isClosure ? /\bfunction\s*\(/.exec(text) : null;
      fnScope.closureStartCol = rawClosureMatch ? rawClosureMatch.index : undefined;
      fnScope.paramNames = [];
      fnScope.aliases = fnAliasesList;
      symbols.scopes.push(fnScope);

      let assignedVarName: string | undefined;
      if (isClosure) {
        const beforeVars = /\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
        let bvm: RegExpExecArray | null;
        while ((bvm = beforeVars.exec(beforeFn)) !== null) {
          const v = '$' + bvm[1];
          recordVar(currentScope, v);
          if (!currentScope.varDeclLines.has(v)) {
            currentScope.varDeclLines.set(v, lineNum);
          }
        }
        const assignLhs = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(?:static\s+)?$/.exec(beforeFn);
        if (assignLhs && assignLhs[1] !== '$this') {
          assignedVarName = assignLhs[1];
        }
      }

      for (const [pName, entry] of fnDocParams) {
        fnScope.varTypes.set(`$${pName}`, entry.type);
        fnScope.varDeclLines.set(`$${pName}`, lineNum);
      }

      const openParenIdx = fnOpenMatch.index + fnOpenMatch.length - 1;
      const sigHeader = codeText.slice(0, openParenIdx).trim();

      const sig: PendingFnSignature = {
        fnName,
        isClosure,
        isStatic,
        visibility: parseMemberVisibility(beforeFn),
        hostClass: hostClassForFn,
        startLine: lineNum,
        parenDepth: 0,
        fnDocParams,
        fnTmpls,
        fnAliases: fnAliasSet,
        methodTmpls,
        docRetType,
        params: [],
        scope: fnScope,
        paramsDone: false,
        registeredMethod: null,
        registeredFn: null,
        signatureHeader: sigHeader,
        outerScope: currentScope,
        assignedVarName,
      };

      let closeParenPos = -1;
      for (let i = openParenIdx; i < codeText.length; i++) {
        if (codeText[i] === '(') sig.parenDepth++;
        else if (codeText[i] === ')') {
          sig.parenDepth--;
          if (sig.parenDepth === 0) {
            closeParenPos = i;
            break;
          }
        }
      }

      const paramSegment =
        closeParenPos !== -1
          ? codeText.slice(openParenIdx + 1, closeParenPos)
          : codeText.slice(openParenIdx + 1);
      for (const frag of splitTopLevelCommas(paramSegment)) {
        parseParameterFragment(frag, lineNum, sourceFile, activeNs, sig);
      }

      if (closeParenPos !== -1) {
        sig.paramsDone = true;
        const afterClose = codeText.slice(closeParenPos + 1);
        applyPostParenModifiers(afterClose, sig, currentScope, activeNs);
        finalizePendingSignature(sig, symbols, activeNs, sourceFile);
      }

      pendingSig = sig;
    }

    const inClassDirectBody =
      activeClass !== null && scopeStack.length === 1 && pendingSig === null;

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

    if (classForMembers && !fnOpenMatch) {
      const clsTmplSet = new Set(classForMembers.templateParams);
      const clsAliasSet = collectActiveAliasNames(classForMembers);
      let docPropType: string | undefined;
      for (const pt of memberDocTags) {
        if (/@(?:phpstan-|psalm-)?var$/.test(pt.tag)) {
          const parsed = extractInlineVarType(pt.fullText);
          if (parsed) {
            docPropType = resolveTypeInBlock(parsed.typeExpr, activeNs, clsTmplSet, clsAliasSet);
            break;
          }
        }
      }

      const propRegex =
        /\b(?:(?:public|protected|private)(?:\s*\(\s*set\s*\))?|var|readonly)\s+(?:(?:(?:public|protected|private)(?:\s*\(\s*set\s*\))?|static|readonly)\s+)*(?:([?\\a-zA-Z0-9_|&]+)\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        if (!inClassDirectBody && !/\b(?:public|protected|private)(?:\s*\(\s*set\s*\))?\b/.test(pm[0])) {
          continue;
        }
        if (inClassDirectBody) isClassPropertyLine = true;
        const propName = pm[2];
        const isStatic = /\bstatic\b/.test(pm[0]);
        const modifiersPart = pm[0].slice(0, pm[0].lastIndexOf('$'));
        const { visibility, setVisibility, isReadonly } = parsePropertyVisibilities(
          modifiersPart,
          Boolean(classForMembers.isReadonly)
        );
        const natPropType = pm[1]
          ? resolveTypeInBlock(pm[1], activeNs, clsTmplSet, clsAliasSet)
          : undefined;
        const rawType = docPropType ?? natPropType;
        const propInfo: IndexedProperty = {
          name: propName,
          file: sourceFile,
          line: lineNum,
          ownerFqcn: classForMembers.fqcn,
          isStatic,
          visibility,
          setVisibility,
          isReadonly,
          signature: pm[0].trim(),
          detail: formatPropertyDetail(
            rawType,
            classForMembers.name,
            visibility,
            setVisibility,
            isReadonly
          ),
          rawType,
          docType: docPropType,
        };
        if (isStatic) classForMembers.staticProperties.set(propName, propInfo);
        else classForMembers.properties.set(propName, propInfo);
      }

      if (inClassDirectBody) {
        const tphpProp = extractTphpPropertyDecl(codeText);
        if (tphpProp && !classForMembers.properties.has(tphpProp.name) && !classForMembers.staticProperties.has(tphpProp.name)) {
          isClassPropertyLine = true;
          const isStatic = /\bstatic\b/.test(tphpProp.modifiers);
          const { visibility, setVisibility, isReadonly } = parsePropertyVisibilities(
            tphpProp.modifiers,
            Boolean(classForMembers.isReadonly)
          );
          const rawType = docPropType ?? (tphpProp.typeExpr
            ? resolveTypeInBlock(tphpProp.typeExpr, activeNs, clsTmplSet, clsAliasSet)
            : undefined);
          const propInfo: IndexedProperty = {
            name: tphpProp.name,
            file: sourceFile,
            line: lineNum,
            ownerFqcn: classForMembers.fqcn,
            isStatic,
            visibility,
            setVisibility,
            isReadonly,
            signature: tphpProp.signature,
            detail: formatPropertyDetail(rawType, classForMembers.name, visibility, setVisibility, isReadonly),
            rawType,
            docType: docPropType ?? tphpProp.typeExpr,
          };
          if (isStatic) classForMembers.staticProperties.set(tphpProp.name, propInfo);
          else classForMembers.properties.set(tphpProp.name, propInfo);
        }
      }

      if (inClassDirectBody) {
        const constMatch = /\bconst\s+([A-Z_][A-Z0-9_]*)\b/.exec(codeText);
        if (constMatch) {
          const constVis = parseMemberVisibility(codeText.slice(0, constMatch.index));
          classForMembers.constants.set(constMatch[1], {
            name: constMatch[1],
            file: sourceFile,
            line: lineNum,
            ownerFqcn: classForMembers.fqcn,
            kind: 'constant',
            visibility: constVis,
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
    } else if (!classForMembers && scopeStack.length === 1 && !fnOpenMatch) {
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

    const targetVarScope = pendingSig ? pendingSig.scope : currentScope;

    const arrowParamNames = new Set<string>();
    let isDirectArrowAssign = false;
    const arrowMatch = /\bfn\s*\(([^)]*)\)/.exec(codeText);
    if (arrowMatch) {
      const rawArrowMatch = /\bfn\s*\(/.exec(text);
      const arrowScope = createScope('arrow', lineNum, lineNum, braceDepth, targetVarScope);
      arrowScope.closureStartCol = rawArrowMatch ? rawArrowMatch.index : arrowMatch.index;
      arrowScope.paramNames = [];
      if (!fnOpenMatch && memberDocTags.length > 0) {
        const arrowAliases = extractDocblockAliases(
          memberDocTags,
          sourceFile,
          activeNs,
          {
            scopeKind: 'closure',
            scopeStartLine: memberDocStartLine,
            scopeEndLine: lineNum,
            ownerFqcn: activeClass?.fqcn,
            ownerParent: activeClass?.parents[0],
          },
          new Set(activeClass ? activeClass.templateParams : []),
          collectActiveAliasNames(activeClass)
        );
        arrowScope.aliases = arrowAliases;
        registerAliases(arrowAliases);
      }
      const arrowAliasSet = collectActiveAliasNames(activeClass, arrowScope.aliases);
      symbols.scopes.push(arrowScope);

      const arrowParams: MemberParam[] = [];
      for (const frag of splitTopLevelCommas(arrowMatch[1])) {
        const cleanedFrag = stripLeadingAttributes(frag).trim();
        const vm = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(cleanedFrag);
        if (!vm) continue;
        const pName = vm[1];
        const v = '$' + pName;
        arrowParamNames.add(v);
        arrowScope.paramNames.push(v);
        recordVar(arrowScope, v);
        arrowScope.varDeclLines.set(v, lineNum);

        const typePart = cleanedFrag.slice(0, vm.index).replace(/&\s*$/, '').replace(/\.\.\.\s*$/, '').trim();
        const resolvedPType = typePart
          ? resolveTypeInBlock(typePart, activeNs, new Set(), arrowAliasSet)
          : null;
        if (resolvedPType) arrowScope.varTypes.set(v, resolvedPType);
        arrowParams.push({ name: pName, type: resolvedPType });
      }

      const arrowAssign =
        /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(?:static\s+)?fn\s*\([^)]*\)(?:\s*:\s*([?\\A-Za-z0-9_|&()]+))?\s*=>\s*([\s\S]*?)\s*;?$/.exec(
          codeText
        );
      if (arrowAssign && arrowAssign[1] !== '$this') {
        isDirectArrowAssign = true;
        const lhsVar = arrowAssign[1];
        recordVar(targetVarScope, lhsVar);
        if (!targetVarScope.varDeclLines.has(lhsVar)) {
          targetVarScope.varDeclLines.set(lhsVar, lineNum);
        }
        const explicitRet = arrowAssign[2]
          ? resolveTypeInBlock(arrowAssign[2], activeNs, new Set(), arrowAliasSet)
          : undefined;
        const paramTypesStr = arrowParams
          .map((p) => (p.type ? `${p.type} $${p.name}` : `mixed $${p.name}`))
          .join(', ');
        if (explicitRet) {
          const closureType = `Closure(${paramTypesStr}): ${explicitRet}`;
          targetVarScope.varTypes.set(lhsVar, closureType);
          targetVarScope.events.push({
            line: lineNum,
            varName: lhsVar,
            kind: 'assign',
            typeExpr: closureType,
          });
        } else if (arrowAssign[3]) {
          targetVarScope.events.push({
            line: lineNum,
            varName: lhsVar,
            kind: 'closureBody',
            closureParams: arrowParams,
            closureReturnExpr: arrowAssign[3].trim(),
          });
        }
      }
    }

    if (currentScope.kind === 'closure') {
      const retExprMatch = /^\s*return\s+([\s\S]+?)\s*;/.exec(codeText);
      if (retExprMatch && currentScope.parent) {
        const pendingClosureEv = currentScope.parent.events.find(
          (e) => e.kind === 'closureBody' && e.line === currentScope.startLine && !e.closureReturnExpr
        );
        if (pendingClosureEv) {
          pendingClosureEv.closureReturnExpr = retExprMatch[1].trim();
        }
      }
    }

    // 6. Statements & multi-line expression/call buffering for inference
    if (!isClassPropertyLine && !inClassDirectBody && !fnOpenMatch) {
      const trimmedCode = codeText.trim();

      if (pendingStmt) {
        if (
          lineNum - pendingStmt.startLine > 15 ||
          (!pendingStmt.isForeach &&
            pendingStmt.parenDepth === 0 &&
            pendingStmt.bracketDepth === 0 &&
            /^(?:class|interface|trait|enum|function|return|if|for|while|switch|try|catch|\})/.test(
              trimmedCode
            ))
        ) {
          pendingStmt = null;
        } else {
          pendingStmt.text += ' ' + trimmedCode;
          updateParenBracketDepth(trimmedCode, pendingStmt);

          const isDone = pendingStmt.isForeach
            ? pendingStmt.parenDepth === 0 && pendingStmt.text.includes(')')
            : trimmedCode.includes(';') &&
              pendingStmt.parenDepth === 0 &&
              pendingStmt.bracketDepth === 0;

          if (isDone) {
            analyzeStatementForInference(
              pendingStmt.text,
              pendingStmt.startLine,
              targetVarScope,
              activeNs,
              symbols
            );
            pendingStmt = null;
          }
        }
      } else if (trimmedCode && !isDirectArrowAssign) {
        const isForeachStart = /^foreach\s*\(/.test(trimmedCode);
        const isVarStmtStart = /^\$[a-zA-Z_][a-zA-Z0-9_]*/.test(trimmedCode);
        const isTypedLocalStart =
          sourceFile.toLowerCase().endsWith('.tphp') &&
          /^(?:\?\s*)?[\\A-Za-z_][\\A-Za-z0-9_-]*(?:<[^>]+>)?(?:\[\])*\s+\$[a-zA-Z_]/.test(trimmedCode) &&
          !/^(?:return|echo|print|throw|new|clone|if|elseif|else|for|foreach|while|switch|match|case|catch|use|namespace|const|function|fn|class|interface|trait|enum|public|protected|private|static|readonly|final|abstract)\b/i.test(trimmedCode);
        const isDestrStart =
          (/^(?:\[|list\s*\()/.test(trimmedCode) && trimmedCode.includes('$'));

        if (isForeachStart || ((isVarStmtStart || isDestrStart || isTypedLocalStart) && !trimmedCode.includes('{'))) {
          const depthState = { parenDepth: 0, bracketDepth: 0 };
          updateParenBracketDepth(trimmedCode, depthState);
          const isComplete = isForeachStart
            ? depthState.parenDepth === 0 && trimmedCode.includes(')')
            : trimmedCode.includes(';') &&
              depthState.parenDepth === 0 &&
              depthState.bracketDepth === 0;

          if (isComplete) {
            analyzeStatementForInference(
              trimmedCode,
              lineNum,
              targetVarScope,
              activeNs,
              symbols
            );
          } else {
            pendingStmt = {
              startLine: lineNum,
              text: trimmedCode,
              isForeach: isForeachStart,
              parenDepth: depthState.parenDepth,
              bracketDepth: depthState.bracketDepth,
            };
          }
        }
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

    // 7. Brace & scope depth tracking
    for (let i = 0; i < codeText.length; i++) {
      const ch = codeText[i];

      if (ch === ';' && pendingSig && pendingSig.paramsDone) {
        pendingSig.scope.endLine = lineNum;
        if (pendingSig.scope.aliases) {
          for (const a of pendingSig.scope.aliases) a.scopeEndLine = lineNum;
        }
        pendingSig = null;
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
        if (pendingSig && pendingSig.paramsDone) {
          pendingSig.scope.enterBraceDepth = braceDepth;
          scopeStack.push(pendingSig.scope);
          pendingSig = null;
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
          if (closed.aliases) {
            for (const a of closed.aliases) a.scopeEndLine = lineNum;
          }
        }

        if (activeClass && braceDepth <= activeClass.enterBraceDepth) {
          activeClass.endLine = lineNum;
          if (activeClass.aliases) {
            for (const a of activeClass.aliases) a.scopeEndLine = lineNum;
          }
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
  const allTypeAliasesList: IndexedTypeAlias[] = [];
  const seenAliasKeys = new Set<string>();

  const addAliasEntry = (entry: IndexedTypeAlias) => {
    const key = `${entry.sourceFile}:${entry.line}:${entry.name}:${entry.isImport ? 1 : 0}`;
    if (seenAliasKeys.has(key)) return;
    seenAliasKeys.add(key);
    allTypeAliasesList.push(entry);
    const existing = allTypeAliases.get(entry.name);
    if (!existing || (existing.isImport && !entry.isImport) || !existing.docType) {
      allTypeAliases.set(entry.name, entry);
    }
  };
  for (const a of local.typeAliasesList) addAliasEntry(a);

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
        templateParams:
          rawFn.templateParams && rawFn.templateParams.length > 0
            ? rawFn.templateParams
            : undefined,
        zeroArgs: rawFn.zeroArgs,
        isBuiltin: Boolean(rawFn.isBuiltin || !rawFn.file),
      };
      if (entry.isBuiltin) {
        const key = entry.fqcn.toLowerCase();
        if (!allFunctions.has(key)) allFunctions.set(key, entry);
        if (!allFunctionsByShort.has(entry.name)) allFunctionsByShort.set(entry.name, entry);
      } else if (rawFn.file === activeFile) {
        const localFn = allFunctions.get(rawFn.fqcn.toLowerCase());
        if (localFn) {
          if (!localFn.returnType && entry.returnType) {
            localFn.returnType = entry.returnType;
            localFn.docType = localFn.docType || entry.docType;
          }
          if ((!localFn.templateParams || localFn.templateParams.length === 0) && entry.templateParams) {
            localFn.templateParams = entry.templateParams;
          }
          if ((!localFn.params || localFn.params.length === 0) && entry.params) {
            localFn.params = entry.params;
          }
        }
      } else {
        const list = wasmFunctionsByFile.get(rawFn.file) || [];
        list.push(entry);
        wasmFunctionsByFile.set(rawFn.file, list);
      }
    }

    for (const rawC of wasm.constants || []) {
      if (rawC.isBuiltin || !rawC.file) {
        const cKey = rawC.fqcn.toLowerCase();
        const cEntry: IndexedConstant = {
          name: rawC.name,
          fqcn: rawC.fqcn,
          namespace: rawC.namespace,
          sourceFile: '',
          line: 0,
          signature: rawC.signature,
          isBuiltin: true,
        };
        if (!allConstants.has(cKey)) allConstants.set(cKey, cEntry);
        if (!allConstantsByShort.has(cEntry.name)) allConstantsByShort.set(cEntry.name, cEntry);
      } else if (rawC.file !== activeFile) {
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
        scopeKind: rawA.scopeKind,
        scopeStartLine: rawA.scopeStartLine,
        scopeEndLine: rawA.scopeEndLine,
        ownerFqcn: rawA.ownerFqcn || undefined,
        ownerMethod: rawA.ownerMethod || undefined,
        ownerFunction: rawA.ownerFunction || undefined,
        templateParams: rawA.templateParams,
        templateDecls: rawA.templateDecls,
        templateDefaults: rawA.templateDefaults,
        isImport: rawA.isImport,
        importedFrom: rawA.importedFrom || undefined,
        importedFromKind: rawA.importedFromKind || undefined,
        importedFromMethod: rawA.importedFromMethod || undefined,
        importedAlias: rawA.importedAlias || undefined,
      };
      if (rawA.file === activeFile) {
        addAliasEntry(entry);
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
          addAliasEntry(alias);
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
        for (const alias of sib.typeAliasesList) {
          addAliasEntry(alias);
        }
      }
    }

    for (const { fileName, content } of stubEntries) {
      const { index: stubSym } = getSiblingSymbols(fileName, content);
      for (const alias of stubSym.typeAliasesList) {
        addAliasEntry(alias);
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
    allTypeAliasesList,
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

export interface MemberAccessContext {
  enclosingClass: IndexedClass | null;
  accessMode?: 'read' | 'write';
}

export function isClassSubclassOf(
  subCls: IndexedClass,
  ancestorFqcn: string,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): boolean {
  const target = ancestorFqcn.replace(/^\\+/, '').toLowerCase();
  if (subCls.fqcn.toLowerCase() === target) return true;

  const visited = new Set<string>([subCls.fqcn.toLowerCase()]);
  const queue: IndexedClass[] = [subCls];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const pRef of [...cur.parents, ...cur.traits]) {
      const pCls = resolveClassInfo(pRef, activeBlock, project);
      const pKey = pCls ? pCls.fqcn.toLowerCase() : pRef.replace(/^\\+/, '').toLowerCase();
      if (pKey === target) return true;
      if (pCls && !visited.has(pKey)) {
        visited.add(pKey);
        queue.push(pCls);
      }
    }
  }
  return false;
}

export function isMemberAccessible(
  visibility: Visibility | undefined,
  ownerFqcn: string,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  project: ProjectIndex,
  effectiveOwnerFqcn?: string
): boolean {
  const vis = visibility || 'public';
  if (vis === 'public') return true;
  if (!enclosingClass) return false;

  const encLower = enclosingClass.fqcn.toLowerCase();
  const ownerLower = ownerFqcn.toLowerCase();
  const effLower = (effectiveOwnerFqcn || ownerFqcn).toLowerCase();

  if (vis === 'private') {
    if (encLower === ownerLower || encLower === effLower) return true;
    for (const trRef of enclosingClass.traits) {
      const trCls = resolveClassInfo(trRef, activeBlock, project);
      const trKey = trCls ? trCls.fqcn.toLowerCase() : trRef.replace(/^\\+/, '').toLowerCase();
      if (trKey === ownerLower) return true;
    }
    return false;
  }

  if (encLower === ownerLower || encLower === effLower) return true;
  if (isClassSubclassOf(enclosingClass, ownerFqcn, activeBlock, project)) return true;
  const ownerCls = resolveClassInfo(ownerFqcn, activeBlock, project);
  if (ownerCls && isClassSubclassOf(ownerCls, enclosingClass.fqcn, activeBlock, project)) {
    return true;
  }
  return false;
}

export function collectClassHierarchyMembers(
  startClass: IndexedClass,
  activeBlock: NamespaceBlock,
  project: ProjectIndex,
  accessContext?: MemberAccessContext
): {
  methods: IndexedMethod[];
  properties: IndexedProperty[];
  staticMethods: IndexedMethod[];
  staticProperties: IndexedProperty[];
  constants: IndexedClassConst[];
  cases: IndexedClassConst[];
} {
  const methodsMap = new Map<string, IndexedMethod>();
  const propertiesMap = new Map<string, IndexedProperty>();
  const staticMethodsMap = new Map<string, IndexedMethod>();
  const staticPropertiesMap = new Map<string, IndexedProperty>();
  const constantsMap = new Map<string, IndexedClassConst>();
  const casesMap = new Map<string, IndexedClassConst>();

  const visited = new Set<string>();
  const queue: Array<{ cls: IndexedClass; effectiveOwner: string }> = [
    { cls: startClass, effectiveOwner: startClass.fqcn },
  ];

  const canAccess = (vis: Visibility | undefined, ownerFqcn: string, effOwner: string): boolean => {
    if (!accessContext) return true;
    return isMemberAccessible(
      vis,
      ownerFqcn,
      accessContext.enclosingClass,
      activeBlock,
      project,
      effOwner
    );
  };

  while (queue.length > 0) {
    const { cls, effectiveOwner } = queue.shift()!;
    const key = cls.fqcn.toLowerCase();
    if (visited.has(key)) continue;
    visited.add(key);

    for (const m of cls.methods.values()) {
      if (m.name === '__construct') continue;
      if (!methodsMap.has(m.name) && canAccess(m.visibility, m.ownerFqcn, effectiveOwner)) {
        methodsMap.set(m.name, m);
      }
    }
    for (const p of cls.properties.values()) {
      const checkVis =
        accessContext?.accessMode === 'write'
          ? p.setVisibility || p.visibility
          : p.visibility;
      if (!propertiesMap.has(p.name) && canAccess(checkVis, p.ownerFqcn, effectiveOwner)) {
        propertiesMap.set(p.name, p);
      }
    }
    for (const sm of cls.staticMethods.values()) {
      if (!staticMethodsMap.has(sm.name) && canAccess(sm.visibility, sm.ownerFqcn, effectiveOwner)) {
        staticMethodsMap.set(sm.name, sm);
      }
    }
    for (const sp of cls.staticProperties.values()) {
      const checkVis =
        accessContext?.accessMode === 'write'
          ? sp.setVisibility || sp.visibility
          : sp.visibility;
      if (!staticPropertiesMap.has(sp.name) && canAccess(checkVis, sp.ownerFqcn, effectiveOwner)) {
        staticPropertiesMap.set(sp.name, sp);
      }
    }
    for (const c of cls.constants.values()) {
      if (!constantsMap.has(c.name) && canAccess(c.visibility, c.ownerFqcn, effectiveOwner)) {
        constantsMap.set(c.name, c);
      }
    }
    for (const ec of cls.cases.values()) {
      if (!casesMap.has(ec.name)) casesMap.set(ec.name, ec);
    }

    for (const trRef of cls.traits) {
      const trCls = resolveClassInfo(trRef, activeBlock, project);
      if (trCls && !visited.has(trCls.fqcn.toLowerCase())) {
        queue.push({ cls: trCls, effectiveOwner });
      }
    }
    for (const parentRef of cls.parents) {
      const parentCls = resolveClassInfo(parentRef, activeBlock, project);
      if (parentCls && !visited.has(parentCls.fqcn.toLowerCase())) {
        queue.push({ cls: parentCls, effectiveOwner: parentCls.fqcn });
      }
    }
  }

  return {
    methods: Array.from(methodsMap.values()),
    properties: Array.from(propertiesMap.values()),
    staticMethods: Array.from(staticMethodsMap.values()),
    staticProperties: Array.from(staticPropertiesMap.values()),
    constants: Array.from(constantsMap.values()),
    cases: Array.from(casesMap.values()),
  };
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

const NON_CALL_KEYWORDS = new Set([
  'return', 'echo', 'print', 'throw', 'yield', 'if', 'elseif', 'while', 'for',
  'foreach', 'switch', 'match', 'case', 'catch', 'and', 'or', 'xor', 'instanceof',
  'new', 'clone', 'array', 'list', 'isset', 'empty', 'unset', 'fn', 'function',
]);

export function extractArrowChainBeforePos(doc: Text, arrowStartPos: number): string | null {
  if (arrowStartPos <= 0) return null;
  const approxStart = Math.max(0, arrowStartPos - 2500);
  const start = doc.lineAt(approxStart).from;
  const rawSlice = doc.sliceString(start, arrowStartPos);

  let cleaned = '';
  for (let i = 0; i < rawSlice.length; i++) {
    const ch = rawSlice[i];
    const next = rawSlice[i + 1];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      cleaned += ch;
      i++;
      while (i < rawSlice.length) {
        cleaned += rawSlice[i];
        if (rawSlice[i] === '\\' && i + 1 < rawSlice.length) {
          i++;
          cleaned += rawSlice[i];
        } else if (rawSlice[i] === quote) {
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < rawSlice.length && rawSlice[i] !== '\n') i++;
      cleaned += ' ';
      continue;
    }
    if (ch === '#' && next !== '[') {
      while (i < rawSlice.length && rawSlice[i] !== '\n') i++;
      cleaned += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < rawSlice.length && !(rawSlice[i] === '*' && rawSlice[i + 1] === '/')) i++;
      i++;
      cleaned += ' ';
      continue;
    }
    cleaned += ch;
  }

  const walkBackBalanced = (idx: number, openCh: string, closeCh: string): number => {
    let depth = 0;
    let quote: string | null = null;
    for (let j = idx; j >= 0; j--) {
      const c = cleaned[j];
      if (quote) {
        if (c === quote) {
          let slashes = 0;
          for (let s = j - 1; s >= 0 && cleaned[s] === '\\'; s--) slashes++;
          if (slashes % 2 === 0) quote = null;
        }
        continue;
      }
      if (c === "'" || c === '"') {
        quote = c;
      } else if (c === closeCh) {
        depth++;
      } else if (c === openCh) {
        depth--;
        if (depth === 0) return j;
      }
    }
    return -1;
  };

  const walkBackQualifiedName = (endIdx: number): number => {
    let j = endIdx;
    while (j >= 0 && /[a-zA-Z0-9_\\]/.test(cleaned[j])) j--;
    return j + 1;
  };

  let i = cleaned.length - 1;
  while (i >= 0 && /\s/.test(cleaned[i])) i--;
  if (i < 0) return null;

  let chainStart = -1;

  while (i >= 0) {
    if (cleaned[i] === '>') {
      const openAngle = walkBackBalanced(i, '<', '>');
      if (openAngle !== -1 && openAngle > 0 && /[A-Za-z0-9_]/.test(cleaned[openAngle - 1])) {
        i = openAngle - 1;
        continue;
      }
    }
    let foundArrayLiteralRoot = false;
    while (i >= 0 && cleaned[i] === ']') {
      const openBracket = walkBackBalanced(i, '[', ']');
      if (openBracket === -1) return null;
      let prevIdx = openBracket - 1;
      while (prevIdx >= 0 && /\s/.test(cleaned[prevIdx])) prevIdx--;
      const prevCh = prevIdx >= 0 ? cleaned[prevIdx] : '';
      if (!prevCh || (!/[a-zA-Z0-9_)\]]/.test(prevCh))) {
        chainStart = openBracket;
        foundArrayLiteralRoot = true;
        break;
      }
      i = prevIdx;
    }
    if (foundArrayLiteralRoot) break;

    if (cleaned[i] === ')') {
      const openParen = walkBackBalanced(i, '(', ')');
      if (openParen === -1) return null;
      let beforeParen = openParen - 1;
      while (beforeParen >= 0 && /\s/.test(cleaned[beforeParen])) beforeParen--;

      if (beforeParen >= 0 && (cleaned[beforeParen] === ')' || cleaned[beforeParen] === ']')) {
        i = beforeParen;
        continue;
      }

      if (beforeParen >= 0 && /[a-zA-Z0-9_]/.test(cleaned[beforeParen])) {
        const nameStart = walkBackQualifiedName(beforeParen);
        const rawIdent = cleaned.slice(nameStart, beforeParen + 1);
        const lowerIdent = rawIdent.toLowerCase();

        if (lowerIdent === 'clone') {
          chainStart = nameStart;
          break;
        }
        if (NON_CALL_KEYWORDS.has(lowerIdent)) {
          chainStart = openParen;
          break;
        }

        if (nameStart > 0 && cleaned[nameStart - 1] === '$') {
          let opIdx = nameStart - 2;
          while (opIdx >= 0 && /\s/.test(cleaned[opIdx])) opIdx--;
          if (opIdx >= 1 && cleaned.slice(opIdx - 1, opIdx + 1) === '::') {
            let clsEnd = opIdx - 2;
            while (clsEnd >= 0 && /\s/.test(cleaned[clsEnd])) clsEnd--;
            if (clsEnd >= 0 && /[a-zA-Z0-9_]/.test(cleaned[clsEnd])) {
              chainStart = walkBackQualifiedName(clsEnd);
              break;
            }
          }
          chainStart = nameStart - 1;
          break;
        }

        let opIdx = nameStart - 1;
        while (opIdx >= 0 && /\s/.test(cleaned[opIdx])) opIdx--;

        if (opIdx >= 2 && cleaned.slice(opIdx - 2, opIdx + 1) === '?->') {
          i = opIdx - 3;
          while (i >= 0 && /\s/.test(cleaned[i])) i--;
          continue;
        }
        if (opIdx >= 1 && cleaned.slice(opIdx - 1, opIdx + 1) === '->') {
          i = opIdx - 2;
          while (i >= 0 && /\s/.test(cleaned[i])) i--;
          continue;
        }

        if (opIdx >= 1 && cleaned.slice(opIdx - 1, opIdx + 1) === '::') {
          let clsEnd = opIdx - 2;
          while (clsEnd >= 0 && /\s/.test(cleaned[clsEnd])) clsEnd--;
          if (clsEnd >= 0 && /[a-zA-Z0-9_]/.test(cleaned[clsEnd])) {
            chainStart = walkBackQualifiedName(clsEnd);
            break;
          }
          return null;
        }

        if (opIdx >= 2 && cleaned.slice(opIdx - 2, opIdx + 1).toLowerCase() === 'new') {
          const beforeNew = opIdx - 3;
          if (beforeNew < 0 || !/[a-zA-Z0-9_\\$]/.test(cleaned[beforeNew])) {
            chainStart = opIdx - 2;
            break;
          }
        }

        chainStart = nameStart;
        break;
      }

      chainStart = openParen;
      break;
    }

    if (/[a-zA-Z0-9_]/.test(cleaned[i])) {
      const idEnd = i + 1;
      while (i >= 0 && /[a-zA-Z0-9_]/.test(cleaned[i])) i--;
      const idStart = i + 1;
      if (idStart === idEnd || !/^[a-zA-Z_]/.test(cleaned[idStart])) {
        return null;
      }

      if (idStart > 0 && cleaned[idStart - 1] === '$') {
        let opIdx = idStart - 2;
        while (opIdx >= 0 && /\s/.test(cleaned[opIdx])) opIdx--;
        if (opIdx >= 1 && cleaned.slice(opIdx - 1, opIdx + 1) === '::') {
          let clsEnd = opIdx - 2;
          while (clsEnd >= 0 && /\s/.test(cleaned[clsEnd])) clsEnd--;
          if (clsEnd >= 0 && /[a-zA-Z0-9_]/.test(cleaned[clsEnd])) {
            chainStart = walkBackQualifiedName(clsEnd);
            break;
          }
        }
        chainStart = idStart - 1;
        break;
      }

      let opIdx = idStart - 1;
      while (opIdx >= 0 && /\s/.test(cleaned[opIdx])) opIdx--;

      if (opIdx >= 2 && cleaned.slice(opIdx - 2, opIdx + 1) === '?->') {
        i = opIdx - 3;
        while (i >= 0 && /\s/.test(cleaned[i])) i--;
        continue;
      }
      if (opIdx >= 1 && cleaned.slice(opIdx - 1, opIdx + 1) === '->') {
        i = opIdx - 2;
        while (i >= 0 && /\s/.test(cleaned[i])) i--;
        continue;
      }
      if (opIdx >= 1 && cleaned.slice(opIdx - 1, opIdx + 1) === '::') {
        let clsEnd = opIdx - 2;
        while (clsEnd >= 0 && /\s/.test(cleaned[clsEnd])) clsEnd--;
        if (clsEnd >= 0 && /[a-zA-Z0-9_]/.test(cleaned[clsEnd])) {
          chainStart = walkBackQualifiedName(clsEnd);
          break;
        }
      }

      return null;
    }

    return null;
  }

  if (chainStart < 0) return null;

  // Normalize whitespace outside quotes so multi-line chains collapse cleanly
  const segment = cleaned.slice(chainStart).trim();
  let normalized = '';
  let quote: string | null = null;
  for (let k = 0; k < segment.length; k++) {
    const ch = segment[k];
    if (quote) {
      normalized += ch;
      if (ch === '\\' && k + 1 < segment.length) {
        k++;
        normalized += segment[k];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      normalized += ch;
      continue;
    }
    if (/\s/.test(ch)) {
      normalized += ' ';
      while (k + 1 < segment.length && /\s/.test(segment[k + 1])) k++;
      continue;
    }
    normalized += ch;
  }

  return normalized.replace(/\s*(\??->)\s*/g, '$1');
}

function resolveFunctionInfo(
  rawName: string,
  activeBlock: NamespaceBlock,
  project: ProjectIndex
): IndexedFunction | null {
  const cleaned = rawName.replace(/^\\+/, '');
  if (!cleaned) return null;

  const byFqcn = project.allFunctions.get(cleaned.toLowerCase());
  if (byFqcn) return byFqcn;

  const imported = activeBlock.functionImports.get(cleaned);
  if (imported) {
    const byImp = project.allFunctions.get(imported.toLowerCase());
    if (byImp) return byImp;
  }

  if (activeBlock.name) {
    const sameNs = project.allFunctions.get(`${activeBlock.name}\\${cleaned}`.toLowerCase());
    if (sameNs) return sameNs;
  }

  const short = cleaned.split('\\').pop() || cleaned;
  return project.allFunctionsByShort.get(short) || null;
}

function resolveStdlibFunctionReturn(
  fnShortLower: string,
  argsInner: string,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  project: ProjectIndex,
  depth: number
): string | null {
  const args = splitCallArgs(argsInner);
  if (args.length === 0) return null;

  if (fnShortLower === 'array_values' || fnShortLower === 'array_reverse') {
    const t = resolveExpressionType(args[0], enclosingClass, activeBlock, varTypes, project, depth + 1);
    const elem = t ? unwrapArrayElementType(t) : null;
    return elem ? `list<${elem}>` : 'array';
  }
  if (
    fnShortLower === 'array_filter' ||
    fnShortLower === 'array_slice' ||
    fnShortLower === 'array_unique' ||
    fnShortLower === 'iterator_to_array'
  ) {
    return resolveExpressionType(args[0], enclosingClass, activeBlock, varTypes, project, depth + 1);
  }
  if (
    fnShortLower === 'reset' ||
    fnShortLower === 'current' ||
    fnShortLower === 'end' ||
    fnShortLower === 'array_pop' ||
    fnShortLower === 'array_shift' ||
    fnShortLower === 'array_first' ||
    fnShortLower === 'array_last' ||
    fnShortLower === 'array_find'
  ) {
    const t = resolveExpressionType(args[0], enclosingClass, activeBlock, varTypes, project, depth + 1);
    return t ? unwrapArrayElementType(t) : null;
  }
  return null;
}

function resolvePipeStage(
  stage: string,
  pipedType: string | null,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  project: ProjectIndex,
  depth: number
): string | null {
  const trimmed = stage.trim();
  const fccMatch = /^([\\A-Za-z_][\\A-Za-z0-9_]*)\s*\(\s*\.\.\.\s*\)$/.exec(trimmed);
  if (fccMatch) {
    const fn = resolveFunctionInfo(fccMatch[1], activeBlock, project);
    if (!fn?.returnType) return null;
    if (fn.templateParams && fn.params && fn.params[0]?.type && pipedType) {
      const bindings = new Map<string, string>();
      matchTemplatePattern(fn.params[0].type, pipedType, new Set(fn.templateParams), bindings);
      return substituteTemplates(fn.returnType, bindings);
    }
    return fn.returnType;
  }

  const methodFcc = /^([\s\S]+?)\??->([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*\.\.\.\s*\)$/.exec(trimmed);
  if (methodFcc) {
    const recvType = resolveExpressionType(
      methodFcc[1],
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      depth + 1
    );
    if (!recvType) return null;
    const { base, args } = parseGenericTypeExpr(recvType);
    const cls = resolveClassInfo(base, activeBlock, project);
    if (!cls) return null;
    const m = findMethodInHierarchy(cls, methodFcc[2], false, activeBlock, project);
    if (!m?.returnType) return null;
    const subs = new Map<string, string>();
    for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
      subs.set(cls.templateParams[i], args[i]);
    }
    return substituteTemplates(m.returnType, subs);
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
  project: ProjectIndex,
  depth = 0,
  existingSubs?: Map<string, string>,
  scopeCtx?: AliasScopeContext
): Map<string, string> {
  const bindings = new Map<string, string>();
  if (!argsText.trim() || methodParams.length === 0 || templateParams.length === 0 || depth > 8) {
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
    const namedMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*:(?!:)\s*([\s\S]+)$/.exec(raw);
    if (namedMatch) {
      paramType = byName.get(namedMatch[1]) ?? null;
      raw = namedMatch[2];
    } else if (pos < methodParams.length) {
      paramType = methodParams[pos].type;
    }

    if (!paramType) continue;

    const mergedSubs = new Map<string, string>(existingSubs || []);
    for (const [k, v] of bindings) mergedSubs.set(k, v);
    const contextualExpected = substituteTemplates(paramType, mergedSubs);

    const actualType = resolveExpressionType(
      raw,
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      depth + 1,
      contextualExpected,
      scopeCtx
    );
    if (!actualType) continue;

    matchTemplatePattern(paramType, actualType, templateSet, bindings);
  }

  return bindings;
}

export function resolveExpressionType(
  rawExpr: string,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>,
  project: ProjectIndex,
  depth = 0,
  expectedType?: string,
  scopeCtx?: AliasScopeContext
): string | null {
  if (depth > 10) return null;
  const normalized = rawExpr.trim().replace(/\s*(\??->)\s*/g, '$1');
  if (!normalized) return null;

  // 1. PHP 8.5 Pipe operator: `21 |> doubleNumber(...) |> wrapResponse(...)`
  const pipeStages = splitTopLevelOp(normalized, '|>');
  if (pipeStages.length > 1) {
    let pipedType = resolveExpressionType(
      pipeStages[0],
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      depth + 1,
      undefined,
      scopeCtx
    );
    for (let s = 1; s < pipeStages.length; s++) {
      pipedType = resolvePipeStage(
        pipeStages[s],
        pipedType,
        enclosingClass,
        activeBlock,
        varTypes,
        project,
        depth + 1
      );
    }
    return pipedType;
  }

  // 2. Null-coalesce: `$a ?? $b`
  const coalesceBranches = splitTopLevelOp(normalized, '??');
  if (coalesceBranches.length > 1) {
    for (const branch of coalesceBranches) {
      const bt = resolveExpressionType(branch, enclosingClass, activeBlock, varTypes, project, depth + 1, undefined, scopeCtx);
      if (bt && bt !== 'null' && bt !== 'mixed') return stripNullable(bt);
    }
    return null;
  }

  // 3. Simple ternary: `$cond ? $a : $b` or `$a ?: $b`
  const elvisParts = splitTopLevelOp(normalized, '?:');
  if (elvisParts.length === 2) {
    const left = resolveExpressionType(elvisParts[0], enclosingClass, activeBlock, varTypes, project, depth + 1, undefined, scopeCtx);
    if (left && left !== 'null' && left !== 'bool') return stripNullable(left);
    return resolveExpressionType(elvisParts[1], enclosingClass, activeBlock, varTypes, project, depth + 1, undefined, scopeCtx);
  }

  let currentType: string | null = null;
  let pos = 0;

  // 4. Resolve root expression at index 0
  if (normalized.startsWith('(')) {
    const closeParen = readBalancedGroup(normalized, 0, '(', ')');
    if (closeParen === -1) return null;
    currentType = resolveExpressionType(
      normalized.slice(1, closeParen),
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      depth + 1,
      undefined,
      scopeCtx
    );
    pos = closeParen + 1;
  } else if (
    (normalized.startsWith("'") && normalized.endsWith("'")) ||
    (normalized.startsWith('"') && normalized.endsWith('"'))
  ) {
    return 'string';
  } else if (/^-?\d+$/.test(normalized)) {
    return 'int';
  } else if (/^-?\d+\.\d+$/.test(normalized)) {
    return 'float';
  } else if (normalized === 'true' || normalized === 'false') {
    return 'bool';
  } else if (normalized === 'null') {
    return 'null';
  } else if (/^(?:static\s+)?fn\s*\(/.test(normalized)) {
    const openIdx = normalized.indexOf('(');
    const closeIdx = readBalancedGroup(normalized, openIdx, '(', ')');
    if (closeIdx === -1) return null;
    const expectedCallable = expectedType
      ? parseCallableTypeExpr(expandTypeAliases(expectedType, project, 0, scopeCtx))
      : null;

    const childVars = new Map(varTypes);
    const paramStrs: string[] = [];
    const rawParams = splitTopLevelCommas(normalized.slice(openIdx + 1, closeIdx));
    for (let pi = 0; pi < rawParams.length; pi++) {
      const frag = stripLeadingAttributes(rawParams[pi]).trim();
      const vm = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(frag);
      const tPart = vm ? frag.slice(0, vm.index).replace(/&\s*$/, '').replace(/\.\.\.\s*$/, '').trim() : '';
      const resolvedT =
        (tPart ? resolveTypeInBlock(tPart, activeBlock, new Set()) : null) ??
        expectedCallable?.params[pi]?.type ??
        'mixed';
      if (vm) childVars.set(`$${vm[1]}`, resolvedT);
      paramStrs.push(vm ? `${resolvedT} $${vm[1]}` : resolvedT);
    }

    const after = normalized.slice(closeIdx + 1).trim();
    const arrowParts = /^(?::\s*([?\\A-Za-z0-9_|&()]+)\s*)?=>\s*([\s\S]+)$/.exec(after);
    let retType = arrowParts?.[1]
      ? resolveTypeInBlock(arrowParts[1], activeBlock, new Set())
      : null;
    if (!retType && arrowParts?.[2]) {
      retType = resolveExpressionType(
        arrowParts[2],
        enclosingClass,
        activeBlock,
        childVars,
        project,
        depth + 1,
        undefined,
        scopeCtx
      );
    }
    return `Closure(${paramStrs.join(', ')}): ${retType || 'mixed'}`;
  } else if (/^(?:static\s+)?function\s*\(/.test(normalized)) {
    const openIdx = normalized.indexOf('(');
    const closeIdx = readBalancedGroup(normalized, openIdx, '(', ')');
    if (closeIdx === -1) return null;
    const expectedCallable = expectedType
      ? parseCallableTypeExpr(expandTypeAliases(expectedType, project, 0, scopeCtx))
      : null;

    const paramStrs: string[] = [];
    const rawParams = splitTopLevelCommas(normalized.slice(openIdx + 1, closeIdx));
    for (let pi = 0; pi < rawParams.length; pi++) {
      const frag = stripLeadingAttributes(rawParams[pi]).trim();
      const vm = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(frag);
      const tPart = vm ? frag.slice(0, vm.index).replace(/&\s*$/, '').replace(/\.\.\.\s*$/, '').trim() : '';
      const resolvedT =
        (tPart ? resolveTypeInBlock(tPart, activeBlock, new Set()) : null) ??
        expectedCallable?.params[pi]?.type ??
        'mixed';
      paramStrs.push(vm ? `${resolvedT} $${vm[1]}` : resolvedT);
    }

    const after = normalized.slice(closeIdx + 1);
    const retMatch = /^(?:\s*use\s*\([^)]*\))?\s*:\s*([?\\A-Za-z0-9_|&()]+)/.exec(after);
    const retType = retMatch
      ? resolveTypeInBlock(retMatch[1], activeBlock, new Set())
      : 'mixed';
    return `Closure(${paramStrs.join(', ')}): ${retType}`;
  } else if (/^clone\s*\(/.test(normalized)) {
    // PHP 8.5 `clone($obj, [...])`
    const openIdx = normalized.indexOf('(');
    const closeIdx = readBalancedGroup(normalized, openIdx, '(', ')');
    if (closeIdx === -1) return null;
    const cloneArgs = splitCallArgs(normalized.slice(openIdx + 1, closeIdx));
    if (cloneArgs.length > 0) {
      currentType = resolveExpressionType(
        cloneArgs[0],
        enclosingClass,
        activeBlock,
        varTypes,
        project,
        depth + 1,
        undefined,
        scopeCtx
      );
    }
    pos = closeIdx + 1;
  } else if (/^clone\s+/.test(normalized)) {
    return resolveExpressionType(
      normalized.replace(/^clone\s+/, ''),
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      depth + 1,
      undefined,
      scopeCtx
    );
  } else if (/^new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)/.test(normalized)) {
    const nm = /^new\s+([\\A-Za-z_][\\A-Za-z0-9_]*)/.exec(normalized)!;
    const rawCls = nm[1];
    pos = nm[0].length;
    let explicitGenericArgs: string[] = [];
    if (normalized[pos] === '<') {
      const closeAngle = readBalancedGroup(normalized, pos, '<', '>');
      if (closeAngle !== -1) {
        explicitGenericArgs = splitTopLevelCommas(normalized.slice(pos + 1, closeAngle)).map((a) =>
          resolveTypeInBlock(a, activeBlock, new Set())
        );
        pos = closeAngle + 1;
      }
    }
    while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;

    let argsInner = '';
    if (normalized[pos] === '(') {
      const closeParen = readBalancedGroup(normalized, pos, '(', ')');
      if (closeParen === -1) return null;
      argsInner = normalized.slice(pos + 1, closeParen);
      pos = closeParen + 1;
    }

    const lowerRaw = rawCls.toLowerCase();
    const cls =
      lowerRaw === 'self' || lowerRaw === 'static'
        ? enclosingClass
        : resolveClassInfo(rawCls, activeBlock, project);
    const baseFqcn = cls ? cls.fqcn : rawCls.replace(/^\\+/, '');
    if (explicitGenericArgs.length > 0) {
      currentType = `${baseFqcn}<${explicitGenericArgs.join(', ')}>`;
    } else if (!cls) {
      currentType = baseFqcn;
    } else if (cls.templateParams.length > 0 && argsInner.trim()) {
      const ctor = findMethodInHierarchy(cls, '__construct', false, activeBlock, project);
      if (ctor?.params) {
        const bindings = inferTemplatesFromArgList(
          argsInner,
          ctor.params,
          cls.templateParams,
          enclosingClass,
          activeBlock,
          varTypes,
          project,
          depth + 1,
          undefined,
          scopeCtx
        );
        currentType = buildSpecializedType(cls.fqcn, cls.templateParams, bindings) || cls.fqcn;
      } else {
        currentType = cls.fqcn;
      }
    } else {
      currentType = cls.fqcn;
    }
  } else if (normalized.startsWith('[')) {
    const closeBracket = readBalancedGroup(normalized, 0, '[', ']');
    if (closeBracket === -1) return null;
    const items = splitCallArgs(normalized.slice(1, closeBracket));
    const types: string[] = [];
    const shapeFields: string[] = [];
    let allStringKeyed = items.length > 0 && items.length <= 12;
    let isMap = false;

    for (const it of items) {
      const kv = /^['"]([a-zA-Z0-9_-]+)['"]\s*=>\s*([\s\S]+)$/.exec(it);
      const anyKv = !kv ? /^['"][^'"]*['"]\s*=>\s*([\s\S]+)$/.exec(it) : null;
      if (kv || anyKv) isMap = true;
      else allStringKeyed = false;

      const valExpr = kv ? kv[2] : anyKv ? anyKv[1] : it;
      const valType = resolveExpressionType(
        valExpr,
        enclosingClass,
        activeBlock,
        varTypes,
        project,
        depth + 1,
        undefined,
        scopeCtx
      );
      if (valType) {
        if (!types.includes(valType)) types.push(valType);
        if (kv) shapeFields.push(`${kv[1]}: ${valType}`);
      } else {
        allStringKeyed = false;
      }
    }

    if (allStringKeyed && shapeFields.length === items.length) {
      currentType = `array{${shapeFields.join(', ')}}`;
    } else if (types.length === 1) {
      currentType = isMap ? `array<string, ${types[0]}>` : `list<${types[0]}>`;
    } else {
      currentType = 'array';
    }
    pos = closeBracket + 1;
  } else if (/^(\$[a-zA-Z_][a-zA-Z0-9_]*)/.test(normalized)) {
    const vm = /^(\$[a-zA-Z_][a-zA-Z0-9_]*)/.exec(normalized)!;
    const rootVar = vm[1];
    currentType =
      rootVar === '$this' ? enclosingClass?.fqcn || null : varTypes.get(rootVar) || null;
    pos = rootVar.length;
  } else if (/^([\\A-Za-z_][\\A-Za-z0-9_]*)::(\$?[a-zA-Z_][a-zA-Z0-9_]*)/.test(normalized)) {
    const sm = /^([\\A-Za-z_][\\A-Za-z0-9_]*)::(\$?[a-zA-Z_][a-zA-Z0-9_]*)/.exec(normalized)!;
    const rawCls = sm[1];
    const memberToken = sm[2];
    pos = sm[0].length;

    const lowerRaw = rawCls.toLowerCase();
    let cls: IndexedClass | null = null;
    if (lowerRaw === 'self' || lowerRaw === 'static') {
      cls = enclosingClass;
    } else if (lowerRaw === 'parent' && enclosingClass?.parents[0]) {
      cls = resolveClassInfo(enclosingClass.parents[0], activeBlock, project);
    } else {
      cls = resolveClassInfo(rawCls, activeBlock, project);
    }

    if (memberToken === 'class') {
      const targetFqcn = cls ? cls.fqcn : resolveNameInBlock(rawCls, activeBlock);
      return `class-string<${targetFqcn}>`;
    }

    if (!cls) return null;

    if (memberToken.startsWith('$')) {
      const sp = findPropertyInHierarchy(cls, memberToken.slice(1), true, activeBlock, project);
      currentType = sp?.rawType || null;
    } else {
      while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;
      if (normalized[pos] === '<') {
        const closeAngle = readBalancedGroup(normalized, pos, '<', '>');
        if (closeAngle !== -1) pos = closeAngle + 1;
        while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;
      }
      if (normalized[pos] === '(') {
        const closeParen = readBalancedGroup(normalized, pos, '(', ')');
        if (closeParen === -1) return null;
        const argsInner = normalized.slice(pos + 1, closeParen);
        pos = closeParen + 1;

        const method =
          findMethodInHierarchy(cls, memberToken, true, activeBlock, project) ||
          (lowerRaw === 'parent'
            ? findMethodInHierarchy(cls, memberToken, false, activeBlock, project)
            : null);
        if (!method?.returnType) return null;

        if (argsInner.trim() === '...') {
          const pStr = (method.params || [])
            .map((p) => (p.type ? `${p.type} $${p.name}` : `mixed $${p.name}`))
            .join(', ');
          const retStr = method.returnType.replace(/^(?:self|static|\$this)\b/i, cls.fqcn);
          currentType = `Closure(${pStr}): ${retStr}`;
        } else {
          let retType = method.returnType;
          if (method.templateParams && method.params && argsInner.trim()) {
            const bindings = inferTemplatesFromArgList(
              argsInner,
              method.params,
              method.templateParams,
              enclosingClass,
              activeBlock,
              varTypes,
              project,
              depth + 1,
              undefined,
              scopeCtx
            );
            retType = substituteTemplates(retType, bindings);
          }
          currentType = retType.replace(/^(?:self|static|\$this)\b/i, cls.fqcn);
        }
      } else if (cls.cases.has(memberToken) || cls.kind === 'enum') {
        currentType = cls.fqcn;
      } else {
        return null;
      }
    }
  } else if (/^([\\A-Za-z_][\\A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/.test(normalized)) {
    const fm = /^([\\A-Za-z_][\\A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/.exec(normalized)!;
    const rawFn = fm[1];
    if (NON_CALL_KEYWORDS.has(rawFn.toLowerCase())) return null;

    const openParen = fm[0].length - 1;
    const closeParen = readBalancedGroup(normalized, openParen, '(', ')');
    if (closeParen === -1) return null;
    const argsInner = normalized.slice(openParen + 1, closeParen);
    pos = closeParen + 1;

    const fn = resolveFunctionInfo(rawFn, activeBlock, project);
    if (fn?.returnType) {
      if (argsInner.trim() === '...') {
        const pStr = (fn.params || [])
          .map((p) => (p.type ? `${p.type} $${p.name}` : `mixed $${p.name}`))
          .join(', ');
        currentType = `Closure(${pStr}): ${fn.returnType}`;
      } else {
        let retType = fn.returnType;
        if (fn.templateParams && fn.params && argsInner.trim()) {
          const bindings = inferTemplatesFromArgList(
            argsInner,
            fn.params,
            fn.templateParams,
            enclosingClass,
            activeBlock,
            varTypes,
            project,
            depth + 1,
            undefined,
            scopeCtx
          );
          retType = substituteTemplates(retType, bindings);
        }
        currentType = retType;
      }
    } else {
      const shortLower = (rawFn.split('\\').pop() || rawFn).toLowerCase();
      currentType = resolveStdlibFunctionReturn(
        shortLower,
        argsInner,
        enclosingClass,
        activeBlock,
        varTypes,
        project,
        depth + 1
      );
    }
  } else {
    return null;
  }

  // 5. Unified postfix chain loop: `[key]`, `->prop`, `->method(...)`, `?->...`
  while (pos < normalized.length && currentType) {
    while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;
    if (pos >= normalized.length) break;

    if (normalized[pos] === '[') {
      const closeBracket = readBalancedGroup(normalized, pos, '[', ']');
      if (closeBracket === -1) break;
      const keyExpr = normalized.slice(pos + 1, closeBracket);
      const expanded = expandTypeAliases(currentType, project, 0, scopeCtx);
      currentType = unwrapArrayElementType(expanded, keyExpr);
      pos = closeBracket + 1;
      continue;
    }

    if (normalized[pos] === '(') {
      const closeParen = readBalancedGroup(normalized, pos, '(', ')');
      if (closeParen === -1) break;
      const callArgsInner = normalized.slice(pos + 1, closeParen);
      pos = closeParen + 1;

      const expanded = expandTypeAliases(currentType, project, 0, scopeCtx);
      const callableSig = parseCallableTypeExpr(expanded);
      if (callableSig?.returnType) {
        currentType = callableSig.returnType;
        continue;
      }

      const { base, args } = parseGenericTypeExpr(expanded);
      const cls = resolveClassInfo(base, activeBlock, project);
      if (cls) {
        const invokeMethod = findMethodInHierarchy(cls, '__invoke', false, activeBlock, project);
        if (invokeMethod?.returnType) {
          const subs = new Map<string, string>();
          for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
            subs.set(cls.templateParams[i], args[i]);
          }
          if (invokeMethod.templateParams && invokeMethod.params && callArgsInner.trim()) {
            const mBindings = inferTemplatesFromArgList(
              callArgsInner,
              invokeMethod.params,
              invokeMethod.templateParams,
              enclosingClass,
              activeBlock,
              varTypes,
              project,
              depth + 1,
              subs,
              scopeCtx
            );
            for (const [k, v] of mBindings) subs.set(k, v);
          }
          currentType = substituteTemplates(invokeMethod.returnType, subs);
          continue;
        }
      }
      return null;
    }

    const opLen = normalized.startsWith('?->', pos)
      ? 3
      : normalized.startsWith('->', pos)
        ? 2
        : 0;
    if (opLen > 0) {
      pos += opLen;
      while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;
      const nameMatch = /^([a-zA-Z_][a-zA-Z0-9_]*)/.exec(normalized.slice(pos));
      if (!nameMatch) break;

      const memberName = nameMatch[1];
      pos += memberName.length;

      if (normalized[pos] === '<') {
        const closeAngle = readBalancedGroup(normalized, pos, '<', '>');
        if (closeAngle !== -1) pos = closeAngle + 1;
      }

      let isCall = false;
      let argsInner = '';
      if (normalized[pos] === '(') {
        const closeParen = readBalancedGroup(normalized, pos, '(', ')');
        if (closeParen === -1) break;
        isCall = true;
        argsInner = normalized.slice(pos + 1, closeParen);
        pos = closeParen + 1;
      }

      const expandedCurrent = expandTypeAliases(currentType, project, 0, scopeCtx);
      const { base, args } = parseGenericTypeExpr(expandedCurrent);
      const cls = resolveClassInfo(base, activeBlock, project);

      if (!cls) {
        if (!isCall) {
          const objFields = extractShapeFields(expandedCurrent, 'object');
          const hitField = objFields.find((f) => f.key === memberName);
          if (hitField) {
            currentType = hitField.type;
            continue;
          }
        }
        return null;
      }

      const subs = new Map<string, string>();
      for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
        subs.set(cls.templateParams[i], args[i]);
      }

      let nextType: string | null = null;

      if (isCall) {
        const hit = findMethodInHierarchy(cls, memberName, false, activeBlock, project);
        if (hit) {
          if (argsInner.trim() === '...') {
            const pStr = (hit.params || [])
              .map((p) => {
                const pt = p.type ? substituteTemplates(p.type, subs) : 'mixed';
                return `${pt} $${p.name}`;
              })
              .join(', ');
            const retStr = hit.returnType
              ? substituteTemplates(hit.returnType, subs).replace(/^(?:self|static|\$this)\b/i, cls.fqcn)
              : 'mixed';
            currentType = `Closure(${pStr}): ${retStr}`;
            continue;
          }
          if (hit.templateParams && hit.params && argsInner.trim()) {
            const mBindings = inferTemplatesFromArgList(
              argsInner,
              hit.params,
              hit.templateParams,
              enclosingClass,
              activeBlock,
              varTypes,
              project,
              depth + 1,
              subs,
              scopeCtx
            );
            for (const [k, v] of mBindings) subs.set(k, v);
          }
          nextType = hit.returnType || null;
        }
      } else {
        if (cls.kind === 'enum' && (memberName === 'name' || memberName === 'value')) {
          nextType = memberName === 'name' ? 'string' : 'int|string';
        } else {
          const hit = findPropertyInHierarchy(cls, memberName, false, activeBlock, project);
          nextType = hit?.rawType || null;
        }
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
      continue;
    }

    break;
  }

  return currentType;
}

export function computeEffectiveVarTypes(
  project: ProjectIndex,
  lineNumber: number,
  includeSelfLineAssign = false,
  doc?: Text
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
  const scopeCtx: AliasScopeContext = { file: project.activeFile, line: lineNumber, activeBlock };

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
      (ev.kind === 'assign' ||
        ev.kind === 'expr' ||
        ev.kind === 'foreachElem' ||
        ev.kind === 'destructure' ||
        ev.kind === 'arrayPush');
    if (!isBefore && !isSameAssign) continue;

    if (ev.kind === 'assign' && ev.typeExpr) {
      effective.set(ev.varName, ev.typeExpr);
      continue;
    }

    if (ev.kind === 'closureBody') {
      const pList = ev.closureParams || [];
      const paramTypesStr = pList
        .map((p) => (p.type ? `${p.type} $${p.name}` : `mixed $${p.name}`))
        .join(', ');
      let retType: string | null = null;
      if (ev.closureReturnExpr) {
        const childVars = new Map(effective);
        for (const p of pList) {
          if (p.type) childVars.set(`$${p.name}`, p.type);
        }
        retType = resolveExpressionType(
          ev.closureReturnExpr,
          enclosingClass,
          activeBlock,
          childVars,
          project,
          0,
          undefined,
          scopeCtx
        );
      }
      effective.set(ev.varName, `Closure(${paramTypesStr}): ${retType || 'mixed'}`);
      continue;
    }

    if (ev.kind === 'expr' && ev.sourceExpr) {
      const inferred = resolveExpressionType(
        ev.sourceExpr,
        enclosingClass,
        activeBlock,
        effective,
        project,
        0,
        undefined,
        scopeCtx
      );
      if (!inferred) continue;

      const existing = effective.get(ev.varName);
      if (existing && existing.includes('<') && !inferred.includes('<')) {
        const existingBase = parseGenericTypeExpr(existing).base.toLowerCase();
        const inferredBase = parseGenericTypeExpr(inferred).base.toLowerCase();
        if (existingBase === inferredBase) continue;
      }
      effective.set(ev.varName, inferred);
      continue;
    }

    if (ev.kind === 'destructure' && ev.sourceExpr && ev.destructureTargets) {
      const sourceType = resolveExpressionType(
        ev.sourceExpr,
        enclosingClass,
        activeBlock,
        effective,
        project,
        0,
        undefined,
        scopeCtx
      );
      if (sourceType) {
        const expandedSource = expandTypeAliases(sourceType, project, 0, scopeCtx);
        for (const t of ev.destructureTargets) {
          const elemType = unwrapArrayElementType(expandedSource, t.keyExpr);
          if (elemType) effective.set(t.varName, elemType);
        }
      }
      continue;
    }

    if (ev.kind === 'arrayPush' && ev.sourceExpr) {
      if (effective.has(ev.varName)) continue;
      const valType = resolveExpressionType(
        ev.sourceExpr,
        enclosingClass,
        activeBlock,
        effective,
        project,
        0,
        undefined,
        scopeCtx
      );
      if (valType) {
        effective.set(
          ev.varName,
          ev.pushKeyIsString ? `array<string, ${valType}>` : `list<${valType}>`
        );
      }
      continue;
    }

    if (ev.kind === 'foreachElem' && ev.sourceExpr) {
      const sourceType = resolveExpressionType(
        ev.sourceExpr,
        enclosingClass,
        activeBlock,
        effective,
        project,
        0,
        undefined,
        scopeCtx
      );
      if (sourceType) {
        const expandedSource = expandTypeAliases(sourceType, project, 0, scopeCtx);
        const elemType = unwrapArrayElementType(expandedSource);
        if (elemType) effective.set(ev.varName, elemType);
        if (ev.keyVarName) {
          const keyType = unwrapArrayKeyType(expandedSource);
          if (keyType) effective.set(ev.keyVarName, keyType);
        }
      }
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
        project,
        0,
        undefined,
        scopeCtx
      );
      const spec = buildSpecializedType(cls.fqcn, cls.templateParams, bindings);
      if (spec) {
        effective.set(ev.varName, spec);
      }
    }
  }

  if (
    doc &&
    (activeScope.kind === 'closure' || activeScope.kind === 'arrow') &&
    activeScope.closureStartCol !== undefined &&
    activeScope.paramNames &&
    activeScope.paramNames.length > 0 &&
    activeScope.startLine >= 1 &&
    activeScope.startLine <= doc.lines
  ) {
    try {
      const closurePos = doc.line(activeScope.startLine).from + activeScope.closureStartCol;
      const outerCall = findEnclosingCallContext(
        doc,
        closurePos,
        project,
        enclosingClass,
        activeBlock,
        effective
      );
      if (outerCall?.activeParamType) {
        const expectedCallable = parseCallableTypeExpr(
          expandTypeAliases(outerCall.activeParamType, project, 0, scopeCtx)
        );
        if (expectedCallable) {
          for (let i = 0; i < activeScope.paramNames.length; i++) {
            const pVar = activeScope.paramNames[i];
            const expectedParamType = expectedCallable.params[i]?.type;
            const cur = effective.get(pVar);
            if (expectedParamType && expectedParamType !== 'mixed' && (!cur || cur === 'mixed')) {
              effective.set(pVar, expectedParamType);
            }
          }
        }
      }
    } catch {}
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

export interface AliasScopeContext {
  file: string;
  line: number;
  activeBlock?: NamespaceBlock;
}

export function getVisibleTypeAliases(
  project: ProjectIndex,
  file: string,
  lineNumber: number
): Map<string, IndexedTypeAlias> {
  const candidates = project.allTypeAliasesList.filter((a) => {
    if (a.sourceFile !== file) return false;
    const start = a.scopeStartLine ?? a.line;
    const end = a.scopeEndLine ?? start;
    return lineNumber >= start && lineNumber <= end;
  });

  candidates.sort((a, b) => {
    const spanA = (a.scopeEndLine ?? a.line) - (a.scopeStartLine ?? a.line);
    const spanB = (b.scopeEndLine ?? b.line) - (b.scopeStartLine ?? b.line);
    if (spanB !== spanA) return spanB - spanA;
    if (Boolean(a.isImport) !== Boolean(b.isImport)) {
      return a.isImport ? -1 : 1;
    }
    return a.line - b.line;
  });

  const visible = new Map<string, IndexedTypeAlias>();
  for (const alias of candidates) {
    visible.set(alias.name, alias);
  }
  return visible;
}

export function resolveTypeAliasDefinition(
  alias: IndexedTypeAlias,
  project: ProjectIndex,
  visited = new Set<string>()
): IndexedTypeAlias | null {
  const key = `${alias.sourceFile}:${alias.line}:${alias.name}`;
  if (visited.has(key)) return null;
  visited.add(key);

  if (!alias.isImport) {
    return alias;
  }

  const targetAliasName = alias.importedAlias || alias.name;
  const targetFromLower = (alias.importedFrom || '').replace(/^\\+/, '').toLowerCase();
  const targetMethodLower = (alias.importedFromMethod || '').toLowerCase();
  if (!targetFromLower) return null;

  const findInList = (
    predicate: (candidate: IndexedTypeAlias) => boolean
  ): IndexedTypeAlias | null => {
    const matches = project.allTypeAliasesList.filter(predicate);
    matches.sort((a, b) => (a.isImport ? 1 : 0) - (b.isImport ? 1 : 0));
    for (const m of matches) {
      const resolved = resolveTypeAliasDefinition(m, project, new Set(visited));
      if (resolved) return resolved;
    }
    return null;
  };

  if (alias.importedFromKind === 'function') {
    const targetShort = targetFromLower.split('\\').pop() || targetFromLower;
    return findInList((c) => {
      if (c.name !== targetAliasName || c.scopeKind !== 'function') return false;
      const fnLower = (c.ownerFunction || '').toLowerCase();
      return fnLower === targetFromLower || fnLower === targetShort;
    });
  }

  if (alias.importedFromKind === 'method') {
    const queue: string[] = [targetFromLower];
    const seenCls = new Set<string>();
    while (queue.length > 0) {
      const curLower = queue.shift()!;
      if (seenCls.has(curLower)) continue;
      seenCls.add(curLower);

      const hit = findInList(
        (c) =>
          c.name === targetAliasName &&
          c.scopeKind === 'method' &&
          (c.ownerFqcn || '').toLowerCase() === curLower &&
          (c.ownerMethod || '').toLowerCase() === targetMethodLower
      );
      if (hit) return hit;

      const cls = project.allClassesByFqcn.get(curLower);
      if (cls) {
        for (const p of [...cls.parents, ...cls.traits]) {
          queue.push(p.replace(/^\\+/, '').toLowerCase());
        }
      }
    }
    return null;
  }

  const queue: string[] = [targetFromLower];
  const seenCls = new Set<string>();
  while (queue.length > 0) {
    const curLower = queue.shift()!;
    if (seenCls.has(curLower)) continue;
    seenCls.add(curLower);

    const hit = findInList(
      (c) =>
        c.name === targetAliasName &&
        c.scopeKind === 'class' &&
        (c.ownerFqcn || '').toLowerCase() === curLower
    );
    if (hit) return hit;

    const cls = project.allClassesByFqcn.get(curLower);
    if (cls) {
      for (const p of [...cls.parents, ...cls.traits]) {
        queue.push(p.replace(/^\\+/, '').toLowerCase());
      }
    }
  }

  return null;
}

export function expandTypeAliases(
  typeExpr: string,
  project: ProjectIndex,
  depth = 0,
  scopeCtx?: AliasScopeContext,
  visited = new Set<string>()
): string {
  if (!typeExpr || depth > 10) return typeExpr;
  const trimmed = typeExpr.trim();
  if (!trimmed) return trimmed;

  const offsetMatch = /^([\s\S]+?)\[(['"]?[a-zA-Z0-9_-]+['"]?)\]$/.exec(trimmed);
  if (offsetMatch) {
    const baseExpanded = expandTypeAliases(offsetMatch[1], project, depth + 1, scopeCtx, visited);
    const elem = unwrapArrayElementType(baseExpanded, offsetMatch[2]);
    if (elem) {
      return expandTypeAliases(elem, project, depth + 1, scopeCtx, visited);
    }
  }

  const intersectParts = splitTopLevelChar(trimmed, '&');
  if (intersectParts.length > 1) {
    const expandedParts = intersectParts.map((p) =>
      expandTypeAliases(p, project, depth + 1, scopeCtx, visited)
    );
    const mergedArray = mergeShapeTypes(expandedParts, 'array');
    if (mergedArray) return mergedArray;
    const mergedObj = mergeShapeTypes(expandedParts, 'object');
    if (mergedObj) return mergedObj;
    return expandedParts.join(' & ');
  }

  const unionParts = splitTopLevelChar(trimmed, '|');
  if (unionParts.length > 1) {
    return unionParts
      .map((p) => expandTypeAliases(p, project, depth + 1, scopeCtx, visited))
      .join(' | ');
  }

  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    return expandTypeAliases(trimmed.slice(1, -1), project, depth + 1, scopeCtx, visited);
  }

  if (trimmed.startsWith('?')) {
    return `?${expandTypeAliases(trimmed.slice(1), project, depth + 1, scopeCtx, visited)}`;
  }

  if (trimmed.endsWith('[]')) {
    return `${expandTypeAliases(trimmed.slice(0, -2), project, depth + 1, scopeCtx, visited)}[]`;
  }

  const shapeMatch = /^(array|non-empty-array|object|stdClass)\{([\s\S]+)\}$/.exec(trimmed);
  if (shapeMatch) {
    const fields = splitTopLevelCommas(shapeMatch[2]).map((f) => {
      const fm = /^(['"]?[a-zA-Z0-9_-]+['"]?\??\s*:(?!:)\s*)([\s\S]+)$/.exec(f.trim());
      if (!fm) return f.trim();
      return `${fm[1]}${expandTypeAliases(fm[2], project, depth + 1, scopeCtx, visited)}`;
    });
    return `${shapeMatch[1]}{${fields.join(', ')}}`;
  }

  const lookupAlias = (identName: string): IndexedTypeAlias | undefined => {
    if (scopeCtx) {
      const visible = getVisibleTypeAliases(project, scopeCtx.file, scopeCtx.line);
      const scopedHit = visible.get(identName);
      if (scopedHit) return scopedHit;
    }
    return project.allTypeAliases.get(identName);
  };

  const ltIdx = trimmed.indexOf('<');
  if (ltIdx !== -1 && trimmed.endsWith('>')) {
    const base = trimmed.slice(0, ltIdx).trim();
    const shortBase = base.replace(/^\\+/, '').split('\\').pop() || base;
    const args = splitTopLevelCommas(trimmed.slice(ltIdx + 1, -1));
    const expandedArgs = args.map((a) =>
      expandTypeAliases(a, project, depth + 1, scopeCtx, visited)
    );

    const aliasEntry = lookupAlias(shortBase);
    if (aliasEntry) {
      const resolved = resolveTypeAliasDefinition(aliasEntry, project);
      if (resolved && resolved.docType) {
        const visitKey = `${resolved.sourceFile}:${resolved.line}:${resolved.name}`;
        if (visited.has(visitKey)) {
          return `${shortBase}<${expandedArgs.join(', ')}>`;
        }
        const nextVisited = new Set(visited);
        nextVisited.add(visitKey);

        const subs = new Map<string, string>();
        const tParams = resolved.templateParams || [];
        const tDefaults = resolved.templateDefaults || {};
        for (let i = 0; i < tParams.length; i++) {
          const pName = tParams[i];
          if (i < expandedArgs.length) {
            subs.set(pName, expandedArgs[i]);
          } else if (tDefaults[pName]) {
            subs.set(pName, substituteTemplates(tDefaults[pName], subs));
          }
        }

        const substituted = substituteTemplates(resolved.docType, subs);
        const ownerScope: AliasScopeContext = {
          file: resolved.sourceFile,
          line: resolved.line,
        };
        return expandTypeAliases(substituted, project, depth + 1, ownerScope, nextVisited);
      }
    }

    return `${base}<${expandedArgs.join(', ')}>`;
  }

  const cleanIdent = trimmed.replace(/^\\+/, '');
  const shortIdent = cleanIdent.split('\\').pop() || cleanIdent;
  const aliasEntry = lookupAlias(shortIdent);
  if (aliasEntry) {
    const resolved = resolveTypeAliasDefinition(aliasEntry, project);
    if (resolved && resolved.docType) {
      const visitKey = `${resolved.sourceFile}:${resolved.line}:${resolved.name}`;
      if (visited.has(visitKey)) return shortIdent;
      const nextVisited = new Set(visited);
      nextVisited.add(visitKey);

      const ownerScope: AliasScopeContext = {
        file: resolved.sourceFile,
        line: resolved.line,
      };
      return expandTypeAliases(resolved.docType, project, depth + 1, ownerScope, nextVisited);
    }
  }

  return trimmed;
}

export interface EnclosingCallContext {
  openParenPos: number;
  params: MemberParam[];
  usedNamedArgs: Set<string>;
  positionalCount: number;
  currentArgFragment: string;
  activeParamName: string | null;
  activeParamType: string | null;
}

function stripCommentsKeepingLength(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i++;
      while (i < text.length) {
        out += text[i];
        if (text[i] === '\\' && i + 1 < text.length) {
          i++;
          out += text[i];
        } else if (text[i] === quote) {
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i++;
      }
      if (i < text.length) out += '\n';
      continue;
    }
    if (ch === '#' && next !== '[') {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i++;
      }
      if (i < text.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out += text[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i + 1 < text.length) {
        out += '  ';
        i++;
      }
      continue;
    }
    out += ch;
  }
  return out;
}

export function findEnclosingCallContext(
  doc: Text,
  pos: number,
  project: ProjectIndex,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>
): EnclosingCallContext | null {
  const start = doc.lineAt(Math.max(0, pos - 2000)).from;
  const raw = doc.sliceString(start, pos);
  const cleaned = stripCommentsKeepingLength(raw);

  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let quote: string | null = null;
  let openParenLocal = -1;

  for (let i = cleaned.length - 1; i >= 0; i--) {
    const ch = cleaned[i];
    if (quote) {
      if (ch === quote) {
        let slashes = 0;
        for (let s = i - 1; s >= 0 && cleaned[s] === '\\'; s--) slashes++;
        if (slashes % 2 === 0) quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === ')') paren++;
    else if (ch === ']') bracket++;
    else if (ch === '}') brace++;
    else if (ch === '[') {
      if (bracket > 0) bracket--;
      else return null;
    } else if (ch === '{') {
      if (brace > 0) brace--;
      else return null;
    } else if (ch === '(') {
      if (paren > 0) paren--;
      else {
        openParenLocal = i;
        break;
      }
    }
  }

  if (openParenLocal === -1) return null;

  const openParenPos = start + openParenLocal;
  const beforeParen = cleaned.slice(0, openParenLocal).trimEnd();
  if (!beforeParen) return null;

  const insideArgsRaw = cleaned.slice(openParenLocal + 1);
  const argSegments: string[] = [];
  let pDepth = 0;
  let bDepth = 0;
  let cDepth = 0;
  let argQuote: string | null = null;
  let segStart = 0;

  for (let i = 0; i < insideArgsRaw.length; i++) {
    const ch = insideArgsRaw[i];
    if (argQuote) {
      if (ch === '\\') i++;
      else if (ch === argQuote) argQuote = null;
      continue;
    }
    if (ch === "'" || ch === '"') argQuote = ch;
    else if (ch === '(') pDepth++;
    else if (ch === ')') pDepth = Math.max(0, pDepth - 1);
    else if (ch === '[') bDepth++;
    else if (ch === ']') bDepth = Math.max(0, bDepth - 1);
    else if (ch === '{') cDepth++;
    else if (ch === '}') cDepth = Math.max(0, cDepth - 1);
    else if (ch === ',' && pDepth === 0 && bDepth === 0 && cDepth === 0) {
      argSegments.push(insideArgsRaw.slice(segStart, i).trim());
      segStart = i + 1;
    }
  }
  const currentArgFragment = insideArgsRaw.slice(segStart);

  const usedNamedArgs = new Set<string>();
  let positionalCount = 0;
  for (const seg of argSegments) {
    const nm = /^([a-zA-Z_][a-zA-Z0-9_]*)\s*:(?!:)/.exec(seg);
    if (nm) usedNamedArgs.add(nm[1]);
    else if (seg) positionalCount++;
  }

  let params: MemberParam[] | null = null;
  let calleeTemplates: string[] | undefined;
  const subs = new Map<string, string>();
  const callLine = doc.lineAt(pos).number;
  const scopeCtx: AliasScopeContext = { file: project.activeFile, line: callLine, activeBlock };
  let targetScopeCtx: AliasScopeContext = scopeCtx;

  const methodTail = /(\??->)\s*([a-zA-Z_][a-zA-Z0-9_]*)$/.exec(beforeParen);
  if (methodTail) {
    const methodName = methodTail[2];
    const arrowStartPos = start + beforeParen.length - methodTail[0].length;
    const chainExpr = extractArrowChainBeforePos(doc, arrowStartPos);
    if (chainExpr) {
      const recvType = resolveExpressionType(
        chainExpr,
        enclosingClass,
        activeBlock,
        varTypes,
        project,
        0,
        undefined,
        scopeCtx
      );
      if (recvType) {
        const { base, args } = parseGenericTypeExpr(recvType);
        const cls = resolveClassInfo(base, activeBlock, project);
        if (cls) {
          for (let i = 0; i < cls.templateParams.length && i < args.length; i++) {
            subs.set(cls.templateParams[i], args[i]);
          }
          const m = findMethodInHierarchy(cls, methodName, false, activeBlock, project);
          if (m?.params) {
            params = m.params;
            calleeTemplates = m.templateParams;
            targetScopeCtx = { file: m.file, line: m.line };
          }
        }
      }
    }
  }

  if (!params) {
    const staticTail = /([\\A-Za-z_][\\A-Za-z0-9_]*)::\s*([a-zA-Z_][a-zA-Z0-9_]*)$/.exec(
      beforeParen
    );
    if (staticTail) {
      const rawCls = staticTail[1];
      const methodName = staticTail[2];
      const lr = rawCls.toLowerCase();
      const cls =
        lr === 'self' || lr === 'static'
          ? enclosingClass
          : lr === 'parent' && enclosingClass?.parents[0]
            ? resolveClassInfo(enclosingClass.parents[0], activeBlock, project)
            : resolveClassInfo(rawCls, activeBlock, project);
      if (cls) {
        const sm =
          findMethodInHierarchy(cls, methodName, true, activeBlock, project) ||
          (lr === 'parent'
            ? findMethodInHierarchy(cls, methodName, false, activeBlock, project)
            : null);
        if (sm?.params) {
          params = sm.params;
          calleeTemplates = sm.templateParams;
          targetScopeCtx = { file: sm.file, line: sm.line };
        }
      }
    }
  }

  if (!params) {
    const newTail = /\bnew\s+([\\A-Za-z_][\\A-Za-z0-9_]*)$/.exec(beforeParen);
    if (newTail) {
      const lr = newTail[1].toLowerCase();
      const cls =
        lr === 'self' || lr === 'static'
          ? enclosingClass
          : resolveClassInfo(newTail[1], activeBlock, project);
      if (cls) {
        const ctor = findMethodInHierarchy(cls, '__construct', false, activeBlock, project);
        if (ctor?.params) {
          params = ctor.params;
          calleeTemplates = cls.templateParams;
          targetScopeCtx = { file: ctor.file, line: ctor.line };
        }
      }
    }
  }

  if (!params) {
    const fnTail = /([\\A-Za-z_][\\A-Za-z0-9_]*)$/.exec(beforeParen);
    if (fnTail && !NON_CALL_KEYWORDS.has(fnTail[1].toLowerCase())) {
      const fn = resolveFunctionInfo(fnTail[1], activeBlock, project);
      if (fn?.params) {
        params = fn.params;
        calleeTemplates = fn.templateParams;
        targetScopeCtx = { file: fn.sourceFile, line: fn.line };
      }
    }
  }

  if (!params) {
    const exprChain = extractArrowChainBeforePos(doc, openParenPos);
    if (exprChain) {
      const exprType = resolveExpressionType(
        exprChain,
        enclosingClass,
        activeBlock,
        varTypes,
        project,
        0,
        undefined,
        scopeCtx
      );
      if (exprType) {
        const expanded = expandTypeAliases(exprType, project, 0, scopeCtx);
        const cSig = parseCallableTypeExpr(expanded);
        if (cSig && cSig.params.length > 0) {
          params = cSig.params.map((cp, idx) => ({
            name: cp.name || `arg${idx + 1}`,
            type: cp.type,
          }));
        }
      }
    }
  }

  if (!params || params.length === 0) return null;

  if (calleeTemplates && calleeTemplates.length > 0 && argSegments.length > 0) {
    const siblingBindings = inferTemplatesFromArgList(
      argSegments.join(', '),
      params,
      calleeTemplates,
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      0,
      subs,
      scopeCtx
    );
    for (const [k, v] of siblingBindings) {
      if (!subs.has(k)) subs.set(k, v);
    }
  }

  const resolvedParams = params.map((p) => ({
    name: p.name,
    type: p.type ? expandTypeAliases(substituteTemplates(p.type, subs), project, 0, targetScopeCtx) : null,
  }));

  const curNamed = /^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:(?!:)/.exec(currentArgFragment);
  let activeParamName: string | null = null;
  let activeParamType: string | null = null;
  if (curNamed) {
    activeParamName = curNamed[1];
    const hit = resolvedParams.find((rp) => rp.name === activeParamName);
    activeParamType = hit?.type ?? null;
  } else if (usedNamedArgs.size === 0 && positionalCount < resolvedParams.length) {
    activeParamName = resolvedParams[positionalCount].name;
    activeParamType = resolvedParams[positionalCount].type;
  }

  return {
    openParenPos,
    params: resolvedParams,
    usedNamedArgs,
    positionalCount,
    currentArgFragment,
    activeParamName,
    activeParamType,
  };
}

export interface EnclosingArrayLiteralContext {
  expectedType: string;
  usedKeys: Set<string>;
  isValuePosition: boolean;
  valueKeyName: string | null;
}

export function findEnclosingArrayLiteralContext(
  doc: Text,
  quoteStartPos: number,
  project: ProjectIndex,
  enclosingClass: IndexedClass | null,
  activeBlock: NamespaceBlock,
  varTypes: Map<string, string>
): EnclosingArrayLiteralContext | null {
  const start = doc.lineAt(Math.max(0, quoteStartPos - 2000)).from;
  const raw = doc.sliceString(start, quoteStartPos);
  const cleaned = stripCommentsKeepingLength(raw);

  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let quote: string | null = null;
  let openBracketLocal = -1;

  for (let i = cleaned.length - 1; i >= 0; i--) {
    const ch = cleaned[i];
    if (quote) {
      if (ch === quote) {
        let slashes = 0;
        for (let s = i - 1; s >= 0 && cleaned[s] === '\\'; s--) slashes++;
        if (slashes % 2 === 0) quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === ')') paren++;
    else if (ch === ']') bracket++;
    else if (ch === '}') brace++;
    else if (ch === '(') {
      if (paren > 0) paren--;
      else return null;
    } else if (ch === '{') {
      if (brace > 0) brace--;
      else return null;
    } else if (ch === '[') {
      if (bracket > 0) bracket--;
      else {
        openBracketLocal = i;
        break;
      }
    }
  }

  if (openBracketLocal === -1) return null;

  const openBracketPos = start + openBracketLocal;
  const insideBracket = cleaned.slice(openBracketLocal + 1);

  const entries = splitCallArgs(insideBracket);
  const lastCommaIdx = (() => {
    let p = 0;
    let b = 0;
    let q: string | null = null;
    let last = -1;
    for (let i = 0; i < insideBracket.length; i++) {
      const ch = insideBracket[i];
      if (q) {
        if (ch === '\\') i++;
        else if (ch === q) q = null;
        continue;
      }
      if (ch === "'" || ch === '"') q = ch;
      else if (ch === '(') p++;
      else if (ch === ')') p = Math.max(0, p - 1);
      else if (ch === '[') b++;
      else if (ch === ']') b = Math.max(0, b - 1);
      else if (ch === ',' && p === 0 && b === 0) last = i;
    }
    return last;
  })();

  const tailAfterComma = insideBracket.slice(lastCommaIdx + 1).trim();
  const valueArrow = /^(['"])([a-zA-Z0-9_-]+)\1\s*=>$/.exec(tailAfterComma);
  const isValuePosition = Boolean(valueArrow);
  const valueKeyName = valueArrow ? valueArrow[2] : null;
  if (!isValuePosition && tailAfterComma !== '') {
    return null;
  }

  const usedKeys = new Set<string>();
  for (const e of entries) {
    const km = /^(['"])([a-zA-Z0-9_-]+)\1\s*=>/.exec(e);
    if (km) usedKeys.add(km[2]);
  }

  let expectedType: string | null = null;
  const callCtx = findEnclosingCallContext(
    doc,
    openBracketPos,
    project,
    enclosingClass,
    activeBlock,
    varTypes
  );
  if (callCtx?.activeParamType) {
    expectedType = callCtx.activeParamType;
  }

  if (!expectedType) {
    const beforeBracket = cleaned.slice(0, openBracketLocal).trimEnd();
    const varAssign = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=$/.exec(beforeBracket);
    if (varAssign) {
      expectedType = varTypes.get(varAssign[1]) || null;
    }
  }

  if (!expectedType) return null;

  const arrLine = doc.lineAt(quoteStartPos).number;
  return {
    expectedType: expandTypeAliases(expectedType, project, 0, { file: project.activeFile, line: arrLine, activeBlock }),
    usedKeys,
    isValuePosition,
    valueKeyName,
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
