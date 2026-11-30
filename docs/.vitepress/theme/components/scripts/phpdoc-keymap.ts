import { EditorView, keymap } from '@codemirror/view';
import { Prec, Text } from '@codemirror/state';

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

  return false;
}

export const phpdocKeymap = Prec.high(
  keymap.of([
    {
      key: 'Enter',
      run: handlePhpdocEnter,
    },
  ])
);
