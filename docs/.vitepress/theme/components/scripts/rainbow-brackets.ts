import { ViewPlugin, Decoration, type DecorationSet, EditorView, type ViewUpdate } from '@codemirror/view';
import { RangeSetBuilder } from '@codemirror/state';

interface BracketFrame {
  expected: string;
  level: number;
}

const BRACKET_DECOS = [
  Decoration.mark({ class: 'cm-rainbow-bracket-0' }),
  Decoration.mark({ class: 'cm-rainbow-bracket-1' }),
  Decoration.mark({ class: 'cm-rainbow-bracket-2' }),
  Decoration.mark({ class: 'cm-rainbow-bracket-3' }),
];

const UNMATCHED_DECO = Decoration.mark({ class: 'cm-rainbow-bracket-unmatched' });

const CLOSERS: Record<string, string> = {
  '(': ')',
  '{': '}',
  '[': ']',
  '<': '>',
};

function handleOpener(
  ch: string,
  pos: number,
  stack: BracketFrame[],
  builder: RangeSetBuilder<Decoration>
): void {
  const level = stack.length % BRACKET_DECOS.length;
  stack.push({ expected: CLOSERS[ch], level });
  builder.add(pos, pos + 1, BRACKET_DECOS[level]);
}

function handleCloser(
  ch: string,
  pos: number,
  stack: BracketFrame[],
  builder: RangeSetBuilder<Decoration>
): void {
  if (stack.length > 0 && stack[stack.length - 1].expected === ch) {
    const frame = stack.pop()!;
    builder.add(pos, pos + 1, BRACKET_DECOS[frame.level]);
    return;
  }

  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].expected === ch) {
      const frame = stack[i];
      stack.length = i;
      builder.add(pos, pos + 1, BRACKET_DECOS[frame.level]);
      return;
    }
  }

  builder.add(pos, pos + 1, UNMATCHED_DECO);
}

function buildRainbowDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = view.state.doc.toString();
  const len = text.length;

  const codeStack: BracketFrame[] = [];
  const docStack: BracketFrame[] = [];

  let mode: 'code' | 'single' | 'double' | 'lineComment' | 'blockComment' | 'docblock' | 'heredoc' = 'code';
  let heredocTag = '';
  let inDocTagZone = false;
  let docStringQuote: string | null = null;

  for (let i = 0; i < len; i++) {
    const ch = text[i];
    const next = text[i + 1] || '';

    if (mode === 'heredoc') {
      if (ch === '\n') {
        let lineEnd = text.indexOf('\n', i + 1);
        if (lineEnd === -1) lineEnd = len;
        const lineTrim = text.slice(i + 1, lineEnd).trim();
        if (
          lineTrim === heredocTag ||
          lineTrim === `${heredocTag};` ||
          lineTrim === `${heredocTag},`
        ) {
          i = lineEnd - 1;
          mode = 'code';
          heredocTag = '';
        }
      }
      continue;
    }

    if (mode === 'single') {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        mode = 'code';
      }
      continue;
    }

    if (mode === 'double') {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        mode = 'code';
      }
      continue;
    }

    if (mode === 'lineComment') {
      if (ch === '\n') {
        mode = 'code';
      }
      continue;
    }

    if (mode === 'blockComment') {
      if (ch === '*' && next === '/') {
        mode = 'code';
        i++;
      }
      continue;
    }

    if (mode === 'docblock') {
      if (docStringQuote !== null) {
        if (ch === '\\') {
          i++;
        } else if (ch === docStringQuote) {
          docStringQuote = null;
        } else if (ch === '\n') {
          docStringQuote = null;
        }
        continue;
      }

      if (ch === '*' && next === '/') {
        mode = 'code';
        inDocTagZone = false;
        docStack.length = 0;
        i++;
        continue;
      }

      if (ch === '\n') {
        if (docStack.length === 0) {
          let lineEnd = text.indexOf('\n', i + 1);
          if (lineEnd === -1) lineEnd = len;
          const nextLine = text.slice(i + 1, lineEnd);
          inDocTagZone = /^\s*\*?\s*[|&]/.test(nextLine);
        }
        continue;
      }

      if (ch === '@' && /[a-zA-Z]/.test(next)) {
        inDocTagZone = true;
        continue;
      }

      if (!inDocTagZone && docStack.length === 0) {
        continue;
      }

      if (ch === "'" || ch === '"') {
        docStringQuote = ch;
        continue;
      }

      const prev = i > 0 ? text[i - 1] : '';

      if (ch === '(' || ch === '{' || ch === '[') {
        handleOpener(ch, i, docStack, builder);
      } else if (ch === ')' || ch === '}' || ch === ']') {
        handleCloser(ch, i, docStack, builder);
      } else if (ch === '<' && next !== '=' && next !== '>') {
        handleOpener(ch, i, docStack, builder);
      } else if (ch === '>' && prev !== '-' && prev !== '=' && prev !== '<') {
        handleCloser(ch, i, docStack, builder);
      }
      continue;
    }

    if (ch === "'") {
      mode = 'single';
      continue;
    }

    if (ch === '"') {
      mode = 'double';
      continue;
    }

    if (ch === '/' && next === '/') {
      mode = 'lineComment';
      i++;
      continue;
    }

    if (ch === '#' && next !== '[') {
      mode = 'lineComment';
      continue;
    }

    if (ch === '/' && next === '*') {
      if (text[i + 2] === '*' && text[i + 3] !== '/') {
        mode = 'docblock';
        inDocTagZone = false;
        docStringQuote = null;
        docStack.length = 0;
        i += 2;
      } else {
        mode = 'blockComment';
        i++;
      }
      continue;
    }

    if (ch === '<' && next === '<' && text[i + 2] === '<') {
      const rest = text.slice(i + 3);
      const hm = /^[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[ \t]*\r?\n/.exec(rest);
      if (hm) {
        heredocTag = hm[2];
        mode = 'heredoc';
        i += 3 + hm[0].length - 1;
        continue;
      }
    }

    if (ch === '(' || ch === '{' || ch === '[') {
      handleOpener(ch, i, codeStack, builder);
    } else if (ch === ')' || ch === '}' || ch === ']') {
      handleCloser(ch, i, codeStack, builder);
    }
  }

  return builder.finish();
}

export const rainbowBrackets = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildRainbowDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged) {
        this.decorations = buildRainbowDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);
