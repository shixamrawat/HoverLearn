import { getStarted } from './getStarted';
import { isDemo, openDemo, type OfflineDemo } from './hover/demo';
import { ExplanationError } from './ai/provider';
import * as vscode from 'vscode';
import type { CopilotProvider } from './ai/copilot';
import { Diagnostics, describe, isRetryable } from './diagnostics';
import type { HoverProvider } from './hover/hoverProvider';

const progress = <T>(title: string, action: (token: vscode.CancellationToken) => Promise<T>) =>
  vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title, cancellable: true },
    (_, token) => action(token),
  );

export function registerCommands(
  provider: CopilotProvider,
  getHover: () => HoverProvider,
  log: Diagnostics,
  demo: OfflineDemo,
) {
  const update = (enabled: boolean) =>
    vscode.workspace
      .getConfiguration('hoverlearn')
      .update('enabled', enabled, vscode.ConfigurationTarget.Global);
  async function authorizeCopilot(forcePicker = false) {
    const accepted = await vscode.window.showInformationMessage(
      forcePicker
        ? 'Choose a Copilot model for HoverLearn?'
        : 'Allow HoverLearn to use GitHub Copilot?',
      {
        modal: true,
        detail:
          'Parser-backed explanations can send filtered nearby code, imports and declarations. Other languages use reviewed selections and, if separately enabled, automatic identifier sharing. Sensitive data detection is imperfect. Remember saves only the model ID for trusted windows in this profile after a short code-free request. VS Code controls consent. The probe and explanations can use quota or incur charges. Automatic hovers are ' +
          (getHover().service.options.enabled ? 'ON.' : 'off.'),
      },
      'Authorize & Remember',
      'This Window Only',
    );
    if (!accepted) return;
    return progress('HoverLearn · Connecting to GitHub Copilot', (token) =>
      provider.authorize(token, accepted === 'Authorize & Remember', forcePicker),
    );
  }
  let configuring = false;
  async function configure() {
    try {
      const model = await authorizeCopilot();
      if (model) {
        if (!getHover().service.options.enabled) {
          const answer = await vscode.window.showInformationMessage(
            'HoverLearn · ' +
              model.name +
              ' is ready. Enable automatic hovers in trusted workspaces?',
            'Enable',
            'Selection Only',
          );
          if (answer === 'Enable') await update(true);
        } else
          void vscode.window.showInformationMessage('HoverLearn · ' + model.name + ' is ready.');
      }
    } catch (error) {
      if (error instanceof vscode.CancellationError) return;
      log.report(error);
      void vscode.window.showWarningMessage('HoverLearn · Copilot · ' + describe(error));
    }
  }
  async function exclusive(action: () => Promise<void>) {
    if (configuring) return;
    configuring = true;
    try {
      await action();
    } finally {
      configuring = false;
    }
  }
  const authorize = () => exclusive(configure);
  const handlers: Record<string, () => unknown> = {
    getStarted: () =>
      getStarted(!!provider.current(), () =>
        exclusive(async () => {
          if (!provider.current() && !(await authorizeCopilot())) return;
          if (getHover().service.options.automaticIdentifiers)
            await vscode.workspace
              .getConfiguration('hoverlearn')
              .update('automaticIdentifiers', false, vscode.ConfigurationTarget.Global);
          await update(true);
          vscode.window.setStatusBarMessage(
            'HoverLearn · Automatic JavaScript and TypeScript hovers enabled',
            4000,
          );
        }),
      ),
    tryDemo: () => openDemo(),
    authorize,

    selectModel: () =>
      exclusive(async () => {
        try {
          await authorizeCopilot(true);
        } catch (error) {
          if (!(error instanceof vscode.CancellationError)) log.report(error, true);
        }
      }),
    diagnostics: () => log.show(provider),
    forgetAuthorization: () =>
      exclusive(async () => {
        await provider.forget();
        vscode.window.setStatusBarMessage(
          'HoverLearn disconnected. Saved model cleared. VS Code permissions are unchanged.',
          4000,
        );
      }),
    enable: async () => {
      if (!provider.current()) return authorize();
      await update(true);
    },
    enableAllLanguages: () =>
      exclusive(async () => {
        const accepted = await vscode.window.showWarningMessage(
          'Enable automatic hovers for all eligible languages?',
          {
            modal: true,
            detail:
              'This turns on automatic explanations in trusted workspaces across this profile. Parser-backed requests can include filtered context. Other modes (including plain text) can send the hovered word, language ID and estimated role to Copilot without further review. Another extension can trigger a hover. Comment, literal and secret detection can miss private words. Requests can use quota. Your language and path restrictions still apply.',
          },
          'Enable for All Languages',
        );
        if (!accepted) return;
        if (!provider.current() && !(await authorizeCopilot())) return;
        await vscode.workspace
          .getConfiguration('hoverlearn')
          .update('automaticIdentifiers', true, vscode.ConfigurationTarget.Global);
        await update(true);
        vscode.window.setStatusBarMessage(
          'HoverLearn · Automatic hovers enabled for eligible languages',
          4000,
        );
      }),
    disable: async () => {
      getHover().clearSelection();
      getHover().service.clear();
      await update(false);
    },
    clearCache: () => {
      getHover().clearSelection();
      getHover().service.clear();
      vscode.window.setStatusBarMessage('HoverLearn cache cleared', 2500);
    },
    customizeKeyboardShortcuts: () =>
      vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', 'HoverLearn'),
    openSettings: () =>
      vscode.commands.executeCommand(
        'workbench.action.openSettings',
        '@ext:shivamrawat.hoverlearn',
      ),
    explainSelection: async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showInformationMessage('Open a text editor first.');
        return;
      }
      if (isDemo(editor.document)) return demo.explain(editor.document);
      const selection = editor.selection;
      const version = editor.document.version;
      const hover = getHover();
      const current = () =>
        editor === vscode.window.activeTextEditor &&
        editor.selection.isEqual(selection) &&
        editor.document.version === version &&
        getHover() === hover;
      while (current()) {
        try {
          await progress('HoverLearn · Explaining selection', (token) =>
            hover.explainSelection(editor, token),
          );
          return;
        } catch (error) {
          if (error instanceof vscode.CancellationError || !current()) return;
          log.report(error);
          const action = await vscode.window.showWarningMessage(
            'HoverLearn · ' + describe(error),
            ...(isRetryable(error) ? ['Retry'] : []),
            ...(error instanceof ExplanationError && error.problem === 'invalid'
              ? ['Select Model']
              : []),
          );
          if (action === 'Select Model')
            return vscode.commands.executeCommand('hoverlearn.selectModel');
          if (action !== 'Retry') return;
        }
      }
    },
  };
  return vscode.Disposable.from(
    ...Object.entries(handlers).map(([name, run]) =>
      vscode.commands.registerCommand('hoverlearn.' + name, async () => {
        try {
          return await run();
        } catch (error) {
          log.report(error, true);
        }
      }),
    ),
  );
}
