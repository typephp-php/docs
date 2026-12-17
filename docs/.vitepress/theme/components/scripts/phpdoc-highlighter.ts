import { ViewPlugin, Decoration, DecorationSet, EditorView } from '@codemirror/view';
import { RangeSetBuilder } from '@codemirror/state';

const tagDeco = Decoration.mark({ class: 'cm-phpdoc-tag' });
const typeDeco = Decoration.mark({ class: 'cm-phpdoc-type' });
const primitiveDeco = Decoration.mark({ class: 'cm-phpdoc-primitive' });
const genericTypeDeco = Decoration.mark({ class: 'cm-phpdoc-generic-type' });
const bracketDeco = Decoration.mark({ class: 'cm-phpdoc-generic-bracket' });
const varianceDeco = Decoration.mark({ class: 'cm-phpdoc-variance' });
const varDeco = Decoration.mark({ class: 'cm-phpdoc-var' });
const shapeKeyDeco = Decoration.mark({ class: 'cm-phpdoc-shape-key' });
const stringDeco = Decoration.mark({ class: 'cm-phpdoc-string' });
const operatorDeco = Decoration.mark({ class: 'cm-phpdoc-operator' });
const numberDeco = Decoration.mark({ class: 'cm-phpdoc-number' });
const classDeco = Decoration.mark({ class: 'cm-php-class' });
const methodDeco = Decoration.mark({ class: 'cm-php-method' });
const funcDeco = Decoration.mark({ class: 'cm-php-func' });
const thisDeco = Decoration.mark({ class: 'cm-php-this' });
const selfStaticDeco = Decoration.mark({ class: 'cm-php-self-static' });
const propertyDeco = Decoration.mark({ class: 'cm-php-property' });
const keywordDeco = Decoration.mark({ class: 'cm-php-keyword' });

interface LineToken {
  from: number;
  to: number;
  deco: Decoration;
}

const PRIMITIVES_SET = new Set([
  'int', 'integer', 'string', 'bool', 'boolean', 'float', 'double',
  'mixed', 'void', 'never', 'resource', 'callable', 'pure-callable',
  'closure', 'Closure', 'pure-closure', 'pure-Closure', 'static-closure', 'static-Closure',
  'null', 'true', 'false', 'iterable'
]);

const CONTAINERS_SET = new Set([
  'array', 'list', 'non-empty-array', 'non-empty-list', 'object'
]);

const TYPE_WORDS_REGEX = /\b(stdClass|key-of|value-of|int-mask-of|int-mask|int|string|bool|boolean|float|double|positive-int|negative-int|non-positive-int|non-negative-int|non-zero-int|unsigned-int|positive-float|negative-float|non-positive-float|non-negative-float|non-zero-float|finite-float|non-empty-string|numeric-string|lowercase-string|uppercase-string|non-empty-lowercase-string|non-empty-uppercase-string|class-string-map|class-string|interface-string|trait-string|enum-string|callable-string|literal-string|truthy-string|array-key|array|list|non-empty-array|non-empty-list|object|new|static-closure|static-Closure|pure-closure|pure-Closure|pure-callable|callable|closure|iterable|resource|null|true|false|mixed|void|never|self|static|[A-Z][a-zA-Z0-9_]*)\b/g;

const TAG_REGEX = /@(typephp-[a-zA-Z0-9_-]+|(?:phpstan-|psalm-)?(?:param(?:-out)?|return|var|template(?:-covariant|-contravariant|-bind)?|self-out|this-out|property(?:-read|-write)?|method|type|import-type|throws)|(?:phpstan-|psalm-|template-)?(?:extends|implements|use))(?![a-zA-Z0-9_-])/;

const PHP_KEYWORDS = new Set([
  'if', 'elseif', 'else', 'while', 'for', 'foreach', 'as', 'switch', 'case', 'break',
  'continue', 'return', 'throw', 'try', 'catch', 'finally', 'declare', 'function', 'fn',
  'class', 'interface', 'trait', 'enum', 'extends', 'implements', 'use', 'new', 'clone',
  'echo', 'print', 'include', 'include_once', 'require', 'require_once', 'isset', 'empty',
  'unset', 'eval', 'exit', 'die', 'match', 'yield', 'array', 'list',
  'public', 'protected', 'private', 'readonly',
]);

