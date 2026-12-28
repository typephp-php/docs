import { ViewPlugin, Decoration, type DecorationSet, type EditorView } from '@codemirror/view';
import { RangeSetBuilder } from '@codemirror/state';

const kwDeco = Decoration.mark({ class: 'cm-php-keyword' });
const classDeco = Decoration.mark({ class: 'cm-php-class' });
const funcDeco = Decoration.mark({ class: 'cm-php-func' });
const methodDeco = Decoration.mark({ class: 'cm-php-method' });
const varDeco = Decoration.mark({ class: 'cm-phpdoc-var' });
const propDeco = Decoration.mark({ class: 'cm-php-property' });
const thisDeco = Decoration.mark({ class: 'cm-php-this' });
const selfStaticDeco = Decoration.mark({ class: 'cm-php-self-static' });
const constDeco = Decoration.mark({ class: 'cm-php-const' });
const strDeco = Decoration.mark({ class: 'cm-phpdoc-string' });
const numDeco = Decoration.mark({ class: 'cm-phpdoc-number' });
const commentDeco = Decoration.mark({ class: 'cm-php-comment' });
const opDeco = Decoration.mark({ class: 'cm-phpdoc-operator' });
const tagDeco = Decoration.mark({ class: 'cm-phpdoc-tag' });
const varianceDeco = Decoration.mark({ class: 'cm-phpdoc-variance' });
const bracketDeco = Decoration.mark({ class: 'cm-phpdoc-generic-bracket' });
const genericTypeDeco = Decoration.mark({ class: 'cm-phpdoc-generic-type' });
const primitiveDeco = Decoration.mark({ class: 'cm-phpdoc-primitive' });
const shapeKeyDeco = Decoration.mark({ class: 'cm-phpdoc-shape-key' });

const PHP_KEYWORDS = new Set([
  'declare', 'namespace', 'use', 'class', 'interface', 'trait', 'enum', 'extends', 'implements',
  'abstract', 'final', 'public', 'protected', 'private', 'static', 'readonly', 'const', 'var',
  'function', 'fn', 'return', 'new', 'clone', 'instanceof', 'if', 'else', 'elseif', 'isset',
  'empty', 'unset', 'throw', 'try', 'catch', 'finally', 'match', 'switch', 'case', 'default',
  'break', 'continue', 'foreach', 'for', 'while', 'do', 'as', 'yield', 'echo', 'print',
  'global', 'require', 'require_once', 'include', 'include_once', 'exit', 'die', 'eval',
  'and', 'or', 'xor', 'goto', 'endif', 'endfor', 'endforeach', 'endwhile', 'endswitch',
  'enddeclare', 'insteadof',
]);

const PRIMITIVE_TYPES = new Set([
  'int', 'integer', 'string', 'bool', 'boolean', 'float', 'double', 'array', 'list',
  'void', 'never', 'mixed', 'object', 'callable', 'iterable', 'resource', 'scalar',
  'number', 'numeric', 'truthy', 'falsy', 'falsey',
]);

const REFINEMENTS = new Set([
  'positive-int', 'negative-int', 'non-positive-int', 'non-negative-int', 'non-zero-int',
  'unsigned-int', 'int-mask-of', 'int-mask', 'non-empty-lowercase-string',
  'non-empty-uppercase-string', 'non-empty-string', 'numeric-string', 'lowercase-string',
  'uppercase-string', 'literal-string', 'truthy-string', 'non-falsy-string',
  'class-string-map', 'class-string', 'interface-string', 'trait-string', 'enum-string',
  'callable-string', 'positive-float', 'negative-float', 'non-positive-float',
  'non-negative-float', 'non-zero-float', 'finite-float', 'non-empty-array-list',
  'non-empty-array', 'non-empty-list', 'array-key', 'never-returns', 'never-return',
  'no-return', 'pure-callable', 'static-pure-closure', 'static-closure',
  'open-resource', 'closed-resource', 'key-of', 'value-of',
]);

const SHAPE_BASES = new Set([
  'array', 'list', 'non-empty-array', 'non-empty-list', 'object', 'stdClass',
]);

