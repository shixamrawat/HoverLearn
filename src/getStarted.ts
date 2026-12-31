import * as vscode from 'vscode';
import { defaultShortcut, openDemo } from './hover/demo';
import { configuration } from './configuration';

const welcomeKey = 'gettingStarted.offered';
const tryDemo = 'Try Offline Demo';
const choose = 'Choose Shortcut';

export async function offerSetup(
  state: vscode.Memento,
  notify: (message: string, ...actions: string[]) => Thenable<string | undefined> = (
    message,
    ...actions
  ) => vscode.window.showInformationMessage(message, ...actions),
) {
  if (state.get(welcomeKey)) return;
  // Remember dismissal as well. Existing connected profiles can reopen setup on demand.
  await state.update(welcomeKey, true);
  if (state.get('copilotOnly.rememberedModel')) return;
  const choice = await notify(
    'Welcome to HoverLearn! Explain Selection defaults to ' +
      defaultShortcut +
      '. Try your shortcut on a sample or choose a different one. No Copilot needed.',
    tryDemo,
    choose,
    'Not Now',
  );
  if (choice === tryDemo) return 'demo';
  if (choice === choose) return 'shortcut';
}

export async function chooseShortcut() {
  await openDemo(false);
  await vscode.commands.executeCommand(
    'workbench.action.openGlobalKeybindings',
    '@command:hoverlearn.explainSelection',
  );
  void vscode.window.showInformationMessage(
    'Press Enter on Explain Selection and type a shortcut. If VS Code lists a conflict, press Escape to cancel. Press Enter to save, then try it in Bonus scores.js.',
  );
}

export async function getStarted(connected: boolean, enableParser: () => Promise<void>) {
  const options = configuration();
  const selectionOnly = !options.enabled;
  const choice = await vscode.window.showQuickPick(
    [
      {
        label: '$(play) Try the offline demo',
        detail: 'Hover over code and test your current shortcut. No Copilot or quota required.',
        action: 'demo',
      },
      {
        label: '$(keyboard) Choose an Explain Selection shortcut',
        detail: 'Default: ' + defaultShortcut + '. Record keys and review conflicts in VS Code.',
        action: 'shortcut',
      },
      {
        label: connected
          ? '$(check) Copilot connected · Select model'
          : '$(plug) Connect GitHub Copilot',
        detail: 'Use your own code when ready. Authorization sends a code-free test request.',
        action: connected ? 'selectModel' : 'authorize',
      },
      {
        label: '$(cursor) Selection only',
        description: selectionOnly ? 'Current' : '',
        detail: 'Only request an explanation when you run Explain Selection.',
        action: 'disable',
      },
      {
        label: '$(symbol-method) Automatic hovers for JavaScript and TypeScript',
        description: options.enabled && !options.automaticIdentifiers ? 'Current' : '',
        detail:
          'Automatically explain eligible JavaScript and TypeScript code, including JSX and TSX.',
        action: 'parser',
      },
      {
        label: '$(globe) Automatic hovers for all languages',
        description: options.enabled && options.automaticIdentifiers ? 'Current' : '',
        detail: 'Review what gets shared before enabling identifier explanations in other modes.',
        action: 'enableAllLanguages',
      },
      {
        label: '$(settings-gear) More settings',
        detail: 'Change answer length, walkthrough view, excluded paths and request limits.',
        action: 'openSettings',
      },
    ],
    {
      title: 'Get started with HoverLearn',
      placeHolder: 'Choose what you want to try or configure',
      matchOnDetail: true,
    },
  );
  if (!choice) return;
  if (choice.action === 'demo') return openDemo();
  if (choice.action === 'shortcut') return chooseShortcut();
  if (choice.action === 'parser') return enableParser();
  await vscode.commands.executeCommand('hoverlearn.' + choice.action);
}