function getIgnoredCodeRanges(text: string): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = [];
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];
    const next = text[i + 1];

    if ((ch === '/' && next === '/') || (ch === '#' && next !== '[')) {
      ranges.push({ from: i, to: len });
      break;
    }

    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i++;
      while (i < len) {
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        if (text[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      ranges.push({ from: start, to: i });
      continue;
    }

    i++;
  }

  return ranges;
}

function isInsideIgnored(from: number, to: number, ranges: Array<{ from: number; to: number }>): boolean {
  return ranges.some((r) => from >= r.from && to <= r.to);
}

function findOuterVariable(text: string): { index: number; name: string } | null {
  let parenDepth = 0;
  let braceDepth = 0;
  let angleDepth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '<') angleDepth++;
    else if (ch === '>') angleDepth = Math.max(0, angleDepth - 1);
    else if (ch === '$' && parenDepth === 0 && braceDepth === 0 && angleDepth === 0) {
      const match = /^\$([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)/.exec(text.slice(i));
      if (match) {
        if (match[1] === 'this') {
          continue;
        }
        return { index: i, name: match[0] };
      }
    }
  }
  return null;
}

function findAngleCloseEnd(text: string, startDepth: number): { endIdx: number; endDepth: number } {
  let depth = startDepth;
  let quote: string | null = null;
  let sawOpen = startDepth > 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';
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
    } else if (ch === '<') {
      depth++;
      sawOpen = true;
    } else if (ch === '>' && prev !== '-' && prev !== '=') {
      if (depth > 0) {
        depth--;
        if (sawOpen && depth === 0) {
          return { endIdx: i + 1, endDepth: 0 };
        }
      }
    }
  }

  return { endIdx: text.length, endDepth: depth };
}

