<template>
  <div class="typephp-snippet-card">
    <div class="snippet-header">
      <div class="header-left">
        <div class="title-cluster">
          <svg class="php-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
            stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          <span class="snippet-title" :title="title || 'TypePHP Interactive'">{{ title || 'TypePHP Interactive' }}</span>
        </div>

        <div v-if="activeConfigBadges.length > 0" class="snippet-config-badges">
          <span v-for="badge in activeConfigBadges" :key="badge" class="config-badge-pill">
            {{ badge }}
          </span>
        </div>
      </div>

      <div class="header-right">
        <div v-if="!hideToggle" class="view-pill-group">
          <button :class="['view-pill-btn', { active: currentView === 'source' }]" @click="currentView = 'source'">
            Source
          </button>
          <button :class="['view-pill-btn', { active: currentView === 'edit' }]" @click="toggleEditView">
            Edit
          </button>
          <button v-if="isActiveTphp" :class="['view-pill-btn', { active: currentView === 'compiled' }]" @click="toggleCompiledView">
            <span class="view-label-desktop">Compiled</span>
            <span class="view-label-mobile">PHP</span>
          </button>
          <button :class="['view-pill-btn', { active: currentView === 'transformed' }]" @click="toggleTransformedView">
            <span class="view-label-desktop">Transformed</span>
            <span class="view-label-mobile">AST</span>
          </button>
        </div>

        <div class="actions-cluster">
          <button v-if="isModified" class="icon-btn reset-btn" title="Reset code to original tutorial snippet"
            @click="resetCode">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>

          <button class="icon-btn playground-link-btn" title="Open in full Playground (new tab)"
            @click="openInPlayground">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </button>

          <PlaygroundConfigPopover v-model="localConfig" :has-custom-config="hasCustomConfig" :compact="true"
            @reset="resetToSnippetDefaults" />

          <button class="icon-btn" :title="copied ? 'Copied!' : 'Copy Code'" @click="copyCode">
            <svg v-if="!copied" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor"
              stroke-width="2">
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#10b981" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </button>

          <button
            type="button"
            :class="showStopButton ? 'stop-snippet-btn' : 'run-snippet-btn'"
            :title="showStopButton ? 'Stop execution' : 'Run code'"
            @click="showStopButton ? stopSnippet() : runSnippet()"
          >
            <span v-if="showStopButton" class="stop-icon-wrap" aria-hidden="true">
              <svg class="snippet-spin" viewBox="0 0 24 24" width="12" height="12" fill="none">
                <circle cx="12" cy="12" r="9.5" stroke="rgba(255, 255, 255, 0.35)" stroke-width="2.5" />
                <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
              </svg>
              <span class="stop-square"></span>
            </span>
            <span v-else-if="isBriefBusy" class="run-btn-spinner" aria-hidden="true"></span>
            <svg v-else viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
            <span class="run-text">{{ showStopButton ? 'Stop' : 'Run' }}</span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="isMultiFile" class="snippet-file-tabs-wrap">
      <button
        v-if="canScrollTabsLeft"
        type="button"
        class="snippet-tabs-nav prev"
        title="Scroll file tabs left"
        aria-label="Scroll file tabs left"
        @click="scrollTabs(-1)"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>

      <div
        ref="fileTabsRef"
        class="snippet-file-tabs"
        role="tablist"
        aria-label="Snippet files"
        @scroll="updateTabsScrollState"
        @wheel="onTabsWheel"
      >
        <button
          v-for="fileName in fileNames"
          :key="fileName"
          :data-file="fileName"
          type="button"
          role="tab"
          :aria-selected="activeFile === fileName"
          :class="['snippet-file-tab', { active: activeFile === fileName }]"
          @click="selectFile(fileName)"
        >
          <span :class="['snippet-file-dot', getFileKind(fileName)]"></span>
          <span>{{ fileName }}</span>
          <span v-if="isTphpFile(fileName)" class="snippet-file-badge tphp">tphp</span>
          <span v-else-if="isStubFile(fileName)" class="snippet-file-badge stub">stub</span>
          <span v-else-if="isVendorFile(fileName)" class="snippet-file-badge vendor">vendor</span>
        </button>
      </div>

      <button
        v-if="canScrollTabsRight"
        type="button"
        class="snippet-tabs-nav next"
        title="Scroll file tabs right"
        aria-label="Scroll file tabs right"
        @click="scrollTabs(1)"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    </div>

    <div class="snippet-body">
      <div v-show="currentView === 'source'" class="code-view-pane">
        <div v-if="sourceLineCount > 0" class="line-numbers-wrapper" aria-hidden="true">
          <span v-for="n in sourceLineCount" :key="n" class="line-number">{{ n }}</span>
        </div>

        <pre v-if="highlightedSourceCode" class="snippet-pre"><code v-html="highlightedSourceCode"></code></pre>

        <div v-show="!highlightedSourceCode" ref="slotWrapper" class="slot-content">
          <slot>
            <pre class="snippet-pre"><code>{{ code }}</code></pre>
          </slot>
        </div>

        <div v-if="highlightedSourceCode" ref="slotWrapper" style="display: none;">
          <slot></slot>
        </div>
      </div>

      <div v-if="hasMountedEditor" v-show="currentView === 'edit'" class="snippet-editor-pane">
        <PlaygroundEditor
          ref="snippetEditorRef"
          v-model="editableCode"
          :font-size="13"
          :project-files="isMultiFile ? editableFiles : { [effectiveSingleFileName]: editableCode }"
          :active-file="isMultiFile ? activeFile : effectiveSingleFileName"
          :diagnostics="diagnostics"
          :wasm-symbols="wasmSymbols"
          :tphp-complete="(c, f, fs, l, ch) => getTypePHPEngine(site.base || '/').complete(c, f, fs, l, ch)"
          @run="runSnippet"
          @update:model-value="onCodeEdited"
          @navigate="onNavigateToDefinition"
        />
      </div>

      <div v-show="currentView === 'compiled'" class="code-view-pane">
        <div v-if="compiledLineCount > 0" class="line-numbers-wrapper" aria-hidden="true">
          <span v-for="n in compiledLineCount" :key="n" class="line-number">{{ n }}</span>
        </div>

        <div v-if="isTransforming && !compiledCode" class="transform-loading-state">
          <span class="spinner dark"></span>
          <div class="transform-loading-text">
            <span v-if="isWasmSettingUp" class="transform-status-text">
              {{ statusMessage || 'Initializing PHP 8.5 WebAssembly...' }}
              <strong class="boot-percent">{{ bootProgress }}%</strong>
              <span class="cold-start-tag">(one-time browser setup)</span>
            </span>
            <span v-else class="transform-status-text">
              Transpiling .tphp to PHP 8.3+...
            </span>
          </div>
        </div>

        <pre v-else
          class="snippet-pre"><code v-html="highlightedCompiledCode || 'Generating compiled PHP...'"></code></pre>
      </div>

      <div v-show="currentView === 'transformed'" class="code-view-pane">
        <div v-if="transformedLineCount > 0" class="line-numbers-wrapper" aria-hidden="true">
          <span v-for="n in transformedLineCount" :key="n" class="line-number">{{ n }}</span>
        </div>

        <div v-if="isTransforming && !transformedCode" class="transform-loading-state">
          <span class="spinner dark"></span>
          <div class="transform-loading-text">
            <span v-if="isWasmSettingUp" class="transform-status-text">
              {{ statusMessage || 'Initializing PHP 8.5 WebAssembly...' }}
              <strong class="boot-percent">{{ bootProgress }}%</strong>
              <span class="cold-start-tag">(one-time browser setup)</span>
            </span>
            <span v-else class="transform-status-text">
              Compiling AST &amp; eliminating proven checks...
            </span>
          </div>
        </div>

        <pre v-else
          class="snippet-pre"><code v-html="highlightedTransformedCode || 'Generating AST transformation...'"></code></pre>
      </div>
    </div>

    <PlaygroundOutput v-if="hasRun" mode="embedded" :stdout="stdout" :stderr="stderr" :exit-code="exitCode"
      :duration="duration" :status-message="statusMessage" :boot-progress="bootProgress" :is-running="isRunning" :show-stop="showStopButton" :show-busy="isBriefBusy" :report="report"
      :is-report-mode-active="localConfig.onViolation === 'report'" :report-view-mode="snippetReportViewMode"
      :available-files="isMultiFile ? fileNames : [effectiveSingleFileName]"
      @run="runSnippet" @stop="stopSnippet" @clear="clearConsole" @clear-report="report = null"
      @update:report-view-mode="snippetReportViewMode = $event" @close="hasRun = false"
      @jump-to-line="onJumpToLocation" />
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useData, withBase } from 'vitepress';
import LZString from 'lz-string';
import { getTypePHPEngine, type RunResult } from '../utils/typephp-engine';
import {
  DEFAULT_PLAYGROUND_CONFIG,
  DEFAULT_INLINE_VARS_CONFIG,
  type PlaygroundConfig,
  type InlineVarsConfig,
  type AuditReportDocument
} from '../presets';
import { highlightPhp } from '../utils/docblock-highlighter';
import { highlightTphp } from '../utils/tphp-highlighter';
import type { WasmProjectSymbols } from './scripts/php-symbol-index';
import type { DefinitionTarget } from './scripts/phpdoc-goto-definition';
import PlaygroundConfigPopover from './PlaygroundConfigPopover.vue';
import PlaygroundOutput from './PlaygroundOutput.vue';
import PlaygroundEditor, { type EditorDiagnostic } from './PlaygroundEditor.vue';

