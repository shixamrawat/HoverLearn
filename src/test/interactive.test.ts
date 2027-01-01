import { EvidenceRunner } from '../context/evidenceRunner';
import { localBindings } from '../context/localBindings';
import * as assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as vscode from 'vscode';
import { setTimeout as sleep } from 'node:timers/promises';
import { extract } from './context.test';
import { promptFor } from '../ai/prompt';
import { parseResponse } from '../ai/response';
import { configuration } from '../configuration';
import { describe, isRetryable } from '../diagnostics';
import { ContextFailure } from '../context/context';
import { ExplanationService, excludedPath } from '../hover/explanationService';
import { HoverProvider } from '../hover/hoverProvider';
import { AIProvider, ExplanationError } from '../ai/provider';

const block = 'function double(x) {\n  return x * 2;\n}';
const walkthrough = {
  explanation: 'Doubles the input.',
  flow: 'Multiply by two and return.',
  syntax: 'The star multiplies.',
  inputs: 'A number goes in and a number comes out.',
  effects: 'No external writes.',
  example: { kind: 'io', input: '3', output: '6' },
};
const selection = (text: string) => extract(text, text, { selection: true })!;
suite('Interactive explanations', () => {
  test('command, menu and platform shortcuts are scoped to source editors', async () => {
    const ext = vscode.extensions.getExtension('shivamrawat.hoverlearn')!;
    await ext.activate();
    const manifest = ext.packageJSON.contributes;
    const id = 'hoverlearn.explainSelection';
    assert.ok(
      manifest.commands.some(
        (item: vscode.Command) => item.command === id && item.title === 'Explain Selection',
      ),
    );
    const binding = manifest.keybindings.find((item: vscode.Command) => item.command === id);
    assert.equal(binding.key, 'ctrl+k shift+h');
    assert.equal(binding.mac, 'ctrl+.');
    assert.equal(
      manifest.keybindings.filter((item: vscode.Command) => item.command === id).length,
      1,
    );
    assert.match(binding.when, /editorTextFocus/);
    assert.ok(manifest.menus['editor/context'].some((item: vscode.Command) => item.command === id));
  });
  for (const code of [
    block,
    'class Box { value = 1 }',
    'const f = x => { return x+1 }',
    'if (ok) { run(); }',
    'let a=1;\na++;',
    'const n = input' + '.map(f)'.repeat(25),
  ])
    test('walkthrough for ' + code.slice(0, 20), () => {
      const context = selection(code);
      const prompt = promptFor(context, 'concise');
      assert.equal(promptFor(context, 'balanced'), prompt);
      assert.equal(promptFor(context, 'detailed'), prompt);
      assert.match(prompt, /walkthrough/);
      assert.match(prompt, /side effects/);
      assert.match(prompt, /untrusted/);
    });
  test('short selections retain local meaning and hide private values', () => {
    const src = "const name='PrivateSample';const clean=name.trim();";
    const ctx = extract(src, 'trim', { selection: true })!;
    assert.equal(ctx.meaning, 'string trim');
    assert.doesNotMatch(promptFor(ctx, 'concise'), /PrivateSample|walkthrough/);
    assert.equal(
      extract("const password='secret';", "const password='secret';", { selection: true }),
      undefined,
    );
    assert.equal(extract(block, block, { selection: true, maxContextSize: 20 }), undefined);
  });
  test('rejects missing, oversized and unsafe sections before caching', () => {
    for (const flow of [undefined, '', 3, 'command:bad', 'a '.repeat(300)])
      assert.throws(
        () => parseResponse(JSON.stringify({ ...walkthrough, flow }), selection(block)),
        /invalid/,
      );
  });
  let token: vscode.CancellationTokenSource;
  let events: vscode.EventEmitter<void>;
  let calls: string[];
  let hover: HoverProvider;
  let wait: number;
  let onFirstRequest: (() => void) | undefined;
  setup(() => {
    token = new vscode.CancellationTokenSource();
    events = new vscode.EventEmitter<void>();
    calls = [];
    wait = 2;
    onFirstRequest = undefined;
    const provider: AIProvider = {
      name: 'Fixture',
      id: 'fixture',
      dispose() {},
      authorize: async () => undefined,
      onDidChange: events.event,
      current: () => ({
        name: 'Fixture',
        id: 'demo',
        generate: async (prompt, signal) => {
          calls.push(prompt);
          if (onFirstRequest && calls.length === 1) {
            const started = onFirstRequest;
            await new Promise<void>((resolve) => {
              const subscription = signal.onCancellationRequested(() => {
                subscription.dispose();
                resolve();
              });
              started();
            });
          } else await sleep(wait);
          if (signal.isCancellationRequested) throw new vscode.CancellationError();
          return JSON.stringify(walkthrough);
        },
      }),
    };
    hover = new HoverProvider(
      new ExplanationService(provider, { ...configuration(), enabled: true, hoverDelay: 80 }),
      { report() {}, timing() {} },
    );
  });
  teardown(() => {
    hover.dispose();
    events.dispose();
    token.dispose();
  });
  async function open(content: string) {
    const doc = await vscode.workspace.openTextDocument({ language: 'javascript', content });
    const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
    editor.selection = new vscode.Selection(doc.positionAt(0), doc.positionAt(content.length));
    return editor;
  }
  test('excluded paths stop both modes before provider use', async () => {
    assert.ok(excludedPath('/App/PRIVATE/data/file.ts', ['private/data']));
    assert.ok(excludedPath('C:\\app\\Private\\data.ts', ['private']));
    assert.ok(excludedPath('/app/private/file.js', [' ./private ']));
    assert.ok(!excludedPath('/app/privately/file.ts', ['private']));
    const editor = await open(block);
    hover.service.options.excludedPaths = [editor.document.uri.path];
    await assert.rejects(hover.explainSelection(editor, token.token), /excludedPaths/);
    assert.equal(
      await hover.service.explain(editor.document, editor.selection, false, token.token),
      undefined,
    );
    assert.equal(calls.length, 0);
  });
  test('actionable explanations keep unexpected exception details private', () => {
    assert.match(describe(new ContextFailure('limit')), /limit/);
    assert.doesNotMatch(describe(new Error('private details')), /private details/);
    assert.equal(isRetryable(new ContextFailure('sensitive')), false);
    assert.equal(isRetryable(new ExplanationError('network')), true);
  });
  test('walkthrough panel is reused, cached and closed on model change', async () => {
    const editor = await open(block);
    const panels = () =>
      vscode.window.tabGroups.all
        .flatMap((g) => g.tabs)
        .filter((t) => t.input instanceof vscode.TabInputWebview && t.label === 'HoverLearn');
    await hover.explainSelection(editor, token.token);
    for (let i = 0; i < 50 && !panels().length; i++) await sleep(30);
    assert.equal(panels().length, 1);
    const first = panels()[0];
    await hover.explainSelection(editor, token.token);
    assert.equal(calls.length, 1);
    assert.equal(panels()[0], first);
    events.fire();
    for (let i = 0; i < 50 && panels().length; i++) await sleep(30);
    assert.equal(panels().length, 0);
  });
  test('panel retries bypass cache, ignore stale actions, deduplicate and cancel', async () => {
    const editor = await open(block);
    await hover.explainSelection(editor, token.token);
    const panel = hover['panel'];
    const snapshot = panel['current']!;
    const id = snapshot.id;
    await panel['receive']({ id: 'stale', action: 'retry' });
    await panel['receive']({ id, action: 'untrusted' });
    assert.equal(calls.length, 1);
    wait = 300;
    const retry = panel['receive']({ id, action: 'retry' });
    await panel['receive']({ id, action: 'retry' });
    for (let i = 0; i < 50 && calls.length < 2; i++) await sleep(10);
    assert.equal(calls.length, 2);
    await panel['receive']({ id, action: 'cancel' });
    await retry;
    assert.equal(panel['current'], snapshot);
    assert.equal(panel['pending'], undefined);
    wait = 2;
    await panel['receive']({ id, action: 'retry' });
    assert.notEqual(panel['current']?.id, id);
    assert.equal(calls.length, 3);
    assert.equal(editor.document.getText(), block);
  });
  test('retry updates the live walkthrough once without reloading its controls', async () => {
    const editor = await open(block);
    await hover.explainSelection(editor, token.token);
    const panel = hover['panel'];
    const view = panel['panel']!.webview;
    const html = view.html;
    const id = panel['current']!.id;
    const messages: { id: string; nextId?: string; text: string; busy: boolean }[] = [];
    const post = view.postMessage;
    view.postMessage = (message) => {
      messages.push(message);
      return post.call(view, message);
    };
    try {
      await panel['receive']({ id, action: 'retry' });
    } finally {
      view.postMessage = post;
    }
    assert.ok(view.html === html, 'replacing the document drops focus and the live region');
    assert.ok(messages[0]?.busy);
    const finished = messages.filter((message) => !message.busy);
    assert.deepEqual(
      finished.map((message) => message.text),
      ['Explanation updated'],
    );
    assert.equal(messages.at(-1), finished[0]);
    assert.equal(finished[0]?.id, id);
    assert.equal(finished[0]?.nextId, panel['current']!.id);
    await panel['receive']({ id, action: 'retry' });
    assert.equal(calls.length, 2);
  });
  test('long requests persist beside the unchanged source', async () => {
    hover.service.options.walkthroughView = 'text';
    const editor = await open(block);
    await hover.explainSelection(editor, token.token);
    const result = vscode.window.visibleTextEditors.find(
      (e) => e.document.uri.scheme === 'hoverlearn',
    );
    assert.ok(result);
    assert.match(result.document.getText(), /Execution flow[\s\S]*Multiply/);
    assert.match(result.document.getText(), /3 → 6/);
    assert.equal(editor.document.getText(), block);
    assert.equal(calls.length, 1);
  });
  test('walkthrough content is found when the module is loaded twice', async () => {
    const load = createRequire(__filename);
    const resolved = load.resolve('../hover/walkthrough');
    const original = load.cache[resolved];
    delete load.cache[resolved];
    try {
      const fresh = load('../hover/walkthrough') as typeof import('../hover/walkthrough');
      await fresh.showWalkthrough('Shared guide', token.token);
      const view = vscode.window.visibleTextEditors.find(
        (e) => e.document.uri.scheme === 'hoverlearn' && e.document.getText() === 'Shared guide',
      );
      assert.ok(view);
    } finally {
      if (original) load.cache[resolved] = original;
      else delete load.cache[resolved];
    }
  });
  test('cursor fallback and explicit requests use a separate cache from automatic hovers', async () => {
    const editor = await open('const n = "a".trim();');
    const pos = editor.document.positionAt(15);
    editor.selection = new vscode.Selection(pos, pos);
    const range = editor.document.getWordRangeAtPosition(pos)!;
    await hover.service.explain(editor.document, range, false, token.token);
    await hover.explainSelection(editor, token.token);
    await hover.explainSelection(editor, token.token);
    assert.equal(calls.length, 2);
    assert.match(calls[1]!, /explicit/i);
  });
  test('selection preempts dwell and suppresses new automatic requests', async () => {
    const editor = await open('let count=1;');
    const doc = editor.document;
    const pending = hover.provideHover(doc, doc.positionAt(5), token.token);
    wait = 120;
    const explicit = hover.explainSelection(editor, token.token);
    await sleep(10);
    assert.equal(await hover.provideHover(doc, doc.positionAt(5), token.token), undefined);
    await explicit;
    assert.equal(await pending, undefined);
    assert.equal(calls.length, 1);
  });
  test('moving the selection during generation cancels the request without caching', async () => {
    const editor = await open('const sum = a + b;');
    const original = editor.selection;
    // Hold the first generation until the host delivers the selection event.
    const started = new Promise<void>((resolve) => {
      onFirstRequest = resolve;
    });
    const cancelled = assert.rejects(
      hover.explainSelection(editor, token.token),
      vscode.CancellationError,
    );
    await started;
    assert.equal(calls.length, 1);
    editor.selection = new vscode.Selection(0, 0, 0, 3);
    await cancelled;
    editor.selection = original;
    await hover.explainSelection(editor, token.token);
    assert.equal(calls.length, 2);
  });

  test('selection identity distinguishes masked values locally', async () => {
    for (const value of ['Oak', 'Elm', 'Elm']) {
      const e = await open('const label="' + value + '";');
      await hover.service.explain(e.document, e.selection, true, token.token);
    }
    assert.equal(calls.length, 2);
    assert.doesNotMatch(calls.join(' '), /Oak|Elm/);
  });
  test('identical command invocations do not restart generation', async () => {
    const e = await open('const sum=a+b;');
    wait = 120;
    const first = hover.explainSelection(e, token.token);
    for (let i = 0; i < 50 && !calls.length; i++) await sleep(10);
    await Promise.all([first, hover.explainSelection(e, token.token)]);
    assert.equal(calls.length, 1);
  });
  test('automatic semicolon insertion remains visible without comments', () => {
    const ctx = selection('function f(){ return\n /* privateNote */ value; }');
    assert.match(ctx.snippet, /return\s*\n/);
    assert.doesNotMatch(ctx.snippet, /privateNote/);
  });
  test('Customize Keyboard Shortcuts opens the native editor', async () => {
    const command = 'hoverlearn.customizeKeyboardShortcuts';
    assert.ok((await vscode.commands.getCommands()).includes(command));
    await vscode.commands.executeCommand(command);
    const group = vscode.window.tabGroups.activeTabGroup;
    for (let i = 0; i < 50 && group.activeTab?.label !== 'Keyboard Shortcuts'; i++) await sleep(30);
    assert.equal(group.activeTab?.label, 'Keyboard Shortcuts');
    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  });
  test('native default keybindings have no overlapping platform shortcut', async () => {
    await vscode.commands.executeCommand('workbench.action.openDefaultKeybindingsFile');
    for (
      let i = 0;
      i < 60 &&
      !vscode.window.activeTextEditor?.document.getText().includes('workbench.action.showCommands');
      i++
    )
      await sleep(30);
    const text = vscode.window.activeTextEditor!.document.getText();
    assert.match(text, /workbench.action.showCommands/);
    const shortcut =
      process.platform === 'darwin' ? /"ctrl\+(?:\.|\[period\])(?: |")/i : /"ctrl\+k shift\+h"/i;
    const matches = text.split(/(?=\{\s*"key"\s*:)/).filter((entry) => shortcut.test(entry));
    assert.ok(matches.some((entry) => entry.includes('"hoverlearn.explainSelection"')));
    for (const entry of matches) {
      if (entry.includes('"hoverlearn.explainSelection"')) {
        assert.match(entry, /editorTextFocus/);
        continue;
      }
      // VS Code also lists the non-Mac Markdown editor shortcut on macOS.
      assert.equal(process.platform, 'darwin', entry);
      assert.match(entry, /"markdown\.editor\.openInsertMenu"/);
      assert.match(entry, /"when":\s*"false"/);
    }
    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  });

  test('preserves a line terminator inside a masked comment', () => {
    const ctx = selection('function f(){ return /*\nprivateNote*/ value; }');
    assert.match(ctx.snippet, /return\s*\n/);
    assert.doesNotMatch(ctx.snippet, /privateNote/);
  });
  test('a cursor word alone does not opt into a whole expression', () => {
    const ctx = extract('customer.name.trim()', 'trim', { selection: true })!;
    assert.notEqual(ctx.snippet, 'customer.name.trim()');
  });
  test('loss of an authorized model is reported during explicit generation', async () => {
    const editor = await open('const sum=a+b;');
    const provider = hover.service.provider;
    provider.current = () => ({
      id: 'gone',
      name: 'Gone',
      generate: async () => {
        provider.current = () => undefined;
        events.fire();
        throw new Error('provider details');
      },
    });
    await assert.rejects(hover.explainSelection(editor, token.token), /authorization/);
  });
  test('a retry waits for network backoff and can be cancelled', async () => {
    const editor = await open('const sum=a+b;');
    const provider = hover.service.provider;
    provider.current = () => ({
      id: 'test',
      name: 'Test',
      generate: async () => {
        throw new ExplanationError('network');
      },
    });
    await assert.rejects(hover.explainSelection(editor, token.token), /network/);
    const retry = assert.rejects(
      hover.explainSelection(editor, token.token),
      vscode.CancellationError,
    );
    setTimeout(() => token.cancel(), 50);
    await retry;
  });
});

