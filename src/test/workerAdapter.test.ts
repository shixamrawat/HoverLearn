import * as assert from 'node:assert/strict';
import type { Worker } from 'node:worker_threads';
import type { CancellationToken, TextDocument } from 'vscode';
import type { CodeContext, ContextProblem } from '../context/context';
import {
  ContextExtractor,
  type ContextExtractorOptions,
  type LegacyFailure,
  type LegacyResult,
} from '../context/contextExtractor';
import {
  WorkerAdapter,
  extractionMetadata,
  mapLegacyFailure,
  type WorkerOutcome,
} from '../context/workerAdapter';
import { isFallbackEligible, type ExtractionRequest } from '../context/contracts';
import { promptFor } from '../ai/prompt';

const sourceText = 'const value = 1;';
const source = {
  version: 1,
  lineCount: 1,
  length: sourceText.length,
  read: (start: number, end: number) => sourceText.slice(start, end),
};
const request = (selection = false): ExtractionRequest => ({
  source,
  target: { start: 6, end: 11 },
  selection,
  includeComments: false,
  includeKeywords: true,
  includeStringLiterals: false,
  maxContextSize: 2000,
  metadata: extractionMetadata('javascript'),
});

function legacy(result: LegacyResult): ContextExtractor {
  return {
    extractDetailed: async () => result,
    dispose() {},
  } as unknown as ContextExtractor;
}

class FakeWorker {
  private readonly listeners = new Map<string, ((value?: unknown) => void)[]>();
  readonly messages: unknown[] = [];
  terminated = false;
  on(event: string, listener: (value?: unknown) => void) {
    const current = this.listeners.get(event) ?? [];
    current.push(listener);
    this.listeners.set(event, current);
    return this;
  }
  postMessage(message: unknown) {
    this.messages.push(message);
  }
  terminate() {
    this.terminated = true;
    return Promise.resolve(0);
  }
  emit(event: string, value?: unknown) {
    for (const listener of this.listeners.get(event) ?? []) listener(value);
  }
}

function neverRespondingWorker(options: ContextExtractorOptions = {}) {
  const worker = new FakeWorker();
  const extractor = new ContextExtractor({
    ...options,
    createWorker: () => worker as unknown as Worker,
  });
  return { worker, extractor };
}

function cancellable() {
  let requested = false;
  const listeners = new Set<() => void>();
  const signal = {
    get isCancellationRequested() {
      return requested;
    },
    onCancellationRequested(listener: () => void) {
      listeners.add(listener);
      return {
        dispose() {
          listeners.delete(listener);
        },
      };
    },
  };
  return {
    signal,
    cancel() {
      requested = true;
      for (const listener of [...listeners]) listener();
    },
  };
}

const failureCases: readonly [LegacyFailure, WorkerOutcome][] = [
  ['document', { state: 'blocked', reason: 'policy', problem: 'document' }],
  ['syntax', { state: 'unavailable', reason: 'syntax', problem: 'syntax' }],
  ['sensitive', { state: 'blocked', reason: 'sensitive', problem: 'sensitive' }],
  ['limit', { state: 'blocked', reason: 'limit', problem: 'limit' }],
  ['masked', { state: 'blocked', reason: 'masked', problem: 'masked' }],
  ['target', { state: 'blocked', reason: 'target', problem: 'target' }],
  ['worker', { state: 'unavailable', reason: 'worker', problem: 'worker' }],
  ['timeout', { state: 'unavailable', reason: 'timeout' }],
  ['cancelled', { state: 'cancelled' }],
  ['empty', { state: 'blocked', reason: 'policy' }],
];