interface Mark {
  from: number;
  to: number;
  deco: Decoration;
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch.charCodeAt(0) >= 128;
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function tokenizeDocblock(text: string, base: number, marks: Mark[]): void {
  const len = text.length;
  let i = 0;
  let inType = false;
  let angle = 0;
  let brace = 0;
  let paren = 0;

  // Color comment delimiters & prose by default; overlay tags/types
  while (i < len) {
    const ch = text[i];
    if (ch === '@' && (i === 0 || /[\s*]/.test(text[i - 1]))) {
      let end = i + 1;
      while (end < len && /[a-zA-Z0-9_-]/.test(text[end])) end++;
      if (end > i + 1) {
        marks.push({ from: base + i, to: base + end, deco: tagDeco });
        const tag = text.slice(i, end).toLowerCase().replace(/^@(?:phpstan|psalm|typephp)-/, '@');
        inType = /^@(?:param|param-out|return|var|template|template-covariant|template-contravariant|template-bind|extends|implements|use|self-out|this-out|property|property-read|property-write|method|type|import-type|throws)$/.test(tag);
        i = end;
        continue;
      }
    }
    if (ch === '\n') {
      if (angle === 0 && brace === 0 && paren === 0) inType = false;
      i++;
      continue;
    }
    if (inType) {
      if (ch === "'" || ch === '"') {
        const q = ch;
        const start = i++;
        while (i < len) {
          if (text[i] === '\\' && i + 1 < len) { i += 2; continue; }
          if (text[i] === q) { i++; break; }
          i++;
        }
        marks.push({ from: base + start, to: base + i, deco: strDeco });
        continue;
      }
      if (ch === '$') {
        const start = i++;
        while (i < len && isIdentPart(text[i])) i++;
        const v = text.slice(start, i);
        marks.push({ from: base + start, to: base + i, deco: v === '$this' ? thisDeco : varDeco });
        continue;
      }
      if (ch === '<' || ch === '>' || ch === '{' || ch === '}') {
        if (ch === '<') angle++;
        else if (ch === '>' && angle > 0) angle--;
        else if (ch === '{') brace++;
        else if (ch === '}' && brace > 0) brace--;
        marks.push({ from: base + i, to: base + i + 1, deco: bracketDeco });
        i++;
        continue;
      }
      if (ch === '(' || ch === ')') {
        if (ch === '(') paren++;
        else if (paren > 0) paren--;
        marks.push({ from: base + i, to: base + i + 1, deco: opDeco });
        i++;
        continue;
      }
      if (ch === '|' || ch === '&' || ch === '?' || ch === ':' || ch === ',' || ch === '=') {
        marks.push({ from: base + i, to: base + i + 1, deco: opDeco });
        i++;
        continue;
      }
      if (ch >= '0' && ch <= '9') {
        const start = i++;
        while (i < len && /[0-9.]/.test(text[i])) i++;
        marks.push({ from: base + start, to: base + i, deco: numDeco });
        continue;
      }
      if (isIdentStart(ch)) {
        const start = i++;
        while (i < len && isIdentPart(text[i])) i++;
        let end = i;
        while (text[end] === '-' && isIdentStart(text[end + 1] ?? '')) {
          end++;
          while (end < len && isIdentPart(text[end])) end++;
        }
        const word = text.slice(start, end);
        const lower = word.toLowerCase();
        const after = text.slice(end, end + 6);
        i = end;
        if (brace > 0 && /^\s*\??\s*:/.test(after)) {
          marks.push({ from: base + start, to: base + end, deco: shapeKeyDeco });
        } else if (lower === 'covariant' || lower === 'contravariant' || lower === 'of') {
          marks.push({ from: base + start, to: base + end, deco: varianceDeco });
        } else if (REFINEMENTS.has(lower) || PRIMITIVE_TYPES.has(lower)) {
          marks.push({ from: base + start, to: base + end, deco: primitiveDeco });
        } else if (/^(?:[A-Z]|T[A-Z][a-zA-Z0-9_]*)$/.test(word)) {
          marks.push({ from: base + start, to: base + end, deco: genericTypeDeco });
        } else if (/^[A-Z]/.test(word) || word === 'stdClass') {
          marks.push({ from: base + start, to: base + end, deco: classDeco });
        } else {
          marks.push({ from: base + start, to: base + end, deco: commentDeco });
        }
        continue;
      }
      if (!/\s/.test(ch)) {
        marks.push({ from: base + i, to: base + i + 1, deco: commentDeco });
      }
      i++;
      continue;
    }
    if (!/\s/.test(ch)) {
      const start = i++;
      while (i < len && !/\s/.test(text[i]) && text[i] !== '@') i++;
      marks.push({ from: base + start, to: base + i, deco: commentDeco });
      continue;
    }
    i++;
  }
}

function tokenizeDoubleString(text: string, start: number, end: number, marks: Mark[]): void {
  let cursor = start;
  let i = start + 1;
  const limit = Math.max(start + 1, end - 1);
  while (i < limit) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '{' && text[i + 1] === '$') {
      if (i > cursor) marks.push({ from: cursor, to: i, deco: strDeco });
      let j = i + 2;
      while (j < limit && text[j] !== '}') j++;
      const close = j < limit ? j + 1 : limit;
      marks.push({ from: i, to: i + 1, deco: opDeco });
      let vEnd = i + 2;
      while (vEnd < j && isIdentPart(text[vEnd])) vEnd++;
      const vName = text.slice(i + 1, vEnd);
      marks.push({ from: i + 1, to: vEnd, deco: vName === '$this' ? thisDeco : varDeco });
      if (vEnd < j) marks.push({ from: vEnd, to: j, deco: opDeco });
      if (j < limit) marks.push({ from: j, to: close, deco: opDeco });
      cursor = close;
      i = close;
      continue;
    }
    if (ch === '$' && isIdentStart(text[i + 1] ?? '')) {
      if (i > cursor) marks.push({ from: cursor, to: i, deco: strDeco });
      let vEnd = i + 2;
      while (vEnd < limit && isIdentPart(text[vEnd])) vEnd++;
      const vName = text.slice(i, vEnd);
      marks.push({ from: i, to: vEnd, deco: vName === '$this' ? thisDeco : varDeco });
      cursor = vEnd;
      i = vEnd;
      continue;
    }
    i++;
  }
  if (cursor < end) {
    marks.push({ from: cursor, to: end, deco: strDeco });
  }
}

