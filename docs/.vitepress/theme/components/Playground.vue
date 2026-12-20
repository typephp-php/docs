<template>
  <div
    class="playground-root"
    data-nosnippet
    :style="{ '--playground-font-size': `${fontSize}px` }"
  >
    <PlaygroundToolbar
      :presets="presets"
      :selected-preset-id="selectedPresetId"
      :snippet-title="snippetTitle"
      :view-mode="viewMode"
      :is-tphp-active="isTphpActive"
      :font-size="fontSize"
      :is-ready="isReady"
      :is-running="isRunning"
      :show-stop="showStopButton"
      :show-busy="isBriefBusy"
      :init-error="initError"
      :worker-status="workerStatus"
      :config="config"
      :has-custom-config="hasCustomConfig"
      :copied-code="copiedCode"
      :copied-link="copiedLink"
      :is-sharing="isSharing"
      :just-saved="justSaved"
      @select-preset="onSelectPreset"
      @update:snippet-title="onTitleUpdate"
      @run="runCode"
      @stop="stopExecution"
      @update:view-mode="viewMode = $event"
      @adjust-font-size="adjustFontSize"
      @copy-code="copyEditorCode"
      @format="formatCode"
      @share="shareSnippet"
      @update:config="config = $event"
      @reset-config="resetConfig"
    />

    <main :class="['playground-workspace', `layout-${effectivePosition}`]">
      <div class="editor-pane">
        <PlaygroundLoadingOverlay
          :is-ready="isReady || hasBootedOnce"
          :init-error="initError"
          :status="workerStatus"
          :progress="workerProgress"
        />

        <PlaygroundFileTabs
          ref="fileTabsRef"
          :file-names="fileNames"
          :active-file="activeFile"
          :entry-file="entryFile"
          @select="onSelectFile"
          @add="onAddFile"
          @delete="onDeleteFile"
          @rename="onRenameFile"
          @reorder="onReorderFiles"
        />

        <div class="editor-surface">
          <PlaygroundEditor
            ref="editorRef"
            :model-value="viewMode === 'source' ? activeCode : (viewMode === 'compiled' ? compiledPhp : transformedCode)"
            :read-only="viewMode !== 'source'"
            :read-only-badge="viewMode === 'compiled'
              ? 'Compiled PHP 8.2+ · 1:1 Line Numbers (Read-Only)'
              : 'Zero Line-Drift Optimized Transform Code (Read-Only)'"
            :font-size="fontSize"
            :project-files="files"
            :active-file="activeFile"
            :diagnostics="viewMode === 'source' ? diagnostics : []"
            :wasm-symbols="wasmSymbols"
            :complete-tphp="completeTphp"
            @update:model-value="onCodeUpdate"
            @run="runCode"
            @save="saveDraftNow"
            @navigate="onNavigateToDefinition"
          />
        </div>
      </div>

      <PlaygroundOutput
        ref="outputDrawerRef"
        :position="effectivePosition"
        :stdout="stdout"
        :stderr="stderr"
        :exit-code="exitCode"
        :duration="duration"
        :status-message="workerStatus"
        :is-running="isRunning"
        :show-stop="showStopButton"
        :report="report"
        :is-report-mode-active="config.onViolation === 'report'"
        :report-view-mode="reportViewMode"
        :available-files="fileNames"
        @clear="clearConsole"
        @clear-report="clearReport"
        @update:report-view-mode="onReportViewModeUpdate"
        @toggle-position="toggleLayoutPosition"
        @jump-to-line="onJumpToLocation"
      />
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useData } from 'vitepress';
import LZString from 'lz-string';
import {
  PLAYGROUND_PRESETS,
  DEFAULT_PLAYGROUND_CONFIG,
  DEFAULT_INLINE_VARS_CONFIG,
  type PlaygroundConfig,
  type InlineVarsConfig,
  type AuditReportDocument,
} from '../presets';
import PlaygroundToolbar from './PlaygroundToolbar.vue';
import PlaygroundFileTabs from './PlaygroundFileTabs.vue';
import PlaygroundLoadingOverlay from './PlaygroundLoadingOverlay.vue';
import PlaygroundEditor, { type EditorDiagnostic } from './PlaygroundEditor.vue';
import type { WasmProjectSymbols } from './scripts/php-symbol-index';
import type { DefinitionTarget } from './scripts/phpdoc-goto-definition';
import PlaygroundOutput from './PlaygroundOutput.vue';

const isSharing = ref<boolean>(false);
const rawBaseUrl =
  (import.meta as any).env?.VITE_SUPABASE_URL || 'https://ymwxequwisttbyfjojvw.supabase.co';
const cleanBaseUrl = rawBaseUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');

