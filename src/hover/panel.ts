import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import type { Explanation } from '../ai/response';
import { describe } from '../diagnostics';
import type { ExplanationService } from './explanationService';
import { formatWalkthrough } from './walkthrough';
import { renderAnswer, renderPanel } from './panelView';

interface Snapshot {
  id: string;
  service: ExplanationService | undefined;
  doc: vscode.TextDocument;
  version: number;
  code: string;
  range: vscode.Range;
  answer: Explanation;
}

export class WalkthroughPanel {
  private panel?: vscode.WebviewPanel;
  private current?: Snapshot;
  private renderedId?: string;
  private pending?: vscode.CancellationTokenSource;

  show(
    service: ExplanationService | undefined,
    doc: vscode.TextDocument,
    range: vscode.Range,
    answer: Explanation,
  ) {
    this.cancel();
    if (!this.panel) {
      const panel = vscode.window.createWebviewPanel(
        'hoverlearn.walkthrough',
        service ? 'HoverLearn' : 'HoverLearn Demo',
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
        {
          enableScripts: true,
          enableForms: false,
          enableCommandUris: false,
          localResourceRoots: [],
        },
      );
      this.panel = panel;
      panel.onDidDispose(() => {
        if (this.panel === panel) {
          this.panel = undefined;
          this.current = undefined;
          this.cancel();
        }
      });
      panel.onDidChangeViewState(() => {
        // VS Code recreates a hidden webview from its last HTML, without posted updates.
        if (!panel.visible && this.current && this.current.id !== this.renderedId)
          this.render(this.current);
        if (panel.visible && this.pending) this.status('Requesting a fresh explanation…', true);
      });
      panel.webview.onDidReceiveMessage((message: unknown) => void this.receive(message));
    } else this.panel.reveal(this.panel.viewColumn, true);
    this.render({
      id: randomUUID(),
      service,
      doc,
      range,
      answer,
      code: doc.getText(range),
      version: doc.version,
    });
  }
  private render(snapshot: Snapshot) {
    this.current = snapshot;
    const { id, service, doc, range, answer } = snapshot;
    this.renderedId = id;
    this.panel!.webview.html = renderPanel(
      id,
      snapshot.code,
      range.start.line + 1,
      doc.languageId,
      answer,
      service?.provider.name ?? 'Offline demo',
      service?.provider.current()?.name,
      !service,
    );
  }
  private status(text: string, busy = false) {
    void this.panel?.webview.postMessage({ id: this.current?.id, text, busy });
  }
  cancel() {
    if (!this.pending) return;
    this.pending.cancel();
    this.pending = undefined;
    this.status('Cancelled. Previous explanation kept.');
  }
  dispose() {
    this.cancel();
    this.panel?.dispose();
    this.panel = undefined;
    this.current = undefined;
  }
  private async receive(message: unknown) {
    const snapshot = this.current;
    if (
      !snapshot ||
      !message ||
      typeof message !== 'object' ||
      !('id' in message) ||
      message.id !== snapshot.id ||
      !('action' in message)
    )
      return;
    const { doc, range, service, answer, version } = snapshot;
    const action = message.action;
    if (!service && action === 'getStarted') {
      await vscode.commands.executeCommand('hoverlearn.getStarted');
      return;
    }
    if (service && action === 'selectModel') {
      this.cancel();
      await vscode.commands.executeCommand('hoverlearn.' + action);
      return;
    }
    if (action === 'cancel') return this.cancel();
    if (action === 'copyAnswer' || action === 'copyExample' || action === 'copyCode') {
      if (action === 'copyCode' && (doc.isClosed || doc.version !== version))
        return this.status('Source changed. Explain the selection again.');
      const text =
        action === 'copyCode'
          ? doc.getText(range)
          : action === 'copyExample'
            ? answer.example
            : formatWalkthrough(answer, service?.provider.name ?? 'Offline demo');
      try {
        await vscode.env.clipboard.writeText(text);
        if (this.current === snapshot) this.status('Copied.', !!this.pending);
      } catch {
        if (this.current === snapshot) this.status('Clipboard unavailable.', !!this.pending);
      }
      return;
    }
    if (!service || action !== 'retry' || this.pending) return;
    if (doc.isClosed || doc.version !== version)
      return this.status('Source changed. Explain the selection again.');
    const source = new vscode.CancellationTokenSource();
    this.pending = source;
    this.status('Requesting a fresh explanation…', true);
    try {
      const result = await service.explain(doc, range, true, source.token, true);
      if (this.current !== snapshot || source.token.isCancellationRequested) return;
      if (!result || !('sections' in result) || doc.isClosed || doc.version !== version)
        return this.status('Source changed. Explain the selection again.');
      const next = { ...snapshot, id: randomUUID(), answer: result };
      const panel = this.panel!;
      if (!panel.visible) return this.render(next);
      const answer = renderAnswer(result, doc.languageId);
      this.current = next;
      // View-state events can fire while VS Code acknowledges the message.
      this.pending = undefined;
      const sent = await panel.webview
        .postMessage({
          id: snapshot.id,
          nextId: next.id,
          answer,
          text: 'Explanation updated',
          busy: false,
        })
        .then(
          (posted) => posted,
          () => false,
        );
      if (!sent && this.current === next && this.renderedId !== next.id) this.render(next);
    } catch (error) {
      if (this.current === snapshot && !source.token.isCancellationRequested)
        this.status(error instanceof vscode.CancellationError ? 'Cancelled.' : describe(error));
    } finally {
      if (this.pending === source) this.pending = undefined;
      source.dispose();
    }
  }
}
