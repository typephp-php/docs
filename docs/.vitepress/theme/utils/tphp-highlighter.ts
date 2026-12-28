import { highlightDocblock, highlightDoubleQuotedString } from './docblock-highlighter';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TPHP_REFINEMENTS = new Set([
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

const PHP_KEYWORDS = new Set([
  'declare', 'namespace', 'use', 'class', 'interface', 'trait', 'enum', 'extends', 'implements',
  'abstract', 'final', 'public', 'protected', 'private', 'readonly', 'const', 'var',
  'function', 'fn', 'return', 'new', 'clone', 'instanceof', 'if', 'else', 'elseif', 'isset',
  'empty', 'unset', 'throw', 'try', 'catch', 'finally', 'match', 'switch', 'case', 'default',
  'break', 'continue', 'foreach', 'for', 'while', 'do', 'as', 'yield', 'echo', 'print',
  'global', 'require', 'require_once', 'include', 'include_once', 'exit', 'die',
  'eval', 'and', 'or', 'xor', 'goto', 'endif', 'endfor', 'endforeach', 'endwhile',
  'endswitch', 'enddeclare', 'insteadof',
]);

const PHP_PRIMITIVES = new Set([
  'int', 'integer', 'string', 'bool', 'boolean', 'float', 'double', 'array', 'list',
  'void', 'never', 'mixed', 'object', 'callable', 'iterable', 'resource', 'strict_types',
  'scalar', 'number', 'numeric', 'truthy', 'falsy', 'falsey',
]);

const TOKEN_RE = new RegExp(
  [
    '(/\\*\\*[\\s\\S]*?\\*/|/\\*[\\s\\S]*?\\*/|//.*|#(?!\\[).*)',
    `('(?:\\\\.|[^'\\\\])*'|"(?:\\\\.|[^"\\\\])*"|\`(?:\\\\.|[^\`\\\\])*\`)`,
    '(<\\?(?:php|=)?|\\?>)',
    '(\\$[a-zA-Z_\\x7f-\\xff][a-zA-Z0-9_\\x7f-\\xff]*)',
    '(#\\[|\\|>|=>|::|\\?->|->|<<|>>|<=|>=|<=>|<>|===|!==|==|!=|\\?\\?=|\\?\\?)',
    '([a-zA-Z_\\x7f-\\xff][a-zA-Z0-9_\\x7f-\\xff]*(?:-[a-zA-Z0-9_]+)+)',
    '([a-zA-Z_\\x7f-\\xff][a-zA-Z0-9_\\x7f-\\xff]*)',
    '(-?\\b(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\\d[\\d_]*(?:\\.\\d[\\d_]*)?)\\b)',
    '([{}()[\\];,.:=+\\-*/<>!&|?~^%@\\$\\\\]+)',
  ].join('|'),
  'g'
);

export function highlightTphp(code: string): string {
  let out = '';
  let lastIdx = 0;
  let angleDepth = 0;
  let shapeDepth = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(code)) !== null) {
    if (match.index > lastIdx) {
      out += escapeHtml(code.slice(lastIdx, match.index));
    }
    const [full, comment, str, phpTag, variable, multiOp, hyphenWord, ident, num, punct] = match;
    const prevChar = match.index > 0 ? code[match.index - 1] : '';
    const beforeSlice = code.slice(Math.max(0, match.index - 24), match.index);

    if (comment) {
      if (comment.startsWith('/**') && comment !== '/**/') {
        out += highlightDocblock(comment);
      } else {
        out += `<span class="tok-comment">${escapeHtml(comment)}</span>`;
      }
    } else if (str) {
      if (str.startsWith('"')) {
        out += highlightDoubleQuotedString(str);
      } else {
        out += `<span class="tok-string">${escapeHtml(str)}</span>`;
      }
    } else if (phpTag) {
      out += `<span class="tok-php">${escapeHtml(phpTag)}</span>`;
    } else if (variable) {
      const cls = variable === '$this' ? 'tok-php-this' : 'tok-var';
      out += `<span class="${cls}">${escapeHtml(variable)}</span>`;
    } else if (multiOp) {
      if (multiOp === '|>' || multiOp === '=>') {
        out += `<span class="tok-keyword">${escapeHtml(multiOp)}</span>`;
      } else if (multiOp === '>>' && angleDepth > 0) {
        angleDepth = Math.max(0, angleDepth - 2);
        out += `<span class="tok-phpdoc-bracket">&gt;&gt;</span>`;
      } else {
        out += `<span class="tok-operator">${escapeHtml(multiOp)}</span>`;
      }
    } else if (hyphenWord) {
      if (shapeDepth > 0 && /^\s*\??\s*:/.test(code.slice(TOKEN_RE.lastIndex))) {
        out += `<span class="tok-phpdoc-shape-key">${escapeHtml(hyphenWord)}</span>`;
      } else if (TPHP_REFINEMENTS.has(hyphenWord.toLowerCase())) {
        out += `<span class="tok-phpdoc-primitive">${escapeHtml(hyphenWord)}</span>`;
      } else {
        out += escapeHtml(hyphenWord);
      }
    } else if (ident) {
      const lower = ident.toLowerCase();
      const afterSlice = code.slice(TOKEN_RE.lastIndex);
      const nextNonWs = /^\s*(.)/.exec(afterSlice)?.[1] ?? '';
      const isArrowMember = /(?:->|\?->)\s*$/.test(beforeSlice);
      const isColonMember = /::\s*$/.test(beforeSlice) && lower !== 'class';
      const isAsymSet =
        lower === 'set' &&
        /(?:public|protected|private)\s*\(\s*$/.test(beforeSlice) &&
        /^\s*\)/.test(afterSlice);
      const isHookDecl =
        (lower === 'get' || lower === 'set') &&
        !isArrowMember &&
        !isColonMember &&
        (nextNonWs === '(' || nextNonWs === '{' || nextNonWs === ';' || /^\s*=>/.test(afterSlice));

      if (shapeDepth > 0 && /^\s*\??\s*:/.test(afterSlice) && !isColonMember) {
        out += `<span class="tok-phpdoc-shape-key">${escapeHtml(ident)}</span>`;
      } else if (isArrowMember || isColonMember) {
        if (nextNonWs === '(' || nextNonWs === '<') {
          out += `<span class="tok-fn">${escapeHtml(ident)}</span>`;
        } else if (isColonMember && ident === ident.toUpperCase() && ident.length > 1) {
          out += `<span class="tok-const">${escapeHtml(ident)}</span>`;
        } else {
          out += `<span class="tok-property">${escapeHtml(ident)}</span>`;
        }
      } else if (isAsymSet) {
        out += `<span class="tok-keyword">${escapeHtml(ident)}</span>`;
      } else if (isHookDecl) {
        out += `<span class="tok-fn">${escapeHtml(ident)}</span>`;
      } else if (lower === 'covariant' || lower === 'contravariant' || (lower === 'of' && angleDepth > 0)) {
        out += `<span class="tok-phpdoc-variance">${escapeHtml(ident)}</span>`;
      } else if (
        (lower === 'mutates' && /^\s*(?:<|\()/.test(afterSlice)) ||
        (lower === 'out' && angleDepth === 0 && /\s+[^=;,\n]+&/.test(afterSlice.slice(0, 60))) ||
        (lower === 'type' && (/^\s+[A-Za-z_{]/.test(afterSlice) || /\bimport\s+$/.test(beforeSlice))) ||
        (lower === 'import' && /^\s+type\b/.test(afterSlice)) ||
        (lower === 'from' && angleDepth === 0 && !/\bfunction\s+&?\s*$/.test(beforeSlice))
      ) {
        out += `<span class="tok-keyword">${escapeHtml(ident)}</span>`;
      } else if (lower === 'static') {
        const isClassRef =
          /^\s*::/.test(afterSlice) ||
          /\bnew\s+$/.test(beforeSlice) ||
          /:\s*\??\s*$/.test(beforeSlice);
        out += `<span class="${isClassRef ? 'tok-php-self-static' : 'tok-keyword'}">${escapeHtml(ident)}</span>`;
      } else if ((lower === 'array' || lower === 'list') && nextNonWs === '(') {
        out += `<span class="tok-keyword">${escapeHtml(ident)}</span>`;
      } else if (PHP_KEYWORDS.has(lower)) {
        out += `<span class="tok-keyword">${escapeHtml(ident)}</span>`;
      } else if (lower === 'true' || lower === 'false' || lower === 'null') {
        out += `<span class="tok-const">${escapeHtml(ident)}</span>`;
      } else if (lower === 'self' || lower === 'parent') {
        out += `<span class="tok-php-self-static">${escapeHtml(ident)}</span>`;
      } else if (PHP_PRIMITIVES.has(lower)) {
        out += `<span class="tok-phpdoc-primitive">${escapeHtml(ident)}</span>`;
      } else if (angleDepth > 0 && /^(?:[A-Z]|T[A-Z][a-zA-Z0-9_]*)$/.test(ident)) {
        out += `<span class="tok-phpdoc-generic-type">${escapeHtml(ident)}</span>`;
      } else if (angleDepth > 0 && !/^[A-Z]/.test(ident)) {
        out += `<span class="tok-phpdoc-generic-type">${escapeHtml(ident)}</span>`;
      } else if (/\b(?:new|extends|implements|instanceof|catch)\s*$/.test(beforeSlice)) {
        out += `<span class="tok-type">${escapeHtml(ident)}</span>`;
      } else if (
        /\b(?:function|fn)\s*&?\s*$/.test(beforeSlice) ||
        (angleDepth === 0 && nextNonWs === '<' && !/^[A-Z]/.test(ident))
      ) {
        out += `<span class="tok-fn">${escapeHtml(ident)}</span>`;
      } else if (nextNonWs === '(' && !/^[A-Z]/.test(ident)) {
        out += `<span class="tok-fn">${escapeHtml(ident)}</span>`;
      } else if (ident.length > 1 && ident === ident.toUpperCase() && ident.includes('_')) {
        out += `<span class="tok-const">${escapeHtml(ident)}</span>`;
      } else if (ident === 'stdClass' || /^[A-Z]/.test(ident)) {
        out += `<span class="tok-type">${escapeHtml(ident)}</span>`;
      } else {
        out += `<span class="tok-var">${escapeHtml(ident)}</span>`;
      }
    } else if (num) {
      out += `<span class="tok-number">${escapeHtml(num)}</span>`;
    } else if (punct) {
      for (let i = 0; i < punct.length; i++) {
        const ch = punct[i];
        const prev = i > 0 ? punct[i - 1] : prevChar;
        const prefixToHere = code.slice(Math.max(0, match.index + i - 20), match.index + i);

        if (
          ch === '<' &&
          (
            /\bmutates\s*$/.test(prefixToHere) ||
            (shapeDepth > 0 && /\.\.\.\s*$/.test(prefixToHere)) ||
            ((/[A-Za-z0-9_\]\)]/.test(prev) || /^\s*[A-Za-z_\\]/.test(code.slice(match.index + i + 1))) &&
              prev !== ' ' &&
              prev !== '\t')
          )
        ) {
          angleDepth++;
          out += `<span class="tok-phpdoc-bracket">&lt;</span>`;
        } else if (ch === '>' && angleDepth > 0) {
          angleDepth--;
          out += `<span class="tok-phpdoc-bracket">&gt;</span>`;
        } else if (
          ch === '{' &&
          /\b(?:non-empty-array|non-empty-list|array|list|object|stdClass)$/.test(code.slice(0, match.index + i))
        ) {
          shapeDepth++;
          out += `<span class="tok-phpdoc-bracket">{</span>`;
        } else if (ch === '{') {
          angleDepth = 0;
          out += `<span class="tok-operator">{</span>`;
        } else if (ch === '}' && shapeDepth > 0) {
          shapeDepth--;
          out += `<span class="tok-phpdoc-bracket">}</span>`;
        } else if (ch === ';') {
          angleDepth = 0;
          shapeDepth = 0;
          out += `<span class="tok-operator">;</span>`;
        } else {
          out += `<span class="tok-operator">${escapeHtml(ch)}</span>`;
        }
      }
    } else {
      out += escapeHtml(full);
    }
    lastIdx = TOKEN_RE.lastIndex;
  }

  if (lastIdx < code.length) {
    out += escapeHtml(code.slice(lastIdx));
  }
  return out;
}

export function highlightTphpLines(code: string): string {
  const normalized = code.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const html = highlightTphp(normalized);
  const openTags: string[] = [];
  let lineBuf = '';
  const lines: string[] = [];

  let i = 0;
  while (i < html.length) {
    if (html[i] === '<') {
      const closeIdx = html.indexOf('>', i);
      if (closeIdx !== -1) {
        const tag = html.slice(i, closeIdx + 1);
        if (tag.startsWith('</')) {
          openTags.pop();
        } else if (tag.startsWith('<span')) {
          openTags.push(tag);
        }
        lineBuf += tag;
        i = closeIdx + 1;
        continue;
      }
    }

    if (html[i] === '\n') {
      lines.push(
        `<span class="line">${lineBuf}${'</span>'.repeat(openTags.length)}</span>`
      );
      lineBuf = openTags.join('');
      i++;
      continue;
    }

    lineBuf += html[i];
    i++;
  }

  lines.push(`<span class="line">${lineBuf}${'</span>'.repeat(openTags.length)}</span>`);
  return lines.join('\n');
}