const SUPABASE_ANON_KEY =
  (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || 'sb_publishable_VvLekZu1GqzSLXdrVzn8uA_syEEB3CM';

const SUPABASE_ENDPOINT = `${cleanBaseUrl}/rest/v1/snippets`;

const DRAFT_CODE_KEY = 'typephp_playground_draft_code';
const DRAFT_FILES_KEY = 'typephp_playground_draft_files';
const DRAFT_ACTIVE_FILE_KEY = 'typephp_playground_draft_active_file';
const DRAFT_TITLE_KEY = 'typephp_playground_draft_title';
const DRAFT_PRESET_KEY = 'typephp_playground_draft_preset';
const DRAFT_REPORT_VIEW_KEY = 'typephp_playground_report_view_mode';

const presets = PLAYGROUND_PRESETS;
const selectedPresetId = ref<string>(presets[0]?.id ?? '');
const snippetTitle = ref<string>(presets[0]?.name ?? 'Runtime Reified Generics');
const files = ref<Record<string, string>>(
  presets[0]?.files
    ? { ...presets[0].files }
    : { 'index.php': presets[0]?.code ?? '<?php\n' }
);
const activeFile = ref<string>('index.php');

const isTphpFile = (name: string) => name.toLowerCase().endsWith('.tphp');

const entryFile = computed<string>(() => {
  if (files.value['index.tphp'] !== undefined) return 'index.tphp';
  if (files.value['index.php'] !== undefined) return 'index.php';
  return Object.keys(files.value)[0] ?? 'index.php';
});
const isTphpActive = computed<boolean>(() => isTphpFile(activeFile.value));

const fileNames = computed<string[]>(() => {
  const keys = Object.keys(files.value);
  return keys.sort((a, b) => {
    if (a === entryFile.value) return -1;
    if (b === entryFile.value) return 1;
    return 0;
  });
});

const activeCode = computed<string>(() => files.value[activeFile.value] ?? '');

const viewMode = ref<'source' | 'compiled' | 'xray'>('source');
const reportViewMode = ref<'cards' | 'json'>('cards');
const layoutPosition = ref<'bottom' | 'side'>('side');
const windowWidth = ref<number>(typeof window !== 'undefined' ? window.innerWidth : 1200);

const outputDrawerRef = ref<InstanceType<typeof PlaygroundOutput> | null>(null);
const editorRef = ref<InstanceType<typeof PlaygroundEditor> | null>(null);
const fileTabsRef = ref<InstanceType<typeof PlaygroundFileTabs> | null>(null);

const fontSize = ref<number>(13.5);

const isReady = ref<boolean>(false);
const hasBootedOnce = ref<boolean>(false);
const isRunning = ref<boolean>(false);
const isBriefBusy = ref<boolean>(false);
const showStopButton = ref<boolean>(false);
const initError = ref<boolean>(false);
const workerStatus = ref<string>('Initializing PHP 8.5 WebAssembly...');
const workerProgress = ref<number>(0);

const stdout = ref<string>('');
const stderr = ref<string>('');
const exitCode = ref<number | null>(null);
const duration = ref<string>('');
const transformedCode = ref<string>('');
const compiledPhp = ref<string>('');
const report = ref<AuditReportDocument | null>(null);
const diagnostics = ref<EditorDiagnostic[]>([]);
const wasmSymbols = shallowRef<WasmProjectSymbols | null>(null);

const copiedLink = ref<boolean>(false);
const copiedCode = ref<boolean>(false);
const justSaved = ref<boolean>(false);

const config = ref<PlaygroundConfig>({
  ...DEFAULT_PLAYGROUND_CONFIG,
  inlineVars: { ...DEFAULT_INLINE_VARS_CONFIG }
});

const hasCustomConfig = computed<boolean>(() => {
  const iv = config.value.inlineVars || DEFAULT_INLINE_VARS_CONFIG;
  const isInlineVarsCustom =
    iv.properties !== DEFAULT_INLINE_VARS_CONFIG.properties ||
    iv.generics !== DEFAULT_INLINE_VARS_CONFIG.generics ||
    iv.callables !== DEFAULT_INLINE_VARS_CONFIG.callables ||
    iv.scalars !== DEFAULT_INLINE_VARS_CONFIG.scalars ||
    iv.arrays !== DEFAULT_INLINE_VARS_CONFIG.arrays ||
    iv.objects !== DEFAULT_INLINE_VARS_CONFIG.objects;

  return (
    config.value.enabled !== DEFAULT_PLAYGROUND_CONFIG.enabled ||
    config.value.eliminateStaticallyProvenChecks !== DEFAULT_PLAYGROUND_CONFIG.eliminateStaticallyProvenChecks ||
    config.value.onViolation !== DEFAULT_PLAYGROUND_CONFIG.onViolation ||
    config.value.redactValues !== DEFAULT_PLAYGROUND_CONFIG.redactValues ||
    config.value.ignoreTraceDepth !== DEFAULT_PLAYGROUND_CONFIG.ignoreTraceDepth ||
    config.value.arrayValidation !== DEFAULT_PLAYGROUND_CONFIG.arrayValidation ||
    config.value.strictReturnGenericInvariance !== DEFAULT_PLAYGROUND_CONFIG.strictReturnGenericInvariance ||
    config.value.respectNativeNullability !== DEFAULT_PLAYGROUND_CONFIG.respectNativeNullability ||
    config.value.respectIgnoreTags !== DEFAULT_PLAYGROUND_CONFIG.respectIgnoreTags ||
    config.value.magicPropertyReads !== DEFAULT_PLAYGROUND_CONFIG.magicPropertyReads ||
    isInlineVarsCustom
  );
});

const { site } = useData();
let worker: Worker | null = null;
let saveDraftTimer: ReturnType<typeof setTimeout> | null = null;
let savedBadgeTimer: ReturnType<typeof setTimeout> | null = null;
let lintTimer: ReturnType<typeof setTimeout> | null = null;
let busyUiTimer: ReturnType<typeof setTimeout> | null = null;
let minFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
let lintRevision = 0;
const pendingCompletes = new Map<number, (v: any) => void>();
let completeSeq = 0;

function completeTphp(code: string, activeFile: string, files: Record<string, string>, line0: number, utf16Col: number) {
  return new Promise<any>((resolve) => {
    if (!worker || !isReady.value) {
      resolve({ from: 0, to: 0, inTypePosition: false, items: [] });
      return;
    }
    const requestId = ++completeSeq;
    pendingCompletes.set(requestId, resolve);
    worker.postMessage({ action: 'COMPLETE', code, activeFile, files, line: line0, character: utf16Col, requestId });
  });
}
let runSequence = 0;
let activeRunId = 0;
let lastRunTimestamp = 0;
let runStartedAt = 0;
let streamUnlocked = false;
let bufferedStdout = '';
let bufferedStderr = '';

function finishRunBusyFeedback() {
  if (busyUiTimer) {
    clearTimeout(busyUiTimer);
    busyUiTimer = null;
  }
  showStopButton.value = false;
  isRunning.value = false;

  const remaining = Math.max(0, 240 - (performance.now() - runStartedAt));
  if (minFeedbackTimer) {
    clearTimeout(minFeedbackTimer);
    minFeedbackTimer = null;
  }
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

const effectivePosition = computed<'bottom' | 'side'>(() => {
  return windowWidth.value < 960 ? 'bottom' : layoutPosition.value;
});

function sanitizeFileMap(raw: unknown, order?: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && typeof val === 'string' && key.trim()) {
      result[key.trim()] = val;
    }
  }
  const keys = Object.keys(result);
  if (keys.length === 0) return null;
  const primaryEntry = result['index.tphp'] !== undefined
    ? 'index.tphp'
    : result['index.php'] !== undefined
      ? 'index.php'
      : keys.length === 1 && keys[0].toLowerCase().endsWith('.tphp')
        ? 'index.tphp'
        : 'index.php';
  if (result[primaryEntry] === undefined) {
    if (keys.length === 1) {
      result[primaryEntry] = result[keys[0]];
      delete result[keys[0]];
    } else {
      result[primaryEntry] = `<?php\n\ndeclare(strict_types=1);\n`;
    }
  }
  const ordered: Record<string, string> = { [primaryEntry]: result[primaryEntry] };
  if (Array.isArray(order)) {
    for (const item of order) {
      if (typeof item === 'string' && item !== primaryEntry && result[item] !== undefined) {
        ordered[item] = result[item];
      }
    }
  }
  for (const [k, v] of Object.entries(result)) {
    if (ordered[k] === undefined) {
      ordered[k] = v;
    }
  }
  return ordered;
}