const props = withDefaults(defineProps<{
  code?: string;
  files?: Record<string, string>;
  title?: string;
  config?: Partial<PlaygroundConfig>;
  lang?: 'php' | 'tphp';
  defaultView?: 'source' | 'edit' | 'compiled' | 'transformed';
  hideToggle?: boolean;
}>(), {
  code: '',
  files: undefined,
  title: 'TypePHP Interactive',
  config: () => ({}),
  lang: undefined,
  defaultView: 'source',
  hideToggle: false,
});

function createSnippetConfig(override?: Partial<PlaygroundConfig>): PlaygroundConfig {
  return {
    ...DEFAULT_PLAYGROUND_CONFIG,
    ...(override || {}),
    inlineVars: {
      ...DEFAULT_INLINE_VARS_CONFIG,
      ...(override?.inlineVars || {}),
    },
  };
}

function normalizeFileMap(raw?: Record<string, string>): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && k.trim()) {
      result[k.trim()] = v.trim();
    }
  }
  return result;
}

const { site } = useData();
const slotWrapper = ref<HTMLDivElement | null>(null);
const snippetEditorRef = ref<InstanceType<typeof PlaygroundEditor> | null>(null);

const currentView = ref<'source' | 'edit' | 'compiled' | 'transformed'>(props.defaultView);
const hasMountedEditor = ref<boolean>(props.defaultView === 'edit');

const normalizedPropFiles = normalizeFileMap(props.files);
const initialFileKeys = Object.keys(normalizedPropFiles);
const initialIsTphp =
  props.lang === 'tphp' ||
  initialFileKeys.some((f) => f.toLowerCase().endsWith('.tphp'));

const defaultActive =
  normalizedPropFiles['index.tphp'] !== undefined
    ? 'index.tphp'
    : normalizedPropFiles['index.php'] !== undefined
      ? 'index.php'
      : initialFileKeys[0] || (initialIsTphp ? 'playground.tphp' : 'index.php');

const initialFiles = ref<Record<string, string>>({ ...normalizedPropFiles });
const editableFiles = ref<Record<string, string>>({ ...normalizedPropFiles });
const activeFile = ref<string>(defaultActive);

const seedCode = initialFileKeys.length > 0
  ? (normalizedPropFiles[defaultActive] ?? '')
  : (props.code?.trim() || '');

const initialCode = ref<string>(seedCode);
const editableCode = ref<string>(seedCode);
const sourceCode = ref<string>(seedCode);
const transformedCode = ref<string>('');
const compiledCode = ref<string>('');

const fileNames = computed<string[]>(() => {
  const keys = Object.keys(editableFiles.value);
  return keys.sort((a, b) => {
    if (a === 'index.tphp') return -1;
    if (b === 'index.tphp') return 1;
    if (a === 'index.php') return -1;
    if (b === 'index.php') return 1;
    return 0;
  });
});

const isMultiFile = computed<boolean>(() => fileNames.value.length > 1);

