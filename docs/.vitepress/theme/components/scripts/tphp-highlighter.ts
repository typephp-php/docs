import { ViewPlugin, Decoration, type DecorationSet, type EditorView } from '@codemirror/view';
import { RangeSetBuilder } from '@codemirror/state';

const kwDeco = Decoration.mark({ class: 'cm-php-keyword' });
const varianceDeco = Decoration.mark({ class: 'cm-phpdoc-variance' });
const bracketDeco = Decoration.mark({ class: 'cm-phpdoc-generic-bracket' });
const genericTypeDeco = Decoration.mark({ class: 'cm-phpdoc-generic-type' });
const primitiveDeco = Decoration.mark({ class: 'cm-phpdoc-primitive' });
const shapeKeyDeco = Decoration.mark({ class: 'cm-phpdoc-shape-key' });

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

interface Mark {
  from: number;
  to: number;
  deco: Decoration;
}

function buildTphpDecorations(view: EditorView): DecorationSet {
  const doc = view.state.doc;
  const fullText = doc.toString();
  const len = fullText.length;
  const marks: Mark[] = [];

  let i = 0;
  let angleDepth = 0;
  let shapeDepth = 0;

  while (i < len) {
    const ch = fullText[i];
    const next = fullText[i + 1] ?? '';

    // Skip comments (phpdocHighlighter handles /** ... */)
    if (ch === '/' && next === '/') {
      while (i < len && fullText[i] !== '\n') i++;
      continue;
    }
    if (ch === '#' && next !== '[') {
      while (i < len && fullText[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(fullText[i] === '*' && fullText[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    // Skip strings
    if (ch === "'" || ch === '"') {
      const q = ch;
      i++;
      while (i < len) {
        if (fullText[i] === '\\') { i += 2; continue; }
        if (fullText[i] === q) { i++; break; }
        i++;
      }
      continue;
    }
    // PHP 8.5 pipe operator
    if (ch === '|' && next === '>') {
      marks.push({ from: i, to: i + 2, deco: kwDeco });
      i += 2;
      continue;
    }
    // Attached generic open `<` (skip <=, <>, <<, <=>, and spaced comparisons)
    if (ch === '<' && next !== '=' && next !== '<' && next !== '>' && next !== '?') {
      const prev = i > 0 ? fullText[i - 1] : '';
      const isAttached = /[A-Za-z0-9_\]\)]/.test(prev) || (prev === '' || /[\n=(,:\[]/.test(prev));
      if (isAttached) {
        angleDepth++;
        marks.push({ from: i, to: i + 1, deco: bracketDeco });
        i++;
        continue;
      }
    }
    if (ch === '>' && angleDepth > 0) {
      if (next === '>') {
        angleDepth = Math.max(0, angleDepth - 2);
        marks.push({ from: i, to: i + 2, deco: bracketDeco });
        i += 2;
        continue;
      }
      angleDepth--;
      marks.push({ from: i, to: i + 1, deco: bracketDeco });
      i++;
      continue;
    }
    // Shape braces
    if (ch === '{' && /\b(?:non-empty-array|non-empty-list|array|list|object|stdClass)$/.test(fullText.slice(Math.max(0, i - 20), i))) {
      shapeDepth++;
      marks.push({ from: i, to: i + 1, deco: bracketDeco });
      i++;
      continue;
    }
    if (ch === '}' && shapeDepth > 0) {
      shapeDepth--;
      marks.push({ from: i, to: i + 1, deco: bracketDeco });
      i++;
      continue;
    }
    // Words & hyphenated refinements
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_]/.test(fullText[i])) i++;
      let end = i;
      while (fullText[end] === '-' && /[A-Za-z0-9_]/.test(fullText[end + 1] ?? '')) {
        end++;
        while (end < len && /[A-Za-z0-9_]/.test(fullText[end])) end++;
      }
      const word = fullText.slice(start, end);
      const lower = word.toLowerCase();
      const prevTwo = start >= 2 ? fullText.slice(start - 2, start) : '';
      const afterSlice = fullText.slice(end, end + 8);
      i = end;

      if (prevTwo === '->' || prevTwo === '::') continue;

      if (shapeDepth > 0 && /^\s*\??\s*:/.test(afterSlice)) {
        marks.push({ from: start, to: end, deco: shapeKeyDeco });
      } else if (word.includes('-') && REFINEMENTS.has(lower)) {
        marks.push({ from: start, to: end, deco: primitiveDeco });
      } else if (lower === 'covariant' || lower === 'contravariant' || (lower === 'of' && angleDepth > 0)) {
        marks.push({ from: start, to: end, deco: varianceDeco });
      } else if (
        (lower === 'mutates' && /^\s*(?:<|\()/.test(afterSlice)) ||
        (lower === 'out' && /\s+[^=;,\n]+&/.test(fullText.slice(end, end + 60))) ||
        (lower === 'type' && /^\s+[A-Za-z_]/.test(afterSlice)) ||
        (lower === 'import' && /^\s+type\b/.test(fullText.slice(end, end + 16))) ||
        (lower === 'from' && angleDepth === 0)
      ) {
        marks.push({ from: start, to: end, deco: kwDeco });
      } else if (angleDepth > 0 && /^(?:[A-Z]|T[A-Z][a-zA-Z0-9_]*)$/.test(word)) {
        marks.push({ from: start, to: end, deco: genericTypeDeco });
      }
      continue;
    }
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

export const tphpSyntaxHighlighter = ViewPlugin.fromClass(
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