function handleWindowResize() {
  windowWidth.value = window.innerWidth;
}

function handleGlobalKeyDown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    runCode();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveDraftNow();
  }
}

function writeDraftToStorage() {
  localStorage.setItem(DRAFT_FILES_KEY, JSON.stringify(files.value));
  localStorage.setItem(DRAFT_ACTIVE_FILE_KEY, activeFile.value);
  localStorage.setItem(DRAFT_CODE_KEY, files.value['index.php'] ?? '');
  localStorage.setItem(DRAFT_TITLE_KEY, snippetTitle.value);
  localStorage.setItem(DRAFT_PRESET_KEY, selectedPresetId.value);
}

function persistDraft() {
  if (saveDraftTimer) clearTimeout(saveDraftTimer);
  saveDraftTimer = setTimeout(() => {
    try {
      writeDraftToStorage();
    } catch {}
  }, 350);
}

function saveDraftNow() {
  if (saveDraftTimer) {
    clearTimeout(saveDraftTimer);
    saveDraftTimer = null;
  }
  try {
    writeDraftToStorage();
  } catch {}
  justSaved.value = true;
  if (savedBadgeTimer) clearTimeout(savedBadgeTimer);
  savedBadgeTimer = setTimeout(() => {
    justSaved.value = false;
  }, 1500);
}

