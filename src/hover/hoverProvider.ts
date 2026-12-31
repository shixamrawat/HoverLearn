import { wordRange } from './selectionReview';
import { WalkthroughPanel } from './panel';
import { formatWalkthrough, showWalkthrough } from './walkthrough';
import { ExplanationError } from '../ai/provider';
import * as vscode from 'vscode';
import type { Diagnostics } from '../diagnostics';
import { ExplanationService } from './explanationService';

interface Selected {
  doc: vscode.TextDocument;
  version: number;
  selection: vscode.Selection;
  range: vscode.Selection;
  text: vscode.MarkdownString;
}
export class HoverProvider implements vscode.HoverProvider {
  private readonly panel = new WalkthroughPanel();
  private selected?: Selected;
  private pending?: {
    source: vscode.CancellationTokenSource;
    editor: vscode.TextEditor;
    selection: vscode.Selection;
    version: number;
  };
  private expiry?: NodeJS.Timeout;
  private readonly change: vscode.Disposable;
  constructor(
    readonly service: ExplanationService,
    private readonly log: Pick<Diagnostics, 'report' | 'timing'>,
  ) {
    this.change = service.provider.onDidChange(() => {
      this.clearSelection();
      this.panel.dispose();
    });
  }
  clearSelection() {
    this.panel.cancel();
    this.pending?.source.cancel();
    clearTimeout(this.expiry);
    this.selected = undefined;
  }
  dispose() {
    this.panel.dispose();
    this.change.dispose();
    this.clearSelection();
    this.service.dispose();
  }
  async provideHover(
    doc: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ) {
    if (token.isCancellationRequested) return;
    const selection = this.selected;
    if (
      selection &&
      selection.doc === doc &&
      selection.version === doc.version &&
      selection.range.contains(position) &&
      vscode.window.activeTextEditor?.document === doc &&
      vscode.window.activeTextEditor.selection.isEqual(selection.selection)
    ) {
      return new vscode.Hover(selection.text, selection.range);
    }
    if (
      !this.service.options.enabled ||
      !vscode.window.visibleTextEditors.some((editor) => editor.document === doc)
    )
      return;
    const range = wordRange(doc, position);
    if (!range || !position.isBefore(range.end)) return;
    const start = performance.now();
    try {
      const text = await this.service.explain(doc, range, false, token);
      if (text && !token.isCancellationRequested) {
        this.log.timing(performance.now() - start);
        return new vscode.Hover(text, range);
      }
    } catch (error) {
      this.log.report(error);
    }
  }
  async explainSelection(editor: vscode.TextEditor, token: vscode.CancellationToken) {
    const doc = editor.document;
    const selection = editor.selection;
    const word = selection.isEmpty ? wordRange(doc, selection.active) : selection;
    if (!word) throw new ExplanationError('context');
    const range = new vscode.Selection(word.start, word.end);
    const version = doc.version;
    const active = this.pending;
    if (
      active?.editor === editor &&
      active.version === version &&
      active.selection.isEqual(selection) &&
      !active.source.token.isCancellationRequested
    )
      return;
    const source = new vscode.CancellationTokenSource();
    const cancel = () => source.cancel();
    if (token.isCancellationRequested) {
      source.dispose();
      return;
    }
    const listeners = [
      token.onCancellationRequested(cancel),
      vscode.window.onDidChangeTextEditorSelection((e) => {
        if (e.textEditor === editor && !editor.selection.isEqual(selection)) cancel();
      }),
      vscode.window.onDidChangeActiveTextEditor((e) => {
        if (e !== editor) cancel();
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document === doc && version !== doc.version) cancel();
      }),
      vscode.workspace.onDidCloseTextDocument((d) => {
        if (d === doc) cancel();
      }),
    ];
    this.clearSelection();
    this.pending = { source, editor, selection, version };
    try {
      const text = await this.service.explain(doc, range, true, source.token);
      if (
        source.token.isCancellationRequested ||
        editor !== vscode.window.activeTextEditor ||
        !selection.isEqual(editor.selection) ||
        doc.version !== version
      )
        return;
      if (!text) throw new ExplanationError('context');
      if ('sections' in text) {
        if (this.service.options.walkthroughView === 'text')
          return await showWalkthrough(
            formatWalkthrough(text, this.service.provider.name),
            source.token,
          );
        return this.panel.show(this.service, doc, range, text);
      }
      if (!('value' in text)) return;
      this.selected = { doc, version, range, text, selection };
      this.expiry = setTimeout(() => this.clearSelection(), 3000);
      await vscode.commands.executeCommand('editor.action.showHover');
    } catch (error) {
      if (
        error instanceof vscode.CancellationError &&
        !token.isCancellationRequested &&
        !this.service.provider.current()
      )
        throw new ExplanationError('authorization');
      throw error;
    } finally {
      if (this.pending?.source === source) this.pending = undefined;
      listeners.forEach((listener) => listener.dispose());
      source.dispose();
    }
  }
}
