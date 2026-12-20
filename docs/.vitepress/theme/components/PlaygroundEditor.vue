<template>
  <div class="playground-editor-wrapper">
    <div v-if="readOnly" class="xray-floating-badge">
      {{ readOnlyBadge }}
    </div>
    <div ref="editorContainer" class="code-editor-element"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, Compartment, Prec } from '@codemirror/state';
import { linter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { php } from '@codemirror/lang-php';
import { oneDark } from './scripts/theme-one-dark';
import { oneLight } from './scripts/theme-one-light';
import { keymap, tooltips } from '@codemirror/view';
import { useData } from 'vitepress';
import { phpdocHighlighter } from './scripts/phpdoc-highlighter';
import { tphpFullHighlighter } from './scripts/tphp-highlighter';
import { phpdocKeymap } from './scripts/phpdoc-keymap';
import {
  buildImportChangeForLine,
  type TphpCompletionPayload,
  type WasmProjectSymbols,
} from './scripts/php-symbol-index';
import { createPhpdocAutocomplete } from './scripts/phpdoc-autocomplete';
import {
  createPhpdocGotoDefinition,
  flashLineEffect,
  type DefinitionTarget,
} from './scripts/phpdoc-goto-definition';
import { formatPhpCode } from './scripts/php-formatter';
import { indentUnit } from '@codemirror/language';

export interface EditorDiagnosticQuickFix {
  kind: 'import' | 'import-function';
  fqcn: string;
  shortName: string;
  line: number;
}

export interface EditorDiagnostic {
  from: number;
  to: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  source?: string;
  quickFix?: EditorDiagnosticQuickFix;
}

const props = withDefaults(defineProps<{
  modelValue: string;
  readOnly?: boolean;
  readOnlyBadge?: string;
  fontSize?: number;
  projectFiles?: Record<string, string>;
  activeFile?: string;
  diagnostics?: EditorDiagnostic[];
  wasmSymbols?: WasmProjectSymbols | null;
  tphpComplete?: (
    code: string,
    activeFile: string,
    files: Record<string, string>,
    line0: number,
    utf16Col: number
  ) => Promise<TphpCompletionPayload>;
}>(), {
  readOnly: false,
  readOnlyBadge: 'Zero Line-Drift Optimized Transform Code (Read-Only)',
  fontSize: 13.5,
  projectFiles: undefined,
  activeFile: undefined,
  diagnostics: () => [],
  wasmSymbols: null,
  tphpComplete: undefined,
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'run'): void;
  (e: 'save'): void;
  (e: 'navigate', target: DefinitionTarget): void;
}>();

const editorContainer = ref<HTMLDivElement | null>(null);
let view: EditorView | null = null;
let flashTimer: ReturnType<typeof setTimeout> | null = null;
const themeCompartment = new Compartment();
const readOnlyCompartment = new Compartment();
const languageCompartment = new Compartment();
const highlighterCompartment = new Compartment();
const isActiveTphp = () => Boolean(props.activeFile?.toLowerCase().endsWith('.tphp'));
const tphpLanguageSupport = EditorState.languageData.of(() => [
  { commentTokens: { line: '//', block: { open: '/*', close: '*/' } } },
]);
const { isDark } = useData();

const baseTheme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--playground-font-size, 13.5px)' },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--vp-font-family-mono)',
    fontVariantLigatures: 'none',
    fontFeatureSettings: '"liga" 0, "calt" 0',
    scrollbarWidth: 'thin',
    scrollbarColor: 'var(--vp-c-divider) transparent'
  },
  '.cm-phpdoc-tag, .cm-phpdoc-tag *': { color: '#c678dd !important', fontWeight: '700 !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-type, .cm-phpdoc-type *': { color: '#e5c07b !important', fontWeight: '600 !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-generic-bracket, .cm-phpdoc-generic-bracket *': { color: '#e06c75 !important', fontWeight: '700 !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-generic-type, .cm-phpdoc-generic-type *': { color: '#56b6c2 !important', fontStyle: 'italic !important', fontWeight: '600 !important' },
  '.cm-phpdoc-variance, .cm-phpdoc-variance *': { color: '#d19a66 !important', fontStyle: 'italic !important' },
  '.cm-phpdoc-var, .cm-phpdoc-var *': { color: '#cbd3dd !important', fontWeight: '500 !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-shape-key, .cm-phpdoc-shape-key *': { color: '#61afef !important', fontWeight: '600 !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-operator, .cm-phpdoc-operator *': { color: '#abb2bf !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-string, .cm-phpdoc-string *': { color: '#98c379 !important', fontStyle: 'normal !important' },
  '.cm-phpdoc-number, .cm-phpdoc-number *': { color: '#d19a66 !important', fontStyle: 'normal !important' },
  '.cm-php-class, .cm-php-class *': { color: '#e5c07b !important', fontWeight: '600 !important' },
  '.cm-php-method, .cm-php-method *': { color: '#61afef !important', fontStyle: 'normal !important' },
  '.cm-php-func, .cm-php-func *': { color: '#61afef !important' },
  '.cm-php-this, .cm-php-this *': { color: '#c678dd !important', fontStyle: 'italic !important', fontWeight: '600 !important' },
  '.cm-php-self-static, .cm-php-self-static *': { color: '#e5c07b !important', fontStyle: 'italic !important', fontWeight: '600 !important' },
  '.cm-php-property, .cm-php-property *': { color: '#cbd3dd !important', fontWeight: '500 !important' },
  '.cm-phpdoc-primitive, .cm-phpdoc-primitive *': { color: '#56b6c2 !important', fontWeight: '600 !important', fontStyle: 'normal !important' },
  '.cm-php-keyword, .cm-php-keyword *': { color: '#c678dd !important', fontWeight: '600 !important' },
  '.cm-php-comment, .cm-php-comment *': { color: '#5c6370 !important', fontStyle: 'italic !important' },
  '.cm-php-const, .cm-php-const *': { color: '#d19a66 !important', fontWeight: '600 !important' },
});

onMounted(() => {
  if (!editorContainer.value) return;

  const runKeymap = Prec.highest(
    keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          emit('run');
          return true;
        }
      },
      {
        key: 'Mod-s',
        run: () => {
          emit('save');
          return true;
        }
      }
    ])
  );

  const startState = EditorState.create({
    doc: props.modelValue,
    extensions: [
      runKeymap,
      phpdocKeymap,
      basicSetup,
      indentUnit.of('    '),
      tooltips({
        position: 'fixed',
        tooltipSpace() {
          return {
            top: 64,
            left: 8,
            right: window.innerWidth - 8,
            bottom: window.innerHeight - 8,
          };
        },
      }),
      linter(null),
      languageCompartment.of(isActiveTphp() ? tphpLanguageSupport : php()),
      highlighterCompartment.of(isActiveTphp() ? tphpFullHighlighter : phpdocHighlighter),
      createPhpdocAutocomplete(() => ({
        files: props.projectFiles,
        activeFile: props.activeFile,
        wasmSymbols: props.wasmSymbols,
        completeTphp: props.tphpComplete,
      })),
      createPhpdocGotoDefinition(
        () => ({
          files: props.projectFiles,
          activeFile: props.activeFile,
          wasmSymbols: props.wasmSymbols,
        }),
        handleGotoTarget
      ),
      baseTheme,
      themeCompartment.of(isDark.value ? oneDark : oneLight),
      readOnlyCompartment.of([
        EditorState.readOnly.of(props.readOnly),
        EditorView.editable.of(!props.readOnly),
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !props.readOnly) {
          emit('update:modelValue', update.state.doc.toString());
        }
      }),
    ]
  });

  view = new EditorView({
    state: startState,
    parent: editorContainer.value
  });

  if (props.diagnostics && props.diagnostics.length > 0) {
    applyDiagnostics(props.diagnostics);
  }
});