function onReportViewModeUpdate(mode: 'cards' | 'json') {
  reportViewMode.value = mode;
  try {
    localStorage.setItem(DRAFT_REPORT_VIEW_KEY, mode);
  } catch {}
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

function applyConfigDelta(delta?: Partial<PlaygroundConfig>): PlaygroundConfig {
  if (!delta || typeof delta !== 'object') {
    return {
      ...DEFAULT_PLAYGROUND_CONFIG,
      inlineVars: { ...DEFAULT_INLINE_VARS_CONFIG },
    };
  }

  const cleanDelta: any = { ...delta };
  delete cleanDelta.__files;
  delete cleanDelta.__fileOrder;

  return {
    ...DEFAULT_PLAYGROUND_CONFIG,
    ...cleanDelta,
    inlineVars: {
      ...DEFAULT_INLINE_VARS_CONFIG,
      ...(cleanDelta.inlineVars || {}),
    },
  };
}

function isMultiFile(): boolean {
  return Object.keys(files.value).length > 1;
}

onMounted(async () => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.add('playground-active');
  }

  window.addEventListener('resize', handleWindowResize);
  window.addEventListener('keydown', handleGlobalKeyDown);

  try {
    const savedSize = localStorage.getItem('typephp_playground_fontsize');
    if (savedSize) {
      const parsed = parseFloat(savedSize);
      if (parsed >= 11 && parsed <= 20) fontSize.value = parsed;
    }

    const savedPos = localStorage.getItem('typephp_playground_dock');
    if (savedPos === 'side' || savedPos === 'bottom') layoutPosition.value = savedPos;

    const savedConfig = localStorage.getItem('typephp_playground_config');
    if (savedConfig) {
      const parsed = JSON.parse(savedConfig);
      if (parsed && typeof parsed === 'object') {
        config.value = applyConfigDelta(parsed);
      }
    }

    const savedReportView = localStorage.getItem(DRAFT_REPORT_VIEW_KEY);
    if (savedReportView === 'cards' || savedReportView === 'json') {
      reportViewMode.value = savedReportView;
    }
  } catch {}

  let restoredFromHash = false;
  const hash = window.location.hash;

  if (hash.startsWith('#r=')) {
    const snippetId = hash.substring(3).trim();
    if (snippetId) {
      try {
        workerStatus.value = `Loading snippet #${snippetId}...`;
        const res = await fetch(`${SUPABASE_ENDPOINT}?id=eq.${encodeURIComponent(snippetId)}&select=*`, {
          headers: {
            apikey: SUPABASE_ANON_KEY,
          },
        });

        if (res.ok) {
          const items = await res.json();
          if (Array.isArray(items) && items.length > 0) {
            const data = items[0];
            const restoredFiles = sanitizeFileMap(data.config?.__files, data.config?.__fileOrder);
            if (restoredFiles) {
              files.value = restoredFiles;
              activeFile.value = entryFile.value;
              restoredFromHash = true;
            } else if (typeof data.code === 'string') {
              files.value = { 'index.php': data.code };
              activeFile.value = entryFile.value;
              restoredFromHash = true;
            }

            if (restoredFromHash) {
              if (data.title && typeof data.title === 'string') {
                snippetTitle.value = data.title;
              }
              if (data.report_view_mode === 'cards' || data.report_view_mode === 'json') {
                reportViewMode.value = data.report_view_mode;
              }
              config.value = applyConfigDelta(data.config);
              selectedPresetId.value = 'custom';
            }
          }
        }
      } catch (err) {
        console.error('[Playground] Failed to load snippet from Supabase:', err);
      }
    }
  } else if (hash.startsWith('#p=') || hash.startsWith('#preset=')) {
    const presetId = decodeURIComponent(hash.startsWith('#p=') ? hash.substring(3) : hash.substring(8));
    const matched = presets.find((p) => p.id === presetId);
    if (matched) {
      onSelectPreset(matched.id);
      restoredFromHash = true;
    }
  } else if (hash.startsWith('#c=') || hash.startsWith('#code=')) {
    const isLegacy = hash.startsWith('#code=');
    const rawCompressed = hash.substring(isLegacy ? 6 : 3);

    try {
      const decompressed = LZString.decompressFromEncodedURIComponent(rawCompressed);
      if (decompressed) {
        try {
          const parsed = JSON.parse(decompressed);

          if (parsed && typeof parsed === 'object' && (typeof parsed.c === 'string' || parsed.f)) {
            const restoredFiles = sanitizeFileMap(parsed.f);
            files.value = restoredFiles || { 'index.php': parsed.c };
            activeFile.value = entryFile.value;
            if (typeof parsed.t === 'string') snippetTitle.value = parsed.t;
            if (parsed.r === 'j') reportViewMode.value = 'json';
            config.value = applyConfigDelta(parsed.g);
            selectedPresetId.value = 'custom';
            restoredFromHash = true;
          } else if (parsed && typeof parsed === 'object' && typeof parsed.code === 'string') {
            files.value = { 'index.php': parsed.code };
            activeFile.value = entryFile.value;
            if (typeof parsed.title === 'string' && parsed.title.trim()) {
              snippetTitle.value = parsed.title;
            }
            if (parsed.reportViewMode === 'cards' || parsed.reportViewMode === 'json') {
              reportViewMode.value = parsed.reportViewMode;
            }
            if (parsed.config) {
              config.value = applyConfigDelta(parsed.config);
            }
            selectedPresetId.value = 'custom';
            restoredFromHash = true;
          } else {
            files.value = { 'index.php': decompressed };
            activeFile.value = entryFile.value;
            selectedPresetId.value = 'custom';
            restoredFromHash = true;
          }
        } catch {
          files.value = { 'index.php': decompressed };
          activeFile.value = entryFile.value;
          selectedPresetId.value = 'custom';
          restoredFromHash = true;
        }
      }
    } catch (e) {
      console.error('[Playground] Failed to decompress URL hash:', e);
    }
  }

  if (!restoredFromHash) {
    try {
      const savedFilesRaw = localStorage.getItem(DRAFT_FILES_KEY);
      const parsedDraftFiles = savedFilesRaw ? sanitizeFileMap(JSON.parse(savedFilesRaw)) : null;
      if (parsedDraftFiles) {
        files.value = parsedDraftFiles;
        const savedActive = localStorage.getItem(DRAFT_ACTIVE_FILE_KEY);
        activeFile.value = savedActive && parsedDraftFiles[savedActive] !== undefined ? savedActive : entryFile.value;
        snippetTitle.value = localStorage.getItem(DRAFT_TITLE_KEY) || snippetTitle.value;
        selectedPresetId.value = localStorage.getItem(DRAFT_PRESET_KEY) || 'custom';
      } else {
        const savedDraftCode = localStorage.getItem(DRAFT_CODE_KEY);
        if (savedDraftCode && savedDraftCode.trim()) {
          files.value = { 'index.php': savedDraftCode };
          activeFile.value = entryFile.value;
          snippetTitle.value = localStorage.getItem(DRAFT_TITLE_KEY) || snippetTitle.value;
          selectedPresetId.value = localStorage.getItem(DRAFT_PRESET_KEY) || 'custom';
        }
      }
    } catch {}
  }

  spawnWorker(true);
});

