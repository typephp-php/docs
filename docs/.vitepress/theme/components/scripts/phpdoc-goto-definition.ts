import {
  closeHoverTooltips,
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  keymap,
  type Tooltip,
} from '@codemirror/view';
import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { forEachDiagnostic } from '@codemirror/lint';
import {
  extractShapeFields,
  parseGenericTypeExpr,
  parseTypeAliasDecl,
  readBalancedGroup,
  substituteTemplates,
} from './php-type-algebra';
import {
  buildProjectIndex,
  computeEffectiveVarTypes,
  expandTypeAliases,
  extractArrowChainBeforePos,
  findConstOrCaseInHierarchy,
  findMethodInHierarchy,
  findPropertyInHierarchy,
  getVisibleTypeAliases,
  resolveTypeAliasDefinition,
  resolveClassInfo,
  resolveExpressionType,
  type IndexedClass,
  type IndexedClassConst,
  type IndexedConstant,
  type IndexedFunction,
  type IndexedMethod,
  type IndexedProperty,
  type IndexedTypeAlias,
  type MemberParam,
  type ProjectContextProvider,
  type ProjectIndex,
} from './php-symbol-index';
import { getCursorZone } from './phpdoc-autocomplete';

export type GotoContextProvider = ProjectContextProvider;

export interface DefinitionTarget {
  file: string;
  line: number;
  kind:
    | 'class'
    | 'interface'
    | 'trait'
    | 'enum'
    | 'method'
    | 'property'
    | 'constant'
    | 'case'
    | 'function'
    | 'type'
    | 'variable';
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
  params?: MemberParam[];
  canNavigate?: boolean;
}

interface ResolvedHit {
  from: number;
  to: number;
  target: DefinitionTarget;
}

const setHoverLinkEffect = StateEffect.define<{
  from: number;
  to: number;
  navigable: boolean;
} | null>();
export const flashLineEffect = StateEffect.define<number | null>();

const hoverLinkDecoration = Decoration.mark({ class: 'cm-goto-link' });
const hoverBuiltinLinkDecoration = Decoration.mark({ class: 'cm-goto-link cm-goto-link-builtin' });
const flashLineDecoration = Decoration.line({ class: 'cm-goto-flash-line' });

const hoverLinkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    if (tr.docChanged) return Decoration.none;
    for (const effect of tr.effects) {
      if (effect.is(setHoverLinkEffect)) {
        if (!effect.value) return Decoration.none;
        const { from, to, navigable } = effect.value;
        if (from >= 0 && to > from && to <= tr.state.doc.length) {
          const deco = navigable ? hoverLinkDecoration : hoverBuiltinLinkDecoration;
          return Decoration.set([deco.range(from, to)]);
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

function classToTarget(cls: IndexedClass): DefinitionTarget {
  const headerName =
    cls.templateDecls.length > 0 ? `${cls.fqcn}<${cls.templateDecls.join(', ')}>` : cls.fqcn;
  return {
    file: cls.sourceFile,
    line: cls.line,
    kind: cls.kind,
    name: cls.name,
    fqcn: cls.fqcn,
    signature: headerName,
    docType: cls.heritageSummary,
    templateParams: cls.templateParams,
  };
}

function methodToTarget(m: IndexedMethod): DefinitionTarget {
  return {
    file: m.file,
    line: m.line,
    kind: 'method',
    name: m.name,
    ownerFqcn: m.ownerFqcn,
    signature: m.signature,
    docType: m.docType,
    rawType: m.returnType,
    params: m.params,
  };
}

function propToTarget(p: IndexedProperty): DefinitionTarget {
  return {
    file: p.file,
    line: p.line,
    kind: 'property',
    name: p.name,
    ownerFqcn: p.ownerFqcn,
    signature: p.signature,
    docType: p.docType,
    rawType: p.rawType,
  };
}

function classConstToTarget(c: IndexedClassConst): DefinitionTarget {
  return {
    file: c.file,
    line: c.line,
    kind: c.kind,
    name: c.name,
    ownerFqcn: c.ownerFqcn,
    signature: c.signature,
  };
}

function fnToTarget(fn: IndexedFunction): DefinitionTarget {
  return {
    file: fn.sourceFile,
    line: fn.line,
    kind: 'function',
    name: fn.name,
    fqcn: fn.fqcn,
    signature: fn.signature,
    docType: fn.docType,
    rawType: fn.returnType,
    params: fn.params,
  };
}

function constToTarget(c: IndexedConstant): DefinitionTarget {
  return {
    file: c.sourceFile,
    line: c.line,
    kind: 'constant',
    name: c.name,
    fqcn: c.fqcn,
    signature: c.signature,
  };
}

function aliasToTarget(
  a: IndexedTypeAlias,
  project: ProjectIndex,
  instantiatedExpr?: string,
  scopeCtx?: { file: string; line: number }
): DefinitionTarget {
  const resolved = a.isImport ? resolveTypeAliasDefinition(a, project) : null;
  let inferredType = resolved?.docType || undefined;

  const exprToExpand = instantiatedExpr || (!a.templateParams?.length ? a.name : undefined);
  if (exprToExpand && scopeCtx) {
    const expanded = expandTypeAliases(exprToExpand, project, 0, scopeCtx);
    if (expanded && expanded !== exprToExpand && expanded !== a.docType) {
      inferredType = expanded;
    }
  }

  return {
    file: a.sourceFile,
    line: a.line,
    kind: 'type',
    name: a.name,
    signature: a.signature,
    docType: a.docType || undefined,
    inferredType,
  };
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
  } else if (member.kind === 'method' && subs.size > 0) {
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
  }

  return enriched;
}

function resolveSymbolAtPos(
  view: EditorView,
  pos: number,
  getProjectContext?: () => GotoContextProvider,
  mode: 'hover' | 'underline' | 'navigate' = 'hover'
): ResolvedHit | null {
  if (pos < 0 || pos > view.state.doc.length) return null;

  const zone = getCursorZone(view.state.doc, pos);
  if (zone === 'lineComment' || zone === 'blockComment') {
    return null;
  }

  if (zone === 'string') {
    if (mode !== 'hover') return null;
    const line = view.state.doc.lineAt(pos);
    const col = pos - line.from;
    const text = line.text;

    // Hover preview for array shape keys inside $expr['key']
    let qStart = col;
    while (qStart > 0 && /[a-zA-Z0-9_-]/.test(text[qStart - 1])) qStart--;
    let qEnd = col;
    while (qEnd < text.length && /[a-zA-Z0-9_-]/.test(text[qEnd])) qEnd++;
    const keyName = text.slice(qStart, qEnd);
    const quote = qStart > 0 ? text[qStart - 1] : '';
    if (
      keyName &&
      (quote === "'" || quote === '"') &&
      text[qEnd] === quote &&
      qStart >= 2 &&
      text[qStart - 2] === '['
    ) {
      const project = buildProjectIndex(
        view.state.doc,
        getProjectContext ? getProjectContext() : undefined
      );
      const { activeBlock, enclosingClass, varTypes } = computeEffectiveVarTypes(
        project,
        line.number,
        true,
        view.state.doc
      );
      const scopeCtx = { file: project.activeFile, line: line.number, activeBlock };
      const bracketPos = line.from + qStart - 2;
      const chainExpr = extractArrowChainBeforePos(view.state.doc, bracketPos);
      if (chainExpr) {
        const exprType = resolveExpressionType(
          chainExpr,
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
          const hitField = extractShapeFields(expanded, 'array').find((f) => f.key === keyName);
          if (hitField) {
            return {
              from: line.from + qStart,
              to: line.from + qEnd,
              target: {
                file: project.activeFile,
                line: line.number,
                kind: 'property',
                name: hitField.key,
                signature: `${hitField.key}${hitField.optional ? '?' : ''}: ${hitField.type}`,
                inferredType: hitField.type,
                canNavigate: false,
              },
            };
          }
        }
      }
    }
    return null;
  }

  const line = view.state.doc.lineAt(pos);
  const col = pos - line.from;
  const text = line.text;

  const isIdentChar = (c: string) => /[A-Za-z0-9_]/.test(c);
  if (col > text.length) return null;

  let start = col;
  if (text[start] === '$' && isIdentChar(text[start + 1] || '')) {
    start++;
  } else if (start > 0 && !isIdentChar(text[start] || '') && isIdentChar(text[start - 1])) {
    start--;
  }
  if (!isIdentChar(text[start] || '')) return null;

  while (start > 0 && isIdentChar(text[start - 1])) start--;
  let end = start;
  while (end < text.length && isIdentChar(text[end])) end++;

  const word = text.slice(start, end);
  if (!word) return null;

  const project = buildProjectIndex(
    view.state.doc,
    getProjectContext ? getProjectContext() : undefined
  );
  const { activeFile } = project;
  const { activeBlock, enclosingClass, varDeclLines, varTypes } = computeEffectiveVarTypes(
    project,
    line.number,
    true,
    view.state.doc
  );
  const scopeCtx = { file: activeFile, line: line.number, activeBlock };

  const from = line.from + start;
  const to = line.from + end;

  const finalizeHit = (
    target: DefinitionTarget | null,
    allowSameLineHover = false
  ): ResolvedHit | null => {
    if (!target) return null;
    const isBuiltin = !target.file;
    const isSameLocation = !isBuiltin && target.file === activeFile && target.line === line.number;
    const canNav = !isBuiltin && !isSameLocation;
    if (mode === 'navigate' && !canNav) return null;
    if (mode === 'underline' && isSameLocation) return null;
    if (mode === 'hover' && !allowSameLineHover && isSameLocation) return null;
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
      if (enclosingClass) {
        return finalizeHit(
          {
            file: enclosingClass.sourceFile,
            line: enclosingClass.line,
            kind: 'variable',
            name: '$this',
            signature: '$this',
            inferredType:
              enclosingClass.templateParams.length > 0
                ? `${enclosingClass.fqcn}<${enclosingClass.templateParams.join(', ')}>`
                : enclosingClass.fqcn,
          },
          true
        );
      }
      return null;
    }

    const declLine = varDeclLines.get(varName);
    const resolvedType = varTypes.get(varName);
    if (!resolvedType && declLine === undefined) return null;

    let displayType = resolvedType || 'mixed';
    if (resolvedType && !resolvedType.includes('<')) {
      const cls = resolveClassInfo(resolvedType, activeBlock, project);
      if (cls && cls.templateParams.length > 0) {
        displayType = `${cls.fqcn} (unbound generic)`;
      } else if (cls) {
        displayType = cls.fqcn;
      }
    }
    let expandedAliasType: string | undefined;
    if (resolvedType) {
      const expanded = expandTypeAliases(resolvedType, project, 0, scopeCtx);
      if (expanded && expanded !== resolvedType) {
        expandedAliasType = expanded;
      }
    }

    const hit = finalizeHit(
      {
        file: activeFile,
        line: declLine ?? line.number,
        kind: 'variable',
        name: varName,
        signature: varName,
        docType: expandedAliasType ? displayType : undefined,
        inferredType: expandedAliasType || displayType,
      },
      true
    );
    if (hit) hit.from = from - 1;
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
        const hitFn = project.allFunctions.get(lower);
        if (hitFn) {
          const hit = finalizeHit(fnToTarget(hitFn));
          if (hit) {
            hit.from = line.from + fqcnStart;
            hit.to = line.from + fqcnEnd;
          }
          return hit;
        }
      } else if (useLineMatch[1]?.startsWith('const')) {
        const hitC = project.allConstants.get(lower);
        if (hitC) {
          const hit = finalizeHit(constToTarget(hitC));
          if (hit) {
            hit.from = line.from + fqcnStart;
            hit.to = line.from + fqcnEnd;
          }
          return hit;
        }
      } else {
        const cls = resolveClassInfo(fqcn, activeBlock, project);
        if (cls) {
          return finalizeHit(classToTarget(cls));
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
      cls = enclosingClass;
    } else if (targetName === 'parent' && enclosingClass?.parents[0]) {
      cls = resolveClassInfo(enclosingClass.parents[0], activeBlock, project);
    } else {
      cls = resolveClassInfo(targetName, activeBlock, project);
    }

    if (!cls) return null;

    if (beforeWord.endsWith('$')) {
      const prop = findPropertyInHierarchy(cls, word, true, activeBlock, project);
      return prop ? finalizeHit(enrichMemberTarget(propToTarget(prop), cls, new Map())) : null;
    }

    const staticMethod =
      findMethodInHierarchy(cls, word, true, activeBlock, project) ||
      (targetName === 'parent'
        ? findMethodInHierarchy(cls, word, false, activeBlock, project)
        : null);
    if (staticMethod) {
      return finalizeHit(enrichMemberTarget(methodToTarget(staticMethod), cls, new Map()));
    }

    if (zone === 'docblock' && /\bfrom\s+/.test(beforeWord)) {
      const instMethod = findMethodInHierarchy(cls, word, false, activeBlock, project);
      if (instMethod) {
        return finalizeHit(enrichMemberTarget(methodToTarget(instMethod), cls, new Map()));
      }
    }

    const constOrCase = findConstOrCaseInHierarchy(cls, word, activeBlock, project);
    if (constOrCase) {
      return finalizeHit(classConstToTarget(constOrCase));
    }

    return null;
  }

  const arrowOnly = /(\??->)\s*$/.exec(beforeWord);
  if (arrowOnly) {
    const arrowStartPos = from - arrowOnly[0].length;
    const chainExpr = extractArrowChainBeforePos(view.state.doc, arrowStartPos);
    if (!chainExpr) return null;
    const resolvedType = resolveExpressionType(
      chainExpr,
      enclosingClass,
      activeBlock,
      varTypes,
      project,
      0,
      undefined,
      scopeCtx
    );
    if (!resolvedType) return null;
    const expandedType = expandTypeAliases(resolvedType, project, 0, scopeCtx);
    const { base } = parseGenericTypeExpr(expandedType);
    const cls = resolveClassInfo(base, activeBlock, project);
    if (!cls) {
      const objFields = extractShapeFields(expandedType, 'object');
      const hitField = objFields.find((f) => f.key === word);
      if (!hitField) return null;
      return finalizeHit(
        {
          file: activeFile,
          line: line.number,
          kind: 'property',
          name: hitField.key,
          signature: `${hitField.key}${hitField.optional ? '?' : ''}: ${hitField.type}`,
          inferredType: hitField.type,
        },
        true
      );
    }

    const isCall = /^\s*\(/.test(text.slice(end));
    const methodHit = findMethodInHierarchy(cls, word, false, activeBlock, project);
    const propHit = findPropertyInHierarchy(cls, word, false, activeBlock, project);

    const memberTarget = isCall
      ? methodHit
        ? methodToTarget(methodHit)
        : propHit
          ? propToTarget(propHit)
          : null
      : propHit
        ? propToTarget(propHit)
        : methodHit
          ? methodToTarget(methodHit)
          : null;

    if (!memberTarget) return null;
    const subs = buildTemplateSubMap(cls, resolvedType);
    return finalizeHit(enrichMemberTarget(memberTarget, cls, subs));
  }

  if (/\??->\s*$/.test(beforeWord)) {
    return null;
  }

  if (text[end] === '\\') {
    return null;
  }

  const qualPrefixMatch = /([\\A-Za-z_][\\A-Za-z0-9_]*\\)$/.exec(beforeWord);
  const qualifiedWord = qualPrefixMatch ? `${qualPrefixMatch[1]}${word}` : word;

  if (zone === 'docblock') {
    if (/\bfrom\s+function\s+(?:[\\A-Za-z0-9_]*\\)?$/.test(beforeWord)) {
      const importedFn = activeBlock.functionImports.get(word);
      const sameNsFn = activeBlock.name
        ? project.allFunctions.get(`${activeBlock.name}\\${qualifiedWord}`.toLowerCase())
        : undefined;
      const fnHit =
        (importedFn ? project.allFunctions.get(importedFn.toLowerCase()) : undefined) ||
        project.allFunctions.get(qualifiedWord.replace(/^\\+/, '').toLowerCase()) ||
        sameNsFn ||
        project.allFunctionsByShort.get(word);
      if (fnHit) return finalizeHit(fnToTarget(fnHit));
    }

    if (/@(?:phpstan-|psalm-)?import-type\s+$/.test(beforeWord)) {
      const impHere = project.allTypeAliasesList.find(
        (a) => a.sourceFile === activeFile && a.line === line.number && a.isImport && a.importedAlias === word
      );
      if (impHere) {
        const origin = resolveTypeAliasDefinition(impHere, project);
        if (origin) return finalizeHit(aliasToTarget(origin, project), true);
      }
    }

    const curAliasDeclMatch = /@(?:phpstan-|psalm-)?type\s+([\s\S]+)$/.exec(text);
    if (curAliasDeclMatch) {
      const parsedDecl = parseTypeAliasDecl(curAliasDeclMatch[1]);
      if (parsedDecl && parsedDecl.templateParams.includes(word)) {
        const tmplIdx = parsedDecl.templateParams.indexOf(word);
        const declStr = parsedDecl.templateDecls[tmplIdx] || word;
        return finalizeHit(
          {
            file: activeFile,
            line: line.number,
            kind: 'type',
            name: word,
            signature: `template ${declStr}`,
            docType: `in ${parsedDecl.name}`,
          },
          true
        );
      }
    }
  }

  const visibleAliases = !qualPrefixMatch
    ? getVisibleTypeAliases(project, activeFile, line.number)
    : null;
  const alias = visibleAliases?.get(word);
  if (alias) {
    let instantiatedExpr: string | undefined;
    const restAfterWord = text.slice(end);
    if (restAfterWord.startsWith('<')) {
      const closeAngle = readBalancedGroup(restAfterWord, 0, '<', '>');
      if (closeAngle !== -1) {
        instantiatedExpr = `${word}${restAfterWord.slice(0, closeAngle + 1)}`;
      }
    }
    return finalizeHit(aliasToTarget(alias, project, instantiatedExpr, scopeCtx), true);
  }

  const cls = resolveClassInfo(qualifiedWord, activeBlock, project);
  if (cls) {
    const target = classToTarget(cls);
    if (cls.templateParams.length > 0 && /\bnew\s+$/.test(beforeWord)) {
      const restLine = text.slice(end);
      const openIdx = restLine.search(/\S/);
      if (openIdx !== -1 && restLine[openIdx] === '(') {
        const closeIdx = readBalancedGroup(restLine, openIdx, '(', ')');
        if (closeIdx !== -1) {
          const newExpr = `new ${word}${restLine.slice(0, closeIdx + 1)}`;
          const inferred = resolveExpressionType(
            newExpr,
            enclosingClass,
            activeBlock,
            varTypes,
            project,
            0,
            undefined,
            scopeCtx
          );
          if (inferred && inferred.includes('<')) {
            target.inferredType = inferred;
          }
        }
      }
    }
    return finalizeHit(target);
  }

  if (zone === 'code') {
    const isCallSite =
      /^\s*\(/.test(text.slice(end)) &&
      !/\bfunction\s+&?$/.test(beforeWord) &&
      !/\bnew\s+$/.test(beforeWord);

    if (isCallSite) {
      const importedFn = activeBlock.functionImports.get(word);
      if (importedFn) {
        const hit = project.allFunctions.get(importedFn.toLowerCase());
        if (hit) return finalizeHit(fnToTarget(hit));
      }

      const sameNsFn = activeBlock.name
        ? project.allFunctions.get(`${activeBlock.name}\\${word}`.toLowerCase())
        : undefined;
      const fnHit =
        sameNsFn ||
        project.allFunctionsByShort.get(word) ||
        project.allFunctions.get(word.toLowerCase());
      if (fnHit) return finalizeHit(fnToTarget(fnHit));
    }

    const isConstSite =
      !/^\s*\(/.test(text.slice(end)) &&
      !/\b(?:const|class|interface|trait|enum|function|namespace|extends|implements|new)\s+$/.test(
        beforeWord
      );

    if (isConstSite) {
      const importedConst = activeBlock.constImports.get(word);
      if (importedConst) {
        const hit = project.allConstants.get(importedConst.toLowerCase());
        if (hit) return finalizeHit(constToTarget(hit));
      }

      const sameNsConst = activeBlock.name
        ? project.allConstants.get(`${activeBlock.name}\\${word}`.toLowerCase())
        : undefined;
      const constHit = sameNsConst || project.allConstantsByShort.get(word);
      if (constHit) return finalizeHit(constToTarget(constHit));
    }
  }

  return null;
}

function isTouchOnlyDevice(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

export function createPhpdocGotoDefinition(
  getProjectContext: () => GotoContextProvider,
  onNavigate: (target: DefinitionTarget) => void
): Extension {
  const modLabel = isMacPlatform() ? '⌘+Click' : 'Ctrl+Click';

  let lastTouchAt = 0;
  let suppressAfterClick = false;
  let lastClickCoords: { x: number; y: number } | null = null;

  const dismissHoverIfOpen = (view: EditorView) => {
    if (view.dom.querySelector('.cm-goto-tooltip')) {
      view.dispatch({ effects: closeHoverTooltips });
    }
  };

  const tooltipExt = hoverTooltip(
    (view, pos): Tooltip | null => {
      if (isTouchOnlyDevice()) return null;
      if (Date.now() - lastTouchAt < 1200) return null;
      if (suppressAfterClick) return null;

      let hasDiagnosticAtPos = false;
      forEachDiagnostic(view.state, (_d, from, to) => {
        if (pos >= from && pos <= to) {
          hasDiagnosticAtPos = true;
        }
      });
      if (hasDiagnosticAtPos) return null;

      const hit = resolveSymbolAtPos(view, pos, getProjectContext, 'hover');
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
            if (
              target.kind === 'property' ||
              target.kind === 'method' ||
              target.kind === 'function'
            ) {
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
          } else if (!target.file) {
            const builtinLabel = document.createElement('span');
            builtinLabel.className = 'cm-goto-hint';
            const fq = target.fqcn || target.ownerFqcn || '';
            builtinLabel.textContent = fq.startsWith('TypePHP\\')
              ? 'TypePHP Runtime API'
              : 'Built-in PHP 8.5';
            bottom.appendChild(builtinLabel);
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
    { hoverTime: 300, hideOnChange: true }
  );

  const eventHandlers = EditorView.domEventHandlers({
    touchstart(_event, view) {
      lastTouchAt = Date.now();
      dismissHoverIfOpen(view);
      return false;
    },

    pointerdown(event, view) {
      if (event.pointerType !== 'mouse') {
        lastTouchAt = Date.now();
        dismissHoverIfOpen(view);
      }
      return false;
    },

    pointermove(event) {
      if (event.pointerType === 'mouse' && Date.now() - lastTouchAt > 300) {
        lastTouchAt = 0;
      } else if (event.pointerType !== 'mouse') {
        lastTouchAt = Date.now();
      }
      return false;
    },

    keydown(_event, view) {
      dismissHoverIfOpen(view);
      return false;
    },

    scroll(_event, view) {
      dismissHoverIfOpen(view);
      return false;
    },

    mousemove(event, view) {
      if (suppressAfterClick && lastClickCoords) {
        if (
          Math.hypot(event.clientX - lastClickCoords.x, event.clientY - lastClickCoords.y) >= 3
        ) {
          suppressAfterClick = false;
          lastClickCoords = null;
        }
      }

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

      const hit = resolveSymbolAtPos(view, pos, getProjectContext, 'underline');
      if (hit) {
        view.dispatch({
          effects: setHoverLinkEffect.of({
            from: hit.from,
            to: hit.to,
            navigable: hit.target.canNavigate !== false,
          }),
        });
      } else if (view.state.field(hoverLinkField, false)?.size) {
        view.dispatch({ effects: setHoverLinkEffect.of(null) });
      }
      return false;
    },

    mousedown(event, view) {
      if (event.button === 0 && !(event.ctrlKey || event.metaKey)) {
        suppressAfterClick = true;
        lastClickCoords = { x: event.clientX, y: event.clientY };
        dismissHoverIfOpen(view);
        return false;
      }

      if (event.button !== 0 || !(event.ctrlKey || event.metaKey)) {
        return false;
      }

      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null) return false;

      const hit = resolveSymbolAtPos(view, pos, getProjectContext, 'underline');
      if (!hit) return false;

      event.preventDefault();
      view.dispatch({ effects: setHoverLinkEffect.of(null) });
      if (hit.target.canNavigate !== false) {
        onNavigate(hit.target);
      }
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
          const hit = resolveSymbolAtPos(
            view,
            view.state.selection.main.head,
            getProjectContext,
            'navigate'
          );
          if (!hit) return false;
          onNavigate(hit.target);
          return true;
        },
      },
    ])
  );

  return [hoverLinkField, flashLineField, tooltipExt, eventHandlers, f12Keymap];
}