const fileTabsRef = ref<HTMLDivElement | null>(null);
const canScrollTabsLeft = ref<boolean>(false);
const canScrollTabsRight = ref<boolean>(false);
let tabsResizeObserver: ResizeObserver | null = null;

function updateTabsScrollState() {
  const el = fileTabsRef.value;
  if (!el) {
    canScrollTabsLeft.value = false;
    canScrollTabsRight.value = false;
    return;
  }
  canScrollTabsLeft.value = el.scrollLeft > 2;
  canScrollTabsRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
}

function scrollTabIntoView(container: HTMLElement, tabEl: HTMLElement) {
  const cRect = container.getBoundingClientRect();
  const tRect = tabEl.getBoundingClientRect();
  if (tRect.left < cRect.left) {
    container.scrollBy({ left: tRect.left - cRect.left - 8, behavior: 'smooth' });
  } else if (tRect.right > cRect.right) {
    container.scrollBy({ left: tRect.right - cRect.right + 8, behavior: 'smooth' });
  }
}

function scrollTabs(direction: -1 | 1) {
  const el = fileTabsRef.value;
  if (!el) return;
  const step = Math.max(140, Math.round(el.clientWidth * 0.6));
  el.scrollBy({ left: direction * step, behavior: 'smooth' });
}

function onTabsWheel(e: WheelEvent) {
  const el = fileTabsRef.value;
  if (!el || el.scrollWidth <= el.clientWidth + 2) return;
  const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (delta === 0) return;
  e.preventDefault();
  el.scrollLeft += delta;
  updateTabsScrollState();
}

watch(
  fileTabsRef,
  (el) => {
    if (tabsResizeObserver) {
      tabsResizeObserver.disconnect();
      tabsResizeObserver = null;
    }
    if (!el) {
      canScrollTabsLeft.value = false;
      canScrollTabsRight.value = false;
      return;
    }
    nextTick(updateTabsScrollState);
    if (typeof ResizeObserver !== 'undefined') {
      tabsResizeObserver = new ResizeObserver(() => {
        updateTabsScrollState();
      });
      tabsResizeObserver.observe(el);
    }
  },
  { flush: 'post' }
);

watch(fileNames, () => {
  nextTick(updateTabsScrollState);
});

const isTphpMode = computed<boolean>(() =>
  props.lang === 'tphp' ||
  Object.keys(editableFiles.value).some((f) => f.toLowerCase().endsWith('.tphp'))
);
const isActiveTphp = computed<boolean>(() =>
  isMultiFile.value
    ? activeFile.value.toLowerCase().endsWith('.tphp')
    : isTphpMode.value
);
const effectiveSingleFileName = computed<string>(() =>
  isTphpMode.value ? 'playground.tphp' : 'playground.php'
);

const isRunning = ref<boolean>(false);
const isBriefBusy = ref<boolean>(false);
const showStopButton = ref<boolean>(false);
const isTransforming = ref<boolean>(false);
const hasRun = ref<boolean>(false);
const copied = ref<boolean>(false);

const statusMessage = ref<string>('');
const bootProgress = ref<number>(0);
const isEngineReady = ref<boolean>(false);

const stdout = ref<string>('');
const stderr = ref<string>('');
const exitCode = ref<number | null>(null);
const duration = ref<string>('');
const report = ref<AuditReportDocument | null>(null);
const snippetReportViewMode = ref<'cards' | 'json'>('cards');
const diagnostics = ref<EditorDiagnostic[]>([]);
const wasmSymbols = shallowRef<WasmProjectSymbols | null>(null);
let lintTimer: ReturnType<typeof setTimeout> | null = null;
let lintRevision = 0;
let activeRunId = 0;
let busyUiTimer: ReturnType<typeof setTimeout> | null = null;
let minFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeStatus: (() => void) | null = null;

function scheduleLint(immediate = false) {
  if (lintTimer) {
    clearTimeout(lintTimer);
    lintTimer = null;
  }
  if (currentView.value !== 'edit') return;

  const run = async () => {
    const engine = getTypePHPEngine(site.value.base || '/');
    if (!engine.isEngineReady() || currentView.value !== 'edit') return;

    const targetFile = isMultiFile.value ? activeFile.value : effectiveSingleFileName.value;
    const targetCode = editableCode.value || sourceCode.value || '';
    const filesPayload = isMultiFile.value
      ? { ...editableFiles.value }
      : { [targetFile]: targetCode };
    const rev = ++lintRevision;
    try {
      const res = await engine.lint(targetCode, targetFile, filesPayload);
      const currentTarget = isMultiFile.value ? activeFile.value : effectiveSingleFileName.value;
      if (res.cancelled || rev !== lintRevision || targetFile !== currentTarget) {
        return;
      }
      diagnostics.value = res.diagnostics;
      if (res.symbols) {
        wasmSymbols.value = res.symbols;
      }
    } catch {}
  };

  if (immediate) {
    void run();
  } else {
    lintTimer = setTimeout(() => {
      void run();
    }, 450);
  }
}

const localConfig = ref<PlaygroundConfig>(createSnippetConfig(props.config));

function isTphpFile(name: string): boolean {
  return name.toLowerCase().endsWith('.tphp');
}

function isStubFile(name: string): boolean {
  return name.endsWith('.stub') || name.endsWith('.stub.php');
}

function isVendorFile(name: string): boolean {
  return name.startsWith('vendor/');
}

function getFileKind(name: string): string {
  if (name === 'index.php' || name === 'index.tphp') return 'entry';
  if (isStubFile(name)) return 'stub';
  if (isVendorFile(name)) return 'vendor';
  if (isTphpFile(name)) return 'tphp';
  return 'php';
}

const isWasmSettingUp = computed(() => {
  return !isEngineReady.value ||
    statusMessage.value.toLowerCase().includes('webassembly') ||
    statusMessage.value.toLowerCase().includes('mounting');
});

const isModified = computed(() => {
  if (isMultiFile.value) {
    return Object.keys(initialFiles.value).some(
      (k) => (editableFiles.value[k] ?? '').trim() !== (initialFiles.value[k] ?? '').trim()
    );
  }
  return editableCode.value.trim() !== initialCode.value.trim();
});

watch(() => props.config, (newConf) => {
  localConfig.value = createSnippetConfig(newConf);
}, { deep: true });