function spawnWorker(autoRunOnReady: boolean) {
  try {
    const activeWorker = new Worker(
      new URL('../workers/playground.worker.ts', import.meta.url),
      { type: 'module' }
    );
    worker = activeWorker;

    activeWorker.onerror = (err) => {
      if (worker !== activeWorker) return;
      const errorEvent = err as ErrorEvent;
      const errorMsg = errorEvent.message || (err as any)?.error?.message || 'Worker thread failed to execute';
      initError.value = true;
      activeRunId = 0;
      finishRunBusyFeedback();
      workerStatus.value = `Worker Error: ${errorMsg}`;
      stderr.value = `Worker Error: ${errorMsg}\nLocation: ${errorEvent.filename || 'playground.worker.ts'}:${errorEvent.lineno || 0}\n\nCheck browser DevTools (F12) Console for details.`;
    };

    activeWorker.onmessage = (event: MessageEvent) => {
      if (worker !== activeWorker) return;
      const data = event.data;

      switch (data.type) {
        case 'STATUS':
          workerStatus.value = data.message;
          if (typeof data.progress === 'number') {
            workerProgress.value = data.progress;
          }
          break;

        case 'READY':
          isReady.value = true;
          hasBootedOnce.value = true;
          workerProgress.value = 100;
          workerStatus.value = `Ready (${data.version})`;
          triggerTransform();
          scheduleLint(true);
          if (autoRunOnReady) {
            runCode();
          }
          break;

        case 'INIT_ERROR':
          initError.value = true;
          activeRunId = 0;
          finishRunBusyFeedback();
          workerStatus.value = `Init Failed: ${data.error}`;
          stderr.value = `Engine Initialization Error: ${data.error}`;
          break;

        case 'RUN_STREAM_CHUNK':
          if (data.runId === activeRunId && typeof data.chunk === 'string') {
            if (!streamUnlocked) {
              if (data.stream === 'stdout') bufferedStdout += data.chunk;
              else if (data.stream === 'stderr') bufferedStderr += data.chunk;
              break;
            }
            if (data.stream === 'stdout') {
              stdout.value += data.chunk;
            } else if (data.stream === 'stderr') {
              stderr.value += data.chunk;
            }
          }
          break;

        case 'RUN_RESULT':
          if (typeof data.runId === 'number' && data.runId !== activeRunId) break;
          activeRunId = 0;
          finishRunBusyFeedback();
          stdout.value = data.stdout;
          stderr.value = data.stderr;
          exitCode.value = data.exitCode;
          duration.value = data.duration;
          report.value = data.report || null;
          break;

        case 'REPORT_CLEARED':
          report.value = null;
          break;

        case 'TRANSFORM_RESULT':
          transformedCode.value = data.transformedCode;
          compiledPhp.value = data.compiledPhp ?? '';
          break;

        case 'FORMAT_RESULT':
          if (data.file === activeFile.value && typeof data.formattedCode === 'string' && data.formattedCode !== activeCode.value) {
            onCodeUpdate(data.formattedCode);
          }
          break;

        case 'COMPLETE_RESULT': {
          const resolveComplete = pendingCompletes.get(data.requestId);
          if (resolveComplete) {
            pendingCompletes.delete(data.requestId);
            resolveComplete({
              from: typeof data.from === 'number' ? data.from : 0,
              to: typeof data.to === 'number' ? data.to : 0,
              inTypePosition: Boolean(data.inTypePosition),
              items: Array.isArray(data.items) ? data.items : [],
            });
          }
          break;
        }

        case 'LINT_RESULT':
          if (data.file === activeFile.value && data.revision === lintRevision) {
            diagnostics.value = Array.isArray(data.diagnostics) ? data.diagnostics : [];
            if (data.symbols) {
              wasmSymbols.value = data.symbols;
            }
          }
          break;
      }
    };

    const base = site.value.base || '/docs/';
    const absoluteBase = new URL(base, window.location.origin).href;

    activeWorker.postMessage({ action: 'INIT', baseUrl: absoluteBase });
  } catch (err: any) {
    initError.value = true;
    isRunning.value = false;
    workerStatus.value = `Failed to spawn worker: ${err?.message || err}`;
    stderr.value = `Worker Initialization Error: ${err?.message || err}`;
  }
}

