function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

const TAG_REGEX = /(@(?:typephp-[a-zA-Z0-9_-]+|(?:phpstan-|psalm-)?(?:param(?:-out)?|return|var|template(?:-covariant|-contravariant|-bind)?|self-out|this-out|property(?:-read|-write)?|method|type|import-type|throws)|(?:phpstan-|psalm-|template-)?(?:extends|implements|use))(?![a-zA-Z0-9_-]))/;

interface Token {
  from: number;
  to: number;
  cls: string;
}

function addToken(tokens: Token[], from: number, to: number, cls: string): boolean {
  if (from >= to) return false;

  for (const existing of tokens) {
    if (Math.max(from, existing.from) < Math.min(to, existing.to)) {
      return false; 
    }
  }

  tokens.push({ from, to, cls });
  return true;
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
      const match = /^\$([a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)/.exec(text.slice(i));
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

function tokenizeTypeZone(offset: number, text: string, tokens: Token[]): void {
  const strRegex = /(['"])(?:\\.|[^\\])*?\1/g;
  let sm: RegExpExecArray | null;
  while ((sm = strRegex.exec(text)) !== null) {
    addToken(tokens, offset + sm.index, offset + sm.index + sm[0].length, 'tok-string');
  }

  const shapeKeyRegex = /\b([a-zA-Z0-9_\-]+)(\s*\??\s*:)/g;
  let skm: RegExpExecArray | null;
  while ((skm = shapeKeyRegex.exec(text)) !== null) {
    const from = offset + skm.index;
    const keyTo = from + skm[1].length;
    const totalTo = from + skm[0].length;

    addToken(tokens, from, keyTo, 'tok-phpdoc-shape-key');
    addToken(tokens, keyTo, totalTo, 'tok-phpdoc-operator');
  }

  const numRegex = /\b\d+(?:\.\d+)?\b/g;
  let nm: RegExpExecArray | null;
  while ((nm = numRegex.exec(text)) !== null) {
    addToken(tokens, offset + nm.index, offset + nm.index + nm[0].length, 'tok-number');
  }

  const varRegex = /\$([a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)/g;
  let vm: RegExpExecArray | null;
  while ((vm = varRegex.exec(text)) !== null) {
    if (vm[0] === '$this') {
      addToken(tokens, offset + vm.index, offset + vm.index + 5, 'tok-php-this');
    } else {
      addToken(tokens, offset + vm.index, offset + vm.index + vm[0].length, 'tok-phpdoc-var');
    }
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const pos = offset + i;
    const prev = i > 0 ? text[i - 1] : '';

    if (ch === '{' || ch === '}') {
      addToken(tokens, pos, pos + 1, 'tok-phpdoc-bracket');
    } else if (ch === '<') {
      addToken(tokens, pos, pos + 1, 'tok-phpdoc-bracket');
    } else if (ch === '>') {
      if (prev !== '-' && prev !== '=') {
        addToken(tokens, pos, pos + 1, 'tok-phpdoc-bracket');
      }
    } else if (ch === '|' || ch === '&') {
      addToken(tokens, pos, pos + 1, 'tok-phpdoc-operator');
    } else if (ch === '*') {
      const next = text[i + 1] || '';
      if (prev !== '/' && next !== '/') {
        addToken(tokens, pos, pos + 1, 'tok-phpdoc-operator');
      }
    } else if (ch === '.' && text.slice(i, i + 3) === '...') {
      addToken(tokens, pos, pos + 3, 'tok-phpdoc-operator');
      i += 2;
    } else if (ch === ',' || ch === ':') {
      addToken(tokens, pos, pos + 1, 'tok-phpdoc-operator');
    }
  }

  const varModRegex = /\b(covariant|contravariant|of)\b/g;
  let vmm: RegExpExecArray | null;
  while ((vmm = varModRegex.exec(text)) !== null) {
    addToken(tokens, offset + vmm.index, offset + vmm.index + vmm[0].length, 'tok-phpdoc-variance');
  }

  const typeRegex = new RegExp(TYPE_WORDS_REGEX.source, 'g');
  let tm: RegExpExecArray | null;
  while ((tm = typeRegex.exec(text)) !== null) {
    const word = tm[0];
    const from = offset + tm.index;
    const to = from + word.length;

    if (word === 'covariant' || word === 'contravariant' || word === 'of') {
      continue;
    }

    if (CONTAINERS_SET.has(word)) {
      addToken(tokens, from, to, 'tok-phpdoc-type');
    } else if (PRIMITIVES_SET.has(word)) {
      addToken(tokens, from, to, 'tok-phpdoc-primitive');
    } else if (word.includes('-') && !word.endsWith('-of')) {
      addToken(tokens, from, to, 'tok-phpdoc-generic-type');
    } else if (/^(?:[A-Z]|T[A-Z][a-zA-Z0-9_]*)$/.test(word)) {
      addToken(tokens, from, to, 'tok-phpdoc-generic-type');
    } else {
      addToken(tokens, from, to, 'tok-phpdoc-type');
    }
  }
}

function processMethodDocblock(
  line: string,
  afterTagOffset: number,
  afterTagText: string,
  tokens: Token[]
): void {
  let searchOffset = 0;
  const staticMatch = /^\s+(static)\b/.exec(afterTagText);
  if (staticMatch) {
    const staticPos = afterTagText.indexOf('static');
    addToken(tokens, afterTagOffset + staticPos, afterTagOffset + staticPos + 6, 'tok-keyword');
    searchOffset = staticPos + 6;
  }

  const methodRegex = /\b([a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)\s*\(/g;
  methodRegex.lastIndex = searchOffset;
  let m: RegExpExecArray | null;
  let targetMethod: { name: string; index: number } | null = null;

  while ((m = methodRegex.exec(afterTagText)) !== null) {
    if (m[1] !== 'callable' && m[1] !== 'Closure' && m[1] !== 'array' && m[1] !== 'list') {
      targetMethod = { name: m[1], index: m.index };
    }
  }

  if (!targetMethod) {
    tokenizeTypeZone(afterTagOffset, afterTagText, tokens);
    return;
  }

  const returnTypeZone = afterTagText.slice(searchOffset, targetMethod.index);
  if (returnTypeZone.trim().length > 0) {
    tokenizeTypeZone(afterTagOffset + searchOffset, returnTypeZone, tokens);
  }

  const methodFrom = afterTagOffset + targetMethod.index;
  const methodTo = methodFrom + targetMethod.name.length;
  addToken(tokens, methodFrom, methodTo, 'tok-fn');

  const openParenIndex = afterTagText.indexOf('(', targetMethod.index);
  if (openParenIndex !== -1) {
    const closeParenIndex = afterTagText.lastIndexOf(')');
    const paramsEnd = closeParenIndex !== -1 ? closeParenIndex : afterTagText.length;
    const paramsText = afterTagText.slice(openParenIndex + 1, paramsEnd);
    const paramsOffset = afterTagOffset + openParenIndex + 1;

    tokenizeTypeZone(paramsOffset, paramsText, tokens);
  }
}

interface DocblockState {
  braceDepth: number;
  angleDepth: number;
  parenDepth: number;
  inTemplateBind?: boolean;
}

interface TagSegment {
  start: number;
  end: number;
  isTag: boolean;
}

function updateDocblockDepths(text: string, state: DocblockState): void {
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

function splitTopLevelTagSegments(text: string, state: DocblockState): TagSegment[] {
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

export function highlightDocblock(
  comment: string,
  state: DocblockState = { braceDepth: 0, angleDepth: 0, parenDepth: 0, inTemplateBind: false }
): string {
  const lines = comment.split('\n');

  return lines.map((line) => {
    const trimmed = line.trim();

    if (trimmed === '/**' || trimmed === '*/' || trimmed === '*' || trimmed === '/*') {
      return `<span class="tok-comment">${escapeHtml(line)}</span>`;
    }

    const tokens: Token[] = [];
    const closeCommentIdx = line.indexOf('*/');
    const lineLimit = closeCommentIdx !== -1 ? closeCommentIdx : line.length;
    const activeLine = line.slice(0, lineLimit);
    const segments = splitTopLevelTagSegments(activeLine, state);

    for (const seg of segments) {
      const segText = activeLine.slice(seg.start, seg.end);
      let typeZoneFrom = -1;
      let typeZoneTo = seg.end;

      if (seg.isTag) {
        const tagMatch = TAG_REGEX.exec(segText);
        if (!tagMatch) continue;

        const tagAbsStart = seg.start + tagMatch.index;
        const tagAbsEnd = tagAbsStart + tagMatch[0].length;
        addToken(tokens, tagAbsStart, tagAbsEnd, 'tok-phpdoc-tag');

        const afterTagText = segText.slice(tagMatch.index + tagMatch[0].length);
        const tagName = tagMatch[0].replace(/^@(typephp-|phpstan-|psalm-)?/, '');
        state.inTemplateBind = false;

        if (tagName === 'template-bind') {
          const { endIdx, endDepth } = findAngleCloseEnd(afterTagText, 0);
          typeZoneFrom = tagAbsEnd;
          typeZoneTo = tagAbsEnd + endIdx;
          state.inTemplateBind = endDepth > 0;
        } else if (tagName === 'method') {
          processMethodDocblock(line, tagAbsEnd, afterTagText, tokens);
          updateDocblockDepths(afterTagText, state);
          continue;
        } else if (tagName.includes('param') || tagName === 'var' || tagName.includes('property')) {
          const outerVar = findOuterVariable(afterTagText);
          if (outerVar) {
            const varFrom = tagAbsEnd + outerVar.index;
            const varTo = varFrom + outerVar.name.length;
            addToken(tokens, varFrom, varTo, 'tok-phpdoc-var');

            if (outerVar.index >= 3 && afterTagText.slice(outerVar.index - 3, outerVar.index) === '...') {
              addToken(tokens, varFrom - 3, varFrom, 'tok-phpdoc-operator');
              typeZoneFrom = tagAbsEnd;
              typeZoneTo = varFrom - 3;
            } else if (outerVar.index === 0 || /^\s*$/.test(afterTagText.slice(0, outerVar.index))) {
              typeZoneFrom = varTo;
              typeZoneTo = seg.end;
            } else {
              typeZoneFrom = tagAbsEnd;
              typeZoneTo = varFrom;
            }
          } else {
            typeZoneFrom = tagAbsEnd;
            typeZoneTo = seg.end;
          }
        } else {
          typeZoneFrom = tagAbsEnd;
          typeZoneTo = seg.end;
        }
      } else if (state.inTemplateBind && state.angleDepth > 0) {
        const prefixMatch = /^(\s*\*?\s*)/.exec(segText);
        const prefixLen = prefixMatch ? prefixMatch[0].length : 0;
        typeZoneFrom = seg.start + prefixLen;
        const { endIdx, endDepth } = findAngleCloseEnd(segText.slice(prefixLen), state.angleDepth);
        typeZoneTo = typeZoneFrom + endIdx;
        state.inTemplateBind = endDepth > 0;
      } else if (
        /^\s*\*?\s*[|&]/.test(segText) ||
        state.braceDepth > 0 ||
        state.angleDepth > 0 ||
        state.parenDepth > 0
      ) {
        const prefixMatch = /^(\s*\*?\s*)/.exec(segText);
        typeZoneFrom = seg.start + (prefixMatch ? prefixMatch[0].length : 0);
        typeZoneTo = seg.end;

        const varMatch = /(\$[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)\s*$/.exec(segText);
        if (varMatch) {
          const varAbsStart = seg.start + varMatch.index;
          if (varMatch[1] === '$this') {
            addToken(tokens, varAbsStart, varAbsStart + 5, 'tok-php-this');
          } else {
            addToken(tokens, varAbsStart, varAbsStart + varMatch[1].length, 'tok-phpdoc-var');
          }
          typeZoneTo = varAbsStart;
        }
      }

      if (typeZoneFrom !== -1 && typeZoneTo > typeZoneFrom) {
        const typeText = line.slice(typeZoneFrom, typeZoneTo);
        tokenizeTypeZone(typeZoneFrom, typeText, tokens);
        updateDocblockDepths(typeText, state);
      }
    }

    if (tokens.length === 0) {
      return `<span class="tok-comment">${escapeHtml(line)}</span>`;
    }

    tokens.sort((a, b) => a.from - b.from || a.to - b.to);

    let html = '';
    let lastPos = 0;

    for (const token of tokens) {
      if (token.from > lastPos) {
        html += `<span class="tok-comment">${escapeHtml(line.slice(lastPos, token.from))}</span>`;
      }
      html += `<span class="${token.cls}">${escapeHtml(line.slice(token.from, token.to))}</span>`;
      lastPos = token.to;
    }

    if (lastPos < line.length) {
      html += `<span class="tok-comment">${escapeHtml(line.slice(lastPos))}</span>`;
    }

    return html;
  }).join('\n');
}

export function highlightDoubleQuotedString(str: string): string {
  const INNER_REGEX = /(\\u\{[0-9a-fA-F]+\}|\\x[0-9a-fA-F]{1,2}|\\[0-7]{1,3}|\\[nrtvef\\$"])|(\{\$(?:[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*(?:->[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*|\[[^\]]*\])*)\})|(\$[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)/g;

  let html = '';
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = INNER_REGEX.exec(str)) !== null) {
    if (m.index > lastIdx) {
      html += `<span class="tok-string">${escapeHtml(str.slice(lastIdx, m.index))}</span>`;
    }

    const [full, esc, bracedVar, simpleVar] = m;

    if (esc) {
      html += `<span class="tok-escape">${escapeHtml(esc)}</span>`;
    } else if (bracedVar) {
      const inner = bracedVar.slice(1, -1);
      const varMatch = /^(\$[a-zA-Z_\x7f-\xff][a-zA-Z0-9_\x7f-\xff]*)(.*)$/.exec(inner);
      html += `<span class="tok-operator">{</span>`;
      if (varMatch) {
        const varCls = varMatch[1] === '$this' ? 'tok-php-this' : 'tok-var';
        html += `<span class="${varCls}">${escapeHtml(varMatch[1])}</span>`;
        if (varMatch[2]) {
          html += `<span class="tok-operator">${escapeHtml(varMatch[2])}</span>`;
        }
      } else {
        html += `<span class="tok-var">${escapeHtml(inner)}</span>`;
      }
      html += `<span class="tok-operator">}</span>`;
    } else if (simpleVar) {
      const varCls = simpleVar === '$this' ? 'tok-php-this' : 'tok-var';
      html += `<span class="${varCls}">${escapeHtml(simpleVar)}</span>`;
    } else {
      html += `<span class="tok-string">${escapeHtml(full)}</span>`;
    }

    lastIdx = INNER_REGEX.lastIndex;
  }

  if (lastIdx < str.length) {
    html += `<span class="tok-string">${escapeHtml(str.slice(lastIdx))}</span>`;
  }

  return html;
}

export function highlightPhp(code: string): string {
  const TOKEN_REGEX = new RegExp(
    [
      '(/\\*\\*[\\s\\S]*?\\*/|/\\*[\\s\\S]*?\\*/|//.*|#(?!\\[).*)',
      `('(?:\\\\.|[^'\\\\])*'|"(?:\\\\.|[^"\\\\])*")`,
      '(<\\?(?:php|=)?|\\?>)',
      '(\\$[a-zA-Z_\\x7f-\\xff][a-zA-Z0-9_\\x7f-\\xff]*)',
      '(\\b(?:declare|namespace|use|class|interface|trait|enum|extends|implements|abstract|final|public|protected|private|static|readonly|const|var|function|fn|return|new|clone|instanceof|if|else|elseif|isset|empty|unset|throw|try|catch|finally|match|switch|case|default|break|continue|foreach|for|while|do|as|yield|echo|print|global|require|require_once|include|include_once|list|exit|die|eval|and|or|xor)\\b)',
      '(\\b(?:true|false|null|PHP_EOL|PHP_INT_MAX|PHP_INT_MIN|PHP_FLOAT_MAX|PHP_VERSION|INF|NAN)\\b|\\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\\b)',
      '(\\b(?:self|parent)\\b)',
      '(\\bstdClass\\b|\\b[A-Z][a-zA-Z0-9_]*\\b|\\b(?:int|string|bool|boolean|float|double|array|void|never|mixed|object|callable|iterable|strict_types)\\b)',
      '(\\b[a-zA-Z_\\x7f-\\xff][a-zA-Z0-9_\\x7f-\\xff]*(?=\\s*\\())',
      '((?<=[(\\[,=:]\\s*|=>\\s*|return\\s+)-\\d+(?:\\.\\d+)?\\b|\\b\\d+(?:\\.\\d+)?\\b)',
      '([a-zA-Z_\\x7f-\\xff][a-zA-Z0-9_\\x7f-\\xff]*)',
      '([{}()[\\];,.:=+\\-*/<>!&|?~^%@\\\\#]+)',
    ].join('|'),
    'g'
  );

  let lastIndex = 0;
  let html = '';
  let match: RegExpExecArray | null;

  while ((match = TOKEN_REGEX.exec(code)) !== null) {
    if (match.index > lastIndex) {
      html += escapeHtml(code.slice(lastIndex, match.index));
    }

    const [
      full,
      comment,
      str,
      phpTag,
      variable,
      keyword,
      boolOrConst,
      selfOrParent,
      typeOrClass,
      fnCall,
      number,
      bareIdentifier,
      punct,
    ] = match;

    if (comment) {
      if (comment.startsWith('/**')) {
        html += highlightDocblock(comment);
      } else {
        html += `<span class="tok-comment">${escapeHtml(comment)}</span>`;
      }
    } else if (str) {
      if (str.startsWith('"')) {
        html += highlightDoubleQuotedString(str);
      } else {
        html += `<span class="tok-string">${escapeHtml(str)}</span>`;
      }
    } else if (phpTag) {
      html += `<span class="tok-php">${escapeHtml(phpTag)}</span>`;
    } else if (variable) {
      if (variable === '$this') {
        html += `<span class="tok-php-this">${escapeHtml(variable)}</span>`;
      } else {
        html += `<span class="tok-var">${escapeHtml(variable)}</span>`;
      }
    } else if (keyword) {
      if (keyword === 'static') {
        const before = code.slice(Math.max(0, match.index - 24), match.index);
        const after = code.slice(TOKEN_REGEX.lastIndex, TOKEN_REGEX.lastIndex + 10);
        const isClassRef =
          /^\s*::/.test(after) ||
          /\bnew\s+$/.test(before) ||
          /:\s*\??\s*$/.test(before);
        html += `<span class="${isClassRef ? 'tok-php-self-static' : 'tok-keyword'}">${escapeHtml(keyword)}</span>`;
      } else {
        html += `<span class="tok-keyword">${escapeHtml(keyword)}</span>`;
      }
    } else if (boolOrConst) {
      html += `<span class="tok-const">${escapeHtml(boolOrConst)}</span>`;
    } else if (selfOrParent) {
      const before = code.slice(Math.max(0, match.index - 12), match.index);
      const after = code.slice(TOKEN_REGEX.lastIndex, TOKEN_REGEX.lastIndex + 12);
      const isArrowMember = /(?:->|\?->)\s*$/.test(before);
      const isMember = isArrowMember || before.endsWith('$');
      html += isArrowMember
        ? /^\s*\(/.test(after)
          ? `<span class="tok-fn">${escapeHtml(selfOrParent)}</span>`
          : `<span class="tok-property">${escapeHtml(selfOrParent)}</span>`
        : isMember
          ? escapeHtml(selfOrParent)
          : `<span class="tok-php-self-static">${escapeHtml(selfOrParent)}</span>`;
    } else if (typeOrClass) {
      const before = code.slice(Math.max(0, match.index - 12), match.index);
      const after = code.slice(TOKEN_REGEX.lastIndex, TOKEN_REGEX.lastIndex + 12);
      const isArrowMember = /(?:->|\?->)\s*$/.test(before);
      const isMember = isArrowMember || before.endsWith('::') || before.endsWith('$');
      html += isArrowMember
        ? /^\s*\(/.test(after)
          ? `<span class="tok-fn">${escapeHtml(typeOrClass)}</span>`
          : `<span class="tok-property">${escapeHtml(typeOrClass)}</span>`
        : isMember
          ? escapeHtml(typeOrClass)
          : `<span class="tok-type">${escapeHtml(typeOrClass)}</span>`;
    } else if (fnCall) {
      html += `<span class="tok-fn">${escapeHtml(fnCall)}</span>`;
    } else if (number) {
      html += `<span class="tok-number">${escapeHtml(number)}</span>`;
    } else if (bareIdentifier) {
      const before = code.slice(Math.max(0, match.index - 20), match.index);
      const after = code.slice(TOKEN_REGEX.lastIndex, TOKEN_REGEX.lastIndex + 12);
      const lowerIdent = bareIdentifier.toLowerCase();
      if (
        lowerIdent === 'set' &&
        /(?:public|protected|private)\s*\(\s*$/.test(before) &&
        /^\s*\)/.test(after)
      ) {
        html += `<span class="tok-keyword">${escapeHtml(bareIdentifier)}</span>`;
      } else if (
        (lowerIdent === 'get' || lowerIdent === 'set') &&
        !/(?:->|\?->|::)\s*$/.test(before) &&
        !before.endsWith('$') &&
        /^\s*(?:\{|;|=>)/.test(after)
      ) {
        html += `<span class="tok-fn">${escapeHtml(bareIdentifier)}</span>`;
      } else if (/(?:->|\?->)\s*$/.test(before)) {
        html += `<span class="tok-property">${escapeHtml(bareIdentifier)}</span>`;
      } else {
        html += escapeHtml(bareIdentifier);
      }
    } else if (punct) {
      html += `<span class="tok-operator">${escapeHtml(punct)}</span>`;
    } else {
      html += escapeHtml(full);
    }

    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < code.length) {
    html += escapeHtml(code.slice(lastIndex));
  }

  return html;
}

export function enhanceDocblocksInDocument(): void {
  if (typeof document === 'undefined') return;

  const codeBlocks = document.querySelectorAll(
    '.vp-doc div[class*="language-php"]:not(.typephp-snippet-card *):not(.typephp-snippet-card) pre code'
  );

  codeBlocks.forEach((codeEl) => {
    if (codeEl.getAttribute('data-phpdoc-enhanced') === 'true') {
      return;
    }
    codeEl.setAttribute('data-phpdoc-enhanced', 'true');

    const lines = codeEl.querySelectorAll('.line');
    const state: DocblockState = { braceDepth: 0, angleDepth: 0, parenDepth: 0, inTemplateBind: false };
    let inDocblock = false;

    lines.forEach((line) => {
      const text = line.textContent || '';
      const trimmed = text.trim();

      if (trimmed.startsWith('/**')) {
        inDocblock = true;
      }

      if (inDocblock) {
        const highlighted = highlightDocblock(text, state);
        if (highlighted !== text) {
          line.innerHTML = highlighted;
        }
      } else if (text.includes('/**') && text.includes('*/')) {
        const children = Array.from(line.children);
        for (let i = 0; i < children.length; i++) {
          const spanText = children[i].textContent || '';
          const spanTrimmed = spanText.trim();
          if (!spanTrimmed.startsWith('/**') || spanTrimmed === '/**/') continue;

          if (spanTrimmed.endsWith('*/')) {
            const highlighted = highlightDocblock(spanText);
            if (highlighted !== spanText) {
              children[i].innerHTML = highlighted;
            }
          } else {
            let combined = spanText;
            let endIdx = -1;
            for (let j = i + 1; j < children.length; j++) {
              const nextText = children[j].textContent || '';
              combined += nextText;
              if (nextText.includes('*/')) {
                endIdx = j;
                break;
              }
            }
            if (endIdx !== -1) {
              children[i].innerHTML = highlightDocblock(combined);
              for (let j = i + 1; j <= endIdx; j++) {
                children[j].remove();
              }
              i = endIdx;
            }
          }
        }
      }

      if (inDocblock && trimmed.includes('*/')) {
        inDocblock = false;
        state.braceDepth = 0;
        state.angleDepth = 0;
        state.parenDepth = 0;
        state.inTemplateBind = false;
      }
    });
  });
}