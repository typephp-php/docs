export interface ParsedMagicProperty {
  name: string;
  type: string;
  access: 'property' | 'read' | 'write';
}

export interface ParsedMagicMethod {
  name: string;
  isStatic: boolean;
  returnType: string;
  params: string;
  zeroArgs: boolean;
}

export interface ParsedDocblockTag {
  tag: string;
  line: number;
  body: string;
  fullText: string;
}

export function readBalancedGroup(
  input: string,
  openIdx: number,
  openCh: string,
  closeCh: string
): number {
  if (input[openIdx] !== openCh) return -1;
  let depth = 0;
  let quote: string | null = null;

  for (let i = openIdx; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === openCh) {
      depth++;
    } else if (ch === closeCh) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function stripLeadingAttributes(fragment: string): string {
  let text = fragment.trimStart();
  while (text.startsWith('#[')) {
    const closeIdx = readBalancedGroup(text, 1, '[', ']');
    if (closeIdx === -1) break;
    text = text.slice(closeIdx + 1).trimStart();
  }
  return text;
}

export function extractLeadingTypeExpr(body: string): { typeExpr: string; rest: string } {
  const input = body.trimStart();
  if (!input) return { typeExpr: '', rest: '' };

  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let quote: string | null = null;
  let end = input.length;

  const isContinuationStart = (rem: string): boolean => {
    if (!rem) return false;
    const ch = rem[0];
    if (ch === '|' || ch === '&' || ch === ':' || ch === '?') return true;
    return /^(?:is|not)\b/.test(rem);
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === '<') {
      angle++;
      continue;
    }
    if (ch === '>') {
      angle = Math.max(0, angle - 1);
      continue;
    }
    if (ch === '{') {
      brace++;
      continue;
    }
    if (ch === '}') {
      brace = Math.max(0, brace - 1);
      continue;
    }
    if (ch === '(') {
      paren++;
      continue;
    }
    if (ch === ')') {
      paren = Math.max(0, paren - 1);
      continue;
    }
    if (ch === '[') {
      bracket++;
      continue;
    }
    if (ch === ']') {
      bracket = Math.max(0, bracket - 1);
      continue;
    }

    if (angle === 0 && brace === 0 && paren === 0 && bracket === 0 && /\s/.test(ch)) {
      const prevChunk = input.slice(0, i).trimEnd();
      const nextChunk = input.slice(i).trimStart();
      const prevEndsWithOp =
        /[|&:?(\[]$/.test(prevChunk) || /\b(?:is|not|of)$/.test(prevChunk);
      if (prevEndsWithOp || isContinuationStart(nextChunk)) {
        continue;
      }
      end = i;
      break;
    }
  }

  return {
    typeExpr: input.slice(0, end).trim(),
    rest: input.slice(end).trim(),
  };
}

export function parseDocblockTags(
  docLines: Array<{ line: number; text: string }>
): ParsedDocblockTag[] {
  const tags: ParsedDocblockTag[] = [];
  let current: ParsedDocblockTag | null = null;
  let angle = 0;
  let brace = 0;
  let paren = 0;

  const updateDepths = (segment: string) => {
    let quote: string | null = null;
    for (let i = 0; i < segment.length; i++) {
      const ch = segment[i];
      if (quote) {
        if (ch === '\\') i++;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"') quote = ch;
      else if (ch === '<') angle++;
      else if (ch === '>') angle = Math.max(0, angle - 1);
      else if (ch === '{') brace++;
      else if (ch === '}') brace = Math.max(0, brace - 1);
      else if (ch === '(') paren++;
      else if (ch === ')') paren = Math.max(0, paren - 1);
    }
  };

  for (const entry of docLines) {
    let content = entry.text.trim();
    if (content.startsWith('/**')) content = content.slice(3);
    if (content.endsWith('*/')) content = content.slice(0, -2);
    content = content.trim();
    if (content.startsWith('*')) content = content.slice(1).trim();

    if (!content) {
      if (current && angle === 0 && brace === 0 && paren === 0) {
        current = null;
      }
      continue;
    }

    const tagStart = /^(@[a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/.exec(content);
    if (tagStart && angle === 0 && brace === 0 && paren === 0) {
      const body = (tagStart[2] || '').trim();
      current = {
        tag: tagStart[1],
        line: entry.line,
        body,
        fullText: body ? `${tagStart[1]} ${body}` : tagStart[1],
      };
      tags.push(current);
      angle = 0;
      brace = 0;
      paren = 0;
      updateDepths(body);
      continue;
    }

    if (current) {
      const isContinuation =
        angle > 0 ||
        brace > 0 ||
        paren > 0 ||
        /^[|&?:}$>)]/.test(content) ||
        /[|&?:]$/.test(current.body);

      if (isContinuation) {
        current.body = current.body ? `${current.body} ${content}` : content;
        current.fullText = `${current.tag} ${current.body}`;
        updateDepths(content);
      } else {
        current = null;
      }
    }
  }

  return tags;
}

export const CALLABLE_TYPE_NAMES: ReadonlySet<string> = new Set([
  'callable',
  'Closure',
  'closure',
  'pure-callable',
  'pure-Closure',
  'pure-closure',
  'static-closure',
  'static-Closure',
]);

export const SKIP_TYPE_BASES: ReadonlySet<string> = new Set([
  'int', 'integer', 'string', 'float', 'double', 'bool', 'boolean', 'array',
  'list', 'non-empty-list', 'non-empty-array', 'iterable', 'traversable',
  'iterator', 'generator', 'object', 'mixed', 'void', 'never', 'null',
  'true', 'false', 'callable', 'closure', 'self', 'static', 'parent',
  '$this', 'positive-int', 'negative-int', 'non-negative-int', 'non-positive-int',
  'non-zero-int', 'unsigned-int', 'non-empty-string', 'numeric-string', 'array-key',
  'class-string', 'class-string-map', 'interface-string', 'trait-string', 'enum-string',
  'key-of', 'value-of', 'new', 'int-mask', 'int-mask-of',
  'positive-float', 'negative-float', 'non-negative-float', 'non-positive-float',
  'non-zero-float', 'finite-float', 'numeric', 'number', 'scalar',
  'truthy', 'falsy', 'falsey', 'resource',
  'open-resource', 'closed-resource', 'literal-string', 'lowercase-string',
  'uppercase-string', 'non-empty-lowercase-string', 'non-empty-uppercase-string',
  'truthy-string', 'callable-string', 'covariant', 'contravariant',
]);

export function hashContent(content: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${content.length}:${(hash >>> 0).toString(16)}`;
}

export function splitTopLevelChar(input: string, separator: string): string[] {
  const parts: string[] = [];
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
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
    } else if (ch === '<') angle++;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === separator && angle === 0 && brace === 0 && paren === 0 && bracket === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function splitTopLevelCommas(input: string): string[] {
  return splitTopLevelChar(input, ',');
}

export function splitCallArgs(argsText: string): string[] {
  const result: string[] = [];
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < argsText.length; i++) {
    const ch = argsText[i];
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
    } else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === ',' && paren === 0 && bracket === 0 && brace === 0) {
      result.push(argsText.slice(start, i).trim());
      start = i + 1;
    }
  }

  const tail = argsText.slice(start).trim();
  if (tail) result.push(tail);
  return result;
}

export function stripNullable(typeExpr: string): string {
  let clean = typeExpr.trim();
  if (clean.startsWith('?')) clean = clean.slice(1).trim();
  if (clean.startsWith('(') && clean.endsWith(')')) clean = clean.slice(1, -1).trim();
  if (clean.includes('|')) {
    const branches = splitTopLevelChar(clean, '|')
      .map((b) => b.trim())
      .filter((b) => b !== '' && b.toLowerCase() !== 'null');
    const nonFalse = branches.filter((b) => b.toLowerCase() !== 'false');
    if (nonFalse.length === 1) return nonFalse[0];
    if (branches.length > 0) clean = branches[0];
  }
  return clean;
}

export function parseGenericTypeExpr(typeExpr: string): { base: string; args: string[] } {
  const clean = stripNullable(typeExpr);
  const ltIdx = clean.indexOf('<');
  if (ltIdx !== -1 && clean.endsWith('>')) {
    const base = clean.slice(0, ltIdx).trim();
    const inner = clean.slice(ltIdx + 1, -1).trim();
    return { base, args: splitTopLevelCommas(inner) };
  }
  return { base: clean, args: [] };
}

export function substituteTemplates(typeExpr: string, subs: Map<string, string>): string {
  if (subs.size === 0 || !typeExpr) return typeExpr;

  let out = '';
  let i = 0;
  while (i < typeExpr.length) {
    const ch = typeExpr[i];

    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i++;
      while (i < typeExpr.length) {
        out += typeExpr[i];
        if (typeExpr[i] === '\\' && i + 1 < typeExpr.length) {
          i++;
          out += typeExpr[i];
        } else if (typeExpr[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const prev = i > 0 ? typeExpr[i - 1] : '';
      let end = i + 1;
      while (end < typeExpr.length && /[A-Za-z0-9_]/.test(typeExpr[end])) end++;
      const word = typeExpr.slice(i, end);
      const isQualifiedSeg = prev === '\\' || typeExpr[end] === '\\';
      const isShapeKey = /^\s*\??\s*:(?!:)/.test(typeExpr.slice(end));

      out += !isQualifiedSeg && !isShapeKey && subs.has(word) ? subs.get(word)! : word;
      i = end;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function splitTopLevelOp(input: string, operator: string): string[] {
  const parts: string[] = [];
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let quote: string | null = null;
  let start = 0;
  const opLen = operator.length;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === '(') paren++;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '{') brace++;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (
      paren === 0 &&
      bracket === 0 &&
      brace === 0 &&
      input.startsWith(operator, i)
    ) {
      parts.push(input.slice(start, i).trim());
      i += opLen - 1;
      start = i + 1;
    }
  }

  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function unwrapArrayElementType(typeExpr: string, keyExpr?: string): string | null {
  const clean = stripNullable(typeExpr);
  if (!clean) return null;

  if (clean.endsWith('[]')) {
    return clean.slice(0, -2).trim();
  }

  const shapeMatch = /^(?:array|non-empty-array)\{([\s\S]+)\}$/.exec(clean);
  if (shapeMatch) {
    const fields = splitTopLevelCommas(shapeMatch[1]);
    const litKey = keyExpr
      ? /^['"]([^'"]+)['"]$/.exec(keyExpr.trim())?.[1] ?? keyExpr.trim()
      : null;

    let nextIdx = 0;
    let unsealedValue: string | null = null;
    const allValueTypes: string[] = [];

    for (const field of fields) {
      if (field.startsWith('...')) {
        const unsealed = /^\.\.\.<([\s\S]+)>$/.exec(field);
        if (unsealed) {
          const uArgs = splitTopLevelCommas(unsealed[1]);
          unsealedValue = uArgs.length >= 2 ? uArgs[1] : uArgs[0] || null;
        }
        continue;
      }

      const fm = /^['"]?([a-zA-Z0-9_-]+)['"]?\??\s*:(?!:)\s*([\s\S]+)$/.exec(field);
      let fieldKey: string;
      let fieldVal: string;
      if (fm) {
        fieldKey = fm[1];
        fieldVal = fm[2].trim();
        if (/^\d+$/.test(fieldKey)) {
          nextIdx = Math.max(nextIdx, Number(fieldKey) + 1);
        }
      } else {
        fieldKey = String(nextIdx++);
        fieldVal = field.trim();
      }

      if (litKey !== null && fieldKey === litKey) {
        return fieldVal;
      }
      if (fieldVal && !allValueTypes.includes(fieldVal)) {
        allValueTypes.push(fieldVal);
      }
    }

    if (litKey !== null) {
      return unsealedValue;
    }
    if (allValueTypes.length === 1) {
      return allValueTypes[0];
    }
    return unsealedValue;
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

export function unwrapArrayKeyType(typeExpr: string): string | null {
  const clean = stripNullable(typeExpr);
  if (!clean) return null;
  if (clean.endsWith('[]')) return 'int';

  const { base, args } = parseGenericTypeExpr(clean);
  const lb = base.toLowerCase();
  if (lb === 'list' || lb === 'non-empty-list') return 'int';
  if (
    (lb === 'array' ||
      lb === 'non-empty-array' ||
      lb === 'iterable' ||
      lb === 'traversable' ||
      lb === 'iterator' ||
      lb === 'generator') &&
    args.length >= 2
  ) {
    return args[0];
  }
  return null;
}

export function matchTemplatePattern(
  pattern: string,
  actualType: string,
  templateSet: Set<string>,
  bindings: Map<string, string>
): void {
  const cleanPat = stripNullable(pattern);
  const cleanAct = stripNullable(actualType);
  if (!cleanPat || !cleanAct) return;

  if (templateSet.has(cleanPat)) {
    if (!bindings.has(cleanPat)) {
      bindings.set(cleanPat, cleanAct);
    }
    return;
  }

  if (cleanPat.endsWith('[]')) {
    const elem = unwrapArrayElementType(cleanAct);
    if (elem) {
      matchTemplatePattern(cleanPat.slice(0, -2), elem, templateSet, bindings);
    }
    return;
  }

  const pCall = parseCallableTypeExpr(cleanPat);
  const aCall = parseCallableTypeExpr(cleanAct);
  if (pCall && aCall) {
    for (let i = 0; i < pCall.params.length && i < aCall.params.length; i++) {
      matchTemplatePattern(pCall.params[i].type, aCall.params[i].type, templateSet, bindings);
    }
    if (pCall.returnType && aCall.returnType) {
      matchTemplatePattern(pCall.returnType, aCall.returnType, templateSet, bindings);
    }
    return;
  }

  const p = parseGenericTypeExpr(cleanPat);
  const a = parseGenericTypeExpr(cleanAct);
  if (p.args.length === 0) return;

  const pl = p.base.toLowerCase();
  const al = a.base.toLowerCase();

  if (
    (pl === 'array' || pl === 'non-empty-array') &&
    p.args.length === 2 &&
    (al === 'list' || al === 'non-empty-list') &&
    a.args.length === 1
  ) {
    matchTemplatePattern(p.args[0], 'int', templateSet, bindings);
    matchTemplatePattern(p.args[1], a.args[0], templateSet, bindings);
    return;
  }

  if (
    (pl === 'list' || pl === 'non-empty-list' || pl === 'iterable' || pl === 'traversable' || pl === 'iterator') &&
    p.args.length === 1 &&
    (al === 'array' || al === 'non-empty-array') &&
    a.args.length === 2
  ) {
    matchTemplatePattern(p.args[0], a.args[1], templateSet, bindings);
    return;
  }

  const pShort = (p.base.split('\\').pop() || p.base).toLowerCase();
  const aShort = (a.base.split('\\').pop() || a.base).toLowerCase();
  if (pl === al || pShort === aShort) {
    for (let i = 0; i < p.args.length && i < a.args.length; i++) {
      matchTemplatePattern(p.args[i], a.args[i], templateSet, bindings);
    }
  }
}

export function buildSpecializedType(
  baseCls: string,
  templateParams: string[],
  bindings: Map<string, string>
): string | null {
  if (templateParams.length === 0 || bindings.size === 0) return null;
  let lastBoundIdx = -1;
  for (let i = 0; i < templateParams.length; i++) {
    if (bindings.has(templateParams[i])) {
      lastBoundIdx = i;
    }
  }
  if (lastBoundIdx < 0) return null;
  const args: string[] = [];
  for (let i = 0; i <= lastBoundIdx; i++) {
    args.push(bindings.get(templateParams[i]) || 'mixed');
  }
  return `${baseCls}<${args.join(', ')}>`;
}

export function extractInlineVarType(
  line: string
): { typeExpr: string; varName: string | null } | null {
  const tagMatch = /@(?:phpstan-|psalm-)?var\s+([\s\S]+)/.exec(line);
  if (!tagMatch) return null;
  const body = tagMatch[1].replace(/\*\/\s*$/, '').trim();
  if (!body) return null;

  // Support reverse legacy syntax: @var $foo Type
  const reverseVar = /^\$([a-zA-Z_][a-zA-Z0-9_]*)\s+([\s\S]+)/.exec(body);
  if (reverseVar && reverseVar[1] !== 'this') {
    const { typeExpr } = extractLeadingTypeExpr(reverseVar[2]);
    return typeExpr ? { typeExpr, varName: `$${reverseVar[1]}` } : null;
  }

  const { typeExpr, rest } = extractLeadingTypeExpr(body);
  if (!typeExpr) return null;

  const vm = /^\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(rest);
  return {
    typeExpr,
    varName: vm ? `$${vm[1]}` : null,
  };
}

export function extractParamDocTag(
  line: string
): { prio: number; typeExpr: string; paramName: string } | null {
  const tagMatch = /@((?:phpstan-|psalm-)?)param\s+([\s\S]+)/.exec(line);
  if (!tagMatch) return null;

  const prio = tagMatch[1] === 'phpstan-' ? 3 : tagMatch[1] === 'psalm-' ? 2 : 1;
  const body = tagMatch[2].replace(/\*\/\s*$/, '').trim();
  const { typeExpr, rest } = extractLeadingTypeExpr(body);
  if (!typeExpr) return null;

  const vm = /^(?:(?:\.\.\.|&)\s*)*\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(rest);
  if (!vm) return null;

  const cleanType = typeExpr
    .replace(/\.\.\.\s*$/, '')
    .replace(/&\s*$/, '')
    .trim();

  if (!cleanType) return null;
  return { prio, typeExpr: cleanType, paramName: vm[1] };
}

export function parseMagicPropertyLine(line: string): ParsedMagicProperty | null {
  const tagMatch = /@(?:phpstan-|psalm-)?property(?:-(read|write))?\s+(.+)/.exec(line);
  if (!tagMatch) return null;

  const access = (tagMatch[1] as 'read' | 'write' | undefined) || 'property';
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

export function parseMagicMethodLine(line: string): ParsedMagicMethod | null {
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
  let methodMatch: { name: string; nameStart: number; openParen: number } | null = null;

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
          methodMatch = {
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

  if (!methodMatch) return null;

  let closeParen = -1;
  let pDepth = 0;
  for (let i = methodMatch.openParen; i < body.length; i++) {
    if (body[i] === '(') pDepth++;
    else if (body[i] === ')') {
      pDepth--;
      if (pDepth === 0) {
        closeParen = i;
        break;
      }
    }
  }

  const returnType = body.slice(0, methodMatch.nameStart).trim() || 'mixed';
  const params =
    closeParen !== -1 ? body.slice(methodMatch.openParen + 1, closeParen).trim() : '';

  return {
    name: methodMatch.name,
    isStatic,
    returnType,
    params,
    zeroArgs: params.length === 0,
  };
}

export function parseParamListStrings(
  rawParamStr: string
): Array<{ name: string; type: string | null }> {
  const result: Array<{ name: string; type: string | null }> = [];
  if (!rawParamStr.trim()) return result;

  for (const seg of splitTopLevelCommas(rawParamStr)) {
    const varMatch = /\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(seg);
    if (varMatch) {
      const typePart = seg
        .slice(0, varMatch.index)
        .replace(/&\s*$/, '')
        .replace(/\.\.\.\s*$/, '')
        .trim();
      result.push({
        name: varMatch[1],
        type: typePart || null,
      });
    }
  }
  return result;
}

export function formatMagicPropDetail(prop: ParsedMagicProperty, owner: string): string {
  const shortType = prop.type.length > 28 ? `${prop.type.slice(0, 25)}...` : prop.type;
  if (prop.access === 'read') return `read-only · ${shortType}`;
  if (prop.access === 'write') return `write-only · ${shortType}`;
  return `${shortType} · ${owner}`;
}

export function formatMagicMethodDetail(method: ParsedMagicMethod): string {
  const shortParams =
    method.params.length > 26 ? `${method.params.slice(0, 23)}...` : method.params;
  const shortRet =
    method.returnType.length > 20 ? `${method.returnType.slice(0, 17)}...` : method.returnType;
  return `(${shortParams}): ${shortRet}`;
}

export function stripLineNonCode(line: string, blockState: { inBlock: boolean }): string {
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
      const start = i + 1;
      i++;
      while (i < line.length) {
        if (line[i] === '\\') {
          i += 2;
          continue;
        }
        if (line[i] === quote) break;
        i++;
      }
      const inner = line.slice(start, i);
      const beforeTrim = out.trimEnd();
      const afterTrim = line.slice(i + 1).trimStart();
      if (
        /^[a-zA-Z0-9_-]{1,40}$/.test(inner) &&
        ((beforeTrim.endsWith('[') && afterTrim.startsWith(']')) ||
          afterTrim.startsWith('=>'))
      ) {
        out += `'${inner}'`;
      } else {
        out += "''";
      }
      continue;
    }

    out += ch;
  }
  return out;
}

export interface ShapeField {
  key: string;
  optional: boolean;
  type: string;
  isNumericKey: boolean;
}

export function extractShapeFields(
  typeExpr: string,
  kindFilter?: 'array' | 'object'
): ShapeField[] {
  const clean = stripNullable(typeExpr);
  if (!clean) return [];

  const unionBranches = splitTopLevelChar(clean, '|');
  if (unionBranches.length > 1) {
    const merged = new Map<string, { field: ShapeField; count: number; types: string[] }>();
    let shapeBranchCount = 0;

    for (const branch of unionBranches) {
      const bFields = extractShapeFields(branch, kindFilter);
      if (bFields.length === 0) continue;
      shapeBranchCount++;
      for (const f of bFields) {
        const cur = merged.get(f.key);
        if (!cur) {
          merged.set(f.key, { field: { ...f }, count: 1, types: [f.type] });
        } else {
          cur.count++;
          if (f.optional) cur.field.optional = true;
          if (!cur.types.includes(f.type)) cur.types.push(f.type);
        }
      }
    }

    if (shapeBranchCount === 0) return [];
    const out: ShapeField[] = [];
    for (const entry of merged.values()) {
      out.push({
        ...entry.field,
        optional: entry.field.optional || entry.count < shapeBranchCount,
        type: entry.types.join('|'),
      });
    }
    return out;
  }

  const shapeMatch = /^(array|non-empty-array|object|stdClass)\{([\s\S]+)\}$/.exec(clean);
  if (!shapeMatch) return [];

  const isObjectShape = shapeMatch[1] === 'object' || shapeMatch[1] === 'stdClass';
  if (kindFilter === 'array' && isObjectShape) return [];
  if (kindFilter === 'object' && !isObjectShape) return [];

  const fields = splitTopLevelCommas(shapeMatch[2]);
  const result: ShapeField[] = [];
  let nextIdx = 0;

  for (const field of fields) {
    const trimmed = field.trim();
    if (!trimmed || trimmed.startsWith('...')) continue;

    const fm = /^(['"]?)([a-zA-Z0-9_-]+)\1(\??)\s*:(?!:)\s*([\s\S]+)$/.exec(trimmed);
    if (fm) {
      const key = fm[2];
      const optional = fm[3] === '?';
      const type = fm[4].trim();
      const isNumericKey = /^\d+$/.test(key);
      if (isNumericKey) nextIdx = Math.max(nextIdx, Number(key) + 1);
      result.push({ key, optional, type, isNumericKey });
    } else if (!isObjectShape) {
      result.push({
        key: String(nextIdx++),
        optional: false,
        type: trimmed,
        isNumericKey: true,
      });
    }
  }

  return result;
}

export function mergeShapeTypes(branches: string[], kind: 'array' | 'object'): string | null {
  const combined = new Map<string, ShapeField>();
  let anyShape = false;

  for (const b of branches) {
    const fields = extractShapeFields(b, kind);
    if (fields.length === 0) return null;
    anyShape = true;
    for (const f of fields) {
      const existing = combined.get(f.key);
      if (!existing) {
        combined.set(f.key, { ...f });
      } else {
        existing.optional = existing.optional && f.optional;
        if (existing.type !== f.type) {
          existing.type = `${existing.type}&${f.type}`;
        }
      }
    }
  }

  if (!anyShape || combined.size === 0) return null;
  const rendered = Array.from(combined.values()).map(
    (f) => `${f.key}${f.optional ? '?' : ''}: ${f.type}`
  );
  return `${kind}{${rendered.join(', ')}}`;
}

export function extractStringLiterals(typeExpr: string): string[] {
  const clean = stripNullable(typeExpr);
  if (!clean) return [];
  const branches = splitTopLevelChar(clean, '|');
  const literals: string[] = [];

  for (const branch of branches) {
    const m = /^(['"])([^'"]*)\1$/.exec(branch.trim());
    if (m && !literals.includes(m[2])) {
      literals.push(m[2]);
    }
  }
  return literals;
}

export interface ParsedCallableType {
  kind: string;
  params: Array<{ name: string | null; type: string }>;
  returnType: string | null;
}

export function parseCallableTypeExpr(typeExpr: string): ParsedCallableType | null {
  const clean = stripNullable(typeExpr);
  if (!clean) return null;

  const head =
    /^(?:\\)?(callable|Closure|closure|pure-callable|pure-Closure|pure-closure|static-closure|static-Closure)\s*\(/.exec(
      clean
    );
  if (!head) return null;

  const openParen = head[0].length - 1;
  const closeParen = readBalancedGroup(clean, openParen, '(', ')');
  if (closeParen === -1) return null;

  const paramsInner = clean.slice(openParen + 1, closeParen).trim();
  const params: Array<{ name: string | null; type: string }> = [];

  if (paramsInner) {
    for (const seg of splitTopLevelCommas(paramsInner)) {
      const { typeExpr: pType, rest } = extractLeadingTypeExpr(seg);
      const cleanPType = pType
        .replace(/\.\.\.\s*$/, '')
        .replace(/&\s*$/, '')
        .trim();
      const vm = /^(?:(?:\.\.\.|&)\s*)*\$([a-zA-Z_][a-zA-Z0-9_]*)/.exec(rest);
      params.push({
        name: vm ? vm[1] : null,
        type: cleanPType || 'mixed',
      });
    }
  }

  let returnType: string | null = null;
  const afterParen = clean.slice(closeParen + 1).trim();
  if (afterParen.startsWith(':')) {
    let rawRet = afterParen.slice(1).trim();
    if (rawRet.startsWith('(') && readBalancedGroup(rawRet, 0, '(', ')') === rawRet.length - 1) {
      rawRet = rawRet.slice(1, -1).trim();
    }
    if (rawRet) returnType = rawRet;
  }

  return { kind: head[1], params, returnType };
}

export interface ParsedTypeAliasDecl {
  name: string;
  templateParams: string[];
  templateDecls: string[];
  templateDefaults: Record<string, string>;
  typeExpr: string;
}

export function parseTypeAliasDecl(body: string): ParsedTypeAliasDecl | null {
  const trimmed = body.trim();
  const nameMatch = /^([A-Za-z_][A-Za-z0-9_]*)([\s\S]*)$/.exec(trimmed);
  if (!nameMatch) return null;

  const name = nameMatch[1];
  let rest = nameMatch[2].trimStart();
  const templateParams: string[] = [];
  const templateDecls: string[] = [];
  const templateDefaults: Record<string, string> = {};

  if (rest.startsWith('<')) {
    const closeIdx = readBalancedGroup(rest, 0, '<', '>');
    if (closeIdx !== -1) {
      const inner = rest.slice(1, closeIdx).trim();
      for (const part of splitTopLevelCommas(inner)) {
        const cleanPart = part.trim();
        const pm = /^([A-Za-z_][A-Za-z0-9_]*)(?:\s+of\s+([\s\S]+?))?(?:\s*=\s*([\s\S]+))?$/.exec(
          cleanPart
        );
        if (pm) {
          templateParams.push(pm[1]);
          templateDecls.push(cleanPart);
          if (pm[3] && pm[3].trim()) {
            templateDefaults[pm[1]] = pm[3].trim();
          }
        }
      }
      rest = rest.slice(closeIdx + 1).trimStart();
    }
  }

  if (rest.startsWith('=')) {
    rest = rest.slice(1).trimStart();
  }

  const { typeExpr } = extractLeadingTypeExpr(rest);
  return {
    name,
    templateParams,
    templateDecls,
    templateDefaults,
    typeExpr,
  };
}

export interface ParsedTypeAliasImport {
  importedAlias: string;
  localName: string;
  fromKind: 'class' | 'function' | 'method';
  fromTarget: string;
  fromMethod?: string;
}

export function parseTypeAliasImport(body: string): ParsedTypeAliasImport | null {
  const clean = body.replace(/\s+/g, ' ').trim();
  const head = /^([A-Za-z_][A-Za-z0-9_]*)\s+from\s+([\s\S]+)$/.exec(clean);
  if (!head) return null;

  const importedAlias = head[1];
  const tail = head[2].trim();

  const fnMatch =
    /^function\s+(\\?[A-Za-z_][A-Za-z0-9_\\]*)(?:\s*\(\s*\))?(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?/.exec(
      tail
    );
  if (fnMatch) {
    return {
      importedAlias,
      localName: fnMatch[2] || importedAlias,
      fromKind: 'function',
      fromTarget: fnMatch[1],
    };
  }

  const methodMatch =
    /^(\\?[A-Za-z_][A-Za-z0-9_\\]*)::([A-Za-z_][A-Za-z0-9_]*)(?:\s*\(\s*\))?(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?/.exec(
      tail
    );
  if (methodMatch) {
    return {
      importedAlias,
      localName: methodMatch[3] || importedAlias,
      fromKind: 'method',
      fromTarget: methodMatch[1],
      fromMethod: methodMatch[2],
    };
  }

  const clsMatch =
    /^(\\?[A-Za-z_][A-Za-z0-9_\\]*)(?:\s+as\s+([A-Za-z_][A-Za-z0-9_]*))?/.exec(tail);
  if (clsMatch) {
    return {
      importedAlias,
      localName: clsMatch[2] || importedAlias,
      fromKind: 'class',
      fromTarget: clsMatch[1],
    };
  }

  return null;
}