watch(() => props.files, (newFiles) => {
  const normalized = normalizeFileMap(newFiles);
  const keys = Object.keys(normalized);
  if (keys.length === 0) return;

  initialFiles.value = { ...normalized };
  editableFiles.value = { ...normalized };
  const nextActive = normalized['index.tphp'] !== undefined
    ? 'index.tphp'
    : normalized['index.php'] !== undefined
      ? 'index.php'
      : keys[0];
  activeFile.value = nextActive;
  initialCode.value = normalized[nextActive] ?? '';
  editableCode.value = normalized[nextActive] ?? '';
  sourceCode.value = normalized[nextActive] ?? '';
  transformedCode.value = '';
  compiledCode.value = '';
}, { deep: true });

watch(localConfig, () => {
  transformedCode.value = '';
  compiledCode.value = '';
  if (currentView.value === 'transformed' || currentView.value === 'compiled') {
    loadTransformOutput(currentView.value);
  }
  if (hasRun.value) {
    runSnippet();
  }
}, { deep: true });

const hasCustomConfig = computed(() => {
  const iv = localConfig.value.inlineVars || DEFAULT_INLINE_VARS_CONFIG;
  const isInlineVarsCustom =
    iv.properties !== DEFAULT_INLINE_VARS_CONFIG.properties ||
    iv.generics !== DEFAULT_INLINE_VARS_CONFIG.generics ||
    iv.callables !== DEFAULT_INLINE_VARS_CONFIG.callables ||
    iv.scalars !== DEFAULT_INLINE_VARS_CONFIG.scalars ||
    iv.arrays !== DEFAULT_INLINE_VARS_CONFIG.arrays ||
    iv.objects !== DEFAULT_INLINE_VARS_CONFIG.objects;

  return (
    localConfig.value.enabled !== DEFAULT_PLAYGROUND_CONFIG.enabled ||
    localConfig.value.eliminateStaticallyProvenChecks !== DEFAULT_PLAYGROUND_CONFIG.eliminateStaticallyProvenChecks ||
    localConfig.value.onViolation !== DEFAULT_PLAYGROUND_CONFIG.onViolation ||
    localConfig.value.redactValues !== DEFAULT_PLAYGROUND_CONFIG.redactValues ||
    localConfig.value.ignoreTraceDepth !== DEFAULT_PLAYGROUND_CONFIG.ignoreTraceDepth ||
    localConfig.value.arrayValidation !== DEFAULT_PLAYGROUND_CONFIG.arrayValidation ||
    localConfig.value.strictReturnGenericInvariance !== DEFAULT_PLAYGROUND_CONFIG.strictReturnGenericInvariance ||
    localConfig.value.respectNativeNullability !== DEFAULT_PLAYGROUND_CONFIG.respectNativeNullability ||
    localConfig.value.respectIgnoreTags !== DEFAULT_PLAYGROUND_CONFIG.respectIgnoreTags ||
    localConfig.value.magicPropertyReads !== DEFAULT_PLAYGROUND_CONFIG.magicPropertyReads ||
    isInlineVarsCustom
  );
});

const activeConfigBadges = computed(() => {
  const badges: string[] = [];
  if (!localConfig.value.strictReturnGenericInvariance) badges.push('Pragmatic Returns');
  if (!localConfig.value.eliminateStaticallyProvenChecks) badges.push('No AST Elimination');
  if (localConfig.value.magicPropertyReads) badges.push('Strict __get');
  if (localConfig.value.arrayValidation === 'hybrid') badges.push('Hybrid Array');
  if (localConfig.value.onViolation === 'warn') badges.push('Warn Mode');
  if (localConfig.value.onViolation === 'report') badges.push('Report Mode');
  return badges;
});

function resetToSnippetDefaults() {
  localConfig.value = createSnippetConfig(props.config);
}

function clearConsole() {
  stdout.value = '';
  stderr.value = '';
  exitCode.value = null;
  duration.value = '';
}

function extractCode(): string {
  if (isMultiFile.value) {
    return editableFiles.value[activeFile.value] ?? '';
  }
  if (props.code && props.code.trim()) {
    return props.code.trim();
  }
  if (!slotWrapper.value) return '';

  const codeEl = slotWrapper.value.querySelector('pre code') || slotWrapper.value.querySelector('code');
  return (codeEl?.textContent || slotWrapper.value.textContent || '').trim();
}

onMounted(() => {
  if (!isMultiFile.value && !sourceCode.value) {
    const codeText = extractCode();
    initialCode.value = codeText;
    editableCode.value = codeText;
    sourceCode.value = codeText;
  }

  const engine = getTypePHPEngine(site.value.base || '/');
  isEngineReady.value = engine.isEngineReady();
  statusMessage.value = engine.getStatus();
  bootProgress.value = engine.getProgress();

  unsubscribeStatus = engine.onStatus((status, progress) => {
    const wasReady = isEngineReady.value;
    statusMessage.value = status;
    bootProgress.value = progress;
    isEngineReady.value = engine.isEngineReady();
    if (!wasReady && isEngineReady.value && currentView.value === 'edit') {
      scheduleLint(true);
    }
  });

  if (props.defaultView === 'edit' && isEngineReady.value) {
    scheduleLint(true);
  }

  if (props.defaultView === 'transformed' || props.defaultView === 'compiled') {
    loadTransformOutput(props.defaultView);
  }

  window.addEventListener('resize', updateTabsScrollState);
  nextTick(updateTabsScrollState);
});

onUnmounted(() => {
  if (lintTimer) clearTimeout(lintTimer);
  if (busyUiTimer) clearTimeout(busyUiTimer);
  if (minFeedbackTimer) clearTimeout(minFeedbackTimer);
  if (activeRunId) {
    getTypePHPEngine(site.value.base || '/').cancelRun(activeRunId);
    activeRunId = 0;
  }
  if (unsubscribeStatus) {
    unsubscribeStatus();
    unsubscribeStatus = null;
  }
  window.removeEventListener('resize', updateTabsScrollState);
  if (tabsResizeObserver) {
    tabsResizeObserver.disconnect();
    tabsResizeObserver = null;
  }
});

const sourceLineCount = computed(() => {
  if (!sourceCode.value) return 0;
  return sourceCode.value.split('\n').length;
});

