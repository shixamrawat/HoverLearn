import { createHash } from 'node:crypto';
import * as vscode from 'vscode';
import { ExplanationError, Model } from '../ai/provider';
import type { Options } from '../configuration';
import { LruCache } from './lruCache';

interface Budget {
  sent: number[];
  retryAt: number;
}
interface Generation {
  current: Set<() => boolean>;
  budget: Budget;
  explicit: boolean;
  aiMs?: number;
  validate?: (raw: string) => string;
}
interface Flight {
  generation: Generation;
  source: vscode.CancellationTokenSource;
  task: Promise<string>;
}
function delay(ms: number, token: vscode.CancellationToken) {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      listener.dispose();
      resolve();
    }, ms);
    const listener = token.onCancellationRequested(() => {
      clearTimeout(timer);
      listener.dispose();
      reject(new vscode.CancellationError());
    });
  });
}

// Settle even if a provider ignores cancellation or never resolves its stream.
async function bounded(
  model: Model,
  prompt: string,
  source: vscode.CancellationTokenSource,
  timeout: number,
) {
  const { token } = source;
  let timer: NodeJS.Timeout | undefined;
  let listener: vscode.Disposable | undefined;
  try {
    const stop = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new ExplanationError('timeout'));
        source.cancel();
      }, timeout);
      listener = token.onCancellationRequested(() => reject(new vscode.CancellationError()));
    });
    return await Promise.race([stop, model.generate(prompt, token)]);
  } finally {
    clearTimeout(timer);
    listener?.dispose();
  }
}

export class RequestManager {
  private readonly cache: LruCache;
  private readonly pending = new Map<string, Flight>();
  private readonly budgets = new Map<string, Budget>();
  constructor(private readonly options: Options) {
    this.cache = new LruCache(options.cacheSize, options.cacheExpiration * 60000);
  }
  private async run(
    key: string,
    model: Model,
    prompt: string,
    wait: number,
    source: vscode.CancellationTokenSource,
    generation: Generation,
  ) {
    const { budget, explicit } = generation;
    try {
      await delay(wait, source.token);
      if (source.token.isCancellationRequested || ![...generation.current].some((check) => check()))
        throw new vscode.CancellationError();
      const now = Date.now();
      budget.sent = budget.sent.filter((t) => now - t < 60000);
      if (now < budget.retryAt || budget.sent.length >= this.options.rateLimit - (explicit ? 0 : 1))
        throw new ExplanationError('rate');
      budget.sent.push(now);
      const started = performance.now();
      let raw: string;
      try {
        raw = await bounded(model, prompt, source, this.options.requestTimeout);
      } finally {
        generation.aiMs = performance.now() - started;
      }
      const value = generation.validate ? generation.validate(raw) : raw;
      if (source.token.isCancellationRequested || ![...generation.current].some((check) => check()))
        throw new vscode.CancellationError();
      if (!value.trim() || value.length > 2000) throw new ExplanationError('invalid');
      this.cache.set(key, value);
      return value;
    } catch (error) {
      if (error instanceof ExplanationError) {
        if (error.problem === 'quota') budget.retryAt = Date.now() + 60000;
        if (error.problem === 'network' || error.problem === 'timeout')
          budget.retryAt = Math.max(budget.retryAt, Date.now() + 5000);
      }
      throw error;
    } finally {
      if (this.pending.get(key)?.source === source) this.pending.delete(key);
      source.cancel();
      source.dispose();
    }
  }
  async request(
    providerId: string,
    model: Model,
    prompt: string,
    token: vscode.CancellationToken,
    wait: number,
    options?: {
      /** Revalidate consumer-specific consent after a wait and before caching. */
      isCurrent?: () => boolean;
      refresh?: boolean;
      validate?: (raw: string) => string;
      /** Included only in the local digest, never forwarded to the model. */
      selectionText?: string;
      onWait?: (ms: number) => void;
      onMiss?: () => void;
      onResult?: (source: 'cache' | 'live AI', aiMs?: number) => void;
    },
  ) {
    if (token.isCancellationRequested) throw new vscode.CancellationError();
    const current = () => {
      try {
        return !token.isCancellationRequested && (options?.isCurrent?.() ?? true);
      } catch {
        return false;
      }
    };
    if (!current()) throw new vscode.CancellationError();
    const key = createHash('sha256')
      .update(JSON.stringify([providerId, model.id, prompt, options?.selectionText]))
      .digest('hex');
    const hit = options?.refresh ? undefined : this.cache.get(key);
    if (hit !== undefined) {
      options?.onResult?.('cache');
      return hit;
    }
    options?.onMiss?.();
    let flight = this.pending.get(key);
    if (!flight) {
      const source = new vscode.CancellationTokenSource();
      // Explicit retries can wait under cancellable progress. Never queue pointer hovers.
      const explicit = options?.selectionText !== undefined;
      const budget = this.budgets.get(providerId) ?? { sent: [], retryAt: 0 };
      this.budgets.set(providerId, budget);
      if (explicit) {
        const capacityAt =
          budget.sent.length >= this.options.rateLimit ? budget.sent[0]! + 60000 : 0;
        const resumeAt = Math.max(budget.retryAt, capacityAt);
        wait = Math.max(wait, resumeAt - Date.now() + 1);
        if (wait > 0) options?.onWait?.(wait);
      }
      const generation: Generation = {
        current: new Set(),
        budget,
        explicit,
        validate: options?.validate,
      };
      flight = {
        source,
        generation,
        task: this.run(key, model, prompt, wait, source, generation),
      };
      this.pending.set(key, flight);
    }
    const shared = flight;
    shared.generation.current.add(current);
    try {
      return await new Promise<string>((resolve, reject) => {
        const subscription = token.onCancellationRequested(() => {
          subscription.dispose();
          shared.generation.current.delete(current);
          if (shared.generation.current.size === 0 && this.pending.get(key) === shared) {
            this.pending.delete(key);
            shared.source.cancel();
          }
          reject(new vscode.CancellationError());
        });
        shared.task.then(
          (value) => {
            subscription.dispose();
            if (current()) resolve(value);
            else reject(new vscode.CancellationError());
          },
          (err) => {
            subscription.dispose();
            reject(err);
          },
        );
      });
    } finally {
      options?.onResult?.('live AI', shared.generation.aiMs);
    }
  }
  clear() {
    this.cache.clear();
    for (const flight of this.pending.values()) flight.source.cancel();
    this.pending.clear();
  }
  dispose() {
    this.clear();
  }
}