suite('Definition boundary', () => {
  test('VS Code can return external locations but explanations do not follow them', async () => {
    const doc = await vscode.workspace.openTextDocument({
      language: 'javascript',
      content: 'const item = lookup(value);',
    });
    const target = vscode.Uri.parse('untitled:private-definition.ts');
    let count = 0;
    const registration = vscode.languages.registerDefinitionProvider(
      { language: 'javascript', scheme: 'untitled' },
      {
        provideDefinition() {
          count++;
          return new vscode.Location(target, new vscode.Position(0, 0));
        },
      },
    );
    try {
      const hits = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
        'vscode.executeDefinitionProvider',
        doc.uri,
        doc.positionAt(14),
      );
      assert.ok(
        hits.some((h) => ('uri' in h ? h.uri : h.targetUri).toString() === target.toString()),
      );
      const cancellation = new vscode.CancellationTokenSource();
      try {
        const facts = await localBindings(
          new EvidenceRunner(async (command) =>
            command === 'vscode.executeDefinitionProvider' ? hits : [],
          ),
          {
            document: doc,
            range: doc.getWordRangeAtPosition(doc.positionAt(14))!,
            intent: 'identifier',
            mode: 'explicit',
            dwellMs: 60,
            token: cancellation.token,
            eligible: () => true,
          },
        );
        assert.deepEqual(facts, []);
      } finally {
        cancellation.dispose();
      }
      const before = count;
      const prompt = promptFor(extract(doc.getText(), 'lookup', { selection: true })!, 'concise');
      assert.doesNotMatch(prompt, /private-definition/);
      assert.equal(count, before);
    } finally {
      registration.dispose();
    }
  });
});