const highlightedSourceCode = computed(() => {
  if (!sourceCode.value) return '';
  return isActiveTphp.value ? highlightTphp(sourceCode.value) : highlightPhp(sourceCode.value);
});

const transformedLineCount = computed(() => {
  if (!transformedCode.value) return 0;
  return transformedCode.value.split('\n').length;
});

const highlightedTransformedCode = computed(() => {
  if (!transformedCode.value) return '';
  return highlightPhp(transformedCode.value);
});

const compiledLineCount = computed(() => {
  if (!compiledCode.value) return 0;
  return compiledCode.value.split('\n').length;
});

const highlightedCompiledCode = computed(() => {
  if (!compiledCode.value) return '';
  return highlightPhp(compiledCode.value);
});

function selectFile(fileName: string) {
  if (editableFiles.value[fileName] === undefined) return;
  activeFile.value = fileName;
  editableCode.value = editableFiles.value[fileName] ?? '';
  sourceCode.value = editableCode.value;
  transformedCode.value = '';
  compiledCode.value = '';
  diagnostics.value = [];
  if (currentView.value === 'edit') {
    scheduleLint(true);
  }
  if (currentView.value === 'transformed' || currentView.value === 'compiled') {
    loadTransformOutput(currentView.value);
  }
  nextTick(() => {
    const container = fileTabsRef.value;
    if (!container) return;
    for (const btn of container.querySelectorAll<HTMLButtonElement>('.snippet-file-tab')) {
      if (btn.dataset.file === fileName) {
        scrollTabIntoView(container, btn);
        break;
      }
    }
    updateTabsScrollState();
  });
}

function toggleEditView() {
  hasMountedEditor.value = true;
  currentView.value = 'edit';
  scheduleLint(true);
  nextTick(() => {
    (snippetEditorRef.value as any)?.measure?.();
  });
}

function onCodeEdited(newCode: string) {
  editableCode.value = newCode;
  sourceCode.value = newCode;
  if (isMultiFile.value) {
    editableFiles.value = {
      ...editableFiles.value,
      [activeFile.value]: newCode,
    };
  }
  transformedCode.value = '';
  compiledCode.value = '';
  scheduleLint(false);
}

function onNavigateToDefinition(target: DefinitionTarget) {
  if (isMultiFile.value && editableFiles.value[target.file] !== undefined && activeFile.value !== target.file) {
    selectFile(target.file);
  }
  nextTick(() => {
    (snippetEditorRef.value as any)?.jumpToLine?.(target.line);
  });
}

function onJumpToLocation(loc: { file: string; line: number }) {
  if (isMultiFile.value && editableFiles.value[loc.file] !== undefined && activeFile.value !== loc.file) {
    selectFile(loc.file);
  }
  if (currentView.value !== 'edit') {
    hasMountedEditor.value = true;
    currentView.value = 'edit';
    scheduleLint(true);
  }
  nextTick(() => {
    (snippetEditorRef.value as any)?.measure?.();
    (snippetEditorRef.value as any)?.jumpToLine?.(loc.line);
  });
}

function resetCode() {
  if (isMultiFile.value) {
    editableFiles.value = { ...initialFiles.value };
    editableCode.value = editableFiles.value[activeFile.value] ?? '';
    sourceCode.value = editableCode.value;
  } else {
    editableCode.value = initialCode.value;
    sourceCode.value = initialCode.value;
  }
  transformedCode.value = '';
  compiledCode.value = '';
  diagnostics.value = [];
  if (currentView.value === 'edit') {
    scheduleLint(true);
  }
  if (hasRun.value) {
    runSnippet();
  }
}

function getConfigDelta(cfg: PlaygroundConfig): Partial<PlaygroundConfig> | undefined {
  const delta: any = {};
  let hasDiff = false;

  for (const key of Object.keys(DEFAULT_PLAYGROUND_CONFIG) as Array<keyof PlaygroundConfig>) {
    if (key === 'inlineVars') {
      const defIv = DEFAULT_INLINE_VARS_CONFIG;
      const curIv = cfg.inlineVars || defIv;
      const ivDiff: any = {};
      let hasIvDiff = false;

      for (const ivKey of Object.keys(defIv) as Array<keyof InlineVarsConfig>) {
        if (curIv[ivKey] !== defIv[ivKey]) {
          ivDiff[ivKey] = curIv[ivKey];
          hasIvDiff = true;
        }
      }

      if (hasIvDiff) {
        delta.inlineVars = ivDiff;
        hasDiff = true;
      }
    } else if (cfg[key] !== DEFAULT_PLAYGROUND_CONFIG[key]) {
      delta[key] = cfg[key];
      hasDiff = true;
    }
  }

  return hasDiff ? delta : undefined;
}

function openInPlayground() {
  const payload: any = {};
  if (isMultiFile.value) {
    const firstEntry = editableFiles.value['index.tphp'] !== undefined
      ? 'index.tphp'
      : editableFiles.value['index.php'] !== undefined
        ? 'index.php'
        : Object.keys(editableFiles.value)[0];
    payload.c = editableFiles.value[firstEntry] ?? editableCode.value;
    payload.f = editableFiles.value;
  } else if (isTphpMode.value) {
    const singleCode = editableCode.value || sourceCode.value || extractCode();
    payload.c = singleCode;
    payload.f = { 'index.tphp': singleCode };
  } else {
    payload.c = editableCode.value || sourceCode.value || extractCode();
  }

  if (props.title && props.title !== 'TypePHP Interactive') {
    payload.t = props.title;
  }

  const delta = getConfigDelta(localConfig.value);
  if (delta) payload.g = delta;

  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(payload));
  const url = withBase(`/playground#c=${compressed}`);
  window.open(url, '_blank');
}

let lastRunTimestamp = 0;

function stopSnippet() {
  if (!isRunning.value) return;
  if (busyUiTimer) {
    clearTimeout(busyUiTimer);
    busyUiTimer = null;
  }
  if (minFeedbackTimer) {
    clearTimeout(minFeedbackTimer);
    minFeedbackTimer = null;
  }
  const runId = activeRunId;
  activeRunId = 0;
  lastRunTimestamp = 0;
  isBriefBusy.value = false;
  showStopButton.value = false;
  isRunning.value = false;
  if (runId) {
    getTypePHPEngine(site.value.base || '/').cancelRun(runId);
  }
}

