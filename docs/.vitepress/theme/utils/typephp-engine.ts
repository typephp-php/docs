import type { EditorDiagnostic } from '../components/PlaygroundEditor.vue';
import type { WasmProjectSymbols } from '../components/scripts/php-symbol-index';

export interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  duration: string;
  report: any | null;
}

export interface TransformResult {
  transformedCode: string;
}

export interface LintResult {
  file: string;
  diagnostics: EditorDiagnostic[];
  symbols: WasmProjectSymbols | null;
  cancelled?: boolean;
}

interface QueueItem {
  action: 'RUN' | 'TRANSFORM' | 'LINT';
  payload: any;
  resolve: (val: any) => void;
  reject: (err: any) => void;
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
    if (this.isReady) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(
          new URL('../workers/playground.worker.ts', import.meta.url),
          { type: 'module' }
        );

        this.worker.onerror = (err: ErrorEvent) => {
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

        this.worker.onmessage = (event: MessageEvent) => {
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

  public async run(
    code: string,
    config: any = {},
    files?: Record<string, string>,
    activeFile?: string
  ): Promise<RunResult> {
    await this.init();
    const cleanConfig = JSON.parse(JSON.stringify(config || {}));
    const cleanFiles = files ? JSON.parse(JSON.stringify(files)) : undefined;
    return new Promise((resolve, reject) => {
      this.queue.push({
        action: 'RUN',
        payload: { code, config: cleanConfig, files: cleanFiles, activeFile },
        resolve,
        reject,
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