watch(isDark, (newDark) => {
  if (view) {
    view.dispatch({
      effects: themeCompartment.reconfigure(newDark ? oneDark : oneLight)
    });
  }
});

watch(() => props.fontSize, () => {
  if (view) {
    view.requestMeasure();
  }
});

watch(() => props.activeFile, () => {
  if (view) {
    const tphp = isActiveTphp();
    view.dispatch({
      effects: [
        languageCompartment.reconfigure(tphp ? tphpLanguageSupport : php()),
        highlighterCompartment.reconfigure(tphp ? tphpFullHighlighter : phpdocHighlighter),
      ],
    });
  }
});

watch(() => props.readOnly, (isReadOnly) => {
  if (view) {
    view.dispatch({
      effects: readOnlyCompartment.reconfigure([
        EditorState.readOnly.of(isReadOnly),
        EditorView.editable.of(!isReadOnly),
      ])
    });
  }
});

watch(() => props.modelValue, (newVal) => {
  if (view && newVal !== view.state.doc.toString()) {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: newVal }
    });
  }
});

function applyDiagnostics(items: EditorDiagnostic[]) {
  if (!view) return;
  const maxLen = view.state.doc.length;
  const mapped: Diagnostic[] = (items || []).map((item) => {
    const from = Math.max(0, Math.min(maxLen, item.from));
    const to = Math.max(from, Math.min(maxLen, item.to));
    const fix = item.quickFix;
    return {
      from,
      to,
      severity: item.severity,
      message: item.message,
      source: item.source,
      actions: fix
        ? [
            {
              name: fix.kind === 'import-function'
                ? `Import function ${fix.fqcn}`
                : `Import ${fix.fqcn}`,
              apply(editorView) {
                const change = buildImportChangeForLine(
                  editorView.state.doc,
                  fix.line,
                  fix.fqcn,
                  fix.kind === 'import-function' ? 'function' : 'class'
                );
                if (change) {
                  editorView.dispatch({ changes: change });
                }
              },
            },
          ]
        : undefined,
    };
  });
  view.dispatch(setDiagnostics(view.state, mapped));
}