async function runSnippet() {
  const now = performance.now();
  if (now - lastRunTimestamp < 250 || isRunning.value) return;
  lastRunTimestamp = now;

  const codeToRun = isMultiFile.value
    ? (editableFiles.value['index.tphp'] ?? editableFiles.value['index.php'] ?? '')
    : (editableCode.value || sourceCode.value || extractCode());
  if (!codeToRun && !isMultiFile.value) return;

  const runFiles = isMultiFile.value
    ? editableFiles.value
    : (isTphpMode.value ? { [effectiveSingleFileName.value]: codeToRun } : undefined);
  const runActiveFile = isMultiFile.value ? activeFile.value : effectiveSingleFileName.value;

  const engine = getTypePHPEngine(site.value.base || '/');
  const runId = engine.nextRunId();
  activeRunId = runId;

  const hasPreviousOutput =
    hasRun.value && (stdout.value !== '' || stderr.value !== '' || exitCode.value !== null);

  let streamUnlocked = !hasPreviousOutput || !engine.isEngineReady();
  let bufferedStdout = '';
  let bufferedStderr = '';

  if (busyUiTimer) {
    clearTimeout(busyUiTimer);
    busyUiTimer = null;
  }
  if (minFeedbackTimer) {
    clearTimeout(minFeedbackTimer);
    minFeedbackTimer = null;
  }

  const runStartedAt = performance.now();
  isBriefBusy.value = true;
  isRunning.value = true;
  hasRun.value = true;

  if (streamUnlocked) {
    stdout.value = '';
    stderr.value = '';
    exitCode.value = null;
    duration.value = '';
    report.value = null;
    showStopButton.value = !engine.isEngineReady();
    if (!showStopButton.value) {
      busyUiTimer = setTimeout(() => {
        if (activeRunId === runId && isRunning.value) {
          showStopButton.value = true;
        }
      }, 120);
    }
  } else {
    showStopButton.value = false;
    busyUiTimer = setTimeout(() => {
      if (activeRunId !== runId || !isRunning.value) return;
      streamUnlocked = true;
      showStopButton.value = true;
      stdout.value = bufferedStdout;
      stderr.value = bufferedStderr;
      bufferedStdout = '';
      bufferedStderr = '';
      exitCode.value = null;
      duration.value = '';
      report.value = null;
    }, 120);
  }

  const onChunk = (stream: 'stdout' | 'stderr', chunk: string) => {
    if (activeRunId !== runId) return;
    if (!streamUnlocked) {
      if (stream === 'stdout') bufferedStdout += chunk;
      else bufferedStderr += chunk;
      return;
    }
    if (stream === 'stdout') {
      stdout.value += chunk;
    } else {
      stderr.value += chunk;
    }
  };

  try {
    const cleanConfig = JSON.parse(JSON.stringify(localConfig.value));
    const res: RunResult = await engine.run(codeToRun, cleanConfig, runFiles, runActiveFile, onChunk, runId);

    if (busyUiTimer) {
      clearTimeout(busyUiTimer);
      busyUiTimer = null;
    }

    if (res.cancelled) {
      if (!streamUnlocked) {
        stdout.value = bufferedStdout;
        stderr.value = bufferedStderr;
      }
      stderr.value = (stderr.value ? stderr.value.trimEnd() + '\n\n' : '') + res.stderr;
      exitCode.value = res.exitCode;
      duration.value = res.duration;
      report.value = null;
      return;
    }

    stdout.value = res.stdout;
    stderr.value = res.stderr;
    exitCode.value = res.exitCode;
    duration.value = res.duration;
    report.value = res.report || null;
  } catch (err: any) {
    stdout.value = '';
    stderr.value = `Execution Error: ${err?.message || err}`;
    exitCode.value = 255;
  } finally {
    if (busyUiTimer) {
      clearTimeout(busyUiTimer);
      busyUiTimer = null;
    }
    if (activeRunId === runId) {
      activeRunId = 0;
    }
    showStopButton.value = false;
    isRunning.value = false;

    const remaining = Math.max(0, 240 - (performance.now() - runStartedAt));
    if (remaining > 0) {
      minFeedbackTimer = setTimeout(() => {
        minFeedbackTimer = null;
        if (!isRunning.value) {
          isBriefBusy.value = false;
        }
      }, remaining);
    } else {
      isBriefBusy.value = false;
    }
  }
}

async function loadTransformOutput(view: 'compiled' | 'transformed') {
  currentView.value = view;
  if (isTransforming.value) return;
  if (view === 'transformed' && transformedCode.value) return;
  if (view === 'compiled' && compiledCode.value) return;

  const codeToTransform = editableCode.value || sourceCode.value || extractCode();
  if (!codeToTransform) return;

  isTransforming.value = true;
  const engine = getTypePHPEngine(site.value.base || '/');
  try {
    const cleanConfig = JSON.parse(JSON.stringify(localConfig.value));
    const runFiles = isMultiFile.value
      ? editableFiles.value
      : (isTphpMode.value ? { [effectiveSingleFileName.value]: codeToTransform } : undefined);
    const runActiveFile = isMultiFile.value ? activeFile.value : effectiveSingleFileName.value;
    const res = await engine.transform(codeToTransform, cleanConfig, runFiles, runActiveFile);
    transformedCode.value = res.transformedCode;
    compiledCode.value = res.compiledPhp ?? '';
  } catch (err: any) {
    const msg = `// AST Transformation Error: ${err?.message || err}`;
    if (view === 'compiled') {
      compiledCode.value = msg;
    } else {
      transformedCode.value = msg;
    }
  } finally {
    isTransforming.value = false;
  }
}

function toggleTransformedView() {
  return loadTransformOutput('transformed');
}

function toggleCompiledView() {
  return loadTransformOutput('compiled');
}

function copyCode() {
  const text = currentView.value === 'transformed' ? transformedCode.value : currentView.value === 'compiled' ? compiledCode.value : (editableCode.value || sourceCode.value);
  navigator.clipboard.writeText(text).then(() => {
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 2000);
  });
}
</script>

<style scoped>
.typephp-snippet-card {
  margin: 20px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-code-block-bg, var(--vp-c-bg-soft));
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.05);
  position: relative;
}

