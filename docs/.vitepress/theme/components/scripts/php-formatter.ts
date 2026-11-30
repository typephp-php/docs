interface OpenFrame {
  closer: string;
  delta: number;
}

const INDENT = '    ';

function closingFor(opener: string): string {
  if (opener === '{') return '}';
  if (opener === '[') return ']';
  return ')';
}

function getStackIndent(stack: OpenFrame[]): number {
  let total = 0;
  for (const frame of stack) {
    total += frame.delta;
  }
  return total;
}

function extractLineCodeDelimiters(
  line: string,
  state: { inSingle: boolean; inDouble: boolean; inBlockComment: boolean }
): { leadingClosers: string[]; netOpeners: string[]; trailingClosers: string[] } {
  const tokens: string[] = [];

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (state.inBlockComment) {
      if (ch === '*' && next === '/') {
        state.inBlockComment = false;
        i++;
      }
      continue;
    }

    if (state.inSingle) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === "'") {
        state.inSingle = false;
      }
      continue;
    }

    if (state.inDouble) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') {
        state.inDouble = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') break;
    if (ch === '#' && next !== '[') break;

    if (ch === '/' && next === '*') {
      state.inBlockComment = true;
      i++;
      continue;
    }

    if (ch === "'") {
      state.inSingle = true;
      continue;
    }

    if (ch === '"') {
      state.inDouble = true;
      continue;
    }

    if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === '(' || ch === ')') {
      tokens.push(ch);
    }
  }

  const leadingClosers: string[] = [];
  let idx = 0;
  while (idx < tokens.length && (tokens[idx] === '}' || tokens[idx] === ']' || tokens[idx] === ')')) {
    leadingClosers.push(tokens[idx]);
    idx++;
  }

  const netOpeners: string[] = [];
  const trailingClosers: string[] = [];
  for (; idx < tokens.length; idx++) {
    const t = tokens[idx];
    if (t === '{' || t === '[' || t === '(') {
      netOpeners.push(t);
    } else if (netOpeners.length > 0 && closingFor(netOpeners[netOpeners.length - 1]) === t) {
      netOpeners.pop();
    } else {
      trailingClosers.push(t);
    }
  }

  return { leadingClosers, netOpeners, trailingClosers };
}

function popMatchingCloser(stack: OpenFrame[], closer: string): void {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].closer === closer) {
      stack.splice(i, 1);
      return;
    }
  }
}

export function formatPhpCode(source: string): string {
  const normalized = source.replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');
  const out: string[] = [];

  const stack: OpenFrame[] = [];
  const lexState = { inSingle: false, inDouble: false, inBlockComment: false };

  let heredocEnd: string | null = null;
  let inDocblock = false;
  let docBaseIndent = '';
  let docShapeDepth = 0;
  let blankStreak = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    const trimmed = rawLine.trim();

    if (heredocEnd !== null) {
      out.push(rawLine.trimEnd());
      if (trimmed === heredocEnd || trimmed === `${heredocEnd};` || trimmed === `${heredocEnd},`) {
        heredocEnd = null;
      }
      blankStreak = 0;
      continue;
    }

    if (lexState.inSingle || lexState.inDouble) {
      out.push(rawLine.trimEnd());
      extractLineCodeDelimiters(rawLine, lexState);
      blankStreak = 0;
      continue;
    }

    if (inDocblock) {
      if (trimmed === '*/' || trimmed.startsWith('*/')) {
        out.push(`${docBaseIndent} ${trimmed}`);
        inDocblock = false;
        docShapeDepth = 0;
        blankStreak = 0;
        continue;
      }

      const strippedStar = trimmed.startsWith('*')
        ? trimmed.slice(1).trim()
        : trimmed;

      if (strippedStar === '') {
        out.push(`${docBaseIndent} *`);
        blankStreak = 0;
        continue;
      }

      if (strippedStar.startsWith('}')) {
        docShapeDepth = Math.max(0, docShapeDepth - 1);
      }

      const isPipeContinuation =
        docShapeDepth === 0 &&
        (strippedStar.startsWith('|') || strippedStar.startsWith('&'));

      const innerPad = isPipeContinuation
        ? INDENT
        : INDENT.repeat(docShapeDepth);

      out.push(`${docBaseIndent} * ${innerPad}${strippedStar}`);

      let opens = 0;
      let closes = 0;
      let startScan = strippedStar.startsWith('}') ? 1 : 0;
      for (let c = startScan; c < strippedStar.length; c++) {
        if (strippedStar[c] === '{') opens++;
        else if (strippedStar[c] === '}') closes++;
      }
      docShapeDepth = Math.max(0, docShapeDepth + opens - closes);

      if (trimmed.endsWith('*/')) {
        inDocblock = false;
        docShapeDepth = 0;
      }
      blankStreak = 0;
      continue;
    }

    if (trimmed === '') {
      blankStreak++;
      if (blankStreak <= 1 && out.length > 0) {
        out.push('');
      }
      continue;
    }

    blankStreak = 0;

    if (trimmed.startsWith('/**')) {
      const level = getStackIndent(stack);
      docBaseIndent = INDENT.repeat(level);
      out.push(`${docBaseIndent}${trimmed}`);
      if (!trimmed.includes('*/')) {
        inDocblock = true;
        docShapeDepth = 0;
      }
      continue;
    }

    if (lexState.inBlockComment) {
      const level = getStackIndent(stack);
      const base = INDENT.repeat(level);
      if (trimmed.startsWith('*')) {
        out.push(`${base} ${trimmed}`);
      } else {
        out.push(`${base}${trimmed}`);
      }
      extractLineCodeDelimiters(rawLine, lexState);
      continue;
    }

    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) {
      const level = getStackIndent(stack);
      out.push(`${INDENT.repeat(level)}${trimmed}`);
      lexState.inBlockComment = true;
      continue;
    }

    const { leadingClosers, netOpeners, trailingClosers } = extractLineCodeDelimiters(trimmed, lexState);

    for (const closer of leadingClosers) {
      popMatchingCloser(stack, closer);
    }

    let lineLevel = getStackIndent(stack);

    const isChainedLine =
      trimmed.startsWith('->') ||
      trimmed.startsWith('?->') ||
      trimmed.startsWith('|>');

    if (isChainedLine) {
      lineLevel += 1;
    }

    if (trimmed === '<?php' || trimmed === '?>') {
      lineLevel = 0;
    }

    out.push(`${INDENT.repeat(Math.max(0, lineLevel))}${trimmed}`);

    for (const closer of trailingClosers) {
      popMatchingCloser(stack, closer);
    }

    for (let o = 0; o < netOpeners.length; o++) {
      stack.push({
        closer: closingFor(netOpeners[o]),
        delta: o === netOpeners.length - 1 ? 1 : 0,
      });
    }

    const heredocMatch = /<<<\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?\s*$/.exec(trimmed);
    if (heredocMatch) {
      heredocEnd = heredocMatch[1];
    }
  }

  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }

  return out.join('\n') + '\n';
}
