import * as assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { basename, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import * as vscode from 'vscode';
import type { ParseResponse } from '../context/context';

export async function run() {
  const extension = vscode.extensions.getExtension('shivamrawat.hoverlearn');
  assert.ok(extension);
  const path = extension.extensionPath;
  assert.equal(realpathSync(path), realpathSync(process.env.HOVERLEARN_INSTALLED!));
  const active = extension.isActive;
  const started = performance.now();
  const first = await vscode.workspace.openTextDocument({
    language: 'fixture-pipe',
    content: 'sum(items, "localOnly")',
  });
  await vscode.window.showTextDocument(first);
  assert.equal(first.languageId, 'fixture-pipe');
  for (let i = 0; i < 100 && !extension.isActive; i++) await sleep(50);
  console.log('ACTIVATION_MS', performance.now() - started, 'already active', active);
  assert.ok(extension.isActive);
  const commands = await vscode.commands.getCommands();
  assert.ok(commands.includes('hoverlearn.authorize'));
  assert.ok(commands.includes('hoverlearn.getStarted'));
  assert.ok(commands.includes('hoverlearn.tryDemo'));
  assert.ok(commands.includes('hoverlearn.enableAllLanguages'));
  assert.ok(commands.includes('hoverlearn.explainSelection'));
  assert.ok(commands.includes('hoverlearn.customizeKeyboardShortcuts'));
  assert.equal(
    extension.packageJSON.version,
    createRequire(__filename)('../../package.json').version,
  );
  for (const name of ['setup', 'selectProvider', 'testProvider', 'usage', 'resetUsage'])
    assert.ok(!commands.includes('hoverlearn.' + name));
  assert.ok(commands.includes('hoverlearn.selectModel'));
  assert.equal(
    extension.packageJSON.contributes.configuration.properties['hoverlearn.dailyRequestLimit'],
    undefined,
  );
  assert.match(
    await vscode.commands.executeCommand<string>('hoverlearn.diagnostics'),
    /Provider: Copilot/,
  );
  const binding = extension.packageJSON.contributes.keybindings[0];
  assert.equal(binding.mac, 'ctrl+.');
  assert.equal(binding.key, 'ctrl+k shift+h');
  assert.equal(
    extension.packageJSON.contributes.keybindings[0].command,
    'hoverlearn.explainSelection',
  );
  assert.ok(commands.includes('hoverlearn.forgetAuthorization'));
  await vscode.commands.executeCommand('hoverlearn.forgetAuthorization');
  await vscode.commands.executeCommand('hoverlearn.disable');
  assert.equal(vscode.workspace.getConfiguration('hoverlearn').get('enabled'), false);
  const diagnostics = await vscode.commands.executeCommand<string>('hoverlearn.diagnostics');
  assert.ok(diagnostics.includes('Running version: ' + extension.packageJSON.version));
  assert.ok(diagnostics.includes('Installed extension path: ' + basename(path)));
  assert.match(diagnostics, /Active formatter: structured-v4/);
  assert.match(diagnostics, /Last response source: none/);
  await vscode.commands.executeCommand('workbench.action.closePanel');
  await vscode.commands.executeCommand('hoverlearn.tryDemo');
  const sample = vscode.window.activeTextEditor!;
  assert.equal(sample.document.uri.scheme, 'hoverlearn-demo');
  const hints = await vscode.commands.executeCommand<vscode.Hover[]>(
    'vscode.executeHoverProvider',
    sample.document.uri,
    sample.selection.active,
  );
  assert.ok(
    hints
      .flatMap((h) => h.contents)
      .some(
        (c) =>
          typeof c !== 'string' &&
          c.value.includes(new vscode.MarkdownString().appendText('Offline demo').value),
      ),
  );
  await vscode.commands.executeCommand('editor.action.hideHover');
  await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  console.log('VSIX_OK offline demo without model authorization');
  const source = "import m from 'mongoose';const s=new m.Schema({email:{type:String,trim:true}});";
  const worker = new Worker(join(path, 'out/context/worker.js'));
  try {
    const start = source.indexOf('trim');
    const message = once(worker, 'message', { signal: AbortSignal.timeout(5000) });
    worker.postMessage({
      id: 1,
      revision: 1,
      language: 'javascript',
      source,
      target: { start, end: start + 4, selection: false, maxContextSize: 2000 },
    });
    const [result] = (await message) as [ParseResponse];
    assert.equal(result.context?.role, 'object property');
    assert.equal(result.context.meaning, 'schema option');
    assert.match(result.context.evidence.join(' '), /mongoose/);
    assert.ok(result.context);
    const load = createRequire(join(path, 'package.json'));
    const { formatExplanation } = load(
      './out/hover/markdownFormatter',
    ) as typeof import('../hover/markdownFormatter');
    const { parseResponse } = load('./out/ai/response') as typeof import('../ai/response');
    const { ExplanationService } = load(
      './out/hover/explanationService',
    ) as typeof import('../hover/explanationService');
    const { HoverProvider } = load(
      './out/hover/hoverProvider',
    ) as typeof import('../hover/hoverProvider');
    const { configuration } = load('./out/configuration') as typeof import('../configuration');
    const events = new vscode.EventEmitter<void>();
    const cancel = new vscode.CancellationTokenSource();
    {
      const doc = first;
      const editor = await vscode.window.showTextDocument(doc, { selection: doc.lineAt(0).range });
      let reviewed = '',
        sends = 0;
      // The installation harness always runs in a disposable user profile.
      const setPreference = (name: string, value: boolean) =>
        vscode.workspace
          .getConfiguration('hoverlearn')
          .update(name, value, vscode.ConfigurationTarget.Global);
      await setPreference('enabled', true);
      assert.equal(configuration().automaticIdentifiers, false);
      await setPreference('automaticIdentifiers', true);
      assert.equal(configuration().automaticIdentifiers, true);
      const reviewedService = new ExplanationService(
        {
          onDidChange: events.event,
          dispose() {},
          authorize: async () => undefined,
          id: 'fixture',
          name: 'Fixture',
          current: () => ({
            id: 'demo',
            name: 'Demo',
            generate: async (prompt) => {
              sends++;
              if (!reviewed) {
                assert.deepEqual(JSON.parse(prompt.split('\n').at(-1)!), {
                  language: 'fixture-pipe',
                  symbol: 'sum',
                  role: 'possible call',
                });
                assert.doesNotMatch(prompt, /localOnly|items/);
                return '{"explanation":"Adds the values."}';
              }
              assert.ok(prompt.endsWith(reviewed));
              assert.equal(JSON.parse(reviewed).language, 'fixture-pipe');
              assert.doesNotMatch(prompt, /Fixture Pipe|mongoose|javascript/i);
              assert.doesNotMatch(prompt, /localOnly/);
              return '{"explanation":"Calls sum."}';
            },
          }),
        },
        configuration(),
        undefined,
        async (destination, payload) => {
          assert.equal(destination, 'Fixture · Demo');
          reviewed = payload;
          return 'approve';
        },
      );
      const automatic = new HoverProvider(reviewedService, { report: assert.fail, timing() {} });
      try {
        assert.ok(reviewedService.options.enabled && reviewedService.options.automaticIdentifiers);
        const registration = vscode.languages.registerHoverProvider('*', automatic);
        try {
          const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
            'vscode.executeHoverProvider',
            doc.uri,
            new vscode.Position(0, 1),
          );
          assert.ok(
            hovers
              .flatMap((item) => item.contents)
              .some((item) => typeof item !== 'string' && item.value.includes('Adds the values.')),
          );
          assert.equal(sends, 1);
          assert.equal(reviewed, '');
          console.log('VSIX_OK automatic custom language hover without a grammar or server');
        } finally {
          registration.dispose();
        }
        const answer = await reviewedService.explain(doc, editor.selection, true, cancel.token);
        assert.equal(sends, 2);
        assert.ok(answer && 'value' in answer && answer.value.includes('Fixture Pipe'));
        console.log('VSIX_OK reviewed custom language selection with simulated approval');
      } finally {
        automatic.dispose();
        await setPreference('automaticIdentifiers', false);
        await setPreference('enabled', false);
      }
    }
    const simulated = new ExplanationService(
      {
        id: 'fixture',
        name: 'Fixture',
        onDidChange: events.event,
        dispose() {},
        authorize: async () => undefined,
        current: () => ({
          id: 'fixture',
          name: 'Fixture',
          generate: async (prompt) => {
            assert.match(prompt, /walkthrough/);
            return JSON.stringify({
              overview: 'Adds one.',
              steps: ['Read the input.', 'Returns the sum.'],
              syntax: 'Plus adds.',
              inputs: 'A number in and a number out.',
              effects: 'None.',
            });
          },
        }),
      },
      configuration(),
    );
    const interactive = new HoverProvider(simulated, { report() {}, timing() {} });
    try {
      const code = 'function increment(n){ return n+1; }';
      const original = await vscode.workspace.openTextDocument({
        language: 'javascript',
        content: code,
      });
      const editor = await vscode.window.showTextDocument(original);
      editor.selection = new vscode.Selection(
        original.positionAt(0),
        original.positionAt(code.length),
      );
      await interactive.explainSelection(editor, cancel.token);
      const panel = () =>
        vscode.window.tabGroups.all
          .flatMap((g) => g.tabs)
          .find((t) => t.input instanceof vscode.TabInputWebview && t.label === 'HoverLearn');
      for (let i = 0; i < 50 && !panel(); i++) await sleep(30);
      assert.ok(panel());
      console.log('VSIX_OK interactive panel');
      simulated.options.walkthroughView = 'text';
      await interactive.explainSelection(editor, cancel.token);
      const view = vscode.window.visibleTextEditors.find(
        (e) => e.document.uri.scheme === 'hoverlearn',
      );
      assert.ok(view?.document.getText().includes('Returns the sum.'));
      assert.equal(original.getText(), code);
      console.log('VSIX_OK packaged selection walkthrough with automatic hover disabled');
    } finally {
      interactive.dispose();
      events.dispose();
      cancel.dispose();
    }
    const context = result.context;
    const answer = parseResponse(
      JSON.stringify({
        explanation: 'Removes whitespace on assignment.',
        example: { kind: 'io', input: '" Shivam "', output: '"Shivam"' },
      }),
      context,
    );
    const doc = await vscode.workspace.openTextDocument({
      language: 'javascript',
      content: source,
    });
    await vscode.window.showTextDocument(doc);
    const registration = vscode.languages.registerHoverProvider('javascript', {
      provideHover: () => new vscode.Hover(formatExplanation(context, answer, 'Copilot')),
    });
    try {
      for (const [name, kind] of [
        ['Default Light+', vscode.ColorThemeKind.Light],
        ['Default Dark+', vscode.ColorThemeKind.Dark],
        ['Default High Contrast', vscode.ColorThemeKind.HighContrast],
      ] as const) {
        await vscode.workspace
          .getConfiguration('workbench')
          .update('colorTheme', name, vscode.ConfigurationTarget.Global);
        for (let i = 0; i < 60 && vscode.window.activeColorTheme.kind !== kind; i++)
          await sleep(50);
        assert.equal(vscode.window.activeColorTheme.kind, kind, name);
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
          'vscode.executeHoverProvider',
          doc.uri,
          doc.positionAt(start),
        );
        const markdown = hovers
          .flatMap((h) => h.contents)
          .map((c) => (typeof c === 'string' ? c : c.value))
          .join(' ');
        assert.match(markdown, /^`trim: boolean` · Mongoose · Schema option\n\nRemoves/m);
        const section = markdown.slice(
          markdown.indexOf('`trim: boolean`'),
          markdown.indexOf('HoverLearn · Copilot'),
        );
        assert.doesNotMatch(section, /---|\n\n\n/);
        assert.match(markdown, /```javascript/);
        assert.ok(markdown.includes('" Shivam " → "Shivam"'));
        assert.match(markdown, /HoverLearn · Copilot/);
        console.log('VSIX_OK', name, 'native provider returned the packaged Mongoose hover');
      }
    } finally {
      registration.dispose();
    }
  } finally {
    await worker.terminate();
  }
}
