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
    const allowed = !!language && languageAllowed(options, language);
    void vscode.commands.executeCommand('setContext', 'hoverlearn.languageAllowed', allowed);
    if (!allowed) status.text = 'HoverLearn · Language excluded';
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
    registerWalkthroughs(),
    vscode.extensions.onDidChange(resetLanguageLabels),
    log,
    provider,
    status,
    { dispose: () => active?.dispose() },
    registerCommands(provider, () => hover, log),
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
}