watch(
  () => props.diagnostics,
  (next) => {
    applyDiagnostics(next || []);
  },
  { deep: true }
);

function jumpToLine(lineNumber: number) {
  if (!view) return;
  const clamped = Math.max(1, Math.min(view.state.doc.lines, lineNumber));
  const line = view.state.doc.line(clamped);
  const firstNonSpace = line.text.search(/\S/);
  const anchor = line.from + (firstNonSpace > 0 ? firstNonSpace : 0);

  view.dispatch({
    selection: { anchor },
    effects: [
      EditorView.scrollIntoView(anchor, { y: 'center' }),
      flashLineEffect.of(clamped),
    ],
  });
  view.focus();

  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    view?.dispatch({ effects: flashLineEffect.of(null) });
  }, 1100);
}

function handleGotoTarget(target: DefinitionTarget) {
  const currentFile = props.activeFile || 'index.php';
  if (!props.projectFiles || target.file === currentFile) {
    jumpToLine(target.line);
    return;
  }
  emit('navigate', target);
}

onUnmounted(() => {
  if (flashTimer) clearTimeout(flashTimer);
  if (view) {
    view.destroy();
  }
});

function autoIndent() {
  if (!view) return;
  const current = view.state.doc.toString();
  const formatted = formatPhpCode(current);
  if (formatted === current) return;
  view.dispatch({
    changes: { from: 0, to: current.length, insert: formatted }
  });
}

function measure() {
  view?.requestMeasure();
}

defineExpose({
  autoIndent,
  jumpToLine,
  measure,
});
</script>

<style scoped>
.playground-editor-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  background-color: var(--tp-editor-bg, var(--vp-c-bg));
}

.playground-editor-wrapper :deep(.cm-editor) {
  font-size: var(--playground-font-size, 13.5px) !important;
  height: 100%;
}

