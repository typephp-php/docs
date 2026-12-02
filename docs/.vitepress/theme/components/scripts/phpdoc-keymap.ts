import { EditorView, keymap } from '@codemirror/view';
import { Prec, Text, type Extension } from '@codemirror/state';
import { indentService } from '@codemirror/language';

const INDENT_UNIT = '    ';

interface BracketFrame {
  ch: '(' | '[' | '{';
  lineNumber: number;
  indent: string;
}

interface ScanResult {
  inNonCode: boolean;
  topFrame: BracketFrame | null;
}

function scanEnclosingDelimiter(doc: Text, pos: number): ScanResult {
  const startOffset = pos > 12000 ? doc.lineAt(pos - 12000).from : 0;
  const text = doc.sliceString(startOffset, pos);

  const stack: BracketFrame[] = [];
  let lineNumber = doc.lineAt(startOffset).number;
  let lineIndent = /^([ \t]*)/.exec(doc.line(lineNumber).text)?.[1] || '';

  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '\n') {
      lineNumber++;
      if (lineNumber <= doc.lines) {
        lineIndent = /^([ \t]*)/.exec(doc.line(lineNumber).text)?.[1] || '';
      }
      if (inLineComment) inLineComment = false;
      continue;
    }

    if (inLineComment) continue;

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (inSingle) {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === '#' && next !== '[') {
      inLineComment = true;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      continue;
    }

    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push({ ch, lineNumber, indent: lineIndent });
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const expected = ch === ')' ? '(' : ch === ']' ? '[' : '{';
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].ch === expected) {
          stack.splice(s);
          break;
        }
      }
    }
  }

  return {
    inNonCode: inSingle || inDouble || inLineComment || inBlockComment,
    topFrame: stack.length > 0 ? stack[stack.length - 1] : null,
  };
}

function isInsideBlockComment(doc: Text, lineNumber: number): boolean {
  for (let i = lineNumber - 1; i >= 1; i--) {
    const text = doc.line(i).text;
    const lastOpen = text.lastIndexOf('/*');
    const lastClose = text.lastIndexOf('*/');

    if (lastOpen !== -1 || lastClose !== -1) {
      return lastOpen > lastClose;
    }
  }
  return false;
}

function hasMatchingCloseBelow(doc: Text, lineNumber: number): boolean {
  const maxScan = Math.min(doc.lines, lineNumber + 100);
  for (let i = lineNumber + 1; i <= maxScan; i++) {
    const text = doc.line(i).text;
    const trimmed = text.trim();
    const firstOpen = text.indexOf('/*');
    const firstClose = text.indexOf('*/');

    if (firstClose !== -1 && (firstOpen === -1 || firstClose < firstOpen)) {
      return true;
    }

    if (firstOpen !== -1) {
      return false;
    }

    if (trimmed !== '' && !trimmed.startsWith('*')) {
      return false;
    }
  }
  return false;
}

function hasBalancedParens(text: string): boolean {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth--;
  }
  return depth === 0;
}

function isPsr12DeclarationHeader(beforeCursor: string): string | null {
  const trimmed = beforeCursor.trim();
  if (!trimmed || trimmed.endsWith('{') || trimmed.endsWith(';') || trimmed.endsWith(',')) {
    return null;
  }

  const classLike =
    /^([ \t]*)(?:(?:abstract|final|readonly)\s+)*(?:class|interface|trait|enum)\b/.exec(
      beforeCursor
    );
  if (classLike && hasBalancedParens(beforeCursor)) {
    return classLike[1];
  }

  const fnLike =
    /^([ \t]*)(?:(?:public|protected|private|static|final|abstract)\s+)*function\b/.exec(
      beforeCursor
    );
  if (
    fnLike &&
    beforeCursor.includes('(') &&
    beforeCursor.includes(')') &&
    hasBalancedParens(beforeCursor)
  ) {
    return fnLike[1];
  }

  const closingSignature = /^([ \t]*)\)(?:\s*:\s*[^;{]+)?[ \t]*$/.exec(beforeCursor);
  if (closingSignature) {
    return closingSignature[1];
  }

  return null;
}

function matchingCloserFor(opener: string): string {
  if (opener === '{') return '}';
  if (opener === '[') return ']';
  return ')';
}

