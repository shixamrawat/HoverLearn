import { isDemo, OfflineDemo, openDemo } from './hover/demo';
import { offerSetup, chooseShortcut } from './getStarted';
import { resetLanguageLabels } from './hover/languagePresentation';
import { registerWalkthroughs } from './hover/walkthrough';
import * as vscode from 'vscode';
import { CopilotProvider, copilotAccess } from './ai/copilot';

import { supportsBabel } from './context/language';
import { configuration, languageAllowed } from './configuration';
import { registerCommands } from './commands';
import { Diagnostics } from './diagnostics';
import { ExplanationService } from './hover/explanationService';
import { HoverProvider } from './hover/hoverProvider';

export function activate(context: vscode.ExtensionContext) {
  const demo = new OfflineDemo();
  const provider = new CopilotProvider(copilotAccess(context));
  const log = new Diagnostics(context.extension);
  const status = vscode.languages.createLanguageStatusItem('hoverlearn.state', '*');
  status.name = 'HoverLearn';
  let active: vscode.Disposable | undefined;
  let hover: HoverProvider;
  function refreshStatus() {
    const model = provider.current();
    const options = hover.service.options;
    const language = vscode.window.activeTextEditor?.document.languageId;
    const sample = isDemo(vscode.window.activeTextEditor?.document);
    const allowed = sample || (!!language && languageAllowed(options, language));
    void vscode.commands.executeCommand('setContext', 'hoverlearn.languageAllowed', allowed);
    if (sample) {
      status.text = 'HoverLearn · Offline demo';
      status.command = { command: 'hoverlearn.getStarted', title: 'Continue setup' };
      return;
    }
    if (!allowed || !language) status.text = 'HoverLearn · Language excluded';
    else if (!options.enabled) status.text = 'HoverLearn · Automatic hovers off';
    else if (!supportsBabel(language) && !options.automaticIdentifiers)
      status.text = 'HoverLearn · Review selection before sharing';
    else status.text = model ? 'HoverLearn · ' + model.name : 'HoverLearn · Authorization required';
    status.command =
      model || !allowed
        ? { command: 'hoverlearn.openSettings', title: 'Open Settings' }
        : { command: 'hoverlearn.authorize', title: 'Authorize GitHub Copilot' };
  }
  function configure() {
    active?.dispose();
    const options = configuration();
    const service = new ExplanationService(provider, options, log);
    hover = new HoverProvider(service, log);
    active = vscode.Disposable.from(
      hover,
      vscode.languages.registerHoverProvider(options.languages ?? '*', hover),
    );
    refreshStatus();
  }
  configure();
  void provider.restore().catch((error) => log.report(error));
  context.subscriptions.push(
    demo,
    registerWalkthroughs(),
    vscode.extensions.onDidChange(resetLanguageLabels),
    log,
    provider,
    status,
    { dispose: () => active?.dispose() },
    registerCommands(provider, () => hover, log, demo),
    provider.onDidChange(refreshStatus),
    vscode.window.onDidChangeActiveTextEditor(refreshStatus),
    context.languageModelAccessInformation.onDidChange(() => {
      void provider.accessChanged().catch((error) => log.report(error));
    }),
    vscode.lm.onDidChangeChatModels(() => {
      void provider.restore().catch((error) => log.report(error));
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('hoverlearn')) return;
      if (event.affectsConfiguration('hoverlearn.preferredModel')) provider.invalidate();
      configure();
    }),
  );
  if (context.extensionMode === vscode.ExtensionMode.Production)
    void offerSetup(context.globalState)
      .then(async (action) => {
        if (action === 'demo') await openDemo();
        if (action === 'shortcut') await chooseShortcut();
      })
      .catch((error) => log.report(error));
}