suite('Worker extraction adapter', () => {
  test('maps every ContextProblem and ambiguous empty result explicitly', () => {
    const problems: ContextProblem[] = [
      'document',
      'syntax',
      'sensitive',
      'limit',
      'masked',
      'target',
      'worker',
    ];
    const covered = new Set(failureCases.map(([failure]) => failure));
    for (const problem of problems) assert.ok(covered.has(problem), problem);
    for (const [failure, expected] of failureCases)
      assert.deepEqual(mapLegacyFailure(failure), expected, failure);
    assert.equal(isFallbackEligible(mapLegacyFailure('empty')), false);
    assert.equal(isFallbackEligible(mapLegacyFailure('document')), false);
    assert.equal(isFallbackEligible(mapLegacyFailure('cancelled')), false);
    assert.equal(isFallbackEligible(mapLegacyFailure('syntax')), true);
    assert.equal(isFallbackEligible(mapLegacyFailure('timeout')), true);
    assert.equal(isFallbackEligible(mapLegacyFailure('worker')), true);
  });

  test('hover and selection both receive typed outcomes without throwing', async () => {
    for (const selection of [false, true]) {
      for (const [failure, expected] of failureCases) {
        const adapter = new WorkerAdapter(legacy({ failure }));
        assert.deepEqual(
          await adapter.extract(request(selection)),
          expected,
          `${failure} selection=${selection}`,
        );
      }
    }
  });

  test('an undefined legacy result never becomes success or fallback-eligible', async () => {
    const adapter = new WorkerAdapter(legacy({}));
    const result = await adapter.extract(request());
    assert.deepEqual(result, { state: 'blocked', reason: 'policy' });
    assert.equal(isFallbackEligible(result), false);
  });

  test('preserves legacy context and prompt JSON in a migration candidate', async () => {
    const context: CodeContext = {
      language: 'javascript',
      symbol: 'trim',
      role: 'method or function call',
      meaning: 'string trim',
      enclosing: ['const trimmed ='],
      evidence: [],
      snippet: '" value ".trim()',
    };
    const adapter = new WorkerAdapter(legacy({ context }));
    const result = await adapter.extract(request(false));
    assert.equal(result.state, 'ok');
    if (result.state !== 'ok') return;
    assert.equal(result.value.context, context);
    assert.equal(result.value.context.mode, undefined);
    assert.equal(result.value.mode, 'hover');
    assert.deepEqual(JSON.parse(JSON.stringify(context)), {
      language: 'javascript',
      symbol: 'trim',
      role: 'method or function call',
      meaning: 'string trim',
      enclosing: ['const trimmed ='],
      evidence: [],
      snippet: '" value ".trim()',
    });
    assert.equal(
      promptFor(result.value.context, 'concise'),
      promptFor(JSON.parse(JSON.stringify(context)) as CodeContext, 'concise'),
    );

    const walkthrough: CodeContext = { ...context, mode: 'walkthrough' };
    const selected = await new WorkerAdapter(legacy({ context: walkthrough })).extract(
      request(true),
    );
    assert.equal(selected.state, 'ok');
    if (selected.state === 'ok') assert.equal(selected.value.mode, 'walkthrough');
  });

  test('candidate keeps local language, policy and schema metadata out of shared fields', async () => {
    const context: CodeContext = {
      language: 'javascript',
      symbol: 'value',
      role: 'identifier',
      enclosing: [],
      evidence: [],
      snippet: 'value',
    };
    const metadata = extractionMetadata('custom-language');
    assert.equal(metadata.languageId, 'custom-language');
    assert.equal(metadata.policyRevision, 'privacy-v1');
    assert.equal(metadata.schemaVersion, 'context-v1');
    const adapter = new WorkerAdapter(legacy({ context }));
    assert.deepEqual(await adapter.extract({ ...request(), metadata }), {
      state: 'unavailable',
      reason: 'unsupported',
    });
    const result = await adapter.extract(request());
    assert.equal(result.state, 'ok');
    if (result.state !== 'ok') return;
    for (const key of ['languageId', 'policyRevision', 'schemaVersion'])
      assert.equal(key in result.value, false, key);
    assert.deepEqual(result.value.target, { start: 6, end: 11 });
    assert.equal(result.value.coverage, 'classified');
    assert.deepEqual(result.value.masks, []);
    assert.deepEqual(result.value.facts, [
      {
        origin: 'babel',
        kind: 'role',
        span: { start: 6, end: 11 },
        value: 'identifier',
      },
    ]);
  });

  test('timeout, cancellation and worker exit are distinct outcomes', async () => {
    const timedOut = neverRespondingWorker({ timeoutMs: 10 });
    const timeout = await new WorkerAdapter(timedOut.extractor).extract(request());
    assert.deepEqual(timeout, { state: 'unavailable', reason: 'timeout' });
    assert.equal(timedOut.worker.terminated, true);

    const cancelled = neverRespondingWorker({ timeoutMs: 1000 });
    const controller = cancellable();
    const job = new WorkerAdapter(cancelled.extractor).extract({
      ...request(),
      cancellation: controller.signal,
    });
    controller.cancel();
    assert.deepEqual(await job, { state: 'cancelled' });
    cancelled.extractor.dispose();

    const exited = neverRespondingWorker({ timeoutMs: 1000 });
    const exitJob = new WorkerAdapter(exited.extractor).extract(request());
    exited.worker.emit('exit', 1);
    assert.deepEqual(await exitJob, {
      state: 'unavailable',
      reason: 'worker',
      problem: 'worker',
    });
  });

  test('a delivered problem stays silent when cancellation wins the race', async () => {
    const fake = new FakeWorker();
    const extractor = new ContextExtractor({
      createWorker: () => fake as unknown as Worker,
    });
    const controller = cancellable();
    const doc = {
      version: 1,
      languageId: 'javascript',
      lineCount: 1,
      lineAt: () => ({ range: {} }),
      offsetAt: () => sourceText.length,
      getText: () => sourceText,
    } as unknown as TextDocument;
    try {
      const job = extractor.extract(
        doc,
        {
          start: 0,
          end: sourceText.length,
          selection: true,
          includeComments: false,
          includeKeywords: true,
          includeStringLiterals: false,
          maxContextSize: 2000,
        },
        controller.signal as unknown as CancellationToken,
      );
      // The worker answers first, then the token is cancelled before the
      // awaiting continuation resumes. The baseline resolved undefined here.
      fake.emit('message', { id: 1, problem: 'limit' });
      controller.cancel();
      assert.equal(await job, undefined);
    } finally {
      extractor.dispose();
    }
  });

  test('a pre-cancelled request never starts the worker', async () => {
    let created = 0;
    const extractor = new ContextExtractor({
      createWorker: () => {
        created++;
        return new FakeWorker() as unknown as Worker;
      },
    });
    const controller = cancellable();
    controller.cancel();
    const result = await new WorkerAdapter(extractor).extract({
      ...request(),
      cancellation: controller.signal,
    });
    assert.deepEqual(result, { state: 'cancelled' });
    assert.equal(created, 0);
  });

  test('real worker adapter preserves model-facing extraction JSON', async () => {
    const adapter = new WorkerAdapter();
    try {
      const start = sourceText.lastIndexOf('value');
      const result = await adapter.extract({
        ...request(false),
        target: { start, end: start + 5 },
      });
      assert.equal(result.state, 'ok');
      if (result.state !== 'ok') return;
      const context = result.value.context;
      assert.equal(context.language, 'javascript');
      assert.equal(context.symbol, 'value');
      assert.equal(context.role, 'identifier');
      assert.equal(context.snippet, 'value = …');
      assert.equal(result.value.mode, 'hover');
      assert.equal(result.value.coverage, 'classified');
      const prompt = promptFor(context, 'concise');
      assert.deepEqual(JSON.parse(prompt.split('\n').at(-1)!), JSON.parse(JSON.stringify(context)));
    } finally {
      adapter.dispose();
    }
  });
});
