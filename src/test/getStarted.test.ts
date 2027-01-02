import { runInNewContext } from 'node:vm';
import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { setTimeout as sleep } from 'node:timers/promises';
import { offerSetup, chooseShortcut } from '../getStarted';
import { defaultShortcut, isDemo } from '../hover/demo';
import { renderPanel } from '../hover/panelView';
import { configuration } from '../configuration';

function profile() {
  const entries = new Map<string, unknown>();
  return {
    keys: () => [...entries.keys()],
    get: (key: string) => entries.get(key),
    update: async (key: string, value: unknown) => {
      entries.set(key, value);
    },
  } as vscode.Memento;
}

suite('Guided setup', () => {
  for (const [choice, expected] of [
    ['Try Offline Demo', 'demo'],
    ['Choose Shortcut', 'shortcut'],
    ['Not Now', undefined],
    [undefined, undefined],
  ] as const) {
    test('offers the shortcut once per profile, including ' + String(choice), async () => {
      const state = profile();
      const result = await offerSetup(state, async (message, ...actions) => {
        assert.ok(message.includes(defaultShortcut));
        assert.deepEqual(actions, ['Try Offline Demo', 'Choose Shortcut', 'Not Now']);
        return choice;
      });
      assert.equal(result, expected);
      assert.equal(await offerSetup(state, async () => assert.fail('welcome repeated')), undefined);
    });
  }
  test('existing remembered profiles skip the invitation', async () => {
    const state = profile();
    await state.update('copilotOnly.rememberedModel', 'fixture');
    await offerSetup(state, async () => assert.fail('unexpected welcome'));
  });
  test('demo panel keeps depth and copy controls but cannot request a model', () => {
    const html = renderPanel(
      'sample',
      'const a = 1;',
      1,
      'javascript',
      {
        context: '',
        library: '',
        explanation: 'Example',
        example: 'x = 2',
        sections: { flow: 'Read.', syntax: '', inputs: '', effects: '' },
      },
      'Offline demo',
      '',
      true,
    );
    assert.match(html, /Continue setup/);
    assert.match(html, /Explanation depth/);
    assert.match(html, /data-action="copyCode"/);
    assert.doesNotMatch(html, /data-action="(?:retry|selectModel)"/);

    // Exercise the actual message handler without a Retry button.
    const script = html.match(/<script [^>]*>([\s\S]*?)<\/script>/)![1];
    const status = { textContent: '' };
    let receive!: (event: { data: { id: string; text: string } }) => void;
    runInNewContext(script!, {
      acquireVsCodeApi: () => ({ getState() {}, setState() {} }),
      document: {
        body: { dataset: { id: 'sample' } },
        addEventListener() {},
        querySelectorAll: () => [],
        querySelector: (selector: string) =>
          selector === 'select'
            ? { addEventListener() {} }
            : selector === '[role=status]'
              ? status
              : null,
      },
      window: {
        addEventListener: (_: string, handler: typeof receive) => {
          receive = handler;
        },
      },
    });
    receive({ data: { id: 'sample', text: 'Copied.' } });
    assert.equal(status.textContent, 'Copied.');
  });
  test('offline demo uses the real shortcut command, hover and panel with no preference changes', async () => {
    const ext = vscode.extensions.getExtension('shivamrawat.hoverlearn')!;
    await ext.activate();
    const before = configuration();
    const commands = await vscode.commands.getCommands();
    assert.ok(commands.includes('hoverlearn.getStarted'));
    await vscode.commands.executeCommand('hoverlearn.tryDemo');
    const editor = vscode.window.activeTextEditor!;
    assert.ok(isDemo(editor.document));
    const doc = editor.document;
    try {
      assert.equal(doc.isDirty, false);
      assert.equal(doc.getText(doc.getWordRangeAtPosition(editor.selection.active)), 'filter');
      for (const [name, result] of [
        ['filter', '[4, 7, 10] → [7, 10]'],
        ['map', '[7, 10] → [8, 11]'],
      ] as const) {
        const pos = doc.positionAt(doc.getText().indexOf('.' + name + '(') + 2);
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
          'vscode.executeHoverProvider',
          doc.uri,
          pos,
        );
        const sample = hovers
          .flatMap((h) => h.contents)
          .find(
            (c) =>
              typeof c !== 'string' &&
              c.value.includes(new vscode.MarkdownString().appendText('Offline demo').value),
          );
        assert.ok(
          sample && typeof sample !== 'string' && sample.value.includes(result),
          hovers
            .flatMap((h) => h.contents)
            .map((c) => (typeof c === 'string' ? c : c.value))
            .join(' '),
        );
      }
      const lenses = await vscode.commands.executeCommand<vscode.CodeLens[]>(
        'vscode.executeCodeLensProvider',
        doc.uri,
      );
      assert.ok(lenses.some((item) => item.command?.command === 'hoverlearn.getStarted'));
      await vscode.commands.executeCommand('editor.action.hideHover');
      await vscode.commands.executeCommand('hoverlearn.explainSelection');
      const panel = () =>
        vscode.window.tabGroups.all
          .flatMap((group) => group.tabs)
          .find(
            (tab) => tab.input instanceof vscode.TabInputWebview && tab.label === 'HoverLearn Demo',
          );
      for (let i = 0; i < 60 && !panel(); i++) await sleep(40);
      const tab = panel();
      assert.ok(tab);
      await vscode.window.tabGroups.close(tab);
      assert.deepEqual(configuration(), before);
      assert.equal(doc.isDirty, false);
      await chooseShortcut();
      const group = vscode.window.tabGroups.activeTabGroup;
      for (let i = 0; i < 60 && group.activeTab?.label !== 'Keyboard Shortcuts'; i++)
        await sleep(40);
      assert.equal(group.activeTab?.label, 'Keyboard Shortcuts');
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    } finally {
      if (isDemo(vscode.window.activeTextEditor?.document))
        await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }
  });
});
