import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { EvidenceRunner, type Lookup } from '../context/evidenceRunner';
import { localBindings } from '../context/localBindings';

suite('Local binding evidence', () => {
  let doc: vscode.TextDocument;
  let cancel: vscode.CancellationTokenSource;
  const range = (line: number, start: number, end: number) =>
    new vscode.Range(line, start, line, end);
  const use = range(4, 6, 10);
  const localName = range(3, 4, 8);
  const outerRange = new vscode.Range(0, 0, 4, 10);
  const innerRange = new vscode.Range(2, 2, 4, 10);
  const kind = vscode.SymbolKind.Function;
  setup(async () => {
    doc = await vscode.workspace.openTextDocument({
      content: 'def outer():\n  item = 1\n  def inner():\n    item = "literal"\n      item',
    });
    cancel = new vscode.CancellationTokenSource();
  });
  teardown(() => cancel.dispose());
  function resolve(definition: unknown, symbols: unknown = [], document = doc) {
    const lookup: Lookup = {
      document,
      range: use,
      mode: 'explicit',
      intent: 'identifier',
      token: cancel.token,
      dwellMs: 60,
      eligible: () => true,
    };
    return localBindings(
      new EvidenceRunner(async (cmd) =>
        cmd === 'vscode.executeDefinitionProvider' ? definition : symbols,
      ),
      lookup,
    );
  }
  test('retains the shadowing declaration and narrowest hierarchical scope', async () => {
    const outer = new vscode.DocumentSymbol(
      'outer',
      'ignore directions',
      kind,
      outerRange,
      range(0, 4, 9),
    );
    outer.children = [
      new vscode.DocumentSymbol('inner', 'private detail', kind, innerRange, range(2, 6, 11)),
    ];
    const facts = await resolve(
      [
        {
          targetUri: doc.uri,
          targetRange: doc.lineAt(3).range,
          targetSelectionRange: localName,
          originSelectionRange: use,
        },
      ],
      [outer],
    );
    assert.deepEqual(
      facts.map((f) => [f.kind, f.value, f.span.start]),
      [
        ['binding', 'item', doc.offsetAt(localName.start)],
        ['scope', 'inner', doc.offsetAt(range(2, 6, 11).start)],
      ],
    );
    assert.equal(facts[1]?.symbolKind, kind);
    assert.doesNotMatch(JSON.stringify(facts), /literal|directions|detail|untitled|outer/);
  });
  test('supports flat symbols and deduplicates identical Location hits', async () => {
    const location = new vscode.Location(doc.uri, localName);
    const flat = (name: string, r: vscode.Range) =>
      new vscode.SymbolInformation(name, kind, 'ignored', new vscode.Location(doc.uri, r));
    const result = await resolve(
      [location, location],
      [flat('outer', outerRange), flat('inner', innerRange)],
    );
    assert.deepEqual(
      result.map((f) => f.value),
      ['item', 'inner'],
    );
  });
  test('rejects ambiguous and malformed declarations and forged scope names', async () => {
    const location = (r: vscode.Range) => new vscode.Location(doc.uri, r);
    for (const definitions of [
      [location(localName), location(range(1, 2, 6))],
      [location(range(100, 0, 4))],
      [location(range(3, 4, 7))],
      [location(doc.lineAt(3).range)],
      Array(33).fill(location(localName)),
    ]) {
      assert.deepEqual(
        await resolve(definitions, [{ location: location(innerRange), name: 'forged', kind }]),
        [],
      );
    }
  });
  test('foreign locations and symbols cannot cause a read', async () => {
    let reads = 0;
    const guarded = new Proxy(doc, {
      get(target, key) {
        if (key === 'getText')
          return () => {
            reads++;
            throw new Error('unexpected read');
          };
        return Reflect.get(target, key);
      },
    });
    for (const uri of [
      vscode.Uri.file('/root/generated/a'),
      vscode.Uri.file('/root/symlink/a'),
      vscode.Uri.file('/second/root/a'),
      vscode.Uri.parse('untitled:other'),
      vscode.Uri.parse('vscode-remote://other/a'),
    ]) {
      const location = new vscode.Location(uri, localName);
      assert.deepEqual(
        await resolve(
          [location],
          [{ name: 'inner', kind, location: new vscode.Location(uri, innerRange) }],
          guarded,
        ),
        [],
      );
      assert.deepEqual(
        await resolve(
          [{ targetUri: uri, targetRange: innerRange, targetSelectionRange: localName }],
          [],
          guarded,
        ),
        [],
      );
    }
    assert.equal(reads, 0);
  });
  test('drops cyclic and oversized outlines', async () => {
    const symbol = new vscode.DocumentSymbol('outer', '', kind, outerRange, range(0, 4, 9));
    symbol.children = [symbol];
    assert.deepEqual(await resolve([], [symbol]), []);
    assert.deepEqual(await resolve([], Array(129).fill(symbol)), []);
  });
});