.playground-editor-wrapper :deep(.cm-content),
.playground-editor-wrapper :deep(.cm-line) {
  font-variant-ligatures: none !important;
  font-feature-settings: "liga" 0, "calt" 0 !important;
}

.playground-editor-wrapper :deep(.cm-scroller) {
  overflow-y: auto !important;
  overflow-x: auto !important;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-c-divider) transparent;
}

.playground-editor-wrapper :deep(.cm-scroller::-webkit-scrollbar) {
  width: 6px;
  height: 6px;
}

.playground-editor-wrapper :deep(.cm-scroller::-webkit-scrollbar-track) {
  background: transparent !important;
}

.playground-editor-wrapper :deep(.cm-scroller::-webkit-scrollbar-thumb) {
  background: var(--vp-c-divider);
  border-radius: 3px;
}

.playground-editor-wrapper :deep(.cm-scroller::-webkit-scrollbar-thumb:hover) {
  background: var(--vp-c-text-3);
}

.playground-editor-wrapper :deep(.cm-scroller::-webkit-scrollbar-corner) {
  background: transparent;
}

.xray-floating-badge {
  position: absolute;
  top: 10px;
  right: 18px;
  z-index: 10;
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 6px;
  background: rgba(59, 130, 246, 0.15);
  color: var(--vp-c-brand-1);
  border: 1px solid rgba(59, 130, 246, 0.3);
  backdrop-filter: blur(8px);
  pointer-events: none;
}

.code-editor-element {
  width: 100%;
  height: 100%;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-tag),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-tag) * {
  color: #a626a4 !important;
  font-weight: 700 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-type),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-type) * {
  color: #c18401 !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-generic-bracket),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-generic-bracket) * {
  color: #cf222e !important;
  font-weight: 700 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-generic-type),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-generic-type) * {
  color: #0184bc !important;
  font-style: italic !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-variance),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-variance) * {
  color: #986801 !important;
  font-style: italic !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-var),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-var) * {
  color: #141619 !important;
  font-weight: 500 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-shape-key),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-shape-key) * {
  color: #0969da !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-operator),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-operator) * {
  color: #57606a !important;
  font-style: normal !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-string),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-string) * {
  color: #22863a !important;
  font-style: normal !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-number),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-number) * {
  color: #986801 !important;
  font-style: normal !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-class),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-class) * {
  color: #c18401 !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-method),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-method) *,
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-func),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-func) * {
  color: #4078f2 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-this),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-this) * {
  color: #a626a4 !important;
  font-style: italic !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-self-static),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-self-static) * {
  color: #c18401 !important;
  font-style: italic !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-property),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-property) * {
  color: #1d2023 !important;
  font-weight: 500 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-keyword),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-keyword) * {
  color: #a626a4 !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-primitive),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-phpdoc-primitive) * {
  color: #0184bc !important;
  font-weight: 600 !important;
}

:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-comment),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-comment) * {
  color: #a0a1a7 !important;
  font-style: italic !important;
}
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-const),
:root:not(.dark) .playground-editor-wrapper :deep(.cm-php-const) * {
  color: #986801 !important;
  font-weight: 600 !important;
}

@media (max-width: 768px) {
  .xray-floating-badge {
    display: none !important;
  }
}

/* Autocomplete Tooltip Theme (Dark + Light) */
.playground-editor-wrapper :deep(.cm-tooltip.cm-tooltip-autocomplete) {
  background: var(--vp-c-bg-elv, #111827);
  border: 1px solid var(--vp-c-divider, #1e293b);
  border-radius: 8px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.38);
  padding: 4px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  z-index: 50;
}

.playground-editor-wrapper :deep(.cm-tooltip-autocomplete > ul) {
  max-height: 240px;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-c-divider) transparent;
}

.playground-editor-wrapper :deep(.cm-tooltip-autocomplete > ul > li) {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 5px;
  color: var(--vp-c-text-1);
}