function stopExecution() {
  if (!isRunning.value) return;

  if (busyUiTimer) {
    clearTimeout(busyUiTimer);
    busyUiTimer = null;
  }
  if (minFeedbackTimer) {
    clearTimeout(minFeedbackTimer);
    minFeedbackTimer = null;
  }
  if (worker) {
    worker.terminate();
    worker = null;
  }
  if (lintTimer) {
    clearTimeout(lintTimer);
    lintTimer = null;
  }

  lastRunTimestamp = 0;
  activeRunId = 0;
  isBriefBusy.value = false;
  showStopButton.value = false;
  isRunning.value = false;
  isReady.value = false;
  initError.value = false;
  workerProgress.value = 0;
  workerStatus.value = 'Restarting PHP 8.5 engine...';

  if (!streamUnlocked) {
    stdout.value = bufferedStdout;
    stderr.value = bufferedStderr;
    bufferedStdout = '';
    bufferedStderr = '';
  }
  report.value = null;
  stderr.value = (stderr.value ? stderr.value.trimEnd() + '\n\n' : '') + 'Execution stopped by user (worker restarted).';
  exitCode.value = 130;

  spawnWorker(false);
}

watch(config, (newConf) => {
  try {
    localStorage.setItem('typephp_playground_config', JSON.stringify(newConf));
  } catch {}
  triggerTransform();
}, { deep: true });

function resetConfig() {
  config.value = {
    ...DEFAULT_PLAYGROUND_CONFIG,
    inlineVars: { ...DEFAULT_INLINE_VARS_CONFIG }
  };
}

function toggleLayoutPosition() {
  const newPos = layoutPosition.value === 'bottom' ? 'side' : 'bottom';
  layoutPosition.value = newPos;
  try {
    localStorage.setItem('typephp_playground_dock', newPos);
  } catch {}
}

function adjustFontSize(delta: number) {
  const newSize = Math.max(11, Math.min(20, fontSize.value + delta));
  fontSize.value = newSize;
  try {
    localStorage.setItem('typephp_playground_fontsize', newSize.toString());
  } catch {}
}

function formatCode() {
  if (viewMode.value !== 'source') return;
  if (isTphpActive.value && worker && isReady.value) {
    worker.postMessage({
      action: 'FORMAT',
      code: activeCode.value,
      activeFile: activeFile.value,
    });
    return;
  }
  (editorRef.value as any)?.autoIndent?.();
}

function onSelectFile(fileName: string) {
  if (files.value[fileName] === undefined) return;
  const wasTphp = isTphpFile(activeFile.value);
  activeFile.value = fileName;
  if (wasTphp && !isTphpFile(fileName) && viewMode.value === 'compiled') {
    viewMode.value = 'source';
  }
  diagnostics.value = [];
  persistDraft();
  triggerTransform();
  scheduleLint(true);
}

function onNavigateToDefinition(target: DefinitionTarget) {
  if (files.value[target.file] === undefined) return;
  if (viewMode.value !== 'source') {
    viewMode.value = 'source';
  }
  if (activeFile.value !== target.file) {
    activeFile.value = target.file;
    diagnostics.value = [];
    persistDraft();
    triggerTransform();
    scheduleLint(true);
  }
  nextTick(() => {
    (editorRef.value as any)?.jumpToLine?.(target.line);
  });
}

function onJumpToLocation(loc: { file: string; line: number }) {
  const resolvedFile =
    files.value[loc.file] !== undefined
      ? loc.file
      : loc.file === 'playground.php' || loc.file === 'playground.tphp'
        ? entryFile.value
        : activeFile.value;

  if (viewMode.value !== 'source') {
    viewMode.value = 'source';
  }
  if (activeFile.value !== resolvedFile && files.value[resolvedFile] !== undefined) {
    activeFile.value = resolvedFile;
    diagnostics.value = [];
    persistDraft();
    triggerTransform();
    scheduleLint(true);
  }
  nextTick(() => {
    (editorRef.value as any)?.jumpToLine?.(loc.line);
  });
}

function onAddFile() {
  const ext = entryFile.value === 'index.tphp' ? '.tphp' : '.php';
  let idx = 2;
  let candidate = `File${idx}${ext}`;
  while (files.value[candidate] !== undefined) {
    idx++;
    candidate = `File${idx}${ext}`;
  }

  files.value = {
    ...files.value,
    [candidate]: `<?php\n\ndeclare(strict_types=1);\n\n`,
  };
  activeFile.value = candidate;
  selectedPresetId.value = 'custom';
  viewMode.value = 'source';
  persistDraft();
  triggerTransform();
  scheduleLint(true);

  nextTick(() => {
    fileTabsRef.value?.startRename(candidate);
  });
}

function onDeleteFile(fileName: string) {
  if (fileName === entryFile.value || files.value[fileName] === undefined) return;
  const updated = { ...files.value };
  delete updated[fileName];
  files.value = updated;
  if (activeFile.value === fileName) {
    activeFile.value = entryFile.value;
  }
  selectedPresetId.value = 'custom';
  persistDraft();
  triggerTransform();
  scheduleLint(true);
}

function onRenameFile(oldName: string, newName: string) {
  if (oldName === entryFile.value || newName === entryFile.value) return;
  if (files.value[oldName] === undefined || files.value[newName] !== undefined) return;

  const updated: Record<string, string> = {};
  for (const [k, v] of Object.entries(files.value)) {
    updated[k === oldName ? newName : k] = v;
  }
  files.value = updated;
  if (activeFile.value === oldName) {
    activeFile.value = newName;
  }
  selectedPresetId.value = 'custom';
  persistDraft();
  triggerTransform();
  scheduleLint(true);
}

