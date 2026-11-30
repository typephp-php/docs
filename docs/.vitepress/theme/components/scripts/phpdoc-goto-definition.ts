import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  keymap,
  type Tooltip,
} from '@codemirror/view';
import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state';

export interface DefinitionTarget {
  file: string;
  line: number;
  kind: 'class' | 'interface' | 'trait' | 'enum' | 'method' | 'property' | 'constant' | 'case' | 'function' | 'type';
  name: string;
  fqcn?: string;
  signature: string;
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
  classRanges: Array<{ name: string; startLine: number; endLine: number }>;
}

interface ResolvedHit {
  from: number;
  to: number;
  target: DefinitionTarget;
}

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
  let braceDepth = 0;
  const blockState = { inBlock: false };
  let inDocblock = false;
  let pendingDocblockLines: string[] = [];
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
      pendingDocblockLines.push(rawLine);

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

      const namedVar = /@var\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][A-Za-z0-9_]*)(?:<[^>]*>)?\s+(\$[a-zA-Z_][a-zA-Z0-9_]*)/.exec(rawLine);
      if (namedVar) {
        index.varTypes.set(namedVar[2], namedVar[1]);
      }

      if (trimmed.includes('*/')) {
        inDocblock = false;
      }
      stripNonCode(rawLine, blockState);
      continue;
    }

    const codeText = stripNonCode(rawLine, blockState);

    const nsMatch = /^\s*namespace\s+([A-Za-z_][A-Za-z0-9_\\]*)\s*[;{]/.exec(codeText);
    if (nsMatch) {
      currentNamespace = nsMatch[1].replace(/^\\+/, '');
    }

    if (!activeClass) {
      const useMatch = /^\s*use\s+(?:(?:function|const)\s+)?\\?([A-Za-z_][A-Za-z0-9_\\]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?\s*;/.exec(codeText);
      if (useMatch) {
        const fqcn = useMatch[1];
        const shortName = useMatch[2] || fqcn.split('\\').pop() || fqcn;
        index.imports.set(shortName, fqcn);
      }
    }

    const classMatch = /^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_][A-Za-z0-9_]*)(.*)/.exec(codeText);
    if (classMatch) {
      const kind = classMatch[1] as IndexedClass['kind'];
      const name = classMatch[2];
      const tail = classMatch[3] || '';
      const fqcn = currentNamespace ? `${currentNamespace}\\${name}` : name;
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

      const cleanSig = trimmed.replace(/\s*\{.*$/, '').trim();
      const cls: IndexedClass = {
        name,
        fqcn,
        kind,
        file,
        line: lineNum,
        signature: cleanSig,
        parents,
        traits: [],
        members: new Map(),
        staticMembers: new Map(),
      };

      for (const docLine of pendingDocblockLines) {
        const magicProp = /@property(?:-read|-write)?\s+([^\s]+)\s+\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(docLine);
        if (magicProp) {
          cls.members.set(magicProp[2], {
            file,
            line: lineNum,
            kind: 'property',
            name: magicProp[2],
            signature: `${cls.name}::$${magicProp[2]} (${magicProp[1]})`,
          });
        }
        const magicMethod = /@method\s+(static\s+)?([^\s(]+)?\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/.exec(docLine);
        if (magicMethod) {
          const target: DefinitionTarget = {
            file,
            line: lineNum,
            kind: 'method',
            name: magicMethod[3],
            signature: `${cls.name}${magicMethod[1] ? '::' : '->'}${magicMethod[3]}(${magicMethod[4].trim()})`,
          };
          if (magicMethod[1]) cls.staticMembers.set(magicMethod[3], target);
          else cls.members.set(magicMethod[3], target);
        }
      }

      index.classes.set(name, cls);
      index.classesByFqcn.set(fqcn.toLowerCase(), cls);
      pendingClass = { cls, enterDepth: braceDepth };
      pendingDocblockLines = [];
    } else if (trimmed !== '' && pendingDocblockLines.length > 0) {
      const assignMatch = /^\s*(\$[a-zA-Z_][a-zA-Z0-9_]*)\s*=/.exec(codeText);
      if (assignMatch) {
        for (const docLine of pendingDocblockLines) {
          const unnamedVar = /@var\s+\\?(?:[A-Za-z0-9_]+\\)*([A-Z][A-Za-z0-9_]*)/.exec(docLine);
          if (unnamedVar) {
            index.varTypes.set(assignMatch[1], unnamedVar[1]);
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
            const clean = raw.trim().split('\\').pop();
            if (clean) hostClass.traits.push(clean);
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
          const caseMatch = /^\s*case\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(codeText);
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
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'method',
          name: mName,
          signature: sig,
        };
        if (isStatic) hostClass.staticMembers.set(mName, target);
        else hostClass.members.set(mName, target);
      }

      const propRegex = /\b(?:public|protected|private)\s+(?:(?:static|readonly|private\(set\)|protected\(set\))\s+)*(?:[?\\a-zA-Z0-9_|&]+\s+)?\$([a-zA-Z_][a-zA-Z0-9_]*)/g;
      let pm: RegExpExecArray | null;
      while ((pm = propRegex.exec(codeText)) !== null) {
        const isStatic = /\bstatic\b/.test(pm[0]);
        const target: DefinitionTarget = {
          file,
          line: lineNum,
          kind: 'property',
          name: pm[1],
          signature: pm[0].trim(),
        };
        if (isStatic) hostClass.staticMembers.set(`$${pm[1]}`, target);
        else hostClass.members.set(pm[1], target);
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
      index.varTypes.set(newMatch[1], newMatch[2]);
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
        if (pendingClass) {
          pendingClass.enterDepth = braceDepth;
          activeClass = pendingClass;
          pendingClass = null;
        }
        braceDepth++;
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (activeClass && braceDepth <= activeClass.enterDepth) {
          index.classRanges.push({
            name: activeClass.cls.name,
            startLine: activeClass.cls.line,
            endLine: lineNum,
          });
          activeClass = null;
        }
      }
    }
  }

  if (activeClass) {
    index.classRanges.push({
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
  const activeIndex = buildFileIndex(activeFile, liveText);
  const allIndexes: FileIndex[] = [activeIndex];

  if (ctx?.files) {
    for (const [fileName, content] of Object.entries(ctx.files)) {
      if (fileName === activeFile || !content) continue;
      if (fileName.endsWith('.stub') || fileName.endsWith('.stub.php')) continue;
      allIndexes.push(buildFileIndex(fileName, content));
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

    for (const parentName of [...cls.parents, ...cls.traits]) {
      const parentCls = findClassByName(parentName, activeIndex, allIndexes);
      if (parentCls && !visited.has(parentCls.fqcn)) {
        queue.push(parentCls);
      }
    }
  }

  return null;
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
  if (staticBefore && word !== 'class') {
    const targetName = staticBefore[1];
    let cls: IndexedClass | null = null;
    if (targetName === 'self' || targetName === 'static') {
      const enc = activeIndex.classRanges.find((r) => line.number >= r.startLine && line.number <= r.endLine);
      if (enc) cls = activeIndex.classes.get(enc.name) || null;
    } else {
      cls = findClassByName(targetName, activeIndex, allIndexes);
    }

    if (cls) {
      const lookupKey = beforeWord.endsWith('$') ? `$${word}` : word;
      const member = findMemberInHierarchy(cls, lookupKey, true, activeIndex, allIndexes);
      if (member) return skipIfSelf(member);
    }
  }

  const arrowBefore = /(\$[A-Za-z_][A-Za-z0-9_]*)\??->\s*$/.exec(beforeWord);
  if (arrowBefore) {
    const varName = arrowBefore[1];
    let cls: IndexedClass | null = null;

    if (varName === '$this') {
      const enc = activeIndex.classRanges.find((r) => line.number >= r.startLine && line.number <= r.endLine);
      if (enc) cls = activeIndex.classes.get(enc.name) || null;
    } else {
      const typeName = activeIndex.varTypes.get(varName);
      if (typeName) cls = findClassByName(typeName, activeIndex, allIndexes);
    }

    if (cls) {
      const member = findMemberInHierarchy(cls, word, false, activeIndex, allIndexes);
      if (member) return skipIfSelf(member);
    }

    for (const idx of allIndexes) {
      for (const c of idx.classes.values()) {
        const hit = c.members.get(word);
        if (hit) return skipIfSelf(hit);
      }
    }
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
          locBtn.textContent = `${hit.target.file}:${hit.target.line}`;
          locBtn.addEventListener('mousedown', (e) => {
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
