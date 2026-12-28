import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { EvidenceRunner, type Lookup } from '../context/evidenceRunner';
import { signatureShape, tokenKinds } from '../context/editorShapes';

suite('Bounded signature and semantic shapes', () => {
  let cancel: vscode.CancellationTokenSource;
  setup(() => {
    cancel = new vscode.CancellationTokenSource();
  });
  teardown(() => cancel.dispose());
  async function fixture(text: string): Promise<Lookup> {
    const document = await vscode.workspace.openTextDocument({ content: text });
    const end = document.lineAt(document.lineCount - 1).range.end;
    return {
      document,
      range: new vscode.Range(end, end),
      intent: 'argument',
      mode: 'explicit',
      token: cancel.token,
      eligible: () => true,
      dwellMs: 60,
    };
  }
  const signature = {
    label: 'inner(first, second="localOnly")',
    parameters: [{ label: 'first' }, { label: 'second' }],
    documentation: '[ignore](command:never)',
  };
  const help = { signatures: [signature], activeParameter: 1, activeSignature: 0 };
  function server(value: unknown) {
    return new EvidenceRunner(async (command) =>
      command === 'vscode.executeSignatureHelpProvider' ? value : undefined,
    );
  }
  test('anchors the active argument in the innermost call and emits no provider strings', async () => {
    const lookup = await fixture('outer(inner(value, ');
    const shape = await signatureShape(server(help), lookup);
    assert.deepEqual(shape, {
      origin: 'editor',
      kind: 'signature',
      span: { start: 6, end: 11 },
      value: 'parameter 2 of 2',
    });
    const after = await fixture('outer(inner(a, b), ');
    assert.equal(await signatureShape(server(help), after), undefined);
    assert.equal(
      (
        await signatureShape(
          server({ ...help, signatures: [{ ...signature, label: 'outer(a,b)' }] }),
          after,
        )
      )?.span.start,
      0,
    );
  });
  test('skips ambiguous overloads, inconsistent indices, Markdown and missing providers', async () => {
    const lookup = await fixture('inner(a, ');
    for (const invalid of [
      undefined,
      {},
      { ...help, activeSignature: 2 },
      { ...help, activeParameter: 0 },
      { ...help, signatures: [signature, signature] },
      ...[
        'inner(a, [b](command:bad))',
        'other(a,b)',
        'inner(a)',
        'inner(a,\nb)',
        'inner(a,b=/path)',
      ].map((label) => ({ ...help, signatures: [{ ...signature, label }] })),
    ]) {
      assert.equal(await signatureShape(server(invalid), lookup), undefined);
    }
  });
  test('no guessed positions or disabled lookups', async () => {
    let calls = 0;
    const runner = new EvidenceRunner(async () => {
      calls++;
      return help;
    });
    for (const code of ['plain', 'inner("a,b", ', '# inner(a, ', 'x'.repeat(513) + '(']) {
      assert.equal(await signatureShape(runner, await fixture(code)), undefined);
    }
    const lookup = await fixture('inner(a, ');
    cancel.cancel();
    assert.equal(await signatureShape(runner, lookup), undefined);
    assert.equal(calls, 0);
  });
  const legend = {
    tokenTypes: ['variable', 'function', '[bad]'],
    tokenModifiers: ['readonly', 'async', 'command:bad'],
  };
  function tokens(data: number[], definition: unknown = legend) {
    return new EvidenceRunner(async (command) =>
      command.endsWith('Legend') ? definition : { data: new Uint32Array(data) },
    );
  }
  async function multiline() {
    const base = await fixture('skip\n🍎name\n  call()');
    return { ...base, range: new vscode.Range(1, 2, 2, 6) };
  }
  test('decodes document-relative UTF-16 deltas and retains only known modifiers', async () => {
    const lookup = await multiline();
    const result = await tokenKinds(tokens([1, 2, 4, 0, 5, 1, 2, 4, 1, 2]), lookup);
    assert.deepEqual(
      result.map((f) => f.value),
      ['variable readonly', 'function async'],
    );
    assert.deepEqual(
      result.map((f) =>
        lookup.document.getText(
          new vscode.Range(
            lookup.document.positionAt(f.span.start),
            lookup.document.positionAt(f.span.end),
          ),
        ),
      ),
      ['name', 'call'],
    );
    assert.deepEqual(await tokenKinds(tokens([1, 2, 4, 2, 0]), lookup), []);
  });
  test('rejects partial, overlapping, foreign, oversized and out-of-legend records', async () => {
    const lookup = await multiline();
    for (const data of [
      [1, 2, 4, 0],
      [1, 2, 4, 0, 0, 0, 1, 2, 1, 0],
      [0, 0, 1, 0, 0],
      [1, 2, 0, 0, 0],
      [1, 2, 9, 0, 0],
      [1, 2, 4, 3, 0],
      [1, 2, 4, 0, 8],
      [0xffffffff, 2, 4, 0, 0],
      Array(2565).fill(0),
    ]) {
      assert.deepEqual(await tokenKinds(tokens(data), lookup), []);
    }
    assert.deepEqual(await tokenKinds(tokens([1, 2, 4, 0, 0], null), lookup), []);
    for (const tokenModifiers of [['async', 'async'], [null], ['x'.repeat(81)]])
      assert.deepEqual(
        await tokenKinds(tokens([1, 2, 4, 0, 1], { ...legend, tokenModifiers }), lookup),
        [],
      );
    assert.deepEqual(
      await tokenKinds(tokens([1, 1, 1, 0, 0]), { ...lookup, range: new vscode.Range(1, 0, 2, 6) }),
      [],
    );
  });
  test('late semantic results never survive an edit', async () => {
    const lookup = await multiline();
    let finish: (value: unknown) => void = () => {};
    const pending = tokenKinds(
      new EvidenceRunner(async (command) =>
        command.endsWith('Legend')
          ? legend
          : new Promise((resolve) => {
              finish = resolve;
            }),
      ),
      lookup,
    );
    const edit = new vscode.WorkspaceEdit();
    edit.insert(lookup.document.uri, new vscode.Position(0, 0), 'changed');
    assert.ok(await vscode.workspace.applyEdit(edit));
    finish({ data: new Uint32Array([1, 2, 4, 0, 0]) });
    assert.deepEqual(await pending, []);
  });
});