function onReorderFiles(newOrder: string[]) {
  const ordered: Record<string, string> = {};
  const ef = entryFile.value;
  if (files.value[ef] !== undefined) {
    ordered[ef] = files.value[ef];
  }
  for (const name of newOrder) {
    if (name !== ef && files.value[name] !== undefined) {
      ordered[name] = files.value[name];
    }
  }
  for (const [k, v] of Object.entries(files.value)) {
    if (ordered[k] === undefined) {
      ordered[k] = v;
    }
  }
  files.value = ordered;
  persistDraft();
}

function onCodeUpdate(newCode: string) {
  files.value = {
    ...files.value,
    [activeFile.value]: newCode,
  };

  const matched = presets.find((p) => p.id === selectedPresetId.value);
  if (matched) {
    const expectedMap = matched.files ? matched.files : { 'index.php': matched.code };
    const currentKeys = Object.keys(files.value);
    const expectedKeys = Object.keys(expectedMap);
    const isSame =
      currentKeys.length === expectedKeys.length &&
      expectedKeys.every((k) => files.value[k] === expectedMap[k]);
    if (!isSame) {
      selectedPresetId.value = 'custom';
    }
  }

  persistDraft();
  triggerTransform();
  scheduleLint(false);
}

function onTitleUpdate(newTitle: string) {
  snippetTitle.value = newTitle;
  persistDraft();
}

function onSelectPreset(presetId: string) {
  selectedPresetId.value = presetId;
  const matched = presets.find((p) => p.id === presetId);
  if (matched) {
    files.value = matched.files
      ? { ...matched.files }
      : { 'index.php': matched.code };
    activeFile.value = entryFile.value;
    snippetTitle.value = matched.name;
    config.value = applyConfigDelta(matched.config);
    viewMode.value = 'source';

    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    persistDraft();
    clearConsole();
    report.value = null;
    diagnostics.value = [];
    wasmSymbols.value = null;
    triggerTransform();
    scheduleLint(true);
    runCode();
  }
}

function runCode() {
  const now = performance.now();
  if (now - lastRunTimestamp < 250 || isRunning.value || !isReady.value) return;
  lastRunTimestamp = now;

  const activeWorker = worker;
  if (!activeWorker) return;

  if (busyUiTimer) {
    clearTimeout(busyUiTimer);
    busyUiTimer = null;
  }
  if (minFeedbackTimer) {
    clearTimeout(minFeedbackTimer);
    minFeedbackTimer = null;
  }

  const runId = ++runSequence;
  activeRunId = runId;
  runStartedAt = now;

  const hasPreviousOutput =
    stdout.value !== '' || stderr.value !== '' || exitCode.value !== null || report.value !== null;

  streamUnlocked = !hasPreviousOutput;
  bufferedStdout = '';
  bufferedStderr = '';

  isBriefBusy.value = true;
  showStopButton.value = false;
  isRunning.value = true;

  if (streamUnlocked) {
    stdout.value = '';
    stderr.value = '';
    exitCode.value = null;
    duration.value = '';
    report.value = null;
  }

  busyUiTimer = setTimeout(() => {
    busyUiTimer = null;
    if (activeRunId !== runId || !isRunning.value) return;
    if (!streamUnlocked) {
      streamUnlocked = true;
      stdout.value = bufferedStdout;
      stderr.value = bufferedStderr;
      bufferedStdout = '';
      bufferedStderr = '';
      exitCode.value = null;
      duration.value = '';
      report.value = null;
    }
    showStopButton.value = true;
  }, 120);

  outputDrawerRef.value?.expand();

  activeWorker.postMessage({
    action: 'RUN',
    runId,
    code: files.value[entryFile.value] ?? '',
    files: JSON.parse(JSON.stringify(files.value)),
    activeFile: activeFile.value,
    config: JSON.parse(JSON.stringify(config.value))
  });
  triggerTransform();
}

function triggerTransform() {
  const activeWorker = worker;
  if (activeWorker && isReady.value && (viewMode.value === 'compiled' || viewMode.value === 'xray')) {
    activeWorker.postMessage({
      action: 'TRANSFORM',
      code: activeCode.value,
      files: JSON.parse(JSON.stringify(files.value)),
      activeFile: activeFile.value,
      config: JSON.parse(JSON.stringify(config.value))
    });
  }
}

function scheduleLint(immediate = false) {
  if (lintTimer) clearTimeout(lintTimer);
  const run = () => {
    const activeWorker = worker;
    if (!activeWorker || !isReady.value) return;
    lintRevision++;
    activeWorker.postMessage({
      action: 'LINT',
      code: activeCode.value,
      files: JSON.parse(JSON.stringify(files.value)),
      activeFile: activeFile.value,
      revision: lintRevision,
    });
  };
  if (immediate) {
    run();
  } else {
    lintTimer = setTimeout(run, 450);
  }
}

watch(viewMode, (mode) => {
  if (mode === 'compiled' || mode === 'xray') {
    triggerTransform();
  } else {
    scheduleLint(true);
  }
});

function clearConsole() {
  stdout.value = '';
  stderr.value = '';
  exitCode.value = null;
  duration.value = '';
}