function buildTphpDecorations(view: EditorView): DecorationSet {
  const src = view.state.doc.toString();
  const len = src.length;
  const marks: Mark[] = [];

  let i = 0;
  let angleDepth = 0;
  let shapeDepth = 0;
  let prevSigWord = '';
  let prevSigOp = '';
  let prevWordEnd = -1;

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1] ?? '';

    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    // Shebang
    if (i === 0 && ch === '#' && next === '!') {
      while (i < len && src[i] !== '\n') i++;
      marks.push({ from: 0, to: i, deco: commentDeco });
      continue;
    }

    // Open / close PHP tags
    if (ch === '<' && next === '?') {
      let end = i + 2;
      if (/^php\b/i.test(src.slice(end, end + 4))) end += 3;
      else if (src[end] === '=') end += 1;
      marks.push({ from: i, to: end, deco: kwDeco });
      prevSigWord = '';
      prevSigOp = '<?';
      i = end;
      continue;
    }
    if (ch === '?' && next === '>') {
      marks.push({ from: i, to: i + 2, deco: kwDeco });
      i += 2;
      continue;
    }

    // Line comments
    if ((ch === '/' && next === '/') || (ch === '#' && next !== '[')) {
      const start = i;
      while (i < len && src[i] !== '\n') i++;
      marks.push({ from: start, to: i, deco: commentDeco });
      continue;
    }

    // Block comments & PHPDoc
    if (ch === '/' && next === '*') {
      const isDoc = src[i + 2] === '*' && src[i + 3] !== '/';
      const start = i;
      const closeIdx = src.indexOf('*/', i + 2);
      const end = closeIdx === -1 ? len : closeIdx + 2;
      if (isDoc) {
        tokenizeDocblock(src.slice(start, end), start, marks);
      } else {
        marks.push({ from: start, to: end, deco: commentDeco });
      }
      i = end;
      continue;
    }

    // Single-quoted strings
    if (ch === "'") {
      const start = i++;
      while (i < len) {
        if (src[i] === '\\' && i + 1 < len) { i += 2; continue; }
        if (src[i] === "'") { i++; break; }
        i++;
      }
      marks.push({ from: start, to: i, deco: strDeco });
      prevSigWord = '';
      prevSigOp = 'str';
      continue;
    }

    // Double-quoted strings (with interpolation)
    if (ch === '"') {
      const start = i++;
      while (i < len) {
        if (src[i] === '\\' && i + 1 < len) { i += 2; continue; }
        if (src[i] === '"') { i++; break; }
        i++;
      }
      tokenizeDoubleString(src, start, i, marks);
      prevSigWord = '';
      prevSigOp = 'str';
      continue;
    }

    // Variables
    if (ch === '$' && isIdentStart(next)) {
      const start = i++;
      while (i < len && isIdentPart(src[i])) i++;
      const v = src.slice(start, i);
      marks.push({ from: start, to: i, deco: v === '$this' ? thisDeco : varDeco });
      prevSigWord = '';
      prevSigOp = 'var';
      prevWordEnd = i;
      continue;
    }

    // Numbers
    if (ch >= '0' && ch <= '9') {
      const start = i++;
      while (i < len && /[0-9._]/.test(src[i])) i++;
      marks.push({ from: start, to: i, deco: numDeco });
      prevSigWord = '';
      prevSigOp = 'num';
      continue;
    }

    // Multi-char operators
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === '?->' || three === '===' || three === '!==' || three === '<=>' || three === '??=' || three === '...') {
      marks.push({ from: i, to: i + 3, deco: opDeco });
      prevSigWord = '';
      prevSigOp = three;
      i += 3;
      continue;
    }
    if (two === '|>' || two === '=>') {
      marks.push({ from: i, to: i + 2, deco: kwDeco });
      prevSigWord = '';
      prevSigOp = two;
      i += 2;
      continue;
    }
    if (two === '>>' && angleDepth > 0) {
      angleDepth = Math.max(0, angleDepth - 2);
      marks.push({ from: i, to: i + 2, deco: bracketDeco });
      prevSigWord = '';
      prevSigOp = '>';
      i += 2;
      continue;
    }
    if (
      two === '->' || two === '::' || two === '<<' || two === '>>' || two === '<=' ||
      two === '>=' || two === '<>' || two === '==' || two === '!=' || two === '??' ||
      two === '&&' || two === '||' || two === '++' || two === '--' || two === '**' ||
      two === '+=' || two === '-=' || two === '*=' || two === '/=' || two === '.=' ||
      two === '%=' || two === '#['
    ) {
      marks.push({ from: i, to: i + 2, deco: opDeco });
      prevSigWord = '';
      prevSigOp = two;
      i += 2;
      continue;
    }

    // Generic `<` / `>` brackets (skip spaced comparisons)
    if (ch === '<') {
      const prevChar = i > 0 ? src[i - 1] : '';
      const isAttached =
        /[A-Za-z0-9_\]\)]/.test(prevChar) ||
        prevChar === '' ||
        /[\n=(,:\[]/.test(prevChar);
      if (isAttached) {
        angleDepth++;
        marks.push({ from: i, to: i + 1, deco: bracketDeco });
        prevSigWord = '';
        prevSigOp = '<';
        i++;
        continue;
      }
      marks.push({ from: i, to: i + 1, deco: opDeco });
      prevSigOp = '<';
      i++;
      continue;
    }
    if (ch === '>') {
      if (angleDepth > 0) {
        angleDepth--;
        marks.push({ from: i, to: i + 1, deco: bracketDeco });
      } else {
        marks.push({ from: i, to: i + 1, deco: opDeco });
      }
      prevSigWord = '';
      prevSigOp = '>';
      i++;
      continue;
    }

    // Shape braces & safety reset on `;` / non-shape `{`
    if (ch === '{') {
      if (SHAPE_BASES.has(prevSigWord) && prevWordEnd === i) {
        shapeDepth++;
        marks.push({ from: i, to: i + 1, deco: bracketDeco });
      } else {
        angleDepth = 0;
        marks.push({ from: i, to: i + 1, deco: opDeco });
      }
      prevSigWord = '';
      prevSigOp = '{';
      i++;
      continue;
    }
    if (ch === '}') {
      if (shapeDepth > 0) {
        shapeDepth--;
        marks.push({ from: i, to: i + 1, deco: bracketDeco });
      } else {
        marks.push({ from: i, to: i + 1, deco: opDeco });
      }
      prevSigWord = '';
      prevSigOp = '}';
      i++;
      continue;
    }
    if (ch === ';') {
      angleDepth = 0;
      shapeDepth = 0;
      marks.push({ from: i, to: i + 1, deco: opDeco });
      prevSigWord = '';
      prevSigOp = ';';
      i++;
      continue;
    }

    // Identifiers, hyphenated refinements, keywords, classes, methods, functions
    if (isIdentStart(ch)) {
      const start = i++;
      while (i < len && isIdentPart(src[i])) i++;
      let end = i;
      while (src[end] === '-' && isIdentStart(src[end + 1] ?? '')) {
        end++;
        while (end < len && isIdentPart(src[end])) end++;
      }
      const word = src.slice(start, end);
      const lower = word.toLowerCase();
      const afterRaw = src.slice(end, end + 16);
      const nextNonWsIdx = (() => {
        let k = end;
        while (k < len && (src[k] === ' ' || src[k] === '\t')) k++;
        return k;
      })();
      const nextNonWs = src[nextNonWsIdx] ?? '';
      i = end;

      const isMember = prevSigOp === '->' || prevSigOp === '?->' || prevSigOp === '::';
      const beforeWord = src.slice(Math.max(0, start - 20), start);
      const isAsymSet =
        lower === 'set' &&
        /(?:public|protected|private)\s*\(\s*$/.test(beforeWord) &&
        nextNonWs === ')';
      const isHookDecl =
        (lower === 'get' || lower === 'set') &&
        !isMember &&
        (nextNonWs === '(' || nextNonWs === '{' || nextNonWs === ';' || /^\s*=>/.test(afterRaw));
      if (shapeDepth > 0 && /^\s*\??\s*:/.test(afterRaw) && !isMember) {
        marks.push({ from: start, to: end, deco: shapeKeyDeco });
      } else if (isMember) {
        if (lower === 'class' && prevSigOp === '::') {
          marks.push({ from: start, to: end, deco: kwDeco });
        } else if (nextNonWs === '(' || nextNonWs === '<') {
          marks.push({ from: start, to: end, deco: methodDeco });
        } else if (word === word.toUpperCase() && word.length > 1) {
          marks.push({ from: start, to: end, deco: constDeco });
        } else {
          marks.push({ from: start, to: end, deco: propDeco });
        }
      } else if (isAsymSet) {
        marks.push({ from: start, to: end, deco: kwDeco });
      } else if (isHookDecl) {
        marks.push({ from: start, to: end, deco: methodDeco });
      } else if (word.includes('-') && REFINEMENTS.has(lower)) {
        marks.push({ from: start, to: end, deco: primitiveDeco });
      } else if (lower === 'covariant' || lower === 'contravariant' || (lower === 'of' && angleDepth > 0)) {
        marks.push({ from: start, to: end, deco: varianceDeco });
      } else if (
        (lower === 'mutates' && /^\s*(?:<|\()/.test(afterRaw)) ||
        (lower === 'out' && /\s+[^=;,\n]+&/.test(src.slice(end, end + 60))) ||
        (lower === 'type' && /^\s+[A-Za-z_]/.test(afterRaw)) ||
        (lower === 'import' && /^\s+type\b/.test(afterRaw)) ||
        (lower === 'from' && angleDepth === 0)
      ) {
        marks.push({ from: start, to: end, deco: kwDeco });
      } else if (lower === 'static' && (nextNonWs === ':' || prevSigOp === 'new' || prevSigOp === ':')) {
        marks.push({ from: start, to: end, deco: selfStaticDeco });
      } else if (PHP_KEYWORDS.has(lower)) {
        marks.push({ from: start, to: end, deco: kwDeco });
      } else if (lower === 'true' || lower === 'false' || lower === 'null') {
        marks.push({ from: start, to: end, deco: constDeco });
      } else if (lower === 'self' || lower === 'parent') {
        marks.push({ from: start, to: end, deco: selfStaticDeco });
      } else if (PRIMITIVE_TYPES.has(lower)) {
        marks.push({ from: start, to: end, deco: primitiveDeco });
      } else if (prevSigWord === 'function') {
        marks.push({ from: start, to: end, deco: methodDeco });
      } else if (angleDepth > 0 && /^(?:[A-Z]|T[A-Z][a-zA-Z0-9_]*)$/.test(word)) {
        marks.push({ from: start, to: end, deco: genericTypeDeco });
      } else if (nextNonWs === '(' && !/^[A-Z]/.test(word)) {
        marks.push({ from: start, to: end, deco: funcDeco });
      } else if (word.length > 1 && word === word.toUpperCase() && word.includes('_')) {
        marks.push({ from: start, to: end, deco: constDeco });
      } else if (word === 'stdClass' || /^[A-Z]/.test(word)) {
        marks.push({ from: start, to: end, deco: classDeco });
      }

      prevSigWord = word;
      prevSigOp = '';
      prevWordEnd = end;
      continue;
    }

    // Single-char punctuation / operators
    marks.push({ from: i, to: i + 1, deco: opDeco });
    prevSigWord = '';
    prevSigOp = ch;
    i++;
  }

  const builder = new RangeSetBuilder<Decoration>();
  marks.sort((a, b) => a.from - b.from || a.to - b.to);
  let lastTo = 0;
  for (const m of marks) {
    if (m.from >= lastTo && m.to > m.from) {
      builder.add(m.from, m.to, m.deco);
      lastTo = m.to;
    }
  }
  return builder.finish();
}

export const tphpFullHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildTphpDecorations(view);
    }
    update(update: any) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildTphpDecorations(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations }
);
