import * as vscode from 'vscode';
import * as assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { Diagnostics, ResponseInfo } from '../diagnostics';
import { configuration } from '../configuration';
import { AIProvider, ExplanationError } from '../ai/provider';
import { ExplanationService } from '../hover/explanationService';
import { HoverProvider } from '../hover/hoverProvider';
import { mongoose } from './context.test';

const extensionId = 'shivamrawat.hoverlearn';
const execute = async (doc: vscode.TextDocument, position: vscode.Position) => {
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    'vscode.executeHoverProvider',
    doc.uri,
    position,
  );
  return hovers
    .flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : c.value)))
    .join(' ');
};
async function open(content: string, language = 'typescript') {
  const doc = await vscode.workspace.openTextDocument({ language, content });
  await vscode.window.showTextDocument(doc);
  return doc;
}

// Show Hover dispatches through the workbench, unlike executeHoverProvider.
// Synchronize editor selection with the UI and report which stage failed.
async function prepareShowHover(doc: vscode.TextDocument, selection: vscode.Selection) {
  await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
  const editor = vscode.window.activeTextEditor;
  assert.ok(editor && editor.document === doc, 'Sample editor did not become active');
  editor.selection = selection;
  await vscode.commands.executeCommand('editor.action.hideHover');
  assert.ok(editor.selection.isEqual(selection), 'Editor selection changed before Show Hover');
  return editor;
}
function hoverState(doc: vscode.TextDocument) {
  return JSON.stringify({
    focused: vscode.window.state.focused,
    active: vscode.window.activeTextEditor?.document === doc,
    visible: vscode.window.visibleTextEditors.some((e) => e.document === doc),
    enabled: vscode.workspace.getConfiguration('editor', doc).get('hover.enabled'),
  });
}