function clearReport() {
  report.value = null;
  worker?.postMessage({ action: 'CLEAR_REPORT' });
}

function copyEditorCode() {
  const textToCopy = viewMode.value === 'source' ? activeCode.value : viewMode.value === 'compiled' ? compiledPhp.value : transformedCode.value;
  navigator.clipboard.writeText(textToCopy).then(() => {
    copiedCode.value = true;
    setTimeout(() => {
      copiedCode.value = false;
    }, 2000);
  });
}

function generateClientHashUrl(): string {
  const baseUrl = `${window.location.origin}${window.location.pathname}`;

  const compactPayload: any = { c: files.value[entryFile.value] ?? '' };
  if (isMultiFile() || entryFile.value === 'index.tphp') {
    compactPayload.f = files.value;
  }

  const trimmedTitle = snippetTitle.value?.trim();
  if (trimmedTitle && trimmedTitle !== 'Custom Snippet' && trimmedTitle !== 'Untitled Snippet') {
    compactPayload.t = trimmedTitle;
  }

  const delta = getConfigDelta(config.value);
  if (delta) compactPayload.g = delta;
  if (reportViewMode.value === 'json') compactPayload.r = 'j';

  const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(compactPayload));
  return `${baseUrl}#c=${compressed}`;
}

function copyUrlToClipboard(url: string) {
  if (window.history && window.history.replaceState) {
    window.history.replaceState(null, '', url);
  }

  navigator.clipboard.writeText(url).then(() => {
    copiedLink.value = true;
    setTimeout(() => {
      copiedLink.value = false;
    }, 2000);
  });
}

async function shareSnippet() {
  if (isSharing.value) return;
  isSharing.value = true;

  try {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;

    if (selectedPresetId.value && selectedPresetId.value !== 'custom') {
      const matched = presets.find((p) => p.id === selectedPresetId.value);
      if (matched) {
        const expectedMap = matched.files ? matched.files : { 'index.php': matched.code };
        const currentKeys = Object.keys(files.value);
        const expectedKeys = Object.keys(expectedMap);
        const matchesFiles =
          currentKeys.length === expectedKeys.length &&
          expectedKeys.every((k) => (files.value[k] || '').trim() === (expectedMap[k] || '').trim());

        if (matchesFiles && !getConfigDelta(config.value)) {
          copyUrlToClipboard(`${baseUrl}#p=${encodeURIComponent(selectedPresetId.value)}`);
          return;
        }
      }
    }

    const configPayload: any = getConfigDelta(config.value) || {};
    if (isMultiFile() || entryFile.value === 'index.tphp') {
      configPayload.__files = files.value;
      configPayload.__fileOrder = fileNames.value;
    }

    try {
      const res = await fetch(SUPABASE_ENDPOINT, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          code: files.value[entryFile.value] ?? '',
          title: snippetTitle.value || '',
          config: configPayload,
          report_view_mode: reportViewMode.value,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data[0]?.id) {
          copyUrlToClipboard(`${baseUrl}#r=${data[0].id}`);
          return;
        }
      }
    } catch (err) {
      console.error('[Playground] Supabase error, falling back to client hash:', err);
    }

    copyUrlToClipboard(generateClientHashUrl());
  } finally {
    isSharing.value = false;
  }
}

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('playground-active');
  }

  if (saveDraftTimer) clearTimeout(saveDraftTimer);
  if (savedBadgeTimer) clearTimeout(savedBadgeTimer);
  if (lintTimer) clearTimeout(lintTimer);
  if (busyUiTimer) clearTimeout(busyUiTimer);
  if (minFeedbackTimer) clearTimeout(minFeedbackTimer);
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', handleWindowResize);
    window.removeEventListener('keydown', handleGlobalKeyDown);
  }
  if (worker) {
    worker.terminate();
    worker = null;
  }
});
</script>

<style scoped>
.playground-root {
  position: fixed;
  top: var(--vp-nav-height, 64px);
  left: 0;
  right: 0;
  bottom: 0;
  width: 100vw !important;
  max-width: 100vw !important;
  height: calc(100vh - var(--vp-nav-height, 64px)) !important;
  height: calc(100dvh - var(--vp-nav-height, 64px)) !important;
  margin: 0 !important;
  padding: 0 !important;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background-color: var(--vp-c-bg);
  z-index: 10;
}

.playground-workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  position: relative;
  overflow: hidden;
}

.editor-pane {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-width: 0;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

.editor-surface {
  flex: 1 1 0%;
  min-height: 0;
  min-width: 0;
  position: relative;
  overflow: hidden;
}

.playground-workspace.layout-bottom {
  flex-direction: column;
}

.playground-workspace.layout-bottom .editor-pane {
  width: 100%;
  height: 0;
}

.playground-workspace.layout-side {
  flex-direction: row;
}

.playground-workspace.layout-side .editor-pane {
  height: 100%;
  width: 0;
}

@media (max-width: 960px) {
  .playground-workspace {
    flex-direction: column !important;
  }

  .editor-pane {
    flex: 1 1 0% !important;
    height: 0 !important;
    min-height: 100px !important;
    width: 100% !important;
  }

  .playground-workspace :deep(.drawer-container.pos-bottom.collapsed) {
    height: 38px !important;
    min-height: 38px !important;
    max-height: 38px !important;
  }
}
</style>