.snippet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 12px;
  background: var(--vp-c-bg-mute);
  border-top-left-radius: 7px;
  border-top-right-radius: 7px;
  border-bottom: 1px solid var(--vp-c-divider);
  gap: 8px;
  min-height: 38px;
  box-sizing: border-box;
}

.snippet-file-tabs-wrap {
  display: flex;
  align-items: stretch;
  background: var(--vp-c-bg-alt);
  border-bottom: 1px solid var(--vp-c-divider);
  min-width: 0;
  overflow: hidden;
}

.snippet-file-tabs {
  display: flex;
  align-items: stretch;
  flex: 1 1 auto;
  min-width: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  padding: 0 6px;
}

.snippet-file-tabs::-webkit-scrollbar {
  display: none;
}

.snippet-tabs-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  width: 26px;
  padding: 0;
  border: none;
  background: var(--vp-c-bg-alt);
  color: var(--vp-c-text-2);
  cursor: pointer;
  flex-shrink: 0;
  z-index: 2;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.snippet-tabs-nav.prev {
  border-right: 1px solid var(--vp-c-divider);
  box-shadow: 4px 0 8px -4px rgba(0, 0, 0, 0.18);
}

.snippet-tabs-nav.next {
  border-left: 1px solid var(--vp-c-divider);
  box-shadow: -4px 0 8px -4px rgba(0, 0, 0, 0.18);
}

@media (hover: hover) {
  .snippet-tabs-nav:hover {
    color: var(--vp-c-brand-1);
    background: var(--vp-c-bg-soft);
  }
}

@media (max-width: 640px) {
  .snippet-tabs-nav {
    width: 30px;
  }
}

.snippet-file-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: none;
  border-right: 1px solid var(--vp-c-divider);
  background: transparent;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.snippet-file-tab:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
}

.snippet-file-tab.active {
  color: var(--vp-c-text-1);
  background: var(--vp-code-block-bg, var(--vp-c-bg-soft));
  font-weight: 600;
  box-shadow: inset 0 2px 0 var(--vp-c-brand-1);
}

.snippet-file-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.snippet-file-dot.entry {
  background: var(--vp-c-brand-1);
}

.snippet-file-dot.php {
  background: #818cf8;
}

.snippet-file-dot.tphp {
  background: #06b6d4;
}

.snippet-file-dot.stub {
  background: #a855f7;
}

.snippet-file-dot.vendor {
  background: #64748b;
}

.snippet-file-badge {
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 4px;
  border-radius: 3px;
}

.snippet-file-badge.tphp {
  background: rgba(6, 182, 212, 0.15);
  color: #06b6d4;
}

.snippet-file-badge.stub {
  background: rgba(168, 85, 247, 0.15);
  color: #a855f7;
}

.snippet-file-badge.vendor {
  background: rgba(100, 116, 139, 0.18);
  color: var(--vp-c-text-3);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
}

.title-cluster {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  overflow: hidden;
}

.php-icon {
  color: var(--vp-c-brand-1);
  flex-shrink: 0;
}

.snippet-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: var(--vp-font-family-mono);
}

.snippet-config-badges {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.config-badge-pill {
  font-size: 9.5px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
  background: rgba(59, 130, 246, 0.12);
  border: 1px solid rgba(59, 130, 246, 0.25);
  border-radius: 4px;
  padding: 1px 5px;
  white-space: nowrap;
  font-family: var(--vp-font-family-mono);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.actions-cluster {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.view-pill-group {
  display: inline-flex;
  border: 1px solid var(--vp-c-divider);
  border-radius: 4px;
  overflow: hidden;
  background: var(--vp-c-bg);
  flex-shrink: 0;
}

.view-pill-btn {
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 600;
  border: none;
  background: transparent;
  color: var(--vp-c-text-2);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.view-pill-btn.active {
  background: var(--vp-c-brand-1);
  color: #fff;
}

.view-label-desktop {
  display: inline;
}

.view-label-mobile {
  display: none;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 4px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-2);
  cursor: pointer;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.icon-btn:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
}

.icon-btn.reset-btn {
  color: #f59e0b;
  border-color: rgba(245, 158, 11, 0.3);
  background: rgba(245, 158, 11, 0.08);
}

.icon-btn.reset-btn:hover {
  border-color: #f59e0b;
  color: #d97706;
}

.run-snippet-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  height: 24px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 4px;
  border: none;
  background: var(--vp-c-brand-1);
  color: #fff;
  cursor: pointer;
  transition: all 0.15s ease;
  flex-shrink: 0;
  white-space: nowrap;
}

.run-snippet-btn:hover:not(:disabled) {
  background: var(--vp-c-brand-2);
}

.run-snippet-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.run-btn-spinner {
  width: 11px;
  height: 11px;
  box-sizing: border-box;
  border: 1.5px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
  flex-shrink: 0;
}

.stop-snippet-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  height: 24px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 4px;
  border: none;
  background: #dc2626;
  color: #fff;
  cursor: pointer;
  transition: background-color 0.15s ease;
  flex-shrink: 0;
  white-space: nowrap;
}

.stop-snippet-btn:hover {
  background: #ef4444;
}

.stop-snippet-btn .stop-icon-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  flex-shrink: 0;
}

.stop-snippet-btn .snippet-spin {
  display: block;
  animation: spin 0.8s linear infinite;
}

.stop-snippet-btn .stop-square {
  position: absolute;
  width: 4.5px;
  height: 4.5px;
  border-radius: 1px;
  background: #ffffff;
  pointer-events: none;
}

.snippet-body {
  position: relative;
  background: var(--vp-code-block-bg, var(--vp-c-bg-soft));
  overflow: hidden;
}

.snippet-editor-pane {
  width: 100%;
  position: relative;
  overflow: hidden;
  --tp-editor-bg: var(--vp-code-block-bg, var(--vp-c-bg-soft));
  --playground-font-size: var(--vp-code-font-size, 13px);
}

.snippet-editor-pane :deep(.playground-editor-wrapper),
.snippet-editor-pane :deep(.code-editor-element),
.snippet-editor-pane :deep(.cm-editor) {
  height: auto !important;
}

.snippet-editor-pane :deep(.cm-editor) {
  font-size: var(--vp-code-font-size, 13px) !important;
  line-height: var(--vp-code-line-height, 1.7) !important;
}

.snippet-editor-pane :deep(.cm-scroller),
.snippet-editor-pane :deep(.cm-content),
.snippet-editor-pane :deep(.cm-gutters),
.snippet-editor-pane :deep(.cm-gutterElement) {
  font-size: inherit !important;
  line-height: var(--vp-code-line-height, 1.7) !important;
}

.snippet-editor-pane :deep(.cm-scroller) {
  overflow-x: auto !important;
  overflow-y: hidden !important;
}

.snippet-editor-pane :deep(.cm-content) {
  padding: 18px 0 !important;
}

.snippet-editor-pane :deep(.cm-line) {
  padding: 0 20px 0 18px !important;
}

.snippet-editor-pane :deep(.cm-foldGutter) {
  display: none !important;
}

.snippet-editor-pane :deep(.cm-gutters) {
  width: 34px !important;
  min-width: 34px !important;
  background-color: var(--vp-code-block-bg, var(--vp-c-bg-soft)) !important;
  color: var(--vp-code-line-number-color, var(--vp-c-text-3)) !important;
  box-sizing: border-box !important;
}

.snippet-editor-pane :deep(.cm-lineNumbers) {
  width: 100% !important;
}

.snippet-editor-pane :deep(.cm-lineNumbers .cm-gutterElement) {
  width: 100% !important;
  min-width: 0 !important;
  padding: 0 !important;
  text-align: center !important;
}

.code-view-pane {
  position: relative;
  margin: 0 !important;
  padding: 0 !important;
  background: transparent !important;
}

.slot-content :deep(div[class*='language-']),
.vp-doc .typephp-snippet-card div[class*='language-'] {
  margin: 0 !important;
  border-radius: 0 !important;
  border: none !important;
  background: transparent !important;
}

.slot-content :deep(button.copy),
.typephp-snippet-card :deep(span.lang),
.typephp-snippet-card .lang-badge {
  display: none !important;
}

.transform-loading-state {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 20px 18px 52px;
  font-size: 12px;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
}

.transform-loading-text {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.transform-status-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.boot-percent {
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  color: var(--vp-c-brand-1);
}

.cold-start-tag {
  font-size: 10px;
  font-family: var(--vp-font-family-base);
  font-weight: 600;
  color: var(--vp-c-text-3);
  background: var(--vp-c-bg-mute);
  border: 1px solid var(--vp-c-divider);
  padding: 1px 6px;
  border-radius: 4px;
}

.line-numbers-wrapper {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  z-index: 5;
  width: 34px !important;
  text-align: center;
  padding: 18px 0 !important;
  font-family: var(--vp-font-family-mono);
  font-size: var(--vp-code-font-size, 13px);
  line-height: var(--vp-code-line-height, 1.7);
  color: var(--vp-code-line-number-color, var(--vp-c-text-3));
  border-right: 1px solid var(--vp-c-divider);
  background-color: var(--vp-code-block-bg, var(--vp-c-bg-soft)) !important;
  user-select: none;
  box-sizing: border-box;
}

.line-number {
  display: block;
}

.snippet-pre,
.snippet-pre code {
  font-variant-ligatures: none;
  font-feature-settings: "liga" 0, "calt" 0;
}

.snippet-pre {
  margin: 0 !important;
  padding: 18px 20px 18px 52px !important;
  background: transparent !important;
  font-family: var(--vp-font-family-mono);
  font-size: var(--vp-code-font-size, 13px);
  line-height: var(--vp-code-line-height, 1.7);
  overflow-x: auto;
  box-sizing: border-box;
  color: #1d2023 !important;
}

:global(html.dark) .snippet-pre {
  color: #cbd3dd !important;
}

.snippet-pre code {
  display: block;
  width: fit-content;
  min-width: 100%;
}

.spinner {
  width: 9px;
  height: 9px;
  border: 1.5px solid rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.spinner.dark {
  border-color: rgba(59, 130, 246, 0.2);
  border-top-color: var(--vp-c-brand-1);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 768px) {
  .snippet-header {
    flex-direction: column !important;
    align-items: stretch !important;
    padding: 7px 10px !important;
    gap: 6px !important;
    height: auto !important;
  }

  .header-left {
    width: 100% !important;
    justify-content: space-between !important;
  }

  .header-right {
    width: 100% !important;
    justify-content: space-between !important;
    gap: 6px !important;
  }

  .line-numbers-wrapper {
    padding: 14px 0 !important;
  }

  .snippet-pre {
    padding: 14px 14px 14px 44px !important;
  }

  .snippet-editor-pane :deep(.cm-content) {
    padding: 14px 0 !important;
  }

  .snippet-editor-pane :deep(.cm-line) {
    padding: 0 14px 0 10px !important;
  }
}

@media (max-width: 560px) {
  .view-label-desktop {
    display: none !important;
  }

  .view-label-mobile {
    display: inline !important;
  }

  .snippet-header {
    padding: 6px 8px !important;
  }

  .view-pill-btn {
    padding: 2px 5px !important;
    font-size: 9.5px !important;
  }

  .actions-cluster {
    gap: 4px !important;
  }

  .icon-btn {
    width: 22px !important;
    height: 22px !important;
  }

  .icon-btn svg {
    width: 11px !important;
    height: 11px !important;
  }

  .run-snippet-btn,
  .stop-snippet-btn {
    height: 22px !important;
    padding: 0 7px !important;
    font-size: 10.5px !important;
  }

  .actions-cluster :deep(.config-trigger-btn.compact) {
    width: 22px !important;
    height: 22px !important;
  }

  .actions-cluster :deep(.config-trigger-btn.compact svg) {
    width: 11px !important;
    height: 11px !important;
  }
}

@media (max-width: 380px) {
  .snippet-title {
    max-width: 160px !important;
    font-size: 11px !important;
  }

  .line-numbers-wrapper {
    width: 28px !important;
  }

  .snippet-pre {
    padding: 12px 10px 12px 36px !important;
  }

  .snippet-editor-pane :deep(.cm-gutters) {
    width: 28px !important;
    min-width: 28px !important;
  }

  .snippet-editor-pane :deep(.cm-content) {
    padding: 12px 0 !important;
  }

  .snippet-editor-pane :deep(.cm-line) {
    padding: 0 10px 0 8px !important;
  }
}
</style>
