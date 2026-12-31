import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { configuration, languageFilter } from '../configuration';
import { RequestManager } from '../performance/requestManager';
import { ExplanationService } from '../hover/explanationService';
import { HoverProvider } from '../hover/hoverProvider';
import type { ReviewUI } from '../hover/selectionReview';
import { renderPanel } from '../hover/panelView';

suite('Review before disclosure', () => {
  const events = new vscode.EventEmitter<void>();
  const services: ExplanationService[] = [];
  suiteTeardown(() => events.dispose());
  let requests: RequestManager;
  let cancellation: vscode.CancellationTokenSource;
  let revision: number;
  let modelId: string;
  let calls: string[];
  let reviews: string[];
  setup(() => {
    requests = new RequestManager(configuration());
    cancellation = new vscode.CancellationTokenSource();
    revision = 1;
    modelId = 'initial';
    calls = [];
    reviews = [];
  });
  teardown(() => {
    for (const service of services.splice(0)) service.dispose();
    requests.dispose();
    cancellation.dispose();
  });
  async function fixture(language = 'python', code = 'sum(xs)') {
    const doc = await vscode.workspace.openTextDocument({
      language,
      content: 'neighbor\n' + code + '\nother',
    });
    const editor = await vscode.window.showTextDocument(doc, {
      selection: new vscode.Range(
        doc.lineAt(1).range.start,
        doc.lineAt(doc.lineCount - 2).range.end,
      ),
    });
    assert.equal(doc.languageId, language);
    assert.equal(doc.getText(editor.selection).replaceAll('\r\n', '\n'), code);
    const review: ReviewUI = async (destination, payload) => {
      assert.equal(destination, 'Demo · Simulated');
      reviews.push(payload);
      return 'approve';
    };
    const model = {
      id: modelId,
      name: 'Simulated',
      generate: async (prompt: string) => {
        calls.push(prompt);
        return JSON.stringify({
          explanation: 'Calls a function.',
          flow: 'Read the input. Call the function.',
          example: {
            kind: 'code',
            code:
              '```' +
              language +
              '\n' +
              (language === 'html' ? '<b>demo</b>' : 'example(y)') +
              '\n```',
          },
        });
      },
    };
    const session = { review };
    const provider = {
      id: 'demo',
      name: 'Demo',
      current: () => ({ ...model, id: modelId }),
      onDidChange: events.event,
      dispose() {},
      authorize: async () => undefined,
    };
    const service = new ExplanationService(
      provider,
      { ...configuration(), enabled: true },
      undefined,
      (...args) => session.review(...args),
    );
    services.push(service);
    const range = editor.selection;
    const explain = (refresh = false, ui = review) => {
      session.review = ui;
      return service.explain(doc, range, true, cancellation.token, refresh);
    };
    const hover = () => service.explain(doc, range, false, cancellation.token);
    return { editor, service, explain, hover, provider, token: cancellation.token };
  }
  test('only an absent user language filter is unrestricted', () => {
    assert.equal(languageFilter(undefined), null);
    assert.deepEqual(languageFilter(['new-lang', 'c++']), ['new-lang', 'c++']);
    for (const bad of [[], null, 'python', ['*'], ['python', false], ['']])
      assert.deepEqual(languageFilter(bad), []);
  });
  test('a restricted language never requests approval or model access', async () => {
    const session = await fixture();
    session.service.options.languages = ['custom-only'];
    await assert.rejects(session.explain(), /language/);
    assert.equal(await session.hover(), undefined);
    assert.deepEqual(reviews, []);
    assert.deepEqual(calls, []);
  });
  test('a reviewed walkthrough retry cannot silently switch selections', async () => {
    const session = await fixture('python', 'if ready:\n    run()');
    await session.explain();
    session.editor.selection = new vscode.Selection(1, 0, 1, 2);
    await assert.rejects(session.explain(true), /identifier or expression/);
    assert.equal(reviews.length, 1);
    assert.equal(calls.length, 1);
  });
  test('native hover is local and cursor explanations use the editor word', async () => {
    const { editor, service, token } = await fixture('python', 'sum(items)');
    const hover = new HoverProvider(service, { report: assert.fail, timing() {} });
    try {
      const pos = new vscode.Position(1, 1);
      editor.selection = new vscode.Selection(pos, pos);
      const hint = await hover.provideHover(editor.document, pos, token);
      assert.ok(hint);
      assert.equal(editor.document.getText(hint.range), 'sum');
      assert.deepEqual(reviews, []);
      assert.deepEqual(calls, []);
      service.options.enabled = false;
      await hover.explainSelection(editor, token);
      assert.equal(JSON.parse(reviews[0]!).snippet, 'sum');
      assert.equal(calls.length, 1);
      const result = await hover.provideHover(editor.document, pos, token);
      const first = result?.contents[0];
      assert.ok(first instanceof vscode.MarkdownString);
      assert.match(first.value, /Calls a function/);
    } finally {
      hover.dispose();
    }
  });
  for (const [language, code] of Object.entries({
    python: 'sum(xs)',
    cpp: 'std::move(x)',
    java: 'values.size()',
    rust: 'items.iter()',
    go: 'len(items)',
    sql: 'SELECT value FROM rows',
    html: '<p>item</p>',
    css: 'p { color: red }',
    c: 'sizeof(value)',
    csharp: 'items.Count',
    ruby: 'items.map',
    php: 'count($items)',
    shellscript: 'echo $value',
    plaintext: 'λ |> f',
  })) {
    test(language + ' explains a hovered word without a selection or dialog', async () => {
      const { service, editor, token } = await fixture(language, code);
      Object.assign(service.options, { automaticIdentifiers: true, hoverDelay: 0 });
      const hover = new HoverProvider(service, { report: assert.fail, timing() {} });
      try {
        const position = new vscode.Position(1, code.search(/[\p{ID_Start}]/u));
        editor.selection = new vscode.Selection(position, position);
        for (let i = 0; i < 2; i++) {
          const reply = await hover.provideHover(editor.document, position, token);
          const first = reply?.contents[0];
          assert.ok(first instanceof vscode.MarkdownString);
          assert.match(first.value, /Calls a function/);
          const payload = JSON.parse(calls[0]!.split('\n').at(-1)!);
          assert.deepEqual(Object.keys(payload), ['language', 'symbol', 'role']);
          assert.equal(payload.language, language);
          assert.equal(payload.symbol, editor.document.getText(reply?.range));
          assert.doesNotMatch(calls[0]!, /neighbor|mongoose|javascript/i);
        }
        assert.equal(calls.length, 1);
        assert.deepEqual(reviews, []);
      } finally {
        hover.dispose();
      }
    });
    test(language + ' reviews exact data before cache lookup and retry', async () => {
      const session = await fixture(language, code);
      for (const refresh of [false, false, true]) {
        const reply = await session.explain(refresh);
        assert.ok(reply && 'value' in reply);
        assert.match(reply.value, /Calls a function/);
        if (language === 'html') assert.ok(reply.value.includes('```html\n<b>demo</b>\n```'));
      }
      assert.equal(reviews.length, 3);
      assert.equal(calls.length, 2);
      assert.ok(calls.every((prompt) => prompt.endsWith('\n' + reviews[0])));
      assert.equal(JSON.parse(reviews[0]!).language, language);
      assert.equal(JSON.parse(reviews[0]!).snippet, code);
      assert.doesNotMatch(calls[0]!, /neighbor|mongoose|javascript/i);
    });
  }
  test('automatic identifiers keep adjacent code private and separate roles and reviewed answers', async () => {
    const { service, editor, token } = await fixture(
      'python',
      'items.clean(privateValue) + clean(otherValue)',
    );
    Object.assign(service.options, { automaticIdentifiers: true, hoverDelay: 0 });
    const doc = editor.document;
    for (const start of [6, 28]) {
      const range = new vscode.Range(1, start, 1, start + 5);
      assert.equal(doc.getText(range), 'clean');
      assert.ok(await service.explain(doc, range, false, token));
    }
    assert.equal(calls.length, 2);
    assert.match(calls[0]!, /possible member call/);
    assert.match(calls[1]!, /possible call/);
    assert.doesNotMatch(calls.join(''), /privateValue|otherValue|items/);
    editor.selection = new vscode.Selection(1, 6, 1, 11);
    await service.explain(doc, editor.selection, true, token);
    assert.equal(reviews.length, 1);
    assert.equal(calls.length, 3);
  });
  test('automatic identifier sharing refuses literals, comments, secrets, invalid ranges and disabled keywords', async () => {
    for (const code of [
      'print("hidden")',
      '# hidden',
      '// hidden',
      '-- hidden',
      '<!-- hidden -->',
      '/* start\na\nb\nc\nhidden */',
      '"""start\na\nb\nc\nhidden"""',
      'password = hidden',
      'hidden.other',
      'myhiddenValue',
      'return',
    ]) {
      const { service, editor, token } = await fixture('plaintext', code);
      Object.assign(service.options, {
        automaticIdentifiers: true,
        hoverDelay: 0,
        includeKeywords: false,
      });
      const doc = editor.document;
      const text = doc.getText();
      const symbol = code === 'return' || code === 'hidden.other' ? code : 'hidden';
      const start = text.indexOf(symbol);
      const range = new vscode.Range(doc.positionAt(start), doc.positionAt(start + symbol.length));
      assert.equal(await service.explain(doc, range, false, token), undefined, code);
    }
    assert.deepEqual(calls, []);
    assert.deepEqual(reviews, []);
  });
  test('automatic identifiers respect consent, explicit capacity and cancellation during dwell', async () => {
    const { service, editor, token } = await fixture('python', 'sum');
    const doc = editor.document;
    assert.equal(service.options.automaticIdentifiers, false);
    service.options.automaticIdentifiers = true;
    service.options.enabled = false;
    assert.equal(await service.explain(doc, editor.selection, false, token), undefined);
    service.options.enabled = true;
    service.options.rateLimit = 1;
    await assert.rejects(service.explain(doc, editor.selection, false, token), /rate/);
    service.options.rateLimit = 10;
    const pending = service.explain(doc, editor.selection, false, token);
    service.options.automaticIdentifiers = false;
    await assert.rejects(pending, vscode.CancellationError);
    assert.deepEqual(calls, []);
    assert.deepEqual(reviews, []);
  });
  test('walkthrough keeps literals and adjacent text out of prompts and renders locally', async () => {
    const session = await fixture('python', 'if ready:\n    show("fixtureLiteral", 22)');
    const reply = await session.explain();
    assert.ok(reply && 'sections' in reply);
    assert.doesNotMatch(calls[0]!, /fixtureLiteral|22|neighbor/);
    const panel = renderPanel(
      'id',
      'if ready:\n    show("fixtureLiteral", 22)',
      2,
      'python',
      reply,
      'Demo',
    );
    assert.match(panel, /Overview.*Guided.*Detailed/);
    assert.equal(calls.length, 1);
  });
  test('sensitive targets never prompt, hover hints are local, no stale retry approval', async () => {
    const blocked = await fixture('python', 'password = "fixture"');
    await assert.rejects(blocked.explain(), /sensitive/);
    assert.equal(await blocked.hover(), undefined);
    const session = await fixture();
    assert.ok(await session.hover());
    assert.deepEqual(reviews, []);
    for (const decision of ['cancel', 'reselect'] as const)
      await assert.rejects(
        session.explain(true, async () => decision),
        vscode.CancellationError,
      );
    assert.deepEqual(calls, []);
  });
  for (const change of ['model', 'settings', 'cancel', 'edit', 'selection', 'close']) {
    test('invalidates ' + change + ' during review', async () => {
      const session = await fixture();
      const { editor } = session;
      await assert.rejects(
        session.explain(false, async () => {
          if (change === 'model') modelId = 'replacement';
          if (change === 'settings') session.service.clear();
          if (change === 'cancel') cancellation.cancel();
          if (change === 'selection') editor.selection = new vscode.Selection(0, 0, 0, 1);
          if (change === 'edit')
            await editor.edit((edit) => edit.insert(new vscode.Position(0, 0), 'x'));
          if (change === 'close')
            await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
          return 'approve';
        }),
        vscode.CancellationError,
      );
      assert.deepEqual(calls, []);
    });
  }
  test('rechecks before a delayed dispatch without consuming quota or dropping a valid consumer', async () => {
    const { provider, token } = await fixture();
    const model = provider.current();
    const queued = (key: string, rev: number) =>
      requests.request('demo', model, key, token, 10, {
        selectionText: 'x',
        isCurrent: () => rev === revision,
      });
    const stale = queued('stale', 1);
    const first = queued('shared', 1);
    revision++;
    await Promise.all([
      assert.rejects(stale, vscode.CancellationError),
      assert.rejects(first, vscode.CancellationError),
      queued('shared', 2),
    ]);
    assert.deepEqual(calls, ['shared']);
  });
});
