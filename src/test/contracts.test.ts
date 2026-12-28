import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { FakeExtractor } from '../context/fakeExtractor';
import {
  isFallbackEligible,
  runExtractors,
  type Candidate,
  type ExtractionRequest,
  type Extractor,
  type Fact,
  type Outcome,
} from '../context/contracts';

const candidate: Candidate = {
  target: { start: 0, end: 4 },
  mode: 'hover',
  coverage: 'classified',
  masks: [{ start: 5, end: 9 }],
  facts: [{ origin: 'babel', kind: 'role', span: { start: 0, end: 4 }, value: 'identifier' }],
};
const source = {
  version: 1,
  lineCount: 1,
  length: 4,
  read: () => 'name',
};
const request = (selection = false): ExtractionRequest => ({
  source,
  target: { start: 0, end: 4 },
  selection,
  includeComments: false,
  includeKeywords: true,
  includeStringLiterals: false,
  maxContextSize: 2000,
  metadata: { languageId: 'custom', policyRevision: 'policy-1', schemaVersion: 'schema-1' },
});
const ok: Outcome<Candidate> = { state: 'ok', value: candidate };
const blocked: Outcome<Candidate> = { state: 'blocked', reason: 'sensitive' };
const unavailable: Outcome<Candidate> = { state: 'unavailable', reason: 'worker' };
const cancelled: Outcome<Candidate> = { state: 'cancelled' };

suite('Extraction contracts', () => {
  test('a blocked adapter prevents every later adapter from running', async () => {
    const first = new FakeExtractor(blocked);
    const second = new FakeExtractor(ok);
    const result = await runExtractors([first, second], request());
    assert.deepEqual(result, blocked);
    assert.equal(first.calls, 1);
    assert.equal(second.calls, 0);
  });

  test('a cancelled result is terminal', async () => {
    const first = new FakeExtractor(cancelled);
    const second = new FakeExtractor(ok);
    const result = await runExtractors([first, second], request());
    assert.deepEqual(result, cancelled);
    assert.equal(second.calls, 0);
  });

  test('cancellation before extraction prevents all adapters from running', async () => {
    const first = new FakeExtractor(ok);
    const signal = {
      isCancellationRequested: true,
      onCancellationRequested: () => ({ dispose() {} }),
    };
    const result = await runExtractors([first], { ...request(), cancellation: signal });
    assert.deepEqual(result, cancelled);
    assert.equal(first.calls, 0);
  });

  test('cancellation during extraction overrides a successful result', async () => {
    const cancelledLater = {
      isCancellationRequested: false,
      onCancellationRequested: () => ({ dispose() {} }),
    };
    const adapter: Extractor = {
      async extract() {
        cancelledLater.isCancellationRequested = true;
        return ok;
      },
    };
    const result = await runExtractors([adapter], {
      ...request(),
      cancellation: cancelledLater,
    });
    assert.deepEqual(result, cancelled);
  });

  test('only an explicitly unavailable outcome permits a later adapter', async () => {
    const first = new FakeExtractor(unavailable);
    const second = new FakeExtractor(ok);
    const result = await runExtractors([first, second], request());
    assert.deepEqual(result, ok);
    assert.equal(first.calls, 1);
    assert.equal(second.calls, 1);
  });

  test('every adapter outcome has the expected fallback eligibility', () => {
    const outcomes: Outcome<Candidate>[] = [
      ok,
      cancelled,
      blocked,
      { state: 'blocked', reason: 'policy' },
      { state: 'blocked', reason: 'masked' },
      { state: 'blocked', reason: 'limit' },
      { state: 'blocked', reason: 'target' },
      unavailable,
      { state: 'unavailable', reason: 'unsupported' },
      { state: 'unavailable', reason: 'syntax' },
      { state: 'unavailable', reason: 'timeout' },
    ];
    for (const outcome of outcomes)
      assert.equal(
        isFallbackEligible(outcome),
        outcome.state === 'unavailable',
        JSON.stringify(outcome),
      );
  });

  test('an unexpected adapter exception fails closed without running the next adapter', async () => {
    let secondCalls = 0;
    const first: Extractor = {
      async extract() {
        throw new Error('unexpected');
      },
    };
    const second: Extractor = {
      async extract() {
        secondCalls++;
        return ok;
      },
    };
    const result = await runExtractors([first, second], request());
    assert.deepEqual(result, { state: 'blocked', reason: 'policy' });
    assert.equal(secondCalls, 0);
  });

  test('no adapters yields an explicit unavailable outcome', async () => {
    assert.deepEqual(await runExtractors([], request()), {
      state: 'unavailable',
      reason: 'unsupported',
    });
  });

  test('fake extractor records calls and the full request metadata', async () => {
    const fake = new FakeExtractor(ok);
    const input = request(true);
    assert.deepEqual(await fake.extract(input), ok);
    assert.equal(fake.calls, 1);
    assert.equal(fake.lastRequest, input);
    assert.equal(fake.lastRequest.metadata.languageId, 'custom');
    assert.equal(fake.lastRequest.metadata.policyRevision, 'policy-1');
    assert.equal(fake.lastRequest.metadata.schemaVersion, 'schema-1');
  });

  test('candidate, fact and outcome contracts stay language and provider neutral', () => {
    const fact: Fact = {
      origin: 'editor',
      kind: 'signature',
      span: { start: 0, end: 4 },
      value: 'value',
    };
    assert.deepEqual(Object.keys(fact).sort(), ['kind', 'origin', 'span', 'value']);
    assert.deepEqual(Object.keys(candidate).sort(), [
      'coverage',
      'facts',
      'masks',
      'mode',
      'target',
    ]);
    const serialized = JSON.stringify(candidate);
    assert.doesNotMatch(serialized, /languageId|policyRevision|schemaVersion|copilot/i);
    assert.equal(Object.keys(candidate).includes('languageId' as never), false);
  });

  test('the compiled contracts load without Babel or VS Code runtime modules', () => {
    const contractsPath = join(__dirname, '../context/contracts.js');
    const fakePath = join(__dirname, '../context/fakeExtractor.js');
    const sourceText = readFileSync(contractsPath, 'utf8');
    assert.doesNotMatch(sourceText, /require\([^)]*(?:vscode|@babel|copilot)/i);
    const node = process.env.npm_node_execpath || 'node';
    const script = `
      const Module = require('node:module');
      const original = Module._load;
      const loaded = [];
      Module._load = function (request, parent, isMain) {
        loaded.push(request);
        return original.call(this, request, parent, isMain);
      };
      const contracts = require(${JSON.stringify(contractsPath)});
      require(${JSON.stringify(fakePath)});
      if (typeof contracts.runExtractors !== 'function') process.exit(2);
      if (loaded.some((name) => /(?:^|[/\\\\])(?:vscode|@babel|copilot)(?:$|[/\\\\])/i.test(name)))
        process.exit(3);
    `;
    const result = spawnSync(node, ['-e', script], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  });
});
