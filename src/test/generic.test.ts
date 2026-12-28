import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { extractGeneric, type RangeReader } from '../context/generic';
import { rangeReader } from '../context/rangeReader';
import type { Span } from '../context/contracts';

function reader(text: string, word?: Span) {
  const lines = [0, ...Array.from(text.matchAll(/\n/g), (m) => m.index + 1)];
  const reads: Span[] = [];
  const source: RangeReader = {
    version: 1,
    length: text.length,
    lineCount: lines.length,
    lineStart: (line) => lines[line] ?? text.length,
    lineAtOffset: (offset) => lines.filter((start) => start <= offset).length - 1,
    wordAt: () => word,
    read(start, end) {
      assert.ok(start >= 0 && end <= text.length && start <= end);
      assert.ok(start !== 0 || end !== text.length, 'whole document read');
      reads.push({ start, end });
      return text.slice(start, end);
    },
  };
  return { source, reads };
}
function request(source: RangeReader, start: number, end = start, languageId = 'custom') {
  return {
    source,
    target: { start, end },
    selection: true,
    includeComments: false,
    includeStringLiterals: false,
    includeKeywords: true,
    maxContextSize: 2000,
    metadata: { languageId, policyRevision: '1', schemaVersion: '1' },
  };
}
suite('Parser-free extraction', () => {
  for (const [language, code] of Object.entries({
    python: '  """text"""\r\n  sum(xs',
    c: '/* block */ foo();',
    cpp: 'auto x = R"(value)";',
    java: 'class A { void f(){',
    rust: 'r#"raw"#',
    go: 'func f(){ // x',
    sql: 'SELECT value -- note',
    html: '<!-- note --><p>',
    css: 'a { /* note */',
    shellscript: 'cat <<EOF\nbody\nEOF',
    csharp: 'var result = F();',
    kotlin: 'val value = call()',
    swift: 'let x = call()',
    php: '$a = fn() => $x;',
    ruby: 'items.each do |x|',
    custom: '🍎 |> λ',
  })) {
    test(language + ' keeps only the explicit range as an uncertain target', () => {
      const prefix = 'outside\nfirst\nsecond\n';
      const { source, reads } = reader(prefix + code + '\nnext\nlast\noutside', {
        start: 1,
        end: 2,
      });
      const result = extractGeneric(
        request(source, prefix.length, prefix.length + code.length, language),
      );
      assert.equal(result.state, 'ok');
      assert.equal(result.value.coverage, 'uncertain');
      assert.equal(result.value.mode, code.includes('\n') ? 'walkthrough' : 'explicit');
      assert.deepEqual(result.value.window, {
        start: prefix.length,
        target: code,
        before: 'first\nsecond\n',
        after: '\nnext\nlast\n',
      });
      assert.equal(reads.length, 3);
      assert.deepEqual(result.value.facts, []);
    });
  }
  test('editor words take precedence, then Unicode within half-open boundaries', () => {
    const text = 'outside\n\n\na-λ字 !\n\n\noutside';
    const start = text.indexOf('a-');
    for (const [word, expected] of [
      [{ start, end: start + 4 }, 'a-λ字'],
      [{ start, end: start + 2 }, 'λ字'],
      [undefined, 'λ字'],
    ] as const) {
      const result = extractGeneric(request(reader(text, word).source, start + 2));
      assert.equal(result.state, 'ok');
      assert.equal(result.value.window.target, expected);
    }
    const { source } = reader(text);
    assert.equal(extractGeneric(request(source, start + 4)).state, 'blocked');
    assert.equal(extractGeneric(request(source, start + 5)).state, 'blocked');
    assert.equal(extractGeneric(request(source, start + 5, start + 6)).state, 'ok');
  });
  test('bounds long lines and rejects partial emoji, excessive sizes, sensitive guards and cancellation', () => {
    const { source, reads } = reader(' '.repeat(1000) + '🍎' + ' '.repeat(2000));
    assert.equal(extractGeneric(request(source, 1000, 1002)).state, 'ok');
    assert.deepEqual(
      reads.map((r) => r.end - r.start),
      [2, 512, 512],
    );
    assert.equal(extractGeneric(request(source, 1000, 1001)).state, 'blocked');
    assert.equal(extractGeneric(request(source, 0, 3000)).state, 'blocked');
    assert.equal(extractGeneric(request({ ...source, lineCount: 12001 }, 1, 2)).state, 'blocked');
    assert.equal(extractGeneric(request({ ...source, length: 262145 }, 1, 2)).state, 'blocked');
    const secret = reader('value\npassword = "fixture"\n');
    assert.deepEqual(extractGeneric(request(secret.source, 0, 5)), {
      state: 'blocked',
      reason: 'sensitive',
    });
    const cancel = new vscode.CancellationTokenSource();
    cancel.cancel();
    assert.equal(
      extractGeneric({ ...request(source, 1, 2), cancellation: cancel.token }).state,
      'cancelled',
    );
    cancel.dispose();
    assert.equal(reads.length, 4);
  });
  test('uses an untitled VS Code range reader, including the last line', async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: 'example\n  sum(values)',
      language: 'plaintext',
    });
    const source = rangeReader(doc);
    assert.equal(source.length, doc.getText().length);
    const result = extractGeneric({ ...request(source, source.length - 4), selection: false });
    assert.equal(result.state, 'ok');
    assert.equal(result.value.mode, 'hover');
    assert.equal(result.value.window.target, 'values');
    assert.equal(result.value.coverage, 'uncertain');
  });
});