suite('Native editor with simulated AI', () => {
  const events = new vscode.EventEmitter<void>();
  let prompts: string[];
  let errors: unknown[];
  let hover: HoverProvider;
  let registration: vscode.Disposable;
  let latency: number;
  let authorized: boolean;
  let timings: number[];
  const provider: AIProvider = {
    name: 'Simulated',
    id: 'test-provider',
    onDidChange: events.event,
    dispose() {},
    current: () =>
      authorized
        ? {
            id: 'demo',
            name: 'Demo',
            generate: async (prompt) => {
              prompts.push(prompt);
              await sleep(latency);
              return JSON.stringify(
                prompt.includes('mongoose')
                  ? {
                      library: 'mongoose',
                      context: 'Schema option',
                      explanation: 'Mongoose trims the assigned value.',
                      example: { kind: 'io', input: '" Shivam "', output: '"Shivam"' },
                    }
                  : {
                      context: 'String method',
                      explanation: 'Removes surrounding whitespace.',
                      example: '" abc ".trim() → "abc"',
                    },
              );
            },
          }
        : undefined,
    authorize: async () => undefined,
  };
  suiteSetup(async () => {
    const extension = vscode.extensions.getExtension(extensionId);
    assert.ok(extension);
    await extension.activate();
  });
  suiteTeardown(() => events.dispose());
  setup(() => {
    prompts = [];
    errors = [];
    timings = [];
    latency = 5;
    authorized = true;
    hover = new HoverProvider(
      new ExplanationService(provider, { ...configuration(), enabled: true, hoverDelay: 0 }),
      {
        report: (e) => {
          if (!(e instanceof vscode.CancellationError)) errors.push(e);
        },
        timing: (ms) => timings.push(ms),
      },
    );
    registration = vscode.languages.registerHoverProvider('*', hover);
  });
  teardown(() => {
    registration.dispose();
    hover.dispose();
    assert.deepEqual(errors, []);
  });
  test('commands registered, disabled by default, clear cache works', async () => {
    const commands = await vscode.commands.getCommands();
    for (const name of [
      'authorize',
      'enable',
      'disable',
      'clearCache',
      'explainSelection',
      'openSettings',
    ])
      assert.ok(commands.includes('hoverlearn.' + name));
    assert.equal(configuration().enabled, false);
    assert.equal(configuration().hoverDelay, 60);
    assert.equal(configuration().includeComments, false);
    assert.equal(configuration().includeStringLiterals, false);
    await vscode.commands.executeCommand('hoverlearn.clearCache');
  });
  test('TypeScript IntelliSense remains alongside the AI result', async () => {
    const doc = await open('const email = "hello".trim();');
    let text = '';
    for (let attempt = 0; attempt < 30; attempt++) {
      text = await execute(doc, new vscode.Position(0, 24));
      if (/String.trim|trim\(\): string/.test(text)) break;
      await sleep(100);
    }
    assert.match(text, /HoverLearn/);
    assert.match(text, /String.trim|trim\(\): string/);
    assert.match(text, /Removes surrounding/);
    assert.equal(prompts.length, 1);
    assert.equal(doc.getText(), 'const email = "hello".trim();');
  });
  test('Mongoose property passes import and schema evidence through a real worker and hover', async () => {
    const doc = await open(mongoose, 'javascript');
    const text = await execute(doc, doc.positionAt(mongoose.indexOf('trim')));
    assert.match(text, /Mongoose trims/);
    assert.match(text, /`trim: boolean`/);
    assert.match(text, /Mongoose · Schema option/);
    assert.match(text, /```javascript/);
    assert.match(text, /HoverLearn · Simulated/);
    assert.match(prompts[0]!, /object property/);
    assert.match(prompts[0]!, /Schema as S from mongoose/);
    assert.match(prompts[0]!, /type:String/);
  });
  test('timestamps live, cached and malformed replies all use the current formatter', async () => {
    const source =
      "import mongoose from 'mongoose'; const model=new mongoose.Schema({name:String},{timestamps:true});";
    const doc = await open(source, 'javascript');
    const position = doc.positionAt(source.indexOf('timestamps'));
    const log = new Diagnostics(vscode.extensions.getExtension(extensionId)!);
    const token = new vscode.CancellationTokenSource();
    let count = 0;
    const simulated: AIProvider = {
      ...provider,
      dispose() {},
      current: () => ({
        id: 'model',
        name: 'Demo',
        generate: async () => {
          count++;
          if (count === 3) throw new ExplanationError('invalid');
          if (count === 2) return '**HoverLearn** · AI\nprivate-data [click](command:bad)';
          return JSON.stringify({
            explanation: 'Sets `createdAt` and `updatedAt`.',
            example: 'createdAt → 2026-01-01',
          });
        },
      }),
    };
    const service = new ExplanationService(
      simulated,
      { ...configuration(), enabled: true, hoverDelay: 0 },
      log,
    );
    const range = doc.getWordRangeAtPosition(position)!;
    try {
      for (const [origin, fallback] of [
        ['live AI', false],
        ['cache', false],
        ['live AI', true],
        ['live AI', true],
        ['live AI', false],
      ] as const) {
        if (fallback) service.clear();
        const md = await service.explain(doc, range, false, token.token);
        assert.ok(md);
        assert.match(md.value, /^`timestamps` · Mongoose · Schema option\n\n/);
        assert.match(md.value, /HoverLearn · Simulated/);
        assert.doesNotMatch(md.value, /private-data|command:bad|HoverLearn\*\* · AI/);
        const report = log.snapshot(simulated);
        assert.ok(report.includes('Last response source: ' + origin));
        assert.ok(report.includes('Fallback rendering: ' + (fallback ? 'yes' : 'no')));
        assert.ok(report.includes('Structured validation: ' + (fallback ? 'failed' : 'passed')));
        assert.match(report, /latency: \d+ ms/);
        assert.match(report, /Context extraction: [\d.]+ ms/);
        assert.match(report, /Formatting: [\d.]+ ms/);
        assert.match(report, origin === 'cache' ? /AI request: skipped/ : /AI request: [\d.]+ ms/);
        assert.doesNotMatch(report, /private-data|createdAt|timestamps|command:bad/);
      }
      assert.equal(count, 4);
      log.report(new Error('private-data'));
      assert.doesNotMatch(log.snapshot(simulated), /private-data/);
    } finally {
      service.dispose();
      log.dispose();
      token.dispose();
    }
  });
  test('no requests for inaccessible model, comments, punctuation, whitespace, empty lines and brackets', async () => {
    const doc = await open('const a = ["a"]; // hello\n\n');
    const token = new vscode.CancellationTokenSource();
    for (const col of [5, 8, 10, 12, 14, 15, 21])
      assert.equal(
        await hover.provideHover(doc, new vscode.Position(0, col), token.token),
        undefined,
      );
    assert.equal(await hover.provideHover(doc, new vscode.Position(1, 0), token.token), undefined);
    authorized = false;
    assert.equal(await hover.provideHover(doc, new vscode.Position(0, 1), token.token), undefined);
    assert.equal(prompts.length, 0);
    token.dispose();
  });
  test('document edits cancel work and suppress stale answers', async () => {
    latency = 250;
    const doc = await open('const input = word.trim();');
    const token = new vscode.CancellationTokenSource();
    const request = hover.provideHover(doc, new vscode.Position(0, 20), token.token);
    for (let i = 0; i < 80 && !prompts.length; i++) await sleep(10);
    assert.equal(prompts.length, 1);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(doc.uri, new vscode.Position(0, 0), '// changed\n');
    assert.ok(await vscode.workspace.applyEdit(edit));
    assert.equal(await request, undefined);
    token.dispose();
  });
  test('selected code bypasses automatic delay and uses the native Show Hover action', async () => {
    const doc = await open('const text = name.trim();');
    const editor = await prepareShowHover(
      doc,
      new vscode.Selection(doc.positionAt(13), doc.positionAt(24)),
    );
    const token = new vscode.CancellationTokenSource();
    const original = hover.provideHover.bind(hover);
    let dispatched = false;
    let rendered = false;
    hover.provideHover = async (...args) => {
      if (args[0] === doc) dispatched = true;
      const result = await original(...args);
      if (result?.range?.isEqual(editor.selection)) rendered = true;
      return result;
    };
    await hover.explainSelection(editor, token.token);
    for (let i = 0; i < 40 && !rendered; i++) await sleep(50);
    assert.match(prompts[0]!, /selected code/);
    assert.ok(dispatched, 'Selection hover never dispatched ' + hoverState(doc));
    assert.ok(rendered, 'Selection range missing from response ' + hoverState(doc));
    token.dispose();
  });
  test('shared explanations report one model duration and skip generation on a hit', async () => {
    const doc = await open('const answer = " a ".trim();');
    const range = doc.getWordRangeAtPosition(new vscode.Position(0, 22))!;
    const token = new vscode.CancellationTokenSource();
    const results: ResponseInfo[] = [];
    const service = new ExplanationService(
      provider,
      { ...configuration(), enabled: true, hoverDelay: 50, rateLimit: 2 },
      { response: (r) => results.push(r) },
    );
    try {
      const explain = () => service.explain(doc, range, false, token.token);
      const responses = await Promise.all([explain(), explain()]);
      assert.ok(responses.every((r) => r?.value.includes('**Example**')));
      assert.equal((await explain())?.value, responses[0]?.value);
      assert.equal(prompts.length, 1);
      assert.deepEqual(
        results.map((r) => r.source),
        ['live AI', 'live AI', 'cache'],
      );
      const times = results.map((r) => r.aiMs);
      assert.ok(times[0]! > 0);
      assert.equal(times[1], times[0]);
      assert.equal(times[2], undefined);
    } finally {
      service.dispose();
      token.dispose();
    }
  });
  test('measures native Show Hover dispatch to provider entry and response', async () => {
    const doc = await open('const cleanName = "sample".trim();');
    const position = doc.positionAt(doc.getText().indexOf('trim'));
    await prepareShowHover(doc, new vscode.Selection(position, position));
    latency = 180;
    const original = hover.provideHover.bind(hover);
    const service = new ExplanationService(provider, { ...configuration(), enabled: true });
    const measured = new HoverProvider(service, { report: (e) => errors.push(e), timing() {} });
    let entered: number | undefined;
    let ready: number | undefined;
    hover.provideHover = async (...args) => {
      if (args[0] !== doc) return;
      entered = performance.now();
      const result = await measured.provideHover(...args);
      if (result) ready = performance.now();
      return result;
    };
    try {
      const start = performance.now();
      await vscode.commands.executeCommand('editor.action.showHover');
      for (let i = 0; i < 150 && !ready; i++) await sleep(20);
      assert.ok(entered, 'Show Hover never dispatched ' + hoverState(doc));
      assert.ok(ready, 'Hover dispatched without a response ' + hoverState(doc));
      console.log(
        'SHOW_HOVER_MS',
        JSON.stringify({
          dispatch: entered - start,
          ready: ready - start,
          mouseDelaySetting: vscode.workspace.getConfiguration('editor').get('hover.delay'),
        }),
      );
    } finally {
      hover.provideHover = original;
      measured.dispose();
    }
  });
  for (const delay of [0, 60, 120, 250]) {
    test('measures native uncached and cached hover latency at ' + delay + ' ms', async () => {
      latency = 180;
      const phases: ResponseInfo[] = [];
      const service = new ExplanationService(
        provider,
        {
          ...configuration(),
          enabled: true,
          hoverDelay: delay,
        },
        { response: (r) => phases.push(r) },
      );
      registration.dispose();
      hover.dispose();
      hover = new HoverProvider(service, {
        report: (e) => errors.push(e),
        timing: (ms) => timings.push(ms),
      });
      registration = vscode.languages.registerHoverProvider('*', hover);
      const doc = await open(
        Array.from({ length: 6 }, (_, i) => 'const value' + i + ' = input' + i + '.trim();').join(
          '\n',
        ),
      );
      const misses: number[] = [];
      const hits: number[] = [];
      for (let i = 0; i < 6; i++) {
        for (const list of [misses, hits]) {
          const start = performance.now();
          assert.match(await execute(doc, new vscode.Position(i, 23)), /HoverLearn/);
          list.push(Math.round(performance.now() - start));
        }
      }
      assert.equal(prompts.length, 6);
      assert.equal(timings.length, 12);
      console.log(
        'HOVER_TIMINGS_MS',
        JSON.stringify({
          delay,
          simulated: latency,
          phases,
          misses,
          hits,
          handler: timings.map(Math.round),
        }),
      );
    });
  }
});
