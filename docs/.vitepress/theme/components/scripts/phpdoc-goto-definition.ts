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
  kind: 'class' | 'interface' | 'trait' | 'enum' | 'method' | 'property' | 'constant' | 'case' | 'function' | 'type';
  name: string;
  fqcn?: string;
  signature: string;
  rawType?: string;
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
  templateParams: string[];
  parents: string[];
  traits: string[];
  members: Map<string, DefinitionTarget>;
  staticMembers: Map<string, DefinitionTarget>;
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
  varTypes: Map<string, string>;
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
  let start = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '<') angle++;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === ',' && angle === 0 && brace === 0 && paren === 0) {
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
  return typeExpr.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (m) => subs.get(m) ?? m);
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

function cloneIndexedClass(cls: IndexedClass): IndexedClass {
  return {
    ...cls,
    templateParams: [...cls.templateParams],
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
    varTypes: new Map(idx.varTypes),
    classRanges: [...idx.classRanges],
  };
}

function buildFileIndex(file: string, content: string): FileIndex {
  const cached = fileIndexCache.get(file);
  if (cached && cached.content === content) {
    return cached.index;
  }

  const index: FileIndex = {
    imports: new Map(),
    classes: new Map(),
    classesByFqcn: new Map(),
    functions: new Map(),
    functionsByFqcn: new Map(),
    constants: new Map(),
    constantsByFqcn: new Map(),
    typeAliases: new Map(),
    varTypes: new Map(),
    classRanges: [],
  };

  const lines = content.split('\n');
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
        });
      }

      const parsedVar = extractVarDocType(rawLine);
      if (parsedVar && parsedVar.varName) {
        index.varTypes.set(parsedVar.varName, parsedVar.typeExpr);
      }

      if (trimmed.includes('*/')) {
        inDocblock = false;
      }
      stripNonCode(rawLine, blockState);
      continue;
    }

    const codeText = stripNonCode(rawLine, blockState);

    if (!activeClass) {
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
      for (const entry of pendingDocblockLines) {
        const tm = /@(?:phpstan-|psalm-)?template(?:-covariant|-contravariant)?\s+([A-Z][a-zA-Z0-9_]*)/.exec(entry.text);
        if (tm) templateParams.push(tm[1]);
      }

      const cleanSig = trimmed.replace(/\s*\{.*$/, '').trim();
      const cls: IndexedClass = {
        name,
        fqcn,
        kind,
        file,
        line: lineNum,
        signature: cleanSig,
        templateParams,
        parents,
        traits: [],
        members: new Map(),
        staticMembers: new Map(),
      };

      for (const entry of pendingDocblockLines) {
        const magicProp = parseMagicProperty(entry.text);
        if (magicProp) {
          cls.members.set(magicProp.name, {
            file,
            line: entry.line,
            kind: 'property',
            name: magicProp.name,
            signature: `@${magicProp.access} ${magicProp.type} $${magicProp.name}`,
            rawType: magicProp.type,
          });
        }

        const magicMethod = parseMagicMethod(entry.text);
        if (magicMethod) {
          const target: DefinitionTarget = {
            file,
            line: entry.line,
            kind: 'method',
            name: magicMethod.name,
            signature: `@method ${magicMethod.isStatic ? 'static ' : ''}${magicMethod.returnType} ${magicMethod.name}(${magicMethod.params})`,
            rawType: magicMethod.returnType,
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
            index.varTypes.set(assignMatch[1], unnamedVar.typeExpr);
            break;
          }
        }
      }
      pendingDocblockLines = [];
    }

    const hostClass = activeClass?.cls || pendingClass?.cls || null;
    if (hostClass) {
      const inClassDirectBody = activeClass !== null && braceDepth === activeClass.enterDepth + 1;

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
            signature: `${hostClass.name}::${constMatch[1]}`,
          });
        }

        if (hostClass.kind === 'enum') {
          const caseMatch = /^\s*case\s+([A-Za-z_][a-zA-Z0-9_]*)/.exec(codeText);
          if (caseMatch) {
            hostClass.staticMembers.set(caseMatch[1], {
              file,
              line: lineNum,
              kind: 'case',
              name: caseMatch[1],
              signature: `enum ${hostClass.name}::${caseMatch[1]}`,
            });
          }
        }
      }

      const methodMatch = /^\s*(?:(?:public|protected|private|static|final|abstract)\s+)*function\s+&?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/.exec(codeText);
      if (methodMatch) {
        const mName = methodMatch[1];
        const isStatic = /\bstatic\b/.test(codeText.slice(0, codeText.indexOf('function')));
        const sig = trimmed.replace(/\s*\{.*$/, '').replace(/\s*;$/, '').trim();
        let retType: string | undefined;
        for (const entry of memberDocLines) {
          const rm = /@(?:phpstan-|psalm-)?return\s+(.+)/.exec(entry.text);
          if (rm) {
            retType = rm[1].replace(/\*\/\s*$/, '').trim();
            break;
          }
        }
        if (!retType) {
          const nativeRet = /\)\s*:\s*([?\\A-Za-z0-9_|&]+)/.exec(codeText);
          if (nativeRet) retType = nativeRet[1];
        }
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'method',
          name: mName,
          signature: sig,
          rawType: retType,
        };
        if (isStatic) hostClass.staticMembers.set(mName, target);
        else hostClass.members.set(mName, target);
      }

      let docPropType: string | undefined;
      for (const entry of memberDocLines) {
        const parsed = extractVarDocType(entry.text);
        if (parsed) {
          docPropType = parsed.typeExpr;
          break;
        }
      }

      const propRegex = /\b(?:public|protected|private)\s+(?:(?:static|readonly|private\(set\)|protected\(set\))\s+)*(?:([?\\a-zA-Z0-9_|&]+)\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        const isStatic = /\bstatic\b/.test(pm[0]);
        const rawType = (inClassDirectBody && docPropType) ? docPropType : pm[1];
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'property',
          name: pm[2],
          signature: pm[0].trim(),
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
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'function',
          name: fnName,
          fqcn,
          signature: sig,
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

    const newMatch = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*new\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)/.exec(codeText);
    if (newMatch) {
      const existing = index.varTypes.get(newMatch[1]);
      if (!existing || !existing.includes('<')) {
        index.varTypes.set(newMatch[1], newMatch[2]);
      }
    }

    const arrLiteralNew = /(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*\[\s*(?:[^,\]]+=>\s*)?new\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)/.exec(codeText);
    if (arrLiteralNew && !index.varTypes.has(arrLiteralNew[1])) {
      index.varTypes.set(arrLiteralNew[1], `list<${arrLiteralNew[2]}>`);
    }

    const typedParamRegex = /\??\\?(?:[A-Za-z0-9_]+\\)*([A-Z][a-zA-Z0-9_]*)\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)/g;
    let tpm: RegExpExecArray | null;
    while ((tpm = typedParamRegex.exec(codeText)) !== null) {
      if (!index.varTypes.has(tpm[2])) {
        index.varTypes.set(tpm[2], tpm[1]);
      }
    }

    for (let i = 0; i < codeText.length; i++) {
      const ch = codeText[i];
      if (ch === '{') {
        if (pendingBracketNs) {
          pendingBracketNs.enterDepth = braceDepth;
          activeBracketNs = pendingBracketNs;
          pendingBracketNs = null;
        } else if (pendingClass) {
          pendingClass.enterDepth = braceDepth;
          activeClass = pendingClass;
          pendingClass = null;
        }
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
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

  if (rootVar === '$this') {
    const enc = activeIndex.classRanges.find((r) => lineNumber >= r.startLine && lineNumber <= r.endLine);
    currentType = enc ? enc.fqcn : null;
  } else {
    currentType = activeIndex.varTypes.get(rootVar) || null;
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

function resolveSymbolAtPos(
  view: EditorView,
  pos: number,
  getProjectContext?: () => GotoContextProvider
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

  const skipIfSelf = (target: DefinitionTarget | null): ResolvedHit | null => {
    if (!target) return null;
    if (target.file === activeFile && target.line === line.number) {
      return null;
    }
    return { from, to, target };
  };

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
          if (hit) return { from: line.from + fqcnStart, to: line.from + fqcnEnd, target: hit };
        }
      } else if (useLineMatch[1]?.startsWith('const')) {
        for (const idx of allIndexes) {
          const hit = idx.constantsByFqcn.get(lower);
          if (hit) return { from: line.from + fqcnStart, to: line.from + fqcnEnd, target: hit };
        }
      } else {
        const cls = findClassByName(fqcn, activeIndex, allIndexes);
        if (cls) {
          return skipIfSelf({
            file: cls.file,
            line: cls.line,
            kind: cls.kind,
            name: cls.name,
            fqcn: cls.fqcn,
            signature: cls.signature,
          });
        }
      }
    }
  }

  const beforeWord = text.slice(0, start);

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
    return skipIfSelf(member);
  }

  const arrowBefore = /(\$[A-Za-z_][A-Za-z0-9_]*(?:(?:\??->[A-Za-z_][A-Za-z0-9_]*(?:\([^()]*\))?)|(?:\[[^\]]*\]))*)\??->\s*$/.exec(beforeWord);
  if (arrowBefore) {
    const resolvedType = resolveGotoChainType(arrowBefore[1], line.number, activeIndex, allIndexes);
    if (!resolvedType) return null;
    const { base } = parseGenericTypeExpr(resolvedType);
    const cls = findClassByName(base, activeIndex, allIndexes);
    if (!cls) return null;
    const member = findMemberInHierarchy(cls, word, false, activeIndex, allIndexes);
    return skipIfSelf(member);
  }

  if (/\??->\s*$/.test(beforeWord)) {
    return null;
  }

  for (const idx of allIndexes) {
    const alias = idx.typeAliases.get(word);
    if (alias) return skipIfSelf(alias);
  }

  const cls = findClassByName(word, activeIndex, allIndexes);
  if (cls) {
    return skipIfSelf({
      file: cls.file,
      line: cls.line,
      kind: cls.kind,
      name: cls.name,
      fqcn: cls.fqcn,
      signature: cls.signature,
    });
  }

  const importedFn = activeIndex.imports.get(word);
  if (importedFn) {
    for (const idx of allIndexes) {
      const hit = idx.functionsByFqcn.get(importedFn.toLowerCase());
      if (hit) return skipIfSelf(hit);
    }
  }

  for (const idx of allIndexes) {
    const fn = idx.functions.get(word);
    if (fn) return skipIfSelf(fn);
  }

  for (const idx of allIndexes) {
    const c = idx.constants.get(word);
    if (c) return skipIfSelf(c);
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

      const hit = resolveSymbolAtPos(view, pos, getProjectContext);
      if (!hit) return null;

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
          badge.className = `cm-goto-kind kind-${hit.target.kind}`;
          badge.textContent = hit.target.kind;

          const sig = document.createElement('code');
          sig.className = 'cm-goto-sig';
          sig.textContent = hit.target.signature;

          top.appendChild(badge);
          top.appendChild(sig);

          const bottom = document.createElement('div');
          bottom.className = 'cm-goto-tooltip-bottom';

          const locBtn = document.createElement('button');
          locBtn.type = 'button';
          locBtn.className = 'cm-goto-loc';
          locBtn.textContent = `${hit.target.file}:${hit.target.line} ↗`;
          locBtn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            onNavigate(hit.target);
          });

          const hint = document.createElement('span');
          hint.className = 'cm-goto-hint';
          hint.textContent = `${modLabel} to open`;

          bottom.appendChild(locBtn);
          bottom.appendChild(hint);

          dom.appendChild(top);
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

      const hit = resolveSymbolAtPos(view, pos, getProjectContext);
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

      const hit = resolveSymbolAtPos(view, pos, getProjectContext);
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
          const hit = resolveSymbolAtPos(view, view.state.selection.main.head, getProjectContext);
          if (!hit) return false;
          onNavigate(hit.target);
          return true;
        },
      },
    ])
  );

  return [hoverLinkField, flashLineField, tooltipExt, eventHandlers, f12Keymap];
}