.playground-editor-wrapper :deep(.cm-tooltip-autocomplete > ul > li[aria-selected]) {
  background: var(--vp-c-brand-soft, rgba(56, 189, 248, 0.14));
  color: var(--vp-c-brand-1, #38bdf8);
}

.playground-editor-wrapper :deep(.cm-completionMatchedText) {
  text-decoration: none;
  font-weight: 700;
  color: var(--vp-c-brand-1, #38bdf8);
}

.playground-editor-wrapper :deep(.cm-completionDetail) {
  margin-left: auto;
  padding-left: 14px;
  font-style: normal;
  font-size: 11px;
  color: var(--vp-c-text-3);
}

.playground-editor-wrapper :deep(.cm-completionIcon) {
  width: 14px;
  opacity: 0.75;
}

.playground-editor-wrapper :deep(.cm-goto-link) {
  text-decoration: underline;
  text-decoration-color: var(--vp-c-brand-1, #38bdf8);
  text-underline-offset: 2px;
  cursor: pointer !important;
}

.playground-editor-wrapper :deep(.cm-goto-link.cm-goto-link-builtin) {
  cursor: default !important;
}

.playground-editor-wrapper :deep(.cm-goto-flash-line) {
  background-color: rgba(56, 189, 248, 0.16) !important;
  transition: background-color 0.4s ease;
}

.playground-editor-wrapper :deep(.cm-tooltip.cm-tooltip-hover) {
  background: transparent;
  border: none;
  max-width: calc(100vw - 16px);
  box-sizing: border-box;
}

.playground-editor-wrapper :deep(.cm-goto-tooltip) {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: max-content;
  max-width: min(420px, calc(100vw - 16px));
  box-sizing: border-box;
  padding: 8px 11px;
  background: var(--vp-c-bg-elv, #111827);
  border: 1px solid var(--vp-c-divider, #1e293b);
  border-radius: 8px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.36);
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  z-index: 55;
  overflow: hidden;
}

.playground-editor-wrapper :deep(.cm-goto-tooltip-top) {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  max-width: 100%;
}

.playground-editor-wrapper :deep(.cm-goto-kind) {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  background: var(--vp-c-brand-soft, rgba(56, 189, 248, 0.14));
  color: var(--vp-c-brand-1, #38bdf8);
}

.playground-editor-wrapper :deep(.cm-goto-kind.kind-interface),
.playground-editor-wrapper :deep(.cm-goto-kind.kind-trait),
.playground-editor-wrapper :deep(.cm-goto-kind.kind-type) {
  background: rgba(168, 85, 247, 0.15);
  color: #a855f7;
}

.playground-editor-wrapper :deep(.cm-goto-kind.kind-function),
.playground-editor-wrapper :deep(.cm-goto-kind.kind-method) {
  background: rgba(16, 185, 129, 0.14);
  color: #10b981;
}

.playground-editor-wrapper :deep(.cm-goto-sig) {
  min-width: 0;
  flex: 1 1 auto;
  color: var(--vp-c-text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.playground-editor-wrapper :deep(.cm-goto-kind.kind-variable) {
  background: rgba(245, 158, 11, 0.14);
  color: #f59e0b;
}

.playground-editor-wrapper :deep(.cm-goto-decl) {
  font-size: 11px;
  color: var(--vp-c-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.playground-editor-wrapper :deep(.cm-goto-decl code) {
  color: var(--vp-c-text-2);
}

.playground-editor-wrapper :deep(.cm-goto-inferred) {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
}

.playground-editor-wrapper :deep(.cm-goto-inferred-badge) {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 4px;
  font-family: var(--vp-font-family-base);
  font-size: 9.5px;
  font-weight: 700;
  text-transform: uppercase;
  background: rgba(16, 185, 129, 0.14);
  color: #10b981;
}

.playground-editor-wrapper :deep(.cm-goto-inferred-code) {
  min-width: 0;
  flex: 1 1 auto;
  color: var(--vp-c-brand-1, #38bdf8);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.playground-editor-wrapper :deep(.cm-goto-tooltip-bottom) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding-top: 5px;
  border-top: 1px solid var(--vp-c-divider, #1e293b);
}

.playground-editor-wrapper :deep(.cm-goto-loc) {
  min-width: 0;
  flex: 0 1 auto;
  padding: 0;
  border: none;
  background: transparent;
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 600;
  color: var(--vp-c-brand-1, #38bdf8);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: left;
  cursor: pointer;
}

.playground-editor-wrapper :deep(.cm-goto-loc:hover) {
  text-decoration: underline;
}

.playground-editor-wrapper :deep(.cm-goto-hint) {
  flex-shrink: 0;
  font-family: var(--vp-font-family-base);
  font-size: 10.5px;
  color: var(--vp-c-text-3);
  white-space: nowrap;
}

@media (max-width: 640px) {
  .playground-editor-wrapper :deep(.cm-goto-tooltip) {
    max-width: calc(100vw - 16px);
    padding: 6px 9px;
    gap: 4px;
    font-size: 11px;
  }

  .playground-editor-wrapper :deep(.cm-goto-kind) {
    font-size: 9px;
    padding: 1px 5px;
  }

  .playground-editor-wrapper :deep(.cm-goto-hint) {
    display: none;
  }
}

.playground-editor-wrapper :deep(.cm-lintRange-error) {
  background-image: none;
  text-decoration: wavy underline #ef4444;
  text-underline-offset: 2px;
}

.playground-editor-wrapper :deep(.cm-lintRange-warning) {
  background-image: none;
  text-decoration: wavy underline #f59e0b;
  text-underline-offset: 2px;
}

.playground-editor-wrapper :deep(.cm-gutters) {
  padding-right: 0;
}

.playground-editor-wrapper :deep(.cm-lineNumbers .cm-gutterElement) {
  min-width: 22px;
  padding: 0 3px 0 6px;
}

.playground-editor-wrapper :deep(.cm-foldGutter) {
  width: 11px;
}

.playground-editor-wrapper :deep(.cm-foldGutter .cm-gutterElement) {
  padding: 0 2px 0 0;
  font-size: 11px;
  text-align: center;
}

.playground-editor-wrapper :deep(.cm-tooltip-lint) {
  background: var(--vp-c-bg-elv, #111827);
  border: 1px solid var(--vp-c-divider, #1e293b);
  border-radius: 8px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.36);
  max-width: min(440px, calc(100vw - 16px));
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  overflow: hidden;
  z-index: 60;
}

.playground-editor-wrapper :deep(.cm-diagnostic) {
  padding: 6px 10px;
  color: var(--vp-c-text-1);
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
}

.playground-editor-wrapper :deep(.cm-diagnostic-error) {
  border-left: 3px solid #ef4444;
}

.playground-editor-wrapper :deep(.cm-diagnostic-warning) {
  border-left: 3px solid #f59e0b;
}

.playground-editor-wrapper :deep(.cm-diagnosticSource) {
  display: block;
  margin-top: 4px;
  font-size: 10px;
  font-weight: 700;
  color: var(--vp-c-text-3);
}

.playground-editor-wrapper :deep(.cm-diagnosticAction) {
  display: inline-flex;
  align-items: center;
  margin-top: 6px;
  padding: 3px 8px;
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 600;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.35);
  background: var(--vp-c-brand-soft, rgba(56, 189, 248, 0.14));
  color: var(--vp-c-brand-1, #38bdf8);
  cursor: pointer;
}

.playground-editor-wrapper :deep(.cm-diagnosticAction:hover) {
  background: #0284c7;
  border-color: #0284c7;
  color: #ffffff;
}

.playground-editor-wrapper :deep(.cm-matchingBracket) {
  background-color: rgba(56, 189, 248, 0.18) !important;
  outline: 1px solid rgba(56, 189, 248, 0.45);
  border-radius: 2px;
}

.playground-editor-wrapper :deep(.cm-nonmatchingBracket) {
  background-color: transparent !important;
  outline: none !important;
}
</style>