function handlePhpdocEnter(view: EditorView): boolean {
  const { state } = view;
  if (state.selection.ranges.length !== 1) {
    return false;
  }

  const { from, to } = state.selection.main;
  const startLine = state.doc.lineAt(from);
  const endLine = state.doc.lineAt(to);

  if (startLine.number !== endLine.number) {
    return false;
  }

  const beforeCursor = startLine.text.slice(0, from - startLine.from);
  const afterCursor = startLine.text.slice(to - startLine.from);
  const baseIndent = /^([ \t]*)/.exec(beforeCursor)?.[1] || '';

  const openMatch = /^([ \t]*)\/\*\*/.exec(beforeCursor);
  if (openMatch && !beforeCursor.includes('*/')) {
    const indent = openMatch[1];
    const middlePrefix = `\n${indent} * `;
    const trimmedAfter = afterCursor.trim();

    if (trimmedAfter.endsWith('*/')) {
      const innerText = trimmedAfter.slice(0, -2).trim();
      const insert = `${middlePrefix}${innerText}\n${indent} */`;
      view.dispatch({
        changes: { from, to: startLine.to, insert },
        selection: { anchor: from + middlePrefix.length },
        scrollIntoView: true,
      });
      return true;
    }

    if (hasMatchingCloseBelow(state.doc, startLine.number)) {
      view.dispatch({
        changes: { from, to, insert: middlePrefix },
        selection: { anchor: from + middlePrefix.length },
        scrollIntoView: true,
      });
      return true;
    }

    const insert = `${middlePrefix}\n${indent} */`;
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + middlePrefix.length },
      scrollIntoView: true,
    });
    return true;
  }

  const closeMatch = /^([ \t]*)\*\/[ \t]*$/.exec(beforeCursor);
  if (closeMatch && afterCursor.trim() === '') {
    const rawIndent = closeMatch[1];
    const outerIndent = rawIndent.endsWith(' ') ? rawIndent.slice(0, -1) : rawIndent;
    const insert = `\n${outerIndent}`;
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
    });
    return true;
  }

  const starMatch = /^([ \t]*)\*([ \t]*)/.exec(beforeCursor);
  if (
    starMatch &&
    !beforeCursor.includes('*/') &&
    isInsideBlockComment(state.doc, startLine.number)
  ) {
    const starIndent = starMatch[1];
    const spacing = starMatch[2] || ' ';
    const nextLinePrefix = `\n${starIndent}*${spacing}`;

    if (afterCursor.trim() === '*/') {
      const insert = `${nextLinePrefix}\n${starIndent}*/`;
      view.dispatch({
        changes: { from, to: startLine.to, insert },
        selection: { anchor: from + nextLinePrefix.length },
        scrollIntoView: true,
      });
      return true;
    }

    const extraLeadingSpace = starMatch[2] === '' && afterCursor.startsWith(' ') ? 1 : 0;

    view.dispatch({
      changes: { from, to: to + extraLeadingSpace, insert: nextLinePrefix },
      selection: { anchor: from + nextLinePrefix.length },
      scrollIntoView: true,
    });
    return true;
  }

  if (afterCursor.trim() === '') {
    const headerIndent = isPsr12DeclarationHeader(beforeCursor);
    if (headerIndent !== null) {
      const insert = `\n${headerIndent}`;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        scrollIntoView: true,
      });
      return true;
    }
  }

  const scan = scanEnclosingDelimiter(state.doc, from);
  if (scan.inNonCode) {
    return false;
  }

  const trimmedBefore = beforeCursor.trimEnd();
  const trimmedAfter = afterCursor.trimStart();
  const lastCodeChar = trimmedBefore.slice(-1);

  if (
    (lastCodeChar === '{' || lastCodeChar === '[' || lastCodeChar === '(') &&
    trimmedAfter.startsWith(matchingCloserFor(lastCodeChar))
  ) {
    const innerLine = `\n${baseIndent}${INDENT_UNIT}`;
    const closeLine = `\n${baseIndent}`;
    const leadingSpacesAfter = afterCursor.length - trimmedAfter.length;
    view.dispatch({
      changes: { from, to: to + leadingSpacesAfter, insert: `${innerLine}${closeLine}` },
      selection: { anchor: from + innerLine.length },
      scrollIntoView: true,
    });
    return true;
  }

  if ((lastCodeChar === '[' || lastCodeChar === '(') && trimmedAfter === '') {
    const insert = `\n${baseIndent}${INDENT_UNIT}`;
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
    });
    return true;
  }

  if (scan.topFrame && (scan.topFrame.ch === '[' || scan.topFrame.ch === '(')) {
    const expectedCloser = matchingCloserFor(scan.topFrame.ch);
    const leadingSpacesAfter = afterCursor.length - trimmedAfter.length;

    if (trimmedAfter.startsWith(expectedCloser)) {
      const insert = `\n${scan.topFrame.indent}`;
      view.dispatch({
        changes: { from, to: to + leadingSpacesAfter, insert },
        selection: { anchor: from + insert.length },
        scrollIntoView: true,
      });
      return true;
    }

    const nextIndent =
      scan.topFrame.lineNumber === startLine.number
        ? `${scan.topFrame.indent}${INDENT_UNIT}`
        : baseIndent;

    const insert = `\n${nextIndent}`;
    view.dispatch({
      changes: { from, to: to + leadingSpacesAfter, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
    });
    return true;
  }

  return false;
}

const phpBracketIndentService = Prec.high(
  indentService.of((context, pos) => {
    const line = context.state.doc.lineAt(pos);
    const trimmed = line.text.trimStart();

    if (trimmed.startsWith(']') || trimmed.startsWith(')')) {
      const scan = scanEnclosingDelimiter(context.state.doc, line.from);
      if (
        !scan.inNonCode &&
        scan.topFrame &&
        ((trimmed.startsWith(']') && scan.topFrame.ch === '[') ||
          (trimmed.startsWith(')') && scan.topFrame.ch === '('))
      ) {
        return scan.topFrame.indent.length;
      }
    }

    return null;
  })
);

export const phpdocKeymap: Extension = [
  Prec.high(
    keymap.of([
      {
        key: 'Enter',
        run: handlePhpdocEnter,
      },
    ])
  ),
  phpBracketIndentService,
];