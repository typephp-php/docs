import type { EditorDiagnostic } from '../components/PlaygroundEditor.vue';
import type { WasmProjectSymbols } from '../components/scripts/php-symbol-index';

export interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  duration: string;
  report: any | null;
  cancelled?: boolean;
}

export interface TransformResult {
  transformedCode: string;
  compiledPhp?: string;
  isTphp?: boolean;
}

export interface TphpCompletionItem {
  label: string;
  kind: number;
  detail: string;
  insertText: string;
  additionalEdits: Array<{ from: number; to: number; insert: string }>;
}

export interface TphpCompletionResult {
  from: number;
  to: number;
  inTypePosition: boolean;
  items: TphpCompletionItem[];
}

export interface LintResult {
  file: string;
  diagnostics: EditorDiagnostic[];
  symbols: WasmProjectSymbols | null;
  cancelled?: boolean;
}

interface QueueItem {
  action: 'RUN' | 'TRANSFORM' | 'LINT' | 'FORMAT' | 'COMPLETE';
  payload: any;
  resolve: (val: any) => void;
  reject: (err: any) => void;
  onChunk?: (stream: 'stdout' | 'stderr', chunk: string) => void;
}

export type StatusListener = (status: string, progress: number) => void;

class TypePHPEngine {
  private worker: Worker | null = null;
  private isReady: boolean = false;
  private initError: string | null = null;
  private initPromise: Promise<void> | null = null;
  private queue: QueueItem[] = [];
  private isProcessing: boolean = false;
  private activeItem: QueueItem | null = null;
  private lintRevision: number = 0;
  private completeRevision: number = 0;
  private runRevision: number = 0;
  private baseUrl: string = '/docs/';
  private cancelledRunIds: Set<number> = new Set();
  private pendingInitRuns: Map<number, (val: RunResult) => void> = new Map();

  private currentStatus: string = 'Initializing PHP 8.5 WebAssembly...';
  private currentProgress: number = 0;
  private statusListeners: StatusListener[] = [];

  public isEngineReady(): boolean {
    return this.isReady;
  }

  public getStatus(): string {
    return this.currentStatus;
  }

  public getProgress(): number {
    return this.currentProgress;
  }

  public onStatus(listener: StatusListener): () => void {
    this.statusListeners.push(listener);
    listener(this.currentStatus, this.currentProgress);

    return () => {
      this.statusListeners = this.statusListeners.filter((l) => l !== listener);
    };
  }

  private notifyStatus(status: string, progress?: number): void {
    this.currentStatus = status;
    if (typeof progress === 'number') {
      this.currentProgress = progress;
    }
    for (const listener of this.statusListeners) {
      try {
        listener(status, this.currentProgress);
      } catch (err) {
        console.error('[TypePHPEngine StatusListener Error]', err);
      }
    }
  }

  public init(baseUrl: string = '/docs/'): Promise<void> {
    if (baseUrl) this.baseUrl = baseUrl;
    if (this.isReady) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      try {
        const activeWorker = new Worker(
          new URL('../workers/playground.worker.ts', import.meta.url),
          { type: 'module' }
        );
        this.worker = activeWorker;

        activeWorker.onerror = (err: ErrorEvent) => {
          if (this.worker !== activeWorker) return;
          const msg = err.message || 'Worker thread failed to execute';
          this.initError = msg;
          this.notifyStatus(`Worker Error: ${msg}`);
          if (this.activeItem) {
            this.activeItem.reject(new Error(msg));
            this.activeItem = null;
            this.isProcessing = false;
          }
          reject(new Error(msg));
        };

        activeWorker.onmessage = (event: MessageEvent) => {
          if (this.worker !== activeWorker) return;
          const data = event.data;

          switch (data.type) {
            case 'STATUS':
              this.notifyStatus(data.message, data.progress);
              break;

            case 'READY':
              this.isReady = true;
              this.notifyStatus(`Ready (${data.version})`, 100);
              resolve();
              this.processNext();
              break;

            case 'INIT_ERROR':
              this.initError = data.error;
              this.notifyStatus(`Init Error: ${data.error}`);
              reject(new Error(data.error));
              break;

            case 'RUN_STREAM_CHUNK':
              if (
                this.activeItem &&
                this.activeItem.action === 'RUN' &&
                data.runId === this.activeItem.payload.runId
              ) {
                this.activeItem.onChunk?.(data.stream, data.chunk);
              }
              break;

            case 'RUN_RESULT':
              if (this.activeItem && this.activeItem.action === 'RUN') {
                this.activeItem.resolve({
                  ok: data.exitCode === 0,
                  stdout: data.stdout,
                  stderr: data.stderr,
                  exitCode: data.exitCode,
                  duration: data.duration,
                  report: data.report || null,
                });
                this.activeItem = null;
                this.isProcessing = false;
                this.processNext();
              }
              break;

            case 'TRANSFORM_RESULT':
              if (this.activeItem && this.activeItem.action === 'TRANSFORM') {
                this.activeItem.resolve({
                  transformedCode: data.transformedCode,
                  compiledPhp: data.compiledPhp,
                  isTphp: data.isTphp,
                });
                this.activeItem = null;
                this.isProcessing = false;
                this.processNext();
              }
              break;
            case 'FORMAT_RESULT':
              if (this.activeItem && this.activeItem.action === 'FORMAT') {
                this.activeItem.resolve(
                  typeof data.formattedCode === 'string' ? data.formattedCode : this.activeItem.payload.code
                );
                this.activeItem = null;
                this.isProcessing = false;
                this.processNext();
              }
              break;

            case 'COMPLETE_RESULT':
              if (this.activeItem && this.activeItem.action === 'COMPLETE') {
                this.activeItem.resolve({
                  from: typeof data.from === 'number' ? data.from : 0,
                  to: typeof data.to === 'number' ? data.to : 0,
                  inTypePosition: Boolean(data.inTypePosition),
                  items: Array.isArray(data.items) ? data.items : [],
                });
                this.activeItem = null;
                this.isProcessing = false;
                this.processNext();
              }
              break;

            case 'LINT_RESULT':
              if (this.activeItem && this.activeItem.action === 'LINT') {
                this.activeItem.resolve({
                  file: data.file || this.activeItem.payload.activeFile,
                  diagnostics: Array.isArray(data.diagnostics) ? data.diagnostics : [],
                  symbols: data.symbols || null,
                });
                this.activeItem = null;
                this.isProcessing = false;
                this.processNext();
              }
              break;
          }
        };

        const absoluteBase = new URL(baseUrl, window.location.origin).href;
        this.worker.postMessage({ action: 'INIT', baseUrl: absoluteBase });
      } catch (err: any) {
        const msg = err?.message || String(err);
        this.initError = msg;
        this.notifyStatus(`Init Failed: ${msg}`);
        reject(err);
      }
    });

    return this.initPromise;
  }

  public nextRunId(): number {
    return ++this.runRevision;
  }

  public cancelRun(runId: number): void {
    if (!runId) return;
    this.cancelledRunIds.add(runId);

    const pendingResolve = this.pendingInitRuns.get(runId);
    if (pendingResolve) {
      this.pendingInitRuns.delete(runId);
      pendingResolve({
        ok: false,
        stdout: '',
        stderr: 'Execution stopped by user.',
        exitCode: 130,
        duration: '0.0',
        report: null,
        cancelled: true,
      });
    }

    const queuedIdx = this.queue.findIndex(
      (item) => item.action === 'RUN' && item.payload.runId === runId
    );
    if (queuedIdx !== -1) {
      const [removed] = this.queue.splice(queuedIdx, 1);
      removed.resolve({
        ok: false,
        stdout: '',
        stderr: 'Execution stopped by user.',
        exitCode: 130,
        duration: '0.0',
        report: null,
        cancelled: true,
      });
      return;
    }

    if (
      this.activeItem &&
      this.activeItem.action === 'RUN' &&
      this.activeItem.payload.runId === runId
    ) {
      const stopped = this.activeItem;
      this.activeItem = null;
      this.isProcessing = false;

      if (this.worker) {
        this.worker.terminate();
        this.worker = null;
      }
      this.isReady = false;
      this.initPromise = null;
      this.initError = null;
      this.notifyStatus('Restarting PHP 8.5 engine...', 0);

      stopped.resolve({
        ok: false,
        stdout: '',
        stderr: 'Execution stopped by user (worker restarted).',
        exitCode: 130,
        duration: '0.0',
        report: null,
        cancelled: true,
      });

      this.init(this.baseUrl).catch(() => {});
    }
  }

  public async run(
    code: string,
    config: any = {},
    files?: Record<string, string>,
    activeFile?: string,
    onChunk?: (stream: 'stdout' | 'stderr', chunk: string) => void,
    explicitRunId?: number
  ): Promise<RunResult> {
    const runId = explicitRunId ?? ++this.runRevision;

    if (!this.isReady) {
      let initWaitResolved = false;
      await new Promise<void>((resolveInit, rejectInit) => {
        this.pendingInitRuns.set(runId, () => {
          initWaitResolved = true;
          resolveInit();
        });
        this.init(this.baseUrl)
          .then(() => {
            this.pendingInitRuns.delete(runId);
            if (!initWaitResolved) resolveInit();
          })
          .catch((err) => {
            this.pendingInitRuns.delete(runId);
            if (!initWaitResolved) rejectInit(err);
          });
      });
    }

    if (this.cancelledRunIds.has(runId)) {
      this.cancelledRunIds.delete(runId);
      return {
        ok: false,
        stdout: '',
        stderr: 'Execution stopped by user.',
        exitCode: 130,
        duration: '0.0',
        report: null,
        cancelled: true,
      };
    }

    const cleanConfig = JSON.parse(JSON.stringify(config || {}));
    const cleanFiles = files ? JSON.parse(JSON.stringify(files)) : undefined;
    return new Promise((resolve, reject) => {
      this.queue.push({
        action: 'RUN',
        payload: { code, config: cleanConfig, files: cleanFiles, activeFile, runId },
        resolve,
        reject,
        onChunk,
      });
      this.processNext();
    });
  }

  public async transform(
    code: string,
    config: any = {},
    files?: Record<string, string>,
    activeFile?: string
  ): Promise<TransformResult> {
    await this.init();
    const cleanConfig = JSON.parse(JSON.stringify(config || {}));
    const cleanFiles = files ? JSON.parse(JSON.stringify(files)) : undefined;
    return new Promise((resolve, reject) => {
      this.queue.push({
        action: 'TRANSFORM',
        payload: { code, config: cleanConfig, files: cleanFiles, activeFile },
        resolve,
        reject,
      });
      this.processNext();
    });
  }

  public async format(code: string, activeFile: string = 'playground.tphp'): Promise<string> {
    await this.init();
    return new Promise((resolve, reject) => {
      this.queue.push({
        action: 'FORMAT',
        payload: { code, activeFile },
        resolve,
        reject,
      });
      this.processNext();
    });
  }

  public async complete(
    code: string,
    activeFile: string,
    files: Record<string, string>,
    line: number,
    character: number
  ): Promise<TphpCompletionResult> {
    await this.init();
    this.queue = this.queue.filter((item) => {
      if (item.action === 'COMPLETE') {
        item.resolve({ from: 0, to: 0, inTypePosition: false, items: [] });
        return false;
      }
      return true;
    });
    const requestId = ++this.completeRevision;
    return new Promise((resolve, reject) => {
      this.queue.push({
        action: 'COMPLETE',
        payload: { code, activeFile, files: JSON.parse(JSON.stringify(files)), line, character, requestId },
        resolve,
        reject,
      });
      this.processNext();
    });
  }

  public async lint(
    code: string,
    activeFile: string = 'index.php',
    files?: Record<string, string>
  ): Promise<LintResult> {
    await this.init();
    const cleanFiles = files
      ? JSON.parse(JSON.stringify(files))
      : { [activeFile]: code };

    this.queue = this.queue.filter((item) => {
      if (item.action === 'LINT') {
        item.resolve({
          file: item.payload.activeFile,
          diagnostics: [],
          symbols: null,
          cancelled: true,
        });
        return false;
      }
      return true;
    });

    const revision = ++this.lintRevision;

    return new Promise((resolve, reject) => {
      this.queue.push({
        action: 'LINT',
        payload: { code, activeFile, files: cleanFiles, revision },
        resolve,
        reject,
      });
      this.processNext();
    });
  }

  private processNext(): void {
    if (this.isProcessing || !this.isReady || this.queue.length === 0) {
      return;
    }

    const priorityIdx = this.queue.findIndex((item) => item.action !== 'LINT');
    const nextIdx = priorityIdx !== -1 ? priorityIdx : 0;

    this.isProcessing = true;
    this.activeItem = this.queue.splice(nextIdx, 1)[0] || null;

    if (this.activeItem && this.worker) {
      this.worker.postMessage({
        action: this.activeItem.action,
        ...this.activeItem.payload,
      });
    }
  }
}

let engineInstance: TypePHPEngine | null = null;

export function getTypePHPEngine(baseUrl?: string): TypePHPEngine {
  if (!engineInstance) {
    engineInstance = new TypePHPEngine();
  }
  if (baseUrl && typeof window !== 'undefined') {
    engineInstance.init(baseUrl).catch(() => {});
  }
  return engineInstance;
}
