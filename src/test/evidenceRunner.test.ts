import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { EvidenceRunner, type EvidenceClock, type Lookup } from '../context/evidenceRunner';

class Clock implements EvidenceClock {
  time = 0;
  timers = new Map<() => void, number>();
  now() {
    return this.time;
  }
  schedule(ms: number, callback: () => void) {
    this.timers.set(callback, this.time + ms);
    return () => {
      this.timers.delete(callback);
    };
  }
  advance(ms: number) {
    this.time += ms;
    for (const [callback, at] of this.timers) if (at <= this.time) callback();
  }
}

suite('Bounded editor evidence', () => {
  let clock: Clock;
  let cancellation: vscode.CancellationTokenSource;
  let lookup: Lookup;
  let runner: EvidenceRunner;
  let calls: { command: string; resolve: (value: unknown) => void }[];
  setup(async () => {
    clock = new Clock();
    cancellation = new vscode.CancellationTokenSource();
    const document = await vscode.workspace.openTextDocument({ content: 'value + fn(x)' });
    lookup = {
      document,
      range: new vscode.Range(0, 0, 0, 5),
      intent: 'identifier',
      mode: 'explicit',
      dwellMs: 60,
      token: cancellation.token,
      eligible: () => true,
    };
    calls = [];
    runner = new EvidenceRunner(
      (command) => new Promise((resolve) => calls.push({ command, resolve })),
      clock,
    );
  });
  teardown(() => {
    assert.equal(clock.timers.size, 0);
    assert.ok(!calls.some((call) => call.command.includes('HoverProvider')));
    cancellation.dispose();
  });
  test('a single deadline retains fast evidence and drops late results', async () => {
    const result = runner.collect(lookup);
    assert.deepEqual(
      calls.map((c) => c.command),
      ['vscode.executeDefinitionProvider', 'vscode.executeDocumentSymbolProvider'],
    );
    calls[0]!.resolve('local');
    await new Promise((resolve) => setImmediate(resolve));
    clock.advance(150);
    const facts = await result;
    assert.deepEqual(facts, { definition: 'local' });
    calls[1]!.resolve('late');
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(facts, { definition: 'local' });
    assert.ok(Object.isFrozen(facts));
    assert.equal(calls.length, 2);
  });
  test('hover stays inside dwell and skips outlines', async () => {
    lookup.mode = 'hover';
    lookup.dwellMs = 0;
    assert.deepEqual(await runner.collect(lookup), {});
    assert.equal(calls.length, 0);
    lookup.dwellMs = 12;
    const result = runner.collect(lookup);
    assert.equal(calls.length, 1);
    clock.advance(12);
    assert.deepEqual(await result, {});
  });
  test('retains hung slots, reserves selection capacity and releases on settlement', async () => {
    const hover = runner.collect({ ...lookup, intent: 'argument', mode: 'hover' });
    clock.advance(40);
    assert.deepEqual(await hover, {});
    assert.deepEqual(
      await runner.collect({ ...lookup, mode: 'hover', intent: 'classification' }),
      {},
    );
    const explicit = runner.collect({ ...lookup, intent: 'classification' });
    assert.equal(calls.length, 4);
    clock.advance(150);
    assert.deepEqual(await explicit, {});
    assert.deepEqual(await runner.collect(lookup), {});
    assert.equal(calls.length, 4);
    for (const call of calls) call.resolve('expired');
    await new Promise((resolve) => setImmediate(resolve));
    const next = runner.collect(lookup);
    assert.equal(calls.length, 6);
    clock.advance(150);
    assert.deepEqual(await next, {});
  });
  test('deduplicates pending work and cancellation affects one consumer', async () => {
    const other = new vscode.CancellationTokenSource();
    const first = runner.collect(lookup);
    const second = runner.collect({ ...lookup, token: other.token });
    assert.equal(calls.length, 2);
    cancellation.cancel();
    assert.deepEqual(await first, {});
    for (const call of calls) call.resolve('ok');
    assert.deepEqual(await second, { definition: 'ok', symbols: 'ok' });
    other.dispose();
  });
  test('cancellation, invalid ranges and disabled eligibility start nothing', async () => {
    assert.deepEqual(await runner.collect({ ...lookup, eligible: () => false }), {});
    assert.deepEqual(await runner.collect({ ...lookup, range: new vscode.Range(0, 0, 99, 0) }), {});
    cancellation.cancel();
    assert.deepEqual(await runner.collect(lookup), {});
    assert.equal(calls.length, 0);
  });
  test('pairs token data only with a matching legend', async () => {
    const result = runner.collect({ ...lookup, intent: 'classification' });
    assert.deepEqual(
      calls.map((c) => c.command),
      [
        'vscode.provideDocumentRangeSemanticTokensLegend',
        'vscode.provideDocumentRangeSemanticTokens',
      ],
    );
    calls[1]!.resolve([1]);
    calls[0]!.resolve(undefined);
    assert.deepEqual(await result, {});
  });
  test('ignores missing commands, exceptions and asynchronous recursion', async () => {
    let count = 0;
    let nested: unknown;
    const guarded = new EvidenceRunner(async (command) => {
      count++;
      if (command.includes('Definition')) throw new Error('missing command');
      await Promise.resolve();
      nested = await guarded.collect(lookup);
      return undefined;
    }, clock);
    assert.deepEqual(await guarded.collect(lookup), {});
    assert.equal(count, 2);
    assert.deepEqual(nested, {});
  });
  test('discards results after a document edit', async () => {
    const result = runner.collect(lookup);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(lookup.document.uri, new vscode.Position(0, 0), 'x');
    assert.ok(await vscode.workspace.applyEdit(edit));
    for (const call of calls) call.resolve('old');
    assert.deepEqual(await result, {});
  });
});