function tokenizeTypeZone(startOffset: number, typeText: string, lineTokens: LineToken[]) {
  const strRegex = /(['"])(?:\\.|[^\\])*?\1/g;
  let sm: RegExpExecArray | null;
  while ((sm = strRegex.exec(typeText)) !== null) {
    lineTokens.push({
      from: startOffset + sm.index,
      to: startOffset + sm.index + sm[0].length,
      deco: stringDeco,
    });
  }

  const shapeKeyRegex = /\b([a-zA-Z0-9_\-]+)\s*\??\s*:/g;
  let skm: RegExpExecArray | null;
  while ((skm = shapeKeyRegex.exec(typeText)) !== null) {
    lineTokens.push({
      from: startOffset + skm.index,
      to: startOffset + skm.index + skm[1].length,
      deco: shapeKeyDeco,
    });
  }

  const numRegex = /\b\d+(?:\.\d+)?\b/g;
  let nm: RegExpExecArray | null;
  while ((nm = numRegex.exec(typeText)) !== null) {
    lineTokens.push({
      from: startOffset + nm.index,
      to: startOffset + nm.index + nm[0].length,
      deco: numberDeco,
    });
  }

  const varRegex = /\$([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)/g;
  let vrm: RegExpExecArray | null;
  while ((vrm = varRegex.exec(typeText)) !== null) {
    if (vrm[0] === '$this') {
      lineTokens.push({
        from: startOffset + vrm.index,
        to: startOffset + vrm.index + 5,
        deco: thisDeco,
      });
    } else {
      lineTokens.push({
        from: startOffset + vrm.index,
        to: startOffset + vrm.index + vrm[0].length,
        deco: varDeco,
      });
    }
  }

  for (let i = 0; i < typeText.length; i++) {
    const ch = typeText[i];
    const pos = startOffset + i;
    const prev = i > 0 ? typeText[i - 1] : '';

    if (ch === '{' || ch === '}') {
      lineTokens.push({ from: pos, to: pos + 1, deco: bracketDeco });
    } else if (ch === '<') {
      lineTokens.push({ from: pos, to: pos + 1, deco: bracketDeco });
    } else if (ch === '>') {
      if (prev !== '-' && prev !== '=') {
        lineTokens.push({ from: pos, to: pos + 1, deco: bracketDeco });
      }
    } else if (ch === '|' || ch === '&') {
      lineTokens.push({ from: pos, to: pos + 1, deco: operatorDeco });
    } else if (ch === '*') {
      const next = typeText[i + 1] || '';
      if (prev !== '/' && next !== '/') {
        lineTokens.push({ from: pos, to: pos + 1, deco: operatorDeco });
      }
    } else if (ch === '.' && typeText.slice(i, i + 3) === '...') {
      lineTokens.push({ from: pos, to: pos + 3, deco: operatorDeco });
      i += 2;
    } else if (ch === ',' || ch === ':') {
      lineTokens.push({ from: pos, to: pos + 1, deco: operatorDeco });
    }
  }

  const varModifierRegex = /\b(covariant|contravariant|of)\b/g;
  let vmm: RegExpExecArray | null;
  while ((vmm = varModifierRegex.exec(typeText)) !== null) {
    lineTokens.push({
      from: startOffset + vmm.index,
      to: startOffset + vmm.index + vmm[0].length,
      deco: varianceDeco,
    });
  }

  const typeScanner = new RegExp(TYPE_WORDS_REGEX.source, 'g');
  let tm: RegExpExecArray | null;
  while ((tm = typeScanner.exec(typeText)) !== null) {
    const word = tm[0];
    const matchFrom = startOffset + tm.index;
    const matchTo = matchFrom + word.length;

    if (word === 'covariant' || word === 'contravariant' || word === 'of') {
      continue;
    }

    let deco = typeDeco;
    if (CONTAINERS_SET.has(word)) {
      deco = typeDeco;
    } else if (PRIMITIVES_SET.has(word)) {
      deco = primitiveDeco;
    } else if (word.includes('-') && !word.endsWith('-of')) {
      deco = genericTypeDeco;
    } else if (/^(?:[A-Z]|T[A-Z][a-zA-Z0-9_]*)$/.test(word)) {
      deco = genericTypeDeco;
    }

    lineTokens.push({ from: matchFrom, to: matchTo, deco }); 
  }
}

function processMethodDocblock(baseOffset: number, afterTagText: string, lineTokens: LineToken[]) {
  let searchOffset = 0;
  const staticMatch = /^\s+(static)\b/.exec(afterTagText);
  if (staticMatch) {
    const staticPos = afterTagText.indexOf('static');
    lineTokens.push({
      from: baseOffset + staticPos,
      to: baseOffset + staticPos + 6,
      deco: keywordDeco
    });
    searchOffset = staticPos + 6;
  }

  const methodRegex = /\b([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)\s*\(/g;
  methodRegex.lastIndex = searchOffset;
  let m: RegExpExecArray | null;
  let targetMethod: { name: string; index: number } | null = null;

  while ((m = methodRegex.exec(afterTagText)) !== null) {
    if (m[1] !== 'callable' && m[1] !== 'Closure' && m[1] !== 'array' && m[1] !== 'list') {
      targetMethod = { name: m[1], index: m.index };
    }
  }

  if (!targetMethod) {
    tokenizeTypeZone(baseOffset, afterTagText, lineTokens);
    return;
  }

  const returnTypeZone = afterTagText.slice(searchOffset, targetMethod.index);
  if (returnTypeZone.trim().length > 0) {
    tokenizeTypeZone(baseOffset + searchOffset, returnTypeZone, lineTokens);
  }

  const methodFrom = baseOffset + targetMethod.index;
  const methodTo = methodFrom + targetMethod.name.length;
  lineTokens.push({ from: methodFrom, to: methodTo, deco: methodDeco });

  const openParenIndex = afterTagText.indexOf('(', targetMethod.index);
  if (openParenIndex !== -1) {
    const closeParenIndex = afterTagText.lastIndexOf(')');
    const paramsEnd = closeParenIndex !== -1 ? closeParenIndex : afterTagText.length;
    const paramsText = afterTagText.slice(openParenIndex + 1, paramsEnd);
    const paramsOffset = baseOffset + openParenIndex + 1;

    tokenizeTypeZone(paramsOffset, paramsText, lineTokens);
  }
}

function tokenizePhpCode(lineFrom: number, text: string, lineTokens: LineToken[]) {
  const ignored = getIgnoredCodeRanges(text);
  let match: RegExpExecArray | null;

  // Ensure double-quoted strings with escapes (e.g. "\n", "\n\n") match Source view green
  const interpRegex =
    /(\\u\{[0-9a-fA-F]+\}|\\x[0-9a-fA-F]{1,2}|\\[0-7]{1,3}|\\[nrtvef\\$"])|(\{\$(?:[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*(?:->[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*|\[[^\]]*\])*)\})|(\$[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)/g;
  for (const r of ignored) {
    if (text[r.from] !== '"') continue;
    const strText = text.slice(r.from, r.to);
    interpRegex.lastIndex = 0;
    let cursor = 0;
    let im: RegExpExecArray | null;
    while ((im = interpRegex.exec(strText)) !== null) {
      const [, esc, bracedVar, simpleVar] = im;
      if (esc) continue;
      if (im.index > cursor) {
        lineTokens.push({ from: lineFrom + r.from + cursor, to: lineFrom + r.from + im.index, deco: stringDeco });
      }
      const absStart = lineFrom + r.from + im.index;
      if (bracedVar) {
        const inner = bracedVar.slice(1, -1);
        const vm = /^(\$[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)(.*)$/.exec(inner);
        lineTokens.push({ from: absStart, to: absStart + 1, deco: operatorDeco });
        if (vm) {
          lineTokens.push({
            from: absStart + 1,
            to: absStart + 1 + vm[1].length,
            deco: vm[1] === '$this' ? thisDeco : varDeco,
          });
          if (vm[2]) {
            lineTokens.push({ from: absStart + 1 + vm[1].length, to: absStart + bracedVar.length - 1, deco: operatorDeco });
          }
        } else {
          lineTokens.push({ from: absStart + 1, to: absStart + bracedVar.length - 1, deco: varDeco });
        }
        lineTokens.push({ from: absStart + bracedVar.length - 1, to: absStart + bracedVar.length, deco: operatorDeco });
      } else if (simpleVar) {
        lineTokens.push({
          from: absStart,
          to: absStart + simpleVar.length,
          deco: simpleVar === '$this' ? thisDeco : varDeco,
        });
      }
      cursor = interpRegex.lastIndex;
    }
    if (cursor < strText.length) {
      lineTokens.push({ from: lineFrom + r.from + cursor, to: lineFrom + r.to, deco: stringDeco });
    }
  }

  const strictTypesMatch = /\b(strict_types)\b/.exec(text);
  if (strictTypesMatch && !isInsideIgnored(strictTypesMatch.index, strictTypesMatch.index + 12, ignored)) {
    lineTokens.push({
      from: lineFrom + strictTypesMatch.index,
      to: lineFrom + strictTypesMatch.index + 12,
      deco: classDeco,
    });
  }

  const methodCallRegex = /(?:->|\?->)\s*([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)\s*(?=\(|\.\.\.)/g;
  while ((match = methodCallRegex.exec(text)) !== null) {
    const name = match[1];
    const from = lineFrom + match.index + match[0].indexOf(name);
    const to = from + name.length;
    if (!isInsideIgnored(from - lineFrom, to - lineFrom, ignored)) {
      lineTokens.push({ from, to, deco: methodDeco });
    }
  }

  const staticMethodRegex = /::\s*([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)\s*(?=\(|\.\.\.)/g;
  while ((match = staticMethodRegex.exec(text)) !== null) {
    const name = match[1];
    const from = lineFrom + match.index + match[0].indexOf(name);
    const to = from + name.length;
    if (!isInsideIgnored(from - lineFrom, to - lineFrom, ignored)) {
      lineTokens.push({ from, to, deco: methodDeco });
    }
  }

  const classConstKeywordRegex = /::\s*(class)\b/g;
  while ((match = classConstKeywordRegex.exec(text)) !== null) {
    const from = lineFrom + match.index + match[0].indexOf('class');
    const to = from + 5;
    if (!isInsideIgnored(from - lineFrom, to - lineFrom, ignored)) {
      lineTokens.push({ from, to, deco: keywordDeco });
    }
  }

  const readonlyRegex =
    /\b(readonly)\b(?=\s+(?:class|final|abstract|public|protected|private|static|var|[?\\a-zA-Z_$]))/g;
  while ((match = readonlyRegex.exec(text)) !== null) {
    const startPos = match.index;
    if (isInsideIgnored(startPos, startPos + 8, ignored)) continue;
    const prevChar = startPos > 0 ? text[startPos - 1] : '';
    const twoBefore = startPos > 1 ? text.slice(startPos - 2, startPos) : '';
    const beforeLine = text.slice(0, startPos);
    if (
      prevChar === '$' ||
      twoBefore === '->' ||
      twoBefore === '::' ||
      /\bfunction\s+&?$/.test(beforeLine)
    ) {
      continue;
    }
    lineTokens.push({ from: lineFrom + startPos, to: lineFrom + startPos + 8, deco: keywordDeco });
  }

  const enumDeclMatch = /^\s*(enum)\s+[A-Za-z_]/.exec(text);
  if (enumDeclMatch) {
    const startPos = text.indexOf('enum');
    if (!isInsideIgnored(startPos, startPos + 4, ignored)) {
      lineTokens.push({ from: lineFrom + startPos, to: lineFrom + startPos + 4, deco: keywordDeco });
    }
  }

  const asymVisRegex = /\b(public|protected|private)\s*\(\s*(set)\s*\)/g;
  while ((match = asymVisRegex.exec(text)) !== null) {
    const visStart = match.index;
    const visEnd = visStart + match[1].length;
    const setStart = match.index + match[0].lastIndexOf('set');
    const setEnd = setStart + 3;
    if (!isInsideIgnored(visStart, setEnd, ignored)) {
      lineTokens.push({ from: lineFrom + visStart, to: lineFrom + visEnd, deco: keywordDeco });
      lineTokens.push({ from: lineFrom + setStart, to: lineFrom + setEnd, deco: keywordDeco });
    }
  }

  const propertyAccessRegex = /(?:->|\?->)\s*([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)\b(?!\s*(\(|\.\.\.))/g;
  while ((match = propertyAccessRegex.exec(text)) !== null) {
    const propName = match[1];
    const from = lineFrom + match.index + match[0].indexOf(propName);
    const to = from + propName.length;
    if (!isInsideIgnored(from - lineFrom, to - lineFrom, ignored)) {
      lineTokens.push({ from, to, deco: propertyDeco });
    }
  }

  const propDeclRegex = /(?:public|protected|private|var)\s+(?:(?:static|readonly)\s+)?(?:(?!function\b)[a-zA-Z0-9_\\|\&<>\?,\s]+\s+)?\$([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)\b/g;
  while ((match = propDeclRegex.exec(text)) !== null) {
    const propName = match[1];
    const varWithDollar = '$' + propName;
    const startOffset = match[0].lastIndexOf(varWithDollar);
    if (startOffset !== -1) {
      const from = lineFrom + match.index + startOffset;
      const to = from + varWithDollar.length;
      if (!isInsideIgnored(from - lineFrom, to - lineFrom, ignored)) {
        lineTokens.push({ from, to, deco: propertyDeco });
      }
    }
  }

  const thisRegex = /(?<![a-zA-Z0-9_])\$this\b/g;
  while ((match = thisRegex.exec(text)) !== null) {
    const from = lineFrom + match.index;
    const to = from + 5;
    if (!isInsideIgnored(match.index, match.index + 5, ignored)) {
      lineTokens.push({ from, to, deco: thisDeco });
    }
  }

  const selfStaticRegex = /\b(self|static|parent)\b/g;
  while ((match = selfStaticRegex.exec(text)) !== null) {
    const word = match[1];
    const startPos = match.index;
    const from = lineFrom + startPos;
    const to = from + word.length;
    if (isInsideIgnored(startPos, startPos + word.length, ignored)) {
      continue;
    }
    const prevChar = startPos > 0 ? text[startPos - 1] : '';
    const twoCharsBefore = startPos > 1 ? text.slice(startPos - 2, startPos) : '';
    if (twoCharsBefore === '->' || twoCharsBefore === '?->' || prevChar === '$') {
      continue;
    }
    if (word === 'static') {
      const before = text.slice(0, startPos);
      const after = text.slice(startPos + 6);
      const isClassRef =
        /^\s*::/.test(after) ||
        /\bnew\s+$/.test(before) ||
        /:\s*\??\s*$/.test(before);
      if (!isClassRef) continue;
    }
    lineTokens.push({ from, to, deco: selfStaticDeco });
  }

  const classRegex = /\b([A-Z][a-zA-Z0-9_]*|stdClass)\b/g;
  while ((match = classRegex.exec(text)) !== null) {
    const word = match[1];
    const startPos = match.index;
    const from = lineFrom + startPos;
    const to = from + word.length;

    if (isInsideIgnored(startPos, startPos + word.length, ignored)) {
      continue;
    }

    if (word.length > 1 && word === word.toUpperCase() && word.includes('_')) {
      continue;
    }

    const prevChar = startPos > 0 ? text[startPos - 1] : '';
    const twoCharsBefore = startPos > 1 ? text.slice(startPos - 2, startPos) : '';
    if (twoCharsBefore === '->' || twoCharsBefore === '::' || prevChar === '$') {
      continue;
    }

    lineTokens.push({ from, to, deco: classDeco });
  }

  const funcCallRegex = /\b([a-zA-Z_\x80-\xff][a-zA-Z0-9_\x80-\xff]*)\s*(?=\(|\.\.\.)/g;
  while ((match = funcCallRegex.exec(text)) !== null) {
    const fnName = match[1];
    const startPos = match.index;
    const from = lineFrom + startPos;
    const to = from + fnName.length;

    if (isInsideIgnored(startPos, startPos + fnName.length, ignored)) {
      continue;
    }

    if (PHP_KEYWORDS.has(fnName)) {
      continue;
    }

    const twoCharsBefore = startPos > 1 ? text.slice(startPos - 2, startPos) : '';
    const threeCharsBefore = startPos > 2 ? text.slice(startPos - 3, startPos) : '';
    if (twoCharsBefore === '->' || twoCharsBefore === '::' || threeCharsBefore === '?->') {
      continue;
    }

    const isAlreadyClass = lineTokens.some((t) => t.from === from && t.to === to && t.deco === classDeco);
    if (!isAlreadyClass) {
      lineTokens.push({ from, to, deco: funcDeco });
    }
  }
}

interface DocblockHighlightState {
  angleDepth: number;
  braceDepth: number;
  parenDepth: number;
  inTemplateBind: boolean;
}

interface TagSegment {
  start: number;
  end: number;
  isTag: boolean;
}

function updateTypeDepths(text: string, state: DocblockHighlightState) {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '{') state.braceDepth++;
    else if (ch === '}') state.braceDepth = Math.max(0, state.braceDepth - 1);
    else if (ch === '<') state.angleDepth++;
    else if (ch === '>' && prev !== '-' && prev !== '=') {
      state.angleDepth = Math.max(0, state.angleDepth - 1);
    } else if (ch === '(') state.parenDepth++;
    else if (ch === ')') state.parenDepth = Math.max(0, state.parenDepth - 1);
  }
}

function splitTopLevelTagSegments(text: string, state: DocblockHighlightState): TagSegment[] {
  const tagStarts: number[] = [];
  let angle = state.angleDepth;
  let brace = state.braceDepth;
  let paren = state.parenDepth;
  let quote: string | null = null;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';

    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }

    if (ch === '<') angle++;
    else if (ch === '>' && prev !== '-' && prev !== '=') angle = Math.max(0, angle - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (
      ch === '@' &&
      angle === 0 &&
      brace === 0 &&
      paren === 0 &&
      (i === 0 || /\s|\*/.test(prev))
    ) {
      const match = TAG_REGEX.exec(text.slice(i));
      if (match && match.index === 0) {
        tagStarts.push(i);
        i += match[0].length - 1;
      }
    }
  }

  if (tagStarts.length === 0) {
    return [{ start: 0, end: text.length, isTag: false }];
  }

  const segments: TagSegment[] = [];
  if (tagStarts[0] > 0) {
    segments.push({ start: 0, end: tagStarts[0], isTag: false });
  }
  for (let k = 0; k < tagStarts.length; k++) {
    const start = tagStarts[k];
    const end = k + 1 < tagStarts.length ? tagStarts[k + 1] : text.length;
    segments.push({ start, end, isTag: true });
  }
  return segments;
}

function processDocblockLine(
  lineFrom: number,
  text: string,
  lineTokens: LineToken[],
  state: DocblockHighlightState
) {
  const segments = splitTopLevelTagSegments(text, state);

  for (const seg of segments) {
    const segText = text.slice(seg.start, seg.end);
    const segFrom = lineFrom + seg.start;

    if (seg.isTag) {
      const tagMatch = TAG_REGEX.exec(segText);
      if (!tagMatch) continue;

      const tagIndex = tagMatch.index;
      const tagLen = tagMatch[0].length;
      const tagFrom = segFrom + tagIndex;
      const tagTo = tagFrom + tagLen;
      const tagName = tagMatch[1].replace(/^(typephp-|phpstan-|psalm-)/, '');

      lineTokens.push({ from: tagFrom, to: tagTo, deco: tagDeco });
      state.inTemplateBind = false;

      const afterTagOffset = tagIndex + tagLen;
      const afterTagText = segText.slice(afterTagOffset);

      if (tagName === 'template-bind') {
        const { endIdx, endDepth } = findAngleCloseEnd(afterTagText, 0);
        const typeSlice = afterTagText.slice(0, endIdx);
        tokenizeTypeZone(segFrom + afterTagOffset, typeSlice, lineTokens);
        updateTypeDepths(typeSlice, state);
        state.inTemplateBind = endDepth > 0;
        continue;
      }

      if (tagName === 'method') {
        processMethodDocblock(segFrom + afterTagOffset, afterTagText, lineTokens);
      } else if (tagName.includes('param') || tagName === 'var' || tagName.includes('property')) {
        const outerVar = findOuterVariable(afterTagText);
        if (outerVar) {
          const varFrom = segFrom + afterTagOffset + outerVar.index;
          const varTo = varFrom + outerVar.name.length;
          lineTokens.push({ from: varFrom, to: varTo, deco: varDeco });

          if (outerVar.index >= 3 && afterTagText.slice(outerVar.index - 3, outerVar.index) === '...') {
            lineTokens.push({ from: varFrom - 3, to: varFrom, deco: operatorDeco });
            tokenizeTypeZone(segFrom + afterTagOffset, afterTagText.slice(0, outerVar.index - 3), lineTokens);
          } else if (outerVar.index === 0 || /^\s*$/.test(afterTagText.slice(0, outerVar.index))) {
            tokenizeTypeZone(varTo, afterTagText.slice(outerVar.index + outerVar.name.length), lineTokens);
          } else {
            tokenizeTypeZone(segFrom + afterTagOffset, afterTagText.slice(0, outerVar.index), lineTokens);
          }
        } else {
          tokenizeTypeZone(segFrom + afterTagOffset, afterTagText, lineTokens);
        }
      } else if (
        tagName === 'template' ||
        tagName === 'template-covariant' ||
        tagName === 'template-contravariant'
      ) {
        const tmplMatch = /^\s+([a-zA-Z0-9_]+)(.*)$/.exec(afterTagText);
        if (tmplMatch) {
          const nameFrom = segFrom + afterTagOffset + (tmplMatch[0].length - tmplMatch[1].length - tmplMatch[2].length);
          const nameTo = nameFrom + tmplMatch[1].length;
          lineTokens.push({ from: nameFrom, to: nameTo, deco: genericTypeDeco });

          if (tmplMatch[2]) {
            tokenizeTypeZone(segFrom + afterTagOffset + (tmplMatch[0].length - tmplMatch[2].length), tmplMatch[2], lineTokens);
          }
        }
      } else {
        tokenizeTypeZone(segFrom + afterTagOffset, afterTagText, lineTokens);
      }

      updateTypeDepths(afterTagText, state);
    } else if (state.inTemplateBind && state.angleDepth > 0) {
      const prefixMatch = /^(\s*\*?\s*)/.exec(segText);
      const prefixLen = prefixMatch ? prefixMatch[0].length : 0;
      const content = segText.slice(prefixLen);
      const { endIdx, endDepth } = findAngleCloseEnd(content, state.angleDepth);
      const typeSlice = content.slice(0, endIdx);
      tokenizeTypeZone(segFrom + prefixLen, typeSlice, lineTokens);
      updateTypeDepths(typeSlice, state);
      state.inTemplateBind = endDepth > 0;
    } else if (state.angleDepth > 0 || state.braceDepth > 0 || state.parenDepth > 0) {
      const prefixMatch = /^(\s*\*?\s*)/.exec(segText);
      const prefixLen = prefixMatch ? prefixMatch[0].length : 0;
      const content = segText.slice(prefixLen);
      tokenizeTypeZone(segFrom + prefixLen, content, lineTokens);
      updateTypeDepths(content, state);
    }
  }
}

function buildDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;
  let inDocblock = false;
  let inBlockComment = false;
  const state: DocblockHighlightState = {
    angleDepth: 0,
    braceDepth: 0,
    parenDepth: 0,
    inTemplateBind: false,
  };
  const resetDocState = () => {
    state.angleDepth = 0;
    state.braceDepth = 0;
    state.parenDepth = 0;
    state.inTemplateBind = false;
  };

  for (let lineNum = 1; lineNum <= doc.lines; lineNum++) {
    const line = doc.line(lineNum);
    const text = line.text;
    const lineTokens: LineToken[] = [];
    const maskedChars = text.split('');
    let i = 0;

    while (i < text.length) {
      if (inDocblock) {
        const closeIdx = text.indexOf('*/', i);
        if (closeIdx === -1) {
          processDocblockLine(line.from + i, text.slice(i), lineTokens, state);
          for (let k = i; k < text.length; k++) maskedChars[k] = ' ';
          i = text.length;
        } else {
          if (closeIdx > i) {
            processDocblockLine(line.from + i, text.slice(i, closeIdx), lineTokens, state);
          }
          for (let k = i; k < closeIdx + 2; k++) maskedChars[k] = ' ';
          inDocblock = false;
          resetDocState();
          i = closeIdx + 2;
        }
        continue;
      }

      if (inBlockComment) {
        const closeIdx = text.indexOf('*/', i);
        if (closeIdx === -1) {
          for (let k = i; k < text.length; k++) maskedChars[k] = ' ';
          i = text.length;
        } else {
          for (let k = i; k < closeIdx + 2; k++) maskedChars[k] = ' ';
          inBlockComment = false;
          i = closeIdx + 2;
        }
        continue;
      }

      const ch = text[i];
      const next = text[i + 1];

      // Skip string literals so '/** ... */' is not treated as a docblock
      if (ch === "'" || ch === '"') {
        const quote = ch;
        i++;
        while (i < text.length) {
          if (text[i] === '\\') {
            i += 2;
            continue;
          }
          if (text[i] === quote) {
            i++;
            break;
          }
          i++;
        }
        continue;
      }

      // Skip single-line comments
      if ((ch === '/' && next === '/') || (ch === '#' && next !== '[')) {
        break;
      }

      // Block comment or DocBlock start
      if (ch === '/' && next === '*') {
        const isDocblock = text[i + 2] === '*' && text[i + 3] !== '/';
        if (isDocblock) {
          const contentStart = i + 3;
          const closeIdx = text.indexOf('*/', contentStart);
          if (closeIdx === -1) {
            if (contentStart < text.length) {
              processDocblockLine(line.from + contentStart, text.slice(contentStart), lineTokens, state);
            }
            for (let k = i; k < text.length; k++) maskedChars[k] = ' ';
            inDocblock = true;
            i = text.length;
          } else {
            if (closeIdx > contentStart) {
              processDocblockLine(line.from + contentStart, text.slice(contentStart, closeIdx), lineTokens, state);
            }
            for (let k = i; k < closeIdx + 2; k++) maskedChars[k] = ' ';
            resetDocState();
            i = closeIdx + 2;
          }
        } else {
          const closeIdx = text.indexOf('*/', i + 2);
          if (closeIdx === -1) {
            for (let k = i; k < text.length; k++) maskedChars[k] = ' ';
            inBlockComment = true;
            i = text.length;
          } else {
            for (let k = i; k < closeIdx + 2; k++) maskedChars[k] = ' ';
            i = closeIdx + 2;
          }
        }
        continue;
      }

      i++;
    }

    const maskedCode = maskedChars.join('');
    if (maskedCode.trim().length > 0) {
      tokenizePhpCode(line.from, maskedCode, lineTokens);
    }

    lineTokens.sort((a, b) => a.from - b.from || a.to - b.to);

    let lastTo = line.from;
    for (const token of lineTokens) {
      if (token.from >= lastTo && token.to > token.from) {
        builder.add(token.from, token.to, token.deco);
        lastTo = token.to;
      }
    }
  }

  return builder.finish();
}

export const phpdocHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(update: any) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);