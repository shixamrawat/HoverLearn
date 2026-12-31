import * as vscode from 'vscode';
import { ContextFailure, type CodeContext } from '../context/context';
import { extractGeneric, word } from '../context/generic';
import { rangeReader } from '../context/rangeReader';
import { supportsBabel } from '../context/language';
import { finalizeSelection, identifierContext } from '../security/finalize';
import type { Options } from '../configuration';
import { RestrictedTarget } from '../diagnostics';

type Decision = 'approve' | 'cancel' | 'reselect';
export type ReviewUI = (destination: string, serialized: string) => Promise<Decision>;

// Modal detail is plain text. Paginate long JSON so the last line is reachable
// without relying on platform-specific native dialog scrolling.
export const showSelectionReview: ReviewUI = async (destination, serialized) => {
  const pages = serialized.match(/[\s\S]{1,720}/gu) ?? [];
  for (const [i, page] of pages.entries()) {
    const last = i === pages.length - 1;
    const action = { title: last ? 'Approve Once' : 'Next' };
    const reselect = { title: 'Reselect' };
    const choice = await vscode.window.showWarningMessage<vscode.MessageItem>(
      'Review code for ' + destination,
      {
        modal: true,
        detail:
          'Comment and literal detection is incomplete. Check for private data before sharing.\n\nFiltered context (' +
          (i + 1) +
          '/' +
          pages.length +
          ')\n' +
          page,
      },
      { title: 'Cancel', isCloseAffordance: true },
      reselect,
      action,
    );
    if (choice === reselect) return 'reselect';
    if (choice !== action) return 'cancel';
    if (last) return 'approve';
  }
  return 'cancel';
};

export function wordRange(doc: vscode.TextDocument, position: vscode.Position) {
  if (supportsBabel(doc.languageId))
    return doc.getWordRangeAtPosition(
      position,
      /[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*/gu,
    );
  const reader = rangeReader(doc);
  if (reader.lineCount > 12000 || reader.length > 262144) return;
  const span = word(reader, doc.offsetAt(position));
  if (span) return new vscode.Range(doc.positionAt(span.start), doc.positionAt(span.end));
}

// The reader uses nearby text for local masking only. Only the finalized
// serialization can enter the review UI or the model prompt.
export function genericTarget(
  doc: vscode.TextDocument,
  range: vscode.Range,
  options: Options,
  token: vscode.CancellationToken,
  automatic: boolean,
) {
  const { languageId, uri } = doc;
  const source = rangeReader(doc);
  const candidate = extractGeneric({
    source,
    target: { start: doc.offsetAt(range.start), end: doc.offsetAt(range.end) },
    selection: !automatic,
    includeComments: false,
    includeStringLiterals: false,
    includeKeywords: options.includeKeywords,
    maxContextSize: options.maxContextSize,
    metadata: { languageId, policyRevision: 'privacy-v1', schemaVersion: 'review-v1' },
    cancellation: token,
  });
  if (candidate.state === 'cancelled') throw new vscode.CancellationError();
  if (candidate.state !== 'ok')
    throw new ContextFailure(
      candidate.state === 'blocked' && candidate.reason !== 'policy'
        ? candidate.reason
        : 'document',
    );
  const policy = {
    ...options,
    trusted: vscode.workspace.isTrusted,
    path: uri.path,
    scheme: uri.scheme,
    languageId,
  };
  if (automatic) {
    const context = identifierContext(policy, candidate.value, (end) => source.read(0, end));
    return context ? { kind: 'identifier' as const, context } : undefined;
  }
  const result = finalizeSelection(policy, candidate.value.window, candidate.value);
  if (result.state === 'blocked' && result.reason === 'policy')
    throw new RestrictedTarget('language');
  if (result.state !== 'ok')
    throw new ContextFailure(
      result.state === 'blocked' && result.reason !== 'policy' ? result.reason : 'target',
    );
  const { serialized } = result.value;
  const context: CodeContext = JSON.parse(serialized);
  return { kind: 'review' as const, context, serialized };
}

// Retry can originate in a focused webview. Require the original selection
// in a visible source editor and invalidate it on any subsequent focus change.
export function watchSelection(
  doc: vscode.TextDocument,
  range: vscode.Range,
  refresh: boolean,
  cancel: () => void,
  listeners: vscode.Disposable[],
) {
  const active = vscode.window.activeTextEditor;
  const matches = (editor: vscode.TextEditor) =>
    editor.document === doc &&
    editor.selections.length === 1 &&
    (editor.selection.isEmpty
      ? wordRange(doc, editor.selection.active)
      : editor.selection
    )?.isEqual(range);
  const editor = refresh ? vscode.window.visibleTextEditors.find(matches) : active;
  if (!editor || !matches(editor)) throw new ContextFailure('target');
  const selection = editor.selection;
  const current = () =>
    vscode.window.activeTextEditor === active &&
    vscode.window.visibleTextEditors.includes(editor) &&
    editor.document === doc &&
    editor.selections.length === 1 &&
    editor.selection.isEqual(selection);
  listeners.push(
    vscode.window.onDidChangeActiveTextEditor(cancel),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (e.textEditor === editor && !current()) cancel();
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => {
      if (!current()) cancel();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('hoverlearn')) cancel();
    }),
  );
  return current;
}
