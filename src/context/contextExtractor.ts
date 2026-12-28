import { Worker } from 'node:worker_threads';
import { join } from 'node:path';
import type { CancellationToken, TextDocument } from 'vscode';
import { ContextFailure } from './context';
import type { ContextProblem, CodeContext, ParseRequest, ParseResponse, Target } from './context';
import type { ExtractionMetadata, ExtractionRequest, ExtractionSource } from './contracts';

export type LegacyFailure = ContextProblem | 'timeout' | 'cancelled' | 'empty';

export interface LegacyResult {
  readonly context?: CodeContext;
  readonly failure?: LegacyFailure;
}

export interface ContextExtractorOptions {
  readonly timeoutMs?: number;
  readonly createWorker?: () => Worker;
}

const sources = new WeakMap<TextDocument, ExtractionSource>();

export function extractionMetadata(languageId: string): ExtractionMetadata {
  return { languageId, policyRevision: 'privacy-v1', schemaVersion: 'context-v1' };
}

export function documentSource(doc: TextDocument): ExtractionSource {
  const existing = sources.get(doc);
  if (existing) return existing;
  const source: ExtractionSource = {
    get version() {
      return doc.version;
    },
    get lineCount() {
      return doc.lineCount;
    },
    get length() {
      return doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end);
    },
    read(start, end) {
      return doc.getText().slice(start, end);
    },
  };
  sources.set(doc, source);
  return source;
}

export class ContextExtractor {
  private worker?: Worker;
  private idle?: NodeJS.Timeout;
  private last?: { source: ExtractionSource; version: number };
  private recent?: { key: string; context: CodeContext };
  private seq = 0;
  private revision = 0;
  private readonly timeoutMs: number;
  private readonly createWorker: () => Worker;
  private readonly pending = new Map<number, (result: LegacyResult) => void>();

  constructor(options: ContextExtractorOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.createWorker = options.createWorker ?? (() => new Worker(join(__dirname, 'worker.js')));
  }

  async extract(
    doc: TextDocument,
    target: Target,
    token: CancellationToken,
  ): Promise<CodeContext | undefined> {
    const result = await this.extractDetailed({
      source: documentSource(doc),
      target: { start: target.start, end: target.end },
      selection: target.selection,
      includeComments: target.includeComments,
      includeKeywords: target.includeKeywords,
      includeStringLiterals: target.includeStringLiterals,
      maxContextSize: target.maxContextSize,
      metadata: extractionMetadata(doc.languageId),
      cancellation: token,
    });
    if (result.context) return result.context;
    if (
      target.selection &&
      !token.isCancellationRequested &&
      result.failure &&
      result.failure !== 'cancelled' &&
      result.failure !== 'empty'
    ) {
      throw new ContextFailure(result.failure === 'timeout' ? 'worker' : result.failure);
    }
    return undefined;
  }

  async extractDetailed(request: ExtractionRequest): Promise<LegacyResult> {
    const { cancellation, metadata, source } = request;
    if (cancellation?.isCancellationRequested) return { failure: 'cancelled' };
    if (source.lineCount > 12000 || source.length > 256 * 1024) return { failure: 'document' };
    if (!this.worker) {
      const worker = this.createWorker();
      this.worker = worker;
      worker.on('message', ({ id, context, problem }: ParseResponse) =>
        this.pending.get(id)?.(context ? { context } : { failure: problem ?? 'empty' }),
      );
      const stop = () => {
        if (worker === this.worker) this.dispose('worker');
      };
      worker.on('error', stop);
      worker.on('exit', stop);
    }
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.dispose('worker'), 60000);
    const worker = this.worker;
    const changed = this.last?.source !== source || this.last.version !== source.version;
    if (changed) {
      this.last = { source, version: source.version };
      this.revision++;
    }
    const revision = this.revision;
    const target: Target = {
      start: request.target.start,
      end: request.target.end,
      selection: request.selection,
      includeComments: request.includeComments,
      includeKeywords: request.includeKeywords,
      includeStringLiterals: request.includeStringLiterals,
      maxContextSize: request.maxContextSize,
    };
    const key = JSON.stringify([
      revision,
      metadata.languageId,
      metadata.policyRevision,
      metadata.schemaVersion,
      target,
    ]);
    if (this.recent?.key === key) return { context: this.recent.context };
    const id = ++this.seq;
    const parseRequest: ParseRequest = {
      id,
      revision: this.revision,
      source: changed ? source.read(0, source.length) : undefined,
      language: metadata.languageId,
      target,
    };
    return new Promise<LegacyResult>((resolve) => {
      let settled = false;
      const disposers: {
        timeout?: NodeJS.Timeout;
        cancel?: { dispose(): void };
      } = {};
      const finish = (result: LegacyResult) => {
        if (settled) return;
        settled = true;
        if (disposers.timeout) clearTimeout(disposers.timeout);
        disposers.cancel?.dispose();
        this.pending.delete(id);
        if (result.context && this.revision === revision && this.worker === worker)
          this.recent = { key, context: result.context };
        resolve(result);
      };
      disposers.cancel = cancellation?.onCancellationRequested(() =>
        finish({ failure: 'cancelled' }),
      );
      if (settled) return;
      disposers.timeout = setTimeout(() => {
        finish({ failure: 'timeout' });
        if (this.worker === worker) this.dispose('worker');
      }, this.timeoutMs);
      this.pending.set(id, finish);
      try {
        worker.postMessage(parseRequest);
      } catch {
        this.dispose('worker');
      }
    });
  }

  dispose(problem?: ContextProblem) {
    clearTimeout(this.idle);
    this.last = undefined;
    this.recent = undefined;
    const worker = this.worker;
    this.worker = undefined;
    if (worker) void worker.terminate();
    const failure = problem ?? 'empty';
    for (const finish of [...this.pending.values()]) finish({ failure });
  }
